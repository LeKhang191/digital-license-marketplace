#!/usr/bin/env bash
# Local demo only. Re-run precisely the three failed final suites, no rebuild.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ ${DLM_FINAL_DEMO:-} == 1 ]] || { echo '[STOP] DLM_FINAL_DEMO=1 required'; exit 2; }
python3 scripts/test_local.py
export DLM_RELEASE_DEMO=1 SMTP_ENABLED=false DLM_TEST_PASSWORD=${DLM_TEST_PASSWORD:-123}
[[ $(docker compose exec -T notification printenv Smtp__Enabled) == false ]] || { echo '[STOP] Disable SMTP first'; exit 2; }
[[ $(docker compose exec -T support printenv Jira__Enabled) == false ]] || { echo '[STOP] Disable Jira for demo retry'; exit 2; }
[[ $(docker compose ps -q license-vault | wc -l) == 1 ]] || { echo '[STOP] Expected one Vault replica'; exit 2; }
bash scripts/check-service-readiness.sh
failed=0; passed=0; blocked=0
umask 077
mkdir -p backups
out=$(mktemp -d backups/final-retry-XXXXXXXX)
step() {
    local label=$1 rc=0; shift
    echo "========== $label =========="
    "$@" </dev/null >"$out/$label.log" 2>&1 || rc=$?
    if ((rc == 0)) && grep -Eq '\[FAIL\]|^\[ERROR\]' "$out/$label.log"; then rc=1; fi
    if ((rc == 0)) && grep -Eq '^\[SKIP\]|^SKIP:|^\[BLOCKED\]' "$out/$label.log"; then rc=2; fi
    case "$rc" in
        0) echo "[SUITE PASS] $label"; passed=$((passed+1));;
        2) echo "[SUITE BLOCKED] $label"; blocked=$((blocked+1));;
        *) echo "[SUITE FAIL] $label exit=$rc"; failed=$((failed+1));;
    esac
    grep -E '^(TOTAL|PASSED|FAILED|SMOKE ERRORS|PASS:|FAIL:)[[:space:]:0-9|A-Z]*$' "$out/$label.log" || true
    return "$rc"
}
step SUPPORT_CONCURRENCY python3 scripts/test-support-concurrency.py || true
compose=(docker compose -f docker-compose.yml -f docker-compose.monitoring.yml)
prom_port=$("${compose[@]}" port prometheus 9090 | head -n1 | awk -F: '{print $NF}')
graf_port=$("${compose[@]}" port grafana 3000 | head -n1 | awk -F: '{print $NF}')
if bash scripts/wait-final-monitoring.sh "$prom_port" "$graf_port" && step MONITORING env COMPOSE_FILE=docker-compose.yml:docker-compose.monitoring.yml python3 scripts/demo-monitoring-smoke.py --prometheus "http://127.0.0.1:$prom_port" --grafana "http://127.0.0.1:$graf_port"; then
    step BUSINESS_COUNTERS python3 scripts/test-business-events.py --prometheus "http://127.0.0.1:$prom_port" || true
else
    if [[ ! -f "$out/MONITORING.log" ]]; then failed=$((failed+1)); fi
    echo '[SUITE BLOCKED] BUSINESS_COUNTERS requires healthy monitoring'; blocked=$((blocked+1))
fi
printf 'RETRY SUITES: %d PASS | %d FAIL | %d BLOCKED\n' "$passed" "$failed" "$blocked"
echo "Private detail logs: $out (do not upload unredacted)"
((failed == 0)) || exit 1
((blocked == 0)) || exit 2
