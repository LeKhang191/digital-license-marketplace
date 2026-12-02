# Phase 4.1 — foundation (partial implementation)

This patch is a first migration group within Phase 4, not completion of Phase 4.1. No intermediate project commit is required.

Implemented for local verification:
- Stable random `DLM-` serials, independent of activation keys and internal IDs. PostgreSQL 16 generates them for existing rows and both raw SQL and EF import paths; unique index. Exact staff-only lookup; owner-only list returns serial after existing order and refund guards. Serial never authenticates a request.
- Catalog official product links with HTTPS host/path validation by platform. Steam fallback uses a positive Steam app ID from Steam metadata only. No URL is synthesized from an IGDB ID. A manually configured URL must be verified by the catalog manager against the actual variant. No remote HTTP fetch is performed by the validator. A legacy order's link remains unknown; new orders snapshot the link, including after catalog edits or replacement. Catalog links are not guarantees that a remote page is reachable.
- Customer activation instructions and static official redeem links for supported platforms, Steam client deep link with manual fallback, no key in any URL. Existing reveal/refund protection retained. Payment page directs customer to owned licenses; no claim of confirmed email delivery or activation.
- Button-based variant selection using existing anonymous stock batch API; unavailable variants disabled, stock failure blocks purchase rather than claiming sold out. Server checkout retains authority over quantity and inventory. No reservation is implied by display. Pre-order is not yet supported by this UI.

Remaining in Phase 4.1: expanded catalog metadata, separate system/launcher, DLC/bundle relationships, clone/bulk editing/drafts/scheduling, country allow/deny policy and checkout enforcement, license activation model/status/count and isolated managed mock with concurrency and device transfer, pre-order lifecycle, warranty eligibility/history, fuller activation links and post-purchase UI. No production issuer activation data is fabricated. No new dependencies, services, or roles in this patch.

Local verification: apply on Phase 3 baseline, back up catalog_db/order_db/license_db, migrate with existing migration script, rebuild catalog/order/license-vault, run test-license-serial.py, test-warranty.py, test-frontend-extra.sh and frontend build. Run full regression at end of Phase 4. Do not use demo tests against production. External links and Steam deep link require manual verification on supported platforms.
