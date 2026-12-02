namespace OrderService.Domain.Entities;

public static class OrderStatus
{
    public const string PreorderReserved = "PREORDER_RESERVED";
    public const string PreorderPaying = "PREORDER_PAYING";
    public const string PreorderPaid = "PREORDER_PAID"; // API display only
    public const string PreorderExpired = "PREORDER_EXPIRED";
    public const string Pending = "PENDING";
    public const string Paid = "PAID";
    public const string Completed = "COMPLETED";
    public const string Refunding = "REFUNDING";
    public const string Refunded = "REFUNDED";
    public const string Canceled = "CANCELED";
}
