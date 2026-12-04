# Digital License Marketplace — Kịch bản demo & bảo vệ SOA

> **Tài liệu lịch sử trước Phase 4.** Không áp dụng phần Partner API đã loại bỏ, hoặc số bảng/migration cũ. Dùng [FINAL_HANDOVER](../FINAL_HANDOVER.md) và [SAD hiện hành](SAD.md) cho phạm vi Phase 5.

**Baseline:** source_1.zip ngày 29/11/2026. Tài liệu thiết kế hiện hành, không vẽ tính năng mới chưa có. ZIP không có Git metadata nên không tự gán commit; trên máy demo ghi `git rev-parse HEAD`. Bản đánh giá Markdown có vài mô tả cũ, code là nguồn quyết định. Không build .NET/Docker ở môi trường soạn tài liệu; tất cả kết quả bên dưới là kỳ vọng trừ khi ghi rõ đã có bằng chứng lịch sử.

## 1. Rubric và thứ tự ưu tiên

| Tiêu chí (rubric trang 1–2) | Điểm | Bằng chứng chuẩn bị | Trạng thái qua source |
|---|---:|---|---|
| Phân tích thiết kế | 1.5 | Use Case, ERD từng DB, cross-DB logical references, flows | Bộ sơ đồ mới; cần đồng đội review với schema runtime |
| Kiến trúc Microservices | 1.5 | Architecture, REST, RabbitMQ, 6 DB | Có code |
| Chức năng nghiệp vụ | 1.5 | Catalog → kho → checkout → giao key; support/refund | Có code, cần nghiệm thu |
| Giao tiếp và tích hợp | 1.0 | Twitch/IGDB, VNPay, Jira, Partner API, event | Có code; môi trường ngoài cần test |
| Dữ liệu và bảo mật | 1.0 | Keycloak roles, ownership, AES-GCM, HMAC, idempotency | Có code; chú ý GET reveal và dùng chung DB role |
| Docker và Internet | 1.0 | Compose base + tailscale, Nginx, Funnel, public URL | Có cấu hình, cần kiểm chứng phiên bản deployed |
| Giám sát | 1.0 | Prometheus scrape, Grafana dashboard có số liệu thật | **Có patch monitoring, runtime chưa nghiệm thu** |
| Test và chất lượng | 0.5 | Log PASS/FAIL theo HEAD; test âm và regression | Có scripts; chưa chạy lại |
| Báo cáo/demo/hỏi đáp | 1.0 | Tài liệu này, sơ đồ, log, nói đúng giới hạn | Cần rehearsal |

Rubric trang 3–4: không chạy/demo tối đa 4; monolith 6.5; thiếu core 7; không Docker 7.5; thiếu Prometheus/Grafana hoặc thiết kế 8; thiếu truy cập Internet 8.5. Nếu monitoring chưa được triển khai và nghiệm thu thì **trần 8**, không phải dự đoán chắc chắn được 8. FastAPI/OpenAPI là yêu cầu nêu trong file đánh giá theo đề cương mẫu, không phải dòng rubric bắt buộc trong PDF. Xin giảng viên xác nhận ASP.NET Core; không port toàn bộ. Patch bật OpenAPI cho 5 REST service; cần xuất JSON và kiểm tra runtime. Notification worker không cần REST nghiệp vụ giả.

**Monitoring đã viết trong patch:** Prometheus + Grafana; HTTP request rate, 5xx, p95, in-flight, uptime, notification readiness/attempts. RabbitMQ queue xem qua rabbitmqctl, chưa đưa vào Grafana. Cổng admin 9091 nội bộ, Grafana/Prometheus loopback. Không thêm FastAPI service hình thức. Chỉ công bố dashboard sau khi scrape thật thành công.

## 2. Những gì DLM đã xây dựng

- Giai đoạn nền: ASP.NET Core net10.0, React/TypeScript/Vite, Ocelot, Keycloak, PostgreSQL 16, RabbitMQ, Docker Compose.
- Catalog + IGDB-only: metadata qua Twitch OAuth, cache, retry, game mới ẩn; giữ slug `steam-<appId>` và cột `SteamMetadataJson` tương thích. Không gọi Steam Store API trong import mới; sản phẩm cũ có thể giữ URL ảnh Steam.
- Order + Payment riêng: giỏ hàng trình duyệt, đơn, VNPay Sandbox, ví DLM và nạp ví, đối soát. Order giữ giá tại thời điểm mua.
- License Vault: supplier/batch, import file, AES-GCM, fingerprint HMAC, cấp phát atomic, ownership, reveal, replacement, refund guard.
- Support: category nhóm + Other; phân tuyến thẳng staff, claim, message, Jira escalation, refund theo role. **Không có L1 customer_support, transfer hay internal notes** trong source này.
- Notification: consume event, lưu bản ghi, retry SMTP; verified email và enabled config ảnh hưởng gửi mail.
- Partner: Keycloak client credentials, partner catalog/stock, ví, mua idempotent, claim, refund, signed webhook + delivery history. External Store là mock CLI gọi API thật, không phải một cửa hàng thương mại đối tác thật.
- Reliability: EF migration 4 service, SQL support/notification, outbox, quorum queue/DLX, transaction/locks, refund saga. Kiểm tra stock trước mua **không phải** giữ chỗ; nếu hết hàng khi cấp, luồng hiện tại ghi OUT_OF_STOCK và tạo automatic refund khi đủ điều kiện. Không dùng mô hình vault_keys/retry vô hạn của bản cũ.
- Deployment: HPP14 → GitHub → khenserver, Compose Tailscale overlay, Nginx phục vụ dist, HTTPS Funnel. `kc_data` là volume riêng Keycloak (start-dev, embedded storage mặc định), không phải một trong 6 PostgreSQL DB.

Lịch sử handover 28/11: 302 PASS trên 13/15 nhóm, VNPay reliability/rollback chưa hoàn tất; không dùng kết quả này để khẳng định HEAD mới PASS. Kinguin chỉ mock, không có bằng chứng Sandbox thật. `docs/SYSTEM_FLOWS.md` vẫn mô tả Steam fallback cũ; controller hiện chỉ gọi IGDB.

## 3. Kịch bản trình bày đề xuất

