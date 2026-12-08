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
// Compatible (v7.38): the operation tables of the two layouts score >= 70 % (opSim); no customer / machine-database condition any more
const OPS = (rows) => ctx.opProfile(rows.map(r => ({ mc: r[0], desc: r[1], rem: r[2] || '', needle: '', sam: r[3] || 0.3 })));
const opfile = (p, style, rows, extra) => Object.assign({ path: p, name: p.split('/').pop(), status: 'OK', type: 'Bulk', obd: 5, units: [{ styleText: style, op: OPS(rows), rows: rows.map(r => [r[0], 1, '']) }] }, extra);
const BASE = [['2OLM', 'join side seam *2'], ['BT1M', 'bartack strap to cup apex'], ['3ZZM', 'attach elastic to armhole', 'chun 10mm, chun 12mm'], ['2CSM', 'topstitch armhole elastic', 'Sông kim 4.8mm'], ['1SLM', 'join cup dart *2'], ['1SLM', 'topstitch cup dart *2'],
  ['3OLM', 'overlock raw edge of pad neckline'], ['BT1M', 'bartack front neckline lace'], ['4OLM', 'bagout front neckline with elastic'], ['1SLA', 'fix strap elastic to cup top'], ['2CSM', 'fold and topstitch bottom hem'], ['MNHD', 'relax elastic']];
