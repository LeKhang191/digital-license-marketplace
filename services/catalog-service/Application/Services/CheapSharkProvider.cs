using System.Globalization;
using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;

namespace Catalog.Api.Application.Services;

public sealed record SharkGame(string GameId, string Title, decimal PriceUsd);

public sealed class CheapSharkProvider(IHttpClientFactory clients, IMemoryCache cache, IConfiguration config)
{
    private readonly SemaphoreSlim gate = new(1);
    private DateTimeOffset nextRequest = DateTimeOffset.MinValue;
    private DateTimeOffset blockedUntil = DateTimeOffset.MinValue;
    private bool Mock => config["CheapShark:Mode"] == "Mock";
    public async Task<SharkGame[]> SearchAsync(string title, CancellationToken ct)
    {
        if (Mock) return title.Contains("fixture", StringComparison.OrdinalIgnoreCase)
            ? [new("900001", "Fixture PC Game", 19.99m)] : [];
        var json = await FetchAsync("games?limit=10&title=" + Uri.EscapeDataString(title), ct);
        using var doc = JsonDocument.Parse(json);
        return doc.RootElement.EnumerateArray().Select(x => new SharkGame(
            x.GetProperty("gameID").GetString()!, x.GetProperty("external").GetString()!,
            ReadPrice(x.GetProperty("cheapest")))).Take(10).ToArray();
    }
    public async Task<SharkGame?> QuoteAsync(string id, CancellationToken ct)
    {
        if (Mock) return id == "900001" ? new(id, "Fixture PC Game", 19.99m) : null;
        using var doc = JsonDocument.Parse(await FetchAsync("games?id=" + Uri.EscapeDataString(id), ct));
        var root = doc.RootElement;
        if (root.ValueKind == JsonValueKind.Null || !root.TryGetProperty("info", out var info)) return null;
        var prices = root.GetProperty("deals").EnumerateArray().Select(x => ReadPrice(x.GetProperty("price"))).Where(x => x > 0).ToArray();
        return prices.Length == 0 ? null : new(id, info.GetProperty("title").GetString()!, prices.Min());
    }
    private static decimal ReadPrice(JsonElement value) => decimal.Parse(value.GetString()!, CultureInfo.InvariantCulture);
    private async Task<string> FetchAsync(string path, CancellationToken ct)
    {
        await gate.WaitAsync(ct);
        try
        {
            if (cache.TryGetValue<string>("shark:" + path, out var cached) && cached is not null) return cached;
            var now = DateTimeOffset.UtcNow;
            if (now < blockedUntil || now < nextRequest) throw new HttpRequestException("CheapShark temporarily throttled");
            nextRequest = now.AddSeconds(2);
            using var response = await clients.CreateClient("CheapShark").GetAsync(path, ct);
            if ((int)response.StatusCode == 429)
                blockedUntil = response.Headers.RetryAfter?.Date ?? now.Add(response.Headers.RetryAfter?.Delta ?? TimeSpan.FromMinutes(5));
            response.EnsureSuccessStatusCode();
            var body = await response.Content.ReadAsStringAsync(ct);
            cache.Set("shark:" + path, body, TimeSpan.FromMinutes(5));
            return body;
        }
        finally { gate.Release(); }
    }
}
