"""Isolated test fixtures for older ownership and support suites. No real key is revealed."""
import base64
import importlib.util
import json
from pathlib import Path
from test_local import require_local


def demo_license(t, token):
    require_local()
    part = token.split('.')[1]
    subject = json.loads(base64.urlsafe_b64decode(part + '=' * (-len(part) % 4)))['sub']
    t.CUSTOMER_ID = subject
    t.MANAGER = t.login('catalog_manager')
    t.COORDINATOR = t.login('license_coordinator')
    product = t.create_product('owned-fixture', 1)
    order = t.make_order(product, 1)
    if not t.wait_for(lambda: t.order_status(order) == 'COMPLETED', timeout=120):
        raise RuntimeError('Synthetic ownership fixture not delivered')
    rows = t.request('GET', '/licenses/me?orderId=' + order, token)
    if isinstance(rows, dict):
        rows = rows['items']
    if len(rows) != 1 or rows[0]['orderId'] != order:
        raise RuntimeError('Expected exactly one synthetic owned license')
    return rows[0]


def supplier_fixtures():
    require_local()
    spec = importlib.util.spec_from_file_location('allocation_fixture', Path(__file__).with_name('test-license-allocation.py'))
    t = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(t)
    t.MANAGER = t.login('catalog_manager')
    # Mapping is applied only to the trial container; no existing product is modified.
    print(t.create_product('kinguin-legacy-available', 0), t.create_product('kinguin-legacy-empty', 0))


if __name__ == '__main__':
    supplier_fixtures()