| Thời gian gợi ý | Người thao tác | Nội dung | Rubric |
|---|---|---|---|
| 0–2 phút | Thành viên 1 | Vấn đề, Use Case, 6 service, 6 DB, gateway | Thiết kế + architecture |
| 2–4 | Thành viên 1 | Login/RBAC + IGDB preview/import | Tích hợp, bảo mật |
| 4–6 | Thành viên 1 | Supplier, import kho, mở bán, DB evidence | Dữ liệu, nghiệp vụ |
| 6–10 | Thành viên 2 | Customer checkout Ví hoặc VNPay; RabbitMQ và DB | Core nghiệp vụ, REST/event |
| 10–13 | Thành viên 2 | Reveal, phiếu hỗ trợ, đổi key hoặc refund (đơn riêng) | Nghiệp vụ, bảo mật |
| 13–15 | Thành viên 2 | Partner API/Jira hoặc notification đã test | Tích hợp SOA |
| 15–17 | Cả nhóm | Deploy, monitoring nếu đã có, regression, hạn chế | Triển khai, test |

Thời lượng đề xuất 15–17 phút, không phải thời lượng chính thức. Nếu chỉ có 10 phút: dùng sản phẩm/stock đã chuẩn bị, preview IGDB, một checkout ví, show 4 DB, một test quyền, một refund đã rehearsal; Partner/Jira đưa vào dự phòng. Không chạy các script phá dữ liệu trong buổi demo.

## 4. Chuẩn bị dữ liệu và màn hình

- Dùng DB demo biệt lập, không chạy test mutation lên server có khách thật. Không để DevTools hiển thị JWT, client secret, cookie, key thật, `.env`, email cá nhân hoặc payload chứa secret. Dùng 4 browser profile: Customer, Catalog Manager, License Coordinator, Transaction Auditor; thêm partner client bằng CLI nếu cần. Google login chỉ khi đã cấu hình redirect thật; không dùng tài khoản cá nhân để chiếu email.
- Tạo 1 sản phẩm IGDB chưa có slug (chọn App ID hợp lệ đã thử); chuẩn bị 1–2 sản phẩm demo khác có stock. Chọn giá thấp hợp lý (ví dụ 50.000 VND), 8–12 key giả mỗi sản phẩm; không dùng game key thật. Dành **đơn A** mua 1 key rồi reveal/đổi; **đơn B** mua 1 key nhưng không reveal để refund; **đơn C** partner claim; **đơn D** partner refund trước claim nếu cần. Không sử dụng lại một đơn cho hai kết quả loại trừ nhau.
- File CSV một cột theo parser `frontend/src/pages/licenseFilePreview.ts`: header `license_key`, mỗi dòng 1 key. Ví dụ tạo fixture (local):

```bash
run=$(date +%s)
{ echo license_key; for i in $(seq 1 10); do echo "DEMO-NOT-REDEEMABLE-$run-$i"; done; } > /tmp/dlm-demo-keys.csv
```

Nhập lại chính file đó để thấy duplicate; không sinh file khác cho test duplicate. Datasets repo có `datasets/demo/real-demo-games.sql`, `real-demo-games.csv`, `license-keys.csv`, `license-keys.txt` và mẫu multi-supplier. Dùng SQL seed chỉ trên DB demo, nói rõ dữ liệu seed khác metadata trực tiếp; không import trùng nếu đã tồn tại.

- Ghi lại UUID: `PRODUCT_ID` từ response Catalog POST hoặc DB; `ORDER_A/B` từ response POST orders / URL / DB; `TICKET_ID` từ response create; `CUSTOMER_ID` từ account demo/Keycloak user ID (sub). Không dùng prefix ID rút gọn cho query chính xác.

### 4.1. Preflight (terminal tại repo)

```bash
git status -sb
git rev-parse HEAD
docker compose config --quiet
docker compose ps -a
```

Trên khenserver chỉ dùng đúng `export COMPOSE_FILE=docker-compose.yml:docker-compose.tailscale.yml:docker-compose.monitoring.yml` khi bật monitoring; xác nhận `tailscale funnel status`, Nginx phục vụ đúng dist và domain public. Không thay `.env` public bằng local; không mở DB public. Nếu chưa có stack mới, backup và theo `docs/DATABASE_MIGRATIONS.md`, `scripts/install.sh` / `scripts/migrate.sh` sau review. Không chạy migration live trong buổi bảo vệ.

```bash
curl -sS -o /dev/null -w 'Catalog HTTP %{http_code}\n' http://localhost:8000/api/catalog/products
docker compose exec -T catalog sh -c 'echo "IGDB id length: ${#Igdb__ClientId}"; echo "IGDB secret length: ${#Igdb__ClientSecret}"'
docker compose exec -T rabbitmq rabbitmqctl list_queues name messages_ready messages_unacknowledged consumers
```

`scripts/demo-db.sh` chạy từ root repo với đúng compose. Ví dụ `bash scripts/demo-db.sh schema`. Script dùng PostgreSQL read-only session, không đọc raw key/secret; runtime chưa chạy. Nếu schema khác thì `\d <table>` để xác minh, không sửa DB để làm vừa truy vấn.

## 5. Demo 1 — Authentication & phân quyền (Keycloak)

**Lời nói:** “DLM không tự lưu mật khẩu trong Order hay Catalog. Keycloak làm Identity Provider. SPA dùng Authorization Code + PKCE S256, service tự xác minh JWT và role. Google OAuth nếu bật được broker qua Keycloak, không giữ Google secret ở React.”

1. Mở trang chủ khi anonymous: xem catalog được. Mở trang `/orders` hoặc API orders cần xác thực.
2. Đăng nhập Customer (test-user1), thấy navbar customer. Đăng nhập Catalog Manager ở profile khác, vào `/admin`, không có chức năng mua hàng của staff. Nếu có Google OAuth, demo riêng.
3. Trong Keycloak admin (local 8081, khenserver loopback 8085 nếu được cấu hình), show realm marketplace, client marketplace-web, role mapping của user demo; không show credentials. Các role realm: customer, catalog_manager, license_coordinator, transaction_auditor, partner_api, admin. Admin không mặc định có mọi quyền.
4. Show status code không in body/token:

