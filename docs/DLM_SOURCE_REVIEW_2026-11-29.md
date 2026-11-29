# Digital License Marketplace — Rà soát source và patch 29/11/2026

## Phạm vi và baseline

- Đọc `source(4).zip` (523 entries, gồm thư mục backup) và `DLM_SUPPORT_WORKFLOW(1).md` (bản đề xuất L1/L2, không phải chứng nhận đã triển khai). Đối chiếu ba ảnh Google Cloud, Jira và Catalog Manager.
- Dùng source mới, không apply lại patch Phase 5.1 cũ. ZIP không có `.git`, vì vậy không xác định được branch/HEAD/push thực tế. `docs/DLM_DEVELOPMENT_HANDOVER.md` ghi nhánh ứng dụng `feat/customer-license-delivery`, cần kiểm tra tại repo thật.
- Chỉ sửa trong bản sao tạm. Không thay đổi repo của nhóm, credentials, tunnel, Google OAuth, Jira config, Docker Compose, Keycloak realm, gateway routes, migration hay dữ liệu. Không commit/push. Không thêm package, framework, microservice.
- ZIP có 10 file thuộc `backups/`; không đưa chúng vào patch, không in nội dung. Kiểm tra Git tracking và loại backup/log nhạy cảm trước khi chia sẻ source lần sau.

## 1. Tóm tắt tiến độ từ khởi tạo đến hiện tại

| Giai đoạn | Thành phần hiện có trong source |
|---|---|
| Khởi tạo nền SOA | .NET, Docker Compose, PostgreSQL, RabbitMQ, Gateway Ocelot, Keycloak, React/TypeScript/Vite. Tách service và database theo nghiệp vụ. |
| Catalog và định danh | CRUD, tìm kiếm/phân trang, ẩn/hiện, JWT, role customer/catalog_manager/license_coordinator/transaction_auditor/admin. |
| Đơn hàng và thanh toán | Order Service, Payment Service độc lập, VNPay Sandbox/IPN, Ví DLM, ledger, nạp ví, thanh toán ví, refund orchestration. |
| Giao key | License Vault, nhập kho, AES-GCM/HMAC fingerprint, allocation, kiểm tra ownership, reveal guard, replacement và bảo vệ refund. |
| Reliability | Outbox, idempotency, EF migrations, RabbitMQ quorum queues/DLX, manual ACK/publisher confirm; source hiện tại không còn VaultWorker cũ trong Phase 5.1. |
| Metadata / storefront | Steam Store API, IGDB qua Twitch OAuth, bộ lọc, tìm kiếm, phân trang, giỏ hàng, giao diện game, import theo Steam App ID, dataset demo 60 dòng. |
| Quản trị | Catalog Manager, License Coordinator, Transaction Auditor, navbar theo role; inventory CSV/TXT, xem trước file, lô nhập, giá vốn, lịch sử, nhà cung cấp/mapping. |
| Supplier integration | Kinguin Mock, cấu hình credentials/mapping, catalog và auto-import demo. Không có bằng chứng ESA/Sandbox thật đã được cấp hoặc giao dịch thật thành công. |
| Support | Ticket, category phẳng, order nullable cho yêu cầu chung, role routing trực tiếp, claim/status, phản hồi, từ chối, refund/replacement guards, Jira REST và webhook. |
| External integrations | Google OAuth qua Keycloak, Gmail SMTP/Notification Worker, VNPay Sandbox, Jira Service Management; source có hướng dẫn triển khai Nginx/Cloudflare. Cần xác minh cấu hình ở môi trường đích. |

**Bằng chứng lịch sử:** `docs/DLM_DEVELOPMENT_HANDOVER.md` (28/11) ghi 302 PASS trên 13/15 nhóm (195 nội bộ + 107 tích hợp), hai nhóm VNPay reliability/rollback chưa hoàn tất ở mốc đó; tài liệu cũng ghi 59/60 game nhập thành công tại local. Đây không phải kết quả regression trên ZIP hiện tại. Ảnh Jira cho thấy 5 issue trong Marketplace Support; ảnh Google Cloud cho thấy project tồn tại, không tự chứng minh Google login E2E hay webhook hai chiều. Ảnh Catalog hiện lỗi 503 tại preview.

### Kiến trúc hiện tại

