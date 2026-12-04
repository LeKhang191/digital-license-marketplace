#!/usr/bin/env python3
"""Offline source checks; not evidence of SQL translation or Docker runtime."""
from pathlib import Path
import ast
import re
import subprocess

ROOT=Path(__file__).resolve().parents[1]

def read(path): return (ROOT/path).read_text()

def main():
    count=0
    def check(label, ok):
        nonlocal count
        assert ok,label
        count+=1
        print('[PASS]',label)
    docs=[ROOT/'README.md',*ROOT.glob('docs/**/*.md')]
    missing=[]
    for doc in docs:
        for link in re.findall(r'\]\(([^)]+)\)',doc.read_text()):
            path=link.split('#')[0]
            if path and not re.match(r'\w+:|/',path) and not (doc.parent/path).exists(): missing.append((doc.name,path))
    check('Local Markdown links resolve',not missing)
    check('Removed handover and stale docs not referenced',all('FINAL_HANDOVER.md' not in x.read_text() and 'DATABASE_MIGRATIONS.md' not in x.read_text() for x in docs))
    for f in ('docker-compose.yml','docker-compose.monitoring.yml','docker-compose.auth-proxy.yml','docker-compose.tailscale.yml','docker-compose.vps.yml'):
        s=read(f)
        check(f+' bounded container logs',s.count('    restart:')==s.count('        max-size: "10m"')==s.count('        max-file: "3"'))
    s=read('frontend/src/api/products.ts')
    check('Default search pagination preserved; full reads may opt in', 'params.pageSize ?? 12' in s and 'pageSize: 100' in read('frontend/src/pages/HomePage.tsx') and 'pageSize: 100' in read('frontend/src/pages/LicensePage.tsx'))
    check('Private voucher and stock requests stay no-store','cache: "no-store"' in s and 'cache: "no-store", signal' in read('frontend/src/api/licenses.ts'))
    check('Stock request fan-out bounded','mapBatches(unique, 100, 3' in read('frontend/src/api/licenses.ts'))
    check('Policies page loaded lazily, footer separate','lazy(() => import("./pages/PoliciesPage")' in read('frontend/src/App.tsx') and 'PolicyFooter' not in read('frontend/src/pages/PoliciesPage.tsx'))
    check('Transaction summary single aggregate with empty fallback','query.GroupBy(_ => 1)' in read('services/order-service/Controllers/TransactionAuditController.cs') and 'totals?.Total ?? 0' in read('services/order-service/Controllers/TransactionAuditController.cs'))
    check('One-click syntax valid',subprocess.run(['bash','-n',str(ROOT/'scripts/test-final-install.sh')]).returncode==0)
    check('Node 24 and installed Node 26 allowed','24|26)' in read('scripts/test-final-install.sh'))
    for f in ('refactor-baseline.py','test-refactor-reporting.py'):
        check(f+' syntax',bool(ast.parse(read('scripts/'+f))))
    print(f'TOTAL: {count} PASS | 0 FAIL (offline)')

if __name__=='__main__': main()
