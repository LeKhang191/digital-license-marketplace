#!/usr/bin/env bash
# Read-only DLM terminal dashboard. No ANSI colors, no external dependencies.
set -uo pipefail
# Works from repository root, a subdirectory, or an external Downloads copy.
# DLM_ROOT can explicitly select the correct checkout. COMPOSE_FILE and
# COMPOSE_PROJECT_NAME are respected for existing deployment overlays.
if [[ -n ${DLM_ROOT:-} ]]; then
    cd "$DLM_ROOT" || exit 2
else
    root=$PWD
    while [[ ! -f "$root/docker-compose.yml" && ! -f "$root/compose.yml" && ! -f "$root/compose.yaml" && ! -f "$root/docker-compose.yaml" && "$root" != / ]]; do
        root=$(dirname "$root")
    done
    if [[ "$root" == / ]]; then
        root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd) || exit 2
    fi
    cd "$root" || exit 2
fi
if [[ ! -f docker-compose.yml && ! -f compose.yml && ! -f compose.yaml && ! -f docker-compose.yaml ]]; then
    printf 'Run from DLM repository root, or set DLM_ROOT=/path/to/project.\n' >&2
    exit 2
fi
umask 077
compose=(docker compose --ansi never)
if [[ -z ${COMPOSE_FILE:-} && ${CODESPACES:-false} == true && -f docker-compose.auth-proxy.yml && -f docker-compose.yml ]]; then
    compose+=(-f docker-compose.yml -f docker-compose.auth-proxy.yml)
fi
# Explicit psql formatting keeps exports consistent even without a TTY.
query() {
    local db=$1 sql=$2
    "${compose[@]}" exec -T postgres sh -c 'PGOPTIONS="-c default_transaction_read_only=on -c statement_timeout=15000" psql -X -q -v ON_ERROR_STOP=1 -P linestyle=unicode -P border=2 -P pager=off -P null=- -U "$POSTGRES_USER" -d "$1" -c "$2"' sh "$db" "$sql" </dev/null
}
# Database introspection reads the live schema, not a hardcoded row count.
DBS=(catalog_db order_db payment_db license_db support_db notification_db)
query_input() {
    local db=$1
    "${compose[@]}" exec -T -e PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=15000' postgres psql -X -q -v ON_ERROR_STOP=1 -P linestyle=unicode -P border=2 -P pager=off -P null=- -U app -d "$db" -f -
}
db_tables() {
    local db rc=0
    for db in "${DBS[@]}"; do
        section "$db / Tables"
        query "$db" "SELECT table_name AS \"Table\", CASE WHEN table_name='__EFMigrationsHistory' THEN 'EF migrations' ELSE 'Application' END AS \"Kind\" FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY table_name;" || rc=1
    done
    return "$rc"
}
db_counts() {
    local db rc=0
    for db in "${DBS[@]}"; do
        section "$db / Exact row counts"
        query_input "$db" <<'SQL' || rc=1
SELECT string_agg(format('SELECT %L AS "Table", count(*) AS "Rows" FROM %I.%I', table_name, table_schema, table_name), ' UNION ALL ' ORDER BY table_name) || ' ORDER BY 1;'
FROM information_schema.tables
WHERE table_schema='public' AND table_type='BASE TABLE'
  AND table_name <> '__EFMigrationsHistory'
HAVING count(*) > 0
\gexec
SQL
    done
    return "$rc"
}
db_check() {
    local db expected values table rc=0
    for db in "${DBS[@]}"; do
        case "$db" in
            catalog_db) expected="products" ;;
            order_db) expected="orders order_items refund_operations fulfillment_results outbox_messages partner_order_requests partner_webhook_endpoints partner_webhook_deliveries" ;;
            payment_db) expected="payments refunds wallets wallet_transactions wallet_topups partner_wallet_topups outbox_messages" ;;
            license_db) expected="license_keys suppliers license_import_batches license_replacements allocation_results license_refund_guards supplier_api_configurations supplier_product_mappings kinguin_mock_orders" ;;
            support_db) expected="support_tickets support_messages support_external_links" ;;
            notification_db) expected="notification_messages" ;;
        esac
        section "$db / Expected application tables (source snapshot)"
        values=""
        for table in $expected; do
            values+="${values:+,}('$table')"
        done
        query "$db" "WITH expected(name) AS (VALUES $values), actual AS (SELECT table_name::text AS name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' AND table_name <> '__EFMigrationsHistory') SELECT coalesce(e.name,a.name) AS \"Table\", CASE WHEN e.name IS NULL THEN 'EXTRA' WHEN a.name IS NULL THEN 'MISSING' ELSE 'OK' END AS \"Check\" FROM expected e FULL JOIN actual a USING (name) ORDER BY 1;" || rc=1
    done
    section 'Notification / Detail column check'
    query notification_db "SELECT CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='notification_messages' AND column_name='Detail') THEN 'OK' ELSE 'MISSING - check migrations' END AS \"Detail column\";" || rc=1
    return "$rc"
}
db_schema() {
    local db rc=0
    for db in "${DBS[@]}"; do
        section "$db / Columns"
        query "$db" "SELECT table_name AS \"Table\", column_name AS \"Column\", data_type AS \"Type\", is_nullable AS \"Nullable\" FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name, ordinal_position;" || rc=1
        section "$db / Constraints"
        query "$db" "SELECT table_name AS \"Table\", constraint_type AS \"Type\", constraint_name AS \"Constraint\" FROM information_schema.table_constraints WHERE table_schema='public' AND constraint_type IN ('PRIMARY KEY','FOREIGN KEY','UNIQUE','CHECK') ORDER BY table_name, constraint_type, constraint_name;" || rc=1
    done
    return "$rc"
}
section() { printf '\n%s\n%s\n' '============================================================' "$*"; }
# Fixed allowlist: never display credentials or raw payloads.

