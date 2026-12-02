# Activation country and scheduled publication

Catalog Manager records an explicit allow or deny list of ISO 3166-1 alpha-2 countries and a non-secret source describing publisher/supplier evidence. UNKNOWN does not assert worldwide availability. The server does not infer country from IP or marketing region. A checkout uses one customer-declared activation country for all items; explicit policies reject missing or prohibited countries, while old clients can still omit country for UNKNOWN products. No claim of actual physical location or provider-side verification is made. Do not put credentials or private supplier data into the public source field.

Order creation checks every product before creating an order and stores the country and policy on each order item. PayAsync checks the current policy again before initiating a new payment, after recovering any committed wallet payment. Existing orders retain original snapshots. A VNPay session already issued before a catalog edit is not revoked by this feature; payment callback/reconciliation policy is outside this patch. Unknown policies are not a guarantee of activation.

Publication is query-time, with IsActive AND (PublishAtUtc is null OR PublishAtUtc <= current UTC). Manager list and authenticated preview bypass visibility. A hidden product remains hidden after its date; clear the schedule explicitly to publish immediately when active. Existing records remain unchanged. Clones are inactive and clear the schedule. This is scheduled publication, not preorder: the current stock import uses public Catalog lookup, so scheduled products cannot be newly stocked through that lookup before publication. Preorder/advance stock preparation is a separate roadmap item.

The existing catalog audit trigger records policy and publication updates. Policy fields are per sellable product. Changing platform/region/edition clears old policy unless a replacement is provided. No worker or new runtime dependency is required.

Local verification: scripts/test-region.py; scripts/test-frontend-extra.sh. Synthetic fixtures only. Migrate Catalog and Order databases before rebuilding both services.
