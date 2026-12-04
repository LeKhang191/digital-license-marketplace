# Sequence diagrams — DLM (source_1.zip)

> **Tài liệu lịch sử trước Phase 4.** Không áp dụng phần Partner API đã loại bỏ, hoặc số bảng/migration cũ. Dùng [FINAL_HANDOVER](../FINAL_HANDOVER.md) và [SAD hiện hành](SAD.md) cho phạm vi Phase 5.

Các sơ đồ Mermaid dưới đây thể hiện luồng hiện có trong source, không phải xác nhận runtime. Xem `Kich_ban_demo.md` để biết bước kiểm chứng. Gateway được lược ở một số message để dễ đọc; API public đi qua Ocelot, nội bộ không đi qua public Gateway. Không có transaction/FK xuyên DB.

## 1. Login OIDC / PKCE

```mermaid
sequenceDiagram
    actor U as User / React
    participant K as Keycloak
    participant G as Google OAuth (optional)
    participant A as Ocelot
    participant S as API service
    U->>K: Authorization code + PKCE challenge S256
    alt Google broker configured
        K->>G: OAuth authorization
        G-->>K: Callback and identity
    else Username/password
        U->>K: Authenticate directly
    end
    K-->>U: Authorization code
    U->>K: Code + verifier
    K-->>U: Access JWT + refresh token
    U->>A: REST + Bearer JWT
    A->>S: Route request
    S->>S: Validate signature, issuer, role, ownership
    S-->>U: 200 or 401/403/404
```

## 2. IGDB import + inventory

```mermaid
sequenceDiagram
    actor C as Catalog Manager
    participant CAT as Catalog
    participant T as Twitch OAuth
    participant I as IGDB API
    participant CD as catalog_db
    actor L as License Coordinator
    participant V as License Vault
    participant LD as license_db
    C->>CAT: GET /api/catalog/steam-import/preview?app=...
    CAT->>T: client_credentials (if no cached token)
    T-->>CAT: Access token
    CAT->>I: POST external_games (Steam App ID)
    I-->>CAT: IGDB game ID
    CAT->>I: POST games
    I-->>CAT: Metadata and image IDs
    CAT-->>C: Preview; cache 10 min, no DB INSERT
    C->>CAT: POST /api/catalog/steam-import (app, price)
    CAT->>CD: INSERT products (IsActive=false)
    CAT-->>C: 201 + ProductId
    L->>V: Import CSV/TXT + supplier + product
    V->>CAT: Validate product exists
    V->>LD: Transaction: batch + AES-GCM keys + HMAC dedup
    V-->>L: Imported / duplicate / invalid
    C->>CAT: PUT product (IsActive=true)
    CAT->>CD: Update product
```

## 3. Checkout — Wallet hoặc VNPay Sandbox

```mermaid
sequenceDiagram
    actor C as Customer
    participant O as Order + order_db
    participant CAT as Catalog
    participant V as Vault + license_db
    participant P as Payment + payment_db
    participant N as VNPay Sandbox
    participant Q as RabbitMQ
    participant E as Notification + notification_db
    C->>O: POST /api/orders
    O->>CAT: Validate product / price
    O->>V: Check availability
    O->>O: PENDING + order_items
    alt Wallet
        C->>O: POST /orders/{id}/pay
        O->>P: Internal wallet payment
        P->>P: TX balance debit + ledger + SUCCEEDED + outbox
    else VNPay
        O->>P: Internal payment session
        P-->>C: Signed URL (via Order)
        C->>N: Sandbox payment
        N-->>C: Return URL (UX only)
        N->>P: IPN via public gateway
        P->>P: Verify signature/amount/ref; SUCCEEDED + outbox
    end
    P->>Q: payment.succeeded
    Q->>O: Consume
    O->>O: PAID + outbox
    O->>Q: order.paid
    Q->>V: Consume
    alt Stock sufficient
        V->>V: TX ASSIGNED + allocation_results
        V->>Q: key.assigned
        Q->>O: Validate customer/items
        O->>O: COMPLETED + fulfillment_results + outbox
        O->>Q: order.completed
        Q->>E: Consume and record email job
    else Terminal out of stock
        V->>V: OUT_OF_STOCK result
        V->>Q: key.out_of_stock
        Q->>O: Record result; create refund operation if eligible
    end
    C->>O: GET order status
```

