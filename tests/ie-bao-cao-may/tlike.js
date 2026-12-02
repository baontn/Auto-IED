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
  const r = layoutLike(f, [], {}); assert.strictEqual(r.filter(x => x.level === 'MATCH').length, 2); const p = r.filter(x => x.level === 'POTENTIAL'); assert.strictEqual(p.length, 2); assert.strictEqual(p.filter(x => x.matchId === 'M1').length, 1);   // a matched pair is not a Potential pair: only one of them goes into the group with the third style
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
const prof = (name, g) => ({ name, prof: g });
const PR = (...xs) => { const o = {}; xs.forEach(x => { o[vm.runInContext('skey', ctx)(x.name).replace(/\(.*$/, '')] = x; }); return o; };
ok('Compatible: same customer and >= 70 % of the machines in common (shared / larger total)', () => {
  const profiles = PR(prof('VSS26-00001-1101(XX)', { BT1M: 4, '1SLM': 6 }), prof('VSS26-00002-1101(XX)', { BT1M: 4, '1SLM': 5, CSM: 1 }), prof('PKS26-00003-1101(XX)', { BT1M: 4, '1SLM': 6 }), prof('VSS26-00004-1101(XX)', { BT1M: 2, OLM: 8 }));
  const r = layoutLike([], [], plan(['VSS26-00001-1101(XX)'], 1), { profiles });
  const c = r.filter(x => x.level === 'COMPATIBLE'); assert.deepEqual(c.map(x => x.style), ['VSS26-00001-1101(XX)', 'VSS26-00002-1101(XX)']); assert.deepEqual([c[1].pct, c[1].diff, c[0].firstRow, c[1].firstRow], [90, '1SLM −1, CSM +1', 1, 0]);
});
ok('Compatible: the 70 % line can be moved and a style with no customer code never matches', () => {
  const profiles = PR(prof('VSS26-00001-1101(XX)', { BT1M: 5, '1SLM': 5 }), prof('VSS26-00002-1101(XX)', { BT1M: 3, '1SLM': 3, CSM: 4 }), prof('SP34558V01', { BT1M: 5, '1SLM': 5 }), prof('SP34559V01', { BT1M: 5, '1SLM': 5 }));
  assert.strictEqual(layoutLike([], [], {}, { profiles }).filter(x => x.level === 'COMPATIBLE').length, 0);               // 6 / 10 = 60 %
  assert.strictEqual(layoutLike([], [], {}, { profiles, pct: 60 }).filter(x => x.level === 'COMPATIBLE').length, 2);
});
ok('Compatible: pairs already in a Match group or with the same 14 characters are not repeated; each style is used once', () => {
  const profiles = PR(prof('VSS26-00001-1101(XX)', { BT1M: 5 }), prof('VSS26-00001-1102(XX)', { BT1M: 5 }), prof('VSS26-00005-2001(XX)', { BT1M: 5 }), prof('VSS26-00006-2001(XX)', { BT1M: 5 }), prof('VSS26-00007-2001(XX)', { BT1M: 5 }));
  const r = layoutLike([file('x/a.xlsx', 'VSS26-00005-2001(XX) VSS26-00006-2001(XX)')], [], plan(['VSS26-00001-1101(XX)', 'VSS26-00001-1102(XX)'], 1), { profiles }), c = r.filter(x => x.level === 'COMPATIBLE');
  assert.strictEqual(r.filter(x => x.level === 'POTENTIAL').length, 2); assert.ok(!c.some(x => x.style.indexOf('VSS26-00001-1102') === 0 && c.some(y => y.gid === x.gid && y.style.indexOf('VSS26-00001-1101') === 0)));
  assert.strictEqual(new Set(c.map(x => x.style)).size, c.length);
});
ok('Compatible with only plan styles as anchors ("in plan"), earliest first; the partners may be older styles', () => {
  const profiles = PR(prof('VSS26-00010-1101(XX)', { BT1M: 4 }), prof('VSS26-00011-1101(XX)', { BT1M: 4 }), prof('VSS26-00012-1101(XX)', { BT1M: 4 }));
  const c = layoutLike([], [], plan(['VSS26-00012-1101(XX)'], 3), { profiles, inPlan: true }).filter(x => x.level === 'COMPATIBLE'); assert.strictEqual(c.length, 3); assert.strictEqual(c[0].style, 'VSS26-00012-1101(XX)');
});
console.log(n + ' passed');
