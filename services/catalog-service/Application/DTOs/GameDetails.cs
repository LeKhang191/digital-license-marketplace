using System.Text.Json;
namespace Catalog.Api.Application.DTOs;

public sealed class GameDetails
{
    public string? System { get; set; }
    public string? ProductType { get; set; }
    public Guid? BaseGameId { get; set; }
    public string? Genres { get; set; }
    public string? Developer { get; set; }
    public string? Publisher { get; set; }
    public string? ReleaseDate { get; set; }
    public string? Languages { get; set; }
    public string? Features { get; set; }
    public string? Players { get; set; }
    public string? TrailerUrl { get; set; }
    public string? MinimumRequirements { get; set; }
    public string? RecommendedRequirements { get; set; }
    public string? EditionContents { get; set; }
    public bool IsValid(string? platform)
    {
        if (System is not (null or "PC" or "PS4" or "PS5" or "Xbox One" or "Xbox Series" or "Switch" or "Switch 2")) return false;
        if (ProductType is not (null or "Base Game" or "DLC" or "Expansion" or "Bundle")) return false;
        if ((ProductType is "DLC" or "Expansion") != BaseGameId.HasValue) return false;
        if (BaseGameId == Guid.Empty) return false;
        if (ReleaseDate is not null && !DateOnly.TryParseExact(ReleaseDate, "yyyy-MM-dd", global::System.Globalization.CultureInfo.InvariantCulture, global::System.Globalization.DateTimeStyles.None, out _)) return false;
        if (TrailerUrl is not null && !ValidTrailer(TrailerUrl)) return false;
        if (System is not null && platform is not null && !Compatible(System, platform)) return false;
        return new[] {Genres, Developer, Publisher, Languages, Features, Players, MinimumRequirements, RecommendedRequirements, EditionContents}.All(v => v is null || v.Length <= 2000);
    }
    private static bool ValidTrailer(string value)
    {
        if (value.Length > 1000 || !Uri.TryCreate(value, UriKind.Absolute, out var uri) || uri.Scheme != "https" || !uri.IsDefaultPort || uri.UserInfo.Length > 0 || uri.Fragment.Length > 0) return false;
        return (uri.IdnHost is "www.youtube.com" or "youtube.com") && uri.AbsolutePath == "/watch" && global::System.Text.RegularExpressions.Regex.IsMatch(uri.Query, @"^\?v=[A-Za-z0-9_-]{11}$")
            || uri.IdnHost == "youtu.be" && uri.Query.Length == 0 && global::System.Text.RegularExpressions.Regex.IsMatch(uri.AbsolutePath, @"^/[A-Za-z0-9_-]{11}$");
    }
    public static bool Compatible(string system, string platform) => platform.Trim().ToLowerInvariant() switch
    {
        "steam" or "pc" or "gog" or "epic" or "epic games" or "ea app" or "ubisoft connect" => system == "PC",
        "playstation" => system is "PS4" or "PS5",
        "xbox" => system is "Xbox One" or "Xbox Series",
        "nintendo" => system is "Switch" or "Switch 2",
        _ => true
    };
    public static GameDetails? Read(string? json, string? platform)
    {
        var value = json is null ? null : JsonSerializer.Deserialize<GameDetails>(json);
        if (value is not null) return value;
        return platform?.Trim().ToLowerInvariant() is ("steam" or "pc" or "gog" or "epic" or "epic games" or "ea app" or "ubisoft connect") ? new GameDetails { System = "PC" } : null;
    }
}
