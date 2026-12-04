#!/usr/bin/env python3
"""Configure imported fresh realm only; credentials never printed or stored in a CLI config."""
import json
import os
import subprocess
import urllib.error
import urllib.parse
import urllib.request

BASE = 'http://127.0.0.1:8081'
REALM = '/admin/realms/marketplace'


def request(path, method='GET', data=None, token=None, form=False):
    headers = {'Accept': 'application/json'}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    body = None
    if data is not None:
        headers['Content-Type'] = 'application/x-www-form-urlencoded' if form else 'application/json'
        body = (urllib.parse.urlencode(data) if form else json.dumps(data)).encode()
    # No proxy or redirect: never forward an administrator credential off loopback.
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *args, **kwargs):
            return None
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    with opener.open(urllib.request.Request(BASE + path, data=body, headers=headers, method=method), timeout=20) as response:
        raw = response.read()
        return json.loads(raw) if raw else None


def configure():
    if os.getenv('DLM_FRESH_AUTH') != '1':
        raise SystemExit('[STOP] Fresh installer only')
    password = subprocess.check_output(['docker', 'compose', 'exec', '-T', 'keycloak', 'printenv', 'KC_BOOTSTRAP_ADMIN_PASSWORD'], text=True).strip()
    if not password:
        raise RuntimeError('Missing bootstrap credential')
    token = request('/realms/master/protocol/openid-connect/token', 'POST', {
        'grant_type': 'password', 'client_id': 'admin-cli', 'username': 'admin', 'password': password
    }, form=True)['access_token']
    roles = request(REALM + '/roles', token=token)
    expected = {'customer', 'catalog_manager', 'license_coordinator', 'transaction_auditor', 'promotion_manager', 'admin'}
    if not expected <= {role['name'] for role in roles}:
        raise RuntimeError('Missing imported business roles')
    default = REALM + '/roles/default-roles-marketplace/composites'
    if not any(role['name'] == 'customer' for role in request(default, token=token)):
        customer = request(REALM + '/roles/customer', token=token)
        request(default, 'POST', [customer], token)
    if not any(role['name'] == 'customer' for role in request(default, token=token)):
        raise RuntimeError('Default customer role missing')
    clients = request(REALM + '/clients?clientId=marketplace-web', token=token)
    clients = [client for client in clients if client['clientId'] == 'marketplace-web']
    if len(clients) != 1:
        raise RuntimeError('Expected one web client')
    client = clients[0]
    if os.getenv('CODESPACES') == 'true':
        origin = 'https://' + os.environ['CODESPACE_NAME'] + '-5173.' + os.environ['GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN']
        client['redirectUris'] = ['http://localhost:5173/*', origin + '/*']
        client['webOrigins'] = ['http://localhost:5173', origin]
        request(REALM + '/clients/' + client['id'], 'PUT', client, token)
        client = request(REALM + '/clients/' + client['id'], token=token)
        if origin + '/*' not in client['redirectUris'] or origin not in client['webOrigins']:
            raise RuntimeError('Codespaces redirect configuration not persisted')
    if not client.get('publicClient') or client.get('attributes', {}).get('pkce.code.challenge.method') != 'S256':
        raise RuntimeError('SPA PKCE configuration missing')
    print('[PASS] Imported realm roles, default customer and SPA PKCE verified')


if __name__ == '__main__':
    try:
        configure()
    except Exception as exc:
        # Do not print HTTP bodies, command output, credentials or tokens.
        print('[FAIL] Fresh realm configuration:', type(exc).__name__)
        raise SystemExit(1)
