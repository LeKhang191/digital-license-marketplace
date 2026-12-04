using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using OrderService.Domain.Entities;
using OrderService.Infrastructure.Catalog;
using OrderService.Infrastructure.Persistence;

namespace OrderService.Controllers;

[ApiController]
[Route("api/transactions")]
[Authorize(Policy = "TransactionAuditorOnly")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class TransactionAuditController(OrderDbContext db, IHttpClientFactory clients) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 25,
        [FromQuery] DateTime? from = null,
        [FromQuery] DateTime? to = null,
        [FromQuery] DateTime? toExclusive = null,
        [FromQuery] string? status = null,
        [FromQuery] string? paymentMethod = null,
        CancellationToken ct = default)
    {
        if (page < 1 || page > 1000000 || pageSize < 1 || pageSize > 100)
            return BadRequest(new { error = "Invalid pagination" });

        if ((to.HasValue && toExclusive.HasValue) ||
            (from.HasValue && to.HasValue && from.Value > to.Value) ||
            (from.HasValue && toExclusive.HasValue && from.Value >= toExclusive.Value))
            return BadRequest(new { error = "Invalid date range" });
        // Order-side payment records, including orders subsequently refunded.
        var query = db.Orders.AsNoTracking().Where(o => o.PaidAtUtc != null);
        if (from.HasValue) query = query.Where(o => o.PaidAtUtc >= DateTime.SpecifyKind(from.Value, DateTimeKind.Utc));
        if (to.HasValue) query = query.Where(o => o.PaidAtUtc <= DateTime.SpecifyKind(to.Value, DateTimeKind.Utc));
        if (toExclusive.HasValue) query = query.Where(o => o.PaidAtUtc < DateTime.SpecifyKind(toExclusive.Value, DateTimeKind.Utc));
        if (!string.IsNullOrWhiteSpace(status)) query = query.Where(o => o.Status == status.Trim());
        if (!string.IsNullOrWhiteSpace(paymentMethod)) query = query.Where(o => o.PaymentMethod == paymentMethod.Trim());

        // One SQL aggregate instead of seven separate scans/round trips. The summary
        // uses one statement snapshot; page rows still use the existing separate query.
        var totals = await query.GroupBy(_ => 1).Select(g => new
        {
            Total = g.Count(),
            Refunded = g.Count(o => o.Status == OrderStatus.Refunded),
            Completed = g.Count(o => o.Status == OrderStatus.Completed),
            GrossRevenue = g.Sum(o => o.TotalAmount),
            RefundedAmount = g.Sum(o => o.Status == OrderStatus.Refunded ? o.TotalAmount : 0m),
            DemoTaxTotal = g.Sum(o => o.TaxAmount ?? 0m),
            TaxKnownOrders = g.Count(o => o.TaxAmount != null)
        }).SingleOrDefaultAsync(ct);
        var total = totals?.Total ?? 0;
        var refunded = totals?.Refunded ?? 0;
        var completed = totals?.Completed ?? 0;
        var grossRevenue = totals?.GrossRevenue ?? 0m;
        var refundedAmount = totals?.RefundedAmount ?? 0m;
        var demoTaxTotal = totals?.DemoTaxTotal ?? 0m;
        var taxKnownOrders = totals?.TaxKnownOrders ?? 0;

        var items = await query.OrderByDescending(o => o.PaidAtUtc).ThenByDescending(o => o.Id)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(o => new {
                o.Id, o.KeycloakUserId, o.CustomerEmail, o.TotalAmount,
                o.TaxRatePercent, o.TaxAmount,
                o.PaymentMethod, o.PaymentRef, o.Status, o.PaidAtUtc, o.CreatedAtUtc,
                ItemCount = o.Items.Count,
                Items = o.Items.Select(i => new { i.Price, i.PromotionSnapshotJson }).ToList()
            })
            .ToListAsync(ct);

        static decimal? OrderDiscount(IEnumerable<string?> snapshots, Func<int, decimal> priceAt)
        {
            var sum = 0m;
            var idx = 0;
            foreach (var raw in snapshots)
            {
                var p = priceAt(idx++);
                if (string.IsNullOrWhiteSpace(raw)) continue;
                try
                {
                    var promo = JsonSerializer.Deserialize<CatalogPromotion>(raw);
                    if (promo is null || promo.BasePrice < p || promo.FinalPrice != p) return null;
                    sum += promo.BasePrice - p;
                }
                catch (JsonException) { return null; }
            }
            return sum;
        }

        CostResponse? costs = null;
        if (items.Count > 0)
        {
            try
            {
                using var client = clients.CreateClient("RefundLicense");
                using var response = await client.PostAsJsonAsync("api/internal/inventory/order-costs", new { OrderIds = items.Select(o => o.Id).ToArray() }, ct);
                if (response.IsSuccessStatusCode) costs = await response.Content.ReadFromJsonAsync<CostResponse>(ct);
            }
            catch (Exception e) when (e is HttpRequestException or JsonException || (e is OperationCanceledException && !ct.IsCancellationRequested)) { }
        }
        var lookup = costs?.Items?.ToDictionary(x => x.OrderId);
        decimal pageKnownCost = 0m;
        int costCoveredOrders = 0, unknownCostOrders = 0;
        var result = items.Select(o => {
            var c = lookup?.GetValueOrDefault(o.Id);
            decimal? revenue = o.Status == OrderStatus.Completed ? o.TotalAmount : o.Status == OrderStatus.Refunded ? 0m : null;
            var covered = lookup != null && costs != null && o.CreatedAtUtc >= costs.StartedAtUtc && revenue.HasValue;
            var complete = covered && (c == null ? o.Status == OrderStatus.Refunded : c.UnknownCostKeys == 0 && c.KnownCost >= 0 && c.Returns <= c.Assignments && (o.Status == OrderStatus.Refunded || c.Assignments - c.Returns >= o.ItemCount));
            decimal? cost = complete ? c?.KnownCost ?? 0m : null;
            if (cost.HasValue) { pageKnownCost += cost.Value; costCoveredOrders++; }
            else unknownCostOrders++;
            var discountAmount = OrderDiscount(o.Items.Select(x => x.PromotionSnapshotJson), idx => o.Items[idx].Price);
            return new {
                o.Id, o.KeycloakUserId, o.CustomerEmail, o.TotalAmount,
                o.TaxRatePercent, o.TaxAmount, discountAmount,
                o.PaymentMethod, o.PaymentRef, o.Status, o.PaidAtUtc,
                netRevenue = revenue, cost, grossProfit = revenue - cost
            };
        }).ToList();

        var summary = new {
            totalOrders = total,
            completedOrders = completed,
            refundedOrders = refunded,
            grossRevenue,
            refundedAmount,
            netRevenue = grossRevenue - refundedAmount,
            demoTaxTotal,
            taxKnownOrders,
            pageKnownCost,
            costCoveredOrders,
            unknownCostOrders
        };
        return Ok(new { total, refunded, page, pageSize, summary, items = result });
    }
    public sealed record CostResponse(DateTime StartedAtUtc, CostRow[] Items);
    public sealed record CostRow(Guid OrderId, decimal KnownCost, int UnknownCostKeys, int Assignments, int Returns);
}
