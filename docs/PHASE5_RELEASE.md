# Phase 5 — Release technical batch (local demo)

Baseline: Phase 5 storefront/reporting fixes, full CSV pagination and Wishlist server with in-app price drop alerts. No new service, package or schema migration in this batch. The final acceptance/documentation batch remains separate. Features removed from scope in `PHASE5_SCOPE.md` remain excluded.

## Execute on isolated local demo only

```bash
bash scripts/configure-monitoring-local.sh # optional: initialize missing Grafana password
DLM_RELEASE_DEMO=1 bash scripts/test-release-suite.sh
```

Creates test orders and fake Wallet credits/keys, restarts services, creates and drops scratch restore databases, temporarily disables order SMTP and toggles promotion pricing for scoped tests. Do not run on homeserver/public deployment or with concurrent actual customer traffic. Back up private config first. `.env` is not changed by the suite. Original runtime SMTP/pricing flags are restored on exit; if cleanup fails, restore them manually. Monitoring overlay stays enabled when configured. Exit 1 = failing test; exit 2 = blocked check, not all pass. Inspect per-suite output. Full regression with separate mock/fault profiles is still required in the final batch.

## Technical changes and tests

- Read-only release RBAC, malformed token, internal route and private cache tests; not a full penetration test. Hidden Wishlist alerts cannot be marked read via known ID; staff campaign responses are not cacheable; tests added. Wishlist price reads project only required pricing fields.
- Prometheus business counters are predefined with zero values; labels are allowlisted, no identity or payload labels. Wishlist price drops counted only after DB commit; Wallet and license counters tested for one successful transaction + payment retries. These are process-local operational counters; restarts and crashes can lose samples, not authoritative financial totals. Monitoring/OpenAPI/Grafana smoke uses the existing private overlay. Set `GRAFANA_ADMIN_PASSWORD` privately in `.env` before running; no public 9091/19090/13000 ports.
- Scoped public campaign price drop, voucher exclusion, restart and repeat alerts tested with local demo records. In-app notifications remain in Catalog, not email.
- Installer verifies required CLI and waits for local gateway/catalog/license/Keycloak/notification readiness instead of declaring success at container creation. Codespaces Node 24 matches README/test scripts; RabbitMQ and Jira ports are not automatically forwarded; frontend `.env.local` initializes public Keycloak URL while preserving custom values. Actual fresh install and Codespaces browser OAuth flow require separate environment and evidence.
- No runtime result assumed from source review. `npm test`, helper assertions, SMTP diagnostics redaction tests, Codespaces config generation tests and build included.

## VNPay — homeserver owner (deferred live integration)

`VNPAY_RETURN_URL` is the browser redirect; the public IPN is the server-to-server confirmation. The local default Return URL is `http://localhost:5173/payment/result`. Do not claim public IPN can reach localhost. No payment flow, credentials, public URLs or provider mode are changed in this patch. Friend configures reachable HTTPS frontend and `/api/orders/vnpay-ipn` on deployment, correct merchant/hash secret, provider IPN registration; test Sandbox success, cancel, invalid signature, duplicate callback, amount mismatch and wallet reconciliation. Existing synthetic VNPay scripts need explicit TEST0001 and matching local runtime credentials; run in separate demo setup if desired, not with real merchant. Live Sandbox remains DEFERRED until evidence.

## SMTP — separate from VNPay

There are two independent integrations:

1. Keycloak realm SMTP for verification and password reset (`scripts/configure-auth.sh`). Keycloak admin console > Realm settings > Email > Test connection; verify recipient inbox. Do not share admin credentials or SMTP configuration screenshots containing secrets.
2. Notification Service consumes RabbitMQ order events, stores notifications in `notification_db`, sends using .NET SmtpClient STARTTLS. `.env`: `SMTP_ENABLED`, `SMTP_HOST`, `SMTP_PORT` (typically 587), `SMTP_ENABLE_SSL=true`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, `SMTP_FROM_NAME`. Outbound SMTP works locally when network/provider/authentication allow it; inbound public URL is not required. Port 465 implicit TLS is not supported by this implementation. No credential values are printed by the diagnostic.

```bash
python3 scripts/check-smtp.py
# After completing a controlled test purchase with your own verified email:
python3 scripts/check-smtp.py --order <ORDER_UUID>
```

The check reports runtime enabled/config presence, consumer readiness and aggregate `PENDING/SENT/FAILED/SKIPPED` + retries, no recipients or raw event payloads. `SENT` means SMTP accepted the message; inbox receipt is a manual step. Test order completion and a supported refund using a verified account you own; inspect inbox and corresponding database record. Never send demo emails to arbitrary recipients. For real mailbox verification use the UI before the isolated synthetic suite, or after SMTP restored. A synthetic email-disabled test produces `SKIPPED`, not evidence of mail failure. Existing skipped events are not replayed automatically after enabling SMTP. The worker retries up to five times with increasing delay, SQL `FOR UPDATE SKIP LOCKED`, and the consumer deduplicates business events. SMTP acceptance and database commit are not atomic: process failure in between can duplicate mail, so do not claim exactly-once delivery. Failed rows are not automatically requeued; review privately. Wishlist alerts are in-app only.

## Database recovery drill

`scripts/release-backup.sh` creates six custom-format `pg_dump` archives with private permissions, validates TOC, restores each into a uniquely named scratch database, checks expected tables and removes only the scratch DB created by the script. Records table counts and checksums privately under `backups/release-*`. Never upload that directory; it contains customer data and encrypted keys. This verifies restore mechanics, not a coordinated snapshot of all services, not Keycloak realm/user recovery or RabbitMQ in-flight state. For complete disaster recovery, quiesce writers, retain all six dumps, secure Keycloak volume/realm/users and `.env` encryption/fingerprint/internal keys separately, and restore in a separate isolated environment with correct versions and secrets before switching traffic. Do not regenerate keys during restore. Do not use `docker compose down -v` on current stack. Clean install and multi-service recovery verification are final acceptance items.

## Acceptance evidence

- `release.txt`: share only redacted suite summary, no secrets.
- `smtp.txt`: read-only safe aggregate report; confirm actual inbox separately.
- Monitoring private OpenAPI files and backup evidence remain local.
- No production changes, no automatic mail to unverified addresses, no commit during Phase 5.
