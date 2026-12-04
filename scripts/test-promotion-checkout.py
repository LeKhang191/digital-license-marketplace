#!/usr/bin/env python3
"""Local-only opt-in public pricing, overlap, snapshot and wallet test."""
import runpy
from pathlib import Path
from datetime import datetime, timezone, timedelta
from test_local import require_local
from urllib.parse import urlencode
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
    promo = t.login('promotion_manager')
    customer = t.login('test-user1')
    t.MANAGER = t.login('catalog_manager')
    t.COORDINATOR = t.login('license_coordinator')
    path = '/catalog/promotions'
    now = datetime.now(timezone.utc)
    # Avoid disturbing real or pre-existing active campaigns even in local dev.
    page = 1
    while True:
        rows = t.request('GET', f'{path}?page={page}', promo)
        if any(x['state']=='SCHEDULED' and datetime.fromisoformat(x['startsAtUtc']) <= now < datetime.fromisoformat(x['endsAtUtc']) for x in rows):
            raise SystemExit('Stop existing active campaigns on the local test instance first; no changes made.')
        if len(rows)<20: break
        page += 1
    pid = t.create_product('promo-checkout', 2)
    product_path = '/catalog/products/'+pid
    campaigns = []
    def campaign(scope, target, discount, excluded=False):
        payload = dict(name='Checkout '+t.RUN_ID, startsAtUtc=(now-timedelta(minutes=1)).isoformat(),
                       endsAtUtc=(now+timedelta(minutes=30)).isoformat(), discountPercent=10,
                       rules=[dict(scope=scope,target=target,discountPercent=None if excluded else discount,excluded=excluded)])
        draft = t.request('POST',path,promo,payload)
        scheduled = t.request('POST',path+'/'+draft['id']+'/schedule',promo,{'revision':draft['revision']})
        campaigns.append(scheduled)
        return scheduled
    def stop(row):
        t.request('POST',path+'/'+row['id']+'/stop',promo,{'revision':row['revision']})
        campaigns.remove(row)
    try:
        low=campaign('Game',pid,50)
        high=campaign('Variant',pid,20)
        winner=campaign('Variant',pid,30)
        endpoint=path+'/effective-preview/'+pid
        check('Anonymous cannot see staff preview',w.api('GET',endpoint,None)[0]==401)
        check('Customer cannot see staff preview',w.api('GET',endpoint,customer)[0]==403)
        quote=t.request('GET',endpoint,promo)
        check('Specificity then lower price wins without stacking',quote['finalPrice']==70000 and quote['campaignId']==winner['id'])
        check('Public detail uses the same price',t.request('GET',product_path)['price']==70000)
        check('Variant prices agree',any(x['id']==pid and x['price']==70000 for x in t.request('GET',product_path+'/variants')))
        exclusion=campaign('Variant',pid,0,True)
        check('Exclusion across campaigns overrides discount',t.request('GET',product_path)['price']==100000)
        stop(exclusion)
        check('Discount restored after stopping exclusion',t.request('GET',product_path)['price']==70000)
        body=dict(productId=pid,quantity=2,paymentMethod='WALLET')
        check('Stale expected total rejected',w.api('POST','/orders',customer,{**body,'expectedTotal':200000})[0]==409)
        order=t.request('POST','/orders',customer,{**body,'expectedTotal':140000})
        check('Server snapshot and total',order['totalAmount']==140000 and all(i['promotion']['campaignId']==winner['id'] and i['promotion']['basePrice']==100000 and i['price']==70000 for i in order['items']))
        for row in list(campaigns): stop(row)
        check('New public price restored',t.request('GET',product_path)['price']==100000)
        check('Existing order keeps snapshot',t.request('GET','/orders/'+order['id'],customer)['totalAmount']==140000)
        cid=subject(customer)
        w.seed_wallet(cid,500000)
        before=t.request('GET','/wallet/me',customer)['balance']
        t.request('POST','/orders/'+order['id']+'/pay',customer)
        after=t.request('GET','/wallet/me',customer)['balance']
        check('Wallet debits exactly locked amount',before-after==140000)
        check('Wallet ledger reconciles',w.ledger_consistent(cid))
        auditor = t.login('transaction_auditor')
        check('Auditor sees paid promotion order', t.wait_for(lambda: any(x['id']==order['id'] for x in t.request('GET','/transactions?pageSize=100',auditor)['items'])))
        row = next(x for x in t.request('GET','/transactions?pageSize=100',auditor)['items'] if x['id']==order['id'])
        check('Multi-key discount counted once per key', row['discountAmount']==60000 and row['totalAmount']==140000)
        paid = row['paidAtUtc']
        def audit(**params):
            return t.request('GET','/transactions?'+urlencode({'pageSize':100,**params}),auditor)['items']
        check('Inclusive lower payment date', any(x['id']==order['id'] for x in audit(**{'from':paid})))
        check('Exclusive upper payment date', all(x['id']!=order['id'] for x in audit(toExclusive=paid)))
        check('Invalid payment interval rejected', w.api('GET','/transactions?'+urlencode({'from':paid,'toExclusive':paid}),auditor)[0]==400)
        check('Customer cannot access audit report', w.api('GET','/transactions',customer)[0]==403)
    finally:
        for row in list(campaigns): stop(row)
    print(f'TOTAL: {count} PASS | 0 FAIL')

if __name__=='__main__': main()
