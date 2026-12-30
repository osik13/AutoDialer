using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Web.Script.Serialization;

internal static class LearningHistory
{
    private const int Limit = 300;
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    private static readonly HashSet<string> Labels = new HashSet<string> { "Перевод", "Анкета", "Перезвонить", "Не интересно", "Передумал/отложил", "Уже купил", "Недозвон", "Автоответчик", "ЧС" };
    private static readonly Dictionary<string, CallEvidence> Calls = new Dictionary<string, CallEvidence>();
    private static readonly HashSet<string> EventIds = new HashSet<string>();
    private static long sequence;
    private static long loadedLength = -1;

    private sealed class CallEvidence
    {
        public Dictionary<string, object> Proposal, Review, Final, HangupProposal, HangupReview, ManualLabel;
        public long Order;
    }

    internal sealed class Example
    {
        public string callId { get; set; }
        public string text { get; set; }
        public string label { get; set; }
        public bool negative { get; set; }
        public string source { get; set; }
    }

    private static string Text(Dictionary<string, object> entry, string name)
    {
        object value;
        return entry != null && entry.TryGetValue(name, out value) && value != null ? Convert.ToString(value) : "";
    }

    private static string FirstText(params Dictionary<string, object>[] entries)
    {
        foreach (var entry in entries)
        {
            string text = Text(entry, "transcript").Trim();
            if (text.Length != 0) return text.Length <= 800 ? text : text.Substring(text.Length - 800);
        }
        return "";
    }

    private static bool HumanDecision(string decision)
    {
        return decision == "yes" || decision == "no" || decision == "manual";
    }

    private static void Remember(Dictionary<string, object> entry)
    {
        string id = Text(entry, "callId"), eventId = Text(entry, "eventId"), kind = Text(entry, "eventName");
        if (id.Length == 0 || kind == "audio" || (eventId.Length != 0 && !EventIds.Add(eventId))) return;
        CallEvidence call;
        if (!Calls.TryGetValue(id, out call)) { call = new CallEvidence(); Calls[id] = call; }
        switch (kind)
        {
            case "proposal": call.Proposal = entry; break;
            case "review": call.Review = entry; break;
            case "final": call.Final = entry; break;
            case "hangup_proposal": call.HangupProposal = entry; break;
            case "hangup_review": call.HangupReview = entry; break;
            case "manual_label": call.ManualLabel = entry; break;
            default: return;
        }
        call.Order = ++sequence;
    }

    private static void Load(string path)
    {
        long length = File.Exists(path) ? new FileInfo(path).Length : 0;
        if (loadedLength == length) return;
        Calls.Clear(); EventIds.Clear(); sequence = 0;
        if (File.Exists(path))
        {
            foreach (string line in File.ReadLines(path))
            {
                try { Remember(Json.Deserialize<Dictionary<string, object>>(line)); }
                catch (ArgumentException) { }
                catch (InvalidOperationException) { }
            }
        }
        loadedLength = length;
    }

    internal static void FeedbackAppended(string path, string line, long previousLength)
    {
        if (loadedLength != previousLength) return;
        Remember(Json.Deserialize<Dictionary<string, object>>(line));
        loadedLength = new FileInfo(path).Length;
    }

    private static Example Make(string id, string label, string transcript, bool negative, string source)
    {
        if (!Labels.Contains(label) || transcript.Length < 4) return null;
        return new Example { callId = id, label = label, text = transcript, negative = negative, source = source };
    }

    private static IEnumerable<Example> Examples(string id, CallEvidence call)
    {
        string actual = "", source = "";
        Dictionary<string, object> positive = null;
        if (HumanDecision(Text(call.Final, "decision")) && Labels.Contains(Text(call.Final, "actual")))
        { positive = call.Final; actual = Text(positive, "actual"); source = "final"; }
        else if (Labels.Contains(Text(call.ManualLabel, "actual")))
        { positive = call.ManualLabel; actual = Text(positive, "actual"); source = "manual_label"; }
        else if (Text(call.Review, "decision") == "yes")
        { positive = call.Review; actual = Text(positive, "proposal"); source = "review"; }
        else if (Text(call.HangupReview, "decision") == "yes")
        { positive = call.HangupReview; actual = Text(positive, "proposal"); source = "hangup_review"; }

        if (positive != null)
        {
            string transcript = FirstText(positive, call.Final, call.ManualLabel, call.Review, call.Proposal, call.HangupReview, call.HangupProposal);
            // A refusal alone must not become a blacklist example if the actual request was missed by speech recognition.
            if (actual == "ЧС")
            {
                string normalized = transcript.ToLowerInvariant().Replace('ё', 'е');
                if (!normalized.Contains("не звони") && !normalized.Contains("прекратите звонить") && !normalized.Contains("удалите мой номер") && !normalized.Contains("еще раз позвонишь")) yield break;
            }
            var example = Make(id, actual, transcript, false, source);
            if (example != null) yield return example;
        }

        var rejected = new HashSet<string>();
        if (Text(call.Review, "decision") == "no")
        {
            string label = Text(call.Review, "proposal");
            var example = Make(id, label, FirstText(call.Review, call.Proposal, call.Final), true, "review_no");
            if (actual != label && example != null && rejected.Add(label)) yield return example;
        }
        if (Text(call.HangupReview, "decision") == "no")
        {
            string label = Text(call.HangupReview, "proposal");
            var example = Make(id, label, FirstText(call.HangupReview, call.HangupProposal), true, "hangup_no");
            if (actual != label && example != null && rejected.Add(label)) yield return example;
        }
        string proposed = Text(call.Proposal, "proposal");
        if (positive != null && actual != proposed && rejected.Add(proposed))
        {
            var example = Make(id, proposed, FirstText(call.Proposal, positive), true, "manual_correction");
            if (example != null) yield return example;
        }
    }

    internal static Example[] GetExamples(string path)
    {
        Load(path);
        return Calls.OrderByDescending(pair => pair.Value.Order)
                    .SelectMany(pair => Examples(pair.Key, pair.Value)).Take(Limit).ToArray();
    }
}
