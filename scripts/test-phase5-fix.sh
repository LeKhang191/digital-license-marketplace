#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3 scripts/test_local.py
export DLM_TEST_PASSWORD="${DLM_TEST_PASSWORD:-123}"
bash scripts/test-promotion-final-suite.sh
python3 scripts/test-phase5-reporting.py
# Monitoring uses existing optional overlay; do not expose or install anything.
if curl -fsS --max-time 3 http://127.0.0.1:19090/-/ready >/dev/null 2>&1; then
  echo '========== MONITORING SMOKE =========='
  python3 scripts/demo-monitoring-smoke.py
else
  echo '[SKIP] Monitoring overlay is not reachable on port 19090; business-event scrape and retry checks remain pending.'
fi
git diff --check
docker compose ps
echo '========== PHASE 5 FIX SUITE COMPLETED =========='
