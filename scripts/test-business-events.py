#!/usr/bin/env python3
"""Check Prometheus counter deltas for a single local Wallet payment and its retries."""
import argparse
import base64
import json
import os
import runpy
import time
from pathlib import Path
from urllib.parse import urlencode, urlsplit
from urllib.request import urlopen
from test_local import require_local

r=runpy.run_path(str(Path(__file__).with_name('test-cart-checkout.py')))
w,t,subject=r['w'],r['t'],r['subject']
count=0

def check(label, condition):
    global count
    if not condition: raise SystemExit('[FAIL] '+label)
    count+=1
    print('[PASS] '+label,flush=True)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--prometheus',default='http://127.0.0.1:19090')
    args=p.parse_args(); u=urlsplit(args.prometheus)
    if u.scheme!='http' or u.hostname!='127.0.0.1' or not u.port or u.username or u.password or u.path or u.query or u.fragment: p.error('Use loopback Prometheus endpoint only')
    require_local()
    if os.environ.get('DLM_RELEASE_DEMO') != '1': return 2
    def query(expr):
        with urlopen(args.prometheus+'/api/v1/query?'+urlencode({'query':expr}),timeout=10) as resp:
            result=json.load(resp)['data']['result']
        if len(result)!=1: raise RuntimeError('Missing or multiple metric series; isolated single replica required')
        return float(result[0]['value'][1])
    selectors={s:f'dlm_business_events_total{{job="dlm",service="{s}",event="{event}"}}'
               for s,event in [('payment','wallet_payment_succeeded'),('license-vault','licenses_assigned')]}
    def value(s): return query(selectors[s])
    def sampled(s): return query('timestamp('+selectors[s]+')')
    before={s:value(s) for s in selectors}
    # Do not accept an observation from a previous process after a restart.
    uptime={s:query(f'dlm_process_uptime_seconds{{job="dlm",service="{s}"}}') for s in selectors}
    t.MANAGER=t.login('catalog_manager'); t.COORDINATOR=t.login('license_coordinator'); customer=t.login('test-user1')
    claims=customer.split('.')[1]; claims=json.loads(base64.urlsafe_b64decode(claims+'='*(-len(claims)%4)))
    # The test account created by create-test-users.sh uses the reserved example.com address.
    # Never risk sending a synthetic transaction notification to a real verified mailbox.
    if claims.get('email_verified') and claims.get('email','').lower() != 'test-user1@example.com':
        print('[BLOCKED] Demo customer has a different verified mailbox; no synthetic purchase created.')
        return 2
    pid=t.create_product('release-metric',1)
    w.seed_wallet(subject(customer),100000)
    order=w.create_order(pid,customer)
    check('Wallet payment accepted',w.pay(order,customer)[0]==200)
    check('Order completed',w.completed(order))
    check('Synthetic notification skipped while SMTP disabled',t.wait_for(lambda: t.sql('notification_db',f'''SELECT count(*) FROM notification_messages WHERE "OrderId"={t.literal(order['id'])} AND "Type"='COMPLETED' AND "Status"='SKIPPED';''')=='1',timeout=90))
    for _ in range(3): check('Payment replay accepted without second debit',w.pay(order,customer)[0]==200)
    check('Database contains exactly one payment and debit',w.payment_count(order)==1 and w.ledger_count(order)==1)
    deadline=time.monotonic()+90
    while time.monotonic()<deadline and not all(value(s)>=before[s]+1 for s in selectors): time.sleep(3)
    check('Wallet payment and license assignment counters increased once',all(value(s)==before[s]+1 for s in selectors))
    stamps={s:sampled(s) for s in selectors}
    deadline=time.monotonic()+60
    while time.monotonic()<deadline and not all(sampled(s)>stamps[s] for s in selectors): time.sleep(3)
    check('New scrape observed',all(sampled(s)>stamps[s] for s in selectors))
    check('Repeated payment does not increase business counters',all(value(s)==before[s]+1 for s in selectors))
    check('Metric processes have not restarted',all(query(f'dlm_process_uptime_seconds{{job="dlm",service="{s}"}}')>=uptime[s] for s in selectors))
    print(f'TOTAL: {count} PASS | 0 FAIL')
    return 0

if __name__=='__main__': raise SystemExit(main())
