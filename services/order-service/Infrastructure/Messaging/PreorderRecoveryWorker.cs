using Contracts.Events;
using OrderService.Application.Services;
using Microsoft.EntityFrameworkCore;
using OrderService.Domain.Entities;
using OrderService.Infrastructure.Payment;
using OrderService.Infrastructure.Persistence;

namespace OrderService.Infrastructure.Messaging;

// Runs even when new preorder payments are disabled. Never initiates a debit.
public sealed class PreorderRecoveryWorker(IServiceScopeFactory scopes,
    ILogger<PreorderRecoveryWorker> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var db = scope.ServiceProvider.GetRequiredService<OrderDbContext>();
                var payments = scope.ServiceProvider.GetRequiredService<PaymentClient>();
                var now = DateTime.UtcNow;
                var orders = await db.Orders.AsNoTracking()
                    .Where(o => o.Status == OrderStatus.PreorderPaying &&
                        o.PreorderDeliveryAtUtc != null && o.ReservationExpiresAtUtc <= now)
                    .OrderBy(o => o.ReservationExpiresAtUtc).ToListAsync(ct);
                foreach (var order in orders)
                {
                    var request = new PaymentSessionRequest(order.Id, order.KeycloakUserId,
                        order.TotalAmount, order.CreatedAtUtc, "127.0.0.1", order.ReservationExpiresAtUtc);
                    var (payment, error) = await payments.FindWalletPaymentAsync(request, ct);
                    if (payment is not null && payment.PaidAtUtc is { } paidAt)
                    {
                        // The authenticated internal payment status matches id, owner, amount and method.
                        // Reuse the idempotent event handler if broker delivery was interrupted.
                        var service = scope.ServiceProvider.GetRequiredService<OrderPaymentService>();
                        await service.ProcessSucceededAsync(new PaymentSucceededEvent(payment.PaymentId,
                            order.Id, order.KeycloakUserId, order.TotalAmount, payment.PaymentRef,
                            null, null, paidAt, "WALLET"), ct);
                        db.ChangeTracker.Clear();
                        continue;
                    }
                    if (error != "PAYMENT_NOT_FOUND") continue;
                    // Payment service checked absence under its debit lock after deadline.
                    // Conditional update cannot overwrite a successful payment event.
                    await db.Orders.Where(o => o.Id == order.Id && o.Status == OrderStatus.PreorderPaying &&
                        o.PaidAtUtc == null && o.ReservationExpiresAtUtc == order.ReservationExpiresAtUtc)
                        .ExecuteUpdateAsync(s => s.SetProperty(o => o.Status, OrderStatus.PreorderExpired), ct);
                }
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { break; }
            catch (Exception ex) { log.LogWarning("Preorder reconciliation failed: {Error}", ex.GetType().Name); }
            await Task.Delay(TimeSpan.FromSeconds(10), ct);
        }
    }
}
