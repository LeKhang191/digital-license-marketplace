#!/usr/bin/env python3
"""Local demo only: verifies stock history and per-order gross margin with synthetic keys/funds."""
import runpy
from pathlib import Path
from test_local import require_local

r = runpy.run_path(str(Path(__file__).with_name('test-refund-integration.py')))
w, t = r['w'], r['t']

def check(label, condition):
    if not condition:
        raise SystemExit('[FAIL] ' + label)
    print('[PASS] ' + label, flush=True)

def main():
    require_local()
    t.MANAGER = t.login('catalog_manager')
    t.COORDINATOR = t.login('license_coordinator')
    customer, auditor = t.login('test-user1'), t.login('transaction_auditor')
    product = t.create_product('inventory-movements', 0)
    supplier = t.request('POST', '/licenses/suppliers', t.COORDINATOR, {'name': 'TEST Movements ' + t.RUN_ID})['id']
    keys = ['DEMO-MOVEMENT-' + t.RUN_ID + '-' + str(i) for i in range(3)]
    payload = {'productId': product, 'keys': keys, 'supplierId': supplier, 'unitCostVnd': 30000}
    path = '/licenses/movements/' + product
    def moves(): return t.request('GET', path, t.COORDINATOR)['items']
    def transaction(order):
        rows = t.request('GET', '/transactions?page=1&pageSize=100', auditor)['items']
        return next(x for x in rows if x['id'] == order['id'])
    check('Anonymous history blocked', w.api('GET', path)[0] == 401)
    check('Customer history blocked', w.api('GET', path, customer)[0] == 403)
    check('Auditor stock history blocked', w.api('GET', path, auditor)[0] == 403)
    check('Invalid cursor rejected', w.api('GET', path + '?before=0', t.COORDINATOR)[0] == 400)
    check('New product history empty', not moves())
    t.request('POST', '/licenses/import', t.COORDINATOR, payload)
    check('Import recorded exactly once per key', len(moves()) == 3 and all(x['kind'] == 'IMPORT' and x['unitCostVnd'] == 30000 for x in moves()))
    t.request('POST', '/licenses/import', t.COORDINATOR, payload)
    check('Duplicate import adds no events', len(moves()) == 3)
    check('History contains no secret fields', all(set(x) == {'id','productId','kind','unitCostVnd','createdAtUtc'} for x in moves()))
    w.seed_wallet(w.subject(customer), 1000000)
    order = w.create_order(product, customer)
    check('Order paid and fulfilled', w.pay(order, customer)[0] == 200 and w.completed(order))
    check('Allocation recorded', sum(x['kind'] == 'ASSIGN' for x in moves()) == 1)
    tx = transaction(order)
    check('Gross margin uses historical cost', tx['netRevenue'] == 100000 and tx['cost'] == 30000 and tx['grossProfit'] == 70000)
    check('Customer cannot read financial audit', w.api('GET', '/transactions', customer)[0] == 403)
    check('Unrevealed refund completed', r['refund'](order, customer)[0] in (200, 202) and r['wait_status'](order, customer, 'COMPLETED'))
    check('Returned key recorded', sum(x['kind'] == 'RETURN' for x in moves()) == 1)
    tx = transaction(order)
    check('Returned key reverses cost', tx['netRevenue'] == tx['cost'] == tx['grossProfit'] == 0)
    replacement_order = w.create_order(product, customer)
    check('Replacement order fulfilled', w.pay(replacement_order, customer)[0] == 200 and w.completed(replacement_order))
    old = r['owned_license'](replacement_order, customer)
    check('Original key revealed', r['reveal'](old, customer)[0] == 200)
    ticket = r['ticket'](replacement_order, old, customer)
    check('Coordinator claims replacement', r['claim'](ticket, t.COORDINATOR)[0] == 200)
    check('Replacement completes', w.api('POST', '/licenses/replacements/' + ticket, t.COORDINATOR)[0] == 200)
    tx = transaction(replacement_order)
    check('Replacement adds cost of both keys', tx['cost'] == 60000 and tx['grossProfit'] == 40000)
    check('Disabled original remains in history', sum(x['kind'] == 'DISABLE' for x in moves()) == 1)
    defect_order = w.create_order(product, customer)
    check('Defect order fulfilled', w.pay(defect_order, customer)[0] == 200 and w.completed(defect_order))
    defect = r['owned_license'](defect_order, customer)
    check('Defective key revealed', r['reveal'](defect, customer)[0] == 200)
    defect_ticket = r['ticket'](defect_order, defect, customer)
    check('Coordinator claims defect', r['claim'](defect_ticket, t.COORDINATOR)[0] == 200)
    check('Defect refund completed', r['approve'](defect_ticket, t.COORDINATOR)[0] == 200 and r['wait_status'](defect_order, customer, 'COMPLETED'))
    tx = transaction(defect_order)
    check('Disclosed refund retains cost', tx['netRevenue'] == 0 and tx['cost'] == 30000 and tx['grossProfit'] == -30000)
    unknown = t.create_product('movement-unknown', 1)
    second = w.create_order(unknown, customer)
    check('Unknown-cost order fulfilled', w.pay(second, customer)[0] == 200 and w.completed(second))
    tx = transaction(second)
    check('Missing cost never assumed zero', tx['cost'] is None and tx['grossProfit'] is None)
    print('TOTAL: 28 PASS | 0 FAIL')

if __name__ == '__main__': main()
