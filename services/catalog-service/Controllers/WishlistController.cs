using System.Security.Claims;
using Catalog.Api.Application.Services;
using Catalog.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Catalog.Api.Controllers;

[ApiController]
[Authorize(Roles = "customer")]
[Route("api/wishlist")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class WishlistController(CatalogDbContext db, IConfiguration config) : ControllerBase
{
    private string? Customer()
    {
        if (new[] { "admin", "catalog_manager", "license_coordinator", "transaction_auditor", "promotion_manager" }.Any(User.IsInRole)) return null;
        var id = User.FindFirstValue("sub") ?? User.FindFirstValue(ClaimTypes.NameIdentifier);
        return string.IsNullOrWhiteSpace(id) || id.Length > 64 ? null : id;
    }
    public sealed class Saved { public Guid ProductId { get; set; } public DateTime CreatedAtUtc { get; set; } }
    public sealed class Alert { public Guid Id { get; set; } public Guid ProductId { get; set; } public string Name { get; set; } = ""; public decimal OldPrice { get; set; } public decimal NewPrice { get; set; } public DateTime CreatedAtUtc { get; set; } public DateTime? ReadAtUtc { get; set; } }
    [HttpGet]
    public async Task<IActionResult> List(CancellationToken ct)
    {
        var customer = Customer(); if (customer is null) return Forbid();
        var saved = await db.Database.SqlQuery<Saved>($"SELECT \"ProductId\", \"CreatedAtUtc\" FROM wishlist_items WHERE \"CustomerId\"={customer} ORDER BY \"CreatedAtUtc\" DESC, \"Id\"").ToListAsync(ct);
        var ids = saved.Select(x => x.ProductId).ToArray();
        var products = await WishlistPrices.ProductPrices(db.Products.AsNoTracking().Where(p => ids.Contains(p.Id))).ToListAsync(ct);
        var now = DateTime.UtcNow;
        var campaigns = await WishlistPrices.Campaigns(db, config, now, ct);
        var visible = products.Select(p => new { p.Id, p.Name, price = WishlistPrices.Price(p, campaigns, now) }).Where(p => p.price != null).ToDictionary(p => p.Id);
        return Ok(saved.Select(s => new { s.ProductId, s.CreatedAtUtc, product = visible.GetValueOrDefault(s.ProductId) }));
    }
    [HttpPut("{id:guid}")]
    public async Task<IActionResult> Add(Guid id, CancellationToken ct)
    {
        var customer = Customer(); if (customer is null) return Forbid();
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(182622, hashtext({customer}))", ct);
        var now = DateTime.UtcNow;
        var p = await db.Products.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id && x.IsActive && (x.PublishAtUtc == null || x.PublishAtUtc <= now), ct);
        if (p is null) return NotFound();
        var exists = await db.Database.SqlQuery<bool>($"SELECT EXISTS(SELECT 1 FROM wishlist_items WHERE \"CustomerId\"={customer} AND \"ProductId\"={id}) AS \"Value\"").SingleAsync(ct);
        if (exists) return NoContent();
        var count = await db.Database.SqlQuery<long>($"SELECT count(*) AS \"Value\" FROM wishlist_items WHERE \"CustomerId\"={customer}").SingleAsync(ct);
        if (count >= 200) return Conflict(new { code = "WISHLIST_LIMIT", error = "Wishlist limit: 200" });
        var price = WishlistPrices.Price(p, await WishlistPrices.Campaigns(db, config, now, ct), now);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO wishlist_items ("Id","CustomerId","ProductId","LastPrice","CreatedAtUtc")
            VALUES ({Guid.NewGuid()},{customer},{id},{price},{now}) ON CONFLICT ("CustomerId","ProductId") DO NOTHING
            """, ct);
        await tx.CommitAsync(ct);
        return NoContent();
    }
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Remove(Guid id, CancellationToken ct)
    {
        var customer = Customer(); if (customer is null) return Forbid();
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM wishlist_items WHERE \"CustomerId\"={customer} AND \"ProductId\"={id}", ct);
        return NoContent();
    }
    [HttpGet("alerts")]
    public async Task<IActionResult> Alerts(CancellationToken ct)
    {
        var customer = Customer(); if (customer is null) return Forbid();
        var now = DateTime.UtcNow;
        return Ok(await db.Database.SqlQuery<Alert>($"""
            SELECT a."Id", w."ProductId", p."Name", a."OldPrice", a."NewPrice", a."CreatedAtUtc", a."ReadAtUtc"
            FROM wishlist_alerts a JOIN wishlist_items w ON w."Id"=a."WishlistId" JOIN products p ON p."Id"=w."ProductId"
            WHERE w."CustomerId"={customer} AND p."IsActive" AND (p."PublishAtUtc" IS NULL OR p."PublishAtUtc"<={now})
            ORDER BY a."CreatedAtUtc" DESC, a."Id" LIMIT 100
            """).ToListAsync(ct));
    }
    [HttpPut("alerts/{id:guid}")]
    public async Task<IActionResult> Read(Guid id, CancellationToken ct)
    {
        var customer = Customer(); if (customer is null) return Forbid();
        var changed = await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE wishlist_alerts a SET "ReadAtUtc"=COALESCE(a."ReadAtUtc",{DateTime.UtcNow})
            FROM wishlist_items w JOIN products p ON p."Id"=w."ProductId"
            WHERE a."WishlistId"=w."Id" AND w."CustomerId"={customer} AND a."Id"={id}
                AND p."IsActive" AND (p."PublishAtUtc" IS NULL OR p."PublishAtUtc"<={DateTime.UtcNow})
            """, ct);
        return changed == 0 ? NotFound() : NoContent();
    }
}
