using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using Catalog.Api.Application.DTOs;
using Catalog.Api.Application.Interfaces;
using Catalog.Api.Application.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Catalog.Api.Controllers;

[ApiController]
[Authorize(Policy = "CatalogManagerOnly")]
[Route("api/steam-import")]
public sealed class SteamImportController(SteamMetadataProvider steam, IProductService products, IConfiguration config, IgdbMetadataProvider igdb, ILogger<SteamImportController> log) : ControllerBase
{
    public sealed record ImportRequest([Required, StringLength(500)] string App,
        [Range(typeof(decimal), "5000", "9999999999")] decimal Price);

    [HttpGet("preview")]
    public Task<IActionResult> Preview([FromQuery] string app, CancellationToken ct) => Import(app, null, ct);

    [HttpPost]
    public Task<IActionResult> Create(ImportRequest request, CancellationToken ct) => Import(request.App, request.Price, ct);

    private async Task<IActionResult> Import(string app, decimal? price, CancellationToken ct)
    {
        if (!SteamMetadataProvider.TryAppId(app, out var id)) return BadRequest(new { error = "Steam App ID or store URL is invalid." });
        if (price.HasValue && decimal.Truncate(price.Value) != price.Value) return BadRequest(new { error = "Price must be whole VND." });
        var provider = config["GameMetadata:Provider"]?.Trim();
        var useIgdb = string.Equals(provider, "Igdb", StringComparison.OrdinalIgnoreCase);
        if (!string.IsNullOrEmpty(provider) && !useIgdb && !string.Equals(provider, "Steam", StringComparison.OrdinalIgnoreCase))
        {
            log.LogWarning("Invalid GameMetadata provider configuration");
            return StatusCode(503, new { code = "METADATA_CONFIG", error = "Metadata provider must be Steam or Igdb." });
        }
        if (useIgdb && !igdb.IsConfigured)
        {
            log.LogWarning("IGDB selected but required credentials are missing");
            return StatusCode(503, new { code = "METADATA_CONFIG", error = "IGDB credentials are not configured on the server." });
        }
        SteamMetadata? metadata;
        try { metadata = await steam.FetchAsync(id, ct); }
        catch (Exception ex) when (ex is HttpRequestException or JsonException || ex is OperationCanceledException && !ct.IsCancellationRequested)
        {
            var status = (ex as HttpRequestException)?.StatusCode;
            log.LogWarning("Metadata request failed: AppId={AppId}, Provider={Provider}, IgdbConfigured={IgdbConfigured}, Type={Type}, HTTP={Status}",
                id, useIgdb ? "Igdb" : "Steam", igdb.IsConfigured, ex.GetType().Name, status);
            var code = status switch
            {
                System.Net.HttpStatusCode.Unauthorized or System.Net.HttpStatusCode.Forbidden => "METADATA_AUTH",
                System.Net.HttpStatusCode.TooManyRequests => "METADATA_RATE_LIMIT",
                _ when ex is OperationCanceledException => "METADATA_TIMEOUT",
                _ => "METADATA_UNAVAILABLE"
            };
            return StatusCode(503, new { code, error = "Game metadata unavailable. Check server configuration and provider connectivity." });
        }
        if (metadata is null) return NotFound(new { error = "Game not found for this Steam App ID." });
        if (!price.HasValue) return Ok(metadata);
        var (product, conflict) = await products.CreateAsync(new ProductUpsertRequest
        {
            Name = metadata.Name, Slug = $"steam-{id}", Category = "Game", Description = metadata.Description,
            Price = price.Value, IsActive = false, ImportedMetadata = metadata
        }, ct);
        return conflict ? Conflict(new { error = "This Steam game already exists." }) : StatusCode(201, product);
    }
}
