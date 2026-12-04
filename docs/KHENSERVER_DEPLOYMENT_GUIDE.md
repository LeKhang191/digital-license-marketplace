# Homeserver — bàn giao triển khai DLM Phase 5

Tài liệu này thay thế hướng dẫn Partner Webhook cũ. Partner API đã loại bỏ; không triển khai receiver/partner client. Các thông số máy chủ, domain và cổng thực tế phải xác nhận với người quản trị. One-click local/Codespaces cần nghiệm thu trước; không chạy fresh demo suite trên homeserver đang phục vụ các dự án khác.

## 1. Quản trị từ xa

Dùng Tailscale và OpenSSH theo thông tin do quản trị viên cung cấp. Máy client cần được cấp quyền vào tailnet và tài khoản SSH. Xác minh SSH host fingerprint qua kênh tin cậy trước lần kết nối đầu; dùng public key, không chia sẻ private key hoặc mật khẩu. Script setup cá nhân không thuộc source ứng dụng; không commit IP/tài khoản/credential cá nhân vào repo. Tailscale private SSH không tự tạo URL public cho VNPay.

Sau kết nối, chỉ kiểm tra trạng thái (không tự sửa server):

```bash
hostnamectl --static
uname -m
df -h
free -h
docker compose version
docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'
ss -ltn
```

Không dừng stack khác, không xóa volume/cache dùng chung. Thống nhất vị trí repo, Docker data, backup và cổng còn trống trước khi cài.

## 2. Chọn cấu hình triển khai

Repo có hai overlay: `docker-compose.vps.yml` (Nginx/domain/TLS) và `docker-compose.tailscale.yml` (Nginx loopback, Funnel tùy chọn). Chọn một theo hạ tầng thực tế, không trộn cả hai. Monitoring là overlay riêng tùy chọn. Tailscale overlay mặc định Nginx 8088, Keycloak loopback 8085, Gateway loopback 8000; VPS overlay có HTTP/HTTPS bind cấu hình được. Kiểm tra xung đột trước khi mở. Không dùng `docker compose up` mặc định để public Gateway; Keycloak dev mode hiện cần hardening trước production. Không bật Funnel hoặc port-forwarding khi chưa được quản trị viên duyệt.

Build frontend với issuer public phù hợp cấu hình Keycloak; cập nhật redirect/origin chính xác cho `marketplace-web` (PKCE S256). Xem `scripts/configure-vps-auth.sh`, `scripts/init-vps-tls.sh` và overlay tương ứng trước khi chạy. Không dùng script fresh local trực tiếp với port/issuer khác localhost. Chuẩn bị secrets ngoài Git, backup hiện có trước migrations, kiểm tra `docker compose config --quiet` với đúng overlay. Cổng DB/broker/admin/metrics không public; chỉ reverse proxy các route cần thiết. Chưa xác nhận live deployment hoặc TLS ở tài liệu này.

## 3. Nghiệm thu public

- HTTPS, domain/issuer/redirect đúng, browser login/logout và API hoạt động từ mạng ngoài.
- VNPay Sandbox: merchant/secret do nhóm giữ, Return URL frontend, public HTTPS IPN `/api/orders/vnpay-ipn`; kiểm chữ ký, số tiền, callback lặp, cập nhật trạng thái. Synthetic PASS không chứng minh live.
- SMTP Notification giữ false đến khi cần test hộp thư nhóm; Keycloak SMTP độc lập. Không tạo demo orders hàng loạt trên public.
- Backup dữ liệu và secrets, kiểm tra recovery trong môi trường riêng; không dùng credentials demo trên server public.
- Kiểm tra quyền truy cập, firewall và Keycloak production mode, admin/metrics private. Ghi bằng chứng đã che bí mật, không đánh dấu PASS trước khi kiểm thực tế.

Xem [One-click](ONE_CLICK_INSTALL.md), [Final acceptance](final/FINAL_ACCEPTANCE.md). Homeserver, public VNPay, HTTPS và recovery boot là đợt triển khai sau; tài liệu không tuyên bố đã hoàn tất.
