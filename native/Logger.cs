using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Web.Script.Serialization;

internal static class Logger
{
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    private static readonly UTF8Encoding Utf8 = new UTF8Encoding(false);
    private static readonly string Root = Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, ".."));
    private static readonly string LogPath = Path.Combine(Root, "логи.txt");
    private static readonly string FeedbackPath = Path.Combine(Root, "проверки.jsonl");
    private static readonly string Recordings = Path.Combine(Root, "записи");
    private static readonly string Pending = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "pending");
    private static readonly string Ffmpeg = @"C:\Program Files\ffmpeg\bin\ffmpeg.exe";
    private static readonly Dictionary<string, DateTime> Sessions = new Dictionary<string, DateTime>();
    private static readonly object CleanupLock = new object();
    private static readonly object LogLock = new object();

    private static void AppendLog(string line)
    {
        lock (LogLock)
        {
            using (var file = new FileStream(LogPath, FileMode.Append, FileAccess.Write, FileShare.ReadWrite))
            using (var writer = new StreamWriter(file, Utf8)) writer.WriteLine(line);
        }
    }

    private static void OutputLog(string eventName, string detail)
    {
        try { AppendLog(DateTime.Now.ToString("dd.MM.yyyy, HH:mm:ss", CultureInfo.InvariantCulture) + " | " + eventName + " | " + detail); }
        catch (IOException) { }
    }

    private static bool ReadExactly(Stream stream, byte[] bytes)
    {
        int offset = 0;
        while (offset < bytes.Length)
        {
            int count = stream.Read(bytes, offset, bytes.Length - offset);
            if (count == 0) return false;
            offset += count;
        }
        return true;
    }

    private static string Text(Dictionary<string, object> data, string key)
    {
        object result;
        return data.TryGetValue(key, out result) && result != null ? Convert.ToString(result, CultureInfo.InvariantCulture) : "";
    }

    private static void Reply(Stream output, object value)
    {
        byte[] bytes = Utf8.GetBytes(Json.Serialize(value));
        byte[] length = BitConverter.GetBytes(bytes.Length);
        output.Write(length, 0, length.Length);
        output.Write(bytes, 0, bytes.Length);
        output.Flush();
    }

    private static void SaveFeedback(Dictionary<string, object> data)
    {
        Guid callId;
        if (!Guid.TryParse(Text(data, "callId"), out callId)) throw new ArgumentException("Invalid call id");
        string eventName = Text(data, "event");
        if (!new[] { "proposal", "review", "final", "audio", "hangup_proposal", "hangup_review", "manual_label" }.Contains(eventName)) throw new ArgumentException("Invalid feedback event");
        var entry = new { at = DateTime.UtcNow.ToString("o"), callId = callId.ToString(), eventId = Text(data, "eventId"), eventName = eventName,
            proposal = Text(data, "proposal"), decision = Text(data, "decision"), actual = Text(data, "actual"),
            transcript = Text(data, "transcript"), basis = Text(data, "basis"), similarity = Text(data, "similarity"), support = Text(data, "support"), file = Text(data, "file"), seconds = Text(data, "seconds") };
        long previousLength = File.Exists(FeedbackPath) ? new FileInfo(FeedbackPath).Length : 0;
        string line = Json.Serialize(entry);
        File.AppendAllText(FeedbackPath, line + Environment.NewLine, Utf8);
        LearningHistory.FeedbackAppended(FeedbackPath, line, previousLength);
    }

    private static int Cleanup(DateTime cutoff)
    {
        int deleted = 0;
        lock (CleanupLock)
        {
            Directory.CreateDirectory(Recordings);
            foreach (string file in Directory.GetFiles(Recordings, "*.mp3"))
            {
                DateTime recorded;
                string stem = Path.GetFileNameWithoutExtension(file);
                if (stem.Length < 23) continue;
                string name = stem.Substring(0, 23);
                if (!DateTime.TryParseExact(name, "yyyy-MM-dd_HH-mm-ss-fff", CultureInfo.InvariantCulture, DateTimeStyles.AssumeLocal, out recorded)) continue;
                try { if (recorded.ToUniversalTime() < cutoff) { File.Delete(file); deleted++; } }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
        }
        return deleted;
    }

    private static void DeletePending(string id)
    {
        foreach (string extension in new[] { ".webm", ".mp3" })
        {
            string path = Path.Combine(Pending, id + extension);
            if (File.Exists(path)) File.Delete(path);
        }
        Sessions.Remove(id);
    }

    private static string Recording(Dictionary<string, object> data)
    {
        Guid guid;
        if (!Guid.TryParse(Text(data, "id"), out guid)) throw new ArgumentException("Invalid recording id");
        string id = guid.ToString("N");
        string input = Path.Combine(Pending, id + ".webm");
        string output = Path.Combine(Pending, id + ".mp3");
        string action = Text(data, "action");
        if (action == "discard") { DeletePending(id); return ""; }
        if (action == "begin")
        {
            long milliseconds;
            if (!long.TryParse(Text(data, "startedAt"), NumberStyles.Integer, CultureInfo.InvariantCulture, out milliseconds)) throw new ArgumentException("Invalid recording time");
            DateTime started = new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc).AddMilliseconds(milliseconds);
            if (started < DateTime.UtcNow.AddDays(-1) || started > DateTime.UtcNow.AddMinutes(5)) throw new ArgumentException("Recording time out of range");
            Directory.CreateDirectory(Pending);
            Directory.CreateDirectory(Recordings);
            using (File.Create(input)) { }
            Sessions[id] = started;
            return "";
        }
        DateTime time;
        if (!Sessions.TryGetValue(id, out time)) throw new ArgumentException("Recording session is missing");
        if (action == "chunk")
        {
            byte[] chunk = Convert.FromBase64String(Text(data, "data"));
            if (chunk.Length > 30000) throw new ArgumentException("Recording chunk too large");
            using (FileStream stream = new FileStream(input, FileMode.Append, FileAccess.Write, FileShare.Read)) stream.Write(chunk, 0, chunk.Length);
            return "";
        }
        if (action != "end") throw new ArgumentException("Unknown recording action");
        try
        {
            if (new FileInfo(input).Length == 0) throw new IOException("Empty recording");
            var info = new ProcessStartInfo
            {
                FileName = Ffmpeg,
                Arguments = "-hide_banner -loglevel error -nostdin -y -i \"" + input + "\" -vn -ac 1 -codec:a libmp3lame -b:a 64k \"" + output + "\"",
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardError = true
            };
            using (Process process = Process.Start(info))
            {
                string error = process.StandardError.ReadToEnd();
                process.WaitForExit();
                if (process.ExitCode != 0) throw new IOException("MP3 conversion failed: " + error);
            }
            string name = time.ToLocalTime().ToString("yyyy-MM-dd_HH-mm-ss-fff", CultureInfo.InvariantCulture);
            string destination = Path.Combine(Recordings, name + ".mp3");
            if (File.Exists(destination)) destination = Path.Combine(Recordings, name + "_" + id.Substring(0, 8) + ".mp3");
            File.Move(output, destination);
            File.SetLastWriteTimeUtc(destination, time);
            return Path.GetFileName(destination);
        }
        finally { DeletePending(id); }
    }

    private static void Main(string[] args)
    {
        using (Stream input = Console.OpenStandardInput())
        using (Stream output = Console.OpenStandardOutput())
        {
            byte[] header = new byte[4];
            while (ReadExactly(input, header))
            {
                int size = BitConverter.ToInt32(header, 0);
                if (size <= 0 || size > 1048576) return;
                byte[] payload = new byte[size];
                if (!ReadExactly(input, payload)) return;
                string request = null;
                try
                {
                    var data = Json.Deserialize<Dictionary<string, object>>(Utf8.GetString(payload));
                    request = Text(data, "requestId");
                    if (Text(data, "kind") == "cleanup")
                    {
                        long milliseconds;
                        if (!long.TryParse(Text(data, "before"), out milliseconds)) throw new ArgumentException("Invalid cleanup date");
                        DateTime cutoff = new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc).AddMilliseconds(milliseconds);
                        if (cutoff != DateTime.Today.ToUniversalTime()) throw new ArgumentException("Cleanup must use today's local midnight");
                        Reply(output, new { ok = true, requestId = request, deleted = Cleanup(cutoff) });
                    }
                    else if (Text(data, "kind") == "output")
                        Reply(output, OutputSessions.Handle(data, request, OutputLog));
                    else if (Text(data, "kind") == "voice-library")
                        Reply(output, VoiceLibrary.Handle(data, request));
                    else if (Text(data, "kind") == "voice")
                        Reply(output, VoiceSessions.Handle(data, request));
                    else if (Text(data, "kind") == "learning")
                        Reply(output, new { ok = true, requestId = request, examples = LearningHistory.GetExamples(FeedbackPath) });
                    else if (Text(data, "kind") == "feedback")
                    {
                        SaveFeedback(data);
                        Reply(output, new { ok = true, requestId = request });
                    }
                    else if (Text(data, "kind") == "recording")
                    {
                        string file = Recording(data);
                        Reply(output, new { ok = true, requestId = request, file = file });
                    }
                    else
                    {
                        string line = Text(data, "line").Replace("\r", " ").Replace("\n", " ");
                        if (line.Length == 0 || line.Length > 1200) throw new ArgumentException("Invalid log line");
                        AppendLog(line);
                        Reply(output, new { ok = true });
                    }
                }
                catch (Exception error) { Reply(output, new { ok = false, requestId = request, error = error.Message }); }
            }
        }
    }
}
