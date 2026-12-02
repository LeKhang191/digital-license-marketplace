# Pre-order planning (foundation only)
Catalog managers may save or clear a proposed opening time, delivery time, quantity limit and price. Times are persisted in UTC. Legacy updates preserve the plan; clone UI clears it. Public product responses hide the plan. Catalog audit records changes.
The plan is not a preorder offer by default. The opt-in local reservation and wallet delivery stages are described in `PREORDER_RESERVATIONS.md`. Do not advertise real preorder sales until the remaining workflows and full tests are complete.
Local test: `DLM_TEST_PASSWORD=123 python3 scripts/test-preorder-plan.py` after migration and rebuild.
