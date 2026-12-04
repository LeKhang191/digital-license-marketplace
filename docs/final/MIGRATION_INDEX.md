# Current migration and table index

Generated from source `[Migration]` attributes and the minimum domain table list. This is not live database evidence.

EF migrations must remain in history, including the historical Partner removal migrations. Support and Notification use SQL scripts.

## catalog_db — 17 EF migrations

- `20261123061604_InitialCreate`
- `20261127203000_AddGameMetadata`
- `20261130130000_AddSkuMetadata`
- `20261130140000_AddProductFamilies`
- `20261130150000_AddCheapSharkReference`
- `20261130160000_AddPricingRules`
- `20261130233000_AddWarrantyPolicy`
- `20261201040000_AddGameStoreUrl`
- `20261201050100_AddLicensePolicy`
- `20261201060000_AddGameDetails`
- `20261201070000_AddRegionPublication`
- `20261201080000_AddPreorderPlan`
- `20261201110000_AddPromotionDrafts`
- `20261201110100_AddPromotionRules`
- `20261201110200_AddPromotionLifecycle`
- `20261202110000_AddPromotionLimits`
- `20261202120000_AddWishlist`

## order_db — 19 EF migrations

- `20261123061608_InitialCreate`
- `20261125154611_AddTransactionalOutbox`
- `20261125171457_AddOrderFulfillment`
- `20261126035738_AddCustomerSupport`
- `20261126112537_AddOrderPaymentMethod`
- `20261126115518_AddRefundOperations`
- `20261126120000_AddVerifiedCustomerEmail`
- `20261127010000_RemoveLegacyCustomerSupport`
- `20261128062445_AddPartnerApiAndWebhooks`
- `20261130120000_RemovePartnerApi`
- `20261130233100_AddWarrantySnapshot`
- `20261201040100_AddStoreUrlSnapshot`
- `20261201050200_AddLicensePolicySnapshot`
- `20261201070100_AddRegionSnapshot`
- `20261201090000_AddPreorderReservation`
- `20261201100000_AddPreorderDeliveryHistory`
- `20261202100000_AddPromotionSnapshot`
- `20261202110100_AddPromotionHolds`
- `20261202110200_AddTaxSnapshot`

## license_db — 14 EF migrations

- `20261125131914_InitialCreate`
- `20261125164625_AddLicenseAllocation`
- `20261126041503_AddLicenseReplacement`
- `20261126105632_AddLicenseRevealTracking`
- `20261126114323_AddLicenseRefundGuard`
- `20261127193000_AddKinguinMockOrders`
- `20261127200000_AddKinguinMockWorkflow`
- `20261128090000_AddLicenseImportBatches`
- `20261128100000_AddSuppliers`
- `20261128110000_AddSupplierApiConfiguration`
- `20261130230000_AddInventoryMovements`
- `20261201040200_AddLicenseSerial`
- `20261201050000_AddManagedActivation`
- `20261201100001_AddPreorderCancelGuard`

## payment_db — 7 EF migrations

- `20261126073729_InitialCreate`
- `20261126081200_EnforceUniqueProviderTransaction`
- `20261126110212_AddWalletLedger`
- `20261126112550_AddPaymentMethod`
- `20261128062442_AddPartnerWalletTopups`
- `20261128143000_AddCustomerWalletTopUps`
- `20261130120001_RemovePartnerWalletTopups`

## SQL migrations

- `infra/postgres/support.sql`
- `infra/postgres/notification.sql`

## Minimum required tables by owning database

| DB | Tables |
|---|---|
| catalog_db | `products`, `product_families`, `product_price_history`, `product_catalog_history`, `promotion_drafts`, `promotion_draft_history`, `wishlist_items`, `wishlist_alerts` |
| order_db | `orders`, `order_items`, `refund_operations`, `fulfillment_results`, `outbox_messages`, `preorder_delivery_history`, `promotion_holds` |
| license_db | `license_keys`, `license_import_batches`, `suppliers`, `supplier_api_configurations`, `supplier_product_mappings`, `license_replacements`, `license_refund_guards`, `allocation_results`, `kinguin_mock_orders`, `inventory_history_start`, `inventory_movements`, `managed_activations` |
| payment_db | `payments`, `refunds`, `wallets`, `wallet_transactions`, `wallet_topups`, `outbox_messages` |
| support_db | `support_tickets`, `support_messages`, `support_external_links` |
| notification_db | `notification_messages` |

Run `python3 scripts/final-docs.py --audit` on local demo for read-only existence and migration history verification; this is not a full schema/type/FK audit.
