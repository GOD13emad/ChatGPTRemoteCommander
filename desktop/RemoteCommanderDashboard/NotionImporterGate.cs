using System;
using System.IO;

namespace RemoteCommander;

// The owner-local stable Core install uses ordinary app/tools directories.
// Refuse redirected components before handing the credential importer to Node.
internal static class NotionImporterGate
{
    internal static string? Select(string localAppData)
    {
        if (string.IsNullOrWhiteSpace(localAppData) ||
            !Path.IsPathFullyQualified(localAppData))
            return null;

        try
        {
            var directory = new DirectoryInfo(Path.GetFullPath(localAppData));
            if (!IsOrdinary(directory)) return null;

            foreach (var component in new[] { "ChatGPTRemoteCommander", "app", "tools" })
            {
                directory = new DirectoryInfo(Path.Combine(directory.FullName, component));
                if (!IsOrdinary(directory)) return null;
            }

            var importer = new FileInfo(Path.Combine(directory.FullName, "notion-pat-import.mjs"));
            return importer.Exists && importer.Length > 0 &&
                !importer.Attributes.HasFlag(FileAttributes.ReparsePoint)
                ? importer.FullName : null;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException
            or ArgumentException or NotSupportedException)
        {
            return null;
        }
    }

    private static bool IsOrdinary(DirectoryInfo directory) =>
        directory.Exists && !directory.Attributes.HasFlag(FileAttributes.ReparsePoint);
}
