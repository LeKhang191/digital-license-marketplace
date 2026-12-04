#!/usr/bin/env python3
"""Non-mutating local role and exposure checks through the public gateway."""
import runpy
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from test_local import require_local

r = runpy.run_path(str(Path(__file__).with_name('test-cart-checkout.py')))
t = r['t']
count = failed = 0

def check(label, condition):
    global count, failed
    count += bool(condition); failed += not condition
    print('[PASS]' if condition else '[FAIL]', label, flush=True)

def get(path, token=None):
    headers = {'Authorization': 'Bearer '+token} if token else {}
    try:
        with urlopen(Request('http://127.0.0.1:8000'+path, headers=headers), timeout=15) as res:
            return res.status, res.headers.get('Cache-Control', '')
    except HTTPError as exc:
        return exc.code, exc.headers.get('Cache-Control', '')

def main():
    require_local()
    protected = ('/api/catalog/wishlist', '/api/catalog/wishlist/alerts', '/api/catalog/promotions',
                 '/api/transactions', '/api/orders', '/api/wallet/me', '/api/licenses/me')
    for path in protected:
        check(path+' missing token denied', get(path)[0] == 401)
        check(path+' malformed token denied', get(path, 'not-a-valid-token')[0] == 401)
    for path in ('/metrics','/openapi/v1.json'):
        check(path+' not public', get(path)[0] == 404)
    for path in ('/api/internal/payments','/api/internal/licenses','/api/internal/orders'):
        check(path+' not exposed by gateway', get(path)[0] in (401,403,404))
    roles = ('catalog_manager','license_coordinator','transaction_auditor','promotion_manager')
    for role in roles:
        token=t.login(role)
        check(role+' cannot read customer wishlist', get('/api/catalog/wishlist',token)[0] == 403)
        check(role+' cannot read customer alerts', get('/api/catalog/wishlist/alerts',token)[0] == 403)
    status, cache=get('/api/catalog/promotions',t.login('promotion_manager'))
    check('Promotion staff drafts are not cacheable',status==200 and 'no-store' in cache.lower())
    customer=t.login('test-user1')
    status, cache=get('/api/catalog/wishlist',customer)
    check('Wishlist customer access with no-store', status == 200 and 'no-store' in cache.lower())
    status, cache=get('/api/catalog/wishlist/alerts',customer)
    check('Alerts customer access with no-store', status == 200 and 'no-store' in cache.lower())
    check('Customer cannot read promotion drafts', get('/api/catalog/promotions',customer)[0] == 403)
    check('Customer cannot read transaction audit', get('/api/transactions',customer)[0] == 403)
    print(f'TOTAL: {count} PASS | {failed} FAIL')
    return int(failed > 0)

if __name__ == '__main__': raise SystemExit(main())
