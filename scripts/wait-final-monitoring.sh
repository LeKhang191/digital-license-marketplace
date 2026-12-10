#!/usr/bin/env bash
# Require a fresh successful scrape from each of the seven targets, not stale samples.
set -euo pipefail
prom_port=${1:?Prometheus port required}; graf_port=${2:?Grafana port required}
[[ $prom_port =~ ^[0-9]+$ && $graf_port =~ ^[0-9]+$ ]]
fresh_after=$(date +%s)
for _ in $(seq 1 40); do
    if curl -fsS --max-time 3 "http://127.0.0.1:$prom_port/-/ready" >/dev/null 2>&1 &&
       curl -fsS --max-time 3 "http://127.0.0.1:$graf_port/api/health" >/dev/null 2>&1 &&
       python3 - "$prom_port" "$fresh_after" <<'PYREADY'
import json, sys
from urllib.request import urlopen
from urllib.parse import urlencode
try:
    with urlopen('http://127.0.0.1:'+sys.argv[1]+'/api/v1/query?'+urlencode({'query':'timestamp(up{job="dlm"} == 1)'}),timeout=3) as r:
        rows=json.load(r)['data']['result']
    expected={'gateway','catalog','order','payment','license-vault','support','notification'}
    assert len(rows)==7 and {x['metric']['service'] for x in rows if float(x['value'][1]) >= int(sys.argv[2])} == expected
except Exception:
    sys.exit(1)
PYREADY
    then echo '[PASS] Seven fresh Prometheus scrapes and Grafana ready'; exit 0; fi
    sleep 3
done
echo '[FAIL] Fresh monitoring samples or Grafana readiness missing' >&2
exit 1
