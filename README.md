<h1 align="center">Digital License Marketplace</h1>

<p align="center">
  <em>Một lần thanh toán. Sáu dịch vụ tách biệt. Mã bản quyền mã hóa giao ngay, không bán trùng.</em>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/.NET-10.0-111111?style=flat-square" alt=".NET 10">
  <img src="https://img.shields.io/badge/React-19%20%2B%20Vite-111111?style=flat-square" alt="React 19 + Vite">
  <img src="https://img.shields.io/badge/PostgreSQL-16%20%C2%B7%206%20DBs-111111?style=flat-square" alt="PostgreSQL 16">
  <img src="https://img.shields.io/badge/RabbitMQ-Outbox-111111?style=flat-square" alt="RabbitMQ Outbox">
  <img src="https://img.shields.io/badge/Keycloak-26%20%C2%B7%20OIDC%20PKCE-111111?style=flat-square" alt="Keycloak 26">
  <img src="https://img.shields.io/badge/Docker-Compose%20v2-111111?style=flat-square" alt="Docker Compose">
</p>

<p align="center">
  <strong>6 microservices &middot; 6 isolated databases &middot; 36 gateway routes &middot; 57 EF migrations</strong><br>
  <strong>167 frontend &amp; unit assertions &middot; 50 offline contract checks &middot; 61/61 regression groups passed</strong><br>
  <sub>Đồ án Service-Oriented Architecture (SOA) — bán license game số theo nền tảng, phiên bản và khu vực. <a href="#numbers">Chi tiết</a>.</sub>
</p>

---

Bán key game tưởng chỉ là CRUD một chuỗi ký tự. Cho đến khi hai khách cùng mua chiếc key cuối, cổng thanh toán bắn IPN hai lần, hay một đơn đã mở xem key đòi hoàn tiền tự động.

**Digital License Marketplace (DLM)** giải trọn bài toán đó bằng kiến trúc hướng dịch vụ rõ ranh giới: mỗi nghiệp vụ giữ database riêng, mã bản quyền được mã hóa kèm fingerprint chống trùng tại Vault, còn luồng thanh toán — cấp phát — hoàn tiền — thông báo đi qua Transactional Outbox và RabbitMQ với idempotency ở từng consumer.

## Numbers

| Hạng mục | Kết quả đã xác minh | Ghi chú |
|---|---|---|
| Backend (.NET 10) | **6 services + Ocelot Gateway** | Build sạch `0 error`, `IgdbProvider.Tests` **7/7 PASS** |
| Database (PostgreSQL 16) | **6 DBs · 37 bảng · 57 EF migrations + 2 SQL** | Có sẵn 8 file SQL idempotent trong [`database/`](database/README.md) |
| API Gateway | **36 route patterns** | Khớp 100% source qua `final-docs.py --check` |
| Frontend (React 19 + Vite) | **16 unit + 151 extra assertions PASS** | Lazy-loaded routes, main bundle **299.6 kB** (gzip **94.9 kB**) |
| Offline contract suite | **50/50 PASS** | One-click, dashboard, final, release, refactor, docs inventory |
| Local regression (02–04/12) | **61/61 nhóm thực thi PASS** (58 full + 3 retry) | 6 nhóm runtime phụ thuộc ngoài ghi nhận `DEFERRED` trong [FINAL_ACCEPTANCE.md](docs/final/FINAL_ACCEPTANCE.md) |

**Không chạy theo số lượng tính năng thừa.** Ranh giới tin cậy (JWT/RBAC server-side, ownership, mã hóa key, khóa đồng thời, idempotency, chống CSV injection) không bao giờ bị cắt giảm.

## How it works

```mermaid
flowchart TD
    U[Browser / React + Vite] -->|OIDC PKCE| K[Keycloak 26]
    U -->|JWT / REST| G[Ocelot API Gateway]
    G --> C[Catalog]
    G --> O[Order]
    G --> P[Payment]
    G --> L[License Vault]
    G --> S[Support]
    O <--> R[RabbitMQ]
    P <--> R
    L <--> R
    R --> N[Notification Worker]
    C --> D1[(catalog_db)]
    O --> D2[(order_db)]
    P --> D3[(payment_db)]
    L --> D4[(license_db)]
    S --> D5[(support_db)]
    N --> D6[(notification_db)]
```