```bash
curl -sS -o /dev/null -w 'Public catalog HTTP %{http_code}\n' http://localhost:8000/api/catalog/products
curl -sS -o /dev/null -w 'Anonymous order HTTP %{http_code}\n' http://localhost:8000/api/orders
```

Kỳ vọng 200 và 401. Test customer gọi Catalog manage hoặc POST bị 403 bằng script `scripts/test-catalog-permissions.sh` ở DB demo. Test khác chủ sở hữu Order/License/Support bằng các script ownership; kỳ vọng 404/403 theo API, không suy ra từ việc UI ẩn nút.

**Nguồn dữ liệu:** Keycloak credential/role/identity. **Lưu ở đâu:** `kc_data` volume Keycloak; các service chỉ lưu `sub`/CustomerId tham chiếu logic. JWT được gửi qua header Authorization, không lưu token vào bảng orders. Code: `frontend/src/auth/keycloak.ts`, `AuthProvider.tsx`, `shared/Infrastructure/Security/KeycloakAuthentication.cs`, `infra/keycloak/marketplace-realm.json`. Sơ đồ 10_auth và 01_use_case.

## 6. Demo 2 — Catalog + IGDB dataset (Catalog Manager)

**Lời nói:** “Game metadata là dữ liệu của bên thứ ba; giá, trạng thái bán và Product UUID thuộc Catalog của DLM. Twitch cấp token, IGDB trả metadata. Steam App ID chỉ để mapping, không gọi Steam Store API.”

1. `/admin` → Nhập game từ Twitch/IGDB → nhập App ID, ví dụ 641990 (đã từng preview ở local; chọn game chưa có nếu muốn lưu) → Xem trước. DevTools Network chỉ show status + response game name, genre, cover; không mở request headers.
2. GET `/api/catalog/steam-import/preview?app=641990` → Ocelot → Catalog `/api/steam-import/preview`. Provider POST `id.twitch.tv/oauth2/token`, POST IGDB `/v4/external_games` map App ID, POST `/v4/games` lấy metadata. Ảnh CDN IGDB; 10 phút cache, refresh token và retry giới hạn. Preview **không INSERT sản phẩm**.
3. Chọn giá, POST `/api/catalog/steam-import` body `app`, `price`. Backend tạo `slug=steam-<id>`, `Category=Game`, `IsActive=false`, lưu JSON metadata. Lấy `id` từ response 201. Không cần có key để nhập metadata.
4. Show `GET /api/catalog/products/manage` staff thấy sản phẩm ẩn; storefront `GET /api/catalog/products` chỉ active. Sửa giá bằng PUT `/api/catalog/products/{id}`; mở bán sau khi nhập kho (bước tiếp).
5. Test duplicate cùng App ID → 409; App ID không mapping duy nhất → 404; credentials lỗi → 503; invalid input → 400. Không cố tình xóa credentials server để demo lỗi. Dùng unit test provider giả lập để chứng minh error handling.

```bash
bash scripts/demo-db.sh product "$PRODUCT_ID"
# log chỉ lọc status/stage, không in token
docker compose logs --since=5m catalog | grep -E 'IGDB metadata ready|Metadata request failed|IGDB stage|response headers'
```

**Data:** IGDB response → `catalog_db.products` (`Id`, `Name`, `Slug`, `Price`, `IsActive`, `SteamMetadataJson`); cache ở RAM không phải DB. Sản phẩm đã import trước patch có thể còn URL Steam. Code `SteamImportController.cs`, `IgdbMetadataProvider.cs`, `CatalogDbContext.cs`, `frontend/src/components/GameImport.tsx`. Sơ đồ 11 + ERD 03.

## 7. Demo 3 — Supplier & kho key (License Coordinator)

**Lời nói:** “Catalog biết sản phẩm và giá bán; License Vault quản lý nguồn hàng, giá vốn, key thật. Hai service chỉ liên hệ bằng ProductId và REST, không join DB chéo.”

1. `/licenses/suppliers` → tạo supplier DEMO (không dùng thông tin NCC thật); POST `/api/licenses/suppliers`.
2. `/licenses/import` → chọn Product UUID từ Catalog (nếu UI chỉ hiện active thì mở bán trên DB demo và nhập kho ngay; chưa có buyer thật); chọn supplier, reference, giá vốn, file `/tmp/dlm-demo-keys.csv`.
3. Preview file, show total/invalid/duplicate. POST `/api/licenses/import-file` (multipart). Backend xác minh sản phẩm qua Catalog, mã hóa AES-GCM, HMAC fingerprint, unique index, tạo batch và keys AVAILABLE. UI preview không thay backend validation.
4. `/licenses` xem tồn; `/licenses/history` xem lô. GET `/api/licenses/inventory`, `/api/licenses/import-batches`. Nhập lại file cũ: không tăng số key hợp lệ, duplicates tăng/được báo; thử file sai format riêng nếu đã rehearsal.
5. Catalog Manager mở bán; Customer thấy game. Tồn kho thực tế lấy từ License service, không lưu trong `products`.

```bash
bash scripts/demo-db.sh product "$PRODUCT_ID"
```

**Data:** supplier từ staff → `license_db.suppliers`; lô từ form → `license_import_batches`; key ciphertext + HMAC + status → `license_keys`. `ProductId` là tham chiếu logic đến `catalog_db.products.Id`. Không show `EncryptedKey`/`KeyFingerprint`, không dùng `SELECT *` cho bảng key. Cấu hình supplier mã hóa riêng ở `supplier_api_configurations`, mapping ở `supplier_product_mappings`. Nếu demo Kinguin: chỉ mode Mock, queue và `kinguin_mock_orders`, key giả DEMO-NOT-REDEEMABLE; không nói đã mua hàng thật. Sơ đồ 11, ERD 06.

## 8. Demo 4 — Customer checkout, Payment, RabbitMQ, cấp key

**Chọn ví DLM làm main path nếu IPN Sandbox chưa xác nhận tại domain hiện hành.** VNPay là lựa chọn chứng minh tích hợp ngoài nếu đã rehearse. Không thanh toán thật. Không dùng synthetic IPN rồi gọi đó là VNPay thật.

### 8.1. Ví DLM: nạp trước khi mua

