#!/usr/bin/env python3
"""Local-only draft scope, precedence and read-only pricing preview checks."""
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
    promo, manager, customer = t.login('promotion_manager'), t.login('catalog_manager'), t.login('test-user1')
    path = '/catalog/promotions'
    slug = 'promotion-preview-' + t.RUN_ID
    body = dict(name=slug, slug=slug, category='Game', price=100000, isActive=True, platform='Steam', gameDetails=dict(system='PC'))
    product = t.request('POST','/catalog/products',manager,body)
    product_path = '/catalog/products/' + product['id']
    now = datetime.now(timezone.utc)
    draft = dict(name=slug, startsAtUtc=now.isoformat(), endsAtUtc=(now+timedelta(days=1)).isoformat(), discountPercent=10, revision=0)
    def rule(scope, target=None, discount=10, excluded=False):
        return dict(scope=scope,target=target,discountPercent=None if excluded else discount,excluded=excluded)
    for rules in [[rule('Invalid')], [rule('Variant','not-guid')], [rule('Global',discount=101)], [rule('System','Unknown')], [rule('Launcher','Steam'),rule('Launcher','steam')]]:
        check('Invalid or duplicate rule rejected',w.api('POST',path,promo,{**draft,'rules':rules})[0]==400)
    saved = t.request('POST',path,promo,draft)
    route=path+'/'+saved['id']
    preview_path=route+'/preview?search='+slug
    def preview():
        return next(x for x in t.request('GET',preview_path,promo) if x['productId']==product['id'])
    def save(rules):
        nonlocal saved
        saved=t.request('PUT',route,promo,{**draft,'revision':saved['revision'],'rules':rules})
    check('Anonymous preview blocked',w.api('GET',preview_path,None)[0]==401)
    check('Customer preview blocked',w.api('GET',preview_path,customer)[0]==403)
    check('Default global discount',preview()['finalPrice']==90000)
    rules=[rule('Global',discount=10),rule('System','PC',20),rule('Launcher','Steam',30),rule('Category','Game',35),rule('Family',product['productFamilyId'],40),rule('Game',product['id'],45),rule('Variant',product['id'],50)]
    for scope, expected in [('Variant',50000),('Game',55000),('Family',60000),('Category',65000),('Launcher',70000),('System',80000),('Global',90000)]:
        save(rules)
        result=preview()
        check(scope+' takes precedence without stacking',result['matchedScope']==scope and result['finalPrice']==expected)
        rules.pop()
    save([rule('Global',excluded=True),rule('Variant',product['id'],50)])
    check('Exclusion overrides variant',preview()['excluded'] and preview()['finalPrice']==100000)
    save([rule('Launcher','GOG',50)])
    check('No matching scope means no discount',preview()['finalPrice']==100000)
    save([rule('Global',discount=100)])
    check('Paid product cannot become free',preview()['finalPrice']==1 and preview()['floorApplied'])
    saved=t.request('PUT',route,promo,{**draft,'revision':saved['revision']})
    check('Legacy edit preserves rules',preview()['finalPrice']==1)
    check('Public product price unchanged',t.request('GET',product_path)['price']==100000)
    t.request('PUT',product_path,manager,{**body,'isActive':False})
    check('Inactive product excluded from preview',not t.request('GET',preview_path,promo))
    print(f'TOTAL: {count} PASS | 0 FAIL')
if __name__=='__main__': main()