# RABBITMQ DASHBOARD V2
# Read-only monitoring, Unicode tables, no ANSI colors.

rabbit_table() {
    "${compose[@]}" exec -T rabbitmq \
        rabbitmqctl -q "$@" --formatter json </dev/null |
    python3 -c '
import json
import sys

rows = json.load(sys.stdin)

if not rows:
    print("(0 records)")
    sys.exit(0)

keys = list(rows[0])

aliases = {
    "name": "Name",
    "messages_ready": "Ready",
    "messages_unacknowledged": "Unack",
    "consumers": "Consumers",
    "source_name": "Exchange",
    "destination_name": "Destination",
    "destination_kind": "Kind",
    "routing_key": "Routing Key",
    "consumer_tag": "Consumer",
    "queue_name": "Queue",
    "ack_required": "ACK",
    "prefetch_count": "Prefetch"
}

headers = [aliases.get(k, k.title()) for k in keys]

def clean(value):
    if value is None or value == "":
        return "-"
    return str(value).replace("\n", " ").replace("\r", " ")

data = [[clean(row.get(k)) for k in keys] for row in rows]

widths = [
    max(len(headers[i]), max(len(row[i]) for row in data))
    for i in range(len(keys))
]

def border(left, middle, right):
    return left + middle.join("─" * (w + 2) for w in widths) + right

def line(row):
    return "│ " + " │ ".join(
        value.ljust(widths[i])
        for i, value in enumerate(row)
    ) + " │"

print(border("┌", "┬", "┐"))
print(line(headers))
print(border("├", "┼", "┤"))

for row in data:
    print(line(row))

print(border("└", "┴", "┘"))
print(f"({len(data)} records)")
'
}

rabbit_queues() {
    section 'RabbitMQ / All Queues'
    printf '%s\n' 'Ready: waiting messages' \
        'Unack: messages being processed' \
        'Consumers: active workers'
    rabbit_table list_queues \
        name messages_ready messages_unacknowledged consumers
}

rabbit_filtered() {
    local mode=$1

    "${compose[@]}" exec -T rabbitmq \
        rabbitmqctl -q list_queues \
        name messages_ready messages_unacknowledged consumers \
        --formatter json </dev/null |
    python3 -c '
import json, sys
mode = sys.argv[1]
rows = json.load(sys.stdin)
rows = [
    r for r in rows
    if r["name"].endswith(".dead") == (mode == "dead")
]

headers = ["Queue", "Ready", "Unack", "Consumers"]
data = [
    [str(r[k]) for k in (
        "name", "messages_ready",
        "messages_unacknowledged", "consumers"
    )] for r in rows
]

widths = [
    max([len(h)] + [len(r[i]) for r in data])
    for i, h in enumerate(headers)
]

def border(a,b,c):
    return a + b.join("─"*(w+2) for w in widths) + c

def line(row):
    return "│ " + " │ ".join(
        x.ljust(widths[i]) for i,x in enumerate(row)
    ) + " │"

print(border("┌","┬","┐"))
print(line(headers))
print(border("├","┼","┤"))
for row in data:
    print(line(row))
print(border("└","┴","┘"))
print(f"({len(rows)} queues)")
' "$mode"
}

