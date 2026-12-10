# Database — Digital License Marketplace (PostgreSQL 16)

6 cơ sở dữ liệu nghiệp vụ tách biệt theo đúng ranh giới microservice (Database-per-Service, không join/FK vật lý xuyên DB).

## Danh sách file SQL

| Thứ tự | File | Mục đích | Số bảng nghiệp vụ |
|---|---|---|---|
| 0 | [00_init_databases.sql](00_init_databases.sql) | Khởi tạo 6 database (`catalog_db`, `order_db`, `license_db`, `payment_db`, `support_db`, `notification_db`) | — |
| 1 | [01_catalog_db.sql](01_catalog_db.sql) | Schema idempotent sinh từ 17 EF Core migrations (`CatalogDbContext`) | 8 |
| 2 | [02_order_db.sql](02_order_db.sql) | Schema idempotent sinh từ 19 EF Core migrations (`OrderDbContext`) | 7 |
| 3 | [03_license_db.sql](03_license_db.sql) | Schema idempotent sinh từ 14 EF Core migrations (`LicenseDbContext`) | 12 |
| 4 | [04_payment_db.sql](04_payment_db.sql) | Schema idempotent sinh từ 7 EF Core migrations (`PaymentDbContext`) | 6 |
| 5 | [05_support_db.sql](05_support_db.sql) | Schema SQL cho `support_db` | 3 |
| 6 | [06_notification_db.sql](06_notification_db.sql) | Schema SQL cho `notification_db` | 1 |
| 7 | [07_seed_demo_games.sql](07_seed_demo_games.sql) | Dữ liệu mẫu tùy chọn: 3 game Steam giá demo kèm `product_families` | — |

Tổng cộng: **6 databases · 37 bảng nghiệp vụ · 57 EF migrations + 2 SQL scripts**.

## Cách nạp nhanh

**Cách 1 — Tự động qua Docker + EF Migrator (khuyến nghị khi chạy ứng dụng):**

```bash
bash scripts/migrate.sh
```

**Cách 2 — Nạp trực tiếp các file SQL vào PostgreSQL 16 (khi chỉ cần xem/dựng CSDL):**

```bash
# Tạo role app nếu dùng PostgreSQL cài ngoài Docker:
# psql -U postgres -c "CREATE ROLE app WITH LOGIN SUPERUSER PASSWORD 'your_password';"

psql -U app -d postgres        -v ON_ERROR_STOP=1 -f 00_init_databases.sql
psql -U app -d catalog_db      -v ON_ERROR_STOP=1 -f 01_catalog_db.sql
psql -U app -d order_db        -v ON_ERROR_STOP=1 -f 02_order_db.sql
psql -U app -d license_db      -v ON_ERROR_STOP=1 -f 03_license_db.sql
psql -U app -d payment_db      -v ON_ERROR_STOP=1 -f 04_payment_db.sql
psql -U app -d support_db      -v ON_ERROR_STOP=1 -f 05_support_db.sql
psql -U app -d notification_db -v ON_ERROR_STOP=1 -f 06_notification_db.sql

# (Tùy chọn) Nạp 3 game mẫu vào catalog_db:
psql -U app -d catalog_db      -v ON_ERROR_STOP=1 -f 07_seed_demo_games.sql
```

## Bảng theo từng database

| Database | Bảng nghiệp vụ |
|---|---|
| `catalog_db` | `products`, `product_families`, `product_price_history`, `product_catalog_history`, `promotion_drafts`, `promotion_draft_history`, `wishlist_items`, `wishlist_alerts` |
| `order_db` | `orders`, `order_items`, `refund_operations`, `fulfillment_results`, `outbox_messages`, `preorder_delivery_history`, `promotion_holds` |
| `license_db` | `license_keys`, `license_import_batches`, `suppliers`, `supplier_api_configurations`, `supplier_product_mappings`, `license_replacements`, `license_refund_guards`, `allocation_results`, `kinguin_mock_orders`, `inventory_history_start`, `inventory_movements`, `managed_activations` |
| `payment_db` | `payments`, `refunds`, `wallets`, `wallet_transactions`, `wallet_topups`, `outbox_messages` |
| `support_db` | `support_tickets`, `support_messages`, `support_external_links` |
| `notification_db` | `notification_messages` |

## ERD logic theo ownership

Các quan hệ cùng DB là khóa ngoại vật lý; các quan hệ xuyên DB (`logical_*_id`) là tham chiếu ID logic theo kiến trúc SOA.

```mermaid
erDiagram
    PRODUCT_FAMILIES ||--o{ PRODUCTS : groups
    PRODUCTS ||--o{ PRODUCT_PRICE_HISTORY : price_history
    PRODUCTS ||--o{ PRODUCT_CATALOG_HISTORY : catalog_history
    PRODUCTS ||--o{ WISHLIST_ITEMS : saved
    WISHLIST_ITEMS ||--o{ WISHLIST_ALERTS : alerts
    PROMOTION_DRAFTS ||--o{ PROMOTION_DRAFT_HISTORY : versions
    ORDERS ||--o{ ORDER_ITEMS : contains
    ORDERS ||--o{ PROMOTION_HOLDS : limits
    ORDERS ||--o{ PREORDER_DELIVERY_HISTORY : changes
    ORDERS ||--o{ REFUND_OPERATIONS : coordinates
    SUPPLIERS ||--o{ LICENSE_IMPORT_BATCHES : supplies
    LICENSE_IMPORT_BATCHES ||--o{ LICENSE_KEYS : imports
    LICENSE_KEYS ||--o| MANAGED_ACTIVATIONS : mock_state
    WALLETS ||--o{ WALLET_TRANSACTIONS : ledger
    PAYMENTS ||--o{ REFUNDS : refunds
    SUPPORT_TICKETS ||--o{ SUPPORT_MESSAGES : contains
    SUPPORT_TICKETS ||--o{ SUPPORT_EXTERNAL_LINKS : external_link
    PRODUCTS ||--o{ ORDER_ITEMS : logical_product_id
    PRODUCTS ||--o{ LICENSE_KEYS : logical_product_id
    ORDERS ||--o{ LICENSE_KEYS : logical_order_id
    ORDERS ||--o{ PAYMENTS : logical_order_id
    ORDERS ||--o{ NOTIFICATION_MESSAGES : logical_order_id
```

Chi tiết lịch sử migration: [MIGRATION_INDEX.md](../docs/final/MIGRATION_INDEX.md).
