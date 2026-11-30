#!/usr/bin/env python3
"""Verify private monitoring, export service OpenAPI JSON; no business writes."""
import argparse, json, os, subprocess, sys, time
from pathlib import Path
from urllib.request import urlopen
from urllib.parse import urlencode
from urllib.error import HTTPError
ROOT=Path(__file__).resolve().parents[1]
SERVICES={'gateway','catalog','order','payment','license-vault','support','notification'}
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--prometheus',default='http://127.0.0.1:19090')
parser.add_argument('--gateway',default='http://127.0.0.1:8000')
parser.add_argument('--grafana',default='http://127.0.0.1:13000')
parser.add_argument('--output',type=Path,default=Path.home()/'.dlm-demo-evidence'/'openapi')
args=parser.parse_args()
if not all(url.startswith('http://127.0.0.1:') or url.startswith('http://localhost:') for url in [args.prometheus,args.gateway,args.grafana]): parser.error('Use local loopback URLs (run on deployment host).')
errors=0
for path,expected in [('/api/catalog/products',200),('/api/orders',401),('/metrics',404),('/openapi/v1.json',404)]:
    try:
        with urlopen(args.gateway+path,timeout=10) as res: code=res.status
    except HTTPError as exc: code=exc.code
    except OSError: code=0
    print('[PASS]' if code==expected else '[FAIL]',path,'HTTP',code,'expected',expected); errors+=int(code!=expected)
for i in range(10):
    try:
        with urlopen(args.prometheus+'/api/v1/query?'+urlencode({'query':'up{job="dlm"}'}),timeout=5) as res: data=json.load(res)
        up={x['metric']['service']:float(x['value'][1]) for x in data['data']['result']}
        if set(up)==SERVICES and all(v==1 for v in up.values()): break
    except (OSError,KeyError,ValueError): up={}
    if i<9: time.sleep(5)
for service in sorted(SERVICES):
    ok=up.get(service)==1; print('[PASS]' if ok else '[FAIL]',service,'Prometheus scrape',up.get(service)); errors+=int(not ok)
def prom(query):
    with urlopen(args.prometheus+'/api/v1/query?'+urlencode({'query':query}),timeout=5) as res:
        return json.load(res)['data']['result']
try:
    ready=prom('dlm_notification_consumer_ready{job="dlm"}')
    ok=len(ready)==1 and float(ready[0]['value'][1])==1
    print('[PASS]' if ok else '[FAIL]','notification consumer readiness'); errors+=int(not ok)
    uptime=prom('dlm_process_uptime_seconds{job="dlm"}')
    ok={v['metric']['service'] for v in uptime}==SERVICES
    print('[PASS]' if ok else '[FAIL]','uptime series for all services'); errors+=int(not ok)
    def catalog_count():
        rows=prom('sum(dlm_http_requests_total{job="dlm",service="catalog",status_class="2xx"})')
        if len(rows)!=1: raise ValueError('missing catalog count')
        return float(rows[0]['value'][1])
    before=catalog_count()
    for _ in range(3):
        with urlopen(args.gateway+'/api/catalog/products?pageSize=1',timeout=10) as res: res.read()
    after=before
    for _ in range(8):
        time.sleep(4); after=catalog_count()
        if after>=before+3: break
    ok=after>=before+3
    print('[PASS]' if ok else '[FAIL]','Catalog 2xx counter',before,'->',after); errors+=int(not ok)
except (OSError,KeyError,ValueError) as exc:
    print('[FAIL] Prometheus metric check:',type(exc).__name__); errors+=1
try:
    with urlopen(args.grafana+'/api/health',timeout=10) as res: health=json.load(res)
    ok=health.get('database')=='ok'
    print('[PASS]' if ok else '[FAIL]','Grafana health database'); errors+=int(not ok)
except (OSError,ValueError) as exc:
    print('[FAIL] Grafana health:',type(exc).__name__); errors+=1
# Direct internal request through existing Prometheus container. No exposed app admin ports.
# Resolve the live container address on a shared Docker network, rather than
# depending on BusyBox wget's DNS resolver (which may differ from Prometheus).
def service_networks(service):
    ids=subprocess.check_output(['docker','compose','ps','-q',service],cwd=ROOT,timeout=15,text=True).split()
    if len(ids)!=1: raise ValueError(f'{service}: expected one running container')
    raw=subprocess.check_output(['docker','inspect','--format','{{json .NetworkSettings.Networks}}',ids[0]],cwd=ROOT,timeout=15)
    return json.loads(raw)
def internal_ipv4(service):
    source=service_networks('prometheus')
    target=service_networks(service)
    shared=[n for n in sorted(source.keys() & target.keys()) if source[n].get('IPAddress') and target[n].get('IPAddress')]
    backend=[n for n in shared if n=='backend' or n.endswith('_backend')]
    chosen=backend if backend else shared
    if len(chosen)!=1: raise ValueError(f'{service}: expected one shared backend IPv4 network')
    return target[chosen[0]]['IPAddress']
os.umask(0o077); args.output.mkdir(parents=True,exist_ok=True)
for service in sorted(SERVICES-{'gateway','notification'}):
    try:
        raw=subprocess.check_output(['docker','compose','exec','-T','prometheus','wget','-qO-',f'http://{internal_ipv4(service)}:9091/openapi/v1.json'],cwd=ROOT,timeout=30)
        data=json.loads(raw); paths=data.get('paths',{})
        if not data.get('openapi') or not paths: raise ValueError('empty OpenAPI')
        (args.output/(service+'.json')).write_text(json.dumps(data,indent=2)+'\n')
        print('[PASS]',service,'OpenAPI paths:',len(paths))
    except (subprocess.SubprocessError,ValueError,OSError) as exc:
        print('[FAIL]',service,'OpenAPI:',type(exc).__name__,str(exc)); errors+=1
print('OpenAPI evidence directory:',args.output)
print('SMOKE ERRORS:',errors)
sys.exit(int(errors>0))
