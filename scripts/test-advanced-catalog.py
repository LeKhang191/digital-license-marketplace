#!/usr/bin/env python3
"""Local-only metadata, system compatibility and hidden draft tests."""
import runpy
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
    manager, customer = t.login('catalog_manager'), t.login('test-user1')
    path = '/catalog/products'
    payload = dict(name='TEST Advanced '+t.RUN_ID, slug='advanced-'+t.RUN_ID, category='Game', description='Synthetic local test', price=100000, isActive=True, platform='Steam', familyCode='advanced-'+t.RUN_ID)
    details = dict(system='PC', productType='Base Game', genres='Adventure', developer='Demo studio', releaseDate='2026-12-01', languages='English', features='Co-op', trailerUrl='https://www.youtube.com/watch?v=12345678901', editionContents='Base game')
    ids = []
    try:
        check('Customer cannot create metadata', w.api('POST',path,customer,{**payload,'gameDetails':details})[0]==403)
        for invalid in [{'system':'PS5'}, {'releaseDate':'2026-02-31'}, {'productType':'INVALID'}, {'productType':'DLC'}, {'genres':'x'*2001}, {'trailerUrl':'javascript:alert(1)'}, {'trailerUrl':'https://youtube.com.evil.example/watch?v=12345678901'}]:
            check('Invalid game details rejected', w.api('POST',path,manager,{**payload,'gameDetails':{**details,**invalid}})[0]==400)
        base = t.request('POST',path,manager,{**payload,'gameDetails':details}); ids.append(base['id'])
        check('Metadata round trip', all(base['gameDetails'][k]==v for k,v in details.items()))
        t.request('PUT',path+'/'+base['id'],manager,payload)
        check('Legacy update preserves details',t.request('GET',path+'/'+base['id'])['gameDetails']['developer']=='Demo studio')
        check('Incompatible legacy platform change blocked',w.api('PUT',path+'/'+base['id'],manager,{**payload,'platform':'Xbox'})[0]==400)
        dlc = {**payload,'slug':payload['slug']+'-dlc','gameDetails':{'system':'PC','productType':'DLC','baseGameId':base['id']}}
        check('Missing base game rejected',w.api('POST',path,manager,{**dlc,'gameDetails':{**dlc['gameDetails'],'baseGameId':'00000000-0000-0000-0000-000000000001'}})[0]==400)
        child=t.request('POST',path,manager,dlc);ids.append(child['id'])
        check('DLC linked to base game',child['gameDetails']['baseGameId']==base['id'])
        check('Referenced base cannot be deleted',w.api('DELETE',path+'/'+base['id'],manager)[0]==409)
        check('Self reference rejected',w.api('PUT',path+'/'+base['id'],manager,{**payload,'gameDetails':dlc['gameDetails']})[0]==400)
        draft=t.request('POST',path,manager,{**payload,'slug':payload['slug']+'-draft','gameDetails':details,'isActive':False});ids.append(draft['id'])
        check('Draft has separate identity',draft['id']!=base['id'])
        check('Draft hidden publicly',w.api('GET',path+'/'+draft['id'])[0]==404)
        check('Draft excluded from public variants',all(v['id']!=draft['id'] for v in t.request('GET',path+'/'+base['id']+'/variants')))
        bulk=path+'/bulk'
        edit={'productIds':[base['id'],draft['id']], 'category':'Action'}
        check('Customer cannot bulk edit',w.api('PUT',bulk,customer,edit)[0]==403)
        check('Duplicate IDs rejected',w.api('PUT',bulk,manager,{**edit,'productIds':[base['id'],base['id']]})[0]==400)
        check('Missing product rejects entire batch',w.api('PUT',bulk,manager,{**edit,'productIds':[base['id'],'00000000-0000-0000-0000-000000000001']})[0]==404)
        check('Failed batch leaves product unchanged',t.request('GET',path+'/'+base['id'])['category']=='Game')
        check('Bulk edit changes both',t.request('PUT',bulk,manager,edit)['updated']==2)
        updated=t.request('GET',path+'/'+base['id'])
        check('Bulk preserves price and identity',updated['category']=='Action' and updated['price']==100000 and updated['gameDetails']['developer']=='Demo studio')
        history=path+'/'+base['id']+'/catalog-history'
        check('Public catalog history blocked',w.api('GET',history)[0]==401)
        check('Customer catalog history blocked',w.api('GET',history,customer)[0]==403)
        import json
        rows=t.request('GET',history,manager)
        check('Bulk change audit has actor and values',any(row['action']=='UPDATE' and row['actorName']=='catalog_manager' and json.loads(row['beforeJson'])['Category']=='Game' and json.loads(row['afterJson'])['Category']=='Action' for row in rows if row['beforeJson'] and row['afterJson']))
        print(f'TOTAL: {count} PASS | 0 FAIL')
    finally:
        for pid in reversed(ids):
            w.api('DELETE',path+'/'+pid,manager)

if __name__=='__main__':
    main()