6 thành phần nghiệp vụ: `catalog`, `order`, `payment`, `license-vault`, `support`, `notification` (worker), ngoài Gateway và Keycloak. `infra/postgres/init.sql` tạo sáu database ứng dụng; Keycloak sử dụng cấu hình DB riêng theo compose. Migrations EF Core cho Catalog/Order/Payment/License; Support và Notification dùng SQL migration riêng. Đối chiếu `docs/ARCHITECTURE_AND_TECH_STACK.md`, `docker-compose.yml`, `infra/postgres/init.sql`.

## 2. Kết quả rà soát UI và fix

| Phát hiện trong source | Sửa trong patch |
|---|---|
| Hai thẻ refund lớn + chín thẻ category phẳng, mặc định REFUND_REQUEST dù khách chưa chọn | 4 nhóm, radio một vấn đề/ticket; giữ deep link category/order/license từ các trang cũ. Không mặc định yêu cầu refund. |
| Lỗi tải category bị nuốt (`catch(() => {})`) | Trạng thái tải, lỗi rõ ràng, nút refresh tải lại danh mục, không gửi khi thiếu category hợp lệ. |
| Đổi chủ đề có thể giữ order/license không phù hợp | Xóa reference khi đổi chủ đề; kiểm tra order hợp lệ và license thuộc order đang chọn, giữ guard backend. |
| Thông báo gửi phiếu thành công nằm trong tab tạo rồi biến mất khi chuyển tab | Hiển thị thành công ở tab phiếu, reset filter và về trang 1. |
| Chỉ tải 50 ticket đầu tiên, không có phân trang | Thêm điều khiển trang REST, reset trang khi lọc. |
| Khi đổi ticket, chi tiết cũ và draft reply có thể còn hiển thị | Chỉ render detail đúng selectedId khi không lỗi/đang tải; xóa reply draft khi đổi ticket, hạn chế đổi khi action đang chạy. |
| Textarea/select và danh sách dễ tràn ở màn hình nhỏ | CSS scoped dark theme, min-width, wrap text, radio focus, responsive; không làm lại storefront. |
| Game import không có label rõ ràng, lỗi/thành công cùng một dòng status, có thể giữ preview cũ sau lỗi preview | Label, layout responsive, loading theo thao tác, tách error/success, clear preview lỗi, lấy App ID từ preview khi save, hiển thị nguồn. |
| Catalog Manager tải mọi sản phẩm nhưng không có tìm kiếm/lọc trạng thái trên bảng | Tìm tên/slug/danh mục, lọc ẩn/đang mở bán, count và empty state; không đổi API. |

Giữ giao diện DIGITAL KEY hiện tại. Kiểm tra tĩnh, chưa duyệt trực tiếp từng breakpoint bằng trình duyệt. Không khẳng định mọi lỗi UI toàn project đã được sửa.

## 3. Nhóm hỗ trợ

| Nhóm | Lựa chọn và code |
|---|---|
| Key & kích hoạt | Key lỗi (`INVALID_KEY`), đã sử dụng (`KEY_ALREADY_USED`), chưa nhận (`KEY_NOT_RECEIVED`), Khác (`KEY_OTHER`) |
| Thanh toán & hoàn tiền | Lỗi thanh toán (`PAYMENT_ISSUE`), nạp ví (`WALLET_TOPUP_ISSUE`), hoàn tiền chưa mở key (`REFUND_REQUEST`), Khác (`PAYMENT_OTHER`) |
| Sản phẩm & thông tin | Sai game/khu vực (`WRONG_PRODUCT`), thông tin sản phẩm (`CATALOG_INFO`), Khác (`CATALOG_OTHER`) |
| Khác | `OTHER`, không có danh sách con; tiêu đề/mô tả bắt buộc |

Một phiếu chọn một vấn đề bằng radio, không dùng multi-select vì backend lưu một `Category` và nghiệp vụ refund/replacement gắn với category cụ thể. Các lựa chọn Khác của từng nhóm có mã riêng để giữ bộ phận phù hợp, mô tả bắt buộc. Không tự thực hiện refund hoặc replacement. Order tùy chọn cho loại Khác, vẫn xác minh ownership nếu gửi OrderId. Backend thêm ba code (dưới varchar(32), không migration) và cập nhật AllowedOrderStatus; không đổi các code cũ, không bỏ điều kiện ownership, license, duplicate active ticket. `OTHER` chung vẫn định tuyến transaction_auditor theo contract hiện tại.

### So với workflow L1/L2 trong file người dùng gửi

