#!/usr/bin/env bash
# Local isolated restore rehearsal; never overwrite or drop a real application DB.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
python3 scripts/test_local.py
[[ ${DLM_RELEASE_DEMO:-} == 1 ]] || { echo '[STOP] Explicit isolated local demo confirmation required (DLM_RELEASE_DEMO=1).'; exit 2; }
umask 077
mkdir -p backups
out=$(mktemp -d backups/release-XXXXXXXX)
chmod 700 "$out"
clone=''
cleanup() {
    if [[ -n "$clone" && "$clone" =~ ^dlm_release_restore_[a-z0-9_]+$ ]]; then
        docker compose exec -T postgres dropdb -U app --if-exists "$clone" >/dev/null 2>&1 || { echo '[FAIL] Scratch database cleanup failed; inspect manually.'; return 1; }
    fi
}
trap 'rc=$?; trap - EXIT; cleanup || rc=1; exit "$rc"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
for db in catalog_db order_db payment_db license_db support_db notification_db; do
    echo "===== BACKUP + RESTORE: $db ====="
    dump="$out/$db.dump"
    # Dump contents and database errors may contain sensitive data; keep files private.
    if ! docker compose exec -T postgres pg_dump -U app -Fc "$db" > "$dump" 2>"$out/$db.dump-error.log"; then
        echo '[FAIL] pg_dump failed; private evidence kept locally'; exit 1
    fi
    [[ -s "$dump" ]]
    docker compose exec -T postgres pg_restore --list < "$dump" > "$out/$db.toc" 2>"$out/$db.list-error.log"
    candidate="dlm_release_restore_${db}_$(date +%s)_${RANDOM}_${RANDOM}"
    # Set cleanup target only after successful creation; never remove a pre-existing DB.
    docker compose exec -T postgres createdb -U app "$candidate" >/dev/null
    clone=$candidate
    if ! docker compose exec -T postgres pg_restore -U app --exit-on-error --single-transaction --no-owner --no-privileges -d "$clone" < "$dump" >"$out/$db.restore.log" 2>&1; then
        echo '[FAIL] pg_restore failed; private evidence kept locally'; exit 1
    fi
    case "$db" in
        catalog_db) tables='products wishlist_items wishlist_alerts promotion_drafts';;
        order_db) tables='orders order_items promotion_holds';;
        payment_db) tables='payments wallets wallet_transactions';;
        license_db) tables='license_keys license_import_batches inventory_movements';;
        support_db) tables='support_tickets support_messages';;
        notification_db) tables='notification_messages';;
    esac
    for tbl in $tables; do
        count=$(docker compose exec -T postgres psql -X -U app -d "$clone" -v ON_ERROR_STOP=1 -Atc "SELECT count(*) FROM $tbl" 2>>"$out/$db.restore.log")
        [[ $count =~ ^[0-9]+$ ]] || { echo '[FAIL] Restored table not readable'; exit 1; }
        printf '%s\t%s\n' "$tbl" "$count" >> "$out/$db.restored-counts.tsv"
    done
    cleanup; clone=''
    echo "[PASS] $db dump, full restore to scratch DB, required tables readable, scratch removed"
done
(cd "$out" && sha256sum ./*.dump > SHA256SUMS && sha256sum --check SHA256SUMS >/dev/null)
echo '[PASS] Six dump checksums verified'
echo "Private backup directory: $out (do not upload or commit)."
echo '[LIMIT] Separate DB snapshots; not a coordinated point-in-time recovery, Keycloak volume/keys not backed up.'
