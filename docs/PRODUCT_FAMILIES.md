# Product families (Phase 1B)

`product_families` owns shared group identity; `products` remains the sellable variant table. Existing IDs are unchanged for orders, inventory, supplier mappings and events. Each standalone variant receives its own parent. `FamilyCode` remains a compatibility mirror on variants for existing clients; regrouping is transactional and uses the unique parent code. Common descriptive metadata is still stored per variant to avoid silently overwriting differences in existing products. Empty parents are retained deliberately to avoid races with concurrent creation. Shared metadata editing and a grouped storefront are future work.

Pricing integration should target the sellable variant ID, not the parent ID.
