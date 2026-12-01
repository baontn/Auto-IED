// v7.29: similar layouts board: Match (same layout file / IE Tech confirmed) and Potential Match (first 14 characters equal). Run: node tests/ie-bao-cao-may/tlike.js
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const ctx = { console }; vm.createContext(ctx);
vm.runInContext('var skey=function(s){return String(s==null?"":s).toUpperCase().replace(/\\s+/g,"");};var norm=function(v){return String(v==null?"":v).toLowerCase().replace(/\\s+/g,"");};var findCol=function(h,n){for(var i=0;i<h.length;i++) if(norm(h[i])===norm(n)) return i; return -1;};', ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../../src/ie-bao-cao-may/core.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../../src/ie-bao-cao-may/prep.js'), 'utf8'), ctx);
const { layoutLike } = ctx; let n = 0; const ok = (name, fn) => { fn(); n++; console.log('PASS', name); };
const file = (p, styles, extra) => Object.assign({ path: p, name: p.split('/').pop(), status: 'OK', units: [{ styleText: styles }], type: 'Bulk', obd: 5 }, extra);
const plan = (names, d0) => { const o = {}; names.forEach((s, i) => { o[vm.runInContext('skey', ctx)(s).replace(/\(.*$/, '')] = { name: s, lines: ['A' + i], first: Date.UTC(2026, 11, d0 + i) }; }); return o; };
ok('the same layout file covering two styles = Match', () => {
  const r = ctx.layoutLike([file('x/L1.xlsx', 'VSS26-00133-2301(XX) / VSS26-00140-1101(XX)')], [], plan(['VSS26-00133-2301(XX)'], 1));
  const m = r.filter(x => x.level === 'MATCH'); assert.strictEqual(m.length, 2); assert.ok(m.every(x => x.source === 'FILE' && x.files[0] === 'L1.xlsx')); assert.strictEqual(m[0].size, 2);
});
ok('first 14 characters equal, no shared file = Potential Match; the key is the 14 characters', () => {
  const r = layoutLike([file('x/a.xlsx', 'VSS26-00133-2301(XX)'), file('x/b.xlsx', 'VSS26-00133-2302(XX)')], [], {});
  const p = r.filter(x => x.level === 'POTENTIAL'); assert.strictEqual(p.length, 2); assert.strictEqual(p[0].key14, 'VSS26-00133-23'); assert.ok(r.every(x => x.level === 'POTENTIAL'));
});
ok('styles of a Match group are not listed again as Potential; a third style with the same 14 characters makes a Potential group', () => {
  const f = [file('x/a.xlsx', 'VSS26-00133-2301(XX) VSS26-00133-2302(XX)'), file('x/c.xlsx', 'VSS26-00133-2303(XX)')];
  const r = layoutLike(f, [], {}); assert.strictEqual(r.filter(x => x.level === 'MATCH').length, 2); const p = r.filter(x => x.level === 'POTENTIAL'); assert.strictEqual(p.length, 3); assert.ok(p.some(x => x.matchId === 'M1'));
  const r2 = layoutLike([file('x/a.xlsx', 'VSS26-00133-2301(XX) VSS26-00133-2302(XX)')], [], {}); assert.strictEqual(r2.filter(x => x.level === 'POTENTIAL').length, 0);
});
ok('IE Tech confirmation (same layout list) = Match with the name and date', () => {
  const r = layoutLike([], [{ styles: ['PKS24-00195-1110(S9)48HC', 'PKS24-00195-1115(ZV)48HC'], by: 'Hoa', at: '2026-11-30T09:00:00Z' }], {});
  const m = r.filter(x => x.level === 'MATCH'); assert.strictEqual(m.length, 2); assert.ok(m.every(x => x.source === 'IETECH' && x.confirm === 'Hoa · 2026-11-30'));
});
ok('a style shorter than 14 characters never makes a Potential Match', () => { const r = layoutLike([file('x/a.xlsx', 'S2707XXX'), file('x/b.xlsx', 'S2707AXXX')], [], {}); assert.strictEqual(r.length, 0); });
ok('"only styles in the plan": a group without any plan style is dropped, the rest keeps all its members; earliest plan date first', () => {
  const f = [file('x/a.xlsx', 'AAA26-00001-1101(XX) AAA26-00001-1102(XX)'), file('x/b.xlsx', 'BBB26-00002-1101(XX) BBB26-00002-1102(XX)'), file('x/c.xlsx', 'CCC26-00003-1101(XX) CCC26-00003-1102(XX)')];
  const pl = plan(['CCC26-00003-1101(XX)'], 5); Object.assign(pl, plan(['BBB26-00002-1101(XX)'], 2));
  const r = layoutLike(f, [], pl, { inPlan: true }); assert.deepEqual([...new Set(r.map(x => x.style[0]))], ['B', 'C']); assert.strictEqual(r.length, 4);
});
console.log(n + ' passed');
