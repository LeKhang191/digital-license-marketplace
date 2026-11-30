#!/usr/bin/env bash
# Read-only evidence queries. Run from the DLM repository root, with the correct Compose overlay.
set -euo pipefail
[[ -f docker-compose.yml ]] || { echo 'Run from DLM repository root.' >&2; exit 2; }
mode=${1:-}; id=${2:-};
case "$mode" in
  schema|recent|jira|notifications) ;;
  product|order|ticket) [[ $id =~ ^[[:xdigit:]]{8}-[[:xdigit:]]{4}-[[:xdigit:]]{4}-[[:xdigit:]]{4}-[[:xdigit:]]{12}$ ]] || { echo 'Supply a full UUID.' >&2; exit 2; };;
  wallet) [[ $id =~ ^[a-zA-Z0-9:_-]{1,64}$ ]] || { echo 'Supply customer sub or partner:<id>.' >&2; exit 2; };;
  *) echo 'Usage: bash demo-db.sh schema | recent | jira | notifications | product UUID | order UUID | ticket UUID | wallet CUSTOMER_ID'; exit 2;;
esac
query() {
  local db=$1
  printf '\n===== %s =====\n' "$db"
  docker compose exec -T -e PGOPTIONS='-c default_transaction_read_only=on' postgres psql -X -U app -d "$db" -v ON_ERROR_STOP=1 -v demo_id="$id" -P pager=off
}
case "$mode" in
recent)
  query order_db <<'SQL'
SELECT "Id","Status","PaymentMethod","TotalAmount","CustomerEmailVerified","CreatedAtUtc" FROM orders ORDER BY "CreatedAtUtc" DESC LIMIT 20;
SQL
  ;;
jira)
  query support_db <<'SQL'
SELECT "State",count(*) AS links FROM support_external_links GROUP BY 1 ORDER BY 1;
SELECT "TicketId","IssueKey","State","ExternalStatus","SyncedAtUtc" FROM support_external_links ORDER BY "CreatedAtUtc" DESC LIMIT 15;
SQL
  ;;
notifications)
  query notification_db <<'SQL'
SELECT "Type","Status",count(*) AS messages FROM notification_messages GROUP BY 1,2 ORDER BY 1,2;
SELECT "OrderId","Type","Status","RetryCount","SentAtUtc","LastError" FROM notification_messages ORDER BY "CreatedAtUtc" DESC LIMIT 20;
SQL
  ;;
schema)
  for db in catalog_db order_db payment_db license_db support_db notification_db; do
    query "$db" <<'SQL'
SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY table_name;
SELECT table_name, constraint_type, count(*) FROM information_schema.table_constraints WHERE table_schema='public' AND constraint_type IN ('PRIMARY KEY','FOREIGN KEY','UNIQUE') GROUP BY 1,2 ORDER BY 1,2;
SQL
  done ;;
product)
  query catalog_db <<'SQL'
SELECT "Id","Name","Slug","Price","IsActive", length("SteamMetadataJson") AS metadata_length FROM products WHERE "Id"=:'demo_id'::uuid;
SQL
  query license_db <<'SQL'
SELECT "ProductId","Status",count(*) AS keys FROM license_keys WHERE "ProductId"=:'demo_id'::uuid GROUP BY 1,2 ORDER BY 2;
SELECT "Id","SupplierName","Method","Total","Imported","Duplicates","Invalid","UnitCostVnd","CreatedAtUtc" FROM license_import_batches WHERE "ProductId"=:'demo_id'::uuid ORDER BY "CreatedAtUtc" DESC LIMIT 15;
SELECT "Provider","Mode","ProductId","SupplierProductId" FROM supplier_product_mappings WHERE "ProductId"=:'demo_id'::uuid;
SELECT "Id","ProductId","Quantity","Status","CreatedAtUtc" FROM kinguin_mock_orders WHERE "ProductId"=:'demo_id'::uuid ORDER BY "CreatedAtUtc" DESC LIMIT 10;
SQL
  ;;
order)
  query order_db <<'SQL'
SELECT "Id","Status","PaymentMethod","TotalAmount","CreatedAtUtc","PaidAtUtc" FROM orders WHERE "Id"=:'demo_id'::uuid;
SELECT "ProductId",count(*) AS quantity,sum("Price") AS total FROM order_items WHERE "OrderId"=:'demo_id'::uuid GROUP BY 1;
SELECT "OrderId","Status","ProcessedAtUtc" FROM fulfillment_results WHERE "OrderId"=:'demo_id'::uuid;
SELECT "OrderId","RequestId","Mode","Status","RefundId","RetryCount" FROM refund_operations WHERE "OrderId"=:'demo_id'::uuid;
SELECT "AggregateId","RoutingKey","CreatedAtUtc","PublishedAtUtc","RetryCount" FROM outbox_messages WHERE "AggregateId"=:'demo_id'::uuid ORDER BY "CreatedAtUtc";
SELECT "OrderId","PartnerId","ExternalReference","CreatedAtUtc" FROM partner_order_requests WHERE "OrderId"=:'demo_id'::uuid;
SELECT "Id","OrderId","EventType","Status","AttemptCount","LastStatusCode","DeliveredAtUtc" FROM partner_webhook_deliveries WHERE "OrderId"=:'demo_id'::uuid ORDER BY "CreatedAtUtc";
SQL
  query payment_db <<'SQL'
