#!/usr/bin/env python3
"""Offline dashboard routing and audit failure checks using a fake Docker executable."""
import os
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as tmp:
    fake = Path(tmp) / 'docker'
    fake.write_text('''#!/bin/bash
case "$*" in
  *"Detail column"*) echo "${FAKE_DETAIL:-OK}" ;;
  *"SELECT tablename FROM pg_tables"*) printf 'products\\n' ;;
  *) echo "fake result" ;;
esac
''')
    fake.chmod(0o700)
    env = dict(os.environ, PATH=tmp + ':' + os.environ['PATH'], DLM_ROOT=str(ROOT))
    def run(cmd):
        return subprocess.run(['bash', 'scripts/dashboard.sh', cmd], cwd=ROOT, env=env, capture_output=True, text=True)
    help_text = run('--help').stdout
    for command in ('wishlist', 'promotions', 'preorders', 'inventory-history', 'managed-activation'):
        assert command in help_text and run(command).returncode == 0, command
        print('[PASS] dashboard command', command)
    result = run('db-check')
    assert result.returncode != 0 and '[FAIL]' in result.stdout, (result.returncode, result.stdout, result.stderr)
    print('[PASS] Missing required schema returns nonzero')
    fake.write_text('#!/bin/bash\nexit 125\n')
    result = run('db-check')
    assert result.returncode != 0 and result.stdout.count('[BLOCKED]') == 6
    print('[PASS] Docker failure reported for all six databases')
    assert run('unknown-test-command').returncode == 2
    print('[PASS] Unknown command rejected')
print('TOTAL: 8 PASS | 0 FAIL (offline; fake Docker)')