1. `/account` xem số dư qua GET `/api/wallet/me`; nếu VNPay Sandbox đã sẵn sàng, nạp demo qua POST `/api/wallet/me/topups`, thanh toán và chờ IPN. Poll GET `/api/wallet/me/topups/{paymentRef}`. `wallet_topups` PENDING→SUCCEEDED, `wallets.Balance` tăng và `wallet_transactions.Type=TOPUP`.
2. Nếu nạp qua VNPay chưa ổn, chuẩn bị local bằng `scripts/seed-test-wallet.py --user test-user1 --amount 500000` chỉ trên DB demo (script thay đổi dữ liệu; đọc code và nói rõ seed, không mô tả đó là giao dịch VNPay).
3. Ghi balance trước mua. `bash scripts/demo-db.sh wallet "$CUSTOMER_ID"`.

### 8.2. Checkout từng bước — nói đến đâu show đến đó

| Thao tác | API / dữ liệu lấy từ đâu | Nơi lưu / bằng chứng |
|---|---|---|
| Mở game, thêm giỏ | GET `/api/catalog/products/{id}`, availability API; giỏ hàng browser storage | `catalog_db.products`; `license_db.license_keys`; giỏ chưa tạo Order DB |
| `/checkout`, tạo đơn | POST `/api/orders` → Order gọi Catalog kiểm tra active/giá và Vault kiểm tra số lượng | `order_db.orders` PENDING + `order_items` (mỗi dòng 1 key, N key=N dòng) |
| Chọn ví, xác nhận | POST `/api/orders/{id}/pay` → nội bộ Payment `/api/internal/payments/wallet` | `payment_db.payments` SUCCEEDED; balance giảm, ledger PURCHASE, payment outbox trong một transaction |
| Payment event | RabbitMQ `payment.succeeded`, consumer Order xác minh và lock | `order_db.orders` PAID + outbox `order.paid` |
| Cấp license | Vault consume `order.paid`, lock order, lock key còn AVAILABLE | `license_db.license_keys` ASSIGNED; `OrderId`, `OrderItemId`, `CustomerId`; `allocation_results` |
| Hoàn tất | `key.assigned` → Order đối chiếu đúng item/customer | `order_db.fulfillment_results` ASSIGNED, `orders` COMPLETED, `outbox_messages` `order.completed` |
| Gửi mail | Notification consume `order.completed` | `notification_db.notification_messages`; SENT nếu SMTP và email verified hợp lệ, có thể SKIPPED/PENDING/FAILED |
| Khách xem đơn | GET `/api/orders/{id}`, `/api/licenses/me` | Đọc Order và License DB; UI không tự quyết định COMPLETED |

Ghi `ORDER_A` UUID ngay sau POST orders. Show mỗi DB theo ID sau khi tạo đơn và sau thanh toán:

```bash
bash scripts/demo-db.sh order "$ORDER_A"
bash scripts/demo-db.sh wallet "$CUSTOMER_ID"
docker compose exec -T rabbitmq rabbitmqctl list_exchanges name type
docker compose exec -T rabbitmq rabbitmqctl list_queues name messages_ready messages_unacknowledged consumers
```

Các trạng thái PAID trung gian có thể qua rất nhanh; không cố pause worker production để chụp. Chứng minh bằng `PaidAtUtc`, `allocation_results`, `fulfillment_results`, outbox `PublishedAtUtc`, logs. RabbitMQ queue có thể về 0 vì message ACK xong; không nghĩa broker không hoạt động. `scripts/configure-rabbitmq.sh` có quorum/DLX, delivery limit. Không lấy message bằng lệnh GET trong RabbitMQ UI nếu có thể làm đổi queue.

### 8.3. Nếu chọn VNPay Sandbox thay ví

- Order tạo payment session nội bộ `/api/internal/payments/session`, Payment sinh URL có chữ ký HMAC-SHA512 và lưu PENDING. Browser redirect sang Sandbox, dùng thẻ test theo tài khoản Sandbox đã được cấp.
- **Return URL chỉ cho UX**, PaymentResultPage poll Order. VNPay gọi HTTPS GET `/api/orders/vnpay-ipn` qua Nginx/Ocelot → Payment. Kiểm HMAC, merchant, amount*100, PaymentRef, transaction no và chống lặp; hợp lệ cập nhật SUCCEEDED + outbox. Tiếp theo là cùng pipeline RabbitMQ ở trên.
- Show payment method VNPAY, status, order ID và amount trong DB; không chiếu hash secret, IPN query chứa thông tin nhạy cảm. Nếu browser báo thành công mà order PENDING, kiểm IPN public/config, không tự UPDATE status. Nếu IPN chưa test được, demo ví và nói rõ VNPay chưa nghiệm thu ở deployment hiện tại.

### 8.4. Failure path (nói hoặc test local có chuẩn bị)

- Chưa thanh toán → không cấp key (`test-unpaid-order.py`). Mua quá stock → backend từ chối lúc tạo/pay. Đây là kiểm tra availability, không có reservation giữ chỗ hoàn chỉnh; hai khách đồng thời vẫn có thể tranh stock. Khi cấp thất bại terminal, Vault ghi OUT_OF_STOCK, phát `key.out_of_stock`; Order ghi fulfillment và tạo refund operation nếu đã paid, có amount/ref. Saga refund xử lý về ví; không requeue vô hạn như code cũ. Test `test-license-concurrency.py`, `test-refund-reliability.py` trong DB demo.
- Outbox ghi DB cùng transaction rồi publish; consumer có lock/idempotency. Không nói RabbitMQ exactly-once: at-least-once + idempotency. Test event lặp và invalid events bằng script cũ trên môi trường cách ly.

Code dẫn chứng: `OrderManager`, `WalletPaymentService`, `OrderPaymentEventsConsumer`, `LicenseAllocationService`, `OrderFulfillmentService`, Outbox worker, `NotificationConsumer`; `shared/Contracts/Events/EventRoutes.cs`. Sơ đồ 12, 17, ERD 04–06/08.

## 9. Demo 5 — License reveal & quyền sở hữu