SELECT "Id","OrderId","PaymentMethod","Amount","Status","PaidAtUtc" FROM payments WHERE "OrderId"=:'demo_id'::uuid;
SELECT r."Id",r."PaymentId",r."RequestId",r."Amount",r."Status",r."CompletedAtUtc" FROM refunds r JOIN payments p ON p."Id"=r."PaymentId" WHERE p."OrderId"=:'demo_id'::uuid;
SELECT "Type","Amount","BalanceAfter","ReferenceId","CreatedAtUtc" FROM wallet_transactions WHERE "ReferenceId" IN (SELECT "Id" FROM payments WHERE "OrderId"=:'demo_id'::uuid UNION SELECT "Id" FROM refunds WHERE "PaymentId" IN (SELECT "Id" FROM payments WHERE "OrderId"=:'demo_id'::uuid) UNION SELECT :'demo_id'::uuid) ORDER BY "CreatedAtUtc";
SELECT "AggregateId","RoutingKey","PublishedAtUtc","RetryCount" FROM outbox_messages WHERE "AggregateId" IN (SELECT "Id" FROM payments WHERE "OrderId"=:'demo_id'::uuid UNION SELECT "Id" FROM refunds WHERE "PaymentId" IN (SELECT "Id" FROM payments WHERE "OrderId"=:'demo_id'::uuid) UNION SELECT :'demo_id'::uuid) ORDER BY "CreatedAtUtc";
SQL
  query license_db <<'SQL'
SELECT "Id","ProductId","OrderItemId","Status","AssignedAtUtc","RevealedAtUtc" FROM license_keys WHERE "OrderId"=:'demo_id'::uuid ORDER BY "AssignedAtUtc";
SELECT "OrderId","Status","RoutingKey","ProcessedAtUtc","PublishedAtUtc","RetryCount" FROM allocation_results WHERE "OrderId"=:'demo_id'::uuid;
SELECT "OrderId","RequestId","Mode","Status","FinalizedAtUtc" FROM license_refund_guards WHERE "OrderId"=:'demo_id'::uuid;
SELECT "TicketId","OldLicenseId","NewLicenseId","CreatedAtUtc" FROM license_replacements WHERE "OrderId"=:'demo_id'::uuid;
SQL
  query support_db <<'SQL'
SELECT "Id","OrderId","Category","AssignedRole","Status","ResolutionOutcome","UpdatedAtUtc" FROM support_tickets WHERE "OrderId"=:'demo_id'::uuid;
SQL
  query notification_db <<'SQL'
SELECT "OrderId","Type","Status","RetryCount","SentAtUtc","LastError" FROM notification_messages WHERE "OrderId"=:'demo_id'::uuid;
SQL
  ;;
ticket)
  query support_db <<'SQL'
SELECT "Id","OrderId","LicenseId","Category","AssignedRole","Status","ResolutionOutcome","CreatedAtUtc","UpdatedAtUtc" FROM support_tickets WHERE "Id"=:'demo_id'::uuid;
SELECT "Id","TicketId","SenderRole","CreatedAtUtc" FROM support_messages WHERE "TicketId"=:'demo_id'::uuid ORDER BY "CreatedAtUtc";
SELECT "TicketId","IssueKey","State","ExternalStatus","SyncedAtUtc" FROM support_external_links WHERE "TicketId"=:'demo_id'::uuid;
SQL
  query license_db <<'SQL'
SELECT "TicketId","OrderId","OldLicenseId","NewLicenseId","CreatedAtUtc" FROM license_replacements WHERE "TicketId"=:'demo_id'::uuid;
SELECT k."Id",k."Status",k."RevealedAtUtc" FROM license_keys k JOIN license_replacements r ON k."Id" IN (r."OldLicenseId",r."NewLicenseId") WHERE r."TicketId"=:'demo_id'::uuid;
SQL
  ;;
wallet)
  query payment_db <<'SQL'
SELECT "Id","Balance","UpdatedAtUtc" FROM wallets WHERE "CustomerId"=:'demo_id';
SELECT t."Type",t."Amount",t."BalanceAfter",t."ReferenceId",t."CreatedAtUtc" FROM wallet_transactions t JOIN wallets w ON w."Id"=t."WalletId" WHERE w."CustomerId"=:'demo_id' ORDER BY t."CreatedAtUtc" DESC LIMIT 25;
SELECT "Id","Amount","Status","CreatedAtUtc","PaidAtUtc" FROM wallet_topups WHERE "CustomerId"=:'demo_id' ORDER BY "CreatedAtUtc" DESC LIMIT 10;
SELECT "Id","PartnerId","Amount","BalanceAfter","CreatedAtUtc" FROM partner_wallet_topups WHERE 'partner:'||"PartnerId"=:'demo_id' ORDER BY "CreatedAtUtc" DESC LIMIT 10;
SQL
  ;;
esac
