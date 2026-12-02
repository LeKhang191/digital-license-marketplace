#!/usr/bin/env python3
"""Local-only authorization, revision and draft isolation checks."""
import runpy
from pathlib import Path
from datetime import datetime, timezone, timedelta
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
    promo = t.login('promotion_manager')
    manager = t.login('catalog_manager')
    customer = t.login('test-user1')
    path = '/catalog/promotions'
    now = datetime.now(timezone.utc)
    payload = dict(name='TEST campaign '+t.RUN_ID, startsAtUtc=now.isoformat(),
                   endsAtUtc=(now+timedelta(days=1)).isoformat(), discountPercent=15, revision=0)
    check('Anonymous denied', w.api('GET', path, None)[0] == 401)
    for role, token in [('customer',customer),('catalog_manager',manager),('license_coordinator',t.login('license_coordinator')),('transaction_auditor',t.login('transaction_auditor'))]:
        check(role+' cannot list drafts', w.api('GET', path, token)[0] == 403)
        check(role+' cannot create drafts', w.api('POST', path, token, payload)[0] == 403)
    check('Invalid discount rejected', w.api('POST',path,promo,{**payload,'discountPercent':101})[0]==400)
    check('Invalid interval rejected', w.api('POST',path,promo,{**payload,'endsAtUtc':payload['startsAtUtc']})[0]==400)
    draft = t.request('POST',path,promo,payload)
    check('Draft created',draft['revision']==1 and draft['discountPercent']==15)
    updated = t.request('PUT',path+'/'+draft['id'],promo,{**payload,'revision':1,'discountPercent':20})
    check('Revision increments',updated['revision']==2 and updated['discountPercent']==20)
    check('Stale update blocked', w.api('PUT',path+'/'+draft['id'],promo,{**payload,'revision':1})[0]==409)
    check('Draft listed',any(x['id']==draft['id'] for x in t.request('GET',path,promo)))
    check('Promotion staff cannot list customer orders', w.api('GET','/orders',promo)[0]==403)
    check('Promotion staff cannot create catalog product',w.api('POST','/catalog/products',promo,dict(name='Forbidden',slug='forbidden-'+t.RUN_ID,category='Game',price=100000,isActive=True))[0]==403)
    print(f'TOTAL: {count} PASS | 0 FAIL')
if __name__=='__main__': main()