1. Customer `/my-licenses`: hiển thị key masked, xem DB ASSIGNED, `RevealedAtUtc` null (chưa mở).
2. Chọn đơn A, click xem key, xác nhận policy; chỉ demo key giả, không hiện key thương mại. Endpoint hiện hỗ trợ GET và POST `/api/licenses/me/{id}/reveal`; frontend hiện gọi **GET**. Vault kiểm tra chủ sở hữu, trạng thái Order COMPLETED và refund guard, giải mã rồi set `RevealedAtUtc`.
3. Chạy `demo-db.sh order "$ORDER_A"` lần nữa: timestamp khác null, không show ciphertext/key. Bật profile test-user2, thử access ID không thuộc mình: kỳ vọng không được trả key. Không gọi reveal bằng crawler/prefetch.
4. Giải thích chính sách: refund chưa reveal và reveal là hai nhánh loại trừ nhau. Lỗi thiết kế còn tồn tại GET có side effect; đề xuất chuyển sang POST-only + frontend method POST, regression trước nộp. Không khẳng định đã sửa.

Data: nguồn key từ supplier file; DB `license_keys.EncryptedKey`, giải mã ở Vault khi quyền hợp lệ. `RevealedAtUtc` là bằng chứng disclosure. `CustomerLicensesController.cs`, `frontend/src/api/licenses.ts`, `LicenseRefundGuard`.

## 10. Demo 6 — Support category + Jira + replacement

**Quan trọng:** source hiện tại route trực tiếp category, không có L1 triage, internal notes hoặc chuyển role. Không trình bày workflow L1/L2 trong tài liệu cũ như đã làm.

### 10.1. Category và quyền

| Nhóm UI | Category codes | AssignedRole |
|---|---|---|
| Key | INVALID_KEY, KEY_ALREADY_USED, KEY_NOT_RECEIVED, KEY_OTHER | license_coordinator |
| Thanh toán | PAYMENT_ISSUE, WALLET_TOPUP_ISSUE, REFUND_REQUEST, PAYMENT_OTHER | transaction_auditor |
| Sản phẩm | WRONG_PRODUCT, CATALOG_INFO, CATALOG_OTHER | catalog_manager |
| Khác | OTHER (không list con) | transaction_auditor |

Một phiếu một category; OTHER theo nhóm không tự refund/replace. Với INVALID_KEY/KEY_ALREADY_USED cần order và license hợp lệ; các phiếu generic có thể không cần order. `REFUND_REQUEST` có order, không cần license cụ thể. Show `GET /api/support/tickets/categories` và `frontend/src/pages/supportTopics.ts`.

### 10.2. Ticket + Jira (đơn A đã reveal)

1. Customer `/support` → Key → Key lỗi, chọn đúng Order A và license, nhập tiêu đề/mô tả demo (không nhập key). POST `/api/support/tickets`. Server lấy CustomerId từ JWT và kiểm order/license bằng REST, tạo OPEN và AssignedRole. Lưu Ticket UUID.
2. License Coordinator `/support` → phiếu được giao → Claim. PATCH `/api/support/tickets/{id}/status` IN_PROGRESS, backend gán HandledBy, concurrency Version; hai staff không claim cùng một ticket. Gửi message qua POST `/messages`; customer đọc được messages theo quyền. Không gọi đây là ghi chú riêng nội bộ.
3. Nếu Jira đã cấu hình, bấm Escalate (POST `/escalate`), show Jira issue key DLM-... và row local `support_external_links`. Đổi trạng thái issue tại Jira demo, sync hoặc webhook `/api/support/webhooks/jira` nếu callback thật đang chạy. Show ExternalStatus/SyncedAtUtc. Không coi Jira tự quyết định refund/đổi key. Nếu Jira không hoạt động, vẫn show ticket local và giải thích lỗi tích hợp; không gửi ticket nhà cung cấp thật.
4. Với key lỗi đã xác minh theo quy trình demo, đủ tồn kho cùng Product: dùng POST `/api/licenses/replacements/{ticketId}` qua UI staff. Vault check eligibility từ Support, chủ đơn/handler, guard, idempotency. Key cũ DISABLED, key mới ASSIGNED cùng OrderItem, lưu `license_replacements`. Không dùng key lỗi lại trong kho; không nói hệ thống xác minh được trạng thái Steam thực tế. Customer xem license mới. Thực hiện resolve theo action thực có trên UI; customer có thể close RESOLVED.

```bash
bash scripts/demo-db.sh ticket "$TICKET_ID"
bash scripts/demo-db.sh order "$ORDER_A"
```

**Data:** ticket + message + external link ở `support_db`; replacement + key status ở `license_db`; order gốc vẫn ở `order_db`. Jira issue ở Atlassian, DLM giữ IssueKey/link/status. `SupportController.cs`, `SupportExternalController.cs`, `ReplacementEligibilityController.cs`, `LicenseReplacementController.cs`, `SupportDbContext.cs`. ERD 06/07, sơ đồ 14.

## 11. Demo 7 — Hoàn tiền về Ví DLM (đơn B riêng, chưa reveal)

**Lời nói:** “Đổi key và hoàn tiền là nghiệp vụ khác nhau. Hoàn tiền chạy qua saga giữa Order, Payment, Vault vì DB tách biệt, không transaction xuyên DB.”

1. Mua đơn B (1 key) đến COMPLETED, **không reveal**. Ghi số dư sau purchase, Order ID, license ID trước refund. Cửa sổ refund chưa reveal mặc định 7 ngày trong policy liên quan, kiểm điều kiện backend. Không dùng đơn A đã reveal cho test này.
2. Customer `/support` → Thanh toán → Hoàn tiền đơn chưa mở key → chọn order B. Transaction Auditor claim IN_PROGRESS → duyệt refund qua POST `/api/support/tickets/{id}/refund` (khác nhánh License Coordinator xử lý verified defect). Source còn public Customer endpoint POST `/api/orders/{id}/refund` và partner refund; UI demo ưu tiên support. Không tự gọi cả hai cho cùng đơn.
3. Order tạo `refund_operations` REQUESTED, Vault prepare `license_refund_guards` PREPARED chặn reveal/replace, Order REFUNDING. Payment thực hiện refund về **ví nội bộ**, ghi `refunds` SUCCEEDED, payment status, ledger REFUND và balance. Vault finalize; license chưa reveal trả AVAILABLE, xóa liên kết order/customer; key đã reveal được xác minh lỗi thì DISABLED (full defect refund giới hạn đơn 1 key theo controller). Order REFUNDED, operation COMPLETED; notification event/webhook. Support refund GET đồng bộ trạng thái và RESOLVED khi đủ kết quả. Không gọi đây là tiền quay về thẻ ngân hàng.
4. Show balance trước/sau, `refund_operations`, `refunds`, `license_refund_guards`, order status. Vì key đã được giải phóng có thể không còn OrderId, đối chiếu bằng ID ghi trước refund hoặc stock product.
5. Negative test: thử refund chưa reveal cho đơn đã reveal ở local, phải bị guard từ chối/REJECTED theo luồng; không phát sinh thêm ledger credit. Thử lặp cùng operation, không hoàn 2 lần. Không dùng đơn đã đổi key để chứng minh cả hai kết quả.