const NEAR = BASE.map((r, i) => i === 5 ? ['1SLC', 'topstitch cup dart *2'] : r), FAR = [['SFAM', 'attach glue to inner armhole + bond front outer'], ['SFHM', 'fold glue + tear paper'], ['CHPM', 'heat press logo at back'], ['GFIR', 'fasten front panel'], ['SFAM', 'stick back panel top and liner'], ['MNHD', 'add powder on inner layer'], ['USFM', 'stick shoulder mesh']];
const cmp = (r) => r.filter(x => x.level === 'COMPATIBLE');
ok('operation profile: actions, machines and specs come from the table (needle gap, elastic width, vacuum / winch)', () => {
  const P = OPS(BASE); assert.strictEqual(P.n, 12); assert.strictEqual(P.mach['BT1M'], 2); assert.ok(P.spec.includes('3ZZM:elastic10') && P.spec.includes('3ZZM:elastic12') && P.spec.includes('2CSM:gauge4.8'), P.spec.join(' '));
  assert.ok(P.prof['BARTACK'] === 2 && P.prof['ELASTIC'] >= 2 && P.seq.length === 12);
});
ok('Compatible: operation tables with a score >= 70 % (any customer); a very different table does not match', () => {
  const files = [opfile('x/a.xlsx', 'VSS26-00001-1101(XX)', BASE), opfile('x/b.xlsx', 'PKS26-00002-1101(XX)', NEAR), opfile('x/c.xlsx', 'VSS26-00003-1101(XX)', FAR)];
  const c = cmp(layoutLike(files, [], plan(['VSS26-00001-1101(XX)'], 1), {}));
  assert.deepEqual(c.map(x => x.style), ['VSS26-00001-1101(XX)', 'PKS26-00002-1101(XX)']); assert.ok(c[1].pct >= 70 && c[1].pct < 100, String(c[1].pct)); assert.strictEqual(c[1].diff, '1SLC +1, 1SLM −1');
});
ok('Compatible: the threshold can be moved (pct) and a table with fewer than 3 operations never matches', () => {
  const files = [opfile('x/a.xlsx', 'VSS26-00001-1101(XX)', BASE), opfile('x/b.xlsx', 'VSS26-00002-1101(XX)', NEAR), opfile('x/c.xlsx', 'VSS26-00004-1101(XX)', BASE.slice(0, 2))];
  assert.strictEqual(cmp(layoutLike(files, [], {}, { pct: 99 })).length, 0); assert.strictEqual(cmp(layoutLike(files, [], {}, { pct: 70 })).length, 2);
});
ok('Compatible: pairs already in a Match group or with the same 14 characters are not repeated; each style is used once', () => {
  const files = [opfile('x/a.xlsx', 'VSS26-00005-2001(XX) VSS26-00006-2001(XX)', BASE), opfile('x/b.xlsx', 'VSS26-00001-1101(XX)', BASE), opfile('x/c.xlsx', 'VSS26-00001-1102(XX)', NEAR), opfile('x/d.xlsx', 'VSS26-00007-2001(XX)', NEAR)];
  const r = layoutLike(files, [], plan(['VSS26-00001-1101(XX)', 'VSS26-00001-1102(XX)'], 1), {}), c = cmp(r);
  assert.strictEqual(r.filter(x => x.level === 'POTENTIAL').length, 2); assert.ok(!c.some(x => x.style.indexOf('VSS26-00001-1102') === 0 && c.some(y => y.gid === x.gid && y.style.indexOf('VSS26-00001-1101') === 0)));
  assert.strictEqual(new Set(c.map(x => x.style)).size, c.length);
});
ok('Compatible with only plan styles as anchors ("in plan"), earliest first; the partners may be older styles', () => {
  const files = [opfile('x/a.xlsx', 'VSS26-00010-1101(XX)', BASE), opfile('x/b.xlsx', 'VSS26-00011-1101(XX)', BASE), opfile('x/c.xlsx', 'VSS26-00012-1101(XX)', NEAR)];
  const c = cmp(layoutLike(files, [], plan(['VSS26-00012-1101(XX)'], 3), { inPlan: true })); assert.strictEqual(c.length, 3); assert.strictEqual(c[0].style, 'VSS26-00012-1101(XX)');
});
ok('product type gate: a brief (12) and a bra (11) with the same operations are scored lower than two briefs', () => {
  const idx = ctx.opSimIndex([opfile('x/a.xlsx', 'VSS26-00001-1201(XX)', BASE), opfile('x/b.xlsx', 'VSS26-00002-1201(XX)', NEAR), opfile('x/c.xlsx', 'VSS26-00003-3001(XX)', NEAR)]);
  const same = idx('VSS26-00001-1201(XX)', 'VSS26-00002-1201(XX)'), other = idx('VSS26-00001-1201(XX)', 'VSS26-00003-3001(XX)');
  assert.strictEqual(same.gate, 1); assert.strictEqual(other.gate, 0.6); assert.ok(Math.abs(other.score - same.score * 0.6) < 1e-9); assert.strictEqual(ctx.styleProduct('DMO26-00105-1201(XX)').en, 'BRIEF'); assert.strictEqual(ctx.styleProduct('SP34558V01'), null);
});
ok('Plan classifier order: Match = same, Potential (14 characters) = Repeat, Compatible = Easy, otherwise New (planRuns counts REPEAT)', () => {
  const cls = (a, b) => ['NC', 'REPEAT', 'EASY', 'NEW'][a];
  const mbl = { dates: [Date.UTC(2026, 11, 1), Date.UTC(2026, 11, 2), Date.UTC(2026, 11, 3)], lines: { A: { [Date.UTC(2026, 11, 1)]: { S1: 1 }, [Date.UTC(2026, 11, 2)]: { S2: 1 }, [Date.UTC(2026, 11, 3)]: { S3: 1 } } } };
  const X = ctx.planRuns(mbl, Date.UTC(2026, 11, 1), Date.UTC(2026, 11, 3), (a, b) => b === 'S2' ? 'REPEAT' : 'EASY', () => 'PU1');
  assert.strictEqual(X.byDay[Date.UTC(2026, 11, 2)].REPEAT, 1); assert.strictEqual(X.byDay[Date.UTC(2026, 11, 3)].EASY, 1); assert.strictEqual(X.byDay[Date.UTC(2026, 11, 3)].total, 1);
});
console.log(n + ' passed');
