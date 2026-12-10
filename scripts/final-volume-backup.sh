#!/usr/bin/env bash
# Isolated local cold-copy rehearsal, never overwrite a live volume.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
[[ ${DLM_FINAL_DEMO:-} == 1 ]] || { echo '[STOP] Explicit local demo downtime approval required'; exit 2; }
host=$(uname -n)
[[ -n "$host" && "$host" != khenserver* && ${CODESPACES:-false} != true ]] || exit 2
python3 scripts/test_local.py
umask 077
mkdir -p backups
out=$(mktemp -d backups/final-volumes-XXXXXXXX)
chmod 700 "$out"
# The existing Postgres image provides GNU tar. No new image or network access.
image=$(docker compose images -q postgres | head -n1)
[[ -n "$image" ]]
[[ -f .env && ! -L .env ]]
cp .env "$out/private.env"; chmod 600 "$out/private.env"
# The private config is necessary for decryption, but could differ from runtime overrides.
# Record actual image IDs and volume names; never dump container environment or inspect output.
declare -A volumes
for spec in 'postgres:/var/lib/postgresql/data' 'rabbitmq:/var/lib/rabbitmq' 'keycloak:/opt/keycloak/data'; do
    service=${spec%%:*}; target=${spec#*:}
    id=$(docker compose ps -q "$service")
    [[ -n "$id" && "$id" != *$'\n'* ]]
    vol=$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "'"$target"'"}}{{if eq .Type "volume"}}{{.Name}}{{end}}{{end}}{{end}}' "$id")
    [[ "$vol" =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]+$ ]]
    volumes[$service]=$vol
    printf '%s\t%s\t%s\n' "$service" "$vol" "$(docker inspect --format '{{.Image}}' "$id")" >> "$out/volume-manifest.tsv"
done
# Require a complete local stack, no silent partial backup.
mapfile -t running < <(docker compose ps --services --status running)
for service in postgres rabbitmq keycloak gateway catalog order license-vault payment support notification; do
    printf '%s\n' "${running[@]}" | grep -Fxq "$service" || { echo "[STOP] $service not running"; exit 2; }
done
stopped=false
scratch=''
restart_original() {
    if [[ "$stopped" == true ]]; then
        docker compose start postgres rabbitmq keycloak || return 1
        docker compose start catalog order license-vault payment support notification gateway || return 1
        bash scripts/check-service-readiness.sh || return 1
        stopped=false
    fi
}
cleanup() {
    local rc=0
    if [[ -n "$scratch" && "$scratch" =~ ^dlm_final_restore_[a-z0-9_]+$ ]]; then
        docker volume rm "$scratch" >/dev/null || rc=1
    fi
    restart_original || rc=1
    return "$rc"
}
trap 'rc=$?; trap - EXIT; cleanup || { echo "[FAIL] Backup cleanup/restart needs manual review"; rc=1; }; exit "$rc"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
echo '[INFO] Local downtime: stopping application writers before infrastructure.'
stopped=true
docker compose stop -t 60 gateway catalog order license-vault payment support notification
docker compose stop -t 60 keycloak rabbitmq postgres
for service in postgres rabbitmq keycloak; do
    id=$(docker compose ps -a -q "$service")
    [[ $(docker inspect --format '{{.State.Running}}' "$id") == false ]]
    # Require a graceful stop; do not silently claim a consistent archive after SIGKILL.
    [[ $(docker inspect --format '{{.State.ExitCode}}' "$id") != 137 ]] || { echo "[FAIL] $service forced stop"; exit 1; }
    file="$out/$service.tar"
    docker run --rm --network none --mount "type=volume,source=${volumes[$service]},target=/source,readonly" --entrypoint tar "$image" --numeric-owner -cpf - -C /source . > "$file" 2>"$out/$service.archive.log"
    [[ -s "$file" ]]
    echo "[PASS] $service cold archive created"
done
# Restart originals before long scratch verification, preserving their existing configuration.
restart_original
for service in postgres rabbitmq keycloak; do
    candidate="dlm_final_restore_${service}_$(date +%s)_${RANDOM}_${RANDOM}"
    if docker volume inspect "$candidate" >/dev/null 2>&1; then echo '[STOP] Scratch volume already exists'; exit 2; fi
    docker volume create "$candidate" >/dev/null
    scratch=$candidate
    docker run --rm -i --network none --mount "type=volume,source=$scratch,target=/restore" --entrypoint tar "$image" --numeric-owner -xpf - -C /restore < "$out/$service.tar" >"$out/$service.restore.log" 2>&1
    docker run --rm -i --network none --mount "type=volume,source=$scratch,target=/restore,readonly" --entrypoint tar "$image" --numeric-owner -df - -C /restore < "$out/$service.tar" >"$out/$service.compare.log" 2>&1
    docker volume rm "$scratch" >/dev/null; scratch=''
    echo "[PASS] $service scratch volume extraction and tar comparison"
done
(cd "$out" && sha256sum ./*.tar private.env volume-manifest.tsv > SHA256SUMS && sha256sum -c SHA256SUMS >/dev/null)
echo '[PASS] Cold archive checksums verified'
echo '[LIMIT] Archive contents restored and compared; no boot of a second application stack or distributed point-in-time guarantee.'
echo "Private recovery evidence: $out (never upload or commit)."
