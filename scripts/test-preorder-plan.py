#!/usr/bin/env python3
"""Local-only tests of internal planning; no preorder payment or reservation."""
import runpy
from pathlib import Path
from datetime import datetime, timezone, timedelta
from test_local import require_local
r=runpy.run_path(str(Path(__file__).with_name('test-refund-integration.py')))
w,t=r['w'],r['t']
count=0
def check(label, ok):
    global count
    if not ok: raise SystemExit('[FAIL] '+label)
    count+=1
    print('[PASS] '+label,flush=True)
def main():
    require_local()
    manager,customer=t.login('catalog_manager'),t.login('test-user1')
    path='/catalog/products'
    now=datetime.now(timezone.utc)
    plan=dict(opensAtUtc=(now+timedelta(days=1)).isoformat(),deliveryAtUtc=(now+timedelta(days=3)).isoformat(),quantityLimit=10,price=90000)
    payload=dict(name='TEST Preorder Plan '+t.RUN_ID,slug='preorder-plan-'+t.RUN_ID,category='Game',description='Synthetic local planning test',price=100000,isActive=True,platform='Steam')
    for invalid in [{**plan,'quantityLimit':0},{**plan,'price':0},{**plan,'deliveryAtUtc':plan['opensAtUtc']}]:
        check('Invalid plan rejected',w.api('POST',path,manager,{**payload,'preorderPlan':invalid})[0]==400)
    check('Conflicting clear rejected',w.api('POST',path,manager,{**payload,'preorderPlan':plan,'clearPreorderPlan':True})[0]==400)
    check('Customer cannot configure plan',w.api('POST',path,customer,{**payload,'preorderPlan':plan})[0]==403)
    p=t.request('POST',path,manager,{**payload,'preorderPlan':plan}); route=path+'/'+p['id']
    check('Plan stored',p['preorderPlan']['quantityLimit']==10 and p['preorderPlan']['price']==90000)
    check('Public price unchanged',t.request('GET',route)['price']==100000)
    check('Public plan hidden',t.request('GET',route).get('preorderPlan') is None)
    check('Manager preview',t.request('GET',route+'/preview',manager)['preorderPlan']['quantityLimit']==10)
    status, body = w.api('POST','/orders',customer,dict(productId=p['id'],quantity=1,paymentMethod='WALLET'))
    check(f'No stock bypass (HTTP {status}, code={body.get("code") if isinstance(body, dict) else None})',
          status == 409 and isinstance(body, dict) and body.get('code') == 'INSUFFICIENT_STOCK')
    check('Legacy update preserves plan',t.request('PUT',route,manager,payload)['preorderPlan']['quantityLimit']==10)
    check('Plan audit recorded',any('PreorderPlan' in (row.get('afterJson') or '') for row in t.request('GET',route+'/catalog-history',manager)))
    check('Clear plan',t.request('PUT',route,manager,{**payload,'clearPreorderPlan':True}).get('preorderPlan') is None)
    print(f'TOTAL: {count} PASS | 0 FAIL')
if __name__=='__main__': main()
