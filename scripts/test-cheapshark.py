#!/usr/bin/env python3
"""Run only with CHEAPSHARK_MODE=Mock on isolated local development."""
import importlib.util
from pathlib import Path
from urllib.error import HTTPError
from uuid import uuid4
from test_local import require_local

spec = importlib.util.spec_from_file_location('allocation', Path(__file__).with_name('test-license-allocation.py'))
t = importlib.util.module_from_spec(spec)
spec.loader.exec_module(t)

def main():
    require_local()
    manager = t.login('catalog_manager')
    customer = t.login('test-user1')
    base = '/catalog/products'
    search = base + '/price-reference/search?title=fixture'
    def check(label, ok):
        assert ok, label
        print('[PASS] ' + label)
    def reject(method, path, token, expected, body=None):
        try:
            t.request(method, path, token, body)
        except HTTPError as e:
            return e.code == expected
        return False
    check('Anonymous blocked', reject('GET', search, None, 401))
    check('Customer blocked', reject('GET', search, customer, 403))
    games = t.request('GET', search, manager)
    check('Mock search', len(games) == 1 and games[0]['gameId'] == '900001')
    body = dict(name='Fixture PC Game', slug='shark-'+uuid4().hex, category='Game', description='Local pricing fixture', price=123000, isActive=True, platform='Steam')
    p = t.request('POST', base, manager, body)
    path = base + '/' + p['id'] + '/price-reference'
    link = dict(gameId='900001', exchangeRate=25000)
    try:
        check('Initial mapping empty', t.request('GET', path, manager)['gameId'] is None)
        check('Customer cannot link', reject('PUT', path, customer, 403, link))
        quote = t.request('PUT', path, manager, link)
        check('Reference converted', quote['priceUsd'] == 19.99 and quote['priceVnd'] == 499750)
        check('Reference persisted', t.request('GET', path, manager)['gameId'] == '900001')
        check('Selling price unchanged', t.request('GET', base+'/'+p['id'])['price'] == 123000)
        check('Invalid quote rejected', reject('PUT', path, manager, 422, dict(link, gameId='900002')))
        check('Old quote retained', t.request('GET', path, manager)['gameId'] == '900001')
        t.request('DELETE', path, manager)
        check('Mapping removed', t.request('GET', path, manager)['gameId'] is None)
        t.request('PUT', base+'/'+p['id'], manager, dict(body, platform='Xbox'))
        check('Console mapping rejected', reject('PUT', path, manager, 400, link))
    finally:
        t.request('DELETE', base+'/'+p['id'], manager)
    print('TOTAL: 12 PASS | 0 FAIL')

if __name__ == '__main__': main()
