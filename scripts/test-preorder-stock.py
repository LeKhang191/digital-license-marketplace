#!/usr/bin/env python3
"""Local-only synthetic preorder waiting/retry checks. Enable all three preorder flags."""
import runpy
from datetime import datetime, timezone, timedelta
from decimal import Decimal
from pathlib import Path
from test_local import require_local
r = runpy.run_path(str(Path(__file__).with_name('test-refund-integration.py')))
w,t = r['w'],r['t']

def main():
    require_local()
    manager,coordinator = t.login('catalog_manager'),t.login('license_coordinator')
    owner = t.login('test-user1')
    now = datetime.now(timezone.utc)
    delivery = now+timedelta(seconds=75)
    plan = dict(opensAtUtc=(now-timedelta(minutes=5)).isoformat(),deliveryAtUtc=delivery.isoformat(),quantityLimit=1,price=90000,reservationEnabled=True)
    fixtures=[]
    count=0
    def check(label, ok):
        nonlocal count
        if not ok: raise SystemExit('[FAIL] '+label)
        count+=1
        print('[PASS] '+label,flush=True)
    def create(name):
        payload=dict(name='TEST Stock Wait '+name+' '+t.RUN_ID,slug='stock-wait-'+name+'-'+t.RUN_ID,description='Synthetic local test',category='Game',price=100000,isActive=True,platform='Steam',warrantyDays=30,preorderPlan=plan)
        pid=t.request('POST','/catalog/products',manager,payload)['id']
        fixtures.append((pid,payload))
        status,order=w.api('POST','/orders',owner,dict(productId=pid,quantity=1,paymentMethod='WALLET',isPreorder=True))
        check(name+' reservation',status in (200,201))
        check(name+' payment',w.pay(order,owner)[0]==200)
        return pid,order
    def state(order):
        return t.sql('license_db',f'''SELECT "Status" FROM allocation_results WHERE "OrderId"={t.literal(order['id'])}''').strip()
    try:
        w.seed_wallet(w.subject(owner),1000000)
        before=w.balance(owner)
        pid,order=create('retry')
        _,expired=create('timeout')
        check('No early allocation',t.assigned_count(order['id'])==0 and datetime.now(timezone.utc)<delivery)
        print('Waiting for actual delivery deadline...',flush=True)
        check('Shortage becomes durable waiting',t.wait_for(lambda:state(order)=='WAITING_STOCK',timeout=150))
        check('Second shortage waits',t.wait_for(lambda:state(expired)=='WAITING_STOCK',timeout=60))
        check('No premature refund or assignment',r['refund_count'](order)==0 and t.assigned_count(order['id'])==0)
        t.request('POST','/licenses/import',coordinator,{'productId':pid,'keys':['DEMO-STOCK-WAIT-'+t.RUN_ID]})
        check('Stock replenishment automatically completes',t.wait_for(lambda:t.order_status(order['id'])=='COMPLETED',timeout=90))
        check('Exactly one license delivered',t.assigned_count(order['id'])==1 and state(order)=='ASSIGNED')
        check('No refund on successful retry',r['refund_count'](order)==0 and w.ledger_count(order)==1)
        lic=t.request('GET','/licenses/me?orderId='+order['id'],owner)[0]
        expiry=datetime.fromisoformat(lic['warranty']['warrantyExpiresAtUtc'].replace('Z','+00:00'))
        check('Warranty starts after deadline',expiry-timedelta(days=30)>=delivery)
        # Advance only the synthetic waiting record age, never system clock.
        t.sql('license_db',f'''UPDATE allocation_results SET "ProcessedAtUtc"=now()-interval '25 hours', "NextRetryAtUtc"=now() WHERE "OrderId"={t.literal(expired['id'])} AND "Status"='WAITING_STOCK' ''')
        check('Expired waiting record refunds',t.wait_for(lambda:t.order_status(expired['id'])=='REFUNDED',timeout=120))
        check('Exactly one refund and no key',r['refund_count'](expired)==1 and t.assigned_count(expired['id'])==0)
        check('Wallet ledger correct',w.balance(owner)==before-Decimal(90000) and w.ledger_consistent(w.subject(owner)))
        print(f'TOTAL: {count} PASS | 0 FAIL')
    finally:
        for pid,payload in fixtures:
            t.request('PUT','/catalog/products/'+pid,manager,{**payload,'isActive':False,'preorderPlan':{**plan,'reservationEnabled':False}})

if __name__=='__main__': main()
