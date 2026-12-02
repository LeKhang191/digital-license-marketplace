#!/usr/bin/env python3
"""Local-only synthetic stock tests; no payments or supplier orders."""
import runpy
from pathlib import Path
from datetime import datetime, timezone, timedelta
from test_local import require_local
r = runpy.run_path(str(Path(__file__).with_name('test-refund-integration.py')))
w, t = r['w'], r['t']
count = 0

def check(label, ok):
    global count
    if not ok: raise SystemExit('[FAIL] ' + label)
    count += 1
    print('[PASS] ' + label, flush=True)

def main():
    require_local()
    manager, coordinator, customer = map(t.login, ['catalog_manager', 'license_coordinator', 'test-user1'])
    path = '/catalog/products'
    now = datetime.now(timezone.utc)
    future = (now + timedelta(days=2)).isoformat()
    plan = dict(opensAtUtc=now.isoformat(), deliveryAtUtc=(now+timedelta(days=3)).isoformat(), quantityLimit=10, price=90000)
    products = []
    def create(name, **extra):
        payload = dict(name='TEST Early Inventory '+name+' '+t.RUN_ID, slug='early-stock-'+name+'-'+t.RUN_ID, description='Synthetic local test', category='Game', price=100000, isActive=True, platform='Steam', publishAtUtc=future)
        payload.update(extra)
        p = t.request('POST', path, manager, payload)
        products.append((p['id'],payload))
        return p['id']
    def stock(pid, token=coordinator):
        return w.api('POST','/licenses/import',token,{'productId':pid,'keys':['DEMO-EARLY-'+t.RUN_ID+'-'+pid]})
    try:
        pid = create('planned', preorderPlan=plan)
        plain = create('no-plan')
        draft = create('draft', preorderPlan=plan, isActive=False)
        route = path+'/'+pid
        listing = path+'/early-inventory'
        check('Anonymous staff list blocked', w.api('GET',listing)[0]==401)
        check('Customer staff list blocked', w.api('GET',listing,customer)[0]==403)
        check('Manager cannot use coordinator endpoint', w.api('GET',listing,manager)[0]==403)
        check('Coordinator identity endpoint accepts scheduled plan', t.request('GET',route+'/early-inventory',coordinator)['slug'].startswith('early-stock-planned-'))
        check('Customer identity blocked', w.api('GET',route+'/early-inventory',customer)[0]==403)
        ids = set(); page = 1
        while True:
            result = t.request('GET',listing+'?page='+str(page)+'&pageSize=50',coordinator)
            ids.update(p['id'] for p in result['items'])
            if page*result['pageSize']>=result['total']: break
            page += 1
        check('Only eligible test product appears in staff list', pid in ids and plain not in ids and draft not in ids)
        check('Scheduled product remains private', w.api('GET',route)[0]==404)
        check('Customer cannot import', stock(pid,customer)[0]==403)
        check('Unplanned scheduled product cannot import', stock(plain)[0]==404)
        check('Inactive draft cannot import', stock(draft)[0]==404)
        status, body = stock(pid)
        check('Coordinator imports early stock', status in (200,201) and body['imported']==1)
        status, body = stock(pid)
        check('Duplicate key does not increase stock', status in (200,201) and body['imported']==0 and body['duplicates']==1)
        check('Product remains hidden after import', w.api('GET',route)[0]==404)
        check('Normal order still blocked after import', w.api('POST','/orders',customer,dict(productId=pid,quantity=1,paymentMethod='WALLET'))[0]==400)
        check('Stock recorded without assignment', any(i['productId']==pid and i['available']==1 and i['assigned']==0 for i in t.request('GET','/licenses/inventory',coordinator)))
        print(f'TOTAL: {count} PASS | 0 FAIL')
    finally:
        for pid,payload in products:
            t.request('PUT',path+'/'+pid,manager,{**payload,'isActive':False})

if __name__ == '__main__': main()
