#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../frontend"
# Node 24 supports requiring synchronous ESM and strips types; these files only import types.
node --experimental-strip-types tests/inventory-metrics.test.cjs "$PWD/src/pages/inventoryMetrics.ts"
node --experimental-strip-types tests/storefront-filters.test.cjs "$PWD/src/pages/storefrontFilters.ts"

node --experimental-strip-types tests/warranty.test.cjs "$PWD/src/pages/warranty.ts"
