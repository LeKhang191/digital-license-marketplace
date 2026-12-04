# Phase 5 — Review fixes checkpoint

Baseline: `dlm-source(2).zip`. No new technology/dependency/schema migration.

## Implemented (runtime verification pending)
- BUG-01: publication states mutually exclusive; inactive products excluded from open preorder count. Preorder count indicates time window, not remaining quota.
- BUG-02: server aggregate campaign summary, independent of pagination; counts scheduled, in-window, ended, stopped, drafts. In-window is not proof pricing feature enabled.
- BUG-03: process counters after commit for Wallet/VNPay success, refund, import batch, assigned order and promotion hold. Not durable financial reporting; hold creation is not a paid redemption. Scrape and idempotent retry evidence still needed.
- BUG-04: Cart verifies price and stock together, blocks checkout on incomplete/error or stale request, offers retry. Cached subtotal explicitly unconfirmed. Backend checkout validation retained. Browser race/error tests pending.
- BUG-05: recent releases use release metadata, 90-day window, no created-date fallback; future and unknown excluded. Date format/locale and browser tests pending.
- BUG-06: related-product candidates span up to five pages (60 products); not global search or a guarantee of stock ranking.
- BUG-07: browser-local wishlist isolated by authenticated subject and guest; legacy unowned local key not adopted; backend sync/list/notification still pending.
- BUG-08/09: export explicitly current page; voucher code omitted from CSV. Full filtered export remains pending.
- BUG-10/11: Vietnam calendar (UTC+7) and exclusive next-day bound; old `to` API preserved, cannot combine with `toExclusive`. Display timezone matches filter.
- CSV: formula prefixes after whitespace/control characters protected, numeric negatives retain numeric representation.
- Audit: malformed promotion snapshot reported unknown instead of zero. No multiplication by quantity because each item is a single key. Integration assertions added for multi-key discount and date bounds.

## Tests
- Frontend helper assertions: 146 reported PASS (existing 136 + 10). No browser E2E or .NET runtime in the editing environment.
- `scripts/test-phase5-fix.sh`: local demo only, runs existing promotion full suite including payment rebuild, new audit assertions and 21-draft summary integration, optional monitoring smoke. Synthetic data retained in demo DB; trial flags reset by existing suite. Monitoring smoke does not establish business counter idempotency.
- Run `bash -o pipefail -c 'bash scripts/test-phase5-fix.sh 2>&1 | tee phase5-fix.txt'`.

## Remaining before Phase 5 sign-off
- Browser checkout, wishlist, recommendations and lazy loading; release formats and live flag checks; complete regression including preorder and activation mock, concurrent allocation, Jira, Kinguin, CheapShark and external sandbox when available.
- Best Seller from real sales, server wishlist + notifications, collections, verified reviews, gifting and loyalty (low priority, not removed from roadmap).
- Full filtered exports, period/campaign revenue and voucher usage, supplier defect rate, stock movement reports, cost coverage; actual business metrics scrape/idempotency; backup restore, installer/Codespaces, security and deployment documentation.
- Prior Phase 4 limitations remain. No production readiness claim; no Phase 5 commit until validated.
