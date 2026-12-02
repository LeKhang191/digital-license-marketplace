# License lifecycle and activation policy (Phase 4.1)

## External keys vs local simulation

DLM resells third-party game keys. `license_keys.Status` is inventory/assignment status, not proof of activation on a publisher's account or device. An external license always reports `activationStatus=UNKNOWN`, with null actual redeem/activation/device counts until a genuine publisher verification integration exists. Clicking a link, revealing a key or paying an order does not change these counts. A serial is an identifier, not an authorization credential.

Catalog Manager may declare known commercial terms per variant: license type, activation model, redeem/activation/device limits, device transfer and account transfer policy. Unspecified terms remain unknown. Catalog policy is not a verified activation record. Catalog policy is snapshotted into each OrderItem at order creation and returned to its owner with the purchased license. Legacy orders stay unknown instead of inheriting today's policy. License Coordinator's current catalog reference is not the purchased policy.

`LicensePolicyJson` is stored in Catalog and Order as nullable serialized policy. A request omitting `licensePolicy` preserves it on unchanged variant identity; `{}` clears its terms. A variant identity change clears old policy unless a new policy is explicitly supplied. No new infrastructure or dependency is required.

## Mock managed activation

**Never enable the mock mode on a live store.** The feature is disabled by default (`DLM_ACTIVATION_MOCK_ENABLED=false`). The synthetic product must have a slug beginning `activation-demo-`, and the key must begin `DEMO-ACTIVATION-`. An assigned, already revealed synthetic key and a License Coordinator are required to initialize the simulation. The import endpoint requires all keys in the reserved demo batch to match that prefix, forbids real supplier/cost metadata and tags the batch `ACTIVATION_MOCK`. When demo mode is off, those available keys are excluded from availability, allocation and replacement. External keys cannot be enrolled. Unconfigured demo keys are labeled `MOCK_UNCONFIGURED`, never real publisher licenses. The simulator cannot activate, revoke, manage or transfer real game licenses. Its device IDs are random identifiers, not real hardware fingerprints, and names are user-supplied labels.

A `managed_activations` row holds the owner/order reference, setup actor, configured limits, optional simulated expiration, persistent `ActivationCount` and event history. The history is bounded by the total successful activations (max 100) and their deactivations. Device state and `ActiveDeviceCount` are derived from the events; a license that is expired or revoked cannot grant a valid simulated right, even if its recorded device associations remain. Inventory disable yields `REVOKED` only for the DLM mock, not for third-party licenses.

- The first successful simulated activation also represents the simulated redeem (0 or 1). Subsequent activations increment `ActivationCount` but not `RedeemCount`.
- Deactivating does not restore the total activation budget. Previously used devices can be reactivated if limits permit.
- Transfer atomically deactivates the previous device and activates the new one; it consumes one activation. Failed transfer leaves the old device active. If transfers are disabled, the license cannot be moved to a new device by deactivation/re-activation: the number of distinct registered devices is limited to `DeviceLimit`.
- `ACTIVE`, `INACTIVE`, `EXPIRED`, and `REVOKED` are computed from simulation data. The simulated term begins at setup, not at real publisher redemption. Expiry blocks new activation/transfer but allows deactivation.
- Mutations use the existing transaction-scoped order advisory lock and the license row lock (same order as refund/replacement). Ownership and completed order are checked on every customer operation, including reads; refund guards and inventory assignment are checked under lock. Repeating a successful request ID with the exact same payload does not consume another activation; reusing the ID for different inputs is rejected. An unsuccessful request may be retried after correcting the conditions.
- No key or key ciphertext is returned by activation endpoints. Staff setup decrypts only to check the reserved fixture prefix and does not return the decrypted key. Neither public serial nor device ID grants access.

### Routes through existing gateway

| Method | Endpoint | Role |
|---|---|---|
| GET | `/api/licenses/me/{id}/activation` | Customer, owner only |
| POST | `/api/licenses/me/{id}/activation` | Customer, owner only, explicit local mock |
| GET | `/api/licenses/{id}/activation` | License Coordinator |
| POST | `/api/licenses/{id}/activation/mock` | License Coordinator, explicit local mock |

Example setup: `{"activationLimit":5,"deviceLimit":2,"allowTransfer":true,"validityDays":null}`. Customer mutation requires a unique `requestId`, `action` (`ACTIVATE`, `DEACTIVATE`, `TRANSFER`), `deviceId`, `deviceName` for activation/transfer, and `previousDeviceId` for transfer. UUIDs are required; a device identifier is never a credential.

## Local demo and tests

1. Apply migrations before rebuilding Catalog, Order and License Vault.
2. In the local demo only, run `DLM_ACTIVATION_MOCK_ENABLED=true docker compose up -d --no-deps --force-recreate license-vault` after building the patched image.
3. Run `DLM_TEST_PASSWORD=123 python3 scripts/test-activation.py` (local synthetic transactions only). Test products are hidden at cleanup; transaction and audit data are retained. The suite includes an expiry test that changes only a synthetic fixture's expiration in local PostgreSQL. `test-all.sh` runs this suite when mock mode is enabled; otherwise it explicitly skips it.
4. For a manual demonstration, create a demo product with slug `activation-demo-manual`, import an isolated TXT file containing a made-up key such as `DEMO-ACTIVATION-MANUAL-001`, purchase in the local demo, reveal the key, then as License Coordinator look up the serial and configure mock limits. As the owning Customer, open License của tôi > Thông tin kích hoạt to activate, deactivate and transfer simulated devices. Hide the demo product after presenting.
5. Disable mock mode afterward: `DLM_ACTIVATION_MOCK_ENABLED=false docker compose up -d --no-deps --force-recreate license-vault`. Existing mock history remains labeled as simulation, but mutation endpoints are disabled. Do not distribute synthetic keys as real products.

The actual publisher activation/verification integration is deliberately not implemented. Product type/region/pre-order, remaining catalog functions and production monitoring are separate roadmap groups.
