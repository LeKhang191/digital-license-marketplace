using Marketplace.Shared.Licensing;
using System.ComponentModel.DataAnnotations;
using OrderService.Domain.Entities;

namespace OrderService.Application.DTOs;

public sealed record CreateOrderItemRequest(
    [Required] Guid ProductId,
    [Range(1, 10)] int Quantity = 1);

public sealed class CreateOrderRequest
{
    public Guid ProductId { get; set; }

    [Range(1, 10)]
    public int Quantity { get; set; } = 1;

    public IReadOnlyList<CreateOrderItemRequest>? Items { get; set; }

    public decimal? ExpectedTotal { get; set; }

    public string? VoucherCode { get; set; }

    public bool IsPreorder { get; set; }

    public string? ActivationCountry { get; set; }

    public string PaymentMethod { get; set; } = "VNPAY";
}

public sealed record OrderItemResponse(
    Guid Id,
    Guid ProductId,
    decimal Price,
    int? WarrantyDays = null,
    DateTime? WarrantyExpiresAtUtc = null,
    string? ActivationPlatform = null, string? StoreUrl = null, LicensePolicy? LicensePolicy = null, string? ActivationCountry = null, RegionPolicy? RegionPolicy = null, OrderService.Infrastructure.Catalog.CatalogPromotion? Promotion = null);

public sealed record OrderResponse(
    Guid Id,
    string Status,
    decimal TotalAmount,
    DateTime CreatedAtUtc,
    IReadOnlyList<OrderItemResponse> Items,
    string? PaymentUrl = null,
    string FulfillmentStatus = "NOT_STARTED",
    string PaymentMethod = "VNPAY",
    DateTime? PreorderDeliveryAtUtc = null,
    DateTime? ReservationExpiresAtUtc = null,
    bool PreorderPaymentEnabled = false, DateTime? PaidAtUtc = null, decimal? RefundedAmount = null, decimal? TaxRatePercent = null, decimal? TaxAmount = null)
{
    public static OrderResponse From(
        Order o,
        string? fulfillmentStatus = null, DateTime? deliveredAtUtc = null) => new(
        o.Id,
        o.Status == OrderStatus.PreorderReserved && o.ReservationExpiresAtUtc <= DateTime.UtcNow
            ? OrderStatus.PreorderExpired
            : o.Status == OrderStatus.Paid && o.PreorderDeliveryAtUtc > DateTime.UtcNow
                ? OrderStatus.PreorderPaid : o.Status,
        o.TotalAmount,
        o.CreatedAtUtc,
        o.Items
            .Select(i => new OrderItemResponse(i.Id, i.ProductId, i.Price, i.WarrantyDays,
                i.WarrantyDays is > 0 && (o.PreorderDeliveryAtUtc.HasValue ? deliveredAtUtc : o.PaidAtUtc) is { } warrantyStart
                    ? warrantyStart.AddDays(i.WarrantyDays.Value) : null,
                i.ActivationPlatform, i.StoreUrl, LicensePolicy.Read(i.LicensePolicyJson), i.ActivationCountry, i.RegionPolicyJson is null ? null : RegionPolicy.Read(i.RegionPolicyJson), i.PromotionSnapshotJson is null ? null : System.Text.Json.JsonSerializer.Deserialize<OrderService.Infrastructure.Catalog.CatalogPromotion>(i.PromotionSnapshotJson)))
            .ToList(),
        FulfillmentStatus: fulfillmentStatus ?? (o.Status switch
        {
            OrderStatus.Paid when o.PreorderDeliveryAtUtc > DateTime.UtcNow => "NOT_STARTED",
            OrderStatus.Paid => "PROCESSING",
            OrderStatus.Completed => "ASSIGNED",
            OrderStatus.Refunding => "UNKNOWN",
            OrderStatus.Refunded => "UNKNOWN",
            _ => "NOT_STARTED"
        }),
        PaymentMethod: o.PaymentMethod,
        PreorderDeliveryAtUtc: o.PreorderDeliveryAtUtc,
        ReservationExpiresAtUtc: o.ReservationExpiresAtUtc, PaidAtUtc: o.PaidAtUtc,
        RefundedAmount: o.Status == OrderStatus.Refunded ? o.TotalAmount : null,
        TaxRatePercent: o.TaxRatePercent, TaxAmount: o.TaxAmount);
}
