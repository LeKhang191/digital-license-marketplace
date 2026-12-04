#!/usr/bin/env bash
set -Eeuo pipefail
cd "$(dirname "$0")/.."

if [[ "${CODESPACES:-false}" != "true" ]]; then
    echo "[STOP] This script is for GitHub Codespaces only."
    exit 1
fi

: "${CODESPACE_NAME:?Missing CODESPACE_NAME}"
: "${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:?Missing forwarding domain}"

python3 <<'PY'
import os
import re
from pathlib import Path

name = os.environ["CODESPACE_NAME"]
domain = os.environ["GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN"]

host = f"{name}-8081.{domain}"

assert re.fullmatch(r"[a-zA-Z0-9.-]+", host)

settings = {
    "KEYCLOAK_PUBLIC_HOST": host,
    "KEYCLOAK_PUBLIC_URL": f"https://{host}",
    "FRONTEND_PUBLIC_URL": f"https://{name}-5173.{domain}",
    "COMPOSE_FILE": "docker-compose.yml:docker-compose.auth-proxy.yml"
}

path = Path(".env")
assert path.exists(), ".env must exist"

# Remove entire managed lines (including their newline) before appending. Repeated
# installer runs must not accumulate blank lines or duplicate settings.
lines = path.read_text().splitlines()
lines = [line for line in lines if line.partition("=")[0] not in settings]
content = "\n".join(lines).rstrip()
content = (content + "\n" if content else "") + "\n".join(f"{key}={value}" for key, value in settings.items()) + "\n"
path.write_text(content)
path.chmod(0o600)

# Preserve developer settings; replace only the known localhost default, or initialize a missing value.
frontend = Path("frontend/.env.local")
front = frontend.read_text() if frontend.exists() else ""
settings_front = {"VITE_API_URL": "/api", "VITE_KEYCLOAK_URL": settings["KEYCLOAK_PUBLIC_URL"],
                  "VITE_KEYCLOAK_REALM": "marketplace", "VITE_KEYCLOAK_CLIENT_ID": "marketplace-web"}
for key, value in settings_front.items():
    pattern = rf"^{re.escape(key)}=.*$"
    found = re.search(pattern, front, flags=re.M)
    if not found:
        front = front.rstrip() + f"\n{key}={value}\n"
    elif key == "VITE_KEYCLOAK_URL" and found.group() == "VITE_KEYCLOAK_URL=http://localhost:8081":
        front = re.sub(pattern, f"{key}={value}", front, flags=re.M)
    elif key == "VITE_KEYCLOAK_URL" and found.group() != f"{key}={value}":
        print("[REVIEW] Custom frontend Keycloak URL preserved. Verify it matches the Codespace issuer.")
frontend.write_text(front.lstrip("\n"))
frontend.chmod(0o600)
print("[PASS] Frontend environment initialized; existing custom settings preserved")

print("[PASS] Codespaces authentication configured")
print("Keycloak:", settings["KEYCLOAK_PUBLIC_URL"])
print("Frontend:", settings["FRONTEND_PUBLIC_URL"])
PY
