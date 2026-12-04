const assert = require('node:assert/strict');
const { escapeCsvCell, buildCsv, catalogSummary, licenseSummary, promotionSummary, transactionDateBounds } = require(process.argv[2]);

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
assert.equal(cat.published, 0);
assert.equal(cat.draft, 1);
assert.equal(cat.scheduled, 1);
assert.equal(cat.preorder, 0);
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

assert.equal(escapeCsvCell(-100), "-100");
assert.equal(escapeCsvCell("  =1"), "'  =1");
assert.equal(escapeCsvCell("\n=1"), "\"'\n=1\"");
assert.equal(escapeCsvCell("\ufeff@SUM(A1)"), "'\ufeff@SUM(A1)");
const base = { id: 'test', name: 'Test', category: 'Game', isActive: true, price: 100 };
const future = { ...base, publishAtUtc: '2026-12-03T00:00:00Z' };
const plan = { opensAtUtc: '2026-12-01T00:00:00Z', deliveryAtUtc: '2026-12-05T00:00:00Z', reservationEnabled: true };
const states = catalogSummary([base, {...future, preorderPlan: plan}, {...future, isActive: false, preorderPlan: plan}], now);
assert.deepEqual([states.published, states.draft, states.scheduled, states.preorder], [1,1,1,1]);
assert.deepEqual(transactionDateBounds('2026-12-02','2026-12-02'), {from:'2026-12-01T17:00:00.000Z',toExclusive:'2026-12-02T17:00:00.000Z'});
assert.equal(transactionDateBounds('', '2026-12-31').toExclusive, '2026-12-31T17:00:00.000Z');
assert.throws(() => transactionDateBounds('2026-12-03','2026-12-02'));
console.log('PASS: 32 business metrics, date range and CSV safety assertions');

(async () => {
  const { collectExportRows } = require(process.argv[2]);
  const items = [{id:'a'}, {id:'b'}, {id:'c'}];
  assert.deepEqual(await collectExportRows(async p => ({items:items.slice((p-1)*2,p*2),total:3}),2),items);
  assert.deepEqual(await collectExportRows(async () => ({items:[],total:0}),2),[]);
  await assert.rejects(collectExportRows(async p => ({items:p===1?items.slice(0,2):[items[0]],total:3}),2));
  await assert.rejects(collectExportRows(async () => ({items:[],total:3}),2));
  await assert.rejects(collectExportRows(async p => ({items:items.slice((p-1)*2,p*2),total:p===1?3:4}),2));
  console.log('PASS: 5 full CSV pagination assertions');
})().catch(e => { console.error(e); process.exitCode=1; });