## 4. Support / replacement / Jira

```mermaid
sequenceDiagram
    actor C as Customer
    participant S as Support + support_db
    participant O as Order
    participant V as Vault + license_db
    actor L as License Coordinator
    participant J as Jira
    C->>S: POST ticket INVALID_KEY + orderId + licenseId
    S->>O: Verify order / customer
    S->>V: Verify license ownership
    S->>S: OPEN; AssignedRole=license_coordinator
    L->>S: PATCH status IN_PROGRESS (claim)
    opt Escalation configured
        L->>S: POST escalate
        S->>J: Create external issue
        J-->>S: Issue key
        S->>S: Persist external link
        J-->>S: Webhook or sync external state
    end
    L->>V: POST /api/licenses/replacements/{ticketId}
    V->>S: Check replacement eligibility
    V->>V: Lock, disable old key, assign new, record replacement
    V-->>L: Result
    L->>S: Message / resolve via existing action
    C->>S: Read and close RESOLVED ticket
```

## 5. Refund saga (unrevealed case)

```mermaid
sequenceDiagram
    actor C as Customer
    actor A as Transaction Auditor
    participant S as Support
    participant O as Order + order_db
    participant V as Vault + license_db
    participant P as Payment + payment_db
    participant Q as RabbitMQ
    C->>S: Create REFUND_REQUEST (order not revealed)
    A->>S: Claim + approve refund
    S->>O: Internal support refund/unrevealed
    O->>O: REQUESTED operation
    O->>V: Prepare refund guard
    alt Eligible (not revealed)
        V->>V: PREPARED
        O->>O: REFUNDING
        O->>P: Internal wallet refund (request ID)
        P->>P: Credit wallet + refunds + ledger + outbox
        P-->>O: SUCCEEDED
        O->>V: Finalize refund
        V->>V: Return unrevealed key to AVAILABLE; FINALIZED
        O->>O: REFUNDED / operation COMPLETED
        O->>Q: order.refunded
        A->>S: Poll refund status; resolve ticket
    else Guard rejects
        V-->>O: Not eligible
        O->>O: Reject operation; no duplicate credit
    end
```

## 6. External Store Partner API

```mermaid
sequenceDiagram
    actor X as External Store mock CLI
    participant K as Keycloak
    participant C as Catalog
    participant O as Order + order_db
    participant P as Payment + payment_db
    participant V as Vault + license_db
    participant R as Partner webhook receiver
    X->>K: client_credentials
    K-->>X: JWT with partner_api and partner_id
    X->>C: GET /api/partner/v1/catalog/products
    C->>V: Availability
    X->>P: GET /api/partner/v1/wallet/balance
    X->>O: POST partner orders + Idempotency-Key
    alt Same key + same request
        O-->>X: Existing order (no second debit)
    else New request
        O->>O: partner_order_requests + order
        O->>P: Wallet payment
        P-->>O: Payment event via RabbitMQ
        O->>V: order.paid via RabbitMQ
        V-->>O: key.assigned via RabbitMQ
        O->>O: COMPLETED + enqueue webhook
        O->>R: Signed webhook (HMAC, timestamp, delivery ID)
        R-->>O: HTTP 2xx
        O->>O: Delivery status DELIVERED
    end
    X->>O: GET partner order
    alt Claim (records reveal)
        X->>V: POST licenses/claim
        V->>O: Verify completed owned order
        V-->>X: Keys (CLI redacts)
    else Separate unrevealed order
        X->>O: POST refund
        O->>P: Refund saga (see diagram 5)
    end
```
