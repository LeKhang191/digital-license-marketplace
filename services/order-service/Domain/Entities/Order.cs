namespace OrderService.Domain.Entities;

public sealed class Order
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public string PaymentMethod { get; set; } = "VNPAY";

    public string KeycloakUserId { get; set; } = "";

    public string? CustomerEmail { get; set; }

    public bool CustomerEmailVerified { get; set; }

    public decimal TotalAmount { get; set; }

    // Optional inclusive demo tax snapshot; null means not configured, not zero tax.
    public decimal? TaxRatePercent { get; set; }
    public decimal? TaxAmount { get; set; }

    public string Status { get; set; } = OrderStatus.Pending;

    public DateTime? PreorderDeliveryAtUtc { get; set; }

    public DateTime? ReservationExpiresAtUtc { get; set; }

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;

    // VNPay
    public string? PaymentRef { get; set; }

    public string? VnpTransactionNo { get; set; }

    public string? VnpPayDate { get; set; }

    public DateTime? PaidAtUtc { get; set; }

    public DateTime? PaidEventSentAtUtc { get; set; }

    public List<OrderItem> Items { get; set; } = new();
}
