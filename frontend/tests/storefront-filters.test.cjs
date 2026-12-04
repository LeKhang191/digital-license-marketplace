// Run from frontend after npm ci:
// npx --no-install tsc src/pages/storefrontFilters.ts --outDir /tmp/dlm-storefront-tests --module commonjs --target es2022 --skipLibCheck && node tests/storefront-filters.test.cjs /tmp/dlm-storefront-tests/pages/storefrontFilters.js
const assert = require('node:assert/strict');
const { filterProducts, pageNumbers, readPrice, PAGE_SIZE, gameGenres, metadataCompleteness, discountPercent, storefrontSections, relatedProducts } = require(process.argv[2]);
const products = Array.from({length: 59}, (_, i) => ({
  id: String(i), name: `Game ${String(i).padStart(2, '0')}`, description: 'Demo',
  category: i === 0 ? 'Software' : 'Game', price: (59-i)*1000,
  isActive: true, createdAtUtc: new Date(Date.UTC(2026, 0, i+1)).toISOString(),
  steam: {genres: [i%2 ? 'Action' : 'Strategy']}
}));
const f = (overrides = {}) => filterProducts(products, {search:'',category:'',genre:'',sort:'default',...overrides});
assert.equal(f().length,59);
assert.equal(f({sort:'price-asc'})[0].id,'58');
assert.equal(f({sort:'price-desc'})[0].id,'0');
assert.equal(f({sort:'name-asc'})[0].id,'0');
assert.equal(f({sort:'name-desc'})[0].id,'58');
assert.equal(f({sort:'newest'})[0].id,'58');
assert.equal(f({category:'Software'}).length,1);
assert.equal(f({genre:'action'}).length,29);
assert.deepEqual(f({min:1000,max:3000}).map(p=>p.price),[3000,2000,1000]);
assert.equal(f({search:'GAME 58'}).length,1);
assert.equal(f({category:'Game',genre:'Action',min:1000,max:3000}).length,1);
assert.equal(f().slice(PAGE_SIZE*4).length,11);
assert.deepEqual(pageNumbers(1,5),[1,2,3,'gap-5',5]);
assert.deepEqual(pageNumbers(3,5),[1,2,3,4,5]);
assert.deepEqual(pageNumbers(1,1),[1]);
assert.equal(readPrice('0'),0);
assert.equal(readPrice('-5'),undefined);
assert.equal(readPrice('Infinity'),undefined);
assert.equal(readPrice(''),undefined);
products[0].isActive=false;
assert.equal(f().length,58);
const metadata = {...products[1], gameDetails:{system:'PC',productType:'Base Game',genres:'Adventure, RPG; RPG',developer:'Demo',publisher:'Demo',releaseDate:'2026-12-01',languages:'English',features:'Co-op'}};
assert.deepEqual(gameGenres(metadata),['Adventure','RPG']);
assert.deepEqual(gameGenres(products[1]),['Action']);
assert.equal(filterProducts([metadata],{search:'',category:'',genre:'RPG',sort:'default'}).length,1);
assert.equal(filterProducts([metadata],{search:'',category:'',genre:'Action',sort:'default'}).length,0);
assert.equal(metadataCompleteness(metadata),8);
assert.equal(metadataCompleteness(products[1]),1);

const promoLow = {...products[1], id:'p1', platform:'Steam', region:'Global', edition:'Standard', price:80000, promotion:{basePrice:100000,finalPrice:80000}, gameDetails:{system:'PC',productType:'DLC',genres:'Action'}};
const promoHigh = {...products[2], id:'p2', platform:'PlayStation Store', region:'VN', edition:'Deluxe', price:50000, promotion:{basePrice:100000,finalPrice:50000,quantityLimit:5}, gameDetails:{system:'PlayStation',productType:'Base Game',genres:'Action'}};
assert.equal(discountPercent(promoLow),20);
assert.equal(discountPercent(promoHigh),50);
assert.equal(discountPercent(products[1]),0);
assert.deepEqual(filterProducts([promoLow,promoHigh],{search:'',category:'',genre:'',sort:'discount',stockMap:{p1:3,p2:0}}).map(p=>p.id),['p1','p2']);
assert.deepEqual(filterProducts([promoLow,promoHigh],{search:'',category:'',genre:'',sort:'discount',stockMap:{p1:3,p2:2}}).map(p=>p.id),['p2','p1']);
assert.equal(filterProducts([promoLow,promoHigh],{search:'',category:'',genre:'',sort:'default',system:'PC',platform:'Steam',edition:'Standard',region:'Global',type:'DLC'}).length,1);
assert.equal(filterProducts([promoLow,promoHigh],{search:'',category:'',genre:'',sort:'default',inStockOnly:true,stockMap:{p1:3,p2:0}}).length,1);
const secs = storefrontSections([promoLow,promoHigh],{p1:3,p2:2});
assert.equal(secs.flashSale.length,1);
assert.equal(secs.deals.length,2);
assert.equal(secs.dlc.length,1);
assert.equal(secs.preorders.length,0);
assert.equal(relatedProducts(promoLow,[promoLow,promoHigh]).map(p=>p.id)[0],'p2');

const dateNow = Date.parse('2026-12-02T10:00:00Z');
const recent = (id, date) => ({...metadata, id, gameDetails:{...metadata.gameDetails, releaseDate:date}});
const releases = storefrontSections([recent('recent','2026-12-01'), recent('future','2026-12-03'), recent('old','2025-12-01'), recent('unknown',''), recent('invalid','not a date'), recent('year','2026'), {...recent('steam',''),steam:{releaseDate:'1 Dec, 2026'}}], {}, dateNow);
assert.deepEqual(releases.newReleases.map(p=>p.id), ['recent','steam']);
assert.equal(filterProducts([promoLow],{search:'',category:'',genre:'',sort:'default',inStockOnly:true}).length,0);
console.log('PASS: 40 storefront filter, metadata and pagination assertions');
