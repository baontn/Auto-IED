// v7.25: availability of machine groups whose NAME has spaces or other characters (MC STATUS lists the group name as the machine code). Run: node tests/ie-bao-cao-may/tavail.js
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const ctx = { console, XLSX: { utils: { encode_cell: () => 'X', encode_col: () => 'X' } } }; vm.createContext(ctx);
vm.runInContext('var skey=function(s){return String(s==null?"":s).toUpperCase().replace(/\\s+/g,"");};var norm=function(v){return String(v==null?"":v).toLowerCase().replace(/\\s+/g,"");};var findCol=function(h,n){for(var i=0;i<h.length;i++) if(norm(h[i])===norm(n)) return i; return -1;};', ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../../src/ie-bao-cao-may/prep.js'), 'utf8'), ctx);
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('PASS', name); };
const aoa = [['Machine description', 'Machine code', 'Machine name', 'Machine in house', 'BROKEN M/C', 'MC used for PDN'],
  [null, '1SLM', 'x', 10, 1, 9], [null, 'AMS BIG SIZE 3020', 'AMS Big size', 41, null, 40], [null, 'AMS-SMALL SIZE 15X10', 'x', 7, 3, 4], [null, 'PURD ( 1 head )', 'x', 5, null, 5], [null, 'AMS20*30', 'x', 2, null, 2]];
const groups = { '1SLM': '1SLM', 'AMS20*30': 'AMS BIG SIZE 3020', 'AMS': 'AMS-SMALL SIZE 15X10', 'AMS-1510': 'AMS-SMALL SIZE 15X10', 'PURD(1HEAD)': 'PURD ( 1 head )' };
ok('availability is stored under the group name as written in MACHINE GROUP (spaces kept)', () => {
  const a = ctx.loadAvail(aoa, groups, null);
  assert.strictEqual(a['AMS BIG SIZE 3020'], 42); assert.strictEqual(a['AMS-SMALL SIZE 15X10'], 4); assert.strictEqual(a['PURD ( 1 head )'], 5); assert.strictEqual(a['1SLM'], 9);   // 40 (the group name as code) + 2 (the code AMS20*30)
  assert.strictEqual(a['AMSBIGSIZE3020'], undefined);
});
ok('a code that is no group at all keeps its stripped name', () => { const a = ctx.loadAvail([aoa[0], [null, 'ZZ TOP', 'x', 1, 0, 3]], groups, null); assert.strictEqual(a.ZZTOP, 3); });
console.log(n + ' passed');
