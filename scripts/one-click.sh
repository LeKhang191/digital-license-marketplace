#!/usr/bin/env bash
# Fresh local/Codespaces installation only. Never use against an existing stack.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
case "${1:-}" in
  --serve|'') ;;
  *) echo 'Usage: bash scripts/one-click.sh [--serve]'; exit 2;;
esac
[[ $# -le 1 ]] || exit 2
DLM_CLEAN_INSTALL_DEMO=1 bash scripts/test-final-install.sh
if [[ ${1:-} == --serve ]]; then
    cd frontend
    if [[ ${CODESPACES:-false} == true ]]; then
        exec npm run dev -- --host 0.0.0.0
    else
        exec npm run dev -- --host 127.0.0.1
    fi
fi
echo 'Start frontend: cd frontend && npm run dev -- --host 127.0.0.1'
echo 'In Codespaces use --host 0.0.0.0 and private forwarded port 5173.'
