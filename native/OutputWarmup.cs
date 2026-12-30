using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

internal static class OutputWarmup
{
    private static readonly object Gate = new object();
    private static volatile bool wanted;
    private static Thread worker;
    private static Action<string, string> log;
    private static Clip current;
    private static Guid lastId;
    private static string lastState = "stopped";
    private static string lastError = "";

    internal static void Start(Action<string, string> logger)
    {
        lock (Gate)
        {
            wanted = true; log = logger;
            if (worker != null) return;
            worker = new Thread(Run) { IsBackground = true, Name = "OTL audio output" };
            worker.SetApartmentState(ApartmentState.MTA);
            worker.Start();
        }
    }

    internal static void Stop()
    {
        lock (Gate) { wanted = false; StopClip(Guid.Empty); }
    }

    internal static void Play(Guid id, byte[] wav, double volume)
    {
        var clip = new Clip(id, wav, volume);
        lock (Gate)
        {
            StopClip(Guid.Empty);
            current = clip;
            lastError = "";
        }
    }

    internal static void StopClip(Guid id)
    {
        lock (Gate)
        {
            if (current != null && (id == Guid.Empty || current.Id == id))
            {
                lastId = current.Id; lastState = "stopped"; current = null;
            }
        }
    }

    internal static void SetVolume(double volume)
    {
        lock (Gate) { if (current != null) current.Volume = Math.Max(0, Math.Min(1, volume)); }
    }

    internal static object Status(Guid id, string request)
    {
        lock (Gate)
        {
            if (current != null && current.Id == id)
                return new { ok = true, requestId = request, state = current.Started ? "playing" : "waiting", durationMs = current.DurationMs };
            if (lastId == id)
                return new { ok = true, requestId = request, state = lastState, error = lastError };
            return new { ok = true, requestId = request, state = "stopped" };
        }
    }

    private static void Run()
    {
        VoiceCapture.IMMDeviceEnumerator enumerator = null;
        VoiceCapture.IMMDevice device = null;
        VoiceCapture.IAudioClient client = null;
        IAudioRenderClient render = null;
        IntPtr format = IntPtr.Zero;
        bool started = false, failed = false;
        Stopwatch timer = Stopwatch.StartNew();
        try
        {
            enumerator = (VoiceCapture.IMMDeviceEnumerator)new VoiceCapture.MMDeviceEnumerator();
            VoiceCapture.Check(enumerator.GetDefaultAudioEndpoint(0, 1, out device));
            object instance;
            Guid iid = typeof(VoiceCapture.IAudioClient).GUID;
            VoiceCapture.Check(device.Activate(ref iid, 23, IntPtr.Zero, out instance));
            client = (VoiceCapture.IAudioClient)instance;
            VoiceCapture.Check(client.GetMixFormat(out format));
            int tag = (ushort)Marshal.ReadInt16(format, 0);
            int channels = (ushort)Marshal.ReadInt16(format, 2);
            int rate = Marshal.ReadInt32(format, 4);
            int align = (ushort)Marshal.ReadInt16(format, 12);
            int bits = (ushort)Marshal.ReadInt16(format, 14);
            if (tag == 65534) tag = Marshal.ReadInt32(format, 24);
            if (channels < 1 || rate < 1 || (tag != 1 && tag != 3) ||
                (tag == 3 && bits != 32) || (tag == 1 && bits != 16 && bits != 24 && bits != 32))
                throw new IOException("Неподдерживаемый формат аудиовыхода Windows");
            VoiceCapture.Check(client.Initialize(0, 0, 500000, 0, format, IntPtr.Zero));
            uint size;
            VoiceCapture.Check(client.GetBufferSize(out size));
            iid = typeof(IAudioRenderClient).GUID;
            VoiceCapture.Check(client.GetService(ref iid, out instance));
            render = (IAudioRenderClient)instance;
            if (!wanted) return;
            IntPtr initial; VoiceCapture.Check(render.GetBuffer(size, out initial));
            VoiceCapture.Check(render.ReleaseBuffer(size, 2));
            VoiceCapture.Check(client.Start());
            started = true;
            log("voice_output_ready", "wait_ms=" + timer.ElapsedMilliseconds);
            while (wanted)
            {
                uint padding;
                VoiceCapture.Check(client.GetCurrentPadding(out padding));
                if (padding < size) Write(render, size - padding, channels, rate, align, bits, tag);
                Thread.Sleep(10);
            }
        }
        catch (Exception error)
        {
            failed = true;
            lock (Gate)
            {
                if (current != null) { lastId = current.Id; lastState = "error"; lastError = error.Message; current = null; }
            }
            log("voice_output_error", error.Message);
        }
        finally
        {
            if (started && client != null) try { client.Stop(); } catch { }
            if (format != IntPtr.Zero) Marshal.FreeCoTaskMem(format);
            VoiceCapture.Release(render); VoiceCapture.Release(client); VoiceCapture.Release(device); VoiceCapture.Release(enumerator);
            lock (Gate)
            {
                worker = null;
                if (wanted && !failed) Start(log);
            }
        }
    }