| Yêu cầu | Trạng thái thực tế của source |
|---|---|
| Role customer_support (L1) và mọi ticket vào L1 | Chưa có; role hiện tại và IsStaff/CustomerOnly chưa hỗ trợ L1. |
| OrderId nullable với yêu cầu chung | Đã có, không cần migration riêng. |
| OriginalCategory, SupportOwnerId, transfer/return, history | Chưa có trong model/controller. |
| Visibility INTERNAL/PUBLIC, customer API không lộ note | Chưa có; SupportMessage hiện không phân biệt visibility, GET detail trả ticket có Messages. Không sử dụng thread hiện tại như ghi chú nội bộ. |
| License / Transaction xử lý chuyên môn | Có. Refund chưa xem key hiện thuộc Transaction; defect refund còn License. Tài liệu baseline cũ nói refund chỉ License, không còn chính xác hoàn toàn. |
| Jira | Có external controller/webhook và external link, không đổi trong patch. |
| L1 resolve và public reply | Chưa có; hiện handler staff đúng role vẫn có quyền resolve/reply theo contract cũ. |

**Quyết định phạm vi:** patch này xử lý đúng yêu cầu phân nhóm UI/Backend và rà soát nguồn metadata. Không giả lập L1 bằng frontend hay đổi role/phân quyền chung. Để làm full workflow L1/L2, cần duyệt batch riêng theo file .md vì thay đổi Keycloak/shared policies, Support SQL migration, API/DTO, Jira visibility và toàn bộ guard refund/replacement. Dùng stack hiện tại, không thêm chat/WebSocket/AI. Các Partner API đã tồn tại trong ZIP được để nguyên, không mở rộng phạm vi.

## 4. Catalog Manager: phân tích lỗi Steam/IGDB

Đường đi: `GameImport.tsx` -> `api/products.ts` -> Gateway `/api/catalog/steam-import/preview` -> Catalog `SteamImportController.Preview` -> `SteamMetadataProvider` -> Steam hoặc `IgdbMetadataProvider`. `CatalogManagerOnly` yêu cầu role `catalog_manager`, route khớp. `ImportRequest` validation trên constructor parameter đã đúng, không tái xuất hiện lỗi `[property: Range]` của Phase 4 cũ.

Ảnh Network hiển thị 503 với App ID 730, khớp catch của controller dành cho lỗi HTTP/JSON/timeout provider. Đây không phải lỗi quyền 403, không phải lỗi DB ở bước save và không phải bằng chứng App ID sai (không tìm thấy trả 404). Lỗi runtime chính xác chưa thể xác minh chỉ từ ảnh/ZIP.

**Phát hiện:**
- Compose có `GameMetadata__Provider: ${GAME_METADATA_PROVIDER:-Steam}`, `Igdb__ClientId`, `Igdb__ClientSecret`. `.env.example` chưa có ba biến này; máy triển khai mới có thể thiếu cấu hình, fallback IGDB sẽ không chạy nếu thiếu credentials. Đây là khả năng, chưa khẳng định môi trường đích đang thiếu.
- Chọn IGDB trực tiếp nhưng thiếu credentials trước đây chỉ trả thông báo 503 chung. Token IGDB 401 chỉ xóa cache, request hiện tại vẫn thất bại. Frontend không phân biệt lỗi cấu hình/auth/rate limit/timeout.
- POST import gọi provider lại, không đảm bảo thành công chỉ vì preview thành công; patch giữ server-side fetch và không tin metadata do client gửi.

**Fix:** thêm biến cấu hình mẫu (không có secret), preflight provider hợp lệ / IGDB configured, mã lỗi 503 an toàn `METADATA_CONFIG`, `METADATA_AUTH`, `METADATA_RATE_LIMIT`, `METADATA_TIMEOUT`, `METADATA_UNAVAILABLE`; log App ID/provider/có cấu hình IGDB hay không, stage OAuth/endpoint HTTP status, không log token/secret/response body. Refresh token một lần khi IGDB query trả 401; không retry vô hạn. UI hiển thị lỗi tiếng Việt, 400/401/403/404/409/503 riêng. Sản phẩm vẫn mặc định ẩn; không mua key, không tự mở bán, không thay đổi giá/cơ chế stock.

### Kiểm tra ở máy thật

Tại server/Codespace đang chạy Catalog (không phải chỉ máy frontend), xem cấu hình không lộ secret:

