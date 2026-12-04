# Digital License Marketplace (DLM)

Đồ án Service-Oriented Architecture (SOA) — hệ thống bán license game số theo nền tảng, phiên bản và khu vực. Hệ thống quản lý kho key, đơn hàng, ví, thanh toán, khuyến mãi, hỗ trợ và thông báo theo ranh giới dịch vụ. Metadata game mới lấy từ IGDB; CheapShark cung cấp giá tham khảo, không phải nguồn key hay giá bán bắt buộc.

## Mục lục

- [Kiến trúc và công nghệ](#kiến-trúc-và-công-nghệ)
- [Chức năng và phân quyền](#chức-năng-và-phân-quyền)
- [Cài đặt mới bằng One-click](#cài-đặt-mới-bằng-one-click)
- [Vận hành local](#vận-hành-local)
- [Database và dashboard](#database-và-dashboard)
- [Kiểm thử và nghiệm thu](#kiểm-thử-và-nghiệm-thu)
- [Triển khai homeserver](#triển-khai-homeserver)
- [Backup và bảo mật](#backup-và-bảo-mật)
- [Tài liệu](#tài-liệu)

## Kiến trúc và công nghệ

```mermaid
flowchart TD
    U[Browser / React + Vite] --> G[Ocelot API Gateway]
    U --> K[Keycloak / OIDC]
    G --> C[Catalog]
    G --> O[Order]
    G --> P[Payment]
    G --> L[License Vault]
    G --> S[Support]
    O <--> R[RabbitMQ]
    P <--> R
    L <--> R
    R --> N[Notification]
    C --> D1[(catalog_db)]
    O --> D2[(order_db)]
    P --> D3[(payment_db)]
    L --> D4[(license_db)]
    S --> D5[(support_db)]
    N --> D6[(notification_db)]
```

Sơ đồ logic rút gọn, không phải danh sách đầy đủ các lời gọi nội bộ. REST xử lý request/response; RabbitMQ hỗ trợ các luồng bất đồng bộ, outbox và retry. PostgreSQL 16 chứa các database nghiệp vụ riêng. Backend ASP.NET Core .NET 10, frontend React/TypeScript/Vite, Keycloak OIDC/RBAC, Docker Compose; Prometheus/Grafana là overlay tùy chọn.

| Service | Database | Trách nhiệm |
|---|---|---|
| Catalog | `catalog_db` | Game, variant, metadata, pricing, promotion, Wishlist |
| Order | `order_db` | Đơn hàng, pre-order, fulfillment, điều phối refund |
| Payment | `payment_db` | Ví, thanh toán, VNPay, hoàn tiền |
| License Vault | `license_db` | Kho key mã hóa, nhập kho, cấp/đổi key, serial |
| Support | `support_db` | Yêu cầu hỗ trợ và Jira |
| Notification | `notification_db` | Worker RabbitMQ và SMTP đơn hàng |
| Keycloak | `kc_data` (volume) | Identity, realm marketplace, RBAC |
| Gateway | — | Routing Ocelot |

## Chức năng và phân quyền

| Role | Nghiệp vụ chính |
|---|---|
| `customer` | Duyệt game, Wishlist, đặt mua, thanh toán, nhận key, hỗ trợ |
| `catalog_manager` | Quản lý danh mục, phiên bản, giá, lịch mở bán và pre-order |
| `license_coordinator` | Nhập kho, quản lý license và xử lý yêu cầu liên quan key |
| `transaction_auditor` | Kiểm tra giao dịch, ví, hoàn tiền và báo cáo |
| `promotion_manager` | Quản lý chiến dịch, phạm vi áp dụng, voucher và giới hạn |
| `admin` | Quản trị theo quyền được cấu hình trong realm |

Quyền chi tiết do API và ownership policy quyết định, không chỉ do giao diện. Xem [SAD](docs/final/SAD.md) và [API routes](docs/final/API_ROUTES.md).

Phạm vi hiện hành: catalog đa nền tảng/edition, tồn kho, bảo hành, hướng dẫn redeem, pre-order, khuyến mãi, Wishlist đồng bộ server và thông báo giảm giá trong ứng dụng, CSV theo bộ lọc, dashboard nghiệp vụ. Activation thực tế của key bên ngoài không được suy diễn từ việc cấp hoặc reveal key; managed activation chỉ là demo riêng. Voucher/chiến dịch giới hạn có ràng buộc Wallet; VAT là snapshot demo, không phải hóa đơn pháp lý. Partner API, Best Seller, gifting, loyalty, review xác thực, báo cáo hiệu quả chiến dịch và báo cáo nhà cung cấp không thuộc phạm vi nghiệm thu.

## Cài đặt mới bằng One-click

Yêu cầu Docker Engine + Compose v2, Node.js 24 hoặc 26, npm, Bash, Python 3, curl, OpenSSL và mạng để tải image/dependencies. User có quyền Docker; không chạy installer bằng sudo. Dùng máy/VM hoặc Codespace sạch, không dùng trên stack hiện tại.

```bash
git clone -b refactor/license-vault https://github.com/LeKhang191/digital-license-marketplace.git
cd digital-license-marketplace
bash -o pipefail -c 'bash scripts/one-click.sh 2>&1 | tee oneclick.txt'
```

Installer sinh secrets, build/migrate backend, kiểm tra readiness, cấu hình realm/PKCE, cài dependencies, test/build frontend và kiểm tra migration chạy lại. `--serve` là lựa chọn chạy Vite foreground sau cài. Không tự seed key, ví hoặc tài khoản demo. Nếu phát hiện `.env`, container/volume cũ hoặc port bận, installer dừng; không xóa dữ liệu để vượt guard. Xem [One-click chi tiết](docs/ONE_CLICK_INSTALL.md).

Sau khi cài thành công:

```bash
cd frontend
npm run dev -- --host 127.0.0.1
```

Codespaces: tạo Codespace từ branch đã cập nhật, dùng cùng installer, chạy Vite với `--host 0.0.0.0`. Forward 5173 và 8081 ở chế độ private, 8000 chỉ khi cần API trực tiếp. Kiểm tra login/logout, callback và refresh token trên trình duyệt. Không public database, broker, metrics hoặc admin port. Fresh install và OAuth Codespaces vẫn cần nghiệm thu runtime.

## Vận hành local

Từ root repo đã cài, giữ nguyên `.env` và volume. Arch Linux có thể cần `sudo systemctl start docker`.

```bash
docker compose up -d --no-build
docker compose ps -a
bash scripts/check-service-readiness.sh
```

Nếu dùng monitoring, dùng nhất quán overlay trong các lệnh vận hành thay vì lệnh base ở trên:

```bash
bash scripts/configure-monitoring-local.sh
export COMPOSE_FILE=docker-compose.yml:docker-compose.monitoring.yml
docker compose up -d --no-build
docker compose ps -a
bash scripts/check-service-readiness.sh
```

| Endpoint local mặc định | Địa chỉ |
|---|---|
| Frontend | http://localhost:5173 |
| Gateway | http://localhost:8000 |
| Keycloak | http://localhost:8081 |
| RabbitMQ management | http://localhost:15672 |
| Prometheus (overlay) | http://localhost:19090 |
| Grafana (overlay) | http://localhost:13000 |

Khởi động frontend trong terminal riêng. PostgreSQL và metrics nội bộ không public. Keycloak đang dùng dev mode local; không dùng nguyên cấu hình này cho production. Admin credential và Grafana password lấy từ `.env` riêng, không in ra log. Staff/demo accounts: xem `scripts/configure-roles.sh`, `scripts/create-test-users.sh` và chạy tương tác trên môi trường demo.

SMTP Notification mặc định tắt (`SMTP_ENABLED=false`); Keycloak email độc lập. Jira/Kinguin và các feature flags cần xác nhận trước khi bật. Không chạy demo fixtures trên dữ liệu thật.

## Database và dashboard

Dashboard terminal chỉ đọc: `bash scripts/dashboard.sh`. Hỗ trợ Docker, RabbitMQ, schema, catalog, license, đơn hàng, ví, hỗ trợ và các mục Phase 5. Dùng `--help` để xem danh sách. Ví dụ xuất log kiểm tra về ngay root project:

```bash
bash -o pipefail -c 'bash scripts/dashboard.sh db-check 2>&1 | tee db-check.txt'
```

`db-check` đối chiếu bảng nghiệp vụ bắt buộc, EF migration IDs từ source và cột Notification Detail; trả exit khác 0 nếu thiếu hoặc không truy vấn được. Các bảng ngoài danh sách cần review, không tự xóa. Không phải audit toàn bộ constraints/columns.

| Command (sau `bash scripts/dashboard.sh`) | Ý nghĩa |
|---|---|
| `system` | Container, queue, tổng quan DB và kiểm tra schema |
| `db-tables` / `db-counts` / `schema` | Bảng thực tế / đếm chính xác / cột và ràng buộc |
| `wishlist` | Tổng Wishlist và alerts chưa đọc |
| `promotions` | Trạng thái chiến dịch, số quota holds (không phải báo cáo hiệu quả) |
| `preorders` | Đơn đặt trước theo trạng thái, lịch thay đổi giao hàng |
| `inventory-history` | Biến động kho theo loại |
| `managed-activation` | Tổng hợp activation demo, không phải telemetry nền tảng thật |
| `export` | Báo cáo TXT riêng trong `reports/` |

`db-counts` có thể tốn tài nguyên khi bảng lớn; không chạy liên tục trên server. `python3 scripts/demo-schema-audit.py` là audit baseline cũ về kiểu cột/PK, không thay thế kiểm tra migration hiện hành. `bash scripts/demo-db.sh order UUID` tra liên kết một đơn; xem `demo-db.sh` để biết product/ticket/wallet/recent/jira/notifications/schema. Chỉ dùng với ID được phép truy cập, không chia sẻ báo cáo chưa che dữ liệu vận hành. Xem [Database operations](docs/DATABASE_OPERATIONS.md).

## Kiểm thử và nghiệm thu

```bash
python3 scripts/test-one-click-static.py
python3 scripts/test-dashboard-static.py
python3 scripts/test-final-static.py
python3 scripts/test-release-static.py
bash scripts/test-frontend-extra.sh
(cd frontend && npm ci && npm test && npm run build)
python3 scripts/final-docs.py --check
```

Runtime: `bash scripts/demo-regression.sh --list` liệt kê suite; `DLM_FINAL_DEMO=1 bash scripts/test-final-suite.sh` chỉ dành cho stack demo riêng, có tạo fixture, restart, backup và scale. Giữ SMTP tắt; không dùng trên server thật. `scripts/test-final-retry.sh` dành cho ba nhóm retry của lần nghiệm thu trước, không thay thế full regression.

Bằng chứng trước bản cập nhật README: 58 nhóm PASS trong full run, 3 nhóm retry PASS, tổng 61/61 nhóm đã thực thi qua hai lần chạy; 6 nhóm deferred. Không coi là một full run sạch hoặc chứng nhận production. VNPay synthetic đã test; live IPN homeserver, Jira live, SMTP inbox/Keycloak, legacy fault hook, browser/fresh install/Codespaces và boot toàn stack từ backup vẫn có giới hạn riêng. Xem [Final acceptance](docs/final/FINAL_ACCEPTANCE.md).

## Triển khai homeserver

GitHub là nguồn source; Tailscale/SSH quản trị riêng, không tự cung cấp public URL cho VNPay. Máy local commit/push; server clone lần đầu hoặc `git pull --ff-only` khi cập nhật. Kiểm tra branch và working tree server trước pull; không ghi đè thay đổi của thành viên khác. Không commit `.env`, private SSH keys, backup hoặc key thật.

```bash
# Trên máy local
git status --short
git push origin refactor/license-vault
# Trên server, trong checkout được quản trị viên xác nhận
git status --short
git branch --show-current
git pull --ff-only origin refactor/license-vault
```

Pull không cập nhật container đang chạy. Backup, kiểm tra migration và build/recreate với đúng overlay triển khai sau khi thống nhất downtime. Không chạy installer local trên server có dữ liệu; chọn VPS hoặc Tailscale overlay theo [Homeserver guide](docs/KHENSERVER_DEPLOYMENT_GUIDE.md). Domain, HTTPS, Keycloak issuer/redirect và VNPay public IPN `/api/orders/vnpay-ipn` cần nghiệm thu từ ngoài mạng. Không tự mở Funnel/port hoặc thay firewall.

## Chính sách nghiệp vụ chính

- Game được bán theo phiên bản, nền tảng và khu vực; điều kiện kích hoạt và bảo hành được lưu theo đơn. Serial công khai khác với activation key bí mật. Activation do nền tảng quản lý không được suy đoán; chế độ managed activation chỉ là demo khi bật rõ ràng.
- Wallet, hoàn tiền, cấp và đổi key giữ cơ chế idempotence, ownership và khóa giao dịch hiện có. VNPay live cần public IPN; kiểm thử synthetic không phải giao dịch thật.
- Promotion không cộng dồn mặc định; giá được xác nhận phía server khi checkout. Voucher/quota giới hạn dùng Wallet theo phạm vi hiện tại. VAT là snapshot minh họa, không phải hóa đơn thuế pháp lý.
- Pre-order giao khi đủ điều kiện, xử lý chờ kho và hủy/hoàn theo trạng thái hiện có; bảo hành bắt đầu khi giao đối với pre-order. Wishlist theo tài khoản, thông báo giảm giá công khai trong ứng dụng, không gửi mail giảm giá.
- Best Seller, báo cáo nhà cung cấp/hiệu quả chiến dịch, review, gifting, loyalty và Partner API nằm ngoài phạm vi.

## Đo hiệu năng và vận hành sau refactor

`python3 scripts/refactor-baseline.py` thu thập tài nguyên container, API công khai và thống kê DB không chứa nội dung bản ghi. Chạy trước/sau với cùng overlay, dữ liệu và tải. `python3 scripts/test-refactor-static.py` kiểm tra các hợp đồng tối ưu offline. Cấu hình Docker giữ giới hạn log 10 MB × 3 file/container; không tự động prune cache hoặc volume. Không áp RAM/CPU cap cứng, thay đổi index hay giới hạn connection pool khi chưa đo tải thực tế. Đối chiếu báo cáo tổng giao dịch sau thay đổi aggregate và kiểm thử checkout trước deploy.

## Backup và bảo mật

- Không `docker compose down -v` hoặc prune volumes để sửa lỗi. Không chạy migration trước khi có backup và kế hoạch recovery.
- `scripts/release-backup.sh` và `scripts/final-volume-backup.sh` thuộc quy trình demo/recovery; đọc guard trước khi chạy, có thể dừng service. Giữ backup ngoài Git, bảo vệ encryption key và `.env` riêng. Restore thử sang DB/volume tạm không đồng nghĩa đã boot thành công stack khôi phục.
- Game key mã hóa; không xuất key, fingerprint, token, SMTP password, payload nhạy cảm hoặc credentials từ DB. Không bật SMTP khi chạy regression.
- Khi lỗi: kiểm tra `docker compose ps -a`, log service có liên quan, readiness, `db-check` và đúng Compose overlay; che bí mật trước chia sẻ.

## Tài liệu

| Nội dung | Tài liệu |
|---|---|
| Cài đặt | [One-click](docs/ONE_CLICK_INSTALL.md) |
| Kiến trúc / ERD logic | [SAD](docs/final/SAD.md) |
| API / migration | [API routes](docs/final/API_ROUTES.md), [Migration index](docs/final/MIGRATION_INDEX.md) |
| Database / vận hành | [Database operations](docs/DATABASE_OPERATIONS.md) |
| Demo | [Final acceptance](docs/final/FINAL_ACCEPTANCE.md), [SAD](docs/final/SAD.md) |
| Release / nghiệm thu | [Final acceptance](docs/final/FINAL_ACCEPTANCE.md) |
| Homeserver | [Deployment guide](docs/KHENSERVER_DEPLOYMENT_GUIDE.md) |

API và migration inventory: `python3 scripts/final-docs.py --write`. Các tài liệu lịch sử không phải hướng dẫn bật lại Partner API.
