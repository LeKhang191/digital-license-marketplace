# Pre-order: early inventory preparation

The license coordinator can import manual/CSV/TXT stock for active products with a future publication timestamp and a saved pre-order plan. This does not turn on reservations or payment, publish the product, or create an order. Inactive drafts and scheduled products without a plan remain ineligible. Existing public products still use the previous import path. The coordinator's validated bearer token is forwarded to the narrow Catalog identity endpoint only when the public identity is absent; redirects are disabled. The staff list is paginated and never used by the public storefront.

Early stock is normal Available stock: it is not segregated or reserved for paid pre-orders. Public availability by a known product ID remains unchanged; the public product detail and ordering checks still enforce publication. Supplier/auto-import paths are unchanged. This patch does not change the allocation result, shortage refunds, delivery rescheduling, queue priorities, or notifications. Do not enable commercial pre-orders on the basis of this patch.

Local integration: `python3 scripts/test-preorder-early-inventory.py`. The test uses synthetic keys and hides its products afterward; it preserves stock/history.
