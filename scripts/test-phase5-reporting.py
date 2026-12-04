#!/usr/bin/env python3
"""Local demo: verify full campaign summary independent of page size."""
import runpy
from pathlib import Path
from datetime import datetime, timezone, timedelta
from test_local import require_local
r=runpy.run_path(str(Path(__file__).with_name('test-refund-integration.py')))
w,t=r['w'],r['t']
count=0

def check(name, ok):
    global count
    if not ok: raise SystemExit('[FAIL] '+name)
    count+=1
    print('[PASS] '+name,flush=True)

def main():
    require_local()
    promo=t.login('promotion_manager')
    customer=t.login('test-user1')
    path='/catalog/promotions'
    summary=path+'?summary=true'
    check('Anonymous campaign summary denied',w.api('GET',summary,None)[0]==401)
    check('Customer campaign summary denied',w.api('GET',summary,customer)[0]==403)
    check('Auditor campaign summary denied',w.api('GET',summary,t.login('transaction_auditor'))[0]==403)
    before=t.request('GET',summary,promo)
    now=datetime.now(timezone.utc)
    payload=dict(startsAtUtc=(now+timedelta(days=2)).isoformat(),endsAtUtc=(now+timedelta(days=3)).isoformat(),discountPercent=15)
    # Creates local demo drafts; no price changes. Keep evidence like existing test suites.
    rows=[t.request('POST',path,promo,{**payload,'name':f'TEST report {t.RUN_ID} {i}'}) for i in range(21)]
    after=t.request('GET',summary,promo)
    check('Summary counts all 21 new drafts',after['draft']==before['draft']+21 and after['total']==before['total']+21)
    check('List remains paginated',len(t.request('GET',path,promo))==20)
    first=rows[0]
    scheduled=t.request('POST',path+'/'+first['id']+'/schedule',promo,{'revision':first['revision']})
    try:
        current=t.request('GET',summary,promo)
        check('Future campaign counted as scheduled',current['scheduled']==after['scheduled']+1 and current['draft']==after['draft']-1)
        check('Lifecycle buckets sum to total',sum(current[k] for k in ['draft','scheduled','active','ended','stopped'])==current['total'])
    finally:
        t.request('POST',path+'/'+first['id']+'/stop',promo,{'revision':scheduled['revision']})
    check('Stopped campaign count increases',t.request('GET',summary,promo)['stopped']==before['stopped']+1)
    print(f'TOTAL: {count} PASS | 0 FAIL')

if __name__=='__main__': main()