    private static void Write(IAudioRenderClient render, uint frames, int channels, int rate, int align, int bits, int tag)
    {
        if (frames == 0) return;
        IntPtr buffer;
        VoiceCapture.Check(render.GetBuffer(frames, out buffer));
        uint flags = 2; // silent
        try
        {
            lock (Gate)
            {
                if (current == null) return;
                Clip clip = current;
                int count = checked((int)frames);
                var output = new byte[count * align];
                int width = bits / 8;
                double step = (double)clip.Rate / rate;
                for (int i = 0; i < count && clip.Position < clip.Frames; i++)
                {
                    if (!clip.Started)
                    {
                        clip.Started = true;
                        log("voice_native_playback_started", "id=" + clip.Id + "; duration_ms=" + Math.Round(clip.DurationMs));
                    }
                    int frame = (int)clip.Position;
                    int next = Math.Min(clip.Frames - 1, frame + 1);
                    double fraction = clip.Position - frame;
                    for (int c = 0; c < channels; c++)
                    {
                        int inputChannel = clip.Channels == 1 ? 0 : Math.Min(c, clip.Channels - 1);
                        double a = clip.Sample(frame, inputChannel), b = clip.Sample(next, inputChannel);
                        double value = Math.Max(-1, Math.Min(1, (a + (b - a) * fraction) * clip.Volume));
                        int offset = i * align + c * width;
                        if (tag == 3)
                        {
                            int v = new FloatBits { Float = (float)value }.Bits;
                            for (int j = 0; j < 4; j++) output[offset + j] = (byte)(v >> (8 * j));
                        }
                        else
                        {
                            long max = 1L << (bits - 1);
                            int v = (int)(value * (value < 0 ? max : max - 1));
                            for (int j = 0; j < width; j++) output[offset + j] = (byte)(v >> (8 * j));
                        }
                    }
                    clip.Position += step;
                }
                Marshal.Copy(output, 0, buffer, output.Length);
                flags = 0;
                if (clip.Position >= clip.Frames)
                { lastId = clip.Id; lastState = "ended"; current = null; }
            }
        }
        finally { VoiceCapture.Check(render.ReleaseBuffer(frames, flags)); }
    }

    [StructLayout(LayoutKind.Explicit)]
    private struct FloatBits { [FieldOffset(0)] internal float Float; [FieldOffset(0)] internal int Bits; }

    private sealed class Clip
    {
        internal readonly Guid Id;
        internal readonly byte[] Data;
        internal readonly int Rate, Channels, Frames;
        internal double Position, Volume;
        internal bool Started;
        private readonly int offset;
        internal double DurationMs { get { return Frames * 1000.0 / Rate; } }

