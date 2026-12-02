const assert = require('node:assert/strict');
const { escapeCsvCell, buildCsv, catalogSummary, licenseSummary, promotionSummary } = require(process.argv[2]);

assert.equal(escapeCsvCell('=CMD()'), "'=CMD()");
assert.equal(escapeCsvCell('+1+1'), "'+1+1");
assert.equal(escapeCsvCell('-100'), "'-100");
assert.equal(escapeCsvCell('@SUM(A1)'), "'@SUM(A1)");
assert.equal(escapeCsvCell('a,b'), '"a,b"');
assert.equal(escapeCsvCell('ok'), 'ok');
assert.equal(buildCsv(['A', 'B'], [['=1', 'x,y']]), 'A,B\n\'=1,"x,y"');

const now = Date.parse('2026-12-02T10:00:00Z');
const cat = catalogSummary([
  { id: '1', name: 'A', slug: 'a', description: '', category: 'Game', platform: 'Steam', price: 100, isActive: true, createdAtUtc: '', updatedAtUtc: '', publishAtUtc: '2026-12-03T00:00:00Z' },
  { id: '2', name: 'B', slug: 'b', description: '', category: 'Software', price: 200, isActive: false, createdAtUtc: '', updatedAtUtc: '', preorderPlan: { opensAtUtc: '2026-12-01T00:00:00Z', deliveryAtUtc: '2026-12-05T00:00:00Z', quantityLimit: 10, price: 180, reservationEnabled: true } },
], now);
assert.equal(cat.total, 2);
assert.equal(cat.published, 1);
assert.equal(cat.draft, 1);
assert.equal(cat.scheduled, 1);
assert.equal(cat.preorder, 1);
assert.equal(cat.byCategory.Game, 1);
assert.equal(cat.byPlatform.Steam, 1);

const lic = licenseSummary([
  { productId: '1', total: 10, available: 4, assigned: 4, reserved: 1, disabled: 1, availableKnownCostVnd: 200000, availableKnownCostKeys: 2 },
  { productId: '2', total: 2, available: 0, assigned: 2, disabled: 0, availableKnownCostVnd: 0, availableKnownCostKeys: 0 },
], 5);
assert.equal(lic.available, 4);
assert.equal(lic.unknownCostKeys, 2);
assert.equal(lic.costCoveragePct, 50);
assert.equal(lic.lowStock, 1);
assert.equal(lic.outOfStock, 1);
assert.equal(lic.disabledRatePct, 8.3);

const promo = promotionSummary([
  { state: 'DRAFT', quantityLimit: 10, voucherCode: null },
  { state: 'SCHEDULED', quantityLimit: null, voucherCode: 'SAVE10' },
  { state: 'STOPPED' },
]);
assert.equal(promo.total, 3);
assert.equal(promo.draft, 1);
assert.equal(promo.scheduled, 1);
assert.equal(promo.stopped, 1);
assert.equal(promo.flashSale, 1);
assert.equal(promo.voucher, 1);

console.log('PASS: 24 business metrics and CSV safety assertions');
