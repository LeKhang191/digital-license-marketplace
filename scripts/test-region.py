#!/usr/bin/env python3
"""Local-only country policy, schedule visibility and checkout tests."""
import runpy
from pathlib import Path
from datetime import datetime, timezone, timedelta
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
    path = '/catalog/products'
    payload = dict(name='TEST Region '+t.RUN_ID, slug='region-'+t.RUN_ID, category='Game', description='Synthetic local test', price=100000, isActive=True, platform='Steam', region='Global', familyCode='region-'+t.RUN_ID)
    allow = dict(mode='ALLOW', countries=['VN'], source='Synthetic publisher policy (local test only)')
    deny = dict(mode='DENY', countries=['VN'], source='Synthetic publisher policy (local test only)')
    future = (datetime.now(timezone.utc)+timedelta(hours=1)).isoformat()
    past = (datetime.now(timezone.utc)-timedelta(hours=1)).isoformat()
    for invalid in [dict(mode='BOGUS'), dict(mode='ALLOW',countries=['XX'],source='Demo'), dict(mode='DENY',countries=['VN','VN'],source='Demo'), dict(mode='ALLOW',countries=['VN']), dict(mode='UNKNOWN',countries=['VN']), dict(mode='ALLOW',countries=[],source='Demo')]:
        check('Invalid region policy rejected', w.api('POST',path,manager,{**payload,'regionPolicy':invalid})[0]==400)
    check('Customer cannot configure country policy', w.api('POST',path,customer,{**payload,'regionPolicy':allow})[0]==403)
    check('Conflicting schedule rejected', w.api('POST',path,manager,{**payload,'publishAtUtc':future,'clearPublishSchedule':True})[0]==400)
    base = t.request('POST',path,manager,{**payload,'regionPolicy':allow})
    pid=base['id']; route=path+'/'+pid
    scheduled=t.request('POST',path,manager,{**payload,'slug':payload['slug']+'-scheduled','name':payload['name']+' scheduled','publishAtUtc':future})
    sid=scheduled['id']; sr=path+'/'+sid
    check('Explicit allow policy round trip', t.request('GET',route)['regionPolicy']==allow)
    check('Marketing region does not override policy', base['region']=='Global' and base['regionPolicy']['mode']=='ALLOW')
    check('Future publication hidden on detail', w.api('GET',sr)[0]==404)
    check('Future publication hidden on list', all(p['id']!=sid for p in t.request('GET',path+'?search='+t.RUN_ID)['items']))
    check('Future publication hidden on variants', all(p['id']!=sid for p in t.request('GET',route+'/variants')))
    check('Anonymous preview blocked', w.api('GET',sr+'/preview')[0]==401)
    check('Customer preview blocked', w.api('GET',sr+'/preview',customer)[0]==403)
    check('Manager can preview scheduled product', t.request('GET',sr+'/preview',manager)['id']==sid)
    scheduled_payload={**payload,'slug':payload['slug']+'-scheduled','name':payload['name']+' scheduled'}
    t.request('PUT',sr,manager,scheduled_payload)
    check('Legacy update preserves schedule', w.api('GET',sr)[0]==404)
    def order_body(product=pid, country=None):
        d=dict(productId=product, quantity=1,paymentMethod='WALLET')
        if country is not None: d['activationCountry']=country
        return d
    check('Future publication cannot be ordered', w.api('POST','/orders',customer,order_body(sid,'VN'))[0]==400)
    t.request('PUT',sr,manager,{**scheduled_payload,'publishAtUtc':past})
    check('Past publication visible without worker', t.request('GET',sr)['id']==sid)
    t.request('PUT',sr,manager,{**scheduled_payload,'isActive':False,'clearPublishSchedule':True})
    check('Inactive stays hidden after schedule cleared', w.api('GET',sr)[0]==404 and t.request('GET',sr+'/preview',manager)['publishAtUtc'] is None)
    t.request('PUT',sr,manager,scheduled_payload)
    check('Unknown policy stays unknown', t.request('GET',sr)['regionPolicy']['mode']=='UNKNOWN')
    for product in [pid,sid]:
        t.request('POST','/licenses/import',coordinator,{'productId':product,'keys':['DEMO-REGION-'+t.RUN_ID+'-'+product+'-'+str(i) for i in range(2)]})
    check('Invalid ISO country rejected',w.api('POST','/orders',customer,order_body(country='XX'))[0]==400)
    check('Missing country blocked for explicit policy',w.api('POST','/orders',customer,order_body())[0]==400)
    check('Disallowed country blocked',w.api('POST','/orders',customer,order_body(country='US'))[0]==400)
    check('Restricted item rejects entire cart', w.api('POST','/orders',customer,{'items':[{'productId':sid,'quantity':1},{'productId':pid,'quantity':1}], 'paymentMethod':'WALLET','activationCountry':'US'})[0]==400)
    check('Legacy unknown policy accepts omitted country', w.api('POST','/orders',customer,order_body(sid))[0]==200)
    t.request('PUT',route,manager,payload)
    check('Legacy update preserves explicit policy', t.request('GET',route)['regionPolicy']==allow)
    w.seed_wallet(w.subject(customer),1000000)
    order=t.request('POST','/orders',customer,order_body(country='vn'))
    check('Country normalized and policy snapshotted', order['items'][0]['activationCountry']=='VN' and order['items'][0]['regionPolicy']==allow)
    check('Other customer cannot read country snapshot',w.api('GET','/orders/'+order['id'],other)[0]==404)
    t.request('PUT',route,manager,{**payload,'regionPolicy':deny})
    before=w.balance(customer)
    check('Policy change blocks unpaid wallet order',w.pay(order,customer)[0]==400)
    check('Blocked payment leaves wallet unchanged',w.balance(customer)==before)
    check('Deny list rejects blocked country',w.api('POST','/orders',customer,order_body(country='VN'))[0]==400)
    check('Deny list permits other countries',w.api('POST','/orders',customer,order_body(country='US'))[0]==200)
    check('Original policy snapshot survives edit',t.request('GET','/orders/'+order['id'],customer)['items'][0]['regionPolicy']==allow)
    t.request('PUT',route,manager,{**payload,'regionPolicy':allow})
    check('Allowed payment completes',w.pay(order,customer)[0]==200 and w.completed(order))
    check('Region audit includes policy',any('RegionPolicy' in (row.get('afterJson') or '') for row in t.request('GET',route+'/catalog-history',manager)))
    print(f'TOTAL: {count} PASS | 0 FAIL')

if __name__=='__main__':
    main()
