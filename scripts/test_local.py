"""Local-only guard and shared test-account password (never print it)."""
import os
import subprocess
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent


def require_local():
    for name, default, port in (
        ('API_BASE', 'http://localhost:8000', 8000),
        ('API_URL', 'http://localhost:8000/api', 8000),
        ('KEYCLOAK_URL', 'http://localhost:8081', 8081),
        ('SUPPORT_TEST_API', 'http://localhost:8000/api', 8000),
    ):
        url = urlsplit(os.environ.get(name, default))
        if url.scheme != 'http' or url.hostname not in ('localhost', '127.0.0.1', '::1') or url.port != port or url.username or url.password:
            raise SystemExit(f'[STOP] {name} must point to local demo port {port}')
    if os.environ.get('DOCKER_HOST') or os.environ.get('DOCKER_CONTEXT') or os.environ.get('COMPOSE_FILE'):
        raise SystemExit('[STOP] Custom Docker/Compose endpoint is not allowed for demo tests')
    def docker(*args):
        return subprocess.check_output(['docker', *args], cwd=ROOT, text=True).strip()
    try:
        context = docker('context', 'show')
        endpoint = docker('context', 'inspect', context, '--format', '{{.Endpoints.docker.Host}}')
        if not endpoint.startswith('unix://'):
            raise SystemExit('[STOP] Local Docker socket required')
        for service, port in [('gateway', 8000), ('keycloak', 8081)]:
            binding = docker('compose', 'port', service, '8080')
            if not any(line.rsplit(':', 1)[-1] == str(port) for line in binding.splitlines()):
                raise SystemExit(f'[STOP] Local compose {service} port mismatch')
        if not docker('compose', 'ps', '--status', 'running', '-q', 'postgres'):
            raise SystemExit('[STOP] Local PostgreSQL not running')
    except (OSError, subprocess.CalledProcessError):
        raise SystemExit('[STOP] Local Docker preflight failed')


def account_password(username):
    require_local()
    return os.environ.get('DLM_TEST_PASSWORD') or '123'


if __name__ == '__main__':
    require_local()
