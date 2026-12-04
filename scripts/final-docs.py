#!/usr/bin/env python3
"""Generate current source-based API/migration inventory; optionally check live schema read-only."""
import argparse
import json
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
DB_SERVICES = {'catalog_db':'catalog-service', 'order_db':'order-service',
               'license_db':'license-vault-service', 'payment_db':'payment-service'}
# Minimum current domain tables, not exhaustive column/constraint specifications.
TABLES = {
    'catalog_db': 'products product_families product_price_history product_catalog_history promotion_drafts promotion_draft_history wishlist_items wishlist_alerts',
    'order_db': 'orders order_items refund_operations fulfillment_results outbox_messages preorder_delivery_history promotion_holds',
    'license_db': 'license_keys license_import_batches suppliers supplier_api_configurations supplier_product_mappings license_replacements license_refund_guards allocation_results kinguin_mock_orders inventory_history_start inventory_movements managed_activations',
    'payment_db': 'payments refunds wallets wallet_transactions wallet_topups outbox_messages',
    'support_db': 'support_tickets support_messages support_external_links',
    'notification_db': 'notification_messages',
}


def migration_ids():
    result = {}
    for db, service in DB_SERVICES.items():
        folder = ROOT/'services'/service/'Infrastructure/Persistence/Migrations'
        ids = set()
        for path in folder.glob('*.cs'):
            ids.update(re.findall(r'\[Migration\("(\d{14}_[A-Za-z0-9_]+)"\)\]', path.read_text(encoding='utf-8-sig')))
        if not ids:
            raise RuntimeError('No migration IDs found for ' + service)
        result[db] = sorted(ids)
    return result


def documents():
    routes = json.loads((ROOT/'gateway/ocelot.json').read_text(encoding='utf-8-sig'))['Routes']
    lines = ['# Gateway API route inventory — current source', '',
             'Generated from `gateway/ocelot.json` by `python3 scripts/final-docs.py --write`.',
             'Patterns are not individual controller actions. Authorization is enforced by gateway/controller policy and ownership checks. Never expose internal metrics/OpenAPI.', '',
             f'Route patterns: **{len(routes)}**.', '',
             '| HTTP | Upstream | Service | Downstream |', '|---|---|---|---|']
    for route in sorted(routes, key=lambda r:(r['UpstreamPathTemplate'], ','.join(r['UpstreamHttpMethod']))):
        upstream = route['UpstreamPathTemplate']
        if upstream.startswith('/api/internal') or upstream in ('/metrics','/openapi/v1.json'):
            raise RuntimeError('Internal route exposed: '+upstream)
        methods = ', '.join(route['UpstreamHttpMethod'])
        hosts = ', '.join(h['Host'] for h in route['DownstreamHostAndPorts'])
        lines.append(f'| {methods} | `{upstream}` | {hosts} | `{route["DownstreamPathTemplate"]}` |')
    migrations = ['# Current migration and table index', '',
                  'Generated from source `[Migration]` attributes and the minimum domain table list. This is not live database evidence.', '',
                  'EF migrations must remain in history, including the historical Partner removal migrations. Support and Notification use SQL scripts.', '']
    for db, ids in migration_ids().items():
        migrations += [f'## {db} — {len(ids)} EF migrations', ''] + ['- `'+i+'`' for i in ids] + ['']
    migrations += ['## SQL migrations', '', '- `infra/postgres/support.sql`', '- `infra/postgres/notification.sql`', '',
                   '## Minimum required tables by owning database', '', '| DB | Tables |', '|---|---|']
    for db, names in TABLES.items():
        migrations.append(f'| {db} | '+', '.join('`'+name+'`' for name in names.split())+' |')
    migrations += ['', 'Run `python3 scripts/final-docs.py --audit` on local demo for read-only existence and migration history verification; this is not a full schema/type/FK audit.']
    return {'docs/final/API_ROUTES.md':'\n'.join(lines)+'\n', 'docs/final/MIGRATION_INDEX.md':'\n'.join(migrations)+'\n'}


def audit():
    def query(db, sql):
        result = subprocess.run(['docker','compose','exec','-T','-e','PGOPTIONS=-c default_transaction_read_only=on -c statement_timeout=15000',
             'postgres','psql','-X','-U','app','-d',db,'-v','ON_ERROR_STOP=1','-Atc',sql], cwd=ROOT, capture_output=True, text=True, check=True, timeout=40)
        return set(result.stdout.splitlines())
    failed = 0
    ids = migration_ids()
    for db, tables in TABLES.items():
        try:
            actual = query(db, "SELECT tablename FROM pg_tables WHERE schemaname='public'")
            missing = set(tables.split()) - actual
            if db in ids:
                if '__EFMigrationsHistory' not in actual:
                    absent = set(ids[db])
                else:
                    actual_ids = query(db, 'SELECT "MigrationId" FROM "__EFMigrationsHistory"')
                    absent = set(ids[db]) - actual_ids
            else:
                absent = set()
        except (subprocess.SubprocessError, OSError) as exc:
            print('[BLOCKED]', db, type(exc).__name__)
            failed += 1
            continue
        extra = actual - set(tables.split()) - {'__EFMigrationsHistory'}
        if extra:
            print('[REVIEW]', db, 'additional tables', sorted(extra))
        if missing or absent:
            print('[FAIL]',db,'missing tables',sorted(missing),'missing migrations',sorted(absent))
            failed += 1
        else:
            print('[PASS]',db, 'minimum tables and applicable migration IDs present')
    return int(failed > 0)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    for flag in ('write','check','audit','dashboard-audit'):
        group.add_argument('--'+flag, action='store_true')
    args = parser.parse_args()
    if args.dashboard_audit:
        return audit()
    if args.audit:
        from test_local import require_local
        require_local()
        return audit()
    failed = 0
    for name, text in documents().items():
        path = ROOT/name
        if args.write:
            path.write_text(text,encoding='utf-8')
        elif not path.is_file() or path.read_text(encoding='utf-8') != text:
            print('[FAIL] stale document',name)
            failed += 1
        else:
            print('[PASS] source inventory matches',name)
    return int(failed > 0)


if __name__ == '__main__':
    raise SystemExit(main())
