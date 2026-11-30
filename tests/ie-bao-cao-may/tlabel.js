// v7.23: label of a machine group (STRUCTURAL / PEAK / PREPONLY / OK), hand-calculated. Run: node tests/ie-bao-cao-may/tlabel.js
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const ctx = { console }; vm.createContext(ctx);
vm.runInContext('var skey=function(s){return String(s==null?"":s).toUpperCase().replace(/\\s+/g,"");};var norm=function(v){return String(v==null?"":v).toLowerCase().replace(/\\s+/g,"");};var findCol=function(h,n){for(var i=0;i<h.length;i++) if(norm(h[i])===norm(n)) return i; return -1;};', ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../../src/ie-bao-cao-may/prep.js'), 'utf8'), ctx);
const { groupLabel, structPct } = ctx; let n = 0; const ok = (name, fn) => { fn(); n++; console.log('PASS', name); };
const days = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], mk = f => { const o = {}; days.forEach((d, i) => { o[d] = f(i); }); return o; };
ok('short on 6 of 10 days by 5 machines = STRUCTURAL (60% line)', () => { const L = groupLabel(mk(i => i < 6 ? 25 : 18), mk(i => i < 6 ? 25 : 18), days, 20, 60); assert.deepEqual([L.label, L.share, L.prodDays, L.gap], ['STRUCTURAL', 60, 6, 5]); });
ok('short on 5 of 10 days = PEAK', () => { const L = groupLabel(mk(i => i < 5 ? 25 : 18), mk(i => i < 5 ? 25 : 18), days, 20, 60); assert.deepEqual([L.label, L.share], ['PEAK', 50]); });
ok('the line can be moved (50%)', () => { assert.strictEqual(groupLabel(mk(i => i < 5 ? 25 : 18), mk(i => i < 5 ? 25 : 18), days, 20, 50).label, 'STRUCTURAL'); });
ok('production fits, prep / spare makes it short = PREPONLY', () => { assert.strictEqual(groupLabel(mk(() => 18), mk(i => i < 3 ? 23 : 18), days, 20, 60).label, 'PREPONLY'); });
ok('a gap of 1 machine in production counts as fitting', () => { assert.strictEqual(groupLabel(mk(i => i === 4 ? 21 : 18), mk(i => i === 4 ? 21 : 18), days, 20, 60).label, 'PREPONLY'); });
ok('nothing short = OK; no availability = no label', () => { assert.strictEqual(groupLabel(mk(() => 10), mk(() => 12), days, 20, 60).label, 'OK'); assert.strictEqual(groupLabel(mk(() => 10), mk(() => 12), days, null, 60).label, ''); });
ok('default line is 60 % when nothing is stored', () => { assert.strictEqual(structPct(), 60); });
console.log(n + ' passed');
