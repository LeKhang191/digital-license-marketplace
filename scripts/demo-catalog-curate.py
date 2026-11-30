#!/usr/bin/env python3
"""Preview or hide surplus Game products; optionally delete only unused ones during downtime."""
import argparse, datetime, os, re, socket, subprocess, sys
from pathlib import Path
import importlib.util
spec=importlib.util.spec_from_file_location('schema_audit',Path(__file__).with_name('demo-schema-audit.py'))
audit=importlib.util.module_from_spec(spec); spec.loader.exec_module(audit)
ROOT=audit.ROOT
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--keep',nargs='+',required=True,help='Exact Steam slugs or manual product slugs to retain')
p.add_argument('--apply-hide',action='store_true',help='Hide surplus games; keeps DB records')
p.add_argument('--delete-unused',action='store_true',help='Also physically delete unreferenced games; all DLM application services must be stopped')
a=p.parse_args()
if a.apply_hide and a.delete_unused: p.error('Choose one apply mode')
if not all(re.fullmatch(r'[A-Za-z0-9_-]{1,180}',s) for s in a.keep): p.error('Invalid slug')
rows=audit.query('catalog_db','SELECT "Id","Slug","Name","IsActive" FROM products WHERE "Category" = \'Game\' ORDER BY "Slug"')
keep=set(a.keep); found={r[1] for r in rows}
if keep-found: sys.exit('STOP: unknown Game slugs: '+', '.join(sorted(keep-found)))
other=[r for r in rows if r[1] not in keep]
print('KEEP:')
for r in rows:
    if r[1] in keep: print(' | '.join(r[1:]))
print('CANDIDATES:')
for r in other: print(' | '.join(r[1:]))
print('Candidates:',len(other))
if not (a.apply_hide or a.delete_unused) or not other: sys.exit(0)
# For physical deletion, block if any application writer or gateway is running.
if a.delete_unused:
    if socket.gethostname().lower().startswith('khenserver') or any(x in os.environ.get('COMPOSE_FILE','') for x in ('tailscale','vps')):
        sys.exit('STOP: physical deletion is disabled on public khenserver; use --apply-hide.')
    running=subprocess.check_output(['docker','compose','ps','--status','running','--services'],cwd=ROOT,text=True).splitlines()
    if set(running)&{'gateway','catalog','order','payment','license-vault','support','notification','migrator'}:
        sys.exit('STOP: stop all DLM app services (not Postgres/RabbitMQ) and external writers before physical deletion.')
    if audit.main()!=0: sys.exit('STOP: schema mismatch; use hide only.')
if input('Type HIDE GAMES or DELETE UNUSED GAMES (matching chosen mode) to continue: ') != ('DELETE UNUSED GAMES' if a.delete_unused else 'HIDE GAMES'):
    sys.exit('Canceled')
os.umask(0o077)
backup=Path.home()/'.dlm-demo-backups'; backup.mkdir(mode=0o700,exist_ok=True)
dump=backup/f'catalog-before-curate-{datetime.datetime.now():%Y%m%d-%H%M%S}.dump'
with dump.open('xb') as out:
    subprocess.run(['docker','compose','exec','-T','postgres','pg_dump','-U','app','-d','catalog_db','-Fc'],cwd=ROOT,stdout=out,check=True)
if not dump.stat().st_size: sys.exit('STOP: empty backup')
with dump.open('rb') as f: subprocess.run(['docker','compose','exec','-T','postgres','pg_restore','-l'],cwd=ROOT,stdin=f,stdout=subprocess.DEVNULL,check=True)
print('Backup verified (archive listing):',dump)
ids={r[0] for r in other}; referenced=set()
if a.delete_unused:
    # Explicit references in current schema plus any product-ID column and JSON payload in all business DBs.
    for db in audit.EXPECTED:
        cols=audit.query(db,"SELECT table_name,column_name,data_type FROM information_schema.columns WHERE table_schema='public' AND (lower(replace(column_name,'_',''))='productid' OR data_type IN ('json','jsonb')) ORDER BY 1,2")
        for t,c,typ in cols:
            if not re.fullmatch(r'[A-Za-z0-9_]+',t) or not re.fullmatch(r'[A-Za-z0-9_]+',c): sys.exit('STOP: unexpected identifier')
            if db=='catalog_db' and t=='products': continue
            if typ in ('json','jsonb'):
                # Conservative: if UUID occurs anywhere in a JSON payload, retain product.
                for product_id in ids-referenced:
                    assert re.fullmatch(r'[0-9a-f-]{36}',product_id)
                    if audit.query(db,f'SELECT 1 FROM "{t}" WHERE "{c}"::text ILIKE \'%{product_id}%\' LIMIT 1'): referenced.add(product_id)
            else:
                found=audit.query(db,f'SELECT DISTINCT "{c}"::text FROM "{t}" WHERE "{c}" IS NOT NULL')
                referenced.update(r[0] for r in found if r[0] in ids)
    print('Retaining referenced candidates:',len(referenced))
# Only touch the explicit IDs listed in preview, and never other categories.
for item in ids: assert re.fullmatch(r'[0-9a-f-]{36}',item)
quoted=lambda items: ','.join("'"+i+"'::uuid" for i in sorted(items))
delete=ids-referenced if a.delete_unused else set()
hide=ids-delete
sql=['BEGIN;','LOCK TABLE products IN SHARE ROW EXCLUSIVE MODE;']
if hide: sql.append(f'UPDATE products SET "IsActive"=false,"UpdatedAtUtc"=now() WHERE "Id" IN ({quoted(hide)}) AND "Category"=\'Game\' AND "IsActive";')
if delete: sql.append(f'DELETE FROM products WHERE "Id" IN ({quoted(delete)}) AND "Category"=\'Game\';')
sql.append('COMMIT;')
subprocess.run(['docker','compose','exec','-T','postgres','psql','-X','-U','app','-d','catalog_db','-v','ON_ERROR_STOP=1'],cwd=ROOT,input='\n'.join(sql),text=True,check=True)
print('Done. Candidate rows hidden:',len(hide),'eligible for deletion:',len(delete))
