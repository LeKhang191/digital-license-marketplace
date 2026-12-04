#!/usr/bin/env python3
"""Read-only SMTP evidence. Never output credentials, recipients, message bodies, or raw logs."""
import argparse
import subprocess
import sys
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

def compose(*args):
    return subprocess.check_output(['docker', 'compose', *args], cwd=ROOT,
                                   text=True, stderr=subprocess.DEVNULL, timeout=30).strip()

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--order', type=uuid.UUID, help='Optional existing order ID, owned demo mailbox only')
    args = parser.parse_args()
    failed = blocked = 0
    def report(state, label):
        nonlocal failed, blocked
        failed += state == 'FAIL'
        blocked += state == 'BLOCKED'
        print(f'[{state}] {label}', flush=True)
    try:
        # Capture only the needed environment keys in memory. Never print their values.
        keys = ('Enabled', 'Host', 'Port', 'EnableSsl', 'Username', 'Password', 'FromEmail')
        cfg = {}
        for key in keys:
            cfg[key] = compose('exec', '-T', 'notification', 'sh', '-c',
                               'printenv "Smtp__$1" || true', 'sh', key)
        enabled = cfg['Enabled'].lower() == 'true'
        report('PASS' if enabled else 'BLOCKED', 'Notification SMTP enabled')
        complete = (all(cfg[k].strip() for k in ('Host', 'Username', 'Password', 'FromEmail'))
                    and cfg['EnableSsl'].lower() == 'true'
                    and cfg['Port'].isdigit() and 0 < int(cfg['Port']) <= 65535
                    and int(cfg['Port']) != 465)
        report('PASS' if complete else 'BLOCKED', 'STARTTLS SMTP settings complete (values withheld; implicit TLS/465 unsupported)')
        del cfg
        try:
            compose('exec', '-T', 'notification', 'test', '-f', '/tmp/notification-ready')
            report('PASS', 'Notification RabbitMQ consumer readiness marker')
        except subprocess.CalledProcessError:
            report('FAIL', 'Notification consumer readiness marker missing')
        where = (f'''WHERE "OrderId"='{args.order}'::uuid''' if args.order else '')
        query = f'''SELECT "Type", "Status", count(*), coalesce(sum("RetryCount"),0),
            count(*) FILTER (WHERE "SentAtUtc" >= now()-interval '24 hours')
            FROM notification_messages {where} GROUP BY 1,2 ORDER BY 1,2'''
        rows = compose('exec','-T','-e','PGOPTIONS=-c default_transaction_read_only=on',
                       'postgres','psql','-X','-U','app','-d','notification_db','-v','ON_ERROR_STOP=1','-At','-F','|','-c',query)
        print('TYPE | STATUS | COUNT | RETRIES | SENT_LAST_24H')
        sent = recent = pending = failures = 0
        allowed_types = {'COMPLETED','REFUNDED','REFUND_REJECTED','DELAYED'}
        allowed_status = {'PENDING','SENT','FAILED','SKIPPED'}
        for row in rows.splitlines():
            typ, status, count, retries, sent_today = row.split('|')
            if typ not in allowed_types or status not in allowed_status:
                report('FAIL', 'Unexpected notification type/status (redacted)')
                continue
            n, r, s = map(int,(count,retries,sent_today))
            print(f'{typ} | {status} | {n} | {r} | {s}')
            sent += n if status == 'SENT' else 0
            recent += s if status == 'SENT' else 0
            pending += n if status == 'PENDING' else 0
            failures += n if status == 'FAILED' else 0
        report('PASS' if sent else 'BLOCKED', 'Recorded SMTP acceptance' if sent else 'No SMTP SENT evidence in selected records')
        print(f'[INFO] Accepted={sent}; accepted last 24h={recent}; pending={pending}; failed={failures}')
        if failures:
            print('[REVIEW] FAILED rows exist; inspect privately before retrying. No automatic requeue or email sent by this script.')
        print('[MANUAL] Verify a fresh message in the controlled recipient inbox; SENT does not prove delivery.')
        print('[MANUAL] Keycloak SMTP is independent. In realm marketplace, use Realm settings > Email > Test connection with an owned mailbox; check inbox.')
    except (OSError, subprocess.SubprocessError, ValueError):
        report('FAIL', 'SMTP evidence collection failed (details suppressed)')
    print(f'SMTP AUDIT: {failed} FAIL | {blocked} BLOCKED')
    return 1 if failed else 2 if blocked else 0

if __name__ == '__main__':
    sys.exit(main())
