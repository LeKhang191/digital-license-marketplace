using Microsoft.EntityFrameworkCore;

namespace LicenseVault.Api.Infrastructure.Persistence;

// A product-scoped lock serializes competing allocations/replacements. Known paid
// preorder claims are protected even before their next reservation retry executes.
public static class StockPriority
{
    public static async Task LockAsync(LicenseDbContext db, Guid productId, CancellationToken ct)
    {
        if (db.Database.CurrentTransaction is null) throw new InvalidOperationException("Transaction required");
        var key = $"license-stock:{productId:N}";
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({key}, 0))", ct);
    }

    public static Task<int> CountProtectedAsync(LicenseDbContext db, Guid productId,
        CancellationToken ct, DateTime? beforePaidAt = null, Guid? beforeOrderId = null)
    {
        var all = beforePaidAt is null;
        var paid = beforePaidAt ?? DateTime.UnixEpoch;
        var order = beforeOrderId ?? Guid.Empty;
        var product = productId.ToString("D");
        return db.Database.SqlQuery<int>($"""
            SELECT CAST(COUNT(*) AS integer) AS "Value"
            FROM allocation_results a
            CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(a."Payload"->'items')='array'
                THEN a."Payload"->'items' ELSE '[]'::jsonb END) item
            WHERE a."Status" IN ('RESERVING_STOCK', 'WAITING_STOCK')
              AND a."Payload"->>'reserveStock'='true'
              AND item->>'productId' = {product}
              AND ({all} OR (a."Payload"->>'paidAtUtc')::timestamptz < {paid}
                 OR ((a."Payload"->>'paidAtUtc')::timestamptz = {paid} AND a."OrderId" < {order}))
              AND NOT EXISTS (SELECT 1 FROM license_keys k WHERE k."OrderId"=a."OrderId"
                  AND k."Status"='RESERVED' AND k."OrderItemId"::text=item->>'itemId')
            """).SingleAsync(ct);
    }

    public sealed class ProtectedRow
    {
        public Guid ProductId { get; set; }
        public int Count { get; set; }
    }

    public static async Task<Dictionary<Guid, int>> CountProtectedByProductAsync(LicenseDbContext db, Guid[] ids, CancellationToken ct)
    {
        var products = ids.Select(id => id.ToString("D")).ToArray();
        var rows = await db.Database.SqlQuery<ProtectedRow>($"""
            SELECT (item->>'productId')::uuid AS "ProductId", CAST(COUNT(*) AS integer) AS "Count"
            FROM allocation_results a
            CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(a."Payload"->'items')='array'
                THEN a."Payload"->'items' ELSE '[]'::jsonb END) item
            WHERE a."Status" IN ('RESERVING_STOCK', 'WAITING_STOCK')
              AND a."Payload"->>'reserveStock'='true' AND item->>'productId' = ANY({products})
              AND NOT EXISTS (SELECT 1 FROM license_keys k WHERE k."OrderId"=a."OrderId"
                  AND k."Status"='RESERVED' AND k."OrderItemId"::text=item->>'itemId')
            GROUP BY item->>'productId'
            """).ToListAsync(ct);
        return rows.ToDictionary(x => x.ProductId, x => x.Count);
    }
}
