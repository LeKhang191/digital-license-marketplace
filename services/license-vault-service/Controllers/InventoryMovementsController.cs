using LicenseVault.Api.Infrastructure.Persistence;
using Marketplace.Shared.Security;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LicenseVault.Api.Controllers;

public sealed record MovementRow(long Id, Guid ProductId, string Kind, decimal? UnitCostVnd, DateTime CreatedAtUtc);
public sealed record OrderCostRow(Guid OrderId, decimal KnownCost, int UnknownCostKeys, int Assignments, int Returns);
public sealed record OrderCostRequest(Guid[] OrderIds);

[ApiController]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class InventoryMovementsController(LicenseDbContext db, IConfiguration config, InternalServiceAuth auth) : ControllerBase
{
    [HttpGet("api/licenses/movements/{productId:guid}")]
    [Authorize(Policy = "LicenseCoordinatorOnly")]
    public async Task<IActionResult> List(Guid productId, long? before = null, CancellationToken ct = default)
    {
        if (before is <= 0) return BadRequest();
        var allowDemo = config["Kinguin:Mode"] == "Mock" && config.GetValue<bool>("Kinguin:DemoAutoImport");
        var limit = before ?? long.MaxValue;
        var rows = await db.Database.SqlQuery<MovementRow>($"""
            SELECT "Id", "ProductId", "Kind", "UnitCostVnd", "CreatedAtUtc"
            FROM inventory_movements WHERE "ProductId" = {productId} AND "Id" < {limit}
              AND ({allowDemo} OR "Method" IS DISTINCT FROM 'MOCK_API')
            ORDER BY "Id" DESC LIMIT 21
            """).ToListAsync(ct);
        var started = await db.Database.SqlQuery<DateTime>($"SELECT \"StartedAtUtc\" AS \"Value\" FROM inventory_history_start").SingleAsync(ct);
        return Ok(new { startedAtUtc = started, items = rows.Take(20), nextBefore = rows.Count > 20 ? (long?)rows[19].Id : null });
    }

    [HttpPost("api/internal/inventory/order-costs")]
    public async Task<IActionResult> Costs(OrderCostRequest request, CancellationToken ct)
    {
        if (!auth.Validate(Request)) return Unauthorized();
        if (request.OrderIds is null || request.OrderIds.Length is < 1 or > 100) return BadRequest();
        var rows = await db.Database.SqlQuery<OrderCostRow>($"""
            SELECT "OrderId", COALESCE(SUM(CASE WHEN "Kind" = 'ASSIGN' THEN "UnitCostVnd" ELSE -"UnitCostVnd" END),0) AS "KnownCost",
              CAST(COUNT(*) FILTER (WHERE "Kind"='ASSIGN' AND "UnitCostVnd" IS NULL) - COUNT(*) FILTER (WHERE "Kind"='RETURN' AND "UnitCostVnd" IS NULL) AS int) AS "UnknownCostKeys",
              CAST(COUNT(*) FILTER (WHERE "Kind"='ASSIGN') AS int) AS "Assignments",
              CAST(COUNT(*) FILTER (WHERE "Kind"='RETURN') AS int) AS "Returns"
            FROM inventory_movements WHERE "OrderId" = ANY({request.OrderIds}) AND "Kind" IN ('ASSIGN','RETURN')
            GROUP BY "OrderId"
            """).ToListAsync(ct);
        var started = await db.Database.SqlQuery<DateTime>($"SELECT \"StartedAtUtc\" AS \"Value\" FROM inventory_history_start").SingleAsync(ct);
        return Ok(new { startedAtUtc = started, items = rows });
    }
}
