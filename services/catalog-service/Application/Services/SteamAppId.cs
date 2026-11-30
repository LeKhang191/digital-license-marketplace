using System.Text.RegularExpressions;

namespace Catalog.Api.Application.Services;

// Parse a Steam identifier locally; never fetch the supplied URL.
public static class SteamAppId
{
    public static bool TryAppId(string? input, out int id)
    {
        id = 0;
        if (string.IsNullOrWhiteSpace(input)) return false;
        input = input.Trim();
        if (int.TryParse(input, out id)) return id > 0;
        if (!Uri.TryCreate(input, UriKind.Absolute, out var uri) ||
            uri.Scheme != "https" || uri.Host != "store.steampowered.com") return false;
        var match = Regex.Match(uri.AbsolutePath, @"^/app/([0-9]+)(?:/|$)");
        return match.Success && int.TryParse(match.Groups[1].Value, out id) && id > 0;
    }
}
