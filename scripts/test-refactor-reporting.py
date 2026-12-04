#!/usr/bin/env python3
"""Local read-only comparison of transaction summary and catalog pagination."""
from decimal import Decimal
import json
from pathlib import Path
import runpy
from urllib.parse import urlencode
from test_local import require_local


def main():
    require_local()
    t = runpy.run_path(str(Path(__file__).with_name('test-license-allocation.py')))
    token = t['login']('transaction_auditor')
    for label, filters, predicate in [
        ('all', {}, 'TRUE'),
        ('completed', {'status':'COMPLETED'}, '"Status" = \'COMPLETED\''),
        ('refunded', {'status':'REFUNDED'}, '"Status" = \'REFUNDED\''),
        ('wallet', {'paymentMethod':'WALLET'}, '"PaymentMethod" = \'WALLET\''),
        ('empty', {'status':'REFACTOR_NO_SUCH_STATUS'}, 'FALSE'),
    ]:
        raw = t['sql']('order_db', f'''SELECT json_build_object(
            'totalOrders', count(*), 'completedOrders', count(*) FILTER (WHERE "Status"='COMPLETED'),
            'refundedOrders', count(*) FILTER (WHERE "Status"='REFUNDED'),
            'grossRevenue', coalesce(sum("TotalAmount"),0),
            'refundedAmount', coalesce(sum("TotalAmount") FILTER (WHERE "Status"='REFUNDED'),0),
            'demoTaxTotal', coalesce(sum("TaxAmount"),0), 'taxKnownOrders', count("TaxAmount"))
            FROM orders WHERE "PaidAtUtc" IS NOT NULL AND ({predicate});''')
        expected = json.loads(raw, parse_float=Decimal)
        expected['netRevenue'] = expected['grossRevenue'] - expected['refundedAmount']
        result = t['request']('GET', '/transactions?' + urlencode({'pageSize':1, **filters}), token)
        assert all(Decimal(str(result['summary'][k])) == Decimal(str(v)) for k,v in expected.items()), label
        assert result['total'] == expected['totalOrders'] and result['refunded'] == expected['refundedOrders']
        print('[PASS] Summary matches SQL:', label)
    first = t['request']('GET','/catalog/products?pageSize=100')
    assert first['pageSize'] == 100 and len(first['items']) <= 100
    print('[PASS] Catalog supports bulk-read page size 100')
    page = first['total'] // 100 + 2
    empty = t['request']('GET',f'/catalog/products?page={page}&pageSize=100')
    assert empty['items'] == [] and empty['total'] == first['total']
    print('[PASS] Empty catalog page preserves total')
    print('TOTAL: 7 PASS | 0 FAIL')

if __name__ == '__main__': main()
