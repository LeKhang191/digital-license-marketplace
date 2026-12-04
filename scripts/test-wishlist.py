#!/usr/bin/env python3
"""Local isolated wishlist + persisted price-drop notification integration test."""
import runpy
import time
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from test_local import require_local
r = runpy.run_path(str(Path(__file__).with_name('test-cart-checkout.py')))
w,t = r['w'],r['t']
count=0

def check(name,ok):
    global count
    if not ok: raise SystemExit('[FAIL] '+name)
    count+=1
    print('[PASS] '+name,flush=True)

def main():
    require_local()
    a=t.login('test-user1'); b=t.login('test-user2'); t.MANAGER=t.login('catalog_manager')
    path='/catalog/wishlist'
    check('Anonymous denied',w.api('GET',path,None)[0]==401)
    check('Staff denied',w.api('GET',path,t.MANAGER)[0]==403)
    check('Anonymous alerts denied',w.api('GET',path+'/alerts',None)[0]==401)
    pid=t.create_product('wishlist',0)
    item=path+'/'+pid
    def saved(token): return [x for x in t.request('GET',path,token) if x['productId']==pid]
    def alerts(token): return [x for x in t.request('GET',path+'/alerts',token) if x['productId']==pid]
    def price(value):
        t.sql('catalog_db',f'UPDATE products SET "Price"={int(value)}, "UpdatedAtUtc"=now() WHERE "Id"={t.literal(pid)};')
    def observed(value):
        return t.sql('catalog_db',f'SELECT count(*) FROM wishlist_items WHERE "ProductId"={t.literal(pid)} AND "LastPrice"={int(value)};')=='1'
    try:
        check('Missing product rejected',w.api('PUT',path+'/00000000-0000-0000-0000-000000000001',a)[0]==404)
        with ThreadPoolExecutor(max_workers=4) as pool:
            codes=list(pool.map(lambda _: w.api('PUT',item,a)[0],range(4)))
        check('Concurrent save is idempotent',all(c==200 for c in codes) and len(saved(a))==1)
        check('Wishlist persists across sessions',len(saved(t.login('test-user1')))==1)
        check('Other account sees no saved game',not saved(b))
        check('Other account cannot delete saved game',w.api('DELETE',item,b)[0]==200 and len(saved(a))==1)
        check('No initial price alert',not alerts(a))
        price(80000)
        check('Price decrease observed by background worker',t.wait_for(lambda: len(alerts(a))==1,timeout=100))
        alert=alerts(a)[0]
        check('Price alert records previous and new price',alert['oldPrice']==100000 and alert['newPrice']==80000)
        check('Price alert unread initially',alert['readAtUtc'] is None)
        check('Other account sees no alerts',not alerts(b))
        alert_path=path+'/alerts/'+alert['id']
        check('Other account cannot mark alert read',w.api('PUT',alert_path,b)[0]==404)
        check('Owner can mark alert read',w.api('PUT',alert_path,a)[0]==200 and alerts(a)[0]['readAtUtc'] is not None)
        time.sleep(35)
        check('Same observed price does not duplicate alert',len(alerts(a))==1)
        price(100000)
        check('Price increase resets observation without alert',t.wait_for(lambda: observed(100000),timeout=100) and len(alerts(a))==1)
        price(70000)
        check('New price drop creates new alert',t.wait_for(lambda: len(alerts(a))==2,timeout=100))
        t.sql('catalog_db',f'UPDATE products SET "IsActive"=false WHERE "Id"={t.literal(pid)};')
        check('Hidden product details and alerts suppressed',saved(a)[0]['product'] is None and not alerts(a))
        check('Cannot save hidden game',w.api('PUT',item,b)[0]==404)
        check('Cannot mark hidden game alert read',w.api('PUT',alert_path,a)[0]==404)
        check('Owner removes saved game',w.api('DELETE',item,a)[0]==200 and not saved(a))
        check('Removed alert inaccessible',w.api('PUT',alert_path,a)[0]==404)
    finally:
        w.api('DELETE',item,a); w.api('DELETE',item,b)
        t.request('DELETE','/catalog/products/'+pid,t.MANAGER)
    print(f'TOTAL: {count} PASS | 0 FAIL')

if __name__=='__main__': main()