rabbit_overview() {
    section 'RabbitMQ / Overview'

    "${compose[@]}" exec -T rabbitmq \
        rabbitmqctl -q list_queues \
        name messages_ready messages_unacknowledged consumers \
        --formatter json </dev/null |
    python3 -c '
import json, sys
rows = json.load(sys.stdin)
dead = [r for r in rows if r["name"].endswith(".dead")]

stats = [
    ("Total queues", len(rows)),
    ("Application queues", len(rows)-len(dead)),
    ("Dead-letter queues", len(dead)),
    ("Total ready messages", sum(r["messages_ready"] for r in rows)),
    ("Unacknowledged", sum(r["messages_unacknowledged"] for r in rows)),
    ("Active consumers", sum(r["consumers"] for r in rows)),
    ("Dead-letter messages", sum(r["messages_ready"] for r in dead))
]

print("┌──────────────────────────┬──────────┐")
print("│ Metric                   │ Value    │")
print("├──────────────────────────┼──────────┤")
for k,v in stats:
    print(f"│ {k:<24} │ {v:>8} │")
print("└──────────────────────────┴──────────┘")
'
}

rabbit_report() {
    local file rc=0
    mkdir -p reports || return 1
    file=$(mktemp "reports/rabbitmq-$(date +%Y%m%d-%H%M%S)-XXXXXX.txt") || return 1

    {
        printf 'RabbitMQ Read-only Report\n'
        date
        for cmd in rabbit-overview rabbit-active rabbit-dead \
            rabbit-exchanges rabbit-bindings rabbit-consumers \
            rabbit-connections rabbit-channels; do
            run "$cmd" || {
                printf '[ERROR] %s\n' "$cmd"
                rc=1
            }
        done
    } > "$file" 2>&1

    printf 'Report: %s\n' "$file"
    return "$rc"
}

rabbit_menu() {
    local choice
    while true; do
        section 'SYSTEM MANAGEMENT / RABBITMQ'
        cat <<'MENU'
01  Overview - Tong quan RabbitMQ
02  Application Queues - Queue xu ly nghiep vu
03  Dead Letter Queues - Message xu ly that bai
04  Exchanges - Phan phoi su kien
05  Bindings - Dinh tuyen su kien
06  Consumers - Worker xu ly message
07  Connections - Ket noi microservice
08  Channels - Kenh giao tiep RabbitMQ
09  Export Report - Xuat bao cao TXT
00  Back
MENU

        read -r -p 'Option: ' choice || return 0

        case "$choice" in
            1|01) run rabbit-overview ;;
            2|02) run rabbit-active ;;
            3|03) run rabbit-dead ;;
            4|04) run rabbit-exchanges ;;
            5|05) run rabbit-bindings ;;
            6|06) run rabbit-consumers ;;
            7|07) run rabbit-connections ;;
            8|08) run rabbit-channels ;;
            9|09) run rabbit-export ;;
            0|00) return 0 ;;
            *) continue ;;
        esac

        read -r -p 'Press Enter to return...' _ || return 0
    done
}

