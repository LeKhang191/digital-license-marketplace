#!/usr/bin/env python3
"""Read-only Jira/notification checks on deployment host. Never print credentials or email addresses."""
import base64
import json
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError

ROOT = Path(__file__).resolve().parents[1]
errors = blocked = 0

def run(*args):
    return subprocess.check_output(['docker', 'compose', *args], cwd=ROOT, stderr=subprocess.DEVNULL, timeout=30, text=True)

def report(status, label):
    global errors, blocked
    errors += status == 'FAIL'
    blocked += status == 'BLOCKED'
    print(f'[{status}] {label}', flush=True)

def settings(service, names):
    # Read only selected settings; never print raw env or use secrets in command arguments.
    raw = run('exec', '-T', service, 'printenv')
    values = dict(line.split('=', 1) for line in raw.splitlines() if '=' in line)
    return {k: values.get(k, '') for k in names}

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

opener = build_opener(NoRedirect())

def jira():
    names = ['Enabled', 'BaseUrl', 'Email', 'ApiToken', 'ServiceDeskId', 'RequestTypeId', 'WebhookSecret']
    env = settings('support', ['Jira__'+n for n in names])
    j = {n: env['Jira__'+n] for n in names}
    enabled = j['Enabled'].lower() == 'true'
    report('PASS' if enabled else 'BLOCKED', 'Jira enabled')
    u = urlsplit(j['BaseUrl'])
    valid = (u.scheme == 'https' and bool(u.hostname) and u.hostname.endswith('.atlassian.net')
             and u.port in (None,443) and not u.username and not u.password and u.path in ('','/')
             and not u.query and not u.fragment and all(j[n].strip() for n in ['Email','ApiToken'])
             and all(j[n].isdigit() and int(j[n])>0 for n in ['ServiceDeskId','RequestTypeId']))
    report('PASS' if valid else 'BLOCKED', 'Jira REST configuration complete')
    report('PASS' if len(j['WebhookSecret']) >= 32 else 'BLOCKED', 'Jira webhook secret length >= 32')
    if enabled and valid:
        path = f'/rest/servicedeskapi/servicedesk/{j["ServiceDeskId"]}/requesttype/{j["RequestTypeId"]}'
        auth = base64.b64encode((j['Email']+':'+j['ApiToken']).encode()).decode()
        try:
            with opener.open(Request(j['BaseUrl'].rstrip('/')+path,headers={'Authorization':'Basic '+auth,'Accept':'application/json'}),timeout=15) as r:
                data=json.load(r)
            report('PASS' if str(data.get('id')) == j['RequestTypeId'] else 'FAIL', 'Jira authenticated GET request type (deployment host)')
        except HTTPError as e:
            report('FAIL', f'Jira authenticated GET HTTP {e.code}')
        except (OSError,ValueError):
            report('FAIL', 'Jira authenticated GET network/JSON error')
    # Invalid secret must never mutate an existing ticket. Use a deliberately absent secret.
    if enabled and len(j['WebhookSecret']) >= 32:
        try:
            with opener.open(Request('http://127.0.0.1:8000/api/support/webhooks/jira',data=b'{"issueId":"0"}',headers={'Content-Type':'application/json'}),timeout=10) as r:
                code=r.status
        except HTTPError as e: code=e.code
        except OSError: code=0
        report('PASS' if code==401 else 'FAIL', f'Jira webhook without secret HTTP {code} (expected 401)')
    print('Jira create/escalate and positive webhook sync: verify live using a dedicated TEST ticket; GET alone is not E2E.')

def notification():
    keys=['Enabled','Host','Port','EnableSsl','Username','Password','FromEmail']
    env=settings('notification',['Smtp__'+k for k in keys])
    s={k:env['Smtp__'+k] for k in keys}
    enabled=s['Enabled'].lower()=='true'
    report('PASS' if enabled else 'BLOCKED','SMTP enabled')
    complete=(all(s[k].strip() for k in ['Host','Username','Password','FromEmail']) and s['EnableSsl'].lower()=='true' and s['Port'].isdigit() and 0<int(s['Port'])<=65535)
    report('PASS' if complete else 'BLOCKED','SMTP configuration complete (values withheld)')
    try:
        run('exec','-T','notification','test','-f','/tmp/notification-ready')
        report('PASS','Notification RabbitMQ consumer ready')
    except subprocess.SubprocessError:
        report('FAIL','Notification RabbitMQ consumer not ready')
    print('SENT = accepted by SMTP server, not proof of inbox receipt; SKIPPED is expected for unverified email or disabled SMTP.')

for fn in [jira, notification]:
    try: fn()
    except (subprocess.SubprocessError, OSError, ValueError): report('FAIL',fn.__name__+' configuration or Docker access error')
for mode in ['jira','notifications','recent']:
    try:
        subprocess.run(['bash',str(ROOT/'scripts/demo-db.sh'),mode],cwd=ROOT,check=True,timeout=60)
    except (subprocess.SubprocessError,OSError): report('FAIL',mode+' database query failed')
print(f'INTEGRATION AUDIT: {errors} FAIL; {blocked} BLOCKED. Live ticket and email receipt checks remain separate.')
sys.exit(1 if errors else 2 if blocked else 0)
