using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

internal sealed class VoiceCapture
{
    private readonly ManualResetEventSlim ready = new ManualResetEventSlim(false);
    private readonly ManualResetEventSlim stop = new ManualResetEventSlim(false);
    private readonly MemoryStream pcm = new MemoryStream();
    private Thread thread;
    private Exception failure;
    private int sampleRate;
    private double peak;

    internal int SampleRate { get { return sampleRate; } }

    internal void Start()
    {
        thread = new Thread(Capture) { IsBackground = true, Name = "OTL voice capture" };
        thread.SetApartmentState(ApartmentState.MTA);
        thread.Start();
        if (!ready.Wait(5000))
        {
            stop.Set();
            throw new IOException("Windows не запустила микрофон");
        }
        if (failure != null) throw new IOException(failure.Message, failure);
    }

    internal void Cancel()
    {
        stop.Set();
        if (thread != null && !thread.Join(5000)) throw new IOException("Windows не остановила микрофон");
    }

    internal void Dispose()
    {
        if (thread == null || !thread.IsAlive) { ready.Dispose(); stop.Dispose(); pcm.Dispose(); }
    }

    internal VoiceResult End()
    {
        Cancel();
        if (failure != null) throw new IOException(failure.Message, failure);
        if (pcm.Length == 0) throw new IOException("Windows не передала аудиоданные микрофона");
        int length = checked((int)pcm.Length);
        using (var wav = new MemoryStream(44 + length))
        using (var writer = new BinaryWriter(wav))
        {
            writer.Write(new byte[] { 82, 73, 70, 70 }); // RIFF
            writer.Write(36 + length);
            writer.Write(new byte[] { 87, 65, 86, 69, 102, 109, 116, 32 }); // WAVEfmt
            writer.Write(16); writer.Write((short)1); writer.Write((short)1);
            writer.Write(sampleRate); writer.Write(sampleRate * 2);
            writer.Write((short)2); writer.Write((short)16);
            writer.Write(new byte[] { 100, 97, 116, 97 }); // data
            writer.Write(length);
            pcm.Position = 0; pcm.CopyTo(wav);
            return new VoiceResult { Data = wav.ToArray(), DurationMs = length * 500.0 / sampleRate, Peak = peak };
        }
    }

    internal static void Check(int result) { if (result < 0) Marshal.ThrowExceptionForHR(result); }
    internal static void Release(object value) { if (value != null && Marshal.IsComObject(value)) Marshal.ReleaseComObject(value); }

    private void Capture()
    {
        IMMDeviceEnumerator enumerator = null;
        IMMDevice device = null;
        IAudioClient client = null;
        IAudioCaptureClient capture = null;
        IntPtr format = IntPtr.Zero;
        bool started = false;
        try
        {
            enumerator = (IMMDeviceEnumerator)new MMDeviceEnumerator();
            Check(enumerator.GetDefaultAudioEndpoint(1, 1, out device)); // eCapture, eMultimedia
            object instance;
            Guid iid = typeof(IAudioClient).GUID;
            Check(device.Activate(ref iid, 23, IntPtr.Zero, out instance));
            client = (IAudioClient)instance;
            Check(client.GetMixFormat(out format));
            int tag = (ushort)Marshal.ReadInt16(format, 0);
            int channels = (ushort)Marshal.ReadInt16(format, 2);
            sampleRate = Marshal.ReadInt32(format, 4);
            int align = (ushort)Marshal.ReadInt16(format, 12);
            int bits = (ushort)Marshal.ReadInt16(format, 14);
            if (tag == 65534)
                tag = Marshal.ReadInt32(format, 24); // WAVEFORMATEXTENSIBLE subformat Data1
            if (channels < 1 || sampleRate < 1 || (tag != 1 && tag != 3) ||
                (tag == 3 && bits != 32) || (tag == 1 && bits != 16 && bits != 24 && bits != 32))
                throw new IOException("Неподдерживаемый формат микрофона Windows");
            Check(client.Initialize(0, 0, 5000000, 0, format, IntPtr.Zero));
            iid = typeof(IAudioCaptureClient).GUID;
            Check(client.GetService(ref iid, out instance));
            capture = (IAudioCaptureClient)instance;
            if (stop.IsSet) return;
            Check(client.Start());
            started = true;
            ready.Set();
            do
            {
                Drain(capture, channels, align, bits, tag);
            } while (!stop.Wait(5));
            Drain(capture, channels, align, bits, tag);
        }
        catch (Exception ex) { failure = ex; }
        finally
        {
            if (started && client != null) try { client.Stop(); } catch { }
            if (format != IntPtr.Zero) Marshal.FreeCoTaskMem(format);
            Release(capture); Release(client); Release(device); Release(enumerator);
            ready.Set();
        }
    }

