# DLM — bàn giao đồ án SOA, Phase 5

## Mốc và roadmap đã chốt

| Phase | Phạm vi triển khai |
|---|---|
| 0 | Core security, bỏ Partner API, wallet/refund/license consistency |
| 1 | Catalog multi-platform/edition/family, CheapShark tham khảo, pricing rules |
| 2 | License Vault encrypted/fingerprint, CSV/TXT, kho, lịch sử nhập/xuất, gross margin |
| 3 | Warranty snapshot, hướng dẫn kích hoạt, replacement/refund/Jira |
| 4.1 | Metadata game, serial, policy activation Mock, country/scheduled publish, pre-order |
| 4.2 | Promotion Manager, scope/priority/exclusion, checkout snapshot, flash/voucher Wallet, receipt/demo tax |
| 5 | Storefront, wishlist server/in-app price alerts, CSV theo filter, monitoring, performance, security/regression, backup/restore, installer/Codespaces, docs |

Ngoài phạm vi: Best Seller, Review xác thực, Gifting, Loyalty, báo cáo hiệu quả nhà cung cấp/chiến dịch. Không xóa nghiệp vụ nhà cung cấp/promotion hiện có. Không thêm thư viện/stack mới. Các patch Phase 5 đã có: `phase5-fix.patch`, `phase5-export.patch`, `wishlist.patch`, `release.patch`, final acceptance patch. Các log trước final patch có trong `final/FINAL_ACCEPTANCE.md`; final runtime vẫn cần chạy.

## Tài liệu hiện hành

- [Kiến trúc SOA và ERD logic](final/SAD.md)
- [API routes sinh từ Gateway](final/API_ROUTES.md)
- [Migration index và DB ownership](final/MIGRATION_INDEX.md)
- [Nghiệm thu, kiểm thử local và clean install](final/FINAL_ACCEPTANCE.md)
- [Wishlist](WISHLIST.md), [Promotion limits](PROMOTION_LIMITS.md), [Release & SMTP](PHASE5_RELEASE.md)
- [Deploy homeserver](KHENSERVER_DEPLOYMENT_GUIDE.md), [DB migrations](DATABASE_MIGRATIONS.md)

Những tài liệu Partner, schema-baseline và sequence/demo trước Phase 4 chỉ để truy vết lịch sử; ưu tiên tài liệu hiện hành khi có mâu thuẫn.

## Role và kịch bản bảo vệ

| Role | Demo nghiệp vụ |
|---|---|
| admin | Quản lý identity/role trong Keycloak; không mặc định có mọi quyền nghiệp vụ nếu thiếu role tương ứng |
| customer | Xem game, variant, Wishlist, giỏ hàng, wallet/checkout, history, key, receipt, support |
| catalog_manager | Tạo/chỉnh game/variant/metadata/giá, draft/scheduled publish, region, pre-order plan |
| license_coordinator | Supplier, import key CSV/TXT, kho, serial lookup, replacement/defect support |
| transaction_auditor | Giao dịch, lọc ngày, CSV, gross margin/cost coverage, support liên quan thanh toán |
| promotion_manager | Draft/rules/schedule/stop/preview/stock aggregate, voucher và cap; không đọc key/owner hoặc đặt hàng |

Demo customer: tạo tài khoản/xác minh theo Keycloak hoặc dùng account local test đã cấu hình; chọn game còn key, kiểm tra edition/region, wallet checkout, nhìn snapshot giá và receipt, reveal key, mở hướng dẫn redeem chính thức. Save game vào Wishlist và giảm giá bằng tài khoản staff; worker cập nhật alert, không gửi email. Mở account khác để xác nhận ownership. Demo staff export toàn bộ filter (giới hạn 100.000 dòng), kiểm tra bảo mật API và không export plaintext key. Prometheus localhost 19090, Grafana localhost 13000 mặc định, chỉ local/SSH; không mở public dashboard. Không dùng credentials demo trên public deployment.

## Vận hành

Chạy `bash scripts/install.sh`; `cd frontend && npm ci && npm run dev` (Node 24). Local auth: `bash scripts/configure-auth.sh`, `bash scripts/configure-roles.sh`, `bash scripts/create-test-users.sh` theo yêu cầu interactive; không reset mật khẩu thật. Gateway 8000, Keycloak 8081, frontend 5173. Không gửi `.env` hoặc backup khi bàn giao source; secrets, DB password, encryption/fingerprint/internal keys giữ riêng.

VNPay: người phụ trách homeserver cấu hình Return URL frontend, public HTTPS IPN `/api/orders/vnpay-ipn`, merchant/hash secret thật của Sandbox, thử giao dịch thật và xác minh IPN. Synthetic tests dùng TEST0001 nội bộ và không chứng minh public callback. SMTP Notification mặc định tắt trong demo/regression; `SMTP_ENABLED=true` chỉ khi có nhu cầu, cấu hình STARTTLS đầy đủ và kiểm mailbox thuộc nhóm. Keycloak realm SMTP riêng; không đổi cấu hình của nó trong final suite.

### Recovery

- `scripts/release-backup.sh`: 6 DB logical dumps, restore scratch DB, checksum; không đè DB đang dùng.
- `scripts/final-volume-backup.sh`: có downtime local; stop writers rồi PostgreSQL/RabbitMQ/Keycloak; private tar của 3 volumes, `.env`, image/volume manifest; restart originals; restore vào volume tạm, compare và checksum. Không upload, không commit; bảo vệ bản sao chứa secret/identity/key.
- Muốn phục hồi thật: dùng máy/stack cô lập, cùng image versions, đúng secrets, đúng Keycloak realm/broker hostname; restore vào volumes mới, không xóa volume nguồn. Kiểm tra DB migrations, login, queue/outbox, wallet, key decrypt và dữ liệu/ownership trước đổi traffic. Không tự động restore lên homeserver. Archive compare không phải nghiệm thu boot từ backup, logical dumps riêng lẻ không có coordinated point-in-time RPO.

## Giới hạn giữ lại khi bảo vệ

- External real key activation/count không thể biết chính xác nếu provider không xác nhận; Mock managed activation chỉ demo. Serial public không thay cho authorization.
- Pre-order/limited promotion/voucher Wallet; chưa bật các luồng VNPay tương ứng. Flash quota không giữ riêng key tồn kho. Cảnh báo giá vốn advisory; VAT/receipt demo không phải hóa đơn pháp lý.
- Wishlist price alert theo worker định kỳ, in-app, không cam kết bắt mọi dao động giá ngắn; max 200 game, retention 90 ngày.
- CSV export qua phân trang có giới hạn, không snapshot đồng thời tuyệt đối; báo cáo ngày theo UTC+7.
- Prometheus counters theo process, reset restart, không phải sổ cái; thống kê tài chính lấy DB, không lấy metrics. Không production HA/pentest toàn diện.
- SMTP acceptance không chứng minh inbox; retry có cửa sổ duplicate nếu crash giữa gửi mail và lưu trạng thái; không claim exactly-once. VNPay live/homeserver và clean install/Codespaces/browser cần bằng chứng riêng.

## Đóng gói sau nghiệm thu

Chỉ sau khi xem log, xử lý FAIL/BLOCKED và ghi rõ DEFERRED, kiểm tra `git status --short`, `git diff --check`, review staged files. Một commit Phase 5 bổ sung trên branch `refactor/license-vault`; không tự động commit từ test script. Dùng `git archive --format=zip --output=final-source.zip HEAD` tại project root sau commit. Không upload backup, `.env`, hoặc raw secret logs.
