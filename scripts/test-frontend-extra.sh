#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../frontend"
# Node 24 supports requiring synchronous ESM and strips types; these files only import types.
node --experimental-strip-types tests/inventory-metrics.test.cjs "$PWD/src/pages/inventoryMetrics.ts"
node --experimental-strip-types tests/storefront-filters.test.cjs "$PWD/src/pages/storefrontFilters.ts"

node --experimental-strip-types tests/warranty.test.cjs "$PWD/src/pages/warranty.ts"

node --experimental-strip-types tests/license-policy.test.cjs "$PWD/src/pages/licensePolicy.ts"

node --experimental-strip-types tests/region-policy.test.cjs "$PWD/src/pages/regionPolicy.ts"

node --experimental-strip-types tests/preorder.test.cjs "$PWD/src/pages/preorder.ts"

node --experimental-strip-types tests/business-metrics.test.cjs "$PWD/src/pages/businessMetrics.ts"