run() {
    case "$1" in
        suppliers)
            section 'Suppliers'
            printf "%s\n" 'Database: license_db | Table: suppliers' 'Danh sach nha cung cap; khong hien thong tin lien he'
            query license_db 'SELECT "Id", "Name", "IsActive", "CreatedAtUtc", "UpdatedAtUtc" FROM public.suppliers ORDER BY "UpdatedAtUtc" DESC LIMIT 30;' ;;
        import-batches)
            section 'License Import Batches'
            printf "%s\n" 'Database: license_db | Table: license_import_batches' 'Lo nhap, gia von VND, so key hop le/trung/loi'
            query license_db 'SELECT "Id", "ProductId", "SupplierName", "Method", "UnitCostVnd", "Total", "Imported", "Duplicates", "Invalid", "CreatedAtUtc" FROM public.license_import_batches ORDER BY "CreatedAtUtc" DESC LIMIT 30;' ;;
        supplier-configs)
            section 'Supplier API Configuration Metadata'
            printf "%s\n" 'Database: license_db | Table: supplier_api_configurations' 'Khong hien API key'
            query license_db 'SELECT "Provider", "UpdatedAtUtc" FROM public.supplier_api_configurations ORDER BY "Provider" LIMIT 30;' ;;
        supplier-mappings)
            section 'Supplier Product Mappings'
            printf "%s\n" 'Database: license_db | Table: supplier_product_mappings' 'Mapping san pham; khong hien credential'
            query license_db 'SELECT "Provider", "Mode", "ProductId", "SupplierProductId" FROM public.supplier_product_mappings ORDER BY "Provider", "Mode", "ProductId" LIMIT 30;' ;;
        wallet-topups)
            section 'Customer Wallet Topups'
            printf "%s\n" 'Database: payment_db | Table: wallet_topups' 'Nap vi VND'
            query payment_db 'SELECT "Id", "Amount", "Status", "CreatedAtUtc", "PaidAtUtc" FROM public.wallet_topups ORDER BY "CreatedAtUtc" DESC LIMIT 30;' ;;
        partner-topups)
            section 'Partner Wallet Topups'
            printf "%s\n" 'Database: payment_db | Table: partner_wallet_topups' 'Nap vi B2B VND; khong hien idempotency key'
            query payment_db 'SELECT "Id", "PartnerId", "Amount", "BalanceAfter", "WalletTransactionId", "CreatedAtUtc" FROM public.partner_wallet_topups ORDER BY "CreatedAtUtc" DESC LIMIT 30;' ;;
        partner-orders)
            section 'Partner Orders'
            printf "%s\n" 'Database: order_db | Table: partner_order_requests' 'Lien ket Partner va Order; khong hien idempotency key/hash'
            query order_db 'SELECT "Id", "PartnerId", "OrderId", "CreatedAtUtc" FROM public.partner_order_requests ORDER BY "CreatedAtUtc" DESC LIMIT 30;' ;;
        partner-webhooks)
            section 'Partner Webhook Endpoints'
            printf "%s\n" 'Database: order_db | Table: partner_webhook_endpoints' 'Khong hien URL hoac signing secret'
            query order_db 'SELECT "PartnerId", "IsActive", "CreatedAtUtc", "UpdatedAtUtc" FROM public.partner_webhook_endpoints ORDER BY "UpdatedAtUtc" DESC LIMIT 30;' ;;
        partner-deliveries)
            section 'Partner Webhook Deliveries'
            printf "%s\n" 'Database: order_db | Table: partner_webhook_deliveries' 'Trang thai gui webhook; khong hien payload/loi chi tiet'
            query order_db 'SELECT "Id", "PartnerId", "OrderId", "EventType", "Status", "AttemptCount", "LastStatusCode", "DeliveredAtUtc" FROM public.partner_webhook_deliveries ORDER BY "CreatedAtUtc" DESC LIMIT 30;' ;;
        products)
            section Products
            printf "%s\n" 'Database: catalog_db | Table: products' 'UUID day du; gia VND'
            query catalog_db 'SELECT "Id", "Name", "Category", "Price", "IsActive", to_char("CreatedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "CreatedAt (VN)" FROM public.products ORDER BY "CreatedAtUtc" DESC LIMIT 30;' ;;
        active-products)
            section 'Active Products'
            printf "%s\n" 'Database: catalog_db | Table: products' 'San pham dang hoat dong; gia VND'
            query catalog_db 'SELECT "Id", "Name", "Category", "Price" FROM public.products WHERE "IsActive" ORDER BY "CreatedAtUtc" DESC LIMIT 30;' ;;
        inactive-products)
            section 'Inactive Products'
            printf "%s\n" 'Database: catalog_db | Table: products' 'San pham ngung hoat dong; gia VND'
            query catalog_db 'SELECT "Id", "Name", "Category", "Price" FROM public.products WHERE NOT "IsActive" ORDER BY "CreatedAtUtc" DESC LIMIT 30;' ;;
        categories)
            section 'Category Statistics'
            printf "%s\n" 'Database: catalog_db | Table: products' 'Dem san pham theo danh muc'
            query catalog_db 'SELECT "Category", count(*) AS "Total", count(*) FILTER (WHERE "IsActive") AS "Active" FROM public.products GROUP BY 1 ORDER BY 1;' ;;
        licenses)
            section 'License Inventory'
            printf "%s\n" 'Database: license_db | Table: license_keys' 'Ton kho theo san pham va trang thai'
            query license_db 'SELECT "ProductId", "Status", count(*) AS "Qty" FROM public.license_keys GROUP BY 1,2 ORDER BY 1,2;' ;;
        license-records)
            section 'License Records'
            printf "%s\n" 'Database: license_db | Table: license_keys' 'Khong hien key hoac fingerprint'
            query license_db 'SELECT "Id", "ProductId", "ImportBatchId", "Status", "OrderId", "RevealedAtUtc", to_char("CreatedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "CreatedAt (VN)", to_char("AssignedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "AssignedAt (VN)" FROM public.license_keys ORDER BY "CreatedAtUtc" DESC LIMIT 30;' ;;
        allocations)
            section 'Allocation Results'
            printf "%s\n" 'Database: license_db | Table: allocation_results' 'Ket qua cap phat; khong hien payload'
            query license_db 'SELECT "OrderId", "Status", "RetryCount", to_char("ProcessedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "ProcessedAt (VN)", to_char("PublishedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "PublishedAt (VN)" FROM public.allocation_results ORDER BY "ProcessedAtUtc" DESC LIMIT 30;' ;;
        replacements)
            section 'Replacement History'
            printf "%s\n" 'Database: license_db | Table: license_replacements' 'Lich su doi license'
            query license_db 'SELECT "TicketId", "OrderId", "OldLicenseId", "NewLicenseId", to_char("CreatedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "CreatedAt (VN)" FROM public.license_replacements ORDER BY "CreatedAtUtc" DESC LIMIT 30;' ;;
        refund-guards)
            section 'Refund Guards'
            printf "%s\n" 'Database: license_db | Table: license_refund_guards' 'Bao ve hoan tien'
            query license_db 'SELECT "OrderId", "RequestId", "Mode", "Status", to_char("CreatedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "CreatedAt (VN)", to_char("FinalizedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "FinalizedAt (VN)" FROM public.license_refund_guards ORDER BY "CreatedAtUtc" DESC LIMIT 30;' ;;
        orders)
            section 'All Orders'
            printf "%s\n" 'Database: order_db | Table: orders' 'Tong tien VND; khong hien email'
            query order_db 'SELECT "Id", "TotalAmount", "Status", "PaymentMethod", to_char("CreatedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "CreatedAt (VN)", to_char("PaidAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "PaidAt (VN)" FROM public.orders ORDER BY "CreatedAtUtc" DESC LIMIT 30;' ;;
        order-items)
            section 'Order Items'
            printf "%s\n" 'Database: order_db | Table: order_items, orders' 'Chi tiet san pham trong don; gia VND'
            query order_db 'SELECT i."OrderId", i."ProductId", i."Price" FROM public.order_items i JOIN public.orders o ON o."Id"=i."OrderId" ORDER BY o."CreatedAtUtc" DESC, i."Id" LIMIT 30;' ;;
        order-stats)
            section 'Order Statistics'
            printf "%s\n" 'Database: order_db | Table: orders' 'Dem don theo trang thai'
            query order_db 'SELECT "Status", count(*) AS "Total" FROM public.orders GROUP BY 1 ORDER BY 1;' ;;
        fulfillment)
            section 'Fulfillment Results'
            printf "%s\n" 'Database: order_db | Table: fulfillment_results' 'Ket qua giao hang'
            query order_db 'SELECT "OrderId", "Status", to_char("ProcessedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "ProcessedAt (VN)" FROM public.fulfillment_results ORDER BY "ProcessedAtUtc" DESC LIMIT 30;' ;;
        order-outbox)
            section 'Order Outbox'
            printf "%s\n" 'Database: order_db | Table: outbox_messages' 'Metadata su kien'
            query order_db 'SELECT "Id", "AggregateId", "RoutingKey", "RetryCount", to_char("CreatedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "CreatedAt (VN)", to_char("PublishedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "PublishedAt (VN)" FROM public.outbox_messages ORDER BY "CreatedAtUtc" DESC LIMIT 30;' ;;
        payments)
            section Payments
            printf "%s\n" 'Database: payment_db | Table: payments' 'Thanh toan VND'
            query payment_db 'SELECT "Id", "OrderId", "Amount", "Status", "PaymentMethod", to_char("CreatedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "CreatedAt (VN)", to_char("PaidAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "PaidAt (VN)" FROM public.payments ORDER BY "CreatedAtUtc" DESC LIMIT 30;' ;;
        wallets)
            section Wallets
            printf "%s\n" 'Database: payment_db | Table: wallets' 'So du VND; khong hien CustomerId'
            query payment_db 'SELECT "Id", "Balance", to_char("UpdatedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "UpdatedAt (VN)" FROM public.wallets ORDER BY "UpdatedAtUtc" DESC LIMIT 30;' ;;
        wallet-transactions)
            section 'Wallet Transactions'
            printf "%s\n" 'Database: payment_db | Table: wallet_transactions' 'Bien dong VND'
            query payment_db 'SELECT "WalletId", "Type", "Amount", "BalanceAfter", "ReferenceId", to_char("CreatedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "CreatedAt (VN)" FROM public.wallet_transactions ORDER BY "CreatedAtUtc" DESC LIMIT 30;' ;;
        refunds)
            section 'Refund History'
            printf "%s\n" 'Database: payment_db | Table: refunds' 'Hoan tien VND'
            query payment_db 'SELECT "Id", "PaymentId", "Amount", "Status", to_char("CreatedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "CreatedAt (VN)", to_char("CompletedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "CompletedAt (VN)" FROM public.refunds ORDER BY "CreatedAtUtc" DESC LIMIT 30;' ;;
        refund-operations)
            section 'Refund Operations'
            printf "%s\n" 'Database: order_db | Table: refund_operations' 'Tien trinh hoan tien'
            query order_db 'SELECT "OrderId", "Mode", "Status", "RetryCount", to_char("UpdatedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "UpdatedAt (VN)" FROM public.refund_operations ORDER BY "UpdatedAtUtc" DESC LIMIT 30;' ;;
        payment-outbox)
            section 'Payment Outbox'
            printf "%s\n" 'Database: payment_db | Table: outbox_messages' 'Metadata su kien'
            query payment_db 'SELECT "Id", "AggregateId", "RoutingKey", "RetryCount", to_char("CreatedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "CreatedAt (VN)", to_char("PublishedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "PublishedAt (VN)" FROM public.outbox_messages ORDER BY "CreatedAtUtc" DESC LIMIT 30;' ;;
        tickets)
            section 'Support Tickets'
            printf "%s\n" 'Database: support_db | Table: support_tickets' 'Metadata ticket; khong hien noi dung'
            query support_db 'SELECT "Id", "OrderId", "LicenseId", "Category", "Status", "AssignedRole", "ResolutionOutcome", to_char("UpdatedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "UpdatedAt (VN)" FROM public.support_tickets ORDER BY "UpdatedAtUtc" DESC LIMIT 30;' ;;
        ticket-stats)
            section 'Ticket Statistics'
            printf "%s\n" 'Database: support_db | Table: support_tickets' 'Dem ticket theo trang thai'
            query support_db 'SELECT "Status", count(*) AS "Total" FROM public.support_tickets GROUP BY 1 ORDER BY 1;' ;;
        messages)
            section 'Support Messages'
            printf "%s\n" 'Database: support_db | Table: support_messages' 'Metadata; khong hien noi dung'
            query support_db 'SELECT "TicketId", "SenderRole", to_char("CreatedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "CreatedAt (VN)" FROM public.support_messages ORDER BY "CreatedAtUtc" DESC LIMIT 30;' ;;
        notifications)
            section Notifications
            printf "%s\n" 'Database: notification_db | Table: notification_messages' 'Metadata; khong hien email'
            query notification_db 'SELECT "OrderId", "Type", "Status", "RetryCount", to_char("CreatedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "CreatedAt (VN)", to_char("SentAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "SentAt (VN)" FROM public.notification_messages ORDER BY "CreatedAtUtc" DESC LIMIT 30;' ;;
        kinguin)
            section 'Kinguin Import History'
            printf "%s\n" 'Database: license_db | Table: kinguin_mock_orders' 'MOCK ONLY; chi phi mo phong EUR'
            query license_db 'SELECT "Id", "SupplierProductId", "Quantity", "TotalCost", "Status", to_char("CreatedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "CreatedAt (VN)" FROM public.kinguin_mock_orders ORDER BY "CreatedAtUtc" DESC LIMIT 30;' ;;
        kinguin-stats)
            section 'Kinguin Statistics'
            printf "%s\n" 'Database: license_db | Table: kinguin_mock_orders' 'MOCK ONLY; tong chi phi mo phong EUR'
            query license_db 'SELECT "Status", count(*) AS "Orders", sum("Quantity") AS "Requested qty", sum("TotalCost") AS "Simulated EUR" FROM public.kinguin_mock_orders GROUP BY 1 ORDER BY 1;' ;;
        jira)
            section 'Jira Linked Tickets'
            printf "%s\n" 'Database: support_db | Table: support_external_links' 'Lien ket Jira; khong hien comment'
            query support_db 'SELECT "TicketId", "IssueKey", "State", "ExternalStatus", to_char("CreatedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "CreatedAt (VN)", to_char("SyncedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"', '"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "SyncedAt (VN)" FROM public.support_external_links ORDER BY "CreatedAtUtc" DESC LIMIT 30;' ;;
        jira-sync)
            section 'Jira Sync Status'
            printf "%s\n" 'Database: support_db | Table: support_external_links' 'Thoi diem dong bo va trang thai'
            query support_db 'SELECT "IssueKey", "State", "ExternalStatus", to_char("SyncedAtUtc" AT TIME ZONE '"'"'Asia/Ho_Chi_Minh'"'"','"'"'DD/MM/YYYY HH24:MI:SS'"'"') AS "Synced (VN)" FROM public.support_external_links ORDER BY "SyncedAtUtc" DESC NULLS LAST LIMIT 30;' ;;
        docker) section 'Docker Containers'; "${compose[@]}" ps --format 'table {{.Service}}\t{{.Status}}' ;;
        rabbitmq) rabbit_queues ;;
        rabbit-menu) rabbit_menu ;;
        rabbit-overview) rabbit_overview ;;
        rabbit-active)
            section 'RabbitMQ / Application Queues'
            rabbit_filtered active ;;
        rabbit-dead)
            section 'RabbitMQ / Dead Letter Queues'
            rabbit_filtered dead ;;
        rabbit-exchanges)
            section 'RabbitMQ / Exchanges'
            rabbit_table list_exchanges name type durable ;;
        rabbit-bindings)
            section 'RabbitMQ / Bindings'
            rabbit_table list_bindings \
                source_name destination_name destination_kind routing_key ;;
        rabbit-consumers)
            section 'RabbitMQ / Consumers'
            rabbit_table list_consumers \
                queue_name consumer_tag ack_required prefetch_count active ;;
        rabbit-connections)
            section 'RabbitMQ / Connections'
            rabbit_table list_connections \
                name state channels protocol ;;
        rabbit-channels)
            section 'RabbitMQ / Channels'
            rabbit_table list_channels \
                number consumer_count \
                messages_unacknowledged prefetch_count ;;
        rabbit-export) rabbit_report ;;
        databases)
            section 'Database Overview'
            query postgres "SELECT datname AS \"Database\", pg_size_pretty(pg_database_size(datname)) AS \"Size\" FROM pg_database WHERE NOT datistemplate ORDER BY datname;" || return 1
            local db
            for db in "${DBS[@]}"; do
                printf '\n%s\n' "$db"
                query "$db" "SELECT count(*) FILTER (WHERE table_name <> '__EFMigrationsHistory') AS \"Application tables\", count(*) FILTER (WHERE table_name = '__EFMigrationsHistory') AS \"EF history\" FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE';" || return 1
            done ;;
        db-check) db_check ;;
        db-tables) db_tables ;;
        db-counts) db_counts ;;
        schema) db_schema ;;
        system) run docker && run rabbitmq && run databases && run db-counts && run db-check ;;
        kinguin-config)
            section 'Kinguin Configuration'
            "${compose[@]}" exec -T license-vault sh -c 'printf "Mode: %s\n" "${Kinguin__Mode:-Disabled}"' ;;
        kinguin-mapping)
            section 'Kinguin Product Mapping'
            run supplier-mappings ;;
        export) export_report all ;;
        export-system) export_report 1 ;;
        export-inventory) export_report 2 3 ;;
        export-commerce) export_report 4 5 ;;
        export-integrations) export_report 7 ;;
        *) printf 'Unknown option: %s\n' "$1" >&2; return 2 ;;
    esac
}

