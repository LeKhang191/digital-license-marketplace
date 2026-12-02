#!/usr/bin/env python3
"""Local demo only. Uses synthetic keys and wallet credits; no VNPay or real money."""
import runpy
import time
from datetime import datetime, timezone, timedelta
from decimal import Decimal
from pathlib import Path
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
    manager, coordinator = t.login('catalog_manager'), t.login('license_coordinator')
    owner, other = t.login('test-user1'), t.login('test-user2')
    now = datetime.now(timezone.utc)
    delivery = now + timedelta(seconds=150)
    plan = dict(opensAtUtc=(now-timedelta(minutes=5)).isoformat(), deliveryAtUtc=delivery.isoformat(), quantityLimit=1, price=90000, reservationEnabled=True)
    products = []
    def product(name, stock):
        payload = dict(name='TEST Preorder '+name+' '+t.RUN_ID, slug='prepay-'+name+'-'+t.RUN_ID,
                       description='Synthetic local preorder payment test', category='Game', price=100000,
                       isActive=True, platform='Steam', warrantyDays=30, preorderPlan=plan)
        p = t.request('POST', '/catalog/products', manager, payload)
        pid = p['id']; products.append((pid, payload))
        if stock:
            t.request('POST', '/licenses/import', coordinator, {'productId':pid,'keys':['DEMO-PREPAY-'+name+'-'+t.RUN_ID]})
        return pid
    def reserve(pid, token):
        return w.api('POST', '/orders', token, dict(productId=pid, quantity=1, paymentMethod='WALLET', isPreorder=True))
    def read(order, token=owner):
        return t.request('GET','/orders/'+order['id'],token)
    def outbox(order, where='TRUE'):
        return int(t.sql('order_db', f'''SELECT count(*) FROM outbox_messages WHERE "AggregateId"={t.literal(order['id'])} AND "RoutingKey"='order.paid' AND ({where})'''))
    try:
        pid = product('stock', True)
        short = product('short', False)
        expired = product('expired', False)
        w.seed_wallet(w.subject(owner), 1000000)
        before = w.balance(owner)
        status, order = reserve(pid, owner)
        check('Reservation created with wallet enabled', status in (200,201) and order.get('preorderPaymentEnabled') is True)
        check('Other customer cannot pay', w.pay(order,other)[0]==404)
        with ThreadPoolExecutor(max_workers=4) as pool:
            results = list(pool.map(lambda _:w.pay(order,owner), range(4)))
        check('Concurrent wallet calls succeed or recover', all(x[0]==200 for x in results))
        check('One payment and one debit', w.payment_count(order)==1 and w.ledger_count(order)==1 and w.balance(owner)==before-Decimal(90000))
        check('Payment confirmed while awaiting delivery', t.wait_for(lambda:read(order)['status']=='PREORDER_PAID',timeout=30))
        check('Paid reservation retains quota', reserve(pid,other)[0]==409)
        check('No warranty before key delivery', read(order)['items'][0].get('warrantyExpiresAtUtc') is None)
        check('One deferred outbox event', outbox(order)==1 and outbox(order,'"PublishedAtUtc" IS NULL AND "NextRetryAtUtc">now()')==1)
        check('No assigned license before due', t.assigned_count(order['id'])==0)
        # Exercise the independent dispatch guard by making only the synthetic outbox retry due early.
        t.sql('order_db', f'''UPDATE outbox_messages SET "NextRetryAtUtc"=now() WHERE "AggregateId"={t.literal(order['id'])} AND "RoutingKey"='order.paid' ''')
        time.sleep(3)
        check('Outbox guard refuses early dispatch', datetime.now(timezone.utc)<delivery and outbox(order,'"PublishedAtUtc" IS NOT NULL')==0 and t.assigned_count(order['id'])==0)
        status, shortage = reserve(short, owner)
        check('Preorder without stock may reserve', status in (200,201))
        check('Preorder without stock may pay', w.pay(shortage,owner)[0]==200 and t.wait_for(lambda:read(shortage)['status']=='PREORDER_PAID',timeout=30))
        check('No premature refund for shortage', r['refund_count'](shortage)==0)
        status, abandoned = reserve(expired, other)
        check('Expiry fixture reserved', status in (200,201))
        # Simulate a crash after durable intent but BEFORE contacting payment, only for this synthetic order.
        t.sql('order_db', f'''UPDATE orders SET "Status"='PREORDER_PAYING', "PaymentRef"='W'||replace("Id"::text,'-',''), "ReservationExpiresAtUtc"=now()-interval '1 second' WHERE "Id"={t.literal(abandoned['id'])} AND "Status"='PREORDER_RESERVED' ''')
        check('Expired unpaid intent reconciled', t.wait_for(lambda:read(abandoned,other)['status']=='PREORDER_EXPIRED',timeout=40))
        check('Recovery never debits unpaid intent', w.payment_count(abandoned)==0 and w.ledger_count(abandoned)==0)
        check('Released quota is reusable', reserve(expired,owner)[0] in (200,201))
        check('Pre-release assertions completed before deadline', datetime.now(timezone.utc)<delivery)
        print('Waiting for the real fixture delivery deadline (no clock modification)...',flush=True)
        check('Due order completes', t.wait_for(lambda:t.order_status(order['id'])=='COMPLETED',timeout=210))
        check('Exactly one license delivered', t.assigned_count(order['id'])==1 and outbox(order)==1 and outbox(order,'"PublishedAtUtc" IS NOT NULL')==1)
        lic = t.request('GET','/licenses/me?orderId='+order['id'],owner)[0]
        expires = datetime.fromisoformat(lic['warranty']['warrantyExpiresAtUtc'].replace('Z','+00:00'))
        check('Warranty begins no earlier than delivery deadline', expires-timedelta(days=30)>=delivery)
        check('Shortage at delivery uses existing automatic refund', t.wait_for(lambda:t.order_status(shortage['id'])=='REFUNDED',timeout=180))
        check('Exactly one shortage refund and no key', r['refund_count'](shortage)==1 and t.assigned_count(shortage['id'])==0)
        check('Final wallet balance and ledger correct', w.balance(owner)==before-Decimal(90000) and w.ledger_consistent(w.subject(owner)))
        print(f'TOTAL: {count} PASS | 0 FAIL')
    finally:
        # Hide only test products; never erase payment or license history.
        for pid,payload in products:
            t.request('PUT','/catalog/products/'+pid,manager,{**payload,'isActive':False,'preorderPlan':{**plan,'reservationEnabled':False}})

if __name__=='__main__': main()
