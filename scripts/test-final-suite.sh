#!/usr/bin/env bash
# Local isolated demo only. Explicit suites; no accidental live provider requests.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
[[ ${DLM_FINAL_DEMO:-} == 1 ]] || { echo '[STOP] DLM_FINAL_DEMO=1 required; tests mutate demo data and restart services.'; exit 2; }
host=$(uname -n)
[[ -n "$host" && "$host" != khenserver* && ${CODESPACES:-false} != true ]] || { echo '[STOP] Not a local demo host'; exit 2; }
python3 scripts/test_local.py
umask 077
mkdir -p backups
out=$(mktemp -d backups/final-tests-XXXXXXXX)
chmod 700 "$out"
export DLM_TEST_PASSWORD=${DLM_TEST_PASSWORD:-123} DLM_RELEASE_DEMO=1 SMTP_ENABLED=false
# Preserve the non-secret runtime trial flags and merchant credentials in memory only.
# Use a single vault replica before running the ordinary tests.
[[ $(docker compose ps -q license-vault | wc -l) == 1 ]] || { echo '[STOP] Expected one Vault replica'; exit 2; }
# Do not alter actual merchant credentials, supplier mappings, or SMTP credentials.
# Restore normal modes to their original runtime values; SMTP intentionally stays off.
[[ $(docker compose exec -T notification printenv Smtp__Enabled) == false ]] || { echo '[STOP] Disable SMTP in .env and recreate notification before running final suite'; exit 2; }
original_local_product=$(docker compose exec -T license-vault printenv Kinguin__LocalProductId)
original_supplier_product=$(docker compose exec -T license-vault printenv Kinguin__ProductId)
original_mappings=$(docker compose exec -T license-vault printenv Kinguin__ProductMappings)
original_cheap=$(docker compose exec -T catalog printenv CheapShark__Mode)
original_schedule=$(docker compose exec -T catalog printenv CheapShark__ScheduledSyncEnabled)
original_kinguin=$(docker compose exec -T license-vault printenv Kinguin__Mode)
original_auto=$(docker compose exec -T license-vault printenv Kinguin__DemoAutoImport)
original_jira=$(docker compose exec -T support printenv Jira__Enabled)
original_merchant=$(docker compose exec -T payment printenv VnPay__TmnCode)
original_hash=$(docker compose exec -T payment printenv VnPay__HashSecret)
# SMTP remains off by design; disable local-only feature trials after the suite.
base_flags() {
    export DLM_PROMOTION_PRICING_ENABLED=false DLM_DEMO_TAX_RATE_PERCENT=''
    export DLM_PREORDER_RESERVATIONS_ENABLED=false DLM_PREORDER_WALLET_ENABLED=false
    export DLM_PREORDER_STOCK_WAIT_ENABLED=false DLM_PREORDER_STOCK_RESERVATION_ENABLED=false
    export DLM_ACTIVATION_MOCK_ENABLED=false CHEAPSHARK_SCHEDULED_SYNC_ENABLED=false
    export KINGUIN_DEMO_AUTO_IMPORT=false KINGUIN_MODE=Disabled JIRA_ENABLED=false
    export CHEAPSHARK_MODE=Mock SMTP_ENABLED=false
}
base_flags
monitor_compose=(docker compose -f docker-compose.yml -f docker-compose.monitoring.yml)
monitor_enabled=false
restore() {
    base_flags
    export CHEAPSHARK_MODE="$original_cheap" CHEAPSHARK_SCHEDULED_SYNC_ENABLED="$original_schedule"
    export KINGUIN_MODE="$original_kinguin" KINGUIN_DEMO_AUTO_IMPORT="$original_auto" JIRA_ENABLED="$original_jira"
    export KINGUIN_LOCAL_PRODUCT_ID="$original_local_product" KINGUIN_PRODUCT_ID="$original_supplier_product" KINGUIN_PRODUCT_MAPPINGS="$original_mappings"
    export VNPAY_TMN_CODE="$original_merchant" VNPAY_HASH_SECRET="$original_hash"
    local -a restore_compose=(docker compose)
    if [[ $monitor_enabled == true ]]; then restore_compose=("${monitor_compose[@]}"); fi
    "${restore_compose[@]}" up -d --no-deps --no-build --force-recreate --scale license-vault=1 catalog order license-vault payment support notification >"$out/restore.log" 2>&1 || return 1
    bash scripts/check-service-readiness.sh || return 1
    [[ $(docker compose exec -T notification printenv Smtp__Enabled) == false ]] || return 1
}
trap 'rc=$?; trap - EXIT; if ! restore; then echo "[FAIL] Runtime restoration failed; inspect private restore.log"; rc=1; fi; exit "$rc"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
passed=0; failed=0; blocked=0; deferred=0
step() {
    local label=$1 rc; shift
    echo "========== $label =========="
    # Raw legacy logs may contain tokens or business records. Keep private; share summary only.
    if "$@" </dev/null >"$out/$label.log" 2>&1; then rc=0; else rc=$?; fi
    # Some legacy scripts return zero despite failed assertions. Treat explicit FAIL as failure.
    if ((rc == 0)) && grep -Eq '^\[FAIL\]|^\[ERROR\]|\[FAIL\]' "$out/$label.log"; then rc=1; fi
    if ((rc == 0)) && grep -Eq '^\[SKIP\]|^SKIP:|^\[BLOCKED\]' "$out/$label.log"; then rc=2; fi
    if ((rc == 0)); then
        echo "[SUITE PASS] $label"; passed=$((passed+1))
    elif ((rc == 2)); then
        echo "[SUITE BLOCKED] $label (inspect private $label.log)"; blocked=$((blocked+1))
    else
        echo "[SUITE FAIL] $label exit=$rc (inspect private $label.log)"; failed=$((failed+1))
    fi
    # Only print numerical totals, not raw fixture data/keys/provider responses.
    python3 - "$out/$label.log" <<'PY'
import re,sys
from pathlib import Path
for line in Path(sys.argv[1]).read_text(errors='replace').splitlines():
    line=re.sub(r'\x1b\[[0-9;]*m','',line).strip()
    if re.fullmatch(r'(?:TOTAL|PASS|FAIL|PASSED|FAILED|TOTAL\s*):?\s*[0-9]+(?:\s*(?:PASS|FAIL|\||:|PASSED|FAILED|[0-9])+)*',line): print(line)
PY
}
run_test() { local file=$1; shift; case "$file" in *.py) step "${file%.py}" python3 "scripts/$file" "$@";; *.sh) step "${file%.sh}" bash "scripts/$file" "$@";; esac; }
wait_ready() { bash scripts/check-service-readiness.sh; }
recreate() { docker compose up -d --no-deps --no-build --force-recreate "$@"; wait_ready; }
defer() { echo "[DEFERRED] $*"; deferred=$((deferred+1)); }
# Use synthetic signing credentials locally, without any live provider request.
export VNPAY_TMN_CODE=TEST0001 VNPAY_HASH_SECRET
VNPAY_HASH_SECRET=$(openssl rand -hex 32)
echo '========== PRE-FLIGHT BUILD / BACKUP =========='
# Rehearse consistent cold volumes before introducing any new test data.
bash scripts/final-volume-backup.sh
passed=$((passed+1))
# Existing six-database logical restore also covers app-level schema access.
step LOGICAL_RESTORE bash scripts/release-backup.sh
# The release patch was built previously; rebuild current code to verify final changes.
docker compose up -d --build --no-deps catalog order license-vault payment support notification gateway
wait_ready
[[ $(docker compose exec -T notification printenv Smtp__Enabled) == false ]] || { echo '[STOP] SMTP must be disabled'; exit 1; }
for test in test-release-security.py test-catalog-permissions.sh test-license-permissions.sh test-order-permissions.sh test-sku.py test-advanced-catalog.py test-region.py test-cheapshark.py test-pricing.py test-inventory-management.py test-inventory-movements.py test-wallet-core.py test-wallet-payment.py test-cart-checkout.py test-refund-integration.py test-license-allocation.py test-license-replacement.py test-customer-ownership.py test-warranty.py test-license-serial.py test-customer-support.py; do run_test "$test"; done
run_test test-support-topics.py --demo
run_test test-replacement-concurrency.py
run_test test-support-concurrency.py
run_test test-license-rollback.py
run_test test-license-resilience.py
run_test test-refund-reliability.py
run_test test-license-invalid-events.py
run_test test-unpaid-order.py
defer 'Legacy crash-after-ACK fault hook absent from release build; outage/replay covered by resilience suite'
wait_ready
# Separate multi-consumer allocation test; do not leave multiple replicas running.
docker compose up -d --no-deps --no-build --scale license-vault=2 license-vault
for i in $(seq 1 40); do
    consumers=$(docker compose exec -T rabbitmq rabbitmqctl -q list_queues -p / name consumers 2>/dev/null | awk '$1=="license-vault.order-paid" {print $2}')
    [[ "$consumers" =~ ^[0-9]+$ && "$consumers" -ge 2 ]] && break
    sleep 2
