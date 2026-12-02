using Catalog.Api.Domain.Entities;
using System.Text.Json;
namespace Catalog.Api.Application.DTOs;

public static class OfficialStoreLinks
{
    public static bool IsAllowed(string value, string? platform)
    {
        if (!Uri.TryCreate(value.Trim(), UriKind.Absolute, out var uri) || uri.Scheme != "https" ||
            !uri.IsDefaultPort || uri.UserInfo.Length != 0 || uri.Query.Length != 0 || uri.Fragment.Length != 0)
            return false;
        var host = uri.IdnHost.ToLowerInvariant();
        return platform?.Trim().ToLowerInvariant() switch
        {
            "steam" => host == "store.steampowered.com" && System.Text.RegularExpressions.Regex.IsMatch(uri.AbsolutePath, @"^/app/[1-9][0-9]*(/[^/]+)?/?$"),
            "epic" or "epic games" => host == "store.epicgames.com" && uri.AbsolutePath.Contains("/p/", StringComparison.Ordinal),
            "gog" => (host is "www.gog.com" or "gog.com") && uri.AbsolutePath.Contains("/game/", StringComparison.Ordinal),
            "xbox" => (host is "www.xbox.com" or "xbox.com") && uri.AbsolutePath.Contains("/games/store/", StringComparison.Ordinal),
            "playstation" => host == "store.playstation.com" && (uri.AbsolutePath.Contains("/product/", StringComparison.Ordinal) || uri.AbsolutePath.Contains("/concept/", StringComparison.Ordinal)),
            "nintendo" => (host is "www.nintendo.com" or "nintendo.com") && uri.AbsolutePath.Contains("/store/products/", StringComparison.Ordinal),
            "ea app" => (host is "www.ea.com" or "ea.com") && uri.AbsolutePath.Contains("/games/", StringComparison.Ordinal),
            "ubisoft connect" => host == "store.ubisoft.com" && uri.AbsolutePath.EndsWith(".html", StringComparison.Ordinal),
            _ => false
        };
    }

    public static string? Resolve(Product product)
    {
        if (!string.IsNullOrWhiteSpace(product.StoreUrl) && IsAllowed(product.StoreUrl, product.Platform))
            return product.StoreUrl;
        if (!string.Equals(product.Platform, "Steam", StringComparison.OrdinalIgnoreCase) || product.SteamMetadataJson is null)
            return null;
        var metadata = JsonSerializer.Deserialize<SteamMetadata>(product.SteamMetadataJson);
        return metadata is { AppId: > 0 } && string.Equals(metadata.Source, "Steam", StringComparison.OrdinalIgnoreCase)
            ? $"https://store.steampowered.com/app/{metadata.AppId}/" : null;
    }
}