# Menu metadata: category | command | title | description.
entries=(
    '1|system|System Overview|Container, queues va database'
    '1|docker|Docker Containers|Trang thai container'
    '1|rabbitmq|RabbitMQ Management|Overview, queues, exchanges, bindings va workers'
    '1|databases|Database Overview|Dung luong va so bang public'
    '1|db-check|Schema Check|Doi chieu 29 bang va cot Notification Detail'
    '1|db-tables|Database Tables|Danh sach bang thuc te'
    '1|db-counts|Table Row Counts|Dem chinh xac ban ghi moi bang'
    '1|schema|Database Schema|Cot, kieu du lieu, rang buoc' 
    '2|products|Products|UUID day du; gia VND'
    '2|active-products|Active Products|San pham dang hoat dong; gia VND'
    '2|inactive-products|Inactive Products|San pham ngung hoat dong; gia VND'
    '2|categories|Category Statistics|Dem san pham theo danh muc'
    '3|suppliers|Suppliers|Danh sach nha cung cap'
    '3|import-batches|Import Batches|Lich su nhap kho va gia von'
    '3|licenses|License Inventory|Ton kho theo san pham va trang thai'
    '3|license-records|License Records|Khong hien key hoac fingerprint'
    '3|allocations|Allocation Results|Ket qua cap phat; khong hien payload'
    '3|replacements|Replacement History|Lich su doi license'
    '3|refund-guards|Refund Guards|Bao ve hoan tien'
    '4|orders|All Orders|Tong tien VND; khong hien email'
    '4|order-items|Order Items|Chi tiet san pham trong don; gia VND'
    '4|order-stats|Order Statistics|Dem don theo trang thai'
    '4|fulfillment|Fulfillment Results|Ket qua giao hang'
    '4|order-outbox|Order Outbox|Metadata su kien'
    '5|payments|Payments|Thanh toan VND'
    '5|wallet-topups|Customer Wallet Topups|Nap vi B2C'
    '5|partner-topups|Partner Wallet Topups|Nap vi B2B'
    '5|wallets|Wallets|So du VND; khong hien CustomerId'
    '5|wallet-transactions|Wallet Transactions|Bien dong VND'
    '5|refunds|Refund History|Hoan tien VND'
    '5|refund-operations|Refund Operations|Tien trinh hoan tien'
    '5|payment-outbox|Payment Outbox|Metadata su kien'
    '6|tickets|Support Tickets|Metadata ticket; khong hien noi dung'
    '6|ticket-stats|Ticket Statistics|Dem ticket theo trang thai'
    '6|messages|Support Messages|Metadata; khong hien noi dung'
    '6|notifications|Notifications|Metadata; khong hien email'
    '9|kinguin-config|Kinguin Configuration|Chi hien mode; khong hien API key'
    '9|kinguin-mapping|Kinguin Product Mapping|Mapping tu database'
    '9|kinguin|Kinguin Import History|MOCK ONLY; chi phi mo phong EUR'
    '9|kinguin-stats|Kinguin Statistics|MOCK ONLY; tong chi phi mo phong EUR'
    '7|partner-orders|Partner Orders|Don hang B2B'
    '7|partner-webhooks|Partner Webhooks|Cau hinh webhook an toan'
    '7|partner-deliveries|Partner Deliveries|Ket qua gui webhook'
    '7|jira|Jira Linked Tickets|Lien ket Jira; khong hien comment'
    '7|jira-sync|Jira Sync Status|Thoi diem dong bo va trang thai'
    '9|supplier-configs|Supplier API Configs|Metadata khong co secret'
    '9|supplier-mappings|Supplier Mappings|Mapping san pham'
    '8|export|Export All|Tat ca bao cao'
    '8|export-system|Export System|Ha tang'
    '8|export-inventory|Export Inventory|Catalog va license'
    '8|export-commerce|Export Commerce|Order va payment'
    '8|export-integrations|Export Integrations|Partner API va Jira'
)
categories=(
    'System Management|He thong va ha tang'
    'Catalog Management|Danh muc san pham'
    'License Management|Kho va cap phat license'
    'Order Management|Don hang va giao hang'
    'Payment & Wallet|Thanh toan, vi va hoan tien'
    'Customer Support|Ho tro va thong bao'
    'External Integrations|Partner API va Jira'
    'Reports & Export|Xuat bao cao TXT'
    'Optional Supplier Integrations|Kinguin va mapping tuy chon'
)

