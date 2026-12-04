#!/usr/bin/env python3
"""Offline auth setup contract tests; no network, Docker or real credentials."""
import importlib.util
import os
from pathlib import Path
import subprocess
import sys
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('fresh_auth', ROOT / 'scripts/configure-fresh-auth.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def run(codespaces):
    roles = [{'name': n} for n in ('customer', 'catalog_manager', 'license_coordinator', 'transaction_auditor', 'promotion_manager', 'admin')]
    composites = []
    client = {'id': 'test-id', 'clientId': 'marketplace-web', 'publicClient': True, 'attributes': {'pkce.code.challenge.method': 'S256'}, 'redirectUris': ['http://localhost:5173/*'], 'webOrigins': ['http://localhost:5173']}
    calls = []
    def request(path, method='GET', data=None, token=None, form=False):
        calls.append((path, method))
        if path.endswith('/token'):
            assert form and data['password'] == 'fake-password'
            return {'access_token': 'fake-token'}
        assert token == 'fake-token'
        if path.endswith('/roles'): return roles
        if path.endswith('/roles/customer'): return roles[0]
        if path.endswith('/composites'):
            if method == 'POST': composites.extend(data); return None
            return composites
        if path.endswith('?clientId=marketplace-web'): return [dict(client)]
        if path.endswith('/clients/test-id'):
            if method == 'PUT': client.update(data); return None
            return client
        raise AssertionError(path)
    env = {'DLM_FRESH_AUTH': '1', 'CODESPACES': str(codespaces).lower(), 'CODESPACE_NAME': 'test', 'GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN': 'app.github.dev'}
    with patch.dict(os.environ, env, clear=True), patch.object(m, 'request', side_effect=request), patch.object(m.subprocess, 'check_output', return_value='fake-password\n'):
        m.configure()
        m.configure()
    assert len(composites) == 1
    assert ('https://test-5173.app.github.dev' in client['webOrigins']) == codespaces
    assert ('https://test-5173.app.github.dev/*' in client['redirectUris']) == codespaces
    assert sum(method == 'POST' and path.endswith('/composites') for path, method in calls) == 1
    print('[PASS]', 'Codespaces' if codespaces else 'Local', 'role and client configuration contract')


if __name__ == '__main__':
    run(False)
    run(True)
    env = dict(os.environ, DLM_FRESH_AUTH='0')
    r = subprocess.run([sys.executable, str(ROOT / 'scripts/configure-fresh-auth.py')], env=env, capture_output=True, text=True)
    assert r.returncode != 0 and '[STOP]' in r.stderr
    print('[PASS] Fresh auth rejects missing opt-in')
    r = subprocess.run(['bash', str(ROOT / 'scripts/one-click.sh'), '--invalid'], capture_output=True, text=True)
    assert r.returncode == 2 and 'Usage:' in r.stdout
    print('[PASS] Invalid installer options rejected')
    print('TOTAL: 4 PASS | 0 FAIL (offline)')
