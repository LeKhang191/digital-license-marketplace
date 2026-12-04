#!/usr/bin/env bash
# Initialize only a missing Grafana password on the isolated local demo stack.
set -euo pipefail
cd "$(dirname "$0")/.."
python3 scripts/test_local.py
umask 077
python3 - <<'PY'
import os, re, secrets
from pathlib import Path
p=Path('.env')
if not p.is_file(): raise SystemExit('[STOP] .env missing; run installer first')
text=p.read_text()
lines=text.splitlines()
key='GRAFANA_ADMIN_PASSWORD'
pattern=re.compile(r'^\s*(?:export\s+)?GRAFANA_ADMIN_PASSWORD\s*=\s*(.*)$')
values=[m.group(1).strip() for line in lines if (m:=pattern.match(line))]
if os.environ.get(key) or any(v not in ('', '""', "''") and not v.startswith('#') for v in values):
    print('[PASS] Existing Grafana password retained (not printed)')
else:
    lines=[line for line in lines if not pattern.match(line)]
    result='\n'.join(lines).rstrip()+'\n'+key+'='+secrets.token_hex(24)+'\n'
    p.chmod(0o600)
    p.write_text(result)
    print('[PASS] Generated Grafana password in private .env (not printed)')
PY
docker compose -f docker-compose.yml -f docker-compose.monitoring.yml config --quiet
