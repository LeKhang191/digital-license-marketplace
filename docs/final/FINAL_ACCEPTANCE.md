# DLM — Final acceptance runbook

Baseline: `source_1.zip` (29/11/2026). Rubric: 9 tiêu chí, tổng 10; monitoring thiếu và tài liệu thiết kế thiếu đều có trần 8; không internet trần 8.5. Không dự đoán điểm khi chưa nghiệm thu. Đề cương đánh giá nhắc FastAPI và OpenAPI; xác nhận giảng viên cho dùng ASP.NET Core, không port toàn bộ. OpenAPI JSON là tài liệu API, Swagger UI không nằm trong patch này.

## 1. Thay đổi lần cuối

- 5 API (Catalog, Order, Payment, Vault, Support) bật `AddOpenApi`/`MapOpenApi`; dùng package OpenApi 10.0.14 đang có tại 4 service, bổ sung đúng package đó vào Support. Gateway là router, Notification là worker nên không tạo REST nghiệp vụ giả.
- Metrics bằng ASP.NET Core middleware và Prometheus text exposition (không thêm SDK metrics). Notification chuyển sang Web SDK/ASP.NET runtime để cung cấp listener giám sát, giữ consumer/EmailWorker; thêm bộ đếm send attempt sau DB commit. Các counter/histogram là theo vòng đời process, reset khi restart. HTTP status class, latency buckets, in-flight, uptime; không label URL, order/user/key. `up=1` chỉ scrape được process, không chứng minh toàn bộ DB/broker khỏe. Notification readiness chỉ kiểm marker kết nối consumer, SMTP enabled chỉ là cấu hình. p95 có thể No data khi chưa có traffic; dữ liệu không phải synthetic dashboard.
- Overlay `docker-compose.monitoring.yml`: Prometheus v3.13.5 LTS, Grafana OSS 13.3.2; retention Prometheus 3d/512MB (giới hạn block retention, không phải quota tuyệt đối); named volumes. Grafana 10 panels, provisioned datasource/dashboard. Không có exporter RabbitMQ/Postgres/container CPU/RAM hoặc alerting; RabbitMQ dùng CLI show queue riêng. Admin port 9091 không publish; Grafana/Prometheus bind 127.0.0.1. Không mở Funnel dashboard, không mount docker.sock. Các service cùng backend network vẫn có thể đọc admin docs; đó là trust boundary nội bộ của đồ án, không phải zero-trust.
- Không đổi business routes, auth policies, migrations, domain, dữ liệu và frontend. `README` mới, schema baseline (29 bảng, 264 cột, 27 migration file), kịch bản và script. Các ERD/PNG/SVG/DOT ở bộ DLM_BaoVe_SOA.zip trước đó; topology bổ sung monitoring ở dưới.

```mermaid
flowchart LR
    B[Browser] --> N[Nginx / Funnel]
    N --> G[Gateway 8080]
    G --> A[5 REST API services 8080]
    A <--> R[RabbitMQ]
    R --> W[Notification Worker]
    A --> D[(6 PostgreSQL databases)]
    W --> D
    P[Prometheus] -->|scrape 9091| G
    P -->|scrape 9091| A
    P -->|scrape 9091| W
    F[Grafana] -->|PromQL| P
    T[SSH tunnel localhost] --> F
    T --> P
```

## 2. Local build (HPP14, isolated demo stack)

Run Bash, not Fish for the shell blocks. Do not use full `.env` from khenserver. `git status -sb`, `git diff --check`; patch baseline may differ from HEAD, stop on apply failure. Preserve keys and DB passwords. If the current Compose project is not disposable, back it up and use a separate demo stack/fixture before mutation tests. Do not run synthetic IPN against a real merchant.

```bash
cd ~/Projects/digital-license-marketplace
# Add GRAFANA_ADMIN_PASSWORD in .env only if absent; strong password, no placeholder.
# Existing server password not replaced. Default ports 19090 / 13000 can be changed in .env.
chmod 600 .env
export COMPOSE_FILE=docker-compose.yml:docker-compose.monitoring.yml
docker compose config --quiet
# Read-only schema check before touching containers or applying migrations.
python3 scripts/demo-schema-audit.py
# If mismatch: stop, inspect docs/DATABASE_MIGRATIONS.md, backup and use approved migration procedure.
dotnet build DigitalLicenseMarketplace.slnx
dotnet run --project tests/igdb-provider/IgdbProvider.Tests.csproj
(cd frontend && npm ci && npm test && npm run build)
bash scripts/test-frontend-extra.sh
python3 scripts/test-external-store-demo.py
docker compose build catalog order payment license-vault support notification gateway
docker compose run --rm --no-deps --entrypoint /bin/promtool prometheus check config /etc/prometheus/prometheus.yml
docker compose up -d --no-deps --no-build catalog order payment license-vault support notification gateway
docker compose up -d prometheus grafana
python3 scripts/demo-monitoring-smoke.py
```

