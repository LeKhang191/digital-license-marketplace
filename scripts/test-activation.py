#!/usr/bin/env python3
"""Local-only commercial policy snapshots and simulated activation lifecycle."""
import runpy
import subprocess
import uuid
from concurrent.futures import ThreadPoolExecutor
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


def guid():
    return str(uuid.uuid4())


def main():
    require_local()
    enabled = subprocess.check_output(['docker','compose','exec','-T','license-vault','printenv','Activation__EnableMock'], text=True).strip().lower()
    if enabled != 'true':
        raise SystemExit('[STOP] Enable DLM_ACTIVATION_MOCK_ENABLED=true only in local demo.')
    manager, coordinator, auditor = (t.login(x) for x in ['catalog_manager', 'license_coordinator', 'transaction_auditor'])
    customer, other = t.login('test-user1'), t.login('test-user2')
    catalog = '/catalog/products'
    policy = dict(licenseType='PERPETUAL', activationModel='ACCOUNT_BOUND', redeemLimit=1, deviceTransferPolicy='ACCOUNT_LOGIN', accountTransferPolicy='NOT_ALLOWED')
    payload = dict(name='TEST Activation '+t.RUN_ID, slug='activation-demo-'+t.RUN_ID, description='Local synthetic fixture only', category='Game', price=100000, isActive=True, platform='Steam', warrantyDays=30, licensePolicy=policy)
    products = []
    try:
        check('Customer cannot configure policy', w.api('POST', catalog, customer, payload)[0] == 403)
        for invalid in [{'activationLimit': -1}, {'licenseType': 'INVALID'}, {'deviceLimit': 10001}, {'deviceTransferPolicy': 'INVALID'}]:
            check('Invalid policy rejected', w.api('POST', catalog, manager, {**payload, 'licensePolicy': invalid})[0] == 400)
        product = t.request('POST', catalog, manager, payload)
        pid = product['id']; products.append((pid, payload))
        check('Commercial policy round trip', all(product['licensePolicy'][k] == v for k,v in policy.items()))
        legacy = {k:v for k,v in payload.items() if k != 'licensePolicy'}
        t.request('PUT', catalog+'/'+pid, manager, legacy)
        check('Legacy update preserves policy', t.request('GET', catalog+'/'+pid)['licensePolicy']['redeemLimit'] == 1)
        key = 'DEMO-ACTIVATION-'+t.RUN_ID+'-001'
        check('Mixed mock and external keys rejected',w.api('POST','/licenses/import',coordinator,{'productId':pid,'keys':[key,'DEMO-EXTERNAL-'+t.RUN_ID]})[0]==400)
        t.request('POST','/licenses/import',coordinator,{'productId':pid,'keys':[key]})
        check('Dedicated mock batch stored',t.sql('license_db',f"""SELECT COUNT(*) FROM license_import_batches WHERE "ProductId"={t.literal(pid)} AND "Method"='ACTIVATION_MOCK';""")=='1')
        w.seed_wallet(w.subject(customer), 1000000)
        order = w.create_order(pid,customer)
        check('Order snapshots license policy', order['items'][0]['licensePolicy']['activationModel']=='ACCOUNT_BOUND')
        t.request('PUT',catalog+'/'+pid,manager,{**payload,'licensePolicy':{'activationModel':'DEVICE_BOUND','deviceLimit':2}})
        check('Payment and allocation',w.pay(order,customer)[0]==200 and w.completed(order))
        lic = t.request('GET','/licenses/me?orderId='+order['id'],customer)[0]
        lid = lic['id']; mine='/licenses/me/'+lid+'/activation'; staff='/licenses/'+lid+'/activation'
        setup = {'activationLimit':3,'deviceLimit':1,'allowTransfer':True,'validityDays':30}
        check('Purchased policy survives catalog edit',lic['warranty']['licensePolicy']['activationModel']=='ACCOUNT_BOUND')
        check('Anonymous blocked',w.api('GET',mine)[0]==401)
        check('Other customer blocked',w.api('GET',mine,other)[0]==404)
        check('Staff cannot use customer activation API',w.api('GET',mine,coordinator)[0]==403)
        check('Customer cannot inspect staff activation',w.api('GET',staff,customer)[0]==403)
        check('Auditor cannot configure mock',w.api('POST',staff+'/mock',auditor,setup)[0]==403)
        check('Catalog manager cannot configure mock',w.api('POST',staff+'/mock',manager,setup)[0]==403)
        external=t.request('GET',mine,customer)
        check('Unconfigured mock is explicitly labeled',external['mode']=='MOCK_UNCONFIGURED' and external['activationStatus']=='UNKNOWN')
        check('No fabricated counts before setup',all(external[k] is None for k in ['activationCount','redeemCount','activeDeviceCount']))
        check('Snapshot policy remains visible',external['activationModel']=='ACCOUNT_BOUND' and external['redeemLimit']==1)
        req={'requestId':guid(),'action':'ACTIVATE','deviceId':guid(),'deviceName':'Laptop A'}
        check('Activation before mock setup blocked',w.api('POST',mine,customer,req)[0]==409)
        check('Unrevealed key cannot configure mock',w.api('POST',staff+'/mock',coordinator,setup)[0]==409)
        check('Owner reveals synthetic key',t.request('GET','/licenses/me/'+lid+'/reveal',customer)['licenseKey']==key)
        check('Invalid mock limits rejected',w.api('POST',staff+'/mock',coordinator,{**setup,'activationLimit':0})[0]==400)
        check('Valid demo key can be configured',t.request('GET',staff,coordinator)['canConfigureMock'])
        initial=t.request('POST',staff+'/mock',coordinator,setup)
        check('Mock is explicitly labeled',initial['mode']=='MOCK_MANAGED' and initial['source']=='DLM_SIMULATION')
        check('Mock starts inactive',initial['activationStatus']=='INACTIVE' and initial['activationCount']==0 and initial['redeemCount']==0)
        check('Cannot reset policy after setup',w.api('POST',staff+'/mock',coordinator,setup)[0]==409)
        check('Other customer mutation blocked',w.api('POST',mine,other,req)[0]==404)
        check('Invalid device id rejected',w.api('POST',mine,customer,{**req,'deviceId':str(uuid.UUID(int=0))})[0]==400)
        with ThreadPoolExecutor(max_workers=4) as ex:
            responses=list(ex.map(lambda _:w.api('POST',mine,customer,req), range(4)))
        check('Concurrent retries all succeed',all(code==200 for code,_ in responses))
        active=t.request('GET',mine,customer)
        check('Activation counted exactly once',active['activationCount']==1 and active['redeemCount']==1 and active['activeDeviceCount']==1 and len(active['history'])==1)
        check('Reused request ID with changed device blocked',w.api('POST',mine,customer,{**req,'deviceId':guid()})[0]==409)
        second={'requestId':guid(),'action':'ACTIVATE','deviceId':guid(),'deviceName':'Laptop B'}
        check('Device limit enforced',w.api('POST',mine,customer,second)[0]==409)
        transfer={**second,'requestId':guid(),'action':'TRANSFER','previousDeviceId':req['deviceId']}
        check('Atomic transfer succeeds',w.api('POST',mine,customer,transfer)[0]==200)
        active=t.request('GET',mine,customer)
        check('Transfer counts one activation, not a second redeem',active['activationCount']==2 and active['redeemCount']==1 and active['activeDeviceCount']==1 and active['devices'][0]['id']==second['deviceId'])
        deact={'requestId':guid(),'action':'DEACTIVATE','deviceId':second['deviceId']}
        check('Deactivate succeeds',w.api('POST',mine,customer,deact)[0]==200)
        active=t.request('GET',mine,customer)
        check('Deactivate does not decrease historical count',active['activationStatus']=='INACTIVE' and active['activationCount']==2 and active['activeDeviceCount']==0)
        attempts=[{'requestId':guid(),'action':'ACTIVATE','deviceId':guid(),'deviceName':f'PC {i}'} for i in range(5)]
        with ThreadPoolExecutor(max_workers=5) as ex:
            responses=list(ex.map(lambda data:w.api('POST',mine,customer,data),attempts))
        check('Competing devices cannot exceed limits',sorted(code for code,_ in responses)==[200,409,409,409,409])
        active=t.request('GET',mine,customer)
        check('Activation limit reached',active['activationCount']==3 and active['activeDeviceCount']==1 and active['redeemCount']==1 and len(active['history'])==4)
        old=active['devices'][0]['id']
        denied={'requestId':guid(),'action':'TRANSFER','deviceId':guid(),'deviceName':'Denied','previousDeviceId':old}
        check('Transfer beyond activation limit blocked',w.api('POST',mine,customer,denied)[0]==409)
        check('Failed transfer keeps current device',t.request('GET',mine,customer)['devices'][0]['id']==old)
        detail=t.request('GET',staff,coordinator)
        check('Coordinator sees mock history',len(detail['activation']['history'])==4)
        check('Staff response contains no key, ciphertext or owner',key not in str(detail) and not {'encryptedKey','keyFingerprint','customerId'}.intersection(detail))
        check('No mock event contains plaintext key',key not in str(active['history']))
        check('Stored count matches committed activation history',t.sql('license_db',f'SELECT "ActivationCount" FROM managed_activations WHERE "LicenseId"={t.literal(lid)};')=='3')
        r['refund'](order,customer)
        check('Revealed license remains refund-protected',r['wait_status'](order,customer,'REJECTED') and r['refund_status'](order,customer).get('rejectionCode')=='LICENSE_ALREADY_REVEALED')
        # A second demo fixture checks no-transfer semantics and expiry without touching real licenses.
        key2='DEMO-ACTIVATION-'+t.RUN_ID+'-002'
        t.request('POST','/licenses/import',coordinator,{'productId':pid,'keys':[key2]})
        o3=w.create_order(pid,customer)
        check('Second mock fixture fulfilled',w.pay(o3,customer)[0]==200 and w.completed(o3))
        lid3=t.request('GET','/licenses/me?orderId='+o3['id'],customer)[0]['id']
        mine3='/licenses/me/'+lid3+'/activation'
        t.request('GET','/licenses/me/'+lid3+'/reveal',customer)
        t.request('POST','/licenses/'+lid3+'/activation/mock',coordinator,{**setup,'allowTransfer':False,'validityDays':1})
        bound={'requestId':guid(),'action':'ACTIVATE','deviceId':guid(),'deviceName':'Bound PC'}
        check('Device-bound activation succeeds',w.api('POST',mine3,customer,bound)[0]==200)
        check('Transfer disabled by policy',w.api('POST',mine3,customer,{**denied,'requestId':guid(),'previousDeviceId':bound['deviceId']})[0]==409)
        check('Bound device can be deactivated',w.api('POST',mine3,customer,{'requestId':guid(),'action':'DEACTIVATE','deviceId':bound['deviceId']})[0]==200)
        check('Deactivation cannot bypass no-transfer rule',w.api('POST',mine3,customer,{**second,'requestId':guid()})[0]==409)
        check('Same device may be reactivated',w.api('POST',mine3,customer,{**bound,'requestId':guid()})[0]==200)
        t.sql('license_db',f"""UPDATE managed_activations SET "ExpiresAtUtc"=now()-interval '1 second' WHERE "LicenseId"={t.literal(lid3)};""")
        check('Expired mock is explicitly expired',t.request('GET',mine3,customer)['activationStatus']=='EXPIRED')
        check('Expired mock cannot activate again',w.api('POST',mine3,customer,{**second,'requestId':guid()})[0]==409)

        # Non-reserved key: even with mode enabled, the API must not turn it into a simulation.
        normal={**payload,'name':'TEST External '+t.RUN_ID,'slug':'external-demo-'+t.RUN_ID}
        p2=t.request('POST',catalog,manager,normal)['id']; products.append((p2,normal))
        check('Reserved mock key rejected for normal product',w.api('POST','/licenses/import',coordinator,{'productId':p2,'keys':['DEMO-ACTIVATION-'+t.RUN_ID+'-wrong']})[0]==400)
        t.request('POST','/licenses/import',coordinator,{'productId':p2,'keys':['DEMO-EXTERNAL-'+t.RUN_ID]})
        o2=w.create_order(p2,customer)
        check('External fixture fulfilled',w.pay(o2,customer)[0]==200 and w.completed(o2))
        l2=t.request('GET','/licenses/me?orderId='+o2['id'],customer)[0]['id']
        t.request('GET','/licenses/me/'+l2+'/reveal',customer)
        actual=t.request('GET','/licenses/me/'+l2+'/activation',customer)
        check('External license remains unknown',actual['mode']=='EXTERNAL' and actual['activationStatus']=='UNKNOWN' and all(actual[k] is None for k in ['redeemCount','activationCount','activeDeviceCount']))
        check('External mutation is blocked',w.api('POST','/licenses/me/'+l2+'/activation',customer,req)[0]==409)
        check('Non-reserved external key cannot become mock',w.api('POST','/licenses/'+l2+'/activation/mock',coordinator,setup)[0]==409)
        print(f'TOTAL: {count} PASS | 0 FAIL')
    finally:
        for pid, data in products:
            # Hide synthetic products from the normal storefront; retain orders and audit data.
            code,_=w.api('PUT',catalog+'/'+pid,manager,{**data,'isActive':False,'preservePrice':True})
            if code != 200:
                raise SystemExit('[FAIL] Unable to hide test product '+pid)


if __name__=='__main__':
    main()
