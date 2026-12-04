using Marketplace.Shared.Monitoring;
using Marketplace.Shared.Licensing;
using Microsoft.EntityFrameworkCore;
using OrderService.Application.DTOs;
using OrderService.Domain.Entities;
using OrderService.Infrastructure.Catalog;
using OrderService.Infrastructure.License;
using OrderService.Infrastructure.Persistence;
using OrderService.Infrastructure.Payment;

namespace OrderService.Application.Services;

public static class OrderErrors
{
    public const string PreorderUnavailable = "PREORDER_UNAVAILABLE";
    public const string PreorderNotCancelable = "PREORDER_NOT_CANCELABLE";
    public const string PreorderLimit = "PREORDER_LIMIT";
    public const string PreorderPaymentDisabled = "PREORDER_PAYMENT_DISABLED";
    public const string RegionRestricted = "REGION_RESTRICTED";
    public const string InvalidCountry = "INVALID_ACTIVATION_COUNTRY";
    public const string ProductNotFound = "Product not found";
    public const string OrderNotFound = "Order not found";
    public const string NotPayable = "Order is not payable";
    public const string PriceChanged = "PRICE_CHANGED";
    public const string VoucherInvalid = "VOUCHER_INVALID";
    public const string PromotionLimit = "PROMOTION_LIMIT";
    public const string PromotionWalletOnly = "PROMOTION_WALLET_ONLY";
    public const string PaymentExpired = "PAYMENT_EXPIRED";
    public const string InsufficientStock = "INSUFFICIENT_STOCK";
    public const string InventoryUnavailable = "INVENTORY_UNAVAILABLE";
    public const string PaymentNotConfigured = "PAYMENT_NOT_CONFIGURED";
    public const string PaymentUnavailable = "PAYMENT_UNAVAILABLE";
    public const string InsufficientWalletBalance =
        "INSUFFICIENT_WALLET_BALANCE";
    public const string InvalidQuantity = "INVALID_QUANTITY";
    public const string InvalidPaymentMethod =
        "INVALID_PAYMENT_METHOD";
}

public interface IOrderManager
{
    Task<(OrderResponse? Order, string? Error)> CreateAsync(
        string userId, string? email,
        bool emailVerified, CreateOrderRequest request,
        string clientIp, CancellationToken ct);

    Task<(OrderResponse? Order, string? Error)> PayAsync(
        string userId, Guid id, string clientIp, CancellationToken ct);

    Task<(OrderResponse? Order, string? Error)> CancelReservationAsync(
        string userId, Guid id, CancellationToken ct);

    Task<IReadOnlyList<OrderResponse>> ListAsync(
        string userId, CancellationToken ct);

    Task<OrderResponse?> GetAsync(
        string userId, Guid id, CancellationToken ct);
}

