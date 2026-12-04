#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3 scripts/test_local.py
export DLM_TEST_PASSWORD="${DLM_TEST_PASSWORD:-123}"
# Local fixture expects the ordinary catalog price; don't enable trial promotion pricing here.
export DLM_PROMOTION_PRICING_ENABLED=false
mkdir -p backups
docker compose exec -T postgres pg_dump -U app -Fc catalog_db > "backups/catalog-wishlist-$(date +%Y%m%d-%H%M%S).dump"
echo '========== MIGRATION =========='
docker compose stop catalog
bash scripts/migrate.sh
echo '========== BUILD =========='
docker compose up -d --build --no-deps catalog gateway
for i in $(seq 1 60); do
  if curl -fsS --max-time 3 http://localhost:8000/api/catalog/products >/dev/null && [[ $(curl -sS --max-time 3 -o /dev/null -w '%{http_code}' http://localhost:8000/api/catalog/wishlist) == 401 ]]; then break; fi
  if [[ "$i" == 60 ]]; then echo '[FAIL] Gateway/catalog not ready'; exit 1; fi
  sleep 2
done
echo '========== WISHLIST =========='
python3 scripts/test-wishlist.py
echo '========== FRONTEND =========='
bash scripts/test-frontend-extra.sh
(cd frontend && npm ci && npm run build)
git diff --check
docker compose ps
echo '========== WISHLIST SUITE COMPLETED =========='