If host does not have .NET, Docker build validates the service projects; run IGDB tests on HPP14 with .NET, do not report unrun tests PASS. Ensure all infrastructure already running before `--no-deps`. Run the smoke after startup; it polls for targets then checks that three Catalog GETs increase the scraped 2xx counter. A failed OpenAPI generation must be fixed before submission, not hidden. `promtool` checks config but not reachability. Smoke expects Gateway raw port 8000 and default Prometheus 19090 and Grafana 13000; use `--gateway`/`--prometheus`/`--grafana` if changed. JSON export to `~/.dlm-demo-evidence/openapi/`, five documents. Routes in JSON are downstream controller paths; browser/partner must use Gateway upstream routes from `gateway/ocelot.json` (e.g. Catalog `/api/products` downstream → `/api/catalog/products` upstream). Authentication: bearer JWT according to controller policy, partner client credentials; internal routes require `X-Internal-Service-Key` where specified. Generated OpenAPI does not add custom JWT scheme/operation security annotations in this patch; read actual policies and contract, don't publish internal docs. No Swagger UI added.

Local monitoring: http://localhost:13000, Prometheus http://localhost:19090/targets. Grafana login admin + configured password. Dashboard DLM → DLM | Service observability. Need 7 targets UP, traffic on Gateway/Catalog, no unexplained 5xx, worker readiness=1. Use `curl` loop to GET public catalog at moderate rate then inspect graphs (two or more scrape intervals).

## 3. Regression — safe sequencing

All mutating suites must run on isolated local demo DB, never public khenserver. The runner accepts one named suite, confirms TEST and logs per suite; exit code is not proof every assertion passed. No automatic loop of destructive tests. Existing suites may require roles/password, assigned licenses, demo stock, mock mode, synthetic credentials, local broker port, or an external receiver; read docstring and script prerequisites. `test-customer-support.py`, `test-support-concurrency.py`, `test-jira-integration.py` may collide with existing active ticket; create distinct fixtures. Crash/rollback suites may stop services; run last and restore local services before next suite. Never disable safety checks to make PASS.

```bash
export DLM_DEMO_ONLY=1
bash scripts/demo-regression.sh --list
bash scripts/demo-regression.sh test-catalog-permissions.sh
bash scripts/demo-regression.sh test-order-permissions.sh
bash scripts/demo-regression.sh test-license-permissions.sh
bash scripts/demo-regression.sh test-license-allocation.py
bash scripts/demo-regression.sh test-support-topics.py
```

| Wave | Suites to run | Prerequisite |
|---|---|---|
| 1 | catalog/order/license-permissions, customer-ownership, cart-checkout, inventory-management | roles, two demo customers, stock/assigned fixtures |
| 2 | wallet-core, wallet-payment, unpaid-order, license-allocation, license-concurrency | isolated wallet, synthetic payment where suite requires, test inventory |
| 3 | support-topics, customer-support, support-concurrency, license-replacement, replacement-concurrency | separate delivered orders, reveal/stock as required, no duplicate active tickets |
| 4 | refund-integration, refund-reliability | separate unrevealed orders, wallet/refund fixtures |
| 5 | external-store-demo (offline), partner-api | 2 configured clients, funded partner wallet, separate product, signed receiver |
| 6 | jira-integration, kinguin-mock-workflow, kinguin-auto-import, vnpay-sandbox | demo Jira project, mock only, legitimate sandbox and public IPN where needed |
| 7 | license-invalid-events, license-resilience, license-crash, license-rollback, vnpay-reliability, vnpay-rollback | disposable local stack, synthetic TEST0001 merchant for VNPay fault suites, credentials from test env, no live traffic |

Run one at a time, review [PASS]/[FAIL]/[STOP], store logs in `~/.dlm-demo-evidence/regression`. For skipped integrations record BLOCKED reason; do not claim real Kinguin. `scripts/run-payment-regression.sh` is legacy; don't use blanket runner on server. Smoke on server uses only schema metadata, GET catalog/anonymous orders and monitoring/docs fetches.

## 4. Deploy khenserver after local build & smoke PASS

Commit exact patch files after `git diff --cached --check`, push current agreed branch (`feat/partner-api` if still current). Server `cd ~/apps/digital-license-marketplace`, `git fetch origin`, inspect `git status -sb` and `git log HEAD..origin/feat/partner-api` then `git pull --ff-only origin feat/partner-api`. Save old commit separately; if diverged or new changes, review instead of force. No frontend rebuild needed for this patch alone. If pull contains other frontend/business/migration changes, review separately.

