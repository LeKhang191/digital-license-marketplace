#!/usr/bin/env python3
"""Local integration: limited public offers, voucher, stock/cost and tax snapshot."""
import os
import runpy
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from test_local import require_local

r = runpy.run_path(str(Path(__file__).with_name('test-cart-checkout.py')))
w, t, subject = r['w'], r['t'], r['subject']
count = 0

def check(label, ok):
    global count
    if not ok:
        raise SystemExit('[FAIL] ' + label)
    count += 1
    print('[PASS] ' + label, flush=True)

def main():
    require_local()
    manager = t.login('promotion_manager')
    c1, c2 = t.login('test-user1'), t.login('test-user2')
    t.MANAGER = t.login('catalog_manager')
    t.COORDINATOR = t.login('license_coordinator')
    path = '/catalog/promotions'
    now = datetime.now(timezone.utc)
    for page in range(1, 1001):
        rows = t.request('GET', f'{path}?page={page}', manager)
        if any(x['state']=='SCHEDULED' and datetime.fromisoformat(x['startsAtUtc']) <= now < datetime.fromisoformat(x['endsAtUtc']) for x in rows):
            raise SystemExit('Stop active local campaigns before this test; no changes made.')
        if len(rows) < 20: break
    else: raise SystemExit('Too many campaigns to safely check')
    pid = t.create_product('limited', 12)
    other = t.create_product('other', 3)
    # Costed imports require a registered, active supplier; legacy imports cannot carry cost.
    costed = dict(productId=pid, keys=['DEMO-COST-'+t.RUN_ID], unitCostVnd=85000)
    check('Costed import without supplier rejected', w.api('POST', '/licenses/import', t.COORDINATOR, costed)[0] == 400)
    supplier = t.request('POST', '/licenses/suppliers', t.COORDINATOR, {'name': 'TEST Promotion ' + t.RUN_ID})['id']
    imported = t.request('POST', '/licenses/import', t.COORDINATOR, {**costed, 'supplierId': supplier})
    check('Costed key imported with registered supplier', imported['imported'] == 1)
    campaigns = []
    def payload(product, **kwargs):
        return dict(name='Limits '+t.RUN_ID, startsAtUtc=(now-timedelta(minutes=1)).isoformat(), endsAtUtc=(now+timedelta(minutes=30)).isoformat(), discountPercent=20, rules=[dict(scope='Variant',target=product,discountPercent=20)], **kwargs)
    def schedule(data):
        d = t.request('POST', path, manager, data)
        row = t.request('POST', path+'/'+d['id']+'/schedule', manager, {'revision':d['revision']})
        campaigns.append(row)
        return row
    def stop(row):
        t.request('POST', path+'/'+row['id']+'/stop', manager, {'revision':row['revision']})
        campaigns.remove(row)
    def order(token, product=pid, qty=1, expected=80000, **kwargs):
        return w.api('POST','/orders',token,dict(productId=product,quantity=qty,paymentMethod='WALLET',expectedTotal=expected,**kwargs))
    def code(result, status, error): return result[0]==status and result[1].get('code')==error
    try:
        check('Invalid personal limit rejected', w.api('POST',path,manager,payload(pid,quantityLimit=2,customerLimit=3))[0]==400)
        check('Voucher needs total and customer limits', w.api('POST',path,manager,payload(pid,voucherCode='BAD-'+t.RUN_ID))[0]==400)
        check('Anonymous cannot read promotion stock', w.api('POST','/licenses/promotion-stock',None,{'productIds':[pid]})[0]==401)
        check('Customer cannot read promotion stock', w.api('POST','/licenses/promotion-stock',c1,{'productIds':[pid]})[0]==403)
        stock=t.request('POST','/licenses/promotion-stock',manager,{'productIds':[pid]})[0]
        check('Aggregate sellable stock and known cost coverage', stock['available']==13 and stock['knownCostKeys']==1 and stock['maxKnownCost']==85000 and stock['inspectedKeys']==13)
        check('No key/customer/batch data in response', set(stock)=={'productId','available','knownCostKeys','inspectedKeys','maxKnownCost'})
        flash=schedule(payload(pid,quantityLimit=2,customerLimit=1,stockTarget=15))
        check('Public price exposes limit but not voucher code', t.request('GET','/catalog/products/'+pid)['promotion']['quantityLimit']==2)
        check('Limited VNPay checkout rejected', code(w.api('POST','/orders',c1,{'productId':pid,'quantity':1,'paymentMethod':'VNPAY'}),409,'PROMOTION_WALLET_ONLY'))
        with ThreadPoolExecutor(max_workers=6) as pool:
            results=list(pool.map(lambda _:order(c1),range(6)))
        accepted=[x[1] for x in results if x[0]==200]
        check('Parallel same-customer orders hold exactly one key', len(accepted)==1 and sum(code(x,409,'PROMOTION_LIMIT') for x in results)==5)
        first=accepted[0]
        second=order(c2)
        check('Second customer can hold remaining key', second[0]==200)
        check('Global capacity enforced', code(order(c2),409,'PROMOTION_LIMIT'))
        # Only age an isolated unpaid test order. Verify the Payment service still forbids debit.
        t.sql('order_db',f'''UPDATE orders SET "CreatedAtUtc"=now()-interval '16 minutes' WHERE "Id"={t.literal(first['id'])} AND "PaidAtUtc" IS NULL;''')
        again=order(c1)
        check('Expired unpaid hold recycled', again[0]==200)
        check('Expired order cannot debit after recycling', code(w.api('POST','/orders/'+first['id']+'/pay',c1),409,'PAYMENT_EXPIRED'))
        stop(flash)
        voucher='SAVE-'+t.RUN_ID.upper()
        v=schedule(payload(pid,quantityLimit=2,customerLimit=1,voucherCode=voucher,voucherAmount=30000))
        check('Voucher code unique across campaigns', w.api('POST',path,manager,payload(pid,quantityLimit=2,customerLimit=1,voucherCode=voucher.lower()))[0]==409)
        check('Voucher does not change public price', t.request('GET','/catalog/products/'+pid)['price']==100000)
        check('Invalid voucher rejected', code(order(c1,expected=100000,voucherCode='INVALID-CODE'),400,'VOUCHER_INVALID'))
        check('Voucher scoped to eligible product', code(order(c1,product=other,expected=100000,voucherCode=voucher),400,'VOUCHER_INVALID'))
        public=schedule(payload(pid))
        check('Voucher not stacked with public price', code(order(c1,expected=50000,voucherCode=voucher),409,'PRICE_CHANGED'))
        result=order(c1,expected=70000,voucherCode=voucher.lower())
        check('Fixed voucher correct price and snapshot', result[0]==200 and result[1]['totalAmount']==70000 and result[1]['items'][0]['promotion']['isVoucher'])
        receipt=result[1]
        rate=Decimal(os.environ.get('DLM_DEMO_TAX_RATE_PERCENT','10'))
        tax=(Decimal('70000')*rate/(100+rate)).quantize(Decimal('0.01'),rounding=ROUND_HALF_UP)
        check('Inclusive demo tax snapshot matches total', Decimal(str(receipt['taxRatePercent']))==rate and Decimal(str(receipt['taxAmount']))==tax)
        check('Voucher customer limit enforced', code(order(c1,expected=70000,voucherCode=voucher),409,'PROMOTION_LIMIT'))
        stop(v); stop(public)
        cid=subject(c1); w.seed_wallet(cid,200000)
        before=w.balance(c1)
        t.request('POST','/orders/'+receipt['id']+'/pay',c1)
        check('Wallet debits voucher snapshot after campaign stops', before-w.balance(c1)==70000)
        check('Repeated payment preserves wallet', w.api('POST','/orders/'+receipt['id']+'/pay',c1)[0]==200 and before-w.balance(c1)==70000)
        check('Paid receipt includes authoritative payment date', t.wait_for(lambda: bool(t.request('GET','/orders/'+receipt['id'],c1).get('paidAtUtc'))))
        check('Foreign customer cannot access receipt', w.api('GET','/orders/'+receipt['id'],c2)[0]==404)
        check('Wallet ledger reconciles', w.ledger_consistent(cid))
        pct=schedule(payload(other,quantityLimit=1,customerLimit=1,voucherCode='PCT-'+t.RUN_ID.upper()))
        pctorder=order(c2,product=other,expected=80000,voucherCode='PCT-'+t.RUN_ID.upper())
        check('Percentage voucher supported',pctorder[0]==200 and pctorder[1]['totalAmount']==80000)
        stop(pct)
    finally:
        for row in list(campaigns): stop(row)
    print(f'TOTAL: {count} PASS | 0 FAIL')

if __name__=='__main__': main()
