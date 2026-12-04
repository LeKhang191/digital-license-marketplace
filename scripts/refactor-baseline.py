#!/usr/bin/env python3
"""Read-only local demo snapshot. Prints aggregates only; no raw queries, env, IDs or keys."""
import argparse
import json
import os
from pathlib import Path
import statistics
import subprocess
import time
from urllib.request import build_opener, ProxyHandler, HTTPRedirectHandler

ROOT = Path(__file__).resolve().parents[1]
SERVICES = ('catalog','gateway','grafana','keycloak','license-vault','notification','order','payment','postgres','prometheus','rabbitmq','support')
DATABASES = ('catalog_db','order_db','license_db','payment_db','support_db','notification_db')


def run(*args, stdin=None):
    return subprocess.check_output(args, cwd=ROOT, input=stdin, text=True, timeout=60, stderr=subprocess.DEVNULL).strip()


def compose(*args, stdin=None):
    return run('docker','compose','-f','docker-compose.yml','-f','docker-compose.monitoring.yml',*args,stdin=stdin)


def check_local():
    if any(os.environ.get(k) for k in ('DOCKER_HOST','DOCKER_CONTEXT','COMPOSE_FILE','COMPOSE_PROJECT_NAME')):
        raise SystemExit('[STOP] Unset custom Docker/Compose variables; local demo only')
    context = run('docker','context','show')
    if not run('docker','context','inspect',context,'--format','{{.Endpoints.docker.Host}}').startswith('unix://'):
        raise SystemExit('[STOP] Local Unix Docker socket required')
    if run('uname','-n').startswith('khenserver') or os.environ.get('CODESPACES') == 'true':
        raise SystemExit('[STOP] Run this benchmark on the local demo machine')


def db_stats():
    # Read-only transaction; avoid query texts, rows containing customer data, or full connection metadata.
    sql = '''BEGIN READ ONLY;
SET LOCAL statement_timeout='5s';
SELECT current_database(), pg_size_pretty(pg_database_size(current_database()));
SELECT relname, n_live_tup, n_dead_tup, seq_scan, idx_scan, seq_tup_read, idx_tup_fetch,
       pg_size_pretty(pg_total_relation_size(relid)) AS total_size
FROM pg_stat_user_tables ORDER BY seq_tup_read DESC, relname;
SELECT relname, indexrelname, idx_scan, pg_size_pretty(pg_relation_size(indexrelid)) AS size
FROM pg_stat_user_indexes ORDER BY idx_scan, indexrelname;
SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY tablename,indexname;
SELECT extname,extversion FROM pg_extension ORDER BY extname;
COMMIT;'''
    for db in DATABASES:
        print('\n==========',db,'==========',flush=True)
        print(compose('exec','-T','postgres','psql','-X','-U','app','-d',db,'-v','ON_ERROR_STOP=1','-P','pager=off',stdin=sql))
    print('\n========== CONNECTIONS (AGGREGATE) ==========')
    print(compose('exec','-T','postgres','psql','-X','-U','app','-d','postgres','-v','ON_ERROR_STOP=1','-P','pager=off',stdin='BEGIN READ ONLY; SELECT datname,state,count(*) FROM pg_stat_activity GROUP BY datname,state ORDER BY datname,state; COMMIT;'))


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None


def runtime():
    print('========== CONTAINERS ==========',flush=True)
    print(compose('ps','-a'))
    ids = []
    for service in SERVICES:
        current = compose('ps','-q',service).splitlines()
        if len(current) != 1:
            raise SystemExit('[STOP] Expected exactly one running instance of '+service)
        ids.append(current[0])
    print('========== RESOURCE SAMPLES ==========',flush=True)
    for i in range(5):
        print('--- SAMPLE',i+1,'---',flush=True)
        print(run('docker','stats','--no-stream','--format','table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}\t{{.PIDs}}\t{{.BlockIO}}',*ids),flush=True)
        if i<4: time.sleep(5)
    print('========== RESTART COUNTS ==========')
    print(run('docker','inspect','--format','{{.Name}} RestartCount={{.RestartCount}} OOMKilled={{.State.OOMKilled}}',*ids))
    print('========== DOCKER IMAGES ==========')
    print(compose('images'))
    print('========== DOCKER STORAGE ==========')
    print(run('docker','system','df'))
    # Match original baseline: 20 sequential requests per endpoint, no auth or writes.
    print('========== API LATENCY ==========',flush=True)
    opener = build_opener(ProxyHandler({}), NoRedirect())
    for endpoint, expected in (('/api/catalog/products',200),('/api/orders',401)):
        times=[]
        print('---',endpoint,'---',flush=True)
        for _ in range(20):
            line=run('curl','--noproxy','*','-sS','--max-time','10','-o','/dev/null',
                     '-w','HTTP=%{http_code} TTFB=%{time_starttransfer}s TOTAL=%{time_total}s',
                     'http://localhost:8000'+endpoint)
            print(line)
            status, _, total=line.split()
            if status != f'HTTP={expected}': raise SystemExit('[FAIL] Unexpected status')
            times.append(float(total.removeprefix('TOTAL=').removesuffix('s'))*1000)
        print(f'median_ms={statistics.median(times):.3f} mean_ms={statistics.mean(times):.3f} p95_nearest_rank_ms={sorted(times)[18]:.3f}')
    print('========== PROMETHEUS ==========')
    with opener.open('http://127.0.0.1:19090/api/v1/query?query=up',timeout=10) as response:
        data=json.load(response)['data']['result']
    expected=set(SERVICES)-{'grafana','keycloak','postgres','prometheus','rabbitmq'}
    targets={x['metric'].get('service'):x['value'][1] for x in data if x['metric'].get('job')=='dlm'}
    print(json.dumps(targets,sort_keys=True))
    if set(targets)!=expected or any(x!='1' for x in targets.values()):
        raise SystemExit('[FAIL] Prometheus scrape targets not healthy')


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--db-only',action='store_true',help='Only read aggregate database statistics')
    args=p.parse_args()
    check_local()
    if not args.db_only: runtime()
    db_stats()
    print('========== BASELINE COMPLETED ==========')


if __name__=='__main__':
    try: main()
    except (OSError, subprocess.SubprocessError, ValueError, KeyError) as exc:
        raise SystemExit('[FAIL] Baseline collection: '+type(exc).__name__) from None
