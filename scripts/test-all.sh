#!/usr/bin/env bash
# Local demo regression; fault-injection and supplier tests run separately.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
python3 scripts/test_local.py || exit 1
export DLM_TEST_PASSWORD="${DLM_TEST_PASSWORD:-123}"
trap 'unset DLM_TEST_PASSWORD' EXIT
pass=0; fail=0; skip=0
run() {
    local log="$1" script="$2" rc
    shift 2
    printf '\n========== %s ==========\n' "$script" | tee -a "$log"
    if [[ "$script" == *.sh ]]; then
        bash "scripts/$script" "$@" </dev/null 2>&1 | tee -a "$log"
    else
        python3 "scripts/$script" "$@" </dev/null 2>&1 | tee -a "$log"
    fi
    rc=$?
    echo "TEST_EXIT=$rc" | tee -a "$log"
    if ((rc == 0)); then ((pass+=1)); else ((fail+=1)); fi
}
for log in auth.txt license.txt commerce.txt frontend.txt pricing.txt; do : > "$log"; done
for s in test-catalog-permissions.sh test-license-permissions.sh test-order-permissions.sh test-sku.py test-advanced-catalog.py test-region.py; do run auth.txt "$s"; done
for s in test-inventory-management.py test-license-allocation.py test-license-replacement.py test-customer-ownership.py test-inventory-movements.py test-warranty.py test-license-serial.py; do run license.txt "$s"; done
if [[ "$(docker compose exec -T license-vault printenv Activation__EnableMock 2>/dev/null)" == true ]]; then
    run license.txt test-activation.py
else
    echo "SKIP: Activation lifecycle test requires explicit local mock mode" | tee -a license.txt; ((skip+=1))
fi
for s in test-wallet-core.py test-wallet-payment.py test-cart-checkout.py test-refund-integration.py test-customer-support.py test-jira-integration.py; do run commerce.txt "$s"; done
if [[ "$(docker compose exec -T catalog printenv CheapShark__Mode 2>/dev/null)" == Mock ]]; then
    run pricing.txt test-cheapshark.py
    run pricing.txt test-pricing.py
else
    echo "SKIP: CheapShark tests require Mock mode" | tee -a pricing.txt; ((skip+=2))
fi
if (cd frontend && npm ci && npm run build) 2>&1 | tee frontend.txt; then ((pass+=1)); else ((fail+=1)); fi
# Separate profiles are intentional: no automatic scaling, outages, or supplier mode changes.
for s in test-license-concurrency.py test-refund-reliability.py test-kinguin-mock-workflow.py test-kinguin-auto-import.py; do
    echo "SKIP: $s (requires separate environment setup)"; ((skip+=1))
done
printf 'PASS=%s FAIL=%s SKIP=%s\n' "$pass" "$fail" "$skip" | tee check.txt
((fail == 0))
