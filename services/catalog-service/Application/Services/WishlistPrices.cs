using Catalog.Api.Domain.Entities;
using Catalog.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Marketplace.Shared.Monitoring;

namespace Catalog.Api.Application.Services;

public static class WishlistPrices
{
    public static Task<EffectivePromotions.Campaign[]> Campaigns(CatalogDbContext db, IConfiguration config, DateTime now, CancellationToken ct) =>
        config.GetValue<bool>("Promotion:EnablePublicPricing") ? EffectivePromotions.LoadAsync(db, now, ct) : Task.FromResult(Array.Empty<EffectivePromotions.Campaign>());
    // Project only data needed by price/visibility rules. Do not load descriptions, image
    // galleries, instructions or unrelated metadata on each background scan or wishlist read.
    public static IQueryable<Product> ProductPrices(IQueryable<Product> products) => products.Select(p => new Product
    {
        Id = p.Id, Name = p.Name, Price = p.Price, MinimumPrice = p.MinimumPrice,
        IsActive = p.IsActive, PublishAtUtc = p.PublishAtUtc,
        Category = p.Category, Platform = p.Platform, GameDetailsJson = p.GameDetailsJson,
        ProductFamilyId = p.ProductFamilyId, BaseGameId = p.BaseGameId
    });

    public static decimal? Price(Product p, IReadOnlyList<EffectivePromotions.Campaign> campaigns, DateTime now)
    {
        if (!p.IsActive || p.PublishAtUtc > now) return null;
        var quote = EffectivePromotions.Quote(p, campaigns, now);
        return quote is { CampaignId: not null } && quote.FinalPrice < quote.BasePrice ? quote.FinalPrice : p.Price;
    }
}

public sealed class WishlistPriceWorker(IServiceScopeFactory scopes, IConfiguration config, ILogger<WishlistPriceWorker> log) : BackgroundService
{
    private sealed class Saved { public Guid Id { get; set; } public Guid ProductId { get; set; } public decimal? LastPrice { get; set; } }
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            try { await Scan(ct); }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { break; }
            catch (Exception ex) { log.LogWarning("Wishlist price scan failed: {Type}", ex.GetType().Name); }
            await Task.Delay(TimeSpan.FromSeconds(30), ct);
        }
    }
    private async Task Scan(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<CatalogDbContext>();
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        if (!await db.Database.SqlQueryRaw<bool>("SELECT pg_try_advisory_xact_lock(182621, 512) AS \"Value\"").SingleAsync(ct)) return;
        var now = DateTime.UtcNow;
        var campaigns = await WishlistPrices.Campaigns(db, config, now, ct);
        Guid? cursor = null;
        long alertsCreated = 0;
        while (true)
        {
            var rows = await db.Database.SqlQuery<Saved>($"""
                SELECT "Id", "ProductId", "LastPrice" FROM wishlist_items
                WHERE ({cursor}::uuid IS NULL OR "Id">{cursor}::uuid) AND "CreatedAtUtc"<={now}
                ORDER BY "Id" LIMIT 200
                """).ToListAsync(ct);
            if (rows.Count == 0) break;
            var ids = rows.Select(r => r.ProductId).Distinct().ToArray();
            var products = await WishlistPrices.ProductPrices(db.Products.AsNoTracking().Where(p => ids.Contains(p.Id))).ToListAsync(ct);
            var prices = products.ToDictionary(p => p.Id, p => WishlistPrices.Price(p, campaigns, now));
            foreach (var row in rows)
            {
                if (!prices.TryGetValue(row.ProductId, out var price) || price == row.LastPrice) continue;
                // Update observation and insert the alert atomically; replay cannot duplicate an observed drop.
                alertsCreated += await db.Database.ExecuteSqlInterpolatedAsync($"""
                    WITH changed AS (
                        UPDATE wishlist_items SET "LastPrice"={price}::numeric
                        WHERE "Id"={row.Id} AND "LastPrice" IS NOT DISTINCT FROM {row.LastPrice}::numeric
                        RETURNING "Id"
                    )
                    INSERT INTO wishlist_alerts ("Id","WishlistId","OldPrice","NewPrice","CreatedAtUtc")
                    SELECT {Guid.NewGuid()}, "Id", {row.LastPrice}::numeric, {price}::numeric, {now} FROM changed
                    WHERE {price}::numeric < {row.LastPrice}::numeric
                    """, ct);
            }
            cursor = rows[^1].Id;
        }
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM wishlist_alerts WHERE \"CreatedAtUtc\" < {now.AddDays(-90)}", ct);
        await tx.CommitAsync(ct);
        DlmMetrics.BusinessEvent("wishlist_price_drop", alertsCreated);
    }
}
