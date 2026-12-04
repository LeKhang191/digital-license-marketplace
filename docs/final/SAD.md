# Software Architecture Document — Digital License Marketplace (Phase 5)

**Phạm vi:** đồ án SOA bán game key, không có Partner API/reseller. Tài liệu thiết kế theo source sau Phase 4 và các patch Phase 5. Xem `FINAL_ACCEPTANCE.md` và `../PHASE5_SCOPE.md` để phân biệt tính năng đã triển khai, test đã chạy và giới hạn demo. Không tuyên bố production-ready.

## 1. Kiến trúc và trách nhiệm

```mermaid
flowchart LR
    UI[React/Vite] -->|OIDC PKCE| KC[Keycloak]
    UI -->|JWT / REST| GW[Ocelot Gateway]
    GW --> CA[Catalog]
    GW --> OR[Order]
    GW --> PA[Payment]
    GW --> LV[License Vault]
    GW --> SU[Support]
    OR --> CA
    OR --> LV
    OR --> PA
    SU --> OR
    LV --> CA
    CA --> DB1[(catalog_db)]
    OR --> DB2[(order_db)]
    PA --> DB3[(payment_db)]
    LV --> DB4[(license_db)]
    SU --> DB5[(support_db)]
    PA <--> MQ[RabbitMQ]
    OR <--> MQ
    LV <--> MQ
    MQ --> NO[Notification Worker]
    NO --> DB6[(notification_db)]
    NO -->|optional SMTP| MAIL[Mail provider]
    PA <-->|public IPN / Sandbox| VNP[VNPay]
    CA --> IGDB[IGDB / CheapShark]
    SU --> JIRA[Jira optional]
    MON[Prometheus / Grafana] -. private metrics .-> GW
    MON -. private metrics .-> CA
    MON -. private metrics .-> OR
    MON -. private metrics .-> PA
    MON -. private metrics .-> LV
    MON -. private metrics .-> SU
    MON -. private metrics .-> NO
```

- ASP.NET Core/.NET 10 + EF Core, PostgreSQL 16, RabbitMQ, Keycloak 26, Ocelot, React/Vite. Notification là worker, không phải public REST API; Gateway/Keycloak không phải hai business microservice bổ sung.
- 6 DB nghiệp vụ trên cùng PostgreSQL instance: cách ly ownership bằng DB/service, không join/FK xuyên DB. Shared infrastructure và tài khoản DB là giới hạn của demo.
- REST cho truy vấn/điều phối đồng bộ; outbox + RabbitMQ cho luồng thanh toán, cấp key, hoàn tiền, thông báo. Delivery at-least-once, idempotency ở consumer, không tuyên bố distributed ACID/exactly-once.
- Keycloak giữ identity, role và Google broker nếu cấu hình. Secret key được mã hóa tại Vault, fingerprint chống trùng, serial không phải secret hay căn cứ cấp quyền.
- Catalog giữ giá tham khảo, quy tắc giá, metadata, variant, lịch mở bán, quốc gia, promotion và Wishlist/price alert. Order snapshot chính sách/giá để không lệ thuộc giá thay đổi sau mua.
- Prometheus/Grafana là overlay private, 7 process targets (Gateway + 6 services), counters reset khi restart; không có exporter CPU/RAM/Postgres riêng hay SLA.

## 2. ERD logic theo ownership

Sơ đồ dưới đây rút gọn các bảng chính, không phải danh sách toàn bộ cột hay FK vật lý. Các mũi tên xuyên DB là tham chiếu ID logic, không có ràng buộc PostgreSQL xuyên DB. Danh sách bảng tối thiểu và migration đầy đủ theo source: `MIGRATION_INDEX.md`.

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

Wishlist lưu CustomerId theo JWT `sub`, ProductId, LastPrice; unique customer/product. WishlistAlert lưu OldPrice/NewPrice, CreatedAtUtc và ReadAtUtc. Price drop worker ghi nhận giá công khai, không đọc voucher bí mật; cập nhật quan sát và alert trong transaction. Thông báo này là in-app, không đi qua SMTP.

## 3. Luồng nghiệp vụ chính

```mermaid
sequenceDiagram
    actor C as Customer
    participant O as Order
    participant P as Payment
    participant Q as RabbitMQ
    participant L as License Vault
    participant N as Notification
    C->>O: Create order / expected total
    O->>O: Validate catalog, price, stock, policy; snapshot
    C->>O: Pay wallet
    O->>P: Internal payment request
    P->>P: Ledger debit + payment + outbox
    P->>Q: Payment succeeded
    Q->>O: Event (idempotent)
    O->>Q: OrderPaid
    Q->>L: Allocate encrypted keys
    L->>Q: Assigned / out of stock
    Q->>O: Fulfillment result
    O->>Q: Completed / refund events
    Q->>N: Persist message, optional SMTP
    C->>L: Owned license reveal via Gateway
```

Pre-order lưu snapshot giá và giao hàng, giữ quota/key theo feature flags, có hủy/đợi kho/refund và lịch sử giao. Không bật pre-order VNPay. Promotion có scope/exclusion, giới hạn/voucher, snapshot checkout, cap atomic; capped promotion chỉ Wallet, không stack mặc định. Refund saga phối hợp guard, wallet credit, hoàn tất key; key đã reveal không được refund tự động như key chưa reveal. Key lỗi đi qua support/replacement/refund policy.

## 4. Bảo mật, hiệu năng, giới hạn

Server-side JWT/role/ownership; private internal endpoints; key encryption/fingerprint; idempotent payment/refund/event; signature VNPay; CSV formula injection; no-store cho dữ liệu riêng tư. Không gửi credential/key/DB dump trong log chia sẻ. Không claim audit độc lập hoặc pentest toàn diện. Local demo flags mặc định tắt; Keycloak start-dev, single host và snapshot recovery là các giới hạn. Frontend lazy loading chia bundle theo trang, các truy vấn/exports có phân trang. CSV tối đa 100.000 dòng, phát hiện thay đổi ID/count nhưng không cung cấp snapshot ACID xuyên trang.

Chi tiết API: `API_ROUTES.md` (sinh từ Gateway). Tài liệu lịch sử, sơ đồ cũ và schema-baseline trước Phase 4 không được dùng làm căn cứ trạng thái hiện tại. Xem `../FINAL_HANDOVER.md` để demo theo role, vận hành, recovery và nghiệm thu.
