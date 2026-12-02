const assert = require('node:assert/strict');
const {COUNTRY_CODES, countryName, regionLabel, toLocalInput}=require(process.argv[2]);
let count=0;
function check(a,b){assert.deepEqual(a,b);count++;}
check(COUNTRY_CODES.length,249);
check(new Set(COUNTRY_CODES).size,249);
check(COUNTRY_CODES.includes('VN'),true);
check(COUNTRY_CODES.includes('XX'),false);
check(countryName('VN','en'),'Vietnam');
check(regionLabel(null),'Chưa xác minh quốc gia kích hoạt');
check(regionLabel({mode:'UNKNOWN'},'en'),'Activation countries not verified');
check(regionLabel({mode:'ALLOW',countries:['VN']},'en'),'Only allowed in: Vietnam');
check(regionLabel({mode:'DENY',countries:['US']},'en'),'Not allowed in: United States');
check(toLocalInput(null),'');
const d=new Date('2026-12-01T12:30:00Z');
check(new Date(toLocalInput(d.toISOString())).toISOString(),d.toISOString());
console.log(`PASS: ${count} region and publication assertions`);
