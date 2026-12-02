#!/usr/bin/env bash
# LOCAL DEMO ONLY. Back up DBs, migrate, build, run consolidated tests, disable trial flags.
set -euo pipefail
cd "$(dirname "$0")/.."
python3 scripts/test_local.py
export DLM_TEST_PASSWORD="${DLM_TEST_PASSWORD:-123}"
export SMTP_ENABLED=false DLM_ACTIVATION_MOCK_ENABLED=false
export DLM_PREORDER_RESERVATIONS_ENABLED=false DLM_PREORDER_WALLET_ENABLED=false
export DLM_PREORDER_STOCK_WAIT_ENABLED=false DLM_PREORDER_STOCK_RESERVATION_ENABLED=false
mkdir -p backups
stamp=$(date +%Y%m%d-%H%M%S)
echo '========== BACKUP DATABASES =========='
for db in catalog_db order_db payment_db license_db support_db notification_db; do
    docker compose exec -T postgres pg_dump -U app -Fc "$db" > "backups/${db}-${stamp}.dump"
done

echo '========== STOP AFFECTED SERVICES =========='
docker compose stop order license-vault notification
echo '========== MIGRATION =========='
bash scripts/migrate.sh

echo '========== BUILD UPDATED CONSUMERS AND GATEWAY =========='
docker compose up -d --build --no-deps gateway license-vault notification
# mandatory RabbitMQ publishing retries until bindings exist; start consumers first.
disable_trial() {
    export DLM_PREORDER_RESERVATIONS_ENABLED=false DLM_PREORDER_WALLET_ENABLED=false
    export DLM_PREORDER_STOCK_WAIT_ENABLED=false DLM_PREORDER_STOCK_RESERVATION_ENABLED=false
    docker compose up -d --no-build --no-deps --force-recreate catalog order
}
# Preserve original failure status, do not leave trial checkout enabled after a failure.
trap 'rc=$?; trap - EXIT; if ! disable_trial; then echo "[WARN] Failed to disable trial flags; run disable command manually"; rc=1; fi; exit "$rc"' EXIT
export DLM_PREORDER_RESERVATIONS_ENABLED=true
echo '========== BUILD CATALOG AND ORDER =========='
docker compose up -d --build --no-deps catalog order

wait_services() {
    for i in $(seq 1 60); do
        if curl -fsS --max-time 3 http://localhost:8000/api/catalog/products >/dev/null &&
           curl -fsS --max-time 3 http://localhost:8000/api/licenses/availability/00000000-0000-0000-0000-000000000001 >/dev/null &&
           [[ $(curl -sS --max-time 3 -o /dev/null -w '%{http_code}' http://localhost:8000/api/orders) == 401 ]]; then
            return 0
        fi
        sleep 2
    done
    echo '[FAIL] Services did not become ready'; return 1
}
wait_services
echo '========== RESERVATION AND UNPAID CANCEL =========='
python3 scripts/test-preorder-reservation.py

echo '========== LEGACY PREORDER PAYMENT REGRESSION =========='
export DLM_PREORDER_WALLET_ENABLED=true
docker compose up -d --no-build --no-deps --force-recreate order
wait_services
python3 scripts/test-preorder-payment.py

echo '========== LEGACY WAITING STOCK REGRESSION =========='
export DLM_PREORDER_STOCK_WAIT_ENABLED=true
docker compose up -d --no-build --no-deps --force-recreate order
wait_services
python3 scripts/test-preorder-stock.py

echo '========== CONSOLIDATED PREORDER FINAL =========='
export DLM_PREORDER_STOCK_RESERVATION_ENABLED=true
docker compose up -d --no-build --no-deps --force-recreate order
wait_services
python3 scripts/test-preorder-final.py

echo '========== DISABLE TRIAL FLAGS =========='
disable_trial
trap - EXIT
wait_services
for test in test-wallet-payment.py test-cart-checkout.py test-refund-integration.py test-preorder-plan.py test-preorder-early-inventory.py test-region.py test-warranty.py test-license-serial.py test-inventory-management.py; do
    echo "========== $test =========="
    python3 "scripts/$test"
done

echo '========== FRONTEND ASSERTIONS =========='
bash scripts/test-frontend-extra.sh
cd frontend
npm ci
node --experimental-strip-types --test tests/paymentPolling.test.ts
npm run build
cd ..
git diff --check
docker compose ps
echo '========== PREORDER FINAL SUITE COMPLETED =========='