```bash
bash scripts/demo-db.sh order "$ORDER_B"
bash scripts/demo-db.sh wallet "$CUSTOMER_ID"
bash scripts/demo-db.sh product "$PRODUCT_ID"
```

**Data ownership:** orchestration ở `order_db.refund_operations`, tiền ở `payment_db.refunds`, `wallets`, `wallet_transactions`; guard và kho ở `license_db`; phiếu ở `support_db`; notify ở `notification_db`. Code `RefundsController.cs`, `RefundOrchestrator.cs`, `SupportRefundsController.cs`, `LicenseRefundService` (xem source), `PaymentDbContext.cs`. Sơ đồ 13.

## 12. Demo 8 — Partner API (điểm nổi bật SOA, tùy thời lượng)

**Lời nói:** “DLM không chỉ có website riêng; External Store có thể gọi contract REST để sử dụng năng lực Catalog, Order, Payment, License của DLM. Đây là client mô phỏng của cửa hàng ngoài gọi API thật; không phải Kinguin hay bên mua hàng thật.”

Chuẩn bị trên local/demo: 2 confidential Keycloak clients role `partner_api`, mapper `partner_id`, wallet được auditor nạp bằng `POST /api/partner-admin/wallets/{partnerId}/topups` (Idempotency-Key theo controller); một product active có đủ key giả. Dùng `scripts/provision-partner.sh <partner_id> [client_id]` nếu cần, chạy ngoài giờ demo vì có thể in secret. Không hiển thị secret. Với 2 partner, test A không đọc order B. `PARTNER_WEBHOOK_ALLOW_PRIVATE_NETWORK` và `PARTNER_WEBHOOK_ALLOW_INSECURE_HTTP` chỉ bật trong test cô lập nếu cần; production false.

1. External store script đọc client env, lấy token grant client_credentials qua Keycloak. `partner_id` chuẩn hóa subject nghiệp vụ `partner:<id>`, khác customer UUID. Không cấp role staff/customer cho partner.
2. GET `/api/partner/v1/catalog/products` (Catalog gọi Vault lấy stock), `/wallet/balance` (Payment).
3. POST `/api/partner/v1/orders` với `Idempotency-Key` + externalReference. Order kiểm stock/giá, tạo row `partner_order_requests`, thanh toán ví trả trước qua Payment, dùng pipeline event giống customer. Cùng key và payload → cùng order; cùng key khác payload → conflict; giữ nguyên reference và key khi retry timeout.
4. `GET /orders/{id}` poll COMPLETED; partner claim POST `/orders/{id}/licenses/claim` kiểm quyền, Order COMPLETED, ghi reveal. CLI che key `[REDACTED]`. Dùng đơn khác chưa claim để test refund. Signed webhook cấu hình PUT `/api/partner/v1/webhook`, receiver mẫu xác minh HMAC/timestamp/delivery ID theo `PartnerWebhookHelper`/`PartnerWebhookWorker`; status DELIVERED sau 2xx; history `/webhook/deliveries`.

```bash
# env đã cấu hình an toàn, không print PARTNER_CLIENT_SECRET
python3 scripts/external-store-demo.py catalog
python3 scripts/external-store-demo.py balance
# UUID demo, key/ref mới cho một đơn duy nhất
python3 scripts/external-store-demo.py buy "$PRODUCT_ID" --quantity 1 --reference SOA-DEMO-001 --idempotency-key soa-demo-001 --confirm-demo
# lặp chính xác lệnh buy trên để chứng minh idempotency
python3 scripts/external-store-demo.py wait "$PARTNER_ORDER_ID"
python3 scripts/external-store-demo.py claim "$PARTNER_ORDER_ID" --confirm-demo
bash scripts/demo-db.sh order "$PARTNER_ORDER_ID"
bash scripts/demo-db.sh wallet "partner:$PARTNER_ID"
```

Kỳ vọng `partner_order_requests` duy nhất, ví chỉ trừ một lần, key được claim đúng số lượng. `partner_webhook_deliveries` DELIVERED nếu receiver đã cấu hình và nhận thật; không đăng webhook public khi chưa cấu hình an toàn. Nếu demo refund dùng order mới chưa claim. Source có signed webhook worker, retry; kiểm logs không in body/signing secret. `partner_webhook_endpoints.SigningSecret` lưu trong DB (nhạy cảm, không chiếu; đề xuất bảo vệ at rest nếu cần). Partner route và contract xem `gateway/ocelot.json` và controller; `docs/PARTNER_API_DESIGN.md` là thiết kế cũ, code ưu tiên. Sơ đồ 15.

## 13. Demo 9 — Deployment, Monitoring, test evidence

1. `docker compose ps` trên khenserver, `tailscale funnel status`, truy cập từ mạng khác nếu đã rehearse. Nginx mount `frontend/dist`, Gateway/Keycloak loopback 8000/8085, Nginx 8088 theo mặc định overlay. `docker compose logs --tail=20 catalog` có status service; không dump env hoặc log chứa bí mật. Không tuyên bố mọi service healthcheck: chỉ một số có healthcheck, Up không đồng nghĩa healthy.
2. Giải thích database per service **logic** trên một instance Postgres, cùng role `app`; chọn vì chi phí homeserver và phạm vi đồ án, không phải cách ly quyền production hoàn chỉnh. Keycloak embedded DB volume riêng; broker và database có persistent volumes. Gateway chỉ route, auth xác minh ở backend. 28 route config, không route `/api/internal/*`.
3. Nếu patch monitoring đã deploy, mở Targets show 7 UP và dashboard request rate, 5xx, p95, worker readiness. Tạo vài API calls và show metric tăng sau hai scrape; RabbitMQ queue dùng rabbitmqctl riêng. Nếu chưa có, **ghi chưa có**; `docker stats`/RabbitMQ UI không thay thế yêu cầu Prometheus + Grafana. Không fake dashboard.
4. Show test log đúng SHA cuối, script tên và PASS/FAIL thật; không dùng số cũ 302 PASS cho commit mới.

