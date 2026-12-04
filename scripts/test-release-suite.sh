#!/usr/bin/env bash
# Consolidated local technical acceptance. Never use on homeserver/production.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
[[ ${DLM_RELEASE_DEMO:-} == 1 ]] || { echo '[STOP] Set DLM_RELEASE_DEMO=1 only for an isolated local demo; this suite creates fixtures, restores scratch DBs and restarts containers.'; exit 2; }
host=$(uname -n) || exit 2
[[ -n "$host" && "$host" != khenserver* && ${CODESPACES:-false} != true ]] || { echo '[STOP] Use the local demo machine, not public hosting/Codespaces.'; exit 2; }
python3 scripts/test_local.py
export DLM_TEST_PASSWORD="${DLM_TEST_PASSWORD:-123}"
passed=0; failed=0; blocked=0
step() {
    local label="$1" rc; shift
    echo "========== $label =========="
    if "$@"; then echo "[SUITE PASS] $label"; passed=$((passed+1));
    else rc=$?; if [[ $rc == 2 ]]; then echo "[SUITE BLOCKED] $label"; blocked=$((blocked+1)); else echo "[SUITE FAIL] $label (exit=$rc)"; failed=$((failed+1)); fi; fi
}
# Read-only SMTP evidence before any trial change. No actual mail is sent automatically.
step SMTP_EVIDENCE python3 scripts/check-smtp.py
bash scripts/release-backup.sh
passed=$((passed+1))
original_smtp=$(docker compose exec -T notification printenv Smtp__Enabled)
original_pricing=$(docker compose exec -T catalog printenv Promotion__EnablePublicPricing)
original_smtp=${original_smtp,,}; original_pricing=${original_pricing,,}
case "$original_smtp" in true|false) ;; *) echo '[STOP] Unexpected SMTP enabled flag'; exit 2;; esac
case "$original_pricing" in true|false) ;; *) echo '[STOP] Unexpected pricing flag'; exit 2;; esac
compose=(docker compose)
monitoring=false
if docker compose -f docker-compose.yml -f docker-compose.monitoring.yml config --quiet >/dev/null 2>&1; then
    compose=(docker compose -f docker-compose.yml -f docker-compose.monitoring.yml)
    monitoring=true
else
    echo '[BLOCKED] Monitoring overlay configuration incomplete (e.g. Grafana password). Existing base config retained.'
    blocked=$((blocked+1))
fi
cleanup() {
    echo '========== RESTORE SMTP AND PRICING FLAGS =========='
    SMTP_ENABLED="$original_smtp" DLM_PROMOTION_PRICING_ENABLED="$original_pricing" "${compose[@]}" up -d --no-build --no-deps --force-recreate notification catalog >/dev/null 2>&1 || return 1
    bash scripts/check-service-readiness.sh
}
trap 'rc=$?; trap - EXIT; if ! cleanup; then echo "[FAIL] Flag restore failed; inspect configuration and restore manually"; rc=1; fi; exit "$rc"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
# Do not dispatch emails for synthetic purchases. Original flags restored at exit (not .env changes).
echo '[INFO] Temporarily disabling SMTP for isolated demo fixtures; no real transactions should run concurrently.'
SMTP_ENABLED=false DLM_PROMOTION_PRICING_ENABLED=false "${compose[@]}" up -d --build --no-deps catalog order payment license-vault support notification gateway
bash scripts/check-service-readiness.sh
passed=$((passed+1))
step RELEASE_SECURITY python3 scripts/test-release-security.py
step WISHLIST_BASE python3 scripts/test-wishlist.py
SMTP_ENABLED=false DLM_PROMOTION_PRICING_ENABLED=true "${compose[@]}" up -d --no-build --no-deps --force-recreate catalog
bash scripts/check-service-readiness.sh
step WISHLIST_CAMPAIGN_RESTART python3 scripts/test-wishlist-release.py
SMTP_ENABLED=false DLM_PROMOTION_PRICING_ENABLED=false "${compose[@]}" up -d --no-build --no-deps --force-recreate catalog
bash scripts/check-service-readiness.sh
if [[ $monitoring == true ]]; then
    "${compose[@]}" up -d --no-deps prometheus grafana
    prom_port=$("${compose[@]}" port prometheus 9090 | head -n1 | awk -F: '{print $NF}')
    graf_port=$("${compose[@]}" port grafana 3000 | head -n1 | awk -F: '{print $NF}')
    [[ $prom_port =~ ^[0-9]+$ && $graf_port =~ ^[0-9]+$ ]]
    # Wait for fresh monitoring samples instead of using cached samples from a prior process.
    fresh_after=$(date +%s)
    monitor_ready() {
        for _ in $(seq 1 40); do
            if curl -fsS --max-time 3 "http://127.0.0.1:$prom_port/-/ready" >/dev/null 2>&1 &&
               curl -fsS --max-time 3 "http://127.0.0.1:$graf_port/api/health" >/dev/null 2>&1 &&
               python3 - "$prom_port" "$fresh_after" <<'PYREADY'
import json, sys
from urllib.request import urlopen
from urllib.parse import urlencode
try:
    with urlopen('http://127.0.0.1:'+sys.argv[1]+'/api/v1/query?'+urlencode({'query':'timestamp(up{job="dlm"} == 1)'}),timeout=3) as r:
        rows=json.load(r)['data']['result']
    expected={'gateway','catalog','order','payment','license-vault','support','notification'}
    assert {x['metric']['service'] for x in rows if float(x['value'][1]) >= int(sys.argv[2])} == expected
except Exception:
    sys.exit(1)
PYREADY
            then return 0; fi
            sleep 3
        done
        echo '[FAIL] Fresh monitoring samples or Grafana readiness missing'; return 1
    }
    if monitor_ready; then
    # The smoke uses the overlay to locate private containers; test_local.py requires the default Compose env.
    step MONITORING_SMOKE env COMPOSE_FILE=docker-compose.yml:docker-compose.monitoring.yml python3 scripts/demo-monitoring-smoke.py --prometheus "http://127.0.0.1:$prom_port" --grafana "http://127.0.0.1:$graf_port"
    step BUSINESS_COUNTERS python3 scripts/test-business-events.py --prometheus "http://127.0.0.1:$prom_port"
    else
        failed=$((failed+1))
    fi
fi
step REPORTING python3 scripts/test-phase5-reporting.py
step RELEASE_STATIC python3 scripts/test-release-static.py
step FRONTEND_ASSERTIONS bash scripts/test-frontend-extra.sh
frontend_build() { (cd frontend && npm ci && npm test && npm run build); }
step FRONTEND_BUILD frontend_build
step GIT_DIFF git diff --check
# Do not regenerate live VNPay credentials or send real Sandbox callbacks.
echo '[DEFERRED] VNPay live Sandbox / public IPN: homeserver owner; no merchant config changed.'
echo '[DEFERRED] SMTP inbox receipt and Keycloak verification email: manual check using owned verified mailbox.'
echo '[DEFERRED] Full regression, clean install and Codespaces browser test: final acceptance batch.'
cleanup
trap - EXIT
docker compose ps
printf 'RELEASE SUITES: %s PASS | %s FAIL | %s BLOCKED\n' "$passed" "$failed" "$blocked"
((failed == 0)) || exit 1
((blocked == 0)) || exit 2
echo '========== RELEASE TECHNICAL SUITE COMPLETED =========='
