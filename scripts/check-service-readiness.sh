#!/usr/bin/env bash
# Bounded readiness checks after installation/rebuild; do not send credentials.
set -euo pipefail
cd "$(dirname "$0")/.."
for i in $(seq 1 60); do
    if curl -fsS --max-time 4 'http://127.0.0.1:8000/api/catalog/products?pageSize=1' >/dev/null 2>&1 &&
       curl -fsS --max-time 4 'http://127.0.0.1:8000/api/licenses/availability/00000000-0000-0000-0000-000000000001' >/dev/null 2>&1 &&
       [[ $(curl -s --max-time 4 -o /dev/null -w '%{http_code}' 'http://127.0.0.1:8000/api/orders') == 401 ]] &&
       docker compose exec -T notification test -f /tmp/notification-ready >/dev/null 2>&1 &&
       discovery=$(curl -fsS --max-time 4 'http://127.0.0.1:8081/realms/marketplace/.well-known/openid-configuration' 2>/dev/null); then
        if [[ ${CODESPACES:-false} == true ]]; then
            expected="https://${CODESPACE_NAME:?}-8081.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:?}/realms/marketplace"
        else
            expected=''
        fi
        if printf '%s' "$discovery" | python3 -c 'import json,sys; from urllib.parse import urlsplit; d=json.load(sys.stdin); u=d.get("issuer", ""); assert urlsplit(u).scheme in ("http","https") and u.endswith("/realms/marketplace") and d.get("token_endpoint"); assert not sys.argv[1] or u==sys.argv[1]' "$expected" 2>/dev/null; then
            echo '[PASS] Catalog, license availability, anonymous order denial, Notification consumer, Keycloak discovery ready'
            exit 0
        fi
    fi
    sleep 2
done
echo '[FAIL] Gateway/Keycloak/Notification readiness deadline exceeded. Inspect docker compose ps and private logs.' >&2
exit 1
