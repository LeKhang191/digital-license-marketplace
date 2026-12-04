#!/usr/bin/env python3
"""Offline tests of final release guards and generated documentation."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]


def run(*args, env=None):
    return subprocess.run(args, cwd=ROOT, env=env, capture_output=True, text=True)


def main():
    count = 0
    def check(label, ok):
        nonlocal count
        assert ok, label
        count += 1
        print('[PASS]', label)
    safe_env = {**os.environ, 'DLM_FINAL_DEMO':'0','DLM_CLEAN_INSTALL_DEMO':'0'}
    for script in ('test-final-suite.sh','final-volume-backup.sh','test-final-install.sh'):
        check(script+' bash syntax', run('bash','-n','scripts/'+script).returncode == 0)
        guard = run('bash','scripts/'+script, env=safe_env)
        check(script+' requires opt-in before Docker access', guard.returncode == 2 and '[STOP]' in guard.stdout)
    check('Current generated docs match source',run(sys.executable,'scripts/final-docs.py','--check').returncode == 0)
    runner = (ROOT/'scripts/test-final-suite.sh').read_text()
    named = set(re.findall(r'\btest-[a-z0-9-]+\.(?:py|sh)\b',runner))
    check('Every named regression script exists',bool(named) and all((ROOT/'scripts'/name).is_file() for name in named))
    check('No automatic live VNPay Sandbox invocation','test-vnpay-sandbox.py' not in runner and 'VNPAY_TMN_CODE=TEST0001' in runner)
    check('SMTP disabled before demo writes','SMTP_ENABLED=false' in runner and 'Disable SMTP in .env' in runner)
    # Static contract only; runtime scrape/backup/provider acceptance still require real Docker.
    routes = json.loads((ROOT/'gateway/ocelot.json').read_text())['Routes']
    check('Gateway retains wishlist and payment callback routes',{'/api/catalog/wishlist','/api/orders/vnpay-ipn'} <= {r['UpstreamPathTemplate'] for r in routes})
    print(f'TOTAL: {count} PASS | 0 FAIL')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
