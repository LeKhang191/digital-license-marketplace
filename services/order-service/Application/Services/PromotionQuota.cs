using Microsoft.EntityFrameworkCore;
using OrderService.Domain.Entities;
using OrderService.Infrastructure.Catalog;
using OrderService.Infrastructure.Payment;
using OrderService.Infrastructure.Persistence;

namespace OrderService.Application.Services;

// One durable hold per campaign/order, in the same transaction as order creation.
// Capacity is consumed per discounted key, not per checkout. Paid/refunded orders never restore it.
public static class PromotionQuota
{
    public sealed class ExpiredHold
    {
        public Guid OrderId { get; set; }
        public string CustomerId { get; set; } = "";
        public decimal TotalAmount { get; set; }
        public DateTime CreatedAtUtc { get; set; }
    }
    public static async Task<bool> HoldAsync(OrderDbContext db, PaymentClient payments,
        Order order, IEnumerable<(CatalogPromotion Promotion, int Quantity)> lines, CancellationToken ct)
    {
        var groups = lines.GroupBy(x => x.Promotion.CampaignId!.Value).OrderBy(x => x.Key).ToArray();
        // Acquire all campaign locks in stable order to avoid deadlocks between carts.
        foreach (var group in groups)
        {
            var key = $"promotion:{group.Key:N}";
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({key}, 0))", ct);
        }
        foreach (var group in groups)
        {
            var campaign = group.Key;
            var policy = group.First().Promotion;
            if (policy.QuantityLimit is not int limit || limit <= 0 ||
                group.Any(x => x.Promotion.QuantityLimit != limit || x.Promotion.CustomerLimit != policy.CustomerLimit ||
                    x.Promotion.CampaignRevision != policy.CampaignRevision)) return false;
            var quantity = group.Sum(x => x.Quantity);
            var cutoff = DateTime.UtcNow.AddMinutes(-15);
            // Only recycle after the authoritative Payment Service proves absence under its debit lock.
            // A timeout or uncertain result retains the hold. Pending orders already paid stay counted.
            var expired = await db.Database.SqlQuery<ExpiredHold>($"""
                SELECT h."OrderId", h."CustomerId", o."TotalAmount", o."CreatedAtUtc"
                FROM promotion_holds h JOIN orders o ON o."Id"=h."OrderId"
                WHERE h."CampaignId"={campaign} AND o."Status"='PENDING' AND o."PaidAtUtc" IS NULL
                    AND o."CreatedAtUtc"<={cutoff}
                ORDER BY o."CreatedAtUtc" LIMIT 20
                """).ToListAsync(ct);
            foreach (var old in expired)
            {
                var (_, error) = await payments.FindWalletPaymentAsync(new PaymentSessionRequest(old.OrderId,
                    old.CustomerId, old.TotalAmount, old.CreatedAtUtc, "127.0.0.1", old.CreatedAtUtc.AddMinutes(15)), ct);
                if (error == "PAYMENT_UNAVAILABLE") break;
                if (error == "PAYMENT_NOT_FOUND")
                    await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM promotion_holds WHERE \"CampaignId\"={campaign} AND \"OrderId\"={old.OrderId}", ct);
            }
            var used = await db.Database.SqlQuery<long>($"SELECT COALESCE(SUM(\"Quantity\"),0)::bigint AS \"Value\" FROM promotion_holds WHERE \"CampaignId\"={campaign}").SingleAsync(ct);
            if (used + quantity > limit) return false;
            if (policy.CustomerLimit is int customerLimit)
            {
                var personal = await db.Database.SqlQuery<long>($"SELECT COALESCE(SUM(\"Quantity\"),0)::bigint AS \"Value\" FROM promotion_holds WHERE \"CampaignId\"={campaign} AND \"CustomerId\"={order.KeycloakUserId}").SingleAsync(ct);
                if (personal + quantity > customerLimit) return false;
            }
        }
        // Only persist a new order and its holds after ALL campaigns admit it.
        db.Orders.Add(order);
        await db.SaveChangesAsync(ct);
        foreach (var group in groups)
        {
            var campaign = group.Key;
            var quantity = group.Sum(x => x.Quantity);
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO promotion_holds ("CampaignId", "OrderId", "CustomerId", "Quantity")
                VALUES ({campaign}, {order.Id}, {order.KeycloakUserId}, {quantity})
                """, ct);
        }
        return true;
    }
}
