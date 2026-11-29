#!/usr/bin/env python3
"""Read-only schema comparison. Uses the selected Docker Compose project; never prints data rows."""
import csv, io, json, subprocess, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
EXPECTED = json.loads((ROOT / 'docs/final/schema-baseline.json').read_text())
def query(db, sql):
    command = ['docker','compose','exec','-T','-e','PGOPTIONS=-c default_transaction_read_only=on','postgres','psql','-X','-U','app','-d',db,'-v','ON_ERROR_STOP=1','--csv','-t','-c',sql]
    result = subprocess.run(command, cwd=ROOT, text=True, capture_output=True, check=True)
    return list(csv.reader(io.StringIO(result.stdout)))
def main():
    errors=0
    for db, expected in EXPECTED.items():
        print(f'\n===== {db} =====', flush=True)
        try:
            rows=query(db,"""SELECT c.relname,a.attname,format_type(a.atttypid,a.atttypmod),CASE WHEN a.attnotnull THEN 'NO' ELSE 'YES' END FROM pg_attribute a JOIN pg_class c ON a.attrelid=c.oid JOIN pg_namespace n ON c.relnamespace=n.oid WHERE n.nspname='public' AND c.relkind IN ('r','p') AND a.attnum>0 AND NOT a.attisdropped ORDER BY 1,2""")
            actual={}
            for table,col,typ,nullable in rows: actual.setdefault(table,{})[col]={'type':typ,'nullable':nullable=='YES'}
            keys=query(db,"""SELECT c.relname,a.attname FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN LATERAL unnest(k.conkey) WITH ORDINALITY AS x(attnum,ord) JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum=x.attnum WHERE n.nspname='public' AND k.contype='p' ORDER BY c.relname,x.ord""")
            pk={}
            for t,c in keys: pk.setdefault(t,[]).append(c)
            for table,spec in expected['tables'].items():
                if table not in actual:
                    print('[FAIL] missing table',table); errors+=1; continue
                failures=0
                for col,want in spec['columns'].items():
                    got=actual[table].get(col)
                    if got!=want:
                        print('[FAIL]',table+'.'+col,'expected',want,'actual',got); failures+=1
                if pk.get(table,[])!=spec['pk']:
                    print('[FAIL] PK mismatch',table,spec['pk'],pk.get(table)); failures+=1
                print('[PASS]' if not failures else '[FAIL]',table,len(spec['columns']),'expected columns checked')
                errors+=failures
                for col in sorted(actual[table].keys()-spec['columns'].keys()): print('[REVIEW] extra column',table+'.'+col)
            for table in sorted(actual.keys()-expected['tables'].keys()-{'__EFMigrationsHistory'}): print('[REVIEW] extra table',table)
            if expected['migrations']:
                if '__EFMigrationsHistory' not in actual:
                    print('[FAIL] migration history missing'); errors+=1
                else:
                    applied={r[0] for r in query(db,'SELECT "MigrationId" FROM "__EFMigrationsHistory" ORDER BY 1')}
                    for m in sorted(set(expected['migrations'])-applied): print('[FAIL] missing migration',m); errors+=1
                    for m in sorted(applied-set(expected['migrations'])): print('[REVIEW] extra migration',m)
                    print('Migration history entries:',len(applied))
            print('Indexes/constraints (review definitions manually):')
            for row in query(db,"SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY 1,2"): print(' | '.join(row))
            for row in query(db,"SELECT c.relname,k.conname,pg_get_constraintdef(k.oid) FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' ORDER BY 1,2"): print(' | '.join(row))
        except (subprocess.CalledProcessError, ValueError) as exc:
            print('[BLOCKED] query failed:',type(exc).__name__); errors+=1
    print(f'\nSCHEMA CHECK: {errors} errors (extra objects require review; no data written)')
    return int(errors>0)
if __name__=='__main__': sys.exit(main())
