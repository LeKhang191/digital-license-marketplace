# Phase 0 — B2C cutover

Partner API, partner wallet topups, partner outbound webhooks and external-store demo are retired. Supplier integrations (including Kinguin Mock), customer wallet topups, VNPay, Jira, outbox and refund orchestration remain. Historical migrations and historical design documentation remain for provenance; older diagrams and handover documents may still describe B2B.

## Existing deployment

1. Schedule maintenance; stop gateway, order, payment, catalog, license-vault, support and notification. Stop any external partner demo and other writers. Disable legacy partner clients in the existing Keycloak realm using the admin console (realm import does not update existing realms). Do not assign customer roles to those clients. Legacy partner role/claim tokens are explicitly rejected by the application.
2. Reconcile all legacy partner orders, outstanding refunds and wallet balances before cutover. Do not manually zero balances. Migration guards reject nonterminal partner orders and nonzero partner wallet balances. Check both before running migration; service migrations are separate transactions. Historical shared orders, payments, wallets and ledger rows are retained.
3. Run `bash scripts/migrate.sh` with existing compose settings. The script creates restricted local backups of existing order/payment databases before dropping dedicated partner tables. Store backups securely: they can contain secrets and personal data. Back up the other databases and Keycloak independently before production maintenance.
4. Rebuild application images, restart and run schema audit plus normal customer regression tests. Check old partner routes return no successful responses. If using VPS nginx templates, rebuild/reload the deployed configuration using your existing deployment workflow.

Do not use `docker compose down -v`. Migration Down recreates empty partner tables; it does not restore deleted rows. Recover from verified backups if reverting a deployed migration. No live database or Keycloak state is changed by applying the source patch alone.
