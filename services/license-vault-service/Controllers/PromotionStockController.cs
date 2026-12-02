using LicenseVault.Api.Domain.Entities;
using LicenseVault.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LicenseVault.Api.Controllers;

// Campaign preparation reads only aggregate sellable stock and known cost coverage.
// No serial, key, customer, batch, or supplier details are returned.
[ApiController]
[Authorize(Roles = "promotion_manager")]
[Route("api/licenses/promotion-stock")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class PromotionStockController(LicenseDbContext db, IConfiguration config) : ControllerBase
{
    public sealed record StockRequest(Guid[] ProductIds);

    [HttpPost]
    public async Task<IActionResult> Get(StockRequest input, CancellationToken ct)
    {
        if (input.ProductIds is null || input.ProductIds.Length is < 1 or > 50 || input.ProductIds.Any(x => x == Guid.Empty)) return BadRequest();
        var ids = input.ProductIds.Distinct().ToArray();
        var demo = config["Kinguin:Mode"] == "Mock" && config.GetValue<bool>("Kinguin:DemoAutoImport");
        var mock = config.GetValue<bool>("Activation:EnableMock");
        var keys = db.LicenseKeys.AsNoTracking().Where(k => ids.Contains(k.ProductId) && k.Status == LicenseStatus.Available &&
            (demo || !db.Set<LicenseImportBatch>().Any(b => b.Id == k.ImportBatchId && b.Method == "MOCK_API")) &&
            (mock || !db.Set<LicenseImportBatch>().Any(b => b.Id == k.ImportBatchId && b.Method == "ACTIVATION_MOCK")));
        var stats = await (from key in keys
            join batch in db.Set<LicenseImportBatch>() on key.ImportBatchId equals (Guid?)batch.Id into batches
            from batch in batches.DefaultIfEmpty()
            group (decimal?)batch.UnitCostVnd by key.ProductId into g
            select new { ProductId = g.Key, Count = g.Count(), Known = g.Count(c => c != null), MaxCost = g.Max() })
            .ToDictionaryAsync(x => x.ProductId, ct);
        var protectedCounts = await StockPriority.CountProtectedByProductAsync(db, ids, ct);
        return Ok(ids.Select(id =>
        {
            var row = stats.GetValueOrDefault(id);
            return new { productId = id, available = Math.Max(0, (row?.Count ?? 0) - protectedCounts.GetValueOrDefault(id, 0)),
                knownCostKeys = row?.Known ?? 0, inspectedKeys = row?.Count ?? 0, maxKnownCost = row?.MaxCost };
        }));
    }
}