## 14. Data dictionary — bảng nào lưu gì

| DB | Bảng | Chủ thể / chức năng |
|---|---|---|
| catalog_db | products | Catalog metadata JSON, giá bán, slug, trạng thái |
| order_db | orders, order_items | đơn + giá snapshot từng key |
| order_db | fulfillment_results, outbox_messages | kết quả fulfillment + event bền vững |
| order_db | refund_operations | orchestration hoàn tiền |
| order_db | partner_order_requests, partner_webhook_endpoints, partner_webhook_deliveries | idempotency request, callback config, delivery audit |
| payment_db | payments, refunds, outbox_messages | trạng thái tiền, refund, publish event |
| payment_db | wallets, wallet_transactions, wallet_topups, partner_wallet_topups | số dư, ledger, nạp VNPay, nạp partner |
| license_db | license_keys, license_import_batches, suppliers | key mã hóa, nguồn, batch, giá vốn |
| license_db | allocation_results, license_refund_guards, license_replacements | allocation, guard refund, lịch sử đổi |
| license_db | supplier_api_configurations, supplier_product_mappings, kinguin_mock_orders | tích hợp nhà cung cấp, mapping, mock order |
| support_db | support_tickets, support_messages, support_external_links | phiếu, trao đổi, Jira issue mapping |
| notification_db | notification_messages | trạng thái email, retry |
| Keycloak volume | nội bộ Keycloak | user, credential, role, client; không thuộc 6 DB trên |

Không nối trực tiếp các bảng xuyên DB bằng FK hoặc query cross-service trong nghiệp vụ. Sơ đồ 18 ghi các dependency REST, gồm cả Vault→Order và Vault→Support khi reveal/replacement; danh sách 7 dependency trong file đánh giá chưa bao quát tất cả. ProductId, OrderId, OrderItemId, CustomerId là correlation logic. FK thật trong ERD theo DbContext: OrderItem→Order; refund/fulfillment/partner request→Order; Refund→Payment; ledger→Wallet; partner topup→ledger; license batch→supplier; key→batch; replacement→old/new key; support message/external link→ticket. Outbox AggregateId và webhook OrderId/PartnerId không tự suy ra FK. Xem sơ đồ 03–09. Các sơ đồ chọn trường chính, không thay thế migration/DDL.

## 15. Checklist test cuối trước bảo vệ

Chạy trên stack local/demo. Một số script tạo/xóa bản ghi, publish event giả, restart container hoặc fault injection; đọc đầu script và prerequisites trước, không chạy production. Không chạy đồng thời nhiều suite thao tác chung DB. Giữ logs ở thư mục ngoài repo, không ghi token/key/secret. Tạo `.txt` kết quả.

| ID | Test | Script nguồn | Expected (chưa chạy tại đây) |
|---|---|---|---|
| T01 | API role catalog/order/license | test-catalog-permissions.sh, test-order-permissions.sh, test-license-permissions.sh | anonymous 401, wrong role 403, đúng role success |
| T02 | Ownership | test-customer-ownership.py | không truy cập order/key người khác |
| T03 | IGDB | tests/igdb-provider/IgdbProvider.Tests.csproj | cache, 401 refresh, 429, mapping ambiguity |
| T04 | Kho | test-inventory-management.py | batch, dedup, import, status |
| T05 | Giỏ hàng | test-cart-checkout.py | giá, quantity, item count |
| T06 | Ví | test-wallet-core.py, test-wallet-payment.py | trừ ví đúng, không lặp |
| T07 | Chưa trả tiền | test-unpaid-order.py | không cấp key |
| T08 | Allocation | test-license-allocation.py, test-license-concurrency.py | một item một key, stock lock |
| T09 | Resilience | test-license-resilience.py, test-license-invalid-events.py | retry/invalid/quorum/DLX theo suite |
| T10 | Support | test-support-topics.py --demo, test-customer-support.py, test-support-concurrency.py | category/claim/ownership |
| T11 | Replacement | test-license-replacement.py, test-replacement-concurrency.py | disable old, assign new, no duplicate |
| T12 | Refund | test-refund-integration.py, test-refund-reliability.py | guard, refund đúng, idempotency |
| T13 | VNPay | test-vnpay-sandbox.py, test-vnpay-reliability.py, test-vnpay-rollback.py | IPN/signature/duplicate; kiểm prerequisites |
| T14 | Jira | test-jira-integration.py | link, sync, webhook theo môi trường |
| T15 | Partner | test-external-store-demo.py, test-partner-api.py | CLI mock contract; live API + isolation, refund, webhook nếu configured |
| T16 | Frontend | npm test + 2 file cjs riêng + npm run build | không lỗi; 2 CJS không nằm trong npm test hiện tại |
| T17 | Deployment | public URL, docker compose ps, checksum dist/nginx | public hoạt động đúng commit |
| T18 | Monitoring | kiểm tra targets/dashboard | NOT RUN đến khi scrape runtime thành công |

Ví dụ chạy từng nhóm, ở Bash và **đúng local repo**:

```bash
set -o pipefail
mkdir -p "$HOME/dlm-demo-logs"
git rev-parse HEAD > "$HOME/dlm-demo-logs/commit.txt"
dotnet build DigitalLicenseMarketplace.slnx 2>&1 | tee "$HOME/dlm-demo-logs/build.txt"
dotnet run --project tests/igdb-provider/IgdbProvider.Tests.csproj 2>&1 | tee "$HOME/dlm-demo-logs/igdb.txt"
(cd frontend && npm ci && npm test && bash ../scripts/test-frontend-extra.sh && npm run build) 2>&1 | tee "$HOME/dlm-demo-logs/frontend.txt"
# Sau khi xác nhận DB demo, credentials test và backend đang chạy:
python3 scripts/test-support-topics.py --demo 2>&1 | tee "$HOME/dlm-demo-logs/support-topics.txt"
python3 scripts/test-external-store-demo.py 2>&1 | tee "$HOME/dlm-demo-logs/partner-cli.txt"
```

