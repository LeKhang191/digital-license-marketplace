#!/usr/bin/env bash
# Run only in a NEW checkout on a disposable machine or fresh Codespace. No cleanup of existing data.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
[[ ${DLM_CLEAN_INSTALL_DEMO:-} == 1 ]] || { echo '[STOP] DLM_CLEAN_INSTALL_DEMO=1 required'; exit 2; }
[[ ! -e .env && ! -L .env ]] || { echo '[STOP] Existing .env; use a new checkout on an isolated host'; exit 2; }
[[ -z ${DOCKER_HOST:-} && -z ${DOCKER_CONTEXT:-} && -z ${COMPOSE_FILE:-} && -z ${COMPOSE_PROJECT_NAME:-} ]] || { echo '[STOP] Custom Docker/Compose environment'; exit 2; }
for cmd in docker node npm python3 curl openssl; do
    command -v "$cmd" >/dev/null || { echo "[STOP] Missing prerequisite: $cmd"; exit 2; }
done
case $(node -p 'process.versions.node.split(".")[0]') in
    24|26) ;;
    *) echo '[STOP] Node.js 24 or 26 required'; exit 2;;
esac
docker compose version >/dev/null
docker info >/dev/null
[[ ! -e frontend/.env.local && ! -L frontend/.env.local ]] || { echo '[STOP] Existing frontend/.env.local; use a fresh checkout'; exit 2; }
context=$(docker context show)
[[ $(docker context inspect "$context" --format '{{.Endpoints.docker.Host}}') == unix://* ]] || { echo '[STOP] Local Docker socket required'; exit 2; }
project=$(basename "$PWD" | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9_-]//g;s/^[^a-z0-9]*//')
[[ -n "$project" ]] || exit 2
[[ -z $(docker ps -aq --filter "label=com.docker.compose.project=$project") ]] || { echo '[STOP] Existing project containers'; exit 2; }
[[ -z $(docker volume ls -q --filter "label=com.docker.compose.project=$project") ]] || { echo '[STOP] Existing project volumes'; exit 2; }
# The default Compose names must also be absent, even if labels are missing.
for suffix in pg_data rabbitmq_data kc_data; do
    if docker volume inspect "${project}_${suffix}" >/dev/null 2>&1; then echo '[STOP] Existing named volume'; exit 2; fi
done
python3 - <<'PY'
import socket
for port in (8000,8081,15672,5173,8002):
    with socket.socket() as s:
        try: s.bind(('127.0.0.1',port))
        except OSError: raise SystemExit(f'[STOP] Port {port} already occupied; do not stop existing stack automatically')
PY
export SMTP_ENABLED=false JIRA_ENABLED=false KINGUIN_MODE=Disabled CHEAPSHARK_SCHEDULED_SYNC_ENABLED=false
export DLM_ACTIVATION_MOCK_ENABLED=false DLM_PROMOTION_PRICING_ENABLED=false DLM_PREORDER_RESERVATIONS_ENABLED=false
# Resolve frontend dependencies before creating any backend volumes.
(cd frontend && npm ci)
bash scripts/install.sh
# In Codespaces install.sh's exported COMPOSE_FILE is local to that process; use matching overlay here.
if [[ ${CODESPACES:-false} == true ]]; then export COMPOSE_FILE=docker-compose.yml:docker-compose.auth-proxy.yml; fi
bash scripts/check-service-readiness.sh
DLM_FRESH_AUTH=1 python3 scripts/configure-fresh-auth.py
if [[ ${CODESPACES:-false} != true ]]; then
    (umask 077; cp frontend/.env.example frontend/.env.local)
fi
bash scripts/migrate.sh
bash scripts/check-service-readiness.sh
(cd frontend && npm test && npm run build)
bash scripts/test-frontend-extra.sh
[[ $(docker compose exec -T notification printenv Smtp__Enabled) == false ]]
echo '[PASS] Fresh install and repeat migrations, readiness, frontend build'
echo '[MANUAL] Browser login, demo accounts/stock and Codespaces forwarding still require acceptance.'
echo '========== CLEAN INSTALL SUITE COMPLETED =========='