```bash
export COMPOSE_FILE=docker-compose.yml:docker-compose.tailscale.yml:docker-compose.monitoring.yml
# Add GRAFANA_ADMIN_PASSWORD in server .env (not copy local env).
docker compose config --quiet
python3 scripts/demo-schema-audit.py
# Stop on schema discrepancy. Back up before any migration or data curation.
docker compose build catalog order payment license-vault support notification gateway
docker compose run --rm --no-deps --entrypoint /bin/promtool prometheus check config /etc/prometheus/prometheus.yml
docker compose up -d --no-deps --no-build catalog order payment license-vault support notification gateway
docker compose up -d prometheus grafana
docker compose ps
python3 scripts/demo-monitoring-smoke.py
```

Potential short downtime during service recreation; do outside active checkout, not during payment callback. No need to restart Postgres, RabbitMQ, Keycloak, Nginx, ChitNChat. On HPP14 separate terminal:

```bash
ssh -N -L 13000:127.0.0.1:13000 -L 19090:127.0.0.1:19090 ldkhen@100.104.128.121
```

If local ports occupied, use 23000:127.0.0.1:13000 and 29090:127.0.0.1:19090. Grafana password initial provision only; existing Grafana volume retains login. Keep Prometheus/Grafana private. In Grafana show request-rate, p95, 5xx while operating website public; don't treat empty panels as errors without traffic. Check broker separately `docker compose exec -T rabbitmq rabbitmqctl list_queues name messages_ready messages_unacknowledged consumers`.

## 5. Catalog cleanup for rehearsal (backup before writing)

Default is preview. Pick 3–5 real existing game slugs; examples below must be replaced if missing. `--apply-hide` changes only catalog_db.products.IsActive/UpdatedAtUtc for unkept Game products; orders/keys/payments/supplier refs remain. It does NOT activate kept games automatically or alter other categories.

```bash
docker compose exec -T postgres psql -X -U app -d catalog_db -c "SELECT \"Slug\",\"Name\",\"IsActive\" FROM products WHERE \"Category\"='Game' ORDER BY \"Name\";"
# Use slugs returned above:
python3 scripts/demo-catalog-curate.py --keep steam-1091500 steam-1174180 steam-413150
python3 scripts/demo-catalog-curate.py --keep steam-1091500 steam-1174180 steam-413150 --apply-hide
```

The script shows candidates, requires HIDE GAMES, makes private `pg_dump -Fc` under `~/.dlm-demo-backups` and validates archive listing. Backup is not a restore test. To physically delete unused candidates only, on isolated local demo DB during downtime stop DLM writers and external writers, ensure no active clients or queued purchase workflow, run preview, then use `--delete-unused` and type DELETE UNUSED GAMES. It audits schema, scans direct ProductId references and JSON payloads across business DBs, retains/hides referenced products. No cross-DB cascades; cannot prove absence of references in external systems/free-text/custom tables or pending broker messages, so do not use on production/public data. Keep full histories; no `DELETE FROM products` without guard. Physical deletion is blocked on khenserver/Tailscale/VPS overlay. On server tonight use hide; no need to delete database/volumes. To restore visibility use Catalog Manager UI or reviewed per-product update from backup, not overwrite whole DB with old dump.

## 6. Rehearsal narrative and evidence

See [Kich_ban_demo.md](Kich_ban_demo.md), [Sequence diagrams](Sequence_diagrams.md). Run story with two prepared customers / staff profiles and four distinct orders. Start with a product not in Catalog, import metadata, key source, publish, buy and pay, show event-driven allocation, reveal, ticket, Jira, replacement; second order never reveal → refund to DLM wallet; partner order separate (claim and refund mutually exclusive for same license); monitoring and deployment at end. Use `bash scripts/demo-db.sh product UUID`, `order UUID`, `ticket UUID`, `wallet CUSTOMER_SUB`; schema evidence `python3 scripts/demo-schema-audit.py`. If a query fails, inspect schema; never alter DB to make demo look correct.

Suggested evidence: git SHA, schema audit, 7 scrape statuses, 5 OpenAPI documents, Grafana screenshot after real traffic, browser 200/401/403 evidence without token, actual data before/after, regression logs, public URL and Docker ps. Do not display key plaintext, JWT, credentials, payment hashes or Jira secrets. Show fixture labels TEST/DEMO; Kinguin mock, external-store simulator, VNPay sandbox are not live commercial integrations.

## 7. Verification report (review environment)

- 12 TS tests PASS; 14 inventory assertions PASS; 20 storefront assertions PASS; 10/10 external-store offline mock contract PASS.
- Bash/Python syntax, YAML, dashboard JSON, project XML parsed. Source patch must pass apply check against baseline; see packaged verification report.
- NOT RUN: .NET compile/tests, full frontend build after patch, Docker/Prometheus/Grafana runtime, OpenAPI generation, live schema check and all live regression, SSH/public website. Environment has no Docker or .NET SDK. No remote action performed. Metrics and OpenAPI are code until tested. No migration or data deletion performed.
