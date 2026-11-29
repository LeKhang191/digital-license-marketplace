using System.Net;
using System.Net.Http.Headers;
using Catalog.Api.Application.Services;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;

const string token = "{\"access_token\":\"test-token\",\"expires_in\":3600}";
const string mapping = "[{\"game\":42}]";
const string game = "[{\"name\":\"Demo\",\"cover\":{\"image_id\":\"cover1\"},\"artworks\":[{\"image_id\":\"art1\"}],\"screenshots\":[{\"image_id\":\"shot1\"}]}]";

Check(SteamAppId.TryAppId("https://store.steampowered.com/app/730/", out var id) && id == 730, "parse URL");
Check(SteamAppId.TryAppId("2947440", out id) && id == 2947440, "parse numeric ID");
Check(!SteamAppId.TryAppId("https://example.com/app/730/", out _), "reject unrelated URL");

// Preview and create use identical cached metadata; all requests go only to Twitch/IGDB.
await Run("cache + IGDB-only images", async (p, h) =>
{
    var first = await p.FetchAsync(730, default);
    var second = await p.FetchAsync(730, default);
    Check(first is not null && ReferenceEquals(first, second), "cached successful metadata");
    Check(first!.Source == "IGDB" && first.AppId == 730, "preserve ID and source");
    Check(first.HeaderImage.Contains("images.igdb.com/") && first.HeaderImage.EndsWith("/art1.jpg") &&
          first.PosterImage.Contains("images.igdb.com/") && first.Screenshots.All(x => x.Contains("images.igdb.com/")), "IGDB media only");
    Check(h.Calls == 3, "one token and two IGDB queries");
}, ("oauth", 200, token), ("external_games", 200, mapping), ("games", 200, game));

await Run("refresh on 401", async (p, h) =>
{
    Check(await p.FetchAsync(730, default) is not null && h.Calls == 5, "one token refresh");
}, ("oauth", 200, token), ("external_games", 401, "{}"), ("oauth", 200, token), ("external_games", 200, mapping), ("games", 200, game));

await Run("retry 429", async (p, h) =>
{
    Check(await p.FetchAsync(730, default) is not null && h.Calls == 4, "one retry");
}, ("oauth", 200, token), ("external_games", 429, "{}"), ("external_games", 200, mapping), ("games", 200, game));

await Run("no mapping", async (p, h) =>
{
    Check(await p.FetchAsync(2947440, default) is null && h.Calls == 2, "missing mapping");
}, ("oauth", 200, token), ("external_games", 200, "[]"));

await Run("ambiguous mapping", async (p, h) =>
{
    Check(await p.FetchAsync(730, default) is null && h.Calls == 2, "do not guess");
}, ("oauth", 200, token), ("external_games", 200, "[{\"game\":42},{\"game\":43}]"));

await Run("OAuth rejection", async (p, h) =>
{
    try { await p.FetchAsync(730, default); throw new Exception("expected OAuth failure"); }
    catch (IgdbRequestException ex) { Check(ex.Stage == "oauth" && ex.StatusCode == HttpStatusCode.BadRequest && h.Calls == 1, "identify OAuth rejection"); }
}, ("oauth", 400, "{}"));

await Run("query rejection", async (p, h) =>
{
    try { await p.FetchAsync(730, default); throw new Exception("expected query failure"); }
    catch (IgdbRequestException ex) { Check(ex.Stage == "external_games" && ex.StatusCode == HttpStatusCode.BadRequest && h.Calls == 2, "identify query rejection"); }
}, ("oauth", 200, token), ("external_games", 400, "{}"));

Console.WriteLine("ALL IGDB PROVIDER TESTS PASS (fake HTTP only)");

static void Check(bool ok, string label)
{
    if (!ok) throw new Exception("FAIL: " + label);
}

static async Task Run(string name, Func<IgdbMetadataProvider, FakeHandler, Task> action, params (string Stage, int Status, string Json)[] responses)
{
    using var h = new FakeHandler(responses);
    using var http = new HttpClient(h);
    using var cache = new MemoryCache(new MemoryCacheOptions());
    var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
    {
        ["Igdb:ClientId"] = "fake-client", ["Igdb:ClientSecret"] = "fake-secret"
    }).Build();
    var p = new IgdbMetadataProvider(http, config, cache, NullLogger<IgdbMetadataProvider>.Instance);
    await action(p, h);
    Check(h.Calls == responses.Length, "all expected requests consumed");
    Console.WriteLine("PASS: " + name);
}

sealed class FakeHandler((string Stage, int Status, string Json)[] responses) : HttpMessageHandler
{
    public int Calls { get; private set; }
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        if (Calls >= responses.Length) throw new Exception("unexpected HTTP request");
        var item = responses[Calls++];
        var expected = item.Stage == "oauth" ? "https://id.twitch.tv/oauth2/token" : "https://api.igdb.com/v4/" + item.Stage;
        if (request.RequestUri?.AbsoluteUri != expected || request.Method != HttpMethod.Post)
            throw new Exception("unexpected endpoint or HTTP method");
        if (item.Stage != "oauth" && (request.Headers.Authorization?.Scheme != "Bearer" || !request.Headers.Contains("Client-ID")))
            throw new Exception("missing IGDB authentication headers");
        var response = new HttpResponseMessage((HttpStatusCode)item.Status) { Content = new StringContent(item.Json) };
        if (item.Status == 429) response.Headers.RetryAfter = new RetryConditionHeaderValue(TimeSpan.Zero);
        return Task.FromResult(response);
    }
}
