#!/usr/bin/env python3
"""Demo-only API tests. Creates four generic support tickets; no order/refund/key writes."""
import argparse
import importlib.util
import uuid
from pathlib import Path
from urllib.error import HTTPError

spec = importlib.util.spec_from_file_location("allocation", Path(__file__).with_name("test-license-allocation.py"))
t = importlib.util.module_from_spec(spec)
spec.loader.exec_module(t)
BASE = "/support/tickets"
EXPECTED = {"KEY_OTHER": "license_coordinator", "PAYMENT_OTHER": "transaction_auditor", "CATALOG_OTHER": "catalog_manager", "OTHER": "transaction_auditor"}

def call(method, path, token=None, data=None):
    try:
        body = t.request(method, path, token, data)
        return (201 if method == "POST" and path == BASE else 200), body
    except HTTPError as exc:
        return exc.code, None

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--demo", action="store_true", help="Confirm test environment; creates four demo tickets")
    args = parser.parse_args()
    if not args.demo:
        parser.error("--demo required; never run against production")
    run = uuid.uuid4().hex[:8]
    counts = [0, 0]
    def check(label, ok):
        counts[0 if ok else 1] += 1
        print("[PASS]" if ok else "[FAIL]", label)
    status, cats = call("GET", BASE + "/categories")
    meta = {c["code"]: c for c in cats or []}
    check("category endpoint", status == 200)
    for code, role in EXPECTED.items():
        cat = meta.get(code, {})
        check(f"{code}: category metadata", cat.get("assignedRole") == role and cat.get("requiresOrder") is False and cat.get("requiresLicense") is False and cat.get("refundMode") == "NONE")
    if counts[1]:
        return 1
    customer = t.login("test-user1")
    other = t.login("test-user2")
    for code, role in EXPECTED.items():
        payload = {"category": code, "subject": f"DEMO topics {run} {code}", "description": "Demo test of free-text support topic.", "orderId": None, "licenseId": None}
        status, _ = call("POST", BASE, customer, {**payload, "description": " "})
        check(f"{code}: blank description rejected", status == 400)
        status, ticket = call("POST", BASE, customer, payload)
        ok = status == 201 and ticket and ticket.get("category") == code and ticket.get("assignedRole") == role and ticket.get("status") == "OPEN"
        check(f"{code}: create & route", bool(ok))
        if ok:
            path = BASE + "/" + ticket["id"]
            check(f"{code}: owner access", call("GET", path, customer)[0] == 200)
            check(f"{code}: foreign owner blocked", call("GET", path, other)[0] == 404)
    print(f"SUMMARY: {counts[0]} PASS; {counts[1]} FAIL")
    return int(counts[1] > 0)

if __name__ == "__main__":
    raise SystemExit(main())