done
run_test test-license-concurrency.py
docker compose up -d --no-deps --no-build --scale license-vault=1 license-vault
wait_ready
export DLM_ACTIVATION_MOCK_ENABLED=true
recreate license-vault
run_test test-activation.py
export DLM_ACTIVATION_MOCK_ENABLED=false
# Create unique demo products for legacy supplier mapping; no existing mappings overwritten in DB.
if fixture=$(python3 scripts/final_fixture.py 2>"$out/supplier-fixtures.log"); then
    read -r fixture_available fixture_empty <<< "$fixture"
    if [[ "$fixture_available" =~ ^[0-9a-f-]{36}$ && "$fixture_empty" =~ ^[0-9a-f-]{36}$ ]]; then
        export KINGUIN_LOCAL_PRODUCT_ID="$fixture_available" KINGUIN_PRODUCT_ID=demo-product-001 KINGUIN_PRODUCT_MAPPINGS="$fixture_empty=demo-product-003"
        export KINGUIN_MODE=Mock KINGUIN_DEMO_AUTO_IMPORT=false
        recreate license-vault
        run_test test-kinguin-mock-workflow.py
    else
        echo '[SUITE BLOCKED] Invalid supplier fixture output'; blocked=$((blocked+1))
    fi
else
    echo '[SUITE BLOCKED] Supplier fixture creation'; blocked=$((blocked+1))
