#!/usr/bin/env bash
# Run individual existing suites against an isolated local demo stack, never khenserver public.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ ${1:-} == --list ]]; then
  printf '%s\n' scripts/test-*.py scripts/test-*.sh
  exit 0
fi
suite=${1:-}
[[ $suite =~ ^test-[a-z0-9-]+\.(py|sh)$ && -f scripts/$suite ]] || { echo 'Usage: bash scripts/demo-regression.sh --list | test-NAME.py'; exit 2; }
[[ ${DLM_DEMO_ONLY:-} == 1 ]] || { echo 'STOP: export DLM_DEMO_ONLY=1 only on isolated local demo stack.'; exit 2; }
host=$(uname -n) || exit 2
if [[ -z "$host" || "$host" == khenserver* || ${COMPOSE_FILE:-} == *tailscale* || ${COMPOSE_FILE:-} == *vps* ]]; then echo 'STOP: public deployment detected'; exit 2; fi
export API_BASE=http://127.0.0.1:8000 API_URL=http://127.0.0.1:8000/api KEYCLOAK_URL=http://localhost:8081
read -rp "Run $suite on isolated local demo database (may mutate data/stop services)? Type TEST: " confirm
[[ $confirm == TEST ]] || exit 2
if [[ $suite == test-vnpay-reliability.py || $suite == test-vnpay-rollback.py ]]; then
  docker compose exec -T payment sh -c 'test "$VnPay__TmnCode" = TEST0001' || { echo 'STOP: synthetic merchant required'; exit 2; }
  [[ ${VNPAY_TMN_CODE:-} == TEST0001 && -n ${VNPAY_HASH_SECRET:-} ]] || { echo 'STOP: set synthetic merchant and secret in local test shell'; exit 2; }
fi
umask 077
out="$HOME/.dlm-demo-evidence/regression"; mkdir -p "$out"
file="$out/$(date +%Y%m%d-%H%M%S)-${suite%.*}.txt"
args=(); [[ $suite != test-support-topics.py ]] || args=(--demo)
runner=python3; [[ $suite != *.sh ]] || runner=bash
set +e
"$runner" "scripts/$suite" "${args[@]}" 2>&1 | tee "$file"
rc=${PIPESTATUS[0]}
set -e
printf '\nSUITE_EXIT=%s (review assertions; exit zero alone is not full PASS)\n' "$rc" | tee -a "$file"
printf '%s\t%s\t%s\n' "$(date -Is)" "$suite" "$rc" >> "$out/summary.tsv"
echo "Private log: $file; redact secrets/key before sharing."
exit "$rc"
