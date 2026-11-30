using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Catalog.Api.Application.DTOs;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace Catalog.Api.Application.Services;

// Carry only a safe operation name and HTTP status; never log provider bodies or secrets.
public sealed class IgdbRequestException(string stage, HttpStatusCode status)
    : HttpRequestException($"IGDB {stage}: HTTP {(int)status}", null, status)
{
    public string Stage { get; } = stage;
}

public sealed class IgdbMetadataProvider(HttpClient http, IConfiguration config, IMemoryCache cache, ILogger<IgdbMetadataProvider> log)
{
    private string ClientId => config["Igdb:ClientId"]?.Trim() ?? "";
    private string Secret => config["Igdb:ClientSecret"]?.Trim() ?? "";
    // One bounded metadata lookup at a time per Catalog process; reuse token and preview cache.
    private static readonly SemaphoreSlim LookupGate = new(1, 1);
    private static DateTimeOffset NextQueryAt = DateTimeOffset.MinValue;
    public bool IsConfigured => !string.IsNullOrWhiteSpace(ClientId) && !string.IsNullOrWhiteSpace(Secret);

    // Retry read-only requests once for transient upstream HTTP errors. No retry for invalid queries.
    private async Task<HttpResponseMessage> SendAsync(string stage, Func<HttpRequestMessage> makeRequest, CancellationToken ct)
    {
        for (var attempt = 0; ; attempt++)
        {
            if (stage != "oauth")
            {
                var wait = NextQueryAt - DateTimeOffset.UtcNow;
                if (wait > TimeSpan.Zero) await Task.Delay(wait, ct);
                NextQueryAt = DateTimeOffset.UtcNow.AddMilliseconds(300);
            }
            using var request = makeRequest();
            HttpResponseMessage response;
            try { response = await http.SendAsync(request, ct); }
            catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException)
            {
                log.LogWarning("IGDB stage {Stage} transport failed: {Type}, Reason={Reason}, HTTP={Status}", stage, ex.GetType().Name, (ex as HttpRequestException)?.HttpRequestError, (ex as HttpRequestException)?.StatusCode);
                throw;
            }
            if (response.IsSuccessStatusCode) return response;
            var status = response.StatusCode;
            log.LogWarning("IGDB stage {Stage} failed: HTTP {Status}, attempt {Attempt}", stage, (int)status, attempt + 1);
            var retryAfter = response.Headers.RetryAfter;
            var delay = retryAfter?.Delta ?? (retryAfter?.Date is DateTimeOffset date ? date - DateTimeOffset.UtcNow : TimeSpan.FromSeconds(1));
            if (delay < TimeSpan.FromMilliseconds(300)) delay = TimeSpan.FromMilliseconds(300);
            if (attempt == 0 && ((int)status >= 500 || status == HttpStatusCode.TooManyRequests) && delay <= TimeSpan.FromSeconds(2))
            {
                response.Dispose();
                await Task.Delay(delay, ct);
                continue;
            }
            return response;
        }
    }

    private async Task<string> TokenAsync(CancellationToken ct)
    {
        if (!IsConfigured) throw new HttpRequestException("IGDB credentials missing");
        if (cache.TryGetValue<string>("igdb-app-token", out var cached) && cached is not null) return cached;
        using var response = await SendAsync("oauth", () => new HttpRequestMessage(HttpMethod.Post, "https://id.twitch.tv/oauth2/token")
        {
            Content = new FormUrlEncodedContent(new Dictionary<string,string>
            {
                ["client_id"] = ClientId, ["client_secret"] = Secret, ["grant_type"] = "client_credentials"
            })
        }, ct);
        if (!response.IsSuccessStatusCode) throw new IgdbRequestException("oauth", response.StatusCode);
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
        var token = Str(doc.RootElement, "access_token");
        if (token.Length == 0) throw new JsonException("Missing access token");
        var expires = Get(doc.RootElement, "expires_in");
        if (expires.ValueKind == JsonValueKind.Number && expires.TryGetInt32(out var seconds) && seconds > 60)
            cache.Set("igdb-app-token", token, TimeSpan.FromSeconds(seconds - 60));
        return token;
    }

    private async Task<JsonElement> QueryAsync(string endpoint, string query, CancellationToken ct)
    {
        // A cached OAuth token may be revoked before expiry. Refresh once on 401.
        for (var attempt = 0; attempt < 2; attempt++)
        {
            var token = await TokenAsync(ct);
            using var response = await SendAsync(endpoint, () =>
            {
                var request = new HttpRequestMessage(HttpMethod.Post, "https://api.igdb.com/v4/" + endpoint);
                request.Headers.Add("Client-ID", ClientId);
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
                request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
                request.Content = new StringContent(query, Encoding.UTF8, "text/plain");
                return request;
            }, ct);
            if (response.StatusCode == HttpStatusCode.Unauthorized)
            {
                cache.Remove("igdb-app-token");
                if (attempt == 0) continue;
            }
            if (!response.IsSuccessStatusCode) throw new IgdbRequestException(endpoint, response.StatusCode);
            using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
            if (doc.RootElement.ValueKind != JsonValueKind.Array) throw new JsonException("Expected IGDB array");
            return doc.RootElement.Clone();
        }
        throw new IgdbRequestException(endpoint, HttpStatusCode.Unauthorized);
    }

    public async Task<SteamMetadata?> FetchAsync(int appId, CancellationToken ct)
    {
        if (appId <= 0) return null;
        var cacheKey = $"igdb-game-metadata:{appId}";
        if (cache.TryGetValue<SteamMetadata>(cacheKey, out var cached) && cached is not null) return cached;
        using var budget = CancellationTokenSource.CreateLinkedTokenSource(ct);
        budget.CancelAfter(TimeSpan.FromSeconds(25));
        await LookupGate.WaitAsync(budget.Token);
        try
        {
            if (cache.TryGetValue<SteamMetadata>(cacheKey, out cached) && cached is not null) return cached;
            var metadata = await FetchCoreAsync(appId, budget.Token);
            if (metadata is not null)
            {
                cache.Set(cacheKey, metadata, TimeSpan.FromMinutes(10));
                log.LogInformation("IGDB metadata ready: AppId={AppId}", appId);
            }
            return metadata;
        }
        finally { LookupGate.Release(); }
    }

    private async Task<SteamMetadata?> FetchCoreAsync(int appId, CancellationToken ct)
    {
        var id = appId.ToString(CultureInfo.InvariantCulture);
        var matches = await QueryAsync("external_games", $"fields game; where external_game_source = 1 & uid = \"{id}\"; limit 50;", ct);
        var ids = Items(matches).Select(x => Get(x,"game")).Where(x => x.ValueKind == JsonValueKind.Number && x.TryGetInt64(out _)).Select(x => x.GetInt64()).Distinct().ToArray();
        if (ids.Length != 1 || Items(matches).Count() == 50)
        {
            log.LogInformation("IGDB mapping not unique or missing: AppId={AppId}, DistinctGames={Count}", appId, ids.Length);
            return null;
        }
        var games = await QueryAsync("games", $"fields name,summary,cover.image_id,artworks.image_id,screenshots.image_id,genres.name,involved_companies.developer,involved_companies.publisher,involved_companies.company.name,first_release_date; where id = {ids[0]}; limit 1;", ct);
        var game = Items(games).FirstOrDefault();
        var name = Trim(Str(game,"name"),160);
        if (string.IsNullOrWhiteSpace(name)) return null;
        var cover = Image(Get(game,"cover"),"t_cover_big");
        var screenshots = Items(Get(game,"screenshots")).Select(x=>Image(x,"t_screenshot_big")).Where(x=>x.Length>0).Take(8).ToArray();
        // All new images come from IGDB. Prefer artwork, then screenshot, then cover.
        var header = Items(Get(game,"artworks")).Select(x=>Image(x,"t_screenshot_big")).FirstOrDefault(x=>x.Length>0)
            ?? screenshots.FirstOrDefault() ?? cover;
        var date = Get(game,"first_release_date");
        var release = date.ValueKind == JsonValueKind.Number && date.TryGetInt64(out var unix) && unix >= -62135596800L && unix <= 253402300799L
            ? DateTimeOffset.FromUnixTimeSeconds(unix).ToString("yyyy-MM-dd",CultureInfo.InvariantCulture) : "";
        string[] Companies(string role) => Items(Get(game,"involved_companies"))
            .Where(x=>Get(x,role).ValueKind==JsonValueKind.True).Select(x=>Trim(Str(Get(x,"company"),"name"),160))
            .Where(x=>x.Length>0).Distinct().Take(12).ToArray();
        return new SteamMetadata(appId,name,Trim(Str(game,"summary"),2000),header,cover,screenshots,
            Items(Get(game,"genres")).Select(x=>Trim(Str(x,"name"),80)).Where(x=>x.Length>0).Take(12).ToArray(),
            Companies("developer"),Companies("publisher"),release,"","",null,"IGDB");
    }
    private static JsonElement Get(JsonElement e,string key) => e.ValueKind==JsonValueKind.Object && e.TryGetProperty(key,out var v) ? v : default;
    private static string Str(JsonElement e,string key) => Get(e,key) is var v && v.ValueKind==JsonValueKind.String ? v.GetString() ?? "" : "";
    private static IEnumerable<JsonElement> Items(JsonElement e) => e.ValueKind==JsonValueKind.Array ? e.EnumerateArray().ToArray() : [];
    private static string Trim(string s,int max) => s.Trim().Length > max ? s.Trim()[..max] : s.Trim();
    private static string Image(JsonElement e,string size)
    {
        var id = Str(e,"image_id");
        return Regex.IsMatch(id,@"^[A-Za-z0-9_]{1,100}$") ? $"https://images.igdb.com/igdb/image/upload/{size}/{id}.jpg" : "";
    }
}
