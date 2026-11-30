# Inventory movements and gross margin

The SQL migration records successful key inserts and status changes in the same database transaction. Duplicate imports do not create movements. Refund returns retain the previous order ID in the history, even when it is cleared from the key. Replacements generate a disable and an assignment; the existing replacement history identifies the pair. The history is prospective, not a reconstruction of old transactions. No plaintext, ciphertext, fingerprint, or customer data is returned in the movement API.

Transaction auditors see per-order revenue after full refunds, consumed key cost (assignments minus returned keys), and gross margin. Disclosed defective keys remain a cost; replacement keys add cost. Prices use the original order total, not current catalog prices. Orders created before migration, unfinished orders, missing key cost, and unavailable cost service do not receive an invented margin. This is gross margin before tax, payment fees, and operating expenses, not accounting net profit. The view is per order, not a period financial report. Demo transactions are included in local audit data. Service reads are not a distributed snapshot; refresh after an in-progress refund finishes.

Run `scripts/test-inventory-movements.py` only against the local demo stack. It creates synthetic suppliers, products, keys, wallet credits and orders. Existing advanced replacement and refund integration tests remain in the regression. Do not use the demo fixtures in production.

The migration intentionally uses SQL-owned tables, not EF entities, so the EF entity snapshot is unchanged. Rollback drops the new audit history; take a backup before rollback.
