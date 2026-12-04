using Marketplace.Shared.Monitoring;
using System.Security.Cryptography;
using System.Text.Json;
using Contracts.Events;
using LicenseVault.Api.Application.Interfaces;
using LicenseVault.Api.Domain.Entities;
using LicenseVault.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace LicenseVault.Api.Application.Services;

public sealed class LicenseAllocationService(
    LicenseDbContext db,
    ILogger<LicenseAllocationService> log, IConfiguration config
) 
{
    private static readonly JsonSerializerOptions Json =
        new(JsonSerializerDefaults.Web);

    public async Task ProcessAsync(OrderPaidEvent message, CancellationToken ct, bool reserveOnly = false)
    {
        Validate(message);
        if (message.ReserveStock && message.PaidAtUtc.Kind != DateTimeKind.Utc) throw new InvalidDataException("Invalid paid timestamp.");
        if (reserveOnly && !message.ReserveStock) throw new InvalidDataException("Invalid stock reservation event.");
        var fingerprint = GetFingerprint(message);
        var allowDemo = config["Kinguin:Mode"] == "Mock" && config.GetValue<bool>("Kinguin:DemoAutoImport");
        var allowActivationMock = config.GetValue<bool>("Activation:EnableMock");
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await LicenseOrderLock.AcquireAsync(db, message.OrderId, ct);
        var previous = await db.AllocationResults.FirstOrDefaultAsync(x => x.OrderId == message.OrderId, ct);
        var guard = await db.LicenseRefundGuards.AsNoTracking().FirstOrDefaultAsync(x => x.OrderId == message.OrderId, ct);
        if (guard is not null)
        {
            // A cancellation may beat the early stock event. Never recreate the claim.
            if (guard.Mode == "PREORDER_CANCEL" && guard.CustomerId == message.KeycloakUserId && message.ReserveStock)
            {
                await transaction.CommitAsync(ct);
                return;
            }
            // Preserve idempotent terminal replays (including historical refunds).
            if (previous is not null && previous.RequestFingerprint == fingerprint &&
                (previous.Status is "ASSIGNED" or "OUT_OF_STOCK"))
            {
                await transaction.CommitAsync(ct);
                return;
            }
            throw new InvalidDataException("Order is protected by a refund guard.");
        }
        if (previous is not null)
        {
            if (previous.RequestFingerprint != fingerprint) throw new InvalidDataException("Conflicting event for the same order.");
            var retry = reserveOnly
                ? previous.Status == "RESERVING_STOCK" && previous.NextRetryAtUtc <= DateTime.UtcNow
                : (previous.Status is "RESERVING_STOCK" or "STOCK_RESERVED") ||
                    (previous.Status == "WAITING_STOCK" && previous.NextRetryAtUtc <= DateTime.UtcNow);
            if (!retry)
            {
                await transaction.CommitAsync(ct);
                return;
            }
        }

        var groups = message.Items.GroupBy(i => i.ProductId).OrderBy(g => g.Key).ToArray();
        foreach (var group in groups) await StockPriority.LockAsync(db, group.Key, ct);
        var held = await db.LicenseKeys.FromSqlInterpolated($"""
            SELECT * FROM license_keys WHERE "OrderId"={message.OrderId} AND "Status"={LicenseStatus.Reserved}
            ORDER BY "Id" FOR UPDATE
            """).ToListAsync(ct);
        if (held.Any(k => k.CustomerId != message.KeycloakUserId || k.AssignedAtUtc != null ||
            k.RevealedAtUtc != null || !message.Items.Any(i => i.ItemId == k.OrderItemId && i.ProductId == k.ProductId)))
            throw new InvalidDataException("Reserved license does not match order.");
        if (!message.ReserveStock && held.Count != 0) throw new InvalidDataException("Unexpected reserved keys.");

        // Mock stock may be disabled after reservation. Never deliver a demo key in live mode.
        if (held.Count > 0)
        {
            var batchIds = held.Where(k => k.ImportBatchId.HasValue).Select(k => k.ImportBatchId!.Value).ToArray();
            var batches = await db.Set<LicenseImportBatch>().AsNoTracking().Where(b => batchIds.Contains(b.Id))
                .ToDictionaryAsync(b => b.Id, b => b.Method, ct);
            foreach (var k in held.ToArray())
            {
                if (k.ImportBatchId is { } batchId && batches.TryGetValue(batchId, out var method) &&
                    ((!allowDemo && method == "MOCK_API") || (!allowActivationMock && method == "ACTIVATION_MOCK")))
                {
                    Release(k); held.Remove(k);
                }
            }
            // Flush released mock keys before selection; they remain excluded by batch method.
            await db.SaveChangesAsync(ct);
        }

        var selected = new List<(OrderItemRef Item, LicenseKey License)>();
        Guid? missingProduct = null;
        foreach (var group in groups)
        {
            var productId = group.Key;
            var items = group.OrderBy(i => i.ItemId).ToArray();
            foreach (var item in items)
            {
                var existing = held.SingleOrDefault(k => k.OrderItemId == item.ItemId);
                if (existing is not null) selected.Add((item, existing));
            }
            var remaining = items.Where(i => !held.Any(k => k.OrderItemId == i.ItemId)).ToArray();
            if (remaining.Length == 0) continue;
            var protectedCount = message.ReserveStock
                ? await StockPriority.CountProtectedAsync(db, productId, ct, message.PaidAtUtc, message.OrderId)
                : await StockPriority.CountProtectedAsync(db, productId, ct);
            var available = await db.LicenseKeys.FromSqlInterpolated($"""
                SELECT * FROM license_keys WHERE "ProductId"={productId} AND "Status"={LicenseStatus.Available}
                  AND "OrderId" IS NULL AND "OrderItemId" IS NULL AND "CustomerId" IS NULL
                  AND ({allowDemo} OR NOT EXISTS (SELECT 1 FROM license_import_batches b WHERE b."Id"=license_keys."ImportBatchId" AND b."Method"='MOCK_API'))
                  AND ({allowActivationMock} OR NOT EXISTS (SELECT 1 FROM license_import_batches b WHERE b."Id"=license_keys."ImportBatchId" AND b."Method"='ACTIVATION_MOCK'))
                ORDER BY "CreatedAtUtc", "Id" LIMIT {remaining.Length} OFFSET {protectedCount} FOR UPDATE
                """).ToListAsync(ct);
            for (int i = 0; i < available.Count; i++) selected.Add((remaining[i], available[i]));
            if (available.Count != remaining.Length)
            {
                missingProduct ??= productId;
                if (!message.ReserveStock) break;
            }
        }

        var now = DateTime.UtcNow;
        var result = previous ?? new AllocationResult
        {
            OrderId = message.OrderId, CustomerId = message.KeycloakUserId,
            RequestFingerprint = fingerprint, ProcessedAtUtc = now, NextRetryAtUtc = now
        };
        // The shortage deadline begins at the first delivery attempt, not early reservation.
        if (!reserveOnly && (previous?.Status is "RESERVING_STOCK" or "STOCK_RESERVED")) result.ProcessedAtUtc = now;
        if (reserveOnly)
        {
            Hold(selected, message);
            result.Status = missingProduct.HasValue ? "RESERVING_STOCK" : "STOCK_RESERVED";
            result.RoutingKey = EventRoutes.PreorderStockRequested;
            result.Payload = JsonSerializer.Serialize(message, Json);
            result.NextRetryAtUtc = now.AddSeconds(15);
            result.LastError = null;
        }
        else if (missingProduct.HasValue && message.WaitForStock && now < result.ProcessedAtUtc.AddHours(24))
        {
            if (message.ReserveStock) Hold(selected, message);
            result.Status = "WAITING_STOCK";
            result.RoutingKey = EventRoutes.OrderPaid;
            result.Payload = JsonSerializer.Serialize(message, Json);
            result.NextRetryAtUtc = now.AddSeconds(15);
            result.LastError = null;
        }
        else if (missingProduct.HasValue)
        {
            foreach (var k in held) Release(k);
            result.Status = "OUT_OF_STOCK";
            result.RoutingKey = EventRoutes.KeyOutOfStock;
            result.Payload = JsonSerializer.Serialize(new KeyOutOfStockEvent(message.OrderId,
                missingProduct.Value, "Insufficient license stock"), Json);
            result.NextRetryAtUtc = now;
            result.LastError = null;
        }
        else
        {
            var assigned = new List<AssignedKey>();
            foreach (var pair in selected)
            {
                var license = pair.License;
                license.Status = LicenseStatus.Assigned;
                license.OrderId = message.OrderId;
                license.OrderItemId = pair.Item.ItemId;
                license.CustomerId = message.KeycloakUserId;
                license.AssignedAtUtc = now;
                assigned.Add(new AssignedKey(pair.Item.ItemId, pair.Item.ProductId, license.Id));
            }
            result.Status = "ASSIGNED";
            result.RoutingKey = EventRoutes.KeyAssigned;
            result.Payload = JsonSerializer.Serialize(new KeyAssignedEvent(message.OrderId,
                message.KeycloakUserId, message.CustomerEmail, assigned), Json);
            result.NextRetryAtUtc = now;
            result.LastError = null;
        }
        if (previous is null) db.AllocationResults.Add(result);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        if (result.Status == "ASSIGNED") DlmMetrics.BusinessEvent("licenses_assigned");
        log.LogInformation("Order {OrderId} allocation result: {Status}", message.OrderId, result.Status);
    }

    private static void Hold(IEnumerable<(OrderItemRef Item, LicenseKey License)> selected, OrderPaidEvent message)
    {
        foreach (var pair in selected)
        {
            var key = pair.License;
            key.Status = LicenseStatus.Reserved;
            key.OrderId = message.OrderId;
            key.OrderItemId = pair.Item.ItemId;
            key.CustomerId = message.KeycloakUserId;
        }
    }

    private static void Release(LicenseKey key)
    {
        key.Status = LicenseStatus.Available;
        key.OrderId = null;
        key.OrderItemId = null;
        key.CustomerId = null;
        key.AssignedAtUtc = null;
        key.RevealedAtUtc = null;
    }

    private static string GetFingerprint(
        OrderPaidEvent message)
    {
        var normalized = message with
        {
            Items = message.Items
                .OrderBy(i => i.ItemId)
                .ToArray()
        };

        var bytes = JsonSerializer.SerializeToUtf8Bytes(
            normalized, Json);

        return Convert.ToHexString(
            SHA256.HashData(bytes)
        ).ToLowerInvariant();
    }

    private static void Validate(OrderPaidEvent message)
    {
        if (message.OrderId == Guid.Empty ||
            string.IsNullOrWhiteSpace(
                message.KeycloakUserId) ||
            message.KeycloakUserId.Length > 255 ||
            message.Amount <= 0 ||
            message.Items is null ||
            message.Items.Count == 0 ||
            message.Items.Count > 10)
        {
            throw new InvalidDataException(
                "Invalid OrderPaidEvent.");
        }

        if (message.Items.Any(i =>
            i is null ||
            i.ItemId == Guid.Empty ||
            i.ProductId == Guid.Empty))
        {
            throw new InvalidDataException(
                "Invalid order items.");
        }

        if (message.Items
            .Select(i => i.ItemId)
            .Distinct()
            .Count() != message.Items.Count)
        {
            throw new InvalidDataException(
                "Duplicate order item IDs.");
        }
    }
}