fi
export KINGUIN_MODE=Mock KINGUIN_DEMO_AUTO_IMPORT=true
export KINGUIN_LOCAL_PRODUCT_ID="$original_local_product" KINGUIN_PRODUCT_ID="$original_supplier_product" KINGUIN_PRODUCT_MAPPINGS="$original_mappings"
recreate license-vault
run_test test-kinguin-auto-import.py
export KINGUIN_MODE=Disabled KINGUIN_DEMO_AUTO_IMPORT=false
recreate license-vault
run_test test-vnpay-reliability.py
run_test test-vnpay-rollback.py
run_test test-preorder-plan.py
export DLM_PREORDER_RESERVATIONS_ENABLED=true
recreate catalog order
run_test test-preorder-early-inventory.py
run_test test-preorder-reservation.py
export DLM_PREORDER_WALLET_ENABLED=true
recreate order
run_test test-preorder-payment.py
export DLM_PREORDER_STOCK_WAIT_ENABLED=true
recreate order
run_test test-preorder-stock.py
export DLM_PREORDER_STOCK_RESERVATION_ENABLED=true
recreate order
run_test test-preorder-final.py
base_flags
recreate catalog order
for test in test-promotion-drafts.py test-promotion-preview.py test-promotion-lifecycle.py; do run_test "$test"; done
export DLM_PROMOTION_PRICING_ENABLED=true DLM_DEMO_TAX_RATE_PERCENT=10
recreate catalog order
run_test test-promotion-checkout.py
run_test test-promotion-limits.py
run_test test-wishlist-release.py
base_flags
recreate catalog order
run_test test-wishlist.py
run_test test-phase5-reporting.py
run_test test-refactor-reporting.py
run_test test-release-static.py
run_test test-final-static.py
run_test test-refactor-static.py
run_test test-frontend-extra.sh
frontend() { (cd frontend && npm ci && npm test && npm run build && npm audit --audit-level=high); }
step FRONTEND frontend
# Monitoring must see fresh samples after scaling/restarts. Existing smoke validates targets.
if docker compose -f docker-compose.yml -f docker-compose.monitoring.yml config --quiet >"$out/monitor-config.log" 2>&1; then
    # Apply the overlay to every scrape target, not only to the collectors.
    monitor_enabled=true
    "${monitor_compose[@]}" up -d --no-deps --no-build --force-recreate --scale license-vault=1 catalog order license-vault payment support notification gateway
    "${monitor_compose[@]}" up -d --no-deps prometheus grafana
    wait_ready
    prom_port=$("${monitor_compose[@]}" port prometheus 9090 | head -n1 | awk -F: '{print $NF}')
    graf_port=$("${monitor_compose[@]}" port grafana 3000 | head -n1 | awk -F: '{print $NF}')
    [[ $prom_port =~ ^[0-9]+$ && $graf_port =~ ^[0-9]+$ ]]
    if bash scripts/wait-final-monitoring.sh "$prom_port" "$graf_port"; then
        step MONITORING env COMPOSE_FILE=docker-compose.yml:docker-compose.monitoring.yml python3 scripts/demo-monitoring-smoke.py --prometheus "http://127.0.0.1:$prom_port" --grafana "http://127.0.0.1:$graf_port"
        step BUSINESS_COUNTERS python3 scripts/test-business-events.py --prometheus "http://127.0.0.1:$prom_port"
    else
        echo '[SUITE FAIL] MONITORING readiness'; failed=$((failed+1))
        echo '[SUITE BLOCKED] BUSINESS_COUNTERS requires healthy monitoring'; blocked=$((blocked+1))
    fi