```bash
{
  docker compose ps catalog
  docker compose exec -T catalog sh -c '
    printf "Provider: %s\n" "${GameMetadata__Provider:-Steam}"
    if [ -n "$Igdb__ClientId" ]; then echo "IGDB Client ID: SET"; else echo "IGDB Client ID: MISSING"; fi
    if [ -n "$Igdb__ClientSecret" ]; then echo "IGDB Client Secret: SET"; else echo "IGDB Client Secret: MISSING"; fi
  '
  docker compose logs --since=20m catalog 2>&1 | grep -E 'Metadata request failed|Steam request failed|IGDB OAuth failed|IGDB endpoint .* failed|IGDB selected|Invalid GameMetadata provider' || true
} > dlm-metadata-check.txt 2>&1
cat dlm-metadata-check.txt
```

Nếu Steam timeout và đã có credentials hợp lệ, sửa `.env` **đang dùng ở máy chạy service** (không overwrite file), đặt `GAME_METADATA_PROVIDER=Igdb`, `IGDB_CLIENT_ID`/`IGDB_CLIENT_SECRET` từ ứng dụng Twitch đã cấp; không in/gửi secret. Recreate catalog để env có hiệu lực. Nếu còn 503, gửi file log trên. Google Cloud OAuth không phải Twitch OAuth; không lấy Google Client ID/Secret cho IGDB.

## 5. Cài patch và test

Từ root repo đúng source, kiểm tra `git status -sb`, `git branch --show-current`, `git log -1 --oneline`. Không switch/reset nếu chưa thống nhất với nhóm. Tải patch, `git apply --check ~/Downloads/dlm_support_catalog_review.patch`, rồi `git apply ~/Downloads/dlm_support_catalog_review.patch`, `git diff --check`, `git status --short`. Không tự commit/push.

```bash
dotnet build DigitalLicenseMarketplace.slnx
(cd frontend && npm ci && npm test && npm run build)
docker compose config --quiet
docker compose build catalog support
docker compose up -d --no-deps --no-build catalog support
```

Nếu chạy Vite dev, reload frontend; nếu dùng Nginx phục vụ `frontend/dist`, chạy build trên máy triển khai đúng cấu hình frontend. Không cần migration cho patch, không reset DB.

Manual test: Catalog role preview 730, 1174180, URL Steam, ID sai, duplicate, nhập giá hợp lệ và kiểm tra sản phẩm ẩn; customer token gọi import phải 403; kiểm tra lỗi config (demo riêng, không sửa credentials môi trường thật chỉ để test). Support: chọn từng nhóm, Khác mỗi nhóm, Khác chung không có list con, mô tả trống bị chặn, deep link từ đơn/License, order sai, mobile 375px/768px/desktop, list >50. Các option mới xuất hiện sau khi cả frontend và Support backend cùng cập nhật.

Demo only (tạo 4 ticket, không tạo refund hoặc cấp key):

```bash
set -o pipefail
python3 scripts/test-support-topics.py --demo 2>&1 | tee dlm-support-topics.txt
python3 scripts/test-customer-support.py 2>&1 | tee dlm-support-regression.txt
bash scripts/test-catalog-permissions.sh 2>&1 | tee dlm-catalog-permissions.txt
```

Các test regression hiện có có thể cần tài khoản demo, data chuẩn và cấu hình; không chạy trên production. Không đưa log chứa PII/secret vào git.

## 6. Kết quả kiểm tra trong môi trường review

| Test | Kết quả |
|---|---|
| Đọc ZIP, đối chiếu source/doc | PASS |
| npm test (Node 22, existing runner) | 12 PASS, 0 FAIL (gồm 3 test mới support topics) |
| Storefront filters | 20 assertions PASS |
| Inventory metrics | 14 assertions PASS |
| TypeScript helper `supportTopics.ts` strict | PASS |
| Parse syntax 5 file TS/TSX chỉnh sửa | PASS |
| Python test script parse | PASS |
| git diff --check / apply check trên bản sạch | PASS |
| npm ci offline | BLOCKED: thiếu tarball Vite trong cache |
| Full frontend build/typecheck | NOT RUN: dependency chưa cài |
| .NET build, Docker/API/E2E, browser responsive | NOT RUN: môi trường review không có .NET/Docker/runtime project |
| Steam/IGDB thật, Jira webhook thật | NOT RUN: không truy cập môi trường/credentials đang chạy của nhóm |

Không gọi kết quả này là nghiệm thu toàn hệ thống. Không có công nghệ mới. Sau khi test patch, ưu tiên duyệt Batch L1 intake/collaboration; không áp lại patch cũ hoặc mở rộng sang Partner API/hardening.