        internal Clip(Guid id, byte[] wav, double volume)
        {
            Id = id; Data = wav; Volume = Math.Max(0, Math.Min(1, volume));
            if (wav.Length < 44 || Encoding.ASCII.GetString(wav,0,4)!="RIFF" || Encoding.ASCII.GetString(wav,8,4)!="WAVE")
                throw new IOException("Нужна запись WAV");
            int channels=0, rate=0, bits=0, format=0, dataOffset=0, dataLength=0;
            for (int i=12;i+8<=wav.Length;)
            {
                string name=Encoding.ASCII.GetString(wav,i,4);
                int length=BitConverter.ToInt32(wav,i+4);
                if (length<0 || length>wav.Length-i-8) throw new IOException("Повреждённая запись WAV");
                if (name=="fmt " && length>=16)
                {
                    format=BitConverter.ToInt16(wav,i+8); channels=BitConverter.ToInt16(wav,i+10);
                    rate=BitConverter.ToInt32(wav,i+12); bits=BitConverter.ToInt16(wav,i+22);
                }
                if (name=="data"){dataOffset=i+8;dataLength=length;}
                i+=8+length+(length&1);
            }
            if(format!=1||bits!=16||channels<1||rate<1||dataOffset==0||dataLength<channels*2)
                throw new IOException("Неподдерживаемый формат WAV");
            Channels=channels;Rate=rate;offset=dataOffset;Frames=dataLength/(Channels*2);
        }

        internal double Sample(int frame,int channel) { return BitConverter.ToInt16(Data,offset+(frame*Channels+channel)*2)/32768.0; }
    }

    [ComImport, Guid("F294ACFC-3146-4483-A7BF-ADDCA7C260E2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAudioRenderClient
    {
        [PreserveSig] int GetBuffer(uint frames, out IntPtr data);
        [PreserveSig] int ReleaseBuffer(uint frames, uint flags);
    }
}

internal static class OutputSessions
{
    private static readonly Dictionary<Guid, MemoryStream> Uploads = new Dictionary<Guid, MemoryStream>();
    private static string Text(Dictionary<string,object> data,string key)
    {object value;return data.TryGetValue(key,out value)&&value!=null?Convert.ToString(value,CultureInfo.InvariantCulture):"";}

    internal static object Handle(Dictionary<string,object> data,string request,Action<string,string> log)
    {
        string action=Text(data,"action");
        if(action=="warm"){OutputWarmup.Start(log);return new {ok=true,requestId=request};}
        if(action=="release"){OutputWarmup.Stop();foreach(MemoryStream pending in Uploads.Values)pending.Dispose();Uploads.Clear();return new {ok=true,requestId=request};}
        double volume;
        if(!Double.TryParse(Text(data,"volume"),NumberStyles.Float,CultureInfo.InvariantCulture,out volume))volume=.65;
        if(action=="volume"){OutputWarmup.SetVolume(volume);return new {ok=true,requestId=request};}
        Guid id;
        if(!Guid.TryParse(Text(data,"id"),out id))throw new IOException("Неверный идентификатор воспроизведения");
        MemoryStream upload;
        switch(action)
        {
            case "begin":
                if(Uploads.TryGetValue(id,out upload))upload.Dispose();
                Uploads[id]=new MemoryStream();break;
            case "chunk":
                if(!Uploads.TryGetValue(id,out upload))throw new IOException("Аудиозапись не найдена");
                byte[] chunk=Convert.FromBase64String(Text(data,"data"));
                if(chunk.Length>300000)throw new IOException("Слишком большой аудиоблок");
                upload.Write(chunk,0,chunk.Length);break;
            case "play":
                if(!Uploads.TryGetValue(id,out upload))throw new IOException("Аудиозапись не найдена");
                Uploads.Remove(id);
                using(upload){OutputWarmup.Play(id,upload.ToArray(),volume);}
                OutputWarmup.Start(log);break;
            case "status":
                return OutputWarmup.Status(id,request);
            case "stop":
                if(Uploads.TryGetValue(id,out upload)){upload.Dispose();Uploads.Remove(id);}
                OutputWarmup.StopClip(id);break;
            default:throw new IOException("Неизвестная команда воспроизведения");
        }
        return new {ok=true,requestId=request};
    }
}