else
    echo '[SUITE BLOCKED] Monitoring config'; blocked=$((blocked+1))
fi
# Jira creates a real external ticket: explicit opt-in only.
if [[ ${DLM_FINAL_JIRA:-0} == 1 && ${original_jira,,} == true ]]; then
    export JIRA_ENABLED=true
    if [[ $monitor_enabled == true ]]; then
        "${monitor_compose[@]}" up -d --no-deps --no-build --force-recreate support
        wait_ready
    else
        recreate support
    fi
    run_test test-jira-integration.py
else
    defer 'Jira live ticket creation; previous evidence retained, optional DLM_FINAL_JIRA=1'
fi
step GIT_DIFF git diff --check
step DOCS_STATIC python3 scripts/final-docs.py --check
step SCHEMA_AUDIT python3 scripts/final-docs.py --audit
if command -v dotnet >/dev/null 2>&1; then
    step IGDB_PROVIDER dotnet run --project tests/igdb-provider/IgdbProvider.Tests.csproj
else
    defer 'IGDB provider offline .NET test: host SDK unavailable (backend container build is separate evidence)'
fi
defer 'VNPay live public Sandbox/IPN — homeserver owner'
defer 'SMTP fresh inbox and Keycloak email — deliberately no email sent during regression'
defer 'Browser, fresh install and Codespaces OAuth — separate isolated acceptance checklist'
defer 'Full multi-service recovery boot from copied volumes — archive restore/compare only'
restore
trap - EXIT
docker compose ps
printf 'FINAL SUITES: %d PASS | %d FAIL | %d BLOCKED | %d DEFERRED\n' "$passed" "$failed" "$blocked" "$deferred"
echo "Private detail logs: $out (do not upload unredacted)"
((failed == 0)) || exit 1
((blocked == 0)) || exit 2
echo '========== FINAL AUTOMATED LOCAL SUITE COMPLETED =========='
