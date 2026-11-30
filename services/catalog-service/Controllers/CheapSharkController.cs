using Catalog.Api.Application.Services;
using Catalog.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Text.Json;

namespace Catalog.Api.Controllers;

[ApiController]
[Authorize(Policy = "CatalogManagerOnly")]
[Route("api/products")]
public sealed class CheapSharkController(CatalogDbContext db, CheapSharkProvider shark) : ControllerBase
{
    [HttpGet("price-reference/search")]
    public async Task<IActionResult> Search([FromQuery] string title, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(title) || title.Trim().Length < 2 || title.Length > 160) return BadRequest();
        try { return Ok(await shark.SearchAsync(title.Trim(), ct)); }
        catch (Exception ex) when (ProviderError(ex, ct)) { return Unavailable(); }
    }
    [HttpGet("{id:guid}/price-reference")]
    public async Task<IActionResult> Get(Guid id, CancellationToken ct)
    {
        var p = await db.Products.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, ct);
        return p is null ? NotFound() : Ok(View(p));
    }
    public sealed record LinkRequest(string GameId, decimal ExchangeRate);
    [HttpPut("{id:guid}/price-reference")]
    public async Task<IActionResult> Link(Guid id, LinkRequest request, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(request.GameId) || request.GameId.Length > 20 || !request.GameId.All(char.IsAsciiDigit)
            || request.ExchangeRate < 1000 || request.ExchangeRate > 100000 || decimal.Round(request.ExchangeRate, 2) != request.ExchangeRate) return BadRequest();
        var p = await db.Products.SingleOrDefaultAsync(x => x.Id == id, ct);
        if (p is null) return NotFound();
        if (p.Platform is null || !new[] { "PC", "Steam", "GOG", "Epic", "Epic Games" }.Contains(p.Platform, StringComparer.OrdinalIgnoreCase))
            return BadRequest(new { error = "Chỉ hỗ trợ sản phẩm PC đã xác định nền tảng." });
        try
        {
            var quote = await shark.QuoteAsync(request.GameId, ct);
            if (quote is null || quote.PriceUsd <= 0 || quote.PriceUsd > 100000 || quote.Title.Length > 200)
                return UnprocessableEntity(new { error = "Không có giá tham chiếu hợp lệ." });
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            if (p.CheapSharkGameId != quote.GameId) PricingRules.Reset(p);
            p.CheapSharkGameId = quote.GameId; p.CheapSharkTitle = quote.Title;
            p.ReferencePriceUsd = quote.PriceUsd; p.ReferenceExchangeRate = request.ExchangeRate;
            p.ReferenceSyncedAtUtc = DateTime.UtcNow;
            var price = PricingRules.Calculate(p);
            if (price is null) return UnprocessableEntity(new { error = "Giá bán ngoài giới hạn." });
            p.Price = price.Value; p.UpdatedAtUtc = DateTime.UtcNow;
            await PricingRules.Audit(db, "CheapShark", User.FindFirst("sub")?.Value, User.FindFirst("preferred_username")?.Value, ct);
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return Ok(View(p));
        }
        catch (DbUpdateConcurrencyException) { return Conflict(new { error = "Sản phẩm vừa thay đổi. Vui lòng tải lại." }); }
        catch (Exception ex) when (ProviderError(ex, ct)) { return Unavailable(); }
    }
    [HttpDelete("{id:guid}/price-reference")]
    public async Task<IActionResult> Unlink(Guid id, CancellationToken ct)
    {
        var p = await db.Products.SingleOrDefaultAsync(x => x.Id == id, ct);
        if (p is null) return NotFound();
        p.CheapSharkGameId = null; p.CheapSharkTitle = null; p.ReferencePriceUsd = null;
        p.ReferenceExchangeRate = null; p.ReferenceSyncedAtUtc = null;
        PricingRules.Reset(p); p.UpdatedAtUtc = DateTime.UtcNow;
        try { await db.SaveChangesAsync(ct); } catch (DbUpdateConcurrencyException) { return Conflict(); }
        return NoContent();
    }
    public sealed record PricingRequest(string Mode, decimal Adjustment, decimal MinimumPrice, decimal? ManualPrice);
    [HttpPut("{id:guid}/pricing")]
    public async Task<IActionResult> SetPricing(Guid id, PricingRequest request, CancellationToken ct)
    {
        if (request.Mode is not ("Manual" or "Percentage" or "Amount") || request.MinimumPrice < 0 || request.MinimumPrice > PricingRules.Maximum || decimal.Round(request.MinimumPrice, 2) != request.MinimumPrice ||
            (request.Adjustment < -PricingRules.Maximum || request.Adjustment > PricingRules.Maximum) || decimal.Round(request.Adjustment, 2) != request.Adjustment ||
            (request.Mode == "Percentage" && (request.Adjustment < -100 || request.Adjustment > 1000))) return BadRequest();
        var p = await db.Products.SingleOrDefaultAsync(x => x.Id == id, ct);
        if (p is null) return NotFound();
        p.PricingMode = request.Mode; p.PricingAdjustment = request.Mode == "Manual" ? 0 : request.Adjustment;
        p.MinimumPrice = request.Mode == "Manual" ? 0 : request.MinimumPrice;
        if (request.Mode == "Manual")
        {
            if (request.ManualPrice is null || request.ManualPrice < 0 || request.ManualPrice > PricingRules.Maximum || decimal.Round(request.ManualPrice.Value, 2) != request.ManualPrice) return BadRequest();
            p.Price = request.ManualPrice.Value;
        }
        var price = PricingRules.Calculate(p);
        if (price is null) return UnprocessableEntity(new { error = "Cần giá tham chiếu hợp lệ và giá bán trong giới hạn." });
        p.Price = price.Value; p.UpdatedAtUtc = DateTime.UtcNow;
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await PricingRules.Audit(db, request.Mode == "Manual" ? "Manual" : "PricingRule", User.FindFirst("sub")?.Value, User.FindFirst("preferred_username")?.Value, ct);
        try { await db.SaveChangesAsync(ct); await tx.CommitAsync(ct); }
        catch (DbUpdateConcurrencyException) { return Conflict(new { error = "Sản phẩm vừa thay đổi. Vui lòng tải lại." }); }
        return Ok(View(p));
    }
    private static object View(Domain.Entities.Product p) => new { gameId = p.CheapSharkGameId, title = p.CheapSharkTitle,
        priceUsd = p.ReferencePriceUsd, exchangeRate = p.ReferenceExchangeRate,
        priceVnd = p.ReferencePriceUsd * p.ReferenceExchangeRate, syncedAtUtc = p.ReferenceSyncedAtUtc, sellingPrice = p.Price, pricingMode = p.PricingMode, adjustment = p.PricingAdjustment, minimumPrice = p.MinimumPrice };
    private static bool ProviderError(Exception ex, CancellationToken ct) => !ct.IsCancellationRequested &&
        ex is HttpRequestException or OperationCanceledException or JsonException or FormatException or InvalidOperationException or KeyNotFoundException or OverflowException;
    private ObjectResult Unavailable() => StatusCode(503, new { error = "Không lấy được giá tham chiếu. Giá bán vẫn được giữ nguyên." });
}
