#!/usr/bin/env python3
"""Local Mock pricing and audit regression."""
import importlib.util
from pathlib import Path
from urllib.error import HTTPError
from uuid import uuid4
from test_local import require_local
spec=importlib.util.spec_from_file_location('allocation',Path(__file__).with_name('test-license-allocation.py'))
t=importlib.util.module_from_spec(spec); spec.loader.exec_module(t)

def main():
    require_local()
    manager=t.login('catalog_manager'); customer=t.login('test-user1'); auditor=t.login('transaction_auditor')
    base='/catalog/products'; count=0
    def check(label,ok):
        nonlocal count
        assert ok,label
        count+=1; print('[PASS]',label)
    def reject(method,path,token,status,body=None):
        try: t.request(method,path,token,body)
        except HTTPError as e: return e.code==status
        return False
    body=dict(name='Pricing fixture',slug='pricing-'+uuid4().hex,category='Game',description='Local test',price=123000,isActive=True,platform='Steam')
    p=t.request('POST',base,manager,body); path=base+'/'+p['id']; ref=path+'/price-reference'; rule=path+'/pricing'; hist=path+'/price-history'
    def pricing(mode,adjustment=0,minimumPrice=0,manualPrice=None):
        return dict(mode=mode,adjustment=adjustment,minimumPrice=minimumPrice,manualPrice=manualPrice)
    def setprice(**kwargs): return t.request('PUT',rule,manager,pricing(**kwargs))
    def sync(rate=25000,game='900001'): return t.request('PUT',ref,manager,dict(gameId=game,exchangeRate=rate))
    def price(): return t.request('GET',path)['price']
    try:
        check('Existing product starts manual',t.request('GET',ref,manager)['pricingMode']=='Manual')
        check('No quote cannot enable pricing',reject('PUT',rule,manager,422,pricing('Percentage',10)))
        check('Customer cannot set price',reject('PUT',rule,customer,403,pricing('Manual',manualPrice=1)))
        check('Auditor cannot set price',reject('PUT',rule,auditor,403,pricing('Manual',manualPrice=1)))
        sync(); check('Initial quote preserves price',price()==123000)
        setprice(mode='Percentage',adjustment=-10); check('Percentage discount',price()==449775)
        sync(30000); check('Refresh applies persisted rule',price()==539730)
        setprice(mode='Amount',adjustment=30000); check('Fixed adjustment',price()==629700)
        setprice(mode='Percentage',adjustment=-50,minimumPrice=400000); check('Minimum floor',price()==400000)
        check('Invalid quote rejected',reject('PUT',ref,manager,422,dict(gameId='900002',exchangeRate=25000)))
        check('Invalid quote preserves selling price',price()==400000)
        setprice(mode='Manual',manualPrice=345000); sync(); check('Manual price locked',price()==345000)
        setprice(mode='Percentage',adjustment=0); t.request('PUT',path,manager,dict(body,preservePrice=True)); check('Metadata update preserves rule and price',price()==499750 and t.request('GET',ref,manager)['pricingMode']=='Percentage')
        t.request('PUT',path,manager,dict(body,price=111000)); check('Legacy manual update resets rule',price()==111000 and t.request('GET',ref,manager)['pricingMode']=='Manual')
        rows=t.request('GET',hist,auditor); check('Auditor reads price history with actor',len(rows)>=6 and all(x['actor'] for x in rows))
        check('Customer cannot read history',reject('GET',hist,customer,403))
        check('Anonymous cannot read history',reject('GET',hist,None,401))
        check('Audit global endpoint accessible',isinstance(t.request('GET',base+'/price-history',auditor),list))
        check('Public DTO hides pricing internals',not {'pricingMode','minimumPrice','referencePriceUsd','cheapSharkGameId'}.intersection(t.request('GET',path)))
        setprice(mode='Amount',adjustment=1000); t.request('DELETE',ref,manager); check('Unlink preserves price and resets rule',price()==500750 and t.request('GET',ref,manager)['pricingMode']=='Manual')
    finally: t.request('DELETE',path,manager)
    print(f'TOTAL: {count} PASS | 0 FAIL')
if __name__=='__main__': main()
