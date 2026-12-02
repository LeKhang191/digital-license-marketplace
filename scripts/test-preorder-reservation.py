#!/usr/bin/env python3
"""Local reservation-only tests. Never pay or debit a reservation."""
import runpy
from pathlib import Path
from datetime import datetime, timezone, timedelta
from concurrent.futures import ThreadPoolExecutor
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
    manager,a,b=t.login('catalog_manager'),t.login('test-user1'),t.login('test-user2')
    now=datetime.now(timezone.utc)
    plan=dict(opensAtUtc=(now-timedelta(minutes=5)).isoformat(),deliveryAtUtc=(now+timedelta(days=2)).isoformat(),quantityLimit=2,price=90000,reservationEnabled=True)
    payload=dict(name='TEST Preorder Reservation '+t.RUN_ID,slug='preorder-reservation-'+t.RUN_ID,category='Game',description='Synthetic local reservation',price=100000,isActive=True,platform='Steam',preorderPlan=plan)
    p=t.request('POST','/catalog/products',manager,payload); pid=p['id']; route='/catalog/products/'+pid
    req=dict(productId=pid,quantity=2,paymentMethod='WALLET',isPreorder=True)
    def reserve(token, data=req): return w.api('POST','/orders',token,data)
    def err(result,code): return result[0]==409 and isinstance(result[1],dict) and result[1].get('code')==code
    try:
        check('Active test plan is visible without changing normal price',t.request('GET',route).get('preorderPlan',{}).get('reservationEnabled') is True and t.request('GET',route)['price']==100000)
        check('Normal order still requires stock',err(reserve(a,{**req,'isPreorder':False}),'INSUFFICIENT_STOCK'))
        check('VNPay reservation blocked',err(reserve(a,{**req,'paymentMethod':'VNPAY'}),'PREORDER_UNAVAILABLE'))
        check('Staff cannot reserve',reserve(manager)[0]==403)
        check('Anonymous cannot reserve',reserve(None)[0]==401)
        with ThreadPoolExecutor(max_workers=2) as pool: results=list(pool.map(reserve,[a,b]))
        check('Concurrent customers cannot exceed cap',sorted(x[0] for x in results)==[200,409] and any(err(x,'PREORDER_LIMIT') for x in results))
        idx=next(i for i,x in enumerate(results) if x[0]==200); owner,other=(a,b) if idx==0 else (b,a); order=results[idx][1]; oid=order['id']; path='/orders/'+oid
        check('Reservation snapshots price and delivery',order['status']=='PREORDER_RESERVED' and order['totalAmount']==180000 and order.get('preorderDeliveryAtUtc') and order.get('reservationExpiresAtUtc'))
        check('No payment URL',not order.get('paymentUrl'))
        check('Other customer cannot read reservation',w.api('GET',path,other)[0]==404)
        check('Payment explicitly blocked',err(w.api('POST',path+'/pay',owner),'PREORDER_PAYMENT_DISABLED'))
        check('No payment reference or paid timestamp',t.sql('order_db',f'''SELECT count(*) FROM orders WHERE "Id"={t.literal(oid)} AND "PaymentRef" IS NULL AND "PaidAtUtc" IS NULL''').strip()=='1')
        check('No fulfillment outbox event',t.sql('order_db',f'''SELECT count(*) FROM outbox_messages WHERE "AggregateId"={t.literal(oid)}''').strip()=='0')
        # Local fixture only: simulate passage of time without waiting 15 minutes.
        t.sql('order_db',f'''UPDATE orders SET "ReservationExpiresAtUtc"=now()-interval '1 second' WHERE "Id"={t.literal(oid)} AND "Status"='PREORDER_RESERVED' ''')
        check('Expired reservation is reported',t.request('GET',path,owner)['status']=='PREORDER_EXPIRED')
        second=reserve(other)
        check('Expired reservation releases quota',second[0]==200)
        check('Expired reservation still cannot pay',err(w.api('POST',path+'/pay',owner),'PREORDER_PAYMENT_DISABLED'))
        t.request('PUT',route,manager,{**payload,'preorderPlan':{**plan,'price':95000}})
        check('Price snapshot survives edit',t.request('GET','/orders/'+second[1]['id'],other)['totalAmount']==180000)
        second_path='/orders/'+second[1]['id']+'/cancel-reservation'
        check('Anonymous cannot cancel',w.api('POST',second_path,None)[0]==401)
        check('Staff cannot cancel',w.api('POST',second_path,manager)[0]==403)
        check('Other customer cannot cancel',w.api('POST',second_path,owner)[0]==404)
        with ThreadPoolExecutor(max_workers=2) as pool:
            cancellations=list(pool.map(lambda _: w.api('POST',second_path,other),range(2)))
        check('Cancellation is idempotent',all(x[0]==200 and x[1]['status']=='CANCELED' for x in cancellations))
        check('Canceled reservation releases quota',reserve(owner)[0]==200)
        t.request('PUT',route,manager,{**payload,'preorderPlan':{**plan,'reservationEnabled':False}})
        check('Disabled plan blocks new reservations',err(reserve(owner),'PREORDER_UNAVAILABLE'))
        print(f'TOTAL: {count} PASS | 0 FAIL')
    finally:
        t.request('PUT',route,manager,{**payload,'isActive':False,'preorderPlan':{**plan,'reservationEnabled':False}})
if __name__=='__main__': main()
