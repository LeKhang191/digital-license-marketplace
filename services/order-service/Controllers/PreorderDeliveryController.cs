using Contracts.Events;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using OrderService.Domain.Entities;
using OrderService.Infrastructure.Persistence;

namespace OrderService.Controllers;

[ApiController]
[Route("api/preorders")]
[Authorize(Roles = "catalog_manager")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class PreorderDeliveryController(OrderDbContext db) : ControllerBase
{
    public sealed record DelayRequest(DateTimeOffset DeliveryAtUtc, string? Reason);

    // Only postpone an already paid order whose fulfillment has never become due.
    // Lock outbox first, matching the publisher's lock order.
    [HttpGet("product/{productId:guid}")]
    public async Task<IActionResult> List(Guid productId, [FromQuery] int page = 1, CancellationToken ct = default)
    {
        if (page < 1 || page > 1000000) return BadRequest();
        var now = DateTime.UtcNow;
        var query = db.Orders.AsNoTracking().Where(o => o.PaidAtUtc != null &&
            o.PreorderDeliveryAtUtc != null && o.Items.Any(i => i.ProductId == productId));
        var total = await query.CountAsync(ct);
        var items = await query.OrderByDescending(o => o.PaidAtUtc).ThenByDescending(o => o.Id)
            .Skip((page-1)*10).Take(10).Select(o => new {
                o.Id, o.Status, o.PaidAtUtc, o.PreorderDeliveryAtUtc,
                quantity = o.Items.Count(i => i.ProductId == productId),
                canDelay = o.Status == OrderStatus.Paid && o.PaidEventSentAtUtc == null && o.PreorderDeliveryAtUtc > now
            }).ToListAsync(ct);
        return Ok(new { total, page, pageSize = 10, items });
    }

    [HttpPost("{id:guid}/delay")]
    public async Task<IActionResult> Delay(Guid id, DelayRequest request, CancellationToken ct)
    {
        var actor = User.FindFirst("sub")?.Value;
        if (string.IsNullOrWhiteSpace(actor)) return Unauthorized();
        var reason = request.Reason?.Trim();
        var target = request.DeliveryAtUtc.UtcDateTime;
        if (string.IsNullOrWhiteSpace(reason) || reason.Length > 500 || target > DateTime.UtcNow.AddYears(2))
            return BadRequest(new { code = "INVALID_DELIVERY_DELAY" });

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var messages = await db.OutboxMessages.FromSqlInterpolated($"""
            SELECT * FROM outbox_messages WHERE "AggregateId" = {id}
              AND "RoutingKey" = {EventRoutes.OrderPaid} FOR UPDATE
            """).ToListAsync(ct);
        var rows = await db.Orders.FromSqlInterpolated($"""
            SELECT * FROM orders WHERE "Id" = {id} FOR UPDATE
            """).ToListAsync(ct);
        var order = rows.SingleOrDefault();
        if (order is null) return NotFound();
        var now = DateTime.UtcNow;
        if (order.Status != OrderStatus.Paid || order.PaidAtUtc is null ||
            order.PreorderDeliveryAtUtc is not { } previous || previous <= now ||
            order.PaidEventSentAtUtc is not null || messages.Count != 1 ||
            messages[0].PublishedAtUtc is not null || messages[0].CanceledAtUtc is not null || messages[0].RetryCount != 0 ||
            messages[0].NextRetryAtUtc <= now)
            return Conflict(new { code = "DELIVERY_ALREADY_STARTED_OR_NOT_PREORDER" });
        if (target <= previous) return BadRequest(new { code = "DELIVERY_MUST_BE_POSTPONED" });
        order.PreorderDeliveryAtUtc = target;
        messages[0].NextRetryAtUtc = target;
        var changeId = Guid.NewGuid();
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO preorder_delivery_history
                ("Id", "OrderId", "PreviousAtUtc", "DeliveryAtUtc", "ChangedAtUtc", "ChangedBy", "Reason")
            VALUES ({changeId}, {id}, {previous}, {target}, {now}, {actor}, {reason})
            """, ct);
        db.OutboxMessages.Add(new OutboxMessage
        {
            AggregateId = changeId, RoutingKey = EventRoutes.OrderDeliveryDelayed,
            Payload = JsonSerializer.Serialize(new OrderDeliveryDelayedEvent(changeId, id,
                order.KeycloakUserId, order.CustomerEmail, order.TotalAmount, order.CustomerEmailVerified, target),
                new JsonSerializerOptions(JsonSerializerDefaults.Web)),
            CreatedAtUtc = now, NextRetryAtUtc = now
        });
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Ok(new { id, preorderDeliveryAtUtc = target });
    }

    [HttpGet("{id:guid}/delivery-history")]
    public async Task<IActionResult> History(Guid id, CancellationToken ct)
    {
        var records = await db.Database.SqlQuery<DelayHistory>($"""
            SELECT "PreviousAtUtc", "DeliveryAtUtc", "ChangedAtUtc", "ChangedBy", "Reason"
            FROM preorder_delivery_history WHERE "OrderId" = {id}
            ORDER BY "ChangedAtUtc" DESC, "Id" DESC LIMIT 100
            """).ToListAsync(ct);
        return Ok(records);
    }

    public sealed class DelayHistory
    {
        public DateTime PreviousAtUtc { get; set; }
        public DateTime DeliveryAtUtc { get; set; }
        public DateTime ChangedAtUtc { get; set; }
        public string ChangedBy { get; set; } = "";
        public string Reason { get; set; } = "";
    }
}