| Service | Database | Trách nhiệm |
|---|---|---|
| **Catalog** | `catalog_db` | Game, variant (platform/edition/region), metadata IGDB, giá tham khảo CheapShark, pricing, promotion, Wishlist |
| **Order** | `order_db` | Đơn hàng, snapshot giá/chính sách, pre-order, fulfillment, điều phối refund saga |
| **Payment** | `payment_db` | Ví nội bộ (ledger), thanh toán, VNPay IPN, hoàn tiền |
| **License Vault** | `license_db` | Kho key mã hóa, nhập lô CSV/TXT, cấp phát/đổi key, serial công khai, biến động kho |
| **Support** | `support_db` | Phiếu hỗ trợ, quy trình đổi key/hoàn tiền, đồng bộ 2 chiều Jira (tùy chọn) |
| **Notification** | `notification_db` | Worker đọc RabbitMQ, lưu lịch sử thông báo và gửi SMTP (mặc định tắt) |
| **Gateway / Keycloak** | `kc_data` | Routing Ocelot và định danh OIDC/RBAC cho realm `marketplace` |

- **Đồng bộ & bất đồng bộ rạch ròi:** REST cho truy vấn/xác thực trực tiếp; Outbox + RabbitMQ cho thanh toán, cấp key, hoàn tiền và thông báo (at-least-once + consumer idempotent).
- **Cách ly sở hữu dữ liệu:** không join hay khóa ngoại vật lý xuyên DB; Order chụp snapshot giá/chính sách tại lúc mua.
- **Không suy đoán activation ngoài:** serial công khai tách biệt với activation key bí mật; `managed activation` chỉ là chế độ demo tách riêng.

## Roles

| Role | Phạm vi nghiệp vụ |
|---|---|
| `customer` | Duyệt catalog, Wishlist & thông báo giảm giá trong app, mua hàng, ví/VNPay, mở xem key, tạo phiếu hỗ trợ |
| `catalog_manager` | Quản lý sản phẩm, phiên bản, giá, lịch mở bán và cấu hình pre-order |
| `license_coordinator` | Nhập kho theo lô, quản lý nhà cung cấp, theo dõi biến động kho, cấp/đổi key |
| `transaction_auditor` | Kiểm toán giao dịch, ví, hoàn tiền, dashboard nghiệp vụ và xuất CSV theo bộ lọc |
| `promotion_manager` | Tạo/lên lịch/dừng chiến dịch khuyến mãi, voucher và giới hạn quota |
| `admin` | Quản trị theo quyền được cấu hình trong realm `marketplace` |

Quyền thực tế được áp ở tầng API và ownership policy, không chỉ ẩn trên giao diện. Phạm vi đồ án không gồm Partner API, Best Seller, gifting, loyalty hay review xác thực.

## Install

Yêu cầu: **Docker Engine + Compose v2**, **Node.js 24 hoặc 26**, **Python 3**, **Bash**, **curl**, **OpenSSL** (không chạy installer bằng `sudo`).

**Cài mới trên máy/VM hoặc Codespaces sạch (một lệnh):**

```bash
git clone https://github.com/LeKhang191/digital-license-marketplace.git
cd digital-license-marketplace
bash scripts/one-click.sh --serve
```

Installer tự sinh `.env` và secrets ngẫu nhiên, dựng PostgreSQL/RabbitMQ/Keycloak, chạy migration 6 DB (và kiểm tra chạy lại idempotent), cấu hình realm/PKCE, build backend, test và build frontend rồi mở Vite. Nếu phát hiện `.env`, container/volume cũ hoặc cổng bận, installer tự dừng để bảo vệ dữ liệu.

**Khởi động lại stack đã cài:**