public sealed class OrderManager(
    OrderDbContext db,
    ICatalogClient catalog,
    LicenseClient licenses,
    PaymentClient payments, IConfiguration configuration
) : IOrderManager
{
    private void SnapshotTax(Order order)
    {
        var raw = configuration["Commerce:DemoTaxRatePercent"];
        if (string.IsNullOrWhiteSpace(raw)) return;
        if (!decimal.TryParse(raw, System.Globalization.NumberStyles.AllowDecimalPoint,
            System.Globalization.CultureInfo.InvariantCulture, out var rate) || rate < 0 || rate > 100 || decimal.Round(rate, 2) != rate)
            throw new InvalidOperationException("Invalid configured demo tax rate");
        // Tax is included in the already quoted price; never add an unconfirmed charge.
        order.TaxRatePercent = rate;
        order.TaxAmount = decimal.Round(order.TotalAmount * rate / (100 + rate), 2, MidpointRounding.AwayFromZero);
    }

    private async Task<(OrderResponse? Order, string? Error)>
        CreatePaymentSessionAsync(
            Order order,
            string clientIp,
            CancellationToken ct)
    {
        var request = new PaymentSessionRequest(
            order.Id,
            order.KeycloakUserId,
            order.TotalAmount,
            order.CreatedAtUtc,
            clientIp);

        var (session, error) =
            await payments.CreateSessionAsync(request, ct);

        if (session is null)
        {
            return (null, error switch
            {
                "PAYMENT_EXPIRED" =>
                    OrderErrors.PaymentExpired,

                "PAYMENT_NOT_CONFIGURED" =>
                    OrderErrors.PaymentNotConfigured,

                "PAYMENT_NOT_PAYABLE" =>
                    OrderErrors.NotPayable,

                _ => OrderErrors.PaymentUnavailable
            });
        }

        if (session.OrderId != order.Id ||
            session.PaymentId == Guid.Empty ||
            session.Status != "PENDING" ||
            session.ExpiresAtUtc <= DateTime.UtcNow ||
            string.IsNullOrWhiteSpace(session.PaymentRef) ||
            session.PaymentRef.Length > 64 ||
            !Uri.TryCreate(
                session.PaymentUrl,
                UriKind.Absolute,
                out var url) ||
            url.Scheme != Uri.UriSchemeHttps)
        {
            return (null, OrderErrors.PaymentUnavailable);
        }

        var updated = await db.Orders
            .Where(o =>
                o.Id == order.Id &&
                o.Status == OrderStatus.Pending &&
                (o.PaymentRef == null ||
                 o.PaymentRef == session.PaymentRef))
            .ExecuteUpdateAsync(
                setters => setters.SetProperty(
                    o => o.PaymentRef,
                    session.PaymentRef),
                ct);

        if (updated != 1)
            return (null, OrderErrors.NotPayable);

        order.PaymentRef = session.PaymentRef;

        return (
            OrderResponse.From(order) with
            {
                PaymentUrl = session.PaymentUrl
            },
            null
        );
    }

    public async Task<(OrderResponse? Order, string? Error)> CreateAsync(
        string userId, string? email,
        bool emailVerified, CreateOrderRequest request,
        string clientIp, CancellationToken ct)
    {
        var method = request.PaymentMethod?
            .Trim().ToUpperInvariant();

        if (method is not ("VNPAY" or "WALLET"))
            return (null, OrderErrors.InvalidPaymentMethod);

        var voucher = request.VoucherCode?.Trim().ToUpperInvariant();
        if (string.IsNullOrEmpty(voucher)) voucher = null;
        if (voucher is not null && (voucher.Length is < 4 or > 32 || voucher.Any(c => !char.IsAsciiLetterOrDigit(c) && c != '-')))
            return (null, OrderErrors.VoucherInvalid);
        if (voucher is not null && (request.IsPreorder || method != "WALLET"))
            return (null, OrderErrors.PromotionWalletOnly);
        var country = request.ActivationCountry?.Trim().ToUpperInvariant();
        if (country is not null && !RegionPolicy.IsCountry(country))
            return (null, OrderErrors.InvalidCountry);

        var requestedItems = new Dictionary<Guid, int>();
        if (request.Items is { Count: > 0 })
        {
            foreach (var item in request.Items)
            {
                if (item.ProductId == Guid.Empty)
                    return (null, OrderErrors.ProductNotFound);
                if (item.Quantity is < 1 or > 10)
                    return (null, OrderErrors.InvalidQuantity);
                var combined = requestedItems.GetValueOrDefault(item.ProductId) + item.Quantity;
                if (combined > 10)
                    return (null, OrderErrors.InvalidQuantity);
                requestedItems[item.ProductId] = combined;
            }
        }
        else if (request.ProductId != Guid.Empty)
        {
            if (request.Quantity is < 1 or > 10)
                return (null, OrderErrors.InvalidQuantity);
            requestedItems[request.ProductId] = request.Quantity;
        }
        else
        {
            return (null, OrderErrors.ProductNotFound);
        }

        if (requestedItems.Values.Sum() is < 1 or > 20)
            return (null, OrderErrors.InvalidQuantity);

        if (request.IsPreorder)
        {
            if (!configuration.GetValue<bool>("Preorder:EnableReservations") || method != "WALLET" || requestedItems.Count != 1)
                return (null, OrderErrors.PreorderUnavailable);
            var line = requestedItems.Single();
            return await ReserveAsync(userId, email, emailVerified, line.Key, line.Value, country, ct);
        }

        var resolvedLines = new List<(Guid ProductId, decimal Price, int Quantity, int? WarrantyDays, string? Platform, string? StoreUrl, LicensePolicy? LicensePolicy, RegionPolicy RegionPolicy, CatalogPromotion? Promotion)>();
        decimal totalAmount = 0m;

        foreach (var (productId, qty) in requestedItems)
        {
            var product = await catalog.GetProductAsync(productId, ct, voucher);

            if (product is null || !product.IsActive)
                return (null, OrderErrors.ProductNotFound);

            var region = product.RegionPolicy ?? new RegionPolicy();
            if (!region.Allows(country)) return (null, OrderErrors.RegionRestricted);

            var available = await licenses.GetAvailableAsync(
                product.Id, ct);

            if (available is null)
                return (null, OrderErrors.InventoryUnavailable);

            if (available.Value < qty)
                return (null, OrderErrors.InsufficientStock);

            if (product.Promotion is { } promo && (promo.CampaignId is null || promo.CampaignRevision is null ||
                promo.Excluded || promo.FinalPrice != product.Price || promo.BasePrice <= promo.FinalPrice || promo.FinalPrice <= 0))
                return (null, OrderErrors.PaymentUnavailable);
            resolvedLines.Add((product.Id, product.Price, qty, product.WarrantyDays, product.Platform, product.StoreUrl, product.LicensePolicy, region, product.Promotion));
            totalAmount += product.Price * qty;
        }

        if (voucher is not null && !resolvedLines.Any(x => x.Promotion is { IsVoucher: true }))
            return (null, OrderErrors.VoucherInvalid);
        var capped = resolvedLines.Where(x => x.Promotion?.QuantityLimit is not null).ToArray();
        if (capped.Length > 0 && method != "WALLET") return (null, OrderErrors.PromotionWalletOnly);
        if (voucher is not null && request.ExpectedTotal is null) return (null, OrderErrors.PriceChanged);
        if (request.ExpectedTotal is { } expected && expected != totalAmount)
            return (null, OrderErrors.PriceChanged);

        var order = new Order
        {
            KeycloakUserId = userId,
            CustomerEmail = email,
            CustomerEmailVerified = emailVerified
                && !string.IsNullOrWhiteSpace(email),
            PaymentMethod = method,
            Status = OrderStatus.Pending,
            TotalAmount = totalAmount
        };

        SnapshotTax(order);
        foreach (var line in resolvedLines)
        {
            for (var i = 0; i < line.Quantity; i++)
            {
                order.Items.Add(new OrderItem
                {
                    OrderId = order.Id,
                    ProductId = line.ProductId,
                    Price = line.Price,
                    WarrantyDays = line.WarrantyDays,
                    ActivationPlatform = line.Platform,
                    StoreUrl = line.StoreUrl,
                    ActivationCountry = country,
                    RegionPolicyJson = RegionPolicy.Write(line.RegionPolicy),
                    LicensePolicyJson = LicensePolicy.Write(line.LicensePolicy),
                    PromotionSnapshotJson = line.Promotion is null ? null : System.Text.Json.JsonSerializer.Serialize(line.Promotion)
                });
            }
        }

        // Persist the Wallet reference before Payment can publish.
        if (order.PaymentMethod == "WALLET")
            order.PaymentRef = $"W{order.Id:N}";

        if (capped.Length > 0)
        {
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            var held = await PromotionQuota.HoldAsync(db, payments, order, capped.Select(x => (x.Promotion!, x.Quantity)), ct);
            // On rejection commit only verified expired-hold cleanup, not an order.
            await tx.CommitAsync(ct);
            if (!held) return (null, OrderErrors.PromotionLimit);
            DlmMetrics.BusinessEvent("promotion_hold_created");
        }
        else
        {
            db.Orders.Add(order);
            await db.SaveChangesAsync(ct);
        }

        // Creation alone must not debit the Wallet.
        if (order.PaymentMethod == "WALLET")
            return (OrderResponse.From(order), null);

        return await CreatePaymentSessionAsync(
            order, clientIp, ct);
    }

    // Creating a reservation never debits the wallet or creates a fulfillment event.
    private async Task<(OrderResponse? Order, string? Error)> ReserveAsync(
        string userId, string? email, bool emailVerified, Guid productId, int quantity,
        string? country, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var lockKey = $"preorder:{productId:N}";
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT pg_advisory_xact_lock(hashtextextended({lockKey}, 0))", ct);
        var product = await catalog.GetProductAsync(productId, ct);
        var now = DateTime.UtcNow;
        var plan = product?.PreorderPlan;
        if (product is null || !product.IsActive || plan is not { ReservationEnabled: true } ||
            plan.OpensAtUtc.UtcDateTime > now || plan.DeliveryAtUtc.UtcDateTime <= now)
            return (null, OrderErrors.PreorderUnavailable);
        var region = product.RegionPolicy ?? new RegionPolicy();
        if (!region.Allows(country)) return (null, OrderErrors.RegionRestricted);
        var active = db.Orders.Where(x => x.PreorderDeliveryAtUtc != null &&
            ((x.Status == OrderStatus.PreorderReserved && x.ReservationExpiresAtUtc > now) ||
             x.Status == OrderStatus.PreorderPaying ||
             (x.PaidAtUtc != null && x.Status != OrderStatus.Refunded && x.Status != OrderStatus.Canceled)));
        // Serialize all reservations of this product, even across Order replicas.
        var held = await active.SelectMany(x => x.Items).CountAsync(x => x.ProductId == productId, ct);
        if (held + quantity > plan.QuantityLimit) return (null, OrderErrors.PreorderLimit);
        if (await active.Where(x => x.KeycloakUserId == userId).SelectMany(x => x.Items).AnyAsync(x => x.ProductId == productId, ct))
            return (null, OrderErrors.PreorderLimit);
        var total = plan.Price * quantity;
        if (total <= 0 || total > 9999999999.99m) return (null, OrderErrors.PreorderUnavailable);
        var expiry = now.AddMinutes(15);
        if (expiry > plan.DeliveryAtUtc.UtcDateTime) expiry = plan.DeliveryAtUtc.UtcDateTime;
        var order = new Order
        {
            KeycloakUserId = userId, CustomerEmail = email,
            CustomerEmailVerified = emailVerified && !string.IsNullOrWhiteSpace(email),
            PaymentMethod = "WALLET", Status = OrderStatus.PreorderReserved,
            TotalAmount = total, CreatedAtUtc = now,
            PreorderDeliveryAtUtc = plan.DeliveryAtUtc.UtcDateTime, ReservationExpiresAtUtc = expiry
        };
        SnapshotTax(order);
        for (var i = 0; i < quantity; i++) order.Items.Add(new OrderItem
        {
            OrderId = order.Id, ProductId = product.Id, Price = plan.Price,
            WarrantyDays = product.WarrantyDays, ActivationPlatform = product.Platform, StoreUrl = product.StoreUrl,
            ActivationCountry = country, RegionPolicyJson = RegionPolicy.Write(region),
            LicensePolicyJson = LicensePolicy.Write(product.LicensePolicy)
        });
        db.Orders.Add(order);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return (OrderResponse.From(order) with { PreorderPaymentEnabled = configuration.GetValue<bool>("Preorder:EnableWalletPayment") }, null);
    }

    public async Task<(OrderResponse? Order, string? Error)> PayAsync(
        string userId, Guid id, string clientIp, CancellationToken ct)
    {
        var order = await db.Orders
            .Include(o => o.Items)
            .FirstOrDefaultAsync(
                o => o.Id == id && o.KeycloakUserId == userId, ct);

        if (order is null) return (null, OrderErrors.OrderNotFound);
        if (order.PreorderDeliveryAtUtc.HasValue)
            return await PayPreorderAsync(order, clientIp, ct);
        if (order.PaymentMethod == "WALLET" &&
            order.Status is OrderStatus.Paid or OrderStatus.Completed)
        {
            return (await GetAsync(userId, id, ct), null);
        }

        if (order.Status != OrderStatus.Pending)
            return (null, OrderErrors.NotPayable);

        if (order.Items.Count == 0)
            return (null, OrderErrors.NotPayable);

        // Recover a committed payment before checking
        // mutable catalog and inventory state.
        if (order.PaymentMethod == "WALLET")
        {
            var lookup = new PaymentSessionRequest(
                order.Id,
                order.KeycloakUserId,
                order.TotalAmount,
                order.CreatedAtUtc,
                clientIp);

            var (existingPayment, lookupError) =
                await payments.FindWalletPaymentAsync(
                    lookup, ct);

            if (existingPayment is not null)
                return (await GetAsync(userId, id, ct), null);

            if (lookupError != "PAYMENT_NOT_FOUND")
                return (null, OrderErrors.PaymentUnavailable);
        }

        foreach (var group in order.Items.GroupBy(i => i.ProductId))
        {
            var product = await catalog.GetProductAsync(
                group.Key, ct);

            if (product is null || !product.IsActive)
                return (null, OrderErrors.ProductNotFound);

            if (group.Any(i => !(product.RegionPolicy ?? new RegionPolicy()).Allows(i.ActivationCountry)))
                return (null, OrderErrors.RegionRestricted);

            var available = await licenses.GetAvailableAsync(
                group.Key, ct);

            if (available is null)
                return (null, OrderErrors.InventoryUnavailable);

            if (available.Value < group.Count())
                return (null, OrderErrors.InsufficientStock);
        }

        if (order.PaymentMethod == "WALLET")
        {
            var request = new PaymentSessionRequest(
                order.Id,
                order.KeycloakUserId,
                order.TotalAmount,
                order.CreatedAtUtc,
                clientIp);

            var (payment, error) =
                await payments.PayWithWalletAsync(request, ct);

            if (payment is null)
            {
                return (null, error switch
                {
                    "INSUFFICIENT_WALLET_BALANCE" =>
                        OrderErrors.InsufficientWalletBalance,
                    "PAYMENT_EXPIRED" =>
                        OrderErrors.PaymentExpired,
                    "PAYMENT_NOT_PAYABLE" =>
                        OrderErrors.NotPayable,
                    _ => OrderErrors.PaymentUnavailable
                });
            }

            // Order status is finalized by the payment event.
            return (await GetAsync(userId, id, ct), null);
        }

        return await CreatePaymentSessionAsync(
            order, clientIp, ct);
    }

    private async Task<(OrderResponse? Order, string? Error)> PayPreorderAsync(
        Order order, string clientIp, CancellationToken ct)
    {
        if (order.PaidAtUtc != null)
            return (await GetAsync(order.KeycloakUserId, order.Id, ct), null);
        if (!configuration.GetValue<bool>("Preorder:EnableWalletPayment"))
            return (null, OrderErrors.PreorderPaymentDisabled);
        var id = order.Id;
        var userId = order.KeycloakUserId;
        if (order.Items.Count == 0 || order.Items.Select(i => i.ProductId).Distinct().Count() != 1)
            return (null, OrderErrors.NotPayable);
        var productId = order.Items[0].ProductId;
        // The same product lock protects admission and the quota calculation.
        // Persist the payment intent BEFORE calling the remote wallet service.
        db.ChangeTracker.Clear();
        await using (var tx = await db.Database.BeginTransactionAsync(ct))
        {
            var key = $"preorder:{productId:N}";
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT pg_advisory_xact_lock(hashtextextended({key}, 0))", ct);
            var rows = await db.Orders.FromSqlInterpolated($"""
                SELECT * FROM orders WHERE "Id" = {id} FOR UPDATE
                """).ToListAsync(ct);
            order = rows.Single();
            await db.Entry(order).Collection(x => x.Items).LoadAsync(ct);
            if (order.KeycloakUserId != userId || order.PaymentMethod != "WALLET")
                return (null, OrderErrors.NotPayable);
            if (order.PaidAtUtc != null)
                return (OrderResponse.From(order), null);
            if (order.Status is not (OrderStatus.PreorderReserved or OrderStatus.PreorderPaying) ||
                order.ReservationExpiresAtUtc is not { } expiry)
                return (null, OrderErrors.NotPayable);
            if (DateTime.UtcNow >= expiry)
                return (null, OrderErrors.PaymentExpired);
            // Once intent is durable, retries recover that same authorized debit.
            // New intents must still match the current region and delivery policy.
            if (order.Status == OrderStatus.PreorderReserved)
            {
                var product = await catalog.GetProductAsync(productId, ct);
                if (product is null || !product.IsActive ||
                    product.PreorderPlan is not { ReservationEnabled: true } plan ||
                    plan.DeliveryAtUtc.UtcDateTime != order.PreorderDeliveryAtUtc ||
                    plan.OpensAtUtc.UtcDateTime > DateTime.UtcNow)
                    return (null, OrderErrors.PreorderUnavailable);
                if (order.Items.Any(i => !(product.RegionPolicy ?? new RegionPolicy()).Allows(i.ActivationCountry)))
                    return (null, OrderErrors.RegionRestricted);
                if (DateTime.UtcNow >= expiry)
                    return (null, OrderErrors.PaymentExpired);
                order.Status = OrderStatus.PreorderPaying;
                order.PaymentRef = $"W{order.Id:N}";
                await db.SaveChangesAsync(ct);
            }
            await tx.CommitAsync(ct);
        }
        var request = new PaymentSessionRequest(order.Id, userId, order.TotalAmount,
            order.CreatedAtUtc, clientIp, order.ReservationExpiresAtUtc);
        var (payment, error) = await payments.PayWithWalletAsync(request, ct);
        // Never release the quota on a timeout: the debit may have committed.
        // The recovery worker resolves expired intents without initiating a debit.
        if (payment is null)
            return (null, error switch
            {
                "INSUFFICIENT_WALLET_BALANCE" => OrderErrors.InsufficientWalletBalance,
                "PAYMENT_EXPIRED" => OrderErrors.PaymentExpired,
                "PAYMENT_NOT_PAYABLE" => OrderErrors.NotPayable,
                _ => OrderErrors.PaymentUnavailable
            });
        return (await GetAsync(userId, id, ct), null);
    }

    // Only a reservation without a durable payment intent may be canceled here.
    // The row lock serializes this transition against PayPreorderAsync.
    public async Task<(OrderResponse? Order, string? Error)> CancelReservationAsync(
        string userId, Guid id, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var rows = await db.Orders.FromSqlInterpolated($"""
            SELECT * FROM orders WHERE "Id" = {id} AND "KeycloakUserId" = {userId} FOR UPDATE
            """).ToListAsync(ct);
        var order = rows.SingleOrDefault();
        if (order is null) return (null, OrderErrors.OrderNotFound);
        if (!order.PreorderDeliveryAtUtc.HasValue || order.PaidAtUtc.HasValue ||
            order.PaymentRef is not null || order.Status is not
                (OrderStatus.PreorderReserved or OrderStatus.PreorderExpired or OrderStatus.Canceled))
            return (null, OrderErrors.PreorderNotCancelable);

        if (order.Status == OrderStatus.PreorderReserved)
        {
            order.Status = order.ReservationExpiresAtUtc <= DateTime.UtcNow
                ? OrderStatus.PreorderExpired : OrderStatus.Canceled;
            await db.SaveChangesAsync(ct);
        }
        await db.Entry(order).Collection(x => x.Items).LoadAsync(ct);
        await tx.CommitAsync(ct);
        return (OrderResponse.From(order), null);
    }

    public async Task<IReadOnlyList<OrderResponse>> ListAsync(
        string userId, CancellationToken ct)
    {
        var orders = await db.Orders
            .AsNoTracking()
            .Include(o => o.Items)
            .Where(o => o.KeycloakUserId == userId)
            .OrderByDescending(o => o.CreatedAtUtc)
            .ToListAsync(ct);

        var orderIds = orders.Select(o => o.Id).ToArray();

        var results = await db.FulfillmentResults
            .AsNoTracking()
            .Where(x => orderIds.Contains(x.OrderId))
            .ToDictionaryAsync(
                x => x.OrderId,
                x => x,
                ct);

        return orders.Select(o => OrderResponse.From(
            o,
            results.GetValueOrDefault(o.Id)?.Status,
            results.GetValueOrDefault(o.Id) is { Status: "ASSIGNED" } result ? result.ProcessedAtUtc : null)
            with { PreorderPaymentEnabled = CanPayPreorder(o) })
            .ToList();
    }

    public async Task<OrderResponse?> GetAsync(
        string userId, Guid id, CancellationToken ct)
    {
        var order = await db.Orders
            .AsNoTracking()
            .Include(o => o.Items)
            .FirstOrDefaultAsync(
                o => o.Id == id && o.KeycloakUserId == userId, ct);

        if (order is null)
            return null;

        var result = await db.FulfillmentResults
            .AsNoTracking()
            .FirstOrDefaultAsync(x => x.OrderId == order.Id, ct);

        return OrderResponse.From(order, result?.Status,
            result is { Status: "ASSIGNED" } ? result.ProcessedAtUtc : null)
            with { PreorderPaymentEnabled = CanPayPreorder(order) };
    }

    private bool CanPayPreorder(Order order) =>
        configuration.GetValue<bool>("Preorder:EnableWalletPayment") &&
        order.PreorderDeliveryAtUtc.HasValue && order.ReservationExpiresAtUtc > DateTime.UtcNow &&
        (order.Status == OrderStatus.PreorderPaying ||
         (order.Status == OrderStatus.PreorderReserved && configuration.GetValue<bool>("Preorder:EnableReservations")));
}
