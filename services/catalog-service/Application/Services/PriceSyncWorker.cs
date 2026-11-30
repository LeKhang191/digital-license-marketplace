using Catalog.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
namespace Catalog.Api.Application.Services;

// Live scheduling is opt-in. Only enable after confirming the use case with CheapShark.
public sealed class PriceSyncWorker(IServiceScopeFactory scopes, CheapSharkProvider shark,
    IConfiguration config, ILogger<PriceSyncWorker> log) : BackgroundService
{
    private readonly Dictionary<Guid, DateTime> retryAfter = new();
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        if (!config.GetValue<bool>("CheapShark:ScheduledSyncEnabled")) return;
        // A single request per interval per catalog instance, never a full catalog sweep.
        var interval = TimeSpan.FromMinutes(Math.Clamp(config.GetValue("CheapShark:ScheduledSyncMinutes", 60), 60, 1440));
        while (!ct.IsCancellationRequested)
        {
            try { await SyncOneAsync(interval, ct); }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { break; }
            catch (Exception ex) { log.LogWarning(ex, "Scheduled price synchronization failed; existing prices retained"); }
            await Task.Delay(interval, ct);
        }
    }
    private async Task SyncOneAsync(TimeSpan interval, CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<CatalogDbContext>();
        var now = DateTime.UtcNow;
        foreach (var id in retryAfter.Where(x => x.Value <= now).Select(x => x.Key).ToArray()) retryAfter.Remove(id);
        var excluded = retryAfter.Keys.ToArray();
        var cutoff = now - interval;
        var p = await db.Products.Where(x => x.IsActive && x.PricingMode != "Manual" && x.CheapSharkGameId != null &&
            x.ReferenceExchangeRate != null && (x.ReferenceSyncedAtUtc == null || x.ReferenceSyncedAtUtc <= cutoff) && !excluded.Contains(x.Id))
            .OrderBy(x => x.ReferenceSyncedAtUtc).ThenBy(x => x.Id).FirstOrDefaultAsync(ct);
        if (p is null) return;
        try
        {
            var quote = await shark.QuoteAsync(p.CheapSharkGameId!, ct);
            if (quote is null || quote.GameId != p.CheapSharkGameId || quote.PriceUsd <= 0 || quote.PriceUsd > 100000 || quote.Title.Length > 200)
                throw new InvalidOperationException("No valid price quote");
            p.ReferencePriceUsd = quote.PriceUsd; p.CheapSharkTitle = quote.Title; p.ReferenceSyncedAtUtc = DateTime.UtcNow;
            var price = PricingRules.Calculate(p) ?? throw new InvalidOperationException("Price outside configured limits");
            p.Price = price; p.UpdatedAtUtc = DateTime.UtcNow;
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            await PricingRules.Audit(db, "ScheduledSync", null, "Hệ thống", ct);
            await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
        }
        catch (Exception) when (!ct.IsCancellationRequested)
        {
            retryAfter[p.Id] = now.AddHours(24);
            throw;
        }
    }
}