```bash
docker compose up -d --no-build
bash scripts/check-service-readiness.sh
cd frontend && npm run dev -- --host 127.0.0.1
```

Xong. Mở `http://localhost:5173`.

| Dịch vụ local | Địa chỉ |
|---|---|
| Frontend (React + Vite) | `http://localhost:5173` |
| API Gateway (Ocelot) | `http://localhost:8000` |
| Keycloak (OIDC/RBAC) | `http://localhost:8081` |
| RabbitMQ Management | `http://localhost:15672` |
| Prometheus (overlay monitoring) | `http://localhost:19090` |
| Grafana (overlay monitoring) | `http://localhost:13000` |

*Chạy kèm monitoring (tùy chọn):* `bash scripts/configure-monitoring-local.sh` rồi đặt `export COMPOSE_FILE=docker-compose.yml:docker-compose.monitoring.yml` trước `docker compose up -d --no-build`.

## Commands

| Lệnh | Tác dụng |
|---|---|
| `bash scripts/one-click.sh [--serve]` | Cài mới trọn bộ trên môi trường sạch (có guard chống ghi đè stack cũ) |
| `bash scripts/migrate.sh` | Chạy EF Core migrations + SQL scripts cho toàn bộ 6 DB |
| `bash scripts/check-service-readiness.sh` | Kiểm tra readiness của Gateway, 6 services và consumers |
| `bash scripts/dashboard.sh db-check` | Audit chỉ đọc 6 DB, bảng bắt buộc và toàn bộ migration IDs |
| `bash scripts/dashboard.sh [system\|db-tables\|db-counts\|schema\|export]` | Dashboard terminal chỉ đọc (Docker, RabbitMQ, số liệu nghiệp vụ, xuất TXT) |
| `bash scripts/demo-db.sh <recent\|order\|product\|ticket\|wallet>` | Tra cứu liên kết nghiệp vụ chỉ đọc (không xuất key bí mật/credentials) |
| `python3 scripts/final-docs.py --check` | Đối chiếu source với `API_ROUTES.md` và `MIGRATION_INDEX.md` |
| `DLM_FINAL_DEMO=1 bash scripts/test-final-suite.sh` | Chạy regression local trên stack demo tách biệt (giữ `SMTP_ENABLED=false`) |

**Kiểm tra offline nhanh (không cần Docker):**

```bash
python3 scripts/test-one-click-static.py
python3 scripts/test-dashboard-static.py
python3 scripts/test-final-static.py
python3 scripts/test-release-static.py
python3 scripts/test-refactor-static.py
python3 scripts/final-docs.py --check
bash scripts/test-frontend-extra.sh
(cd frontend && npm test && npm run build)
```

## Database

Toàn bộ schema PostgreSQL 16 đã được xuất sẵn dưới dạng SQL idempotent trong [`database/`](database/README.md) để dễ kiểm tra hoặc nạp trực tiếp mà không cần tự build migrator:

- `00_init_databases.sql` — khởi tạo 6 database nghiệp vụ
- `01_catalog_db.sql` · `02_order_db.sql` · `03_license_db.sql` · `04_payment_db.sql` — sinh từ 57 EF Core migrations
- `05_support_db.sql` · `06_notification_db.sql` — schema SQL trực tiếp
- `07_seed_demo_games.sql` — 3 game mẫu tùy chọn (tương thích đầy đủ khóa ngoại `product_families`)

Xem hướng dẫn nạp SQL và ERD chi tiết tại [`database/README.md`](database/README.md) và [`docs/final/MIGRATION_INDEX.md`](docs/final/MIGRATION_INDEX.md).

## Docs

