#!/usr/bin/env bash
# Local demo only. Backup, migrate, build, integration and regression with trial flag cleanup.
# --resume: use already migrated/built services after a failed limits test.
set -euo pipefail
cd "$(dirname "$0")/.."
python3 scripts/test_local.py
export DLM_TEST_PASSWORD="${DLM_TEST_PASSWORD:-123}"
export DLM_PROMOTION_PRICING_ENABLED=false DLM_DEMO_TAX_RATE_PERCENT=""
resume=false
case "${1:-}" in
    "") ;;
    --resume) resume=true ;;
    *) echo "Usage: $0 [--resume]" >&2; exit 2 ;;
esac
if [[ "$resume" == false ]]; then
mkdir -p backups
stamp=$(date +%Y%m%d-%H%M%S)
echo '========== BACKUP DATABASES =========='
for db in catalog_db order_db payment_db license_db support_db notification_db; do
    docker compose exec -T postgres pg_dump -U app -Fc "$db" > "backups/${db}-${stamp}.dump"
done

echo '========== MIGRATION =========='
docker compose stop catalog order
bash scripts/migrate.sh

echo '========== BUILD SERVICES =========='
docker compose up -d --build --no-deps catalog order gateway license-vault payment
else
    echo "========== RESUME EXISTING BUILD =========="
    docker compose up -d --no-deps --no-build --force-recreate catalog order
fi
wait_services() {
    for _ in $(seq 1 60); do
        if curl -fsS --max-time 3 http://localhost:8000/api/catalog/products >/dev/null &&
           curl -fsS --max-time 3 http://localhost:8000/api/licenses/availability/00000000-0000-0000-0000-000000000001 >/dev/null &&
           [[ $(curl -sS --max-time 3 -o /dev/null -w '%{http_code}' http://localhost:8000/api/orders) == 401 ]]; then return 0; fi
        sleep 2
    done
    echo '[FAIL] Services did not become ready'; return 1
}
wait_services
if [[ "$resume" == false ]]; then
for test in test-promotion-drafts.py test-promotion-preview.py test-promotion-lifecycle.py; do
    echo "========== $test =========="; python3 "scripts/$test"
done
fi

disable_trial() {
    export DLM_PROMOTION_PRICING_ENABLED=false DLM_DEMO_TAX_RATE_PERCENT=""
    docker compose up -d --no-deps --no-build --force-recreate catalog order
}
trap 'rc=$?; trap - EXIT; if ! disable_trial; then echo "[WARN] Failed to disable trial flags; run disable command manually"; rc=1; fi; exit "$rc"' EXIT
export DLM_PROMOTION_PRICING_ENABLED=true DLM_DEMO_TAX_RATE_PERCENT=10
echo '========== ENABLE LOCAL TRIAL =========='
docker compose up -d --no-deps --no-build --force-recreate catalog order
wait_services
if [[ "$resume" == false ]]; then
    python3 scripts/test-promotion-checkout.py
fi
python3 scripts/test-promotion-limits.py

echo '========== DISABLE LOCAL TRIAL =========='
disable_trial
trap - EXIT
wait_services
for test in test-catalog-permissions.sh test-order-permissions.sh test-license-permissions.sh; do
    echo "========== $test =========="; bash "scripts/$test"
done
for test in test-wallet-payment.py test-cart-checkout.py test-refund-integration.py test-preorder-plan.py test-region.py test-warranty.py test-license-serial.py test-inventory-management.py; do
    echo "========== $test =========="; python3 "scripts/$test"
done

echo '========== FRONTEND ASSERTIONS =========='
bash scripts/test-frontend-extra.sh
cd frontend
npm ci
npm run build
cd ..
git diff --check
docker compose ps
echo '========== PROMOTION FINAL SUITE COMPLETED =========='
