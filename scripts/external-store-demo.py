#!/usr/bin/env python3
"""External e-commerce mock: local CLI consuming the real DLM Partner API.
Only use an isolated demo partner and synthetic keys. No third-party dependencies.
"""
import argparse
import json
import os
import re
import sys
import time
import uuid
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class ApiFailure(Exception):
    pass


def base_url(value):
    url = urlsplit(value)
    if (url.scheme not in ('http', 'https') or not url.hostname or url.username
            or url.password or url.query or url.fragment):
        raise ValueError('Invalid base URL')
    if url.scheme == 'http' and url.hostname not in ('localhost', '127.0.0.1', '::1'):
        raise ValueError('Use HTTPS except on loopback')
    return value.rstrip('/')


def request(url, method='GET', token=None, data=None, form=None, key=None):
    headers = {'Accept': 'application/json'}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    if key:
        headers['Idempotency-Key'] = key
    payload = None
    if data is not None:
        payload = json.dumps(data).encode()
        headers['Content-Type'] = 'application/json'
    if form is not None:
        payload = urlencode(form).encode()
        headers['Content-Type'] = 'application/x-www-form-urlencoded'
    try:
        with build_opener(NoRedirect()).open(Request(url, data=payload, method=method, headers=headers), timeout=20) as r:
            return json.load(r)
    except HTTPError as exc:
        # Never echo server response bodies, credentials or keys to console/logs.
        raise ApiFailure(f'HTTP {exc.code}') from None
    except (URLError, TimeoutError, OSError, ValueError):
        raise ApiFailure('Request failed or response was invalid JSON') from None


class Store:
    def __init__(self):
        self.api = base_url(os.getenv('API_BASE', 'http://127.0.0.1:8000')) + '/api/partner/v1'
        kc = base_url(os.getenv('KEYCLOAK_URL', 'http://127.0.0.1:8081'))
        realm = os.getenv('KEYCLOAK_REALM', 'marketplace')
        if not re.fullmatch(r'[A-Za-z0-9_-]+', realm):
            raise ValueError('Invalid realm')
        self.token_url = f'{kc}/realms/{realm}/protocol/openid-connect/token'
        self.client_id = os.environ['PARTNER_CLIENT_ID']
        self.client_secret = os.environ['PARTNER_CLIENT_SECRET']
        self.refresh()

    def refresh(self):
        result = request(self.token_url, 'POST', form={
            'grant_type': 'client_credentials', 'client_id': self.client_id,
            'client_secret': self.client_secret})
        self.token = result['access_token']

    def call(self, method, path, data=None, key=None):
        return request(self.api + path, method, self.token, data=data, key=key)

    def order(self, order_id):
        return self.call('GET', f'/orders/{order_id}')


def show(value):
    print(json.dumps(value, ensure_ascii=False, indent=2))


def order_summary(value):
    return {k: value.get(k) for k in ('orderId', 'partnerId', 'externalReference',
        'status', 'fulfillmentStatus', 'totalAmount', 'currency', 'alreadyProcessed')}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    sub = p.add_subparsers(dest='command', required=True)
    catalog = sub.add_parser('catalog')
    catalog.add_argument('--search', default='')
    catalog.add_argument('--page', type=int, default=1)
    sub.add_parser('balance')
    product = sub.add_parser('product')
    product.add_argument('product_id', type=uuid.UUID)
    create = sub.add_parser('buy')
    create.add_argument('product_id', type=uuid.UUID)
    create.add_argument('--quantity', type=int, choices=range(1, 11), default=1)
    create.add_argument('--reference', required=True)
    create.add_argument('--idempotency-key', required=True)
    create.add_argument('--confirm-demo', action='store_true')
    for cmd in ('status', 'wait', 'claim', 'refund', 'refund-status'):
        parser = sub.add_parser(cmd)
        parser.add_argument('order_id', type=uuid.UUID)
        if cmd == 'wait':
            parser.add_argument('--timeout', type=int, default=90, choices=range(1, 301), metavar='SECONDS')
        if cmd in ('claim', 'refund'):
            parser.add_argument('--confirm-demo', action='store_true')
    args = p.parse_args()
    if args.command in ('buy', 'claim', 'refund') and not args.confirm_demo:
        p.error('Use --confirm-demo only for isolated demo orders / synthetic keys. Claim records reveal.')
    if args.command == 'buy' and (not args.reference.strip() or len(args.reference.strip()) > 128
            or not re.fullmatch(r'[!-~]{8,64}', args.idempotency_key)):
        p.error('Reference must be 1..128 characters; idempotency key must be 8..64 printable ASCII characters without spaces.')
    try:
        store = Store()
        if args.command == 'catalog':
            result = store.call('GET', '/catalog/products?' + urlencode({'page': args.page, 'pageSize': 20, 'search': args.search}))
            show({k: result.get(k) for k in ('items', 'page', 'pageSize', 'total')})
        elif args.command == 'balance':
            value = store.call('GET', '/wallet/balance')
            show({'balance': value.get('balance'), 'currency': value.get('currency', 'VND')})
        elif args.command == 'product':
            show(store.call('GET', f'/catalog/products/{args.product_id}'))
        elif args.command == 'buy':
            show(order_summary(store.call('POST', '/orders', {'productId': str(args.product_id),
                'quantity': args.quantity, 'externalReference': args.reference.strip()}, key=args.idempotency_key)))
        elif args.command == 'status':
            show(order_summary(store.order(args.order_id)))
        elif args.command == 'wait':
            deadline = time.monotonic() + args.timeout
            while True:
                value = store.order(args.order_id)
                if value.get('status') in ('COMPLETED', 'REFUNDED', 'CANCELED'):
                    show(order_summary(value))
                    return 0 if value['status'] == 'COMPLETED' else 1
                if time.monotonic() >= deadline:
                    show(order_summary(value))
                    print('[STOP] Still processing; use status to check again.', file=sys.stderr)
                    return 1
                time.sleep(2)
        elif args.command in ('refund', 'refund-status'):
            show(store.call('POST' if args.command == 'refund' else 'GET', f'/orders/{args.order_id}/refund'))
        elif args.command == 'claim':
            value = store.call('POST', f'/orders/{args.order_id}/licenses/claim')
            licenses = value['licenses']
            if not licenses or not all(item.get('licenseKey') for item in licenses):
                raise ApiFailure('Claim response did not include all expected key fields')
            show({'orderId': str(args.order_id), 'receivedCount': len(licenses),
                  'licenses': [{'licenseId': item.get('licenseId'), 'productId': item.get('productId'),
                                'licenseKey': '[REDACTED]', 'revealedAtUtc': item.get('revealedAtUtc')} for item in licenses]})
        return 0
    except KeyError:
        print('[STOP] Missing client environment or required API response field.', file=sys.stderr)
    except (ApiFailure, ValueError) as exc:
        print('[STOP] ' + str(exc), file=sys.stderr)
    except (TypeError, AttributeError):
        print('[STOP] Unexpected API response format.', file=sys.stderr)
    if args.command == 'buy':
        print('For retries use the SAME reference, idempotency key and payload; do not create a new key after a timeout.', file=sys.stderr)
    return 1


if __name__ == '__main__':
    sys.exit(main())
