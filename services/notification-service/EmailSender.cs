using System.Globalization;
using System.Net;
using System.Net.Mail;
using System.Text;

namespace Notification.Worker;

public sealed class EmailSender(IConfiguration config)
{
    public async Task SendAsync(
        NotificationMessage notification,
        CancellationToken ct)
    {
        var host = config["Smtp:Host"] ?? "smtp.gmail.com";
        var port = config.GetValue("Smtp:Port", 587);

        var username = config["Smtp:Username"];
        var password = config["Smtp:Password"];
        var from = config["Smtp:FromEmail"];
        var fromName = config["Smtp:FromName"]
            ?? "Digital License Marketplace";

        // SmtpClient uses STARTTLS, not implicit TLS (465). Fail closed on unsafe or
        // incomplete configuration; never fall back to plaintext or log credentials.
        if (string.IsNullOrWhiteSpace(host) || port is < 1 or > 65535 or 465 ||
            string.IsNullOrWhiteSpace(username) ||
            string.IsNullOrWhiteSpace(password) ||
            string.IsNullOrWhiteSpace(from) ||
            !config.GetValue<bool>("Smtp:EnableSsl"))
        {
            throw new InvalidOperationException(
                "SMTP configuration is incomplete");
        }

        var amount = notification.Amount.ToString(
            "N0", CultureInfo.GetCultureInfo("vi-VN"));

        using var message = new MailMessage
        {
            From = new MailAddress(from, fromName),
            IsBodyHtml = false,
            SubjectEncoding = Encoding.UTF8,
            BodyEncoding = Encoding.UTF8
        };

        message.To.Add(notification.RecipientEmail);

        if (notification.Type == "COMPLETED")
        {
            message.Subject =
                "Đơn hàng của bạn đã hoàn tất";

            message.Body = $"""
                Xin chào,

                Đơn hàng của bạn đã hoàn tất.

                Mã đơn hàng: {notification.OrderId}
                Số tiền: {amount} VND

                License Key đã sẵn sàng.
                Vui lòng đăng nhập Digital License Marketplace
                và truy cập đơn hàng để nhận License Key.

                Cảm ơn bạn đã mua hàng!
                """;
        }
        else if (notification.Type == "DELAYED")
        {
            message.Subject = "Cập nhật lịch giao đơn đặt trước";
            message.Body = $"""
                Xin chào,

                Thời gian giao đơn đặt trước của bạn đã thay đổi.
                Mã đơn hàng: {notification.OrderId}
                Lịch giao cập nhật: {notification.Detail}
                Giá đã thanh toán không thay đổi. Bạn có thể xem lịch giao hiện tại
                và yêu cầu hủy trước khi bắt đầu giao key trong lịch sử mua hàng.

                Digital License Marketplace
                """;
        }
        else if (notification.Type == "REFUNDED")
        {
            message.Subject =
                "Đơn hàng đã được hoàn tiền";

            message.Body = $"""
                Xin chào,

                Đơn hàng của bạn đã được hoàn tiền thành công.

                Mã đơn hàng: {notification.OrderId}
                Số tiền hoàn lại: {amount} VND

                Số tiền đã được cộng vào Marketplace Wallet.
                Bạn có thể sử dụng số dư cho các lần mua tiếp theo.

                Digital License Marketplace
                """;
        }
        else if (notification.Type == "REFUND_REJECTED")
        {
            var reason = string.IsNullOrWhiteSpace(notification.Detail)
                ? "Yêu cầu không đáp ứng điều kiện hoàn tiền theo chính sách."
                : notification.Detail;

            message.Subject =
                "Thông báo kết quả yêu cầu hoàn tiền / hỗ trợ";

            message.Body = $"""
                Xin chào,

                Yêu cầu hoàn tiền cho đơn hàng của bạn không được chấp nhận.

                Mã đơn hàng: {notification.OrderId}
                Giá trị đơn hàng: {amount} VND
                Lý do: {reason}

                Nếu bạn cần trao đổi thêm hoặc cung cấp bằng chứng bổ sung,
                vui lòng đăng nhập Digital License Marketplace và kiểm tra mục Hỗ trợ.

                Digital License Marketplace
                """;
        }
        else
        {
            throw new InvalidDataException(
                "Unsupported notification type");
        }

        using var smtp = new SmtpClient(host, port)
        {
            EnableSsl = true,
            UseDefaultCredentials = false,
            Credentials = new NetworkCredential(
                username, password),
            DeliveryMethod = SmtpDeliveryMethod.Network
        };

        using var timeout =
            CancellationTokenSource.CreateLinkedTokenSource(ct);

        timeout.CancelAfter(TimeSpan.FromSeconds(30));

        await smtp.SendMailAsync(message, timeout.Token);
    }
}
