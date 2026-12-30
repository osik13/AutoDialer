using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Web.Script.Serialization;

internal static class VoiceLibrary
{
    private static readonly string Folder = Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "..", "голосовые записи"));
    private static readonly string IndexName = "индекс.json";
    private static readonly UTF8Encoding Utf8 = new UTF8Encoding(false);
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    private static readonly HashSet<string> Extensions = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
    { ".wav", ".webm", ".mp3", ".ogg", ".opus", ".m4a", ".mp4", ".aac", ".flac", ".aiff", ".aif", ".wma" };
    private static readonly Dictionary<Guid, Upload> Uploads = new Dictionary<Guid, Upload>();

    private sealed class Upload : IDisposable
    {
        internal readonly string Name;
        internal readonly int Length;
        internal readonly MemoryStream Data = new MemoryStream();
        internal readonly DateTime CreatedAt = DateTime.UtcNow;
        internal Upload(string name, int length) { Name = name; Length = length; }
        public void Dispose() { Data.Dispose(); }
    }

    private static string Text(Dictionary<string, object> data, string key)
    {
        object value;
        return data.TryGetValue(key, out value) && value != null ? Convert.ToString(value, CultureInfo.InvariantCulture) : "";
    }

    private static int Number(Dictionary<string, object> data, string key)
    {
        int value;
        if (!Int32.TryParse(Text(data, key), NumberStyles.Integer, CultureInfo.InvariantCulture, out value) || value < 0)
            throw new ArgumentException("Неверное число: " + key);
        return value;
    }

    private static Guid Id(Dictionary<string, object> data)
    {
        Guid id;
        if (!Guid.TryParse(Text(data, "id"), out id)) throw new ArgumentException("Неверный идентификатор выгрузки");
        return id;
    }

    private static void EnsureFolder()
    {
        Directory.CreateDirectory(Folder);
        if ((File.GetAttributes(Folder) & FileAttributes.ReparsePoint) != 0)
            throw new IOException("Папка голосовых записей не должна быть ссылкой");
    }

    private static string FilePath(string name, bool index = false)
    {
        if (String.IsNullOrWhiteSpace(name) || name.Length > 180 || Path.GetFileName(name) != name ||
            name.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 ||
            (!index && !Extensions.Contains(Path.GetExtension(name))) || (index && name != IndexName))
            throw new ArgumentException("Недопустимое имя файла голосовой записи");
        string path = Path.Combine(Folder, name);
        if (File.Exists(path) && (File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
            throw new IOException("Файл голосовой записи не должен быть ссылкой");
        return path;
    }

    private static void WriteAtomic(string path, byte[] bytes)
    {
        string temporary = Path.Combine(Folder, "." + Guid.NewGuid().ToString("N") + ".tmp");
        try
        {
            File.WriteAllBytes(temporary, bytes);
            if (File.Exists(path)) File.Replace(temporary, path, null);
            else File.Move(temporary, path);
        }
        finally { if (File.Exists(temporary)) File.Delete(temporary); }
    }

    private static void Discard(Guid id)
    {
        Upload upload;
        if (Uploads.TryGetValue(id, out upload)) { Uploads.Remove(id); upload.Dispose(); }
    }

    private static object ReadIndex()
    {
        string path = FilePath(IndexName, true);
        if (!File.Exists(path) || new FileInfo(path).Length > 262144) return null;
        try { return Json.DeserializeObject(File.ReadAllText(path, Utf8)); }
        catch (ArgumentException) { return null; }
        catch (InvalidOperationException) { return null; }
    }

    internal static object Handle(Dictionary<string, object> data, string request)
    {
        string action = Text(data, "action");
        EnsureFolder();
        if (action == "list")
        {
            var files = new DirectoryInfo(Folder).EnumerateFiles()
                .Where(file => Extensions.Contains(file.Extension) && (file.Attributes & FileAttributes.ReparsePoint) == 0 &&
                    file.Length > 128 && file.Length <= Int32.MaxValue)
                .OrderBy(file => file.Name, StringComparer.OrdinalIgnoreCase)
                .Select(file => new { name = file.Name, bytes = file.Length, modifiedAt = (file.LastWriteTimeUtc - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds }).ToArray();
            return new { ok = true, requestId = request, files, index = ReadIndex() };
        }
        if (action == "read")
        {
            string path = FilePath(Text(data, "name"));
            int offset = Number(data, "offset");
            using (var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read))
            {
                if (offset >= stream.Length) throw new IOException("Недопустимое смещение аудиофайла");
                int length = (int)Math.Min(180000, stream.Length - offset);
                byte[] bytes = new byte[length];
                stream.Position = offset;
                int total = 0;
                while (total < length)
                {
                    int read = stream.Read(bytes, total, length - total);
                    if (read == 0) throw new IOException("Аудиофайл изменился во время загрузки");
                    total += read;
                }
                return new { ok = true, requestId = request, data = Convert.ToBase64String(bytes), nextOffset = offset + length, bytes = stream.Length };
            }
        }
        if (action == "write-index")
        {
            object index;
            if (!data.TryGetValue("index", out index) || index == null) throw new ArgumentException("Нет индекса записей");
            byte[] bytes = Utf8.GetBytes(Json.Serialize(index));
            if (bytes.Length > 262144) throw new IOException("Слишком большой индекс записей");
            WriteAtomic(FilePath(IndexName, true), bytes);
            return new { ok = true, requestId = request, folder = Folder };
        }

        Guid id = Id(data);
        Upload upload;
        switch (action)
        {
            case "write-begin":
                foreach (Guid old in Uploads.Where(pair => pair.Value.CreatedAt < DateTime.UtcNow.AddMinutes(-10)).Select(pair => pair.Key).ToArray()) Discard(old);
                string name = Text(data, "name");
                FilePath(name);
                int lengthExpected = Number(data, "bytes");
                if (lengthExpected <= 128) throw new ArgumentException("Пустая голосовая запись");
                Discard(id);
                Uploads[id] = new Upload(name, lengthExpected);
                break;
            case "write-chunk":
                if (!Uploads.TryGetValue(id, out upload)) throw new IOException("Выгрузка не начата");
                byte[] chunk = Convert.FromBase64String(Text(data, "data"));
                if (chunk.Length > 300000 || upload.Data.Length + chunk.Length > upload.Length)
                    throw new IOException("Некорректный размер аудиоданных");
                upload.Data.Write(chunk, 0, chunk.Length);
                break;
            case "write-end":
                if (!Uploads.TryGetValue(id, out upload)) throw new IOException("Выгрузка не начата");
                try
                {
                    if (upload.Data.Length != upload.Length) throw new IOException("Неполная голосовая запись");
                    WriteAtomic(FilePath(upload.Name), upload.Data.ToArray());
                }
                finally { Discard(id); }
                break;
            case "discard":
                Discard(id);
                break;
            default:
                throw new ArgumentException("Неизвестная команда голосовых записей");
        }
        return new { ok = true, requestId = request };
    }
}
