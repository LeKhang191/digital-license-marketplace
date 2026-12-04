#!/usr/bin/env python3
"""Offline regression for safe SMTP diagnostics and idempotent Codespaces setup."""
import contextlib
import importlib.util
import io
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('smtp_audit',ROOT/'scripts/check-smtp.py')
m=importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
count=0

def check(label,ok):
    global count
    assert ok,label
    count+=1; print('[PASS] '+label)

def smtp(enabled, rows):
    values={'Enabled':str(enabled).lower(),'Host':'example.invalid','Port':'587','EnableSsl':'true',
            'Username':'private-user@example.invalid','Password':'private-secret-must-not-appear','FromEmail':'private-from@example.invalid'}
    def fake(*args):
        if any('printenv' in x for x in args): return values[args[-1]]
        if 'test' in args: return ''
        if 'psql' in args: return rows
        if args[-1] in values: return values[args[-1]]
        raise AssertionError('Unexpected command')
    out=io.StringIO()
    with patch.object(m,'compose',side_effect=fake),patch.object(sys,'argv',['check-smtp.py']),contextlib.redirect_stdout(out):
        code=m.main()
    return code,out.getvalue(),values

def main():
    code,log,values=smtp(True,'COMPLETED|SENT|1|0|1')
    check('SMTP accepted evidence succeeds',code==0 and 'Accepted=1' in log)
    check('SMTP secrets and mail addresses not printed',all(values[k] not in log for k in ('Username','Password','FromEmail','Host')))
    code,log,_=smtp(False,'COMPLETED|SKIPPED|1|0|0')
    check('SMTP disabled is blocked not passed',code==2 and 'No SMTP SENT evidence' in log)
    code,log,_=smtp(True,'COMPLETED|PENDING|1|2|0')
    check('SMTP pending is not delivery evidence',code==2 and 'pending=1' in log)
    code,log,_=smtp(True,'COMPLETED|FAILED|1|5|0')
    check('SMTP failed row not treated as accepted',code==2 and 'failed=1' in log)
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp); (root/'scripts').mkdir(); (root/'frontend').mkdir()
        shutil.copy(ROOT/'scripts/configure-codespaces-auth.sh',root/'scripts/configure-codespaces-auth.sh')
        (root/'.env').write_text('DB_PASSWORD=private-demo-value\n')
        (root/'frontend/.env.local').write_text('VITE_KEYCLOAK_URL=http://localhost:8081\nVITE_CUSTOM=preserve\n')
        env={**os.environ,'CODESPACES':'true','CODESPACE_NAME':'demo-release','GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN':'app.github.dev'}
        def run(): subprocess.run(['bash',str(root/'scripts/configure-codespaces-auth.sh')],env=env,check=True,capture_output=True,text=True)
        run(); front=(root/'frontend/.env.local').read_text(); backend=(root/'.env').read_text()
        check('Codespaces frontend issuer generated', 'VITE_KEYCLOAK_URL=https://demo-release-8081.app.github.dev\n' in front)
        check('Existing configuration retained','VITE_CUSTOM=preserve' in front and 'DB_PASSWORD=private-demo-value' in backend)
        run(); check('Codespaces configuration idempotent', (root/'frontend/.env.local').read_text()==front and (root/'.env').read_text()==backend)
        (root/'frontend/.env.local').write_text(front.replace('https://demo-release-8081.app.github.dev','https://custom.example.invalid'))
        run(); check('Explicit custom frontend URL preserved','VITE_KEYCLOAK_URL=https://custom.example.invalid' in (root/'frontend/.env.local').read_text())
    print(f'TOTAL: {count} PASS | 0 FAIL')

if __name__=='__main__': main()
