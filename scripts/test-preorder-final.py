#!/usr/bin/env python3
"""Local synthetic wallet/stock lifecycle; enable all four preorder flags and disable SMTP."""
import runpy
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
from decimal import Decimal
from pathlib import Path
from test_local import require_local

r = runpy.run_path(str(Path(__file__).with_name('test-refund-integration.py')))
w,t = r['w'],r['t']


def main():
    require_local()
    manager, coordinator, a, b = (t.login(u) for u in
        ('catalog_manager','license_coordinator','test-user1','test-user2'))
    now = datetime.now(timezone.utc).replace(microsecond=0)
    original = now + timedelta(seconds=180)
    delayed = original + timedelta(seconds=45)
    plan = dict(opensAtUtc=(now-timedelta(minutes=5)).isoformat(),deliveryAtUtc=original.isoformat(),quantityLimit=10,price=90000,reservationEnabled=True)
    products = []
    count = 0

    def check(label, ok):
        nonlocal count
        if not ok: raise SystemExit('[FAIL] '+label)
        count += 1
        print('[PASS] '+label,flush=True)
    def create(name):
        payload = dict(name='TEST Preorder Final '+name+' '+t.RUN_ID,slug='pre-final-'+name+'-'+t.RUN_ID,description='Synthetic local demo',category='Game',price=100000,isActive=True,platform='Steam',warrantyDays=30,preorderPlan=plan)
        pid = t.request('POST','/catalog/products',manager,payload)['id']
        products.append((pid,payload))
        return pid
    def stock(pid, suffix):
        t.request('POST','/licenses/import',coordinator,{'productId':pid,'keys':['DEMO-PRE-FINAL-'+suffix+'-'+t.RUN_ID]})
    def reserve(pid, token, qty):
        status, order = w.api('POST','/orders',token,dict(productId=pid,quantity=qty,paymentMethod='WALLET',isPreorder=True))
        check('Reserve '+str(qty)+' key(s)',status in (200,201))
        check('Pay reservation',w.pay(order,token)[0]==200)
        check('Payment confirmed',t.wait_for(lambda:t.order_status(order['id'])=='PAID',timeout=30))
        return order
    def held(order):
        return int(t.sql('license_db',f'''SELECT count(*) FROM license_keys WHERE "OrderId"={t.literal(order['id'])} AND "Status"='RESERVED' '''))
    def state(order):
        return t.sql('license_db',f'''SELECT "Status" FROM allocation_results WHERE "OrderId"={t.literal(order['id'])}''').strip()
    def available(pid):
        return t.request('GET','/licenses/availability/'+pid)['available']
    def movement(order,kind):
        return int(t.sql('license_db',f'''SELECT count(*) FROM inventory_movements WHERE "OrderId"={t.literal(order['id'])} AND "Kind"={t.literal(kind)}'''))
    def notification(order,kind):
        return int(t.sql('notification_db',f'''SELECT count(*) FROM notification_messages WHERE "OrderId"={t.literal(order['id'])} AND "Type"={t.literal(kind)}'''))
    try:
        w.seed_wallet(w.subject(a),2000000); w.seed_wallet(w.subject(b),2000000)
        initial_b=w.balance(b)
        pid=create('priority'); timeout_pid=create('timeout')
        stock(pid,'first'); stock(timeout_pid,'timeout')
        first=reserve(pid,a,2)
        check('One key reserved before deadline',t.wait_for(lambda:held(first)==1 and state(first)=='RESERVING_STOCK',timeout=40))
        second=reserve(pid,b,1)
        check('Later paid order waits',t.wait_for(lambda:state(second)=='RESERVING_STOCK',timeout=40) and held(second)==0)
        expiring=reserve(timeout_pid,a,2)
        check('Partial timeout fixture reserved',t.wait_for(lambda:held(expiring)==1,timeout=40))
        check('Reserved key not visible to customer',t.request('GET','/licenses/me?orderId='+first['id'],a)==[] and t.assigned_count(first['id'])==0)
        check('Available stock excludes reserved keys',available(pid)==0)
        check('Normal purchase cannot consume reserved stock',w.api('POST','/orders',b,dict(productId=pid,quantity=1,paymentMethod='WALLET'))[0]==409)
        # Restart only the local service after durable queue state exists.
        subprocess.run(['docker','compose','restart','license-vault'],cwd=t.ROOT,check=True)
        check('Pending claim survives restart',state(first)=='RESERVING_STOCK' and held(first)==1)
        def vault_ready():
            try: return w.api('GET','/licenses/availability/'+pid)[0]==200
            except Exception: return False
        check('License Vault recovered',t.wait_for(vault_ready,timeout=45))
        stock(pid,'older')
        check('Older paid order receives next key',t.wait_for(lambda:held(first)==2 and state(first)=='STOCK_RESERVED',timeout=45) and held(second)==0)
        stock(pid,'later')
        check('Later order receives following key',t.wait_for(lambda:held(second)==1 and state(second)=='STOCK_RESERVED',timeout=45))
        inventory=t.request('GET','/licenses/inventory',coordinator)
        row=next(i for i in inventory if i['productId']==pid)
        check('Inventory reports three held keys',row['reserved']==3 and row['available']==0)
        check('Reservation movements recorded',movement(first,'RESERVE')==2 and movement(second,'RESERVE')==1)
        cancel='/orders/'+second['id']+'/cancel-preorder'
        check('Foreign cancellation blocked',w.api('POST',cancel,a)[0]==404)
        check('Staff cancellation blocked',w.api('POST',cancel,manager)[0]==403)
        with ThreadPoolExecutor(max_workers=2) as pool:
            result=list(pool.map(lambda _:w.api('POST',cancel,b),range(2)))
        check('Concurrent cancellation shares refund operation',all(x[0] in (200,202) for x in result) and len({x[1]['requestId'] for x in result})==1)
        check('Canceled paid order refunds',t.wait_for(lambda:t.order_status(second['id'])=='REFUNDED',timeout=120))
        check('Exactly one refund and key released',r['refund_count'](second)==1 and held(second)==0 and t.assigned_count(second['id'])==0 and movement(second,'RELEASE')==1)
        check('Canceled order has no published fulfillment',t.sql('order_db',f'''SELECT count(*) FROM outbox_messages WHERE "AggregateId"={t.literal(second['id'])} AND "RoutingKey"='order.paid' AND "CanceledAtUtc" IS NOT NULL AND "PublishedAtUtc" IS NULL''').strip()=='1')
        check('Wallet restored after cancellation',w.balance(b)==initial_b and w.ledger_consistent(w.subject(b)))
        check('Released key available again',available(pid)==1 and held(first)==2)
        route='/preorders/'+first['id']
        data=dict(deliveryAtUtc=(original+timedelta(seconds=30)).isoformat(),reason='Synthetic delay 1')
        check('Customer cannot delay',w.api('POST',route+'/delay',a,data)[0]==403)
        check('Coordinator cannot delay',w.api('POST',route+'/delay',coordinator,data)[0]==403)
        check('Staff can list paid preorder',any(x['id']==first['id'] for x in t.request('GET','/preorders/product/'+pid,manager)['items']))
        check('Manager postpones delivery',w.api('POST',route+'/delay',manager,data)[0]==200)
        check('Second schedule revision accepted',w.api('POST',route+'/delay',manager,{**data,'deliveryAtUtc':delayed.isoformat(),'reason':'Synthetic delay 2'})[0]==200)
        check('Two audit records',len(t.request('GET',route+'/delivery-history',manager))==2)
        check('Customer sees revised date and unchanged price',datetime.fromisoformat(t.request('GET','/orders/'+first['id'],a)['preorderDeliveryAtUtc'].replace('Z','+00:00'))==delayed and t.request('GET','/orders/'+first['id'],a)['totalAmount']==180000)
        check('Two durable delay notifications',t.wait_for(lambda:notification(first,'DELAYED')==2,timeout=45))
        check('Pre-release checks completed before deadline',datetime.now(timezone.utc)<original)
        print('Waiting for actual original delivery deadline...',flush=True)
        while datetime.now(timezone.utc)<original+timedelta(seconds=3): time.sleep(1)
        check('No delivery at old deadline',datetime.now(timezone.utc)<delayed and t.assigned_count(first['id'])==0 and held(first)==2)
        check('Partial shortage waits after actual due date',t.wait_for(lambda:state(expiring)=='WAITING_STOCK',timeout=30) and held(expiring)==1)
        t.sql('license_db',f'''UPDATE allocation_results SET "ProcessedAtUtc"=now()-interval '25 hours', "NextRetryAtUtc"=now() WHERE "OrderId"={t.literal(expiring['id'])} AND "Status"='WAITING_STOCK' ''')
        check('Partial timeout refunds and releases held stock',t.wait_for(lambda:t.order_status(expiring['id'])=='REFUNDED',timeout=120) and held(expiring)==0 and movement(expiring,'RELEASE')==1 and r['refund_count'](expiring)==1)
        check('Revised delivery completes',t.wait_for(lambda:t.order_status(first['id'])=='COMPLETED',timeout=120))
        check('Two keys exactly once',t.assigned_count(first['id'])==2 and held(first)==0 and movement(first,'ASSIGN')==2 and w.ledger_count(first)==1)
        licenses=t.request('GET','/licenses/me?orderId='+first['id'],a)
        check('Warranty begins after revised date',len(licenses)==2 and all(datetime.fromisoformat(x['warranty']['warrantyExpiresAtUtc'].replace('Z','+00:00'))-timedelta(days=30)>=delayed for x in licenses))
        check('Completed order cannot be delayed',w.api('POST',route+'/delay',manager,{**data,'deliveryAtUtc':(delayed+timedelta(days=1)).isoformat()})[0]==409)
        check('Completed notification queued',t.wait_for(lambda:notification(first,'COMPLETED')==1,timeout=45))
        check('Canceled order never fulfilled',t.assigned_count(second['id'])==0 and t.order_status(second['id'])=='REFUNDED')
        check('Both wallet ledgers consistent',w.ledger_consistent(w.subject(a)) and w.ledger_consistent(w.subject(b)))
        print(f'TOTAL: {count} PASS | 0 FAIL')
    finally:
        for pid,payload in products:
            t.request('PUT','/catalog/products/'+pid,manager,{**payload,'isActive':False,'preorderPlan':{**plan,'reservationEnabled':False}})

if __name__=='__main__': main()
