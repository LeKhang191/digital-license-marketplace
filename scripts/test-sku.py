#!/usr/bin/env python3
"""Local SKU metadata and variant grouping regression; no external providers."""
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
    family = 'test-sku-' + uuid4().hex[:12]
    created = []
    passed = 0

    def check(label, condition):
        nonlocal passed
        if not condition:
            raise AssertionError(label)
        passed += 1
        print('[PASS] ' + label)

    def create(suffix, **extra):
        body = dict(name='TEST SKU ' + suffix, slug=family + '-' + suffix,
                    category='Game', description='Local SKU fixture', price=100000,
                    isActive=True, **extra)
        item = t.request('POST', '/catalog/products', manager, body)
        created.append(item['id'])
        return item, body

    def variants(item):
        return t.request('GET', '/catalog/products/' + item['id'] + '/variants')

    try:
        a, body = create('steam', familyCode=family, platform='Steam', region='Global', edition='Standard')
        b, _ = create('xbox', familyCode=family, platform='Xbox', region='Vietnam', edition='Deluxe')
        c, _ = create('legacy')
        check('Distinct sellable SKU IDs', a['id'] != b['id'])
        check('Grouped variants share parent identity', a['productFamilyId'] == b['productFamilyId'])
        check('Standalone product has separate parent', c['productFamilyId'] != a['productFamilyId'])
        check('Metadata round trip', all(a[k] == body[k] for k in ('familyCode', 'platform', 'region', 'edition')))
        check('Family returns exactly two active SKUs', {x['id'] for x in variants(a)} == {a['id'], b['id']})
        check('Legacy SKU remains standalone', [x['id'] for x in variants(c)] == [c['id']])
        legacy = {k: v for k, v in body.items() if k not in ('familyCode', 'platform', 'region', 'edition')}
        legacy['price'] = 150000
        updated = t.request('PUT', '/catalog/products/' + a['id'], manager, legacy)
        check('Legacy update preserves SKU metadata', updated['platform'] == 'Steam' and updated['familyCode'] == family)
        check('Legacy update preserves parent', updated['productFamilyId'] == a['productFamilyId'])
        check('Independent SKU price', updated['price'] == 150000 and t.request('GET', '/catalog/products/' + b['id'])['price'] == 100000)
        try:
            t.request('PUT', '/catalog/products/' + a['id'], customer, legacy)
        except HTTPError as e:
            check('Customer cannot edit SKU', e.code == 403)
        else:
            raise AssertionError('Customer unexpectedly edited SKU')
        legacy['isActive'] = False
        t.request('PUT', '/catalog/products/' + a['id'], manager, legacy)
        check('Hidden SKU excluded from public variants', [x['id'] for x in variants(b)] == [b['id']])
        try:
            variants(a)
        except HTTPError as e:
            check('Hidden SKU variant route returns 404', e.code == 404)
        else:
            raise AssertionError('Hidden SKU visible')
        moved = dict(body, familyCode=family + '-new')
        changed = t.request('PUT', '/catalog/products/' + a['id'], manager, moved)
        check('Regroup preserves sellable ID and changes parent', changed['id'] == a['id'] and changed['productFamilyId'] != a['productFamilyId'])
        check('Old group excludes moved variant', [x['id'] for x in variants(b)] == [b['id']])
    finally:
        for item_id in reversed(created):
            t.request('DELETE', '/catalog/products/' + item_id, manager)
    print(f'TOTAL: {passed} PASS | 0 FAIL')


if __name__ == '__main__':
    main()