export_report() {
    local file row c k t n group selected rc=0
    mkdir -p reports || return 1
    file=$(mktemp "reports/dlm-report-$(date +%Y%m%d-%H%M%S)-XXXXXX.txt") || return 1
    {
        printf 'DLM READ-ONLY REPORT | %s\n' "$(date -u +%FT%TZ)"
        for row in "${entries[@]}"; do
            IFS='|' read -r c k t n <<< "$row"
            [[ $c == 8 || $c == 9 || $k == system ]] && continue
            selected=false
            for group in "$@"; do [[ $group == all || $group == "$c" ]] && selected=true; done
            if $selected; then run "$k" || { printf '[ERROR] %s\n' "$k"; rc=1; }; fi
        done
    } > "$file" 2>&1
    printf 'Report: %s\n' "$file"
    return "$rc"
}
help() {
    printf 'Usage: bash dlm-dashboard.sh [command]\nNo command opens the menu. Read-only; reports contain operational metadata.\n'
    local row c k t n
    for row in "${entries[@]}"; do IFS='|' read -r c k t n <<< "$row"; printf '  %-23s %s\n' "$k" "$t"; done
}
menu() {
    local choice sub row c k t n i label note
    local -a keys
    while true; do
        section 'DLM CONTROL CENTER | READ-ONLY'
        for i in "${!categories[@]}"; do
            IFS='|' read -r label note <<< "${categories[i]}"
            printf '%02d  %s — %s\n' "$((i+1))" "${label^^}" "$note"
        done
        printf '00  Exit\n'
        read -r -p 'Category: ' choice || return 0
        [[ $choice == 0 || $choice == 00 ]] && return 0
        [[ $choice =~ ^0?[1-9]$ ]] || continue
        choice=${choice#0}
        while true; do
            section "${categories[choice-1]%%|*}"
            keys=(); i=0
            for row in "${entries[@]}"; do
                IFS='|' read -r c k t n <<< "$row"
                [[ $c == "$choice" ]] || continue
                keys+=("$k"); i=$((i+1)); printf '%02d  %s — %s\n' "$i" "$t" "$n"
            done
            printf '00  Back\n'
            read -r -p 'Option: ' sub || return 0
            [[ $sub == 0 || $sub == 00 ]] && break
            [[ $sub =~ ^[0-9]{1,2}$ ]] || continue
            sub=$((10#$sub)); (( sub >= 1 && sub <= ${#keys[@]} )) || continue
            if [[ ${keys[sub-1]} == rabbitmq ]]; then
                rabbit_menu
                continue
            fi
            run "${keys[sub-1]}" || printf '[ERROR] Query failed.\n' >&2
            read -r -p 'Press Enter to return...' _ || return 0
        done
    done
}
case "${1:-}" in
    --help|-h) help ;;
    '') menu ;;
    *) run "$1" ;;
esac
