#!/usr/bin/env python3
"""E2E test for multi-item cart checkout using Marketplace Wallet."""
from test_local import require_local, account_password
import base64
import importlib.util
import json
import time
from decimal import Decimal
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    "allocation",
    Path(__file__).with_name("test-license-allocation.py"),
)
t = importlib.util.module_from_spec(spec)
spec.loader.exec_module(t)

check = t.check
wallet_spec = importlib.util.spec_from_file_location(
    "wallet_payment", Path(__file__).with_name("test-wallet-payment.py")
)
w = importlib.util.module_from_spec(wallet_spec)
wallet_spec.loader.exec_module(w)


def subject(token: str) -> str:
    part = token.split(".")[1]
    part += "=" * (-len(part) % 4)
    return json.loads(base64.urlsafe_b64decode(part))["sub"]


def main():
    require_local()
    t.MANAGER = t.login("catalog_manager")
    t.COORDINATOR = t.login("license_coordinator")
    customer = t.login("test-user1")
    cid = subject(customer)

    p1 = t.create_product("cart-1", 1)
    p2 = t.create_product("cart-2", 2)

    w.seed_wallet(cid, 500000)
    before = Decimal(str(t.request("GET", "/wallet/me", customer)["balance"]))

    order = t.request(
        "POST",
        "/orders",
        customer,
        {
            "paymentMethod": "WALLET",
            "items": [
                {"productId": p1, "quantity": 1},
                {"productId": p2, "quantity": 2},
            ],
        },
    )
    check("Multi-item order created", order["status"] == "PENDING" and len(order["items"]) == 3)
    check("Total amount matches sum of items", Decimal(str(order["totalAmount"])) == Decimal("300000"))

    t.request("POST", f"/orders/{order['id']}/pay", customer)

    final = None
    for _ in range(30):
        cur = t.request("GET", f"/orders/{order['id']}", customer)
        if cur["status"] in ("COMPLETED", "REFUNDED", "CANCELED"):
            final = cur
            break
        time.sleep(0.5)

    check("Multi-item wallet order completed", final is not None and final["status"] == "COMPLETED")
    after = Decimal(str(t.request("GET", "/wallet/me", customer)["balance"]))
    check("Wallet deducted exact 300000 VND", before - after == Decimal("300000"))

    licenses = t.request("GET", f"/licenses/me?orderId={order['id']}", customer)
    check("Delivered 3 licenses for multi-item order", len(licenses) == 3)
    check("Wallet ledger matches balance", w.ledger_consistent(cid))
    print(f"PASS: {t.PASSED} | FAIL: {t.FAILED}")
    raise SystemExit(1 if t.FAILED else 0)


if __name__ == "__main__":
    main()
