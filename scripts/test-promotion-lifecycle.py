#!/usr/bin/env python3
"""Local-only schedule, stop, clone and history tests; no checkout changes."""
import runpy
from pathlib import Path
from datetime import datetime, timezone, timedelta
from concurrent.futures import ThreadPoolExecutor
from test_local import require_local
r = runpy.run_path(str(Path(__file__).with_name('test-refund-integration.py')))
w, t = r['w'], r['t']
count = 0

def check(label, ok):
    global count
    if not ok:
        raise SystemExit('[FAIL] ' + label)
    count += 1
    print('[PASS] ' + label, flush=True)

def main():
    require_local()
    promo, customer = t.login('promotion_manager'), t.login('test-user1')
    path = '/catalog/promotions'
    now = datetime.now(timezone.utc)
    payload = dict(name='Lifecycle '+t.RUN_ID, startsAtUtc=(now+timedelta(hours=1)).isoformat(),
                   endsAtUtc=(now+timedelta(hours=2)).isoformat(), discountPercent=20, revision=0,
                   rules=[dict(scope='Launcher',target='Steam',discountPercent=25,excluded=False)])
    draft = t.request('POST',path,promo,payload)
    route = path+'/'+draft['id']
    check('New campaign is draft',draft['state']=='DRAFT')
    check('Anonymous cannot schedule',w.api('POST',route+'/schedule',None,{'revision':1})[0]==401)
    check('Customer cannot schedule',w.api('POST',route+'/schedule',customer,{'revision':1})[0]==403)
    check('Stale revision cannot schedule',w.api('POST',route+'/schedule',promo,{'revision':2})[0]==409)
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda _: w.api('POST',route+'/schedule',promo,{'revision':1})[0], range(2)))
    check('Concurrent schedule transitions exactly once',sorted(responses)==[200,409])
    check('Scheduled campaign immutable',w.api('PUT',route,promo,{**payload,'revision':2})[0]==409)
    clone = t.request('POST',route+'/clone',promo,dict(name='Clone '+t.RUN_ID,startsAtUtc=payload['startsAtUtc'],endsAtUtc=payload['endsAtUtc'],revision=2))
    check('Clone is fresh draft with same rules',clone['id']!=draft['id'] and clone['state']=='DRAFT' and clone['revision']==1 and clone['rulesJson']==draft['rulesJson'])
    check('Customer cannot stop',w.api('POST',route+'/stop',customer,{'revision':2})[0]==403)
    stopped = t.request('POST',route+'/stop',promo,{'revision':2})
    check('Stop transition recorded',stopped['state']=='STOPPED' and stopped['revision']==3)
    check('Stopped campaign cannot restart',w.api('POST',route+'/schedule',promo,{'revision':3})[0]==409)
    check('Customer cannot see history',w.api('GET',route+'/history',customer)[0]==403)
    history = t.request('GET',route+'/history',promo)
    check('Audit contains each revision',[x['revision'] for x in history]==[3,2,1])
    expired = t.request('POST',path,promo,{**payload,'startsAtUtc':(now-timedelta(hours=2)).isoformat(),'endsAtUtc':(now-timedelta(hours=1)).isoformat()})
    check('Expired draft cannot schedule',w.api('POST',path+'/'+expired['id']+'/schedule',promo,{'revision':1})[0]==409)
    print(f'TOTAL: {count} PASS | 0 FAIL')
if __name__=='__main__': main()
