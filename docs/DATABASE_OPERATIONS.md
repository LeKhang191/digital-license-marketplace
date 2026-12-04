# Database operations — DLM

Tất cả lệnh dưới đây chạy từ root checkout đã cài. Không dùng `sudo` với dashboard. Nếu stack dùng overlay, đặt `COMPOSE_FILE` và nếu cần `COMPOSE_PROJECT_NAME` đúng với deployment; ví dụ local monitoring:

```bash
export COMPOSE_FILE=docker-compose.yml:docker-compose.monitoring.yml
bash scripts/dashboard.sh
```

## Kiểm tra chung

```bash
bash -o pipefail -c 'bash scripts/dashboard.sh db-check 2>&1 | tee db-check.txt'
```

Kiểm tra sáu DB nghiệp vụ, các bảng tối thiểu trong `scripts/final-docs.py`, tất cả migration IDs EF tìm thấy trong source, và cột `notification_messages.Detail`. `[FAIL]` thiếu bảng/migration, `[BLOCKED]` query không chạy được, `[REVIEW]` bảng thêm ngoài danh sách. Exit khác 0 khi lỗi hoặc blocked. Không tự chạy migration hoặc xóa bảng. Keycloak volume và RabbitMQ không phải DB nghiệp vụ trong audit này. Danh sách tối thiểu không phải schema exhaustive; `demo-schema-audit.py` dùng baseline cũ và kiểm tra cột/PK của baseline đó.

## Lệnh kiểm tra dữ liệu

```bash
bash scripts/dashboard.sh --help
bash scripts/dashboard.sh system
bash scripts/dashboard.sh db-tables
bash scripts/dashboard.sh db-counts
bash scripts/dashboard.sh schema
bash scripts/dashboard.sh wishlist
bash scripts/dashboard.sh promotions
bash scripts/dashboard.sh preorders
bash scripts/dashboard.sh inventory-history
bash scripts/dashboard.sh managed-activation
bash scripts/dashboard.sh export
```

`system` không đếm toàn bộ bảng để tránh full scan không cần thiết. `db-counts` chạy riêng khi cần số lượng chính xác. `export` ghi báo cáo vào thư mục `reports/`, có thể bao gồm ID nghiệp vụ, giá, trạng thái, cấu hình không bí mật; không upload chưa rà soát. Các mục mới chỉ hiển thị số lượng/tình trạng, không hiển thị customer ID, device/event payload hoặc voucher code. Promotion holds là số bản ghi giữ quota, không phải số giao dịch đã thanh toán.

## Tra cứu theo nghiệp vụ

```bash
bash scripts/demo-db.sh recent
bash scripts/demo-db.sh notifications
bash scripts/demo-db.sh jira
# Thay UUID/CUSTOMER_ID bằng ID được phép kiểm tra:
bash scripts/demo-db.sh product UUID
bash scripts/demo-db.sh order UUID
bash scripts/demo-db.sh ticket UUID
bash scripts/demo-db.sh wallet CUSTOMER_ID
```

Không xuất dữ liệu key mã hóa/plaintext, fingerprint, password, email, payload hoặc LastError tự do trong demo-db. Các ID và metadata vẫn có thể nhạy cảm. Query sử dụng PGOPTIONS read-only, statement timeout 15 giây; PostgreSQL role hiện hành là app. Đây là công cụ quản trị local, không phải endpoint public hoặc cơ chế authorization thay thế API. Không chạy `SELECT *` trên bảng bí mật.

## Khi gặp lỗi

Kiểm tra `docker compose ps -a` với đúng overlay, PostgreSQL healthy, và quyền Docker. Nếu thiếu migration, đọc [Database migrations](final/MIGRATION_INDEX.md) rồi backup trước khi nâng cấp theo quy trình. Không xóa volume hoặc chỉnh tay dữ liệu để làm audit PASS. Runtime DB mới cần xác nhận riêng; static tests không kiểm chứng dữ liệu thực tế.
