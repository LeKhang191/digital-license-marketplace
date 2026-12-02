using LicenseVault.Api.Application.Interfaces;
using LicenseVault.Api.Domain.Entities;
using LicenseVault.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LicenseVault.Api.Controllers;

[ApiController]
[Route("api/licenses/{id:guid}/activation")]
[Authorize(Policy = "LicenseCoordinatorOnly")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class ManagedActivationsController(LicenseDbContext db, ILicenseEncryption encryption, IConfiguration config, ICatalogClient catalog) : ControllerBase
{
    public sealed record SetupRequest(int ActivationLimit, int DeviceLimit, bool AllowTransfer, int? ValidityDays);
    private bool Enabled => config.GetValue<bool>("Activation:EnableMock");

    private IQueryable<LicenseKey> Visible()
    {
        var allowSupplierDemo = config["Kinguin:Mode"] == "Mock" && config.GetValue<bool>("Kinguin:DemoAutoImport");
        return db.LicenseKeys.AsNoTracking().Where(k => allowSupplierDemo ||
            !db.Set<LicenseImportBatch>().Any(b => b.Id == k.ImportBatchId && b.Method == "MOCK_API"));
    }

    private async Task<bool> DemoProduct(Guid productId, CancellationToken ct)
    {
        try { return (await catalog.ProductSlugAsync(productId, ct))?.StartsWith("activation-demo-", StringComparison.Ordinal) == true; }
        catch (Exception ex) when (ex is HttpRequestException or System.Text.Json.JsonException ||
            (ex is OperationCanceledException && !ct.IsCancellationRequested)) { return false; }
    }

    private Task<bool> DemoBatch(LicenseKey key, CancellationToken ct) => db.Set<LicenseImportBatch>().AnyAsync(b => b.Id == key.ImportBatchId && b.Method == "ACTIVATION_MOCK", ct);

    private bool DemoKey(LicenseKey key)
    {
        if (!Enabled || key.Status != LicenseStatus.Assigned || key.RevealedAtUtc is null ||
            key.OrderId is null || key.OrderItemId is null || string.IsNullOrWhiteSpace(key.CustomerId)) return false;
        // Explicitly reserved synthetic fixture format; never convert a third-party key.
        try { return encryption.Decrypt(key.EncryptedKey).StartsWith("DEMO-ACTIVATION-", StringComparison.Ordinal); }
        catch (Exception ex) when (ex is System.Security.Cryptography.CryptographicException or FormatException) { return false; }
    }

    [HttpGet]
    public async Task<IActionResult> Get(Guid id, CancellationToken ct)
    {
        var key = await Visible().SingleOrDefaultAsync(x => x.Id == id, ct);
        if (key is null) return NotFound();
        var state = await db.ManagedActivations.AsNoTracking().SingleOrDefaultAsync(x => x.LicenseId == id, ct);
        var pendingMock = await DemoBatch(key, ct);
        return Ok(new
        {
            key.SerialNumber, inventoryStatus = key.Status,
            canConfigureMock = state is null && pendingMock && DemoKey(key) && await DemoProduct(key.ProductId, ct) && !await db.LicenseRefundGuards.AnyAsync(x => x.OrderId == key.OrderId, ct),
            activation = state?.View(key.Status, Enabled) ?? ManagedActivation.External(pendingMock: pendingMock)
        });
    }

    [HttpPost("mock")]
    public async Task<IActionResult> Setup(Guid id, [FromBody] SetupRequest request, CancellationToken ct)
    {
        var actor = User.FindFirst("sub")?.Value;
        if (string.IsNullOrWhiteSpace(actor)) return Unauthorized();
        if (!Enabled) return Conflict(new { code = "MOCK_DISABLED", error = "Chế độ mô phỏng đã tắt." });
        if (request.ActivationLimit is < 1 or > 100 || request.DeviceLimit is < 1 or > 10 ||
            request.DeviceLimit > request.ActivationLimit || request.ValidityDays is < 1 or > 3650)
            return BadRequest(new { error = "Giới hạn kích hoạt hoặc thời hạn không hợp lệ." });
        var key = await Visible().SingleOrDefaultAsync(x => x.Id == id, ct);
        if (key is null) return NotFound();
        if (!DemoKey(key) || !await DemoBatch(key, ct) || !await DemoProduct(key.ProductId, ct)) return Conflict(new { code = "NOT_DEMO_LICENSE", error = "Chỉ hỗ trợ key kiểm thử đã bàn giao." });
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await LicenseOrderLock.AcquireAsync(db, key.OrderId!.Value, ct);
        if (await db.LicenseRefundGuards.AnyAsync(x => x.OrderId == key.OrderId, ct)) return Conflict();
        var rows = await db.LicenseKeys.FromSqlInterpolated($"""
            SELECT * FROM license_keys WHERE "Id" = {id} FOR UPDATE
            """).ToListAsync(ct);
        var current = rows.SingleOrDefault();
        if (current is null || current.OrderId != key.OrderId || current.CustomerId != key.CustomerId || !DemoKey(current)) return Conflict();
        if (await db.ManagedActivations.AnyAsync(x => x.LicenseId == id, ct))
            return Conflict(new { code = "MOCK_ALREADY_CONFIGURED", error = "License mô phỏng đã được cấu hình." });
        var now = DateTime.UtcNow;
        var state = new ManagedActivation
        {
            LicenseId = id, OrderId = current.OrderId!.Value, CustomerId = current.CustomerId!, ConfiguredBy = actor,
            ActivationLimit = request.ActivationLimit, DeviceLimit = request.DeviceLimit,
            AllowTransfer = request.AllowTransfer, CreatedAtUtc = now,
            ExpiresAtUtc = request.ValidityDays is int days ? now.AddDays(days) : null
        };
        db.ManagedActivations.Add(state);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Ok(state.View(current.Status, Enabled));
    }
}