Kiểm tra exit code và số PASS/FAIL của từng lệnh; không tự suy diễn thành PASS toàn suite. Với script test-partner-api.py, cần provision hai partner, auditor credentials, product demo; optional webhook cần receiver. Đọc docstring. Không in .env trong log. Test tự động có thể dùng password grant cho demo, SPA thật dùng PKCE.

## 16. Hỏi đáp bảo vệ

| Câu hỏi | Trả lời ngắn có bằng chứng |
|---|---|
| Vì sao SOA chứ không chỉ website CRUD? | Năng lực nghiệp vụ độc lập, API contract, REST + RabbitMQ, Partner API tái sử dụng, data ownership. Show diagram 02 và 15. |
| Vì sao 6 service? | Catalog đổi giá/metadata; Order quản vòng đời; Payment quản tiền; Vault quản tài sản bí mật; Support quản case; Notification phụ tác vụ gửi mail. Tách theo trách nhiệm và giao dịch, không tách theo màn hình. |
| Vì sao một Postgres mà 6 DB? | Database per service ở mức logic, tiết kiệm tài nguyên; shared role là tradeoff, production nên tách quyền; không join xuyên DB. |
| Vì sao Keycloak? | IdP chuyên biệt OIDC, PKCE, RBAC và broker Google; tránh tự xây password/JWT. Service xác thực issuer/chữ ký/role. |
| Nếu VNPay redirect thành công mà IPN lỗi? | Không tin redirect; kiểm IPN đã ký, poll status, xử lý retry/reconciliation. |
| Nếu RabbitMQ chết sau khi trừ ví? | Outbox được commit với state, worker publish lại; consumer idempotent; eventual consistency. Không cam kết exactly-once. |
| Nếu hai khách mua key cuối? | Vault khóa theo transaction/row, chỉ một cấp được; nếu terminal hết stock thì OUT_OF_STOCK saga refund. Chưa có stock reservation đầy đủ. |
| Tại sao GET reveal là vấn đề? | GET có side effect ghi RevealedAtUtc, ảnh hưởng refund. Đề xuất POST-only; code hiện chưa sửa. |
| Tại sao không lưu key plaintext? | AES-GCM bảo mật at rest, HMAC fingerprint chống trùng; chỉ giải mã khi đúng owner và đủ guard. |
| Refund tiền đi đâu? | Ví DLM, không tự động quay về thẻ; ledger và refund chứng minh. |
| Jira có phải DB chính? | Không, Support DB sở hữu ticket; Jira external issue sync/escalation, không quyết định tài chính. |
| IGDB có cung cấp key? | Không, chỉ metadata; kho key nhập từ supplier hoặc mock demo riêng. |
| Partner có phải shop thật? | External Store CLI mô phỏng đối tác nhưng gọi API thật, token riêng, idempotency và signed webhook. |
| Tại sao không làm thêm FastAPI? | ASP.NET Core hiện thực REST, xin giảng viên chấp nhận thay thế; rubric PDF không nêu framework. Không thêm service giả tạo cho đủ tên công nghệ. |
| Nhược điểm hiện tại? | Monitoring/OpenAPI đã viết patch nhưng chưa nghiệm thu; shared role DB; circular Catalog↔Vault; GET reveal; chưa full reservation; runtime regression mới cần nghiệm thu. |

## 17. Bộ sơ đồ đề xuất nộp

| Sơ đồ | Mục đích |
|---|---|
| 01_use_case | actor, scope nghiệp vụ thực |
| 02_architecture | service/component, REST vs RabbitMQ |
| 03–08_erd_* | ERD theo từng DB, PK/FK thật |
| 09_erd_cross_db | correlation ID, không FK chéo |
| 10_auth | OIDC, PKCE, RBAC |
| 11_catalog_inventory | IGDB → metadata → supplier/batch/key |
| 12_checkout | payment→event→fulfillment, nhánh hết hàng |
| 13_refund | saga refund, guard, ledger |
| 14_support | route category, claim, Jira/replacement |
| 15_partner | service reuse, idempotency, signed webhook |
| 16_deployment | HPP14, GitHub, khenserver, Funnel |
| 17_order_state | state machine chính |
| 18_rest_dependencies | Các phụ thuộc REST trực tiếp (kể cả vòng gọi) |

Thêm Mermaid sequence diagrams trong `Sequence_diagrams.md` để chèn vào SAD/README. PNG dùng slide, SVG dùng báo cáo hoặc in. ERD hiển thị cột trọng tâm, không đầy đủ mọi field/index. Dữ liệu và quan hệ lấy từ các `*DbContext.cs`, entities và migration/SQL trong ZIP. Chốt sơ đồ theo HEAD và schema runtime trước nộp.

## 18. Công việc cần hoàn tất (không tự thêm công nghệ)

- Triển khai patch Prometheus/Grafana theo rubric, kiểm tra scrape và rehearsal.
- Chốt FastAPI với giảng viên; bật OpenAPI cho REST APIs nếu yêu cầu, cân nhắc package support cần duyệt; không expose nội bộ public.
- Sửa README cũ, link tài liệu, dọn backup khỏi bản nộp; giữ backup an toàn ngoài repo; không commit `.env`.
- Xử lý GET reveal side effect và kiểm tra policy; không thay đổi nghiệp vụ trong tài liệu này.
- Chạy regression mới theo SHA và sửa lỗi; xác nhận VNPay Sandbox IPN, Jira webhook, SMTP, Google, Partner signed webhook thực sự chạy tại máy demo. Nếu không đạt, ghi rõ và dùng fallback rehearsal.
- Tài liệu đi kèm patch monitoring/OpenAPI, không tự deploy, không sửa dữ liệu, không chấm điểm thực tế; cần đối chiếu các diagram bằng `demo-db.sh schema` và test tại máy của nhóm.
