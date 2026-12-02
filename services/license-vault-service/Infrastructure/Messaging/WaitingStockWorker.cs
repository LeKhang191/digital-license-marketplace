using Marketplace.Shared.Messaging;
using System.Text.Json;
using Contracts.Events;
using LicenseVault.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace LicenseVault.Api.Infrastructure.Messaging;

public sealed class WaitingStockWorker(IServiceScopeFactory scopeFactory, ILogger<WaitingStockWorker> log) : BackgroundService
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    protected override Task ExecuteAsync(CancellationToken stoppingToken) =>
        OutboxLoop.RunAsync(RetryWaitingAsync, log, stoppingToken);

    private async Task<bool> RetryWaitingAsync(CancellationToken ct)
    {
        // No row lock here: allocation acquires the shared order lock first.
        // A second worker may select the same record, but ProcessAsync rechecks it.
        await using var scope = scopeFactory.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<LicenseDbContext>();
        var now = DateTime.UtcNow;
        var waiting = await db.AllocationResults.AsNoTracking()
            .Where(x => (x.Status == "WAITING_STOCK" || x.Status == "RESERVING_STOCK") && x.NextRetryAtUtc <= now)
            .OrderBy(x => x.NextRetryAtUtc).ThenBy(x => x.ProcessedAtUtc).ThenBy(x => x.OrderId)
            .FirstOrDefaultAsync(ct);
        if (waiting is null) return false;
        var message = JsonSerializer.Deserialize<OrderPaidEvent>(waiting.Payload, Json)
            ?? throw new InvalidDataException("Invalid waiting allocation payload");
        await scope.ServiceProvider.GetRequiredService<LicenseVault.Api.Application.Services.LicenseAllocationService>()
            .ProcessAsync(message, ct, waiting.Status == "RESERVING_STOCK");
        return true;
    }

}
