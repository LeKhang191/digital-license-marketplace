# Software Architecture Document — Digital License Marketplace

**Baseline:** source_1.zip, 29/11/2026 + final monitoring/OpenAPI patch. This is a design description; see FINAL_ACCEPTANCE.md for runtime status and tests. Previous DLM_BaoVe diagrams 01–18 cover the core design; monitoring topology added in diagram 19 and runbook.

## Scope and requirements

Customer can browse catalog, checkout, pay via VNPay sandbox or DLM wallet, receive encrypted license and seek support/refund. Catalog Manager manages product/metadata; License Coordinator manages suppliers, batches, stock, replacement and defect support; Transaction Auditor handles payment/refund and assigned support. Partner API Client uses service capabilities through client credentials, separate partner wallet, idempotent order and signed callback. Support currently routes directly by category: L1 transfer/internal notes are out of implemented scope. Real Kinguin purchasing, real commercial settlement and production-grade availability are not claimed.

Core four functions: Catalog, Order, Payment, License Delivery. Supporting functions: Identity, search/cart, support, notification. External services: Twitch OAuth/IGDB metadata, VNPay sandbox, Google broker (when configured), Jira, Gmail SMTP, Kinguin mock. A separate partner store simulator consumes DLM APIs; it does not own DLM database. Use case diagram 01.

## Architecture decisions

| Decision | Rationale | Trade-off |
|---|---|---|
| ASP.NET Core + Ocelot | Existing .NET contracts, controllers, EF persistence; gateway exposes chosen upstream routes | Confirm .NET substitution for FastAPI with instructor; no framework migration |
| Catalog isolated | Product metadata and price lifecycle distinct from order snapshot and key inventory | Catalog↔Vault REST dependency for partner stock and product validation; avoid cascading failure, existing bounded timeout |
| Order orchestrator | Owns order transitions, fulfillment results and refund operations, not money or key plaintext | Distributed eventual consistency; intermediate states are expected |
| Payment separate | Owns transaction, callback verification, wallet ledger, refund records | IPN delay and reconciliation required; never trust browser redirect |
| License Vault separate | Secret material, encryption, deduplication, stock locks and replacement | Shared product IDs via contract; no cross-DB FK; not full reservation before payment |
| Support separate | Ticket lifecycle/Jira mapping independently managed | Direct routing, not implemented L1 workflow; Jira cannot alone approve refund |
| Notification worker | Asynchronous email/retries outside checkout latency | No business REST endpoint; SMTP configuration and verified email determine sends |
| Keycloak | OIDC, JWT, RBAC, Google broker, client credentials | Identity service dependency, embedded volume/start-dev for demo, not production HA |
| PostgreSQL logical DB per service | One instance saves homeserver resources while isolating ownership and schemas | Same app DB role and host; shared infrastructure failure and least-privilege limitation |
| RabbitMQ + transactional outbox | Persist business state and event in same DB transaction; retry and idempotent consumers | At-least-once delivery; no claim of exactly-once or distributed ACID |
| React browser cart | Cart does not need own service for demo; checkout revalidates server product/price | Storage local to browser/account; server is authoritative on payment/order |
| Tailscale Funnel + Nginx | Public HTTPS without router port exposure, static frontend | Single homeserver; availability depends on host/network/Funnel |
| Prometheus + Grafana | Rubric requires real service monitoring; dedicated internal 9091 listener, loopback dashboard | Process metrics reset on restart; no infra exporters/alerts in this patch |

## Service contracts and data

Use diagram 02/18 and six ERDs 03–08 plus 09 logical refs. 29 domain tables, 264 expected columns and 27 EF migration files at baseline; `schema-baseline.json` is machine-readable, `demo-schema-audit.py` checks runtime column types/nullability/PK and migration IDs. FK/unique indexes in same database, logical references across databases. Review runtime constraint output; no cross-service joins by service. `scripts/demo-db.sh` is read-only demonstration tooling, not application architecture. `API_ROUTES.md` records Gateway mapping; generated OpenAPI is downstream documentation, internal paths must not be publicly routed.

Synchronous REST for current product/stock, order eligibility, payment session and refund operations. Async exchange `marketplace.events` connects payment, order, allocation and notification. Payment succeeded → Order PAID → order.paid → Vault allocation → key.assigned/key.out_of_stock → Order COMPLETED or refund path; outbox retries and idempotency. Refund saga coordinates guards → payment wallet credit → license finalization → order status. See Sequence_diagrams.md and diagrams 10–17. Out-of-stock after payment is possible; auto-refund where eligible, not a promise of stock reservation.

## Security and quality attributes

JWT verified per protected service; Keycloak role and ownership checked server-side. Internal service auth and non-public routes; HMAC verification on VNPay/partner webhook; partner idempotency; AES-GCM encryption and HMAC fingerprint for keys; no plaintext in logs. Keep secrets outside Git and do not share real DB dumps. GET reveal remains a side-effect compatibility endpoint; disclose REST risk rather than silently changing contract before demo. Error schemas not uniform; timeouts and limited IGDB retry, not global circuit breaker. No production SLA claimed. Monitoring endpoint excludes payloads and IDs; metrics access restricted to backend network, SSH tunnel for dashboard. OpenAPI generated JSON private; no Swagger UI or custom auth schema annotations. Browser gets gateway routes only.

## Deployment & verification

HPP14 local test → Git commit/push → khenserver fast-forward → compose build + targeted recreate. PostgreSQL/RabbitMQ/Keycloak persistent volumes; Nginx static frontend, Tailscale public HTTPS; no reset volumes. Monitoring overlay additive, no schema migration for this patch. Backup before curation and migrations; review exact source/runtime schema. See FINAL_ACCEPTANCE.md for deployment, test sequence, data cleanup and limits. `Kich_ban_demo.md` for detailed live demonstration. Rubric points require evidence not code presence: use architecture/use case/ERD, actual HTTP/RabbitMQ, ownership and DB evidence, public demo, monitoring targets and graphs, test logs at same SHA.
