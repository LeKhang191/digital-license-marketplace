#!/usr/bin/env python3
"""Local-only serial, availability and official URL snapshot integration."""
import runpy
import re
from pathlib import Path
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
    customer, other = t.login('test-user1'), t.login('test-user2')
    url = 'https://store.steampowered.com/app/270880/'
    payload = dict(name='TEST Serial '+t.RUN_ID, slug='serial-'+t.RUN_ID, description='Local demo', category='Game', price=100000, isActive=True, platform='Steam', warrantyDays=30, storeUrl=url)
    path = '/catalog/products'
    for bad in ['http://store.steampowered.com/app/270880/', 'https://store.steampowered.com.evil.example/app/270880/', 'https://store.steampowered.com@evil.example/app/270880/', 'https://store.steampowered.com/account/registerkey', 'https://store.steampowered.com/app/270880/?key=secret']:
        check('Reject unsafe or non-product URL', w.api('POST',path,manager,{**payload,'storeUrl':bad})[0]==400)
    check('Reject platform mismatch',w.api('POST',path,manager,{**payload,'platform':'Xbox'})[0]==400)
    product=t.request('POST',path,manager,payload)
    pid=product['id']
    check('Store URL round trip',t.request('GET',path+'/'+pid)['storeUrl']==url)
    check('Empty stock',t.request('POST','/licenses/availability/batch',None,{'productIds':[pid]})['items'][0]['available']==0)
    keys=['DEMO-SERIAL-'+t.RUN_ID+'-'+str(i) for i in range(2)]
    t.request('POST','/licenses/import',coordinator,{'productId':pid,'keys':keys})
    rows=t.request('GET','/licenses/products/'+pid,coordinator)
    serials={x['serialNumber'] for x in rows}
    check('Unique serial for every key',len(serials)==2 and all(re.fullmatch(r'DLM-[0-9A-F]{32}',s) for s in serials))
    check('Serial distinct from internal ID',all(x['serialNumber'][4:].lower()!=x['id'].replace('-','') for x in rows))
    check('Available stock reflects import',t.request('POST','/licenses/availability/batch',None,{'productIds':[pid]})['items'][0]['available']==2)
    serial=next(iter(serials)); lookup='/licenses/serial/'+serial
    check('Anonymous cannot look up serial',w.api('GET',lookup)[0]==401)
    check('Customer cannot look up serial',w.api('GET',lookup,customer)[0]==403)
    result=t.request('GET',lookup.lower(),coordinator)
    check('Coordinator exact lookup',result['serialNumber']==serial and result['productId']==pid)
    check('Lookup contains no secret or owner',not {'encryptedKey','keyFingerprint','licenseKey','customerId'}.intersection(result))
    t.request('POST','/licenses/import',coordinator,{'productId':pid,'keys':keys})
    check('Duplicate import preserves serials',{x['serialNumber'] for x in t.request('GET','/licenses/products/'+pid,coordinator)}==serials)
    w.seed_wallet(w.subject(customer),1000000)
    order=w.create_order(pid,customer)
    check('Order snapshots URL',order['items'][0]['storeUrl']==url)
    t.request('PUT',path+'/'+pid,manager,{**payload,'storeUrl':'https://store.steampowered.com/app/123456/'})
    check('Payment and fulfillment',w.pay(order,customer)[0]==200 and w.completed(order))
    lic=t.request('GET','/licenses/me?orderId='+order['id'],customer)[0]
    check('Delivered license has original serial',lic['serialNumber'] in serials)
    check('Purchased URL survives catalog edits',lic['warranty']['storeUrl']==url)
    check('Other customer cannot access license metadata',not t.request('GET','/licenses/me?orderId='+order['id'],other))
    check('Available stock reflects fulfillment',t.request('POST','/licenses/availability/batch',None,{'productIds':[pid]})['items'][0]['available']==1)
    print(f'TOTAL: {count} PASS | 0 FAIL')

if __name__=='__main__':
    main()
