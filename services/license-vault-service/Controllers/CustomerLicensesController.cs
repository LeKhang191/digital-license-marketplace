using Marketplace.Shared.Licensing;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using LicenseVault.Api.Application.Interfaces;
using LicenseVault.Api.Domain.Entities;
using LicenseVault.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LicenseVault.Api.Controllers;

[ApiController]
[Route("api/licenses/me")]
[Authorize(Policy = "CustomerOnly")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class CustomerLicensesController(
    LicenseDbContext db,
    ILicenseEncryption encryption,
    IHttpClientFactory clients,
    IConfiguration config
) : ControllerBase
{
    private sealed record OrderItem(Guid Id, Guid ProductId, int? WarrantyDays, DateTime? WarrantyExpiresAtUtc, string? ActivationPlatform, string? StoreUrl, LicensePolicy? LicensePolicy);

    private sealed record OrderInfo(
        Guid Id,
        string Status,
        List<OrderItem> Items
    );

    private IQueryable<LicenseKey> Owned(string customer)
        => db.LicenseKeys.AsNoTracking().Where(k =>
            k.CustomerId == customer &&
            k.Status == LicenseStatus.Assigned &&
            k.OrderId != null &&
            k.OrderItemId != null &&
            k.AssignedAtUtc != null);

    private static bool Eligible(
        OrderInfo? order,
        Guid? orderId,
        Guid? itemId,
        Guid productId)
        => order is not null &&
           order.Id == orderId &&
           order.Status == "COMPLETED" &&
           order.Items is not null &&
           order.Items.Any(i =>
               i.Id == itemId &&
               i.ProductId == productId);

    private async Task<T?> Fetch<T>(
        string path,
        CancellationToken ct
    ) where T : class
    {
        using var request =
            new HttpRequestMessage(HttpMethod.Get, path);

        if (!AuthenticationHeaderValue.TryParse(
            Request.Headers.Authorization.ToString(),
            out var auth) ||
            !string.Equals(
                auth.Scheme,
                "Bearer",
                StringComparison.OrdinalIgnoreCase))
        {
            throw new HttpRequestException(
                "Missing bearer token");
        }

        request.Headers.Authorization = auth;

        using var response = await clients
            .CreateClient("LicenseOrders")
            .SendAsync(request, ct);

        if (response.StatusCode == HttpStatusCode.NotFound)
            return null;

        response.EnsureSuccessStatusCode();

        return await response.Content
            .ReadFromJsonAsync<T>(cancellationToken: ct)
            ?? throw new JsonException("Empty order response");
    }

    private IActionResult Unavailable()
        => StatusCode(503, new
        {
            error = "Tạm thời không thể xác minh đơn hàng. Vui lòng thử lại."
        });

    [HttpGet]
    public async Task<IActionResult> List(
        [FromQuery] Guid? orderId,
        CancellationToken ct)
    {
        var customer = User.FindFirst("sub")?.Value;

        if (string.IsNullOrWhiteSpace(customer))
            return Unauthorized();

        try
        {
            var query = Owned(customer)
                .Where(k => !db.LicenseRefundGuards
                    .Any(g => g.OrderId == k.OrderId));

            if (orderId.HasValue)
                query = query.Where(k => k.OrderId == orderId);

            var rows = await query
                .OrderByDescending(k => k.AssignedAtUtc)
                .Select(k => new
                {
                    k.Id,
                    k.SerialNumber,
                    k.ProductId,
                    k.OrderId,
                    k.OrderItemId,
                    k.Status,
                    k.AssignedAtUtc,
                    k.RevealedAtUtc,
                    isRevealed = k.RevealedAtUtc != null
                })
                .ToListAsync(ct);

            if (rows.Count == 0)
                return Ok(rows);

            var orders = await Fetch<List<OrderInfo>>(
                "api/orders", ct) ?? [];

            var byId = orders.ToDictionary(o => o.Id);

            return Ok(rows.Where(k =>
                byId.TryGetValue(k.OrderId!.Value, out var order) &&
                Eligible(order, k.OrderId, k.OrderItemId, k.ProductId))
                .Select(k => new { k.Id, k.SerialNumber, k.ProductId, k.OrderId, k.OrderItemId, k.Status, k.AssignedAtUtc, k.RevealedAtUtc, k.isRevealed,
                    warranty = byId[k.OrderId!.Value].Items.Where(i => i.Id == k.OrderItemId).Select(i => new { i.WarrantyDays, i.WarrantyExpiresAtUtc, i.ActivationPlatform, i.StoreUrl, i.LicensePolicy }).Single() })
                .ToList());
        }
        catch (Exception ex) when (
            ex is HttpRequestException or JsonException ||
            (ex is OperationCanceledException &&
             !ct.IsCancellationRequested))
        {
            return Unavailable();
        }
    }

    public sealed record ActivationRequest(Guid RequestId, string Action, Guid DeviceId,
        string? DeviceName, Guid? PreviousDeviceId);

    [HttpGet("{id:guid}/activation")]
    public Task<IActionResult> Activation(Guid id, CancellationToken ct)
        => ManageActivation(id, null, ct);

    [HttpPost("{id:guid}/activation")]
    public Task<IActionResult> ChangeActivation(Guid id, [FromBody] ActivationRequest request, CancellationToken ct)
        => ManageActivation(id, request, ct);

    private async Task<IActionResult> ManageActivation(Guid id, ActivationRequest? request, CancellationToken ct)
    {
        var customer = User.FindFirst("sub")?.Value;
        if (string.IsNullOrWhiteSpace(customer)) return Unauthorized();
        var enabled = config.GetValue<bool>("Activation:EnableMock");
        var key = await Owned(customer).SingleOrDefaultAsync(k => k.Id == id, ct);
        if (key is null || key.OrderId is null) return NotFound();
        try
        {
            var order = await Fetch<OrderInfo>($"api/orders/{key.OrderId}", ct);
            if (!Eligible(order, key.OrderId, key.OrderItemId, key.ProductId)) return NotFound();
            await using var transaction = await db.Database.BeginTransactionAsync(ct);
            await LicenseOrderLock.AcquireAsync(db, key.OrderId.Value, ct);
            if (await db.LicenseRefundGuards.AnyAsync(x => x.OrderId == key.OrderId.Value, ct))
                return Conflict(new { code = "LICENSE_REFUND_LOCKED" });
            var rows = await db.LicenseKeys.FromSqlInterpolated($"""
                SELECT * FROM license_keys WHERE "Id" = {id} AND "CustomerId" = {customer}
                  AND "Status" = {LicenseStatus.Assigned} FOR UPDATE
                """).ToListAsync(ct);
            var current = rows.SingleOrDefault();
            if (current is null || current.OrderId != key.OrderId || current.OrderItemId != key.OrderItemId ||
                current.ProductId != key.ProductId || current.AssignedAtUtc is null) return NotFound();
            var state = await db.ManagedActivations.SingleOrDefaultAsync(x => x.LicenseId == id, ct);
            if (state is not null && (state.CustomerId != customer || state.OrderId != current.OrderId))
                return Conflict(new { code = "ACTIVATION_OWNER_MISMATCH" });
            if (request is null)
            {
                var pendingMock = await db.Set<LicenseImportBatch>().AnyAsync(b => b.Id == current.ImportBatchId && b.Method == "ACTIVATION_MOCK", ct);
                return Ok(state?.View(current.Status, enabled) ?? ManagedActivation.External(order!.Items.Single(i => i.Id == key.OrderItemId).LicensePolicy, pendingMock));
            }
            if (!enabled || state is null) return Conflict(new { code = "ACTIVATION_NOT_MANAGED", error = "Bản quyền do nhà phát hành quản lý hoặc chế độ mô phỏng đã tắt." });
            if (current.RevealedAtUtc is null) return Conflict(new { code = "KEY_NOT_REVEALED" });
            var name = request.DeviceName?.Trim();
            if (request.RequestId == Guid.Empty || request.DeviceId == Guid.Empty ||
                request.Action is not ("ACTIVATE" or "DEACTIVATE" or "TRANSFER") ||
                (request.Action != "DEACTIVATE" && (string.IsNullOrWhiteSpace(name) || name.Length > 80 || name.Any(char.IsControl))) ||
                (request.Action == "DEACTIVATE" && request.DeviceName is not null) ||
                (request.Action == "TRANSFER" && (request.PreviousDeviceId is null || request.PreviousDeviceId == Guid.Empty || request.PreviousDeviceId == request.DeviceId)) ||
                (request.Action != "TRANSFER" && request.PreviousDeviceId is not null))
                return BadRequest(new { error = "Thông tin kích hoạt không hợp lệ." });
            var error = state.Apply(request.RequestId, request.Action, request.DeviceId, name, request.PreviousDeviceId, DateTime.UtcNow);
            if (error is not null) return Conflict(new { code = error, error = error switch
            {
                "ACTIVATION_LIMIT" => "Đã hết số lần kích hoạt.",
                "DEVICE_LIMIT" => "Đã đạt giới hạn thiết bị.",
                "DEVICE_ALREADY_ACTIVE" => "Thiết bị này đã được kích hoạt.",
                "DEVICE_NOT_ACTIVE" or "SOURCE_DEVICE_NOT_ACTIVE" => "Thiết bị không còn hoạt động.",
                "TRANSFER_NOT_ALLOWED" => "Chính sách không cho phép chuyển thiết bị.",
                "LICENSE_EXPIRED" => "Bản quyền mô phỏng đã hết hạn.",
                _ => "Yêu cầu không hợp lệ hoặc đã được xử lý với dữ liệu khác."
            }});
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            return Ok(state.View(current.Status, enabled));
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException ||
            (ex is OperationCanceledException && !ct.IsCancellationRequested))
        {
            return Unavailable();
        }
    }

    [HttpGet("{id:guid}/reveal")]
    [HttpPost("{id:guid}/reveal")]
    public async Task<IActionResult> Reveal(
        Guid id,
        CancellationToken ct)
    {
        var customer = User.FindFirst("sub")?.Value;

        if (string.IsNullOrWhiteSpace(customer))
            return Unauthorized();

        var key = await Owned(customer)
            .SingleOrDefaultAsync(k => k.Id == id, ct);

        if (key is null)
            return NotFound();

        try
        {
            var order = await Fetch<OrderInfo>(
                $"api/orders/{key.OrderId}", ct);

            if (!Eligible(
                order,
                key.OrderId,
                key.OrderItemId,
                key.ProductId))
                return NotFound();

            await using var transaction =
                await db.Database.BeginTransactionAsync(ct);

            if (key.OrderId is null)
                return NotFound();

            await LicenseOrderLock.AcquireAsync(
                db, key.OrderId.Value, ct);

            if (await db.LicenseRefundGuards.AnyAsync(
                x => x.OrderId == key.OrderId.Value, ct))
            {
                return Conflict(new
                {
                    code = "LICENSE_REFUND_LOCKED"
                });
            }

            var rows = await db.LicenseKeys
                .FromSqlInterpolated($"""
                    SELECT *
                    FROM license_keys
                    WHERE "Id" = {id}
                      AND "CustomerId" = {customer}
                      AND "Status" = {LicenseStatus.Assigned}
                    FOR UPDATE
                    """)
                .ToListAsync(ct);

            var current = rows.SingleOrDefault();

            if (current is null ||
                current.OrderId != key.OrderId ||
                current.OrderItemId != key.OrderItemId ||
                current.ProductId != key.ProductId ||
                current.AssignedAtUtc is null)
            {
                return NotFound();
            }

            var plaintext = encryption.Decrypt(
                current.EncryptedKey);

            // Preserve the first disclosure timestamp.
            current.RevealedAtUtc ??= DateTime.UtcNow;

            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);

            // Never return plaintext before commit.
            return Ok(new
            {
                id,
                licenseKey = plaintext,
                revealedAtUtc = current.RevealedAtUtc,
                isRevealed = true
            });
        }
        catch (Exception ex) when (
            ex is HttpRequestException or JsonException ||
            ex is System.Security.Cryptography.CryptographicException ||
            ex is FormatException ||
            (ex is OperationCanceledException &&
             !ct.IsCancellationRequested))
        {
            return Unavailable();
        }
    }
}
