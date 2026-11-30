using System.Net.Http.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using OrderService.Domain.Entities;
using OrderService.Infrastructure.Persistence;

namespace OrderService.Controllers;

[ApiController]
[Route("api/transactions")]
[Authorize(Policy = "TransactionAuditorOnly")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class TransactionAuditController(OrderDbContext db, IHttpClientFactory clients) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List([FromQuery] int page = 1,
        [FromQuery] int pageSize = 25, CancellationToken ct = default)
    {
        if (page < 1 || page > 1000000 || pageSize < 1 || pageSize > 100)
            return BadRequest(new { error = "Invalid pagination" });

        // Order-side payment records, including orders subsequently refunded.
        var query = db.Orders.AsNoTracking().Where(o => o.PaidAtUtc != null);
        var total = await query.CountAsync(ct);
        var refunded = await query.CountAsync(o => o.Status == OrderStatus.Refunded, ct);
        var items = await query.OrderByDescending(o => o.PaidAtUtc).ThenByDescending(o => o.Id)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(o => new { o.Id, o.KeycloakUserId, o.CustomerEmail, o.TotalAmount,
                o.PaymentMethod, o.PaymentRef, o.Status, o.PaidAtUtc, o.CreatedAtUtc, ItemCount = o.Items.Count })
            .ToListAsync(ct);
        CostResponse? costs = null;
        if (items.Count > 0)
        {
            try
            {
                using var client = clients.CreateClient("RefundLicense");
                using var response = await client.PostAsJsonAsync("api/internal/inventory/order-costs", new { OrderIds = items.Select(o => o.Id).ToArray() }, ct);
                if (response.IsSuccessStatusCode) costs = await response.Content.ReadFromJsonAsync<CostResponse>(ct);
            }
            catch (Exception e) when (e is HttpRequestException or System.Text.Json.JsonException || (e is OperationCanceledException && !ct.IsCancellationRequested)) { }
        }
        var lookup = costs?.Items?.ToDictionary(x => x.OrderId);
        var result = items.Select(o => {
            var c = lookup?.GetValueOrDefault(o.Id);
            decimal? revenue = o.Status == OrderStatus.Completed ? o.TotalAmount : o.Status == OrderStatus.Refunded ? 0m : null;
            var covered = lookup != null && costs != null && o.CreatedAtUtc >= costs.StartedAtUtc && revenue.HasValue;
            var complete = covered && (c == null ? o.Status == OrderStatus.Refunded : c.UnknownCostKeys == 0 && c.KnownCost >= 0 && c.Returns <= c.Assignments && (o.Status == OrderStatus.Refunded || c.Assignments - c.Returns >= o.ItemCount));
            decimal? cost = complete ? c?.KnownCost ?? 0m : null;
            return new { o.Id, o.KeycloakUserId, o.CustomerEmail, o.TotalAmount, o.PaymentMethod, o.PaymentRef, o.Status, o.PaidAtUtc,
                netRevenue = revenue, cost, grossProfit = revenue - cost };
        });
        return Ok(new { total, refunded, page, pageSize, items = result });
    }
    public sealed record CostResponse(DateTime StartedAtUtc, CostRow[] Items);
    public sealed record CostRow(Guid OrderId, decimal KnownCost, int UnknownCostKeys, int Assignments, int Returns);
}
