#!/usr/bin/env python3
"""Scoped campaign price observation and restart recovery; isolated local demo only."""
import os
import runpy
import time
import subprocess
from datetime import datetime, timezone, timedelta
from pathlib import Path
from urllib.error import HTTPError
from test_local import require_local

r = runpy.run_path(str(Path(__file__).with_name('test-cart-checkout.py')))
w,t = r['w'],r['t']
count=0

def check(label, condition):
    global count
    if not condition: raise SystemExit('[FAIL] '+label)
    count += 1
    print('[PASS] '+label, flush=True)

def wait(fn, timeout=120):
    end=time.monotonic()+timeout
    while time.monotonic()<end:
        try:
            if fn(): return True
        except (HTTPError, OSError): pass
        time.sleep(2)
    return False

def main():
    require_local()
    if os.environ.get('DLM_RELEASE_DEMO') != '1': return 2
    promo=t.login('promotion_manager'); customer=t.login('test-user1'); t.MANAGER=t.login('catalog_manager')
    path='/catalog/promotions'; now=datetime.now(timezone.utc)
    page=1
    while True:
        rows=t.request('GET', f'{path}?page={page}', promo)
        if any(x['state']=='SCHEDULED' and datetime.fromisoformat(x['startsAtUtc'])<=now<datetime.fromisoformat(x['endsAtUtc']) for x in rows):
            print('[BLOCKED] Existing active campaign; no test fixtures created. Use an isolated demo.')
            return 2
        if len(rows)<20: break
        page+=1
    pid=t.create_product('wishlist-release',0)
    item='/catalog/wishlist/'+pid
    product='/catalog/products/'+pid
    campaigns=[]
    def alerts(): return [x for x in t.request('GET','/catalog/wishlist/alerts',customer) if x['productId']==pid]
    def schedule(percent, voucher=False):
        data=dict(name='Release wishlist '+t.RUN_ID, startsAtUtc=(datetime.now(timezone.utc)-timedelta(minutes=1)).isoformat(),
                  endsAtUtc=(datetime.now(timezone.utc)+timedelta(minutes=15)).isoformat(), discountPercent=percent,
                  rules=[dict(scope='Variant',target=pid,discountPercent=percent)])
        if voucher: data.update(voucherCode='RELEASE-'+t.RUN_ID.upper(),quantityLimit=10,customerLimit=1)
        d=t.request('POST',path,promo,data)
        c=t.request('POST',path+'/'+d['id']+'/schedule',promo,{'revision':d['revision']})
        campaigns.append(c); return c
    def stop(c):
        t.request('POST',path+'/'+c['id']+'/stop',promo,{'revision':c['revision']})
        campaigns.remove(c)
    def observed(price):
        return t.sql('catalog_db',f'SELECT count(*) FROM wishlist_items WHERE "ProductId"={t.literal(pid)} AND "LastPrice"={price};')=='1'
    try:
        check('Base price visible',t.request('GET',product)['price']==100000)
        t.request('PUT',item,customer)
        check('Initial observation saved',observed(100000) and not alerts())
        voucher=schedule(40,True)
        time.sleep(35)
        check('Private voucher does not trigger public price drop alert',observed(100000) and not alerts())
        stop(voucher)
        c=schedule(25)
        check('Campaign public price matches expected',t.request('GET',product)['price']==75000)
        check('Worker reports campaign price drop',wait(lambda:len(alerts())==1))
        alert=alerts()[0]
        check('Alert price matches campaign',alert['oldPrice']==100000 and alert['newPrice']==75000)
        alert_path='/catalog/wishlist/alerts/'+alert['id']
        t.request('PUT',alert_path,customer)
        subprocess.run(['docker','compose','restart','catalog'],check=True,stdout=subprocess.DEVNULL)
        check('Alert and read state survive Catalog restart',wait(lambda:len(alerts())==1 and alerts()[0]['id']==alert['id'] and alerts()[0]['readAtUtc'] is not None))
        time.sleep(35)
        check('Restart does not duplicate campaign alert',len(alerts())==1)
        stop(c)
        check('Campaign stop restores baseline',wait(lambda:observed(100000)) and len(alerts())==1)
        c=schedule(30)
        check('Separate campaign drop recorded',wait(lambda:len(alerts())==2) and alerts()[0]['newPrice']==70000)
        stop(c)
    finally:
        for c in list(campaigns): stop(c)
        w.api('DELETE',item,customer)
        t.request('DELETE',product,t.MANAGER)
    print(f'TOTAL: {count} PASS | 0 FAIL')
    return 0

if __name__=='__main__': raise SystemExit(main())