    private void Drain(IAudioCaptureClient capture, int channels, int align, int bits, int tag)
    {
        uint frames;
        Check(capture.GetNextPacketSize(out frames));
        while (frames != 0)
        {
            IntPtr data; uint flags; ulong position, qpc;
            Check(capture.GetBuffer(out data, out frames, out flags, out position, out qpc));
            try
            {
                if (frames == 0) return;
                int count = checked((int)frames);
                var output = new byte[count * 2];
                if ((flags & 2) == 0)
                {
                    var input = new byte[count * align];
                    Marshal.Copy(data, input, 0, input.Length);
                    int width = bits / 8;
                    for (int i = 0; i < count; i++)
                    {
                        double sum = 0;
                        for (int c = 0; c < channels; c++)
                        {
                            int offset = i * align + c * width;
                            double v;
                            if (tag == 3) v = BitConverter.ToSingle(input, offset);
                            else if (bits == 16) v = BitConverter.ToInt16(input, offset) / 32768.0;
                            else if (bits == 24)
                            {
                                int sample = input[offset] | (input[offset + 1] << 8) | (input[offset + 2] << 16);
                                if ((sample & 0x800000) != 0) sample |= unchecked((int)0xff000000);
                                v = sample / 8388608.0;
                            }
                            else v = BitConverter.ToInt32(input, offset) / 2147483648.0;
                            if (!Double.IsNaN(v) && !Double.IsInfinity(v)) sum += v;
                        }
                        double sampleValue = Math.Max(-1, Math.Min(1, sum / channels));
                        peak = Math.Max(peak, Math.Abs(sampleValue));
                        short sample16 = (short)(sampleValue * (sampleValue < 0 ? 32768 : 32767));
                        output[i * 2] = (byte)sample16;
                        output[i * 2 + 1] = (byte)(sample16 >> 8);
                    }
                }
                pcm.Write(output, 0, output.Length);
            }
            finally { Check(capture.ReleaseBuffer(frames)); }
            Check(capture.GetNextPacketSize(out frames));
        }
    }

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    internal class MMDeviceEnumerator { }

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDeviceEnumerator
    {
        [PreserveSig] int EnumAudioEndpoints(int flow, uint mask, out IntPtr collection);
        [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice device);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDevice
    {
        [PreserveSig] int Activate(ref Guid iid, uint context, IntPtr parameters, [MarshalAs(UnmanagedType.IUnknown)] out object instance);
    }

    [ComImport, Guid("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioClient
    {
        [PreserveSig] int Initialize(int share, uint flags, long duration, long periodicity, IntPtr format, IntPtr session);
        [PreserveSig] int GetBufferSize(out uint frames);
        [PreserveSig] int GetStreamLatency(out long latency);
        [PreserveSig] int GetCurrentPadding(out uint frames);
        [PreserveSig] int IsFormatSupported(int share, IntPtr format, out IntPtr closest);
        [PreserveSig] int GetMixFormat(out IntPtr format);
        [PreserveSig] int GetDevicePeriod(out long normal, out long minimum);
        [PreserveSig] int Start();
        [PreserveSig] int Stop();
        [PreserveSig] int Reset();
        [PreserveSig] int SetEventHandle(IntPtr handle);
        [PreserveSig] int GetService(ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object instance);
    }

    [ComImport, Guid("C8ADBD64-E71E-48A0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAudioCaptureClient
    {
        [PreserveSig] int GetBuffer(out IntPtr data, out uint frames, out uint flags, out ulong position, out ulong qpc);
        [PreserveSig] int ReleaseBuffer(uint frames);
        [PreserveSig] int GetNextPacketSize(out uint frames);
    }
}

internal sealed class VoiceResult
{
    internal byte[] Data;
    internal double DurationMs, Peak;
    internal DateTime CreatedAt = DateTime.UtcNow;
}

internal static class VoiceSessions
{
    private static VoiceCapture active;
    private static Guid activeId;
    private static readonly Dictionary<Guid, VoiceResult> Results = new Dictionary<Guid, VoiceResult>();

    private static string Text(Dictionary<string, object> data, string key)
    {
        object value;
        return data.TryGetValue(key, out value) && value != null ? Convert.ToString(value, CultureInfo.InvariantCulture) : "";
    }

    internal static object Handle(Dictionary<string, object> data, string request)
    {
        Guid id;
        if (!Guid.TryParse(Text(data, "id"), out id)) throw new ArgumentException("Неверный идентификатор записи");
        switch (Text(data, "action"))
        {
            case "start":
                var stale = new List<Guid>();
                foreach (var pair in Results) if (pair.Value.CreatedAt < DateTime.UtcNow.AddMinutes(-5)) stale.Add(pair.Key);
                foreach (Guid oldId in stale) Results.Remove(oldId);
                if (active != null) { active.Cancel(); active.Dispose(); active = null; }
                var capture = new VoiceCapture();
                capture.Start();
                active = capture; activeId = id;
                return new { ok = true, requestId = request, sampleRate = capture.SampleRate };
            case "stop":
                if (active == null || activeId != id) throw new IOException("Запись микрофона не найдена");
                VoiceCapture ended = active; active = null;
                VoiceResult result;
                try { result = ended.End(); }
                finally { ended.Dispose(); }
                Results[id] = result;
                return new { ok = true, requestId = request, bytes = result.Data.Length, durationMs = result.DurationMs, peak = result.Peak };
            case "read":
                VoiceResult saved;
                int offset;
                if (!Results.TryGetValue(id, out saved)) throw new IOException("Запись микрофона не найдена");
                if (!Int32.TryParse(Text(data, "offset"), out offset) || offset < 0 || offset >= saved.Data.Length)
                    throw new ArgumentException("Неверное смещение аудиоданных");
                int length = Math.Min(180000, saved.Data.Length - offset);
                return new { ok = true, requestId = request, data = Convert.ToBase64String(saved.Data, offset, length), nextOffset = offset + length };
            case "discard":
                if (active != null && activeId == id) { active.Cancel(); active.Dispose(); active = null; }
                Results.Remove(id);
                return new { ok = true, requestId = request };
            default:
                throw new ArgumentException("Неизвестная команда микрофона");
        }
    }
}
