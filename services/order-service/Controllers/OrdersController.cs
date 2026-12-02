using System.Net;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using OrderService.Application.DTOs;
using OrderService.Application.Services;

namespace OrderService.Controllers;

[ApiController]
[Route("api/orders")]
[Authorize(Policy = "CustomerOnly")]
public sealed class OrdersController(
    IOrderManager orders
) : ControllerBase
{
    private string? UserId => User.FindFirst("sub")?.Value;

    [HttpPost]
    public async Task<IActionResult> Create(
        [FromBody] CreateOrderRequest request,
        CancellationToken ct)
    {
        if (UserId is null) return Unauthorized();

        try
        {
            var (order, error) = await orders.CreateAsync(
                UserId, User.FindFirst("email")?.Value,
                string.Equals(
                    User.FindFirst("email_verified")?.Value,
                    "true",
                    StringComparison.OrdinalIgnoreCase),
                request, ClientIp(), ct);

            if (error is not null) return MapError(error);

            return CreatedAtAction(
                nameof(Get), new { id = order!.Id }, order);
        }
        // Timeout của HttpClient ném TaskCanceledException (không phải
        // HttpRequestException). Chỉ coi là Catalog lỗi khi chính client
        // không hủy request; nếu client hủy thì để ASP.NET xử lý.
        catch (Exception ex) when (
            ex is HttpRequestException ||
            (ex is OperationCanceledException && !ct.IsCancellationRequested))
        {
            return StatusCode(503,
                new { error = "Catalog service unavailable" });
        }
    }

    [HttpPost("{id:guid}/pay")]
    public async Task<IActionResult> Pay(Guid id, CancellationToken ct)
    {
        if (UserId is null) return Unauthorized();

        try
        {
            var (order, error) = await orders.PayAsync(
                UserId, id, ClientIp(), ct);

            return error is not null ? MapError(error) : Ok(order);
        }
        catch (Exception ex) when (
            ex is HttpRequestException ||
            (ex is OperationCanceledException &&
             !ct.IsCancellationRequested))
        {
            return StatusCode(503, new
            {
                error = "Catalog service unavailable"
            });
        }
    }

    [HttpPost("{id:guid}/cancel-reservation")]
    public async Task<IActionResult> CancelReservation(Guid id, CancellationToken ct)
    {
        if (UserId is null) return Unauthorized();
        var (order, error) = await orders.CancelReservationAsync(UserId, id, ct);
        return error is not null ? MapError(error) : Ok(order);
    }

    [HttpGet]
    public async Task<IActionResult> List(CancellationToken ct)
    {
        if (UserId is null) return Unauthorized();
        return Ok(await orders.ListAsync(UserId, ct));
    }

    [HttpGet("{id:guid}")]
    public async Task<IActionResult> Get(Guid id, CancellationToken ct)
    {
        if (UserId is null) return Unauthorized();

        var order = await orders.GetAsync(UserId, id, ct);
        return order is null ? NotFound() : Ok(order);
    }

    private IActionResult MapError(string error) => error switch
    {
        OrderErrors.PaymentNotConfigured or OrderErrors.PaymentUnavailable => StatusCode(503,
            new { error = "VNPay is not configured" }),
        OrderErrors.OrderNotFound => NotFound(),
        OrderErrors.VoucherInvalid => BadRequest(new { code = error, error = "Mã giảm giá không hợp lệ hoặc không áp dụng cho giỏ hàng." }),
        OrderErrors.PromotionLimit => Conflict(new { code = error, error = "Đã hết lượt khuyến mãi hoặc vượt giới hạn mỗi khách hàng." }),
        OrderErrors.PromotionWalletOnly => Conflict(new { code = error, error = "Khuyến mãi giới hạn số lượng hiện chỉ hỗ trợ Ví DLM, không áp dụng đặt trước." }),
        OrderErrors.PriceChanged => Conflict(new { code = error, error = "Giá đã thay đổi. Vui lòng tải lại trang để xác nhận giá mới." }),

        OrderErrors.InsufficientWalletBalance => Conflict(new
        {
            code = OrderErrors.InsufficientWalletBalance,
            error = "Số dư Marketplace Balance không đủ."
        }),

        OrderErrors.PreorderNotCancelable => Conflict(new { code = error, error = "Không thể hủy giữ chỗ khi thanh toán đã bắt đầu." }),
        OrderErrors.PreorderUnavailable or OrderErrors.PreorderLimit or OrderErrors.PreorderPaymentDisabled => Conflict(new { code = error, error }),
        OrderErrors.RegionRestricted => BadRequest(new { code = error, error = "Quốc gia kích hoạt không phù hợp hoặc chưa được chọn." }),
        OrderErrors.InvalidCountry => BadRequest(new { code = error, error = "Quốc gia kích hoạt không hợp lệ." }),
        OrderErrors.InvalidQuantity => BadRequest(new
        {
            code = OrderErrors.InvalidQuantity,
            error = "Mỗi sản phẩm tối đa 10 key, mỗi đơn tối đa 20 key."
        }),

        OrderErrors.InvalidPaymentMethod => BadRequest(new
        {
            code = OrderErrors.InvalidPaymentMethod
        }),
        OrderErrors.PaymentExpired => Conflict(new
        {
            code = OrderErrors.PaymentExpired,
            error = "Phiên thanh toán đã hết hạn. Vui lòng tạo đơn hàng mới."
        }),
        OrderErrors.InsufficientStock => Conflict(new
        {
            code = OrderErrors.InsufficientStock,
            error = "Không đủ License Key trong kho."
        }),
        OrderErrors.InventoryUnavailable => StatusCode(503, new
        {
            code = OrderErrors.InventoryUnavailable,
            error = "Tạm thời không thể kiểm tra tồn kho."
        }),
        _ => BadRequest(new { error })
    };

    // VNPay cần IPv4 của khách; ưu tiên X-Forwarded-For nếu có
    private string ClientIp()
    {
        var raw = Request.Headers["X-Forwarded-For"]
            .FirstOrDefault()?.Split(',')[0].Trim();

        if (!IPAddress.TryParse(raw, out var ip))
            ip = HttpContext.Connection.RemoteIpAddress;

        if (ip is null || IPAddress.IsLoopback(ip)) return "127.0.0.1";

        return ip.IsIPv4MappedToIPv6
            ? ip.MapToIPv4().ToString()
            : ip.ToString();
    }
}
