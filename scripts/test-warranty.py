#!/usr/bin/env python3
"""Local integration: policy snapshot, ownership and existing support flow."""
import runpy
from pathlib import Path
from test_local import require_local
from datetime import datetime, timezone, timedelta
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
    t.MANAGER = t.login('catalog_manager')
    t.COORDINATOR = t.login('license_coordinator')
    customer, other = t.login('test-user1'), t.login('test-user2')
    payload = dict(name='TEST Warranty '+t.RUN_ID, slug='warranty-'+t.RUN_ID, description='Local demo', category='Game', price=100000, isActive=True, platform='Steam', warrantyDays=30)
    path='/catalog/products'
    check('Customer cannot configure policy', w.api('POST',path,customer,payload)[0]==403)
    check('Invalid duration rejected', w.api('POST',path,t.MANAGER,{**payload,'warrantyDays':-1})[0]==400)
    product=t.request('POST',path,t.MANAGER,payload)
    pid=product['id']
    check('Public policy round trip',t.request('GET',path+'/'+pid)['warrantyDays']==30)
    t.request('POST','/licenses/import',t.COORDINATOR,{'productId':pid,'keys':['DEMO-WARRANTY-'+t.RUN_ID+'-'+str(i) for i in range(3)]})
    w.seed_wallet(w.subject(customer),1000000)
    order=w.create_order(pid,customer)
    check('Order snapshots policy before payment',order['items'][0]['warrantyDays']==30 and order['items'][0]['warrantyExpiresAtUtc'] is None)
    t.request('PUT',path+'/'+pid,t.MANAGER,{**payload,'warrantyDays':7,'platform':'Xbox'})
    check('Payment and fulfillment',w.pay(order,customer)[0]==200 and w.completed(order))
    rows=t.request('GET','/licenses/me?orderId='+order['id'],customer)
    lic=rows[0]; warranty=lic['warranty']
    check('Purchased duration unchanged',warranty['warrantyDays']==30)
    check('Purchased activation platform unchanged',warranty['activationPlatform']=='Steam')
    expiry=datetime.fromisoformat(warranty['warrantyExpiresAtUtc'].replace('Z','+00:00'))
    check('Expiry approximately 30 days after payment',abs((expiry-datetime.now(timezone.utc)-timedelta(days=30)).total_seconds())<300)
    check('Other customer cannot list purchased license',not t.request('GET','/licenses/me?orderId='+order['id'],other))
    check('Reveal still works',r['reveal'](lic['id'],customer)[0]==200)
    ticket=r['ticket'](order,lic['id'],customer)
    check('Existing support accepts defective key request',bool(ticket))
    check('Coordinator claims ticket',r['claim'](ticket,t.COORDINATOR)[0]==200)
    check('Existing replacement works',w.api('POST','/licenses/replacements/'+ticket,t.COORDINATOR)[0]==200)
    updated=t.request('GET','/licenses/me?orderId='+order['id'],customer)[0]
    check('Replacement retains original warranty',updated['warranty']==warranty)
    print(f'TOTAL: {count} PASS | 0 FAIL')
if __name__=='__main__': main()