| Nội dung | Tài liệu |
|---|---|
| Kiến trúc & ERD logic | [docs/final/SAD.md](docs/final/SAD.md) |
| Danh sách 36 API routes | [docs/final/API_ROUTES.md](docs/final/API_ROUTES.md) |
| Danh mục 57 migrations & 37 bảng | [docs/final/MIGRATION_INDEX.md](docs/final/MIGRATION_INDEX.md) |
| Nghiệm thu & giới hạn demo | [docs/final/FINAL_ACCEPTANCE.md](docs/final/FINAL_ACCEPTANCE.md) |
| Cài đặt One-click & Codespaces | [docs/ONE_CLICK_INSTALL.md](docs/ONE_CLICK_INSTALL.md) |
| Vận hành & tra cứu DB | [docs/DATABASE_OPERATIONS.md](docs/DATABASE_OPERATIONS.md) |
| Triển khai Homeserver / VPS | [docs/KHENSERVER_DEPLOYMENT_GUIDE.md](docs/KHENSERVER_DEPLOYMENT_GUIDE.md) |
| Tích hợp ngoài (Google, Jira, VNPay, SMTP) | [docs/EXTERNAL_INTEGRATIONS_GUIDE.md](docs/EXTERNAL_INTEGRATIONS_GUIDE.md) |

## FAQ

**Tại sao tách tới 6 database trên cùng một PostgreSQL?**
Để giữ ranh giới sở hữu theo dịch vụ: không có join hay khóa ngoại xuyên service, mỗi service nâng cấp schema độc lập. Dùng chung một PostgreSQL container là giới hạn có chủ đích cho môi trường đồ án local.

**Mã bản quyền được bảo vệ thế nào trong DB?**
Activation key được mã hóa trước khi lưu ở `license_db` bằng `LICENSE_ENCRYPTION_KEY`, kèm `LICENSE_FINGERPRINT_KEY` chống nhập trùng. Public API chỉ trả serial/trạng thái; thao tác reveal yêu cầu đúng chủ đơn và ghi nhận thời điểm xem.

**Vì sao đơn đã mở xem key không được hoàn tiền tự động?**
Khi key số đã lộ ra ngoài, hệ thống không thể thu hồi trên nền tảng thứ ba như Steam. Đơn đã reveal phải đi qua quy trình Support để kiểm tra, đổi key hoặc xử lý hoàn tiền có kiểm soát.

**Có cần cấu hình VNPay, IGDB, Jira hay Gmail SMTP để chạy local không?**
Không. Mặc định mọi tích hợp ngoài (SMTP, Jira, Kinguin) đều tắt; người dùng có thể cài xong bằng `one-click.sh`, nạp ví và mua hàng end-to-end hoàn toàn ở local.

**Làm sao tạo tài khoản staff/demo sau khi cài mới?**
Installer chủ động không tự seed mật khẩu mặc định. Tạo khách hàng mới qua trang đăng ký, hoặc chạy tương tác `bash scripts/configure-roles.sh` và `bash scripts/create-test-users.sh` trên môi trường demo.

**Hệ thống này đã sẵn sàng chạy production chưa?**
Chưa. Đây là đồ án SOA mức demo/nghiệm thu: Keycloak đang chạy `start-dev`, đơn máy chủ, chưa qua pentest độc lập; live VNPay IPN, HTTPS domain và recovery boot cần nghiệm thu riêng theo [KHENSERVER_DEPLOYMENT_GUIDE.md](docs/KHENSERVER_DEPLOYMENT_GUIDE.md).

## Project layout

```text
├── database/       # 8 file SQL đầy đủ cho 6 DB + seed mẫu + ERD
├── datasets/       # File CSV/TXT/SQL mẫu cho catalog & nhập lô key
├── docs/           # SAD, API_ROUTES, MIGRATION_INDEX, nghiệm thu & vận hành
├── frontend/       # React 19 + TypeScript + Vite SPA & unit tests
├── gateway/        # Ocelot API Gateway
├── infra/          # PostgreSQL init, Keycloak realm, Nginx, Prometheus/Grafana
├── scripts/        # One-click installer, migration, dashboard & test suites
├── services/       # 6 microservices ASP.NET Core (.NET 10)
└── shared/         # Contracts & shared security/messaging/metrics infrastructure
```

## License

Đồ án học phần **Service-Oriented Architecture (SOA)** — Khoa Công nghệ Thông tin, Trường Đại học Tôn Đức Thắng.
