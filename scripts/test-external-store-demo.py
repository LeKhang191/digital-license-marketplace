#!/usr/bin/env python3
"""Offline CLI contract smoke test against synthetic HTTP responses (not DLM E2E)."""
import json
import os
from pathlib import Path
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs

PRODUCT = '11111111-1111-1111-1111-111111111111'
ORDER = '22222222-2222-2222-2222-222222222222'
SECRET = 'synthetic-client-secret'
KEY = 'SYNTHETIC-TEST-KEY'
TOKEN = 'synthetic-token'


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send_json(self, data, status=200):
        raw = json.dumps(data).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_POST(self):
        raw = self.rfile.read(int(self.headers.get('Content-Length', 0)))
        if self.path.endswith('/protocol/openid-connect/token'):
            params = parse_qs(raw.decode())
            if params.get('client_secret') != [SECRET] or params.get('grant_type') != ['client_credentials']:
                return self.send_json({}, 401)
            return self.send_json({'access_token': TOKEN})
        if self.headers.get('Authorization') != 'Bearer ' + TOKEN:
            return self.send_json({}, 401)
        if self.path == '/api/partner/v1/orders':
            data = json.loads(raw)
            if self.headers.get('Idempotency-Key') != 'demo-key-001' or data != {'productId': PRODUCT, 'quantity': 1, 'externalReference': 'EXT-001'}:
                return self.send_json({}, 400)
            return self.send_json({'orderId': ORDER, 'status': 'PENDING'}, 201)
        if self.path == f'/api/partner/v1/orders/{ORDER}/licenses/claim':
            return self.send_json({'licenses': [{'licenseKey': KEY, 'licenseId': 'synthetic-id'}]})
        if self.path == f'/api/partner/v1/orders/{ORDER}/refund':
            return self.send_json({'orderId': ORDER, 'status': 'REQUESTED'}, 202)
        self.send_json({}, 404)

    def do_GET(self):
        if self.headers.get('Authorization') != 'Bearer ' + TOKEN:
            return self.send_json({}, 401)
        if self.path.startswith('/api/partner/v1/catalog/products?'):
            return self.send_json({'items': [{'id': PRODUCT}], 'total': 1, 'page': 1, 'pageSize': 20})
        if self.path == '/api/partner/v1/wallet/balance':
            return self.send_json({'balance': 100000, 'currency': 'VND'})
        if self.path == f'/api/partner/v1/orders/{ORDER}':
            return self.send_json({'orderId': ORDER, 'status': 'COMPLETED'})
        if self.path == f'/api/partner/v1/orders/{ORDER}/refund':
            return self.send_json({'orderId': ORDER, 'status': 'COMPLETED'})
        # Error body deliberately contains synthetic secrets; CLI must not print them.
        self.send_json({'error': SECRET + KEY}, 404)


def main():
    server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    base = f'http://127.0.0.1:{server.server_port}'
    env = dict(os.environ, API_BASE=base, KEYCLOAK_URL=base, KEYCLOAK_REALM='marketplace',
               PARTNER_CLIENT_ID='synthetic-client', PARTNER_CLIENT_SECRET=SECRET)
    path = Path(__file__).with_name('external-store-demo.py')
    cases = [
        ('catalog', ['catalog'], 0, PRODUCT),
        ('wallet', ['balance'], 0, '100000'),
        ('buy requires confirmation', ['buy', PRODUCT, '--reference', 'EXT-001', '--idempotency-key', 'demo-key-001'], 2, '--confirm-demo'),
        ('buy contract', ['buy', PRODUCT, '--reference', 'EXT-001', '--idempotency-key', 'demo-key-001', '--confirm-demo'], 0, ORDER),
        ('poll completed', ['wait', ORDER], 0, 'COMPLETED'),
        ('claim redacted', ['claim', ORDER, '--confirm-demo'], 0, '[REDACTED]'),
        ('refund requires confirmation', ['refund', ORDER], 2, '--confirm-demo'),
        ('refund request', ['refund', ORDER, '--confirm-demo'], 0, 'REQUESTED'),
        ('refund status', ['refund-status', ORDER], 0, 'COMPLETED'),
        ('error redacted', ['status', PRODUCT], 1, 'HTTP 404'),
    ]
    try:
        for name, args, code, expected in cases:
            result = subprocess.run([sys.executable, str(path), *args], env=env, capture_output=True, text=True, timeout=10)
            output = result.stdout + result.stderr
            if result.returncode != code or expected not in output or any(v in output for v in (SECRET, KEY, TOKEN)):
                print(f'[FAIL] {name}')
                return 1
            print(f'[PASS] {name}')
        print(f'{len(cases)}/{len(cases)} PASS (offline mock HTTP, NOT real DLM)')
        return 0
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=2)


if __name__ == '__main__':
    sys.exit(main())
