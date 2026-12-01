// v7.27: loading dates belong to ONE loading event, decisions apply to every event of a pair, an outdated completion. Run: node tests/ie-bao-cao-may/tevents.js
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const ctx = { console }; vm.createContext(ctx);
vm.runInContext('var skey=function(s){return String(s==null?"":s).toUpperCase().replace(/\\s+/g,"");};var norm=function(v){return String(v==null?"":v).toLowerCase().replace(/\\s+/g,"");};var findCol=function(h,n){for(var i=0;i<h.length;i++) if(norm(h[i])===norm(n)) return i; return -1;};', ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../../src/ie-bao-cao-may/prep.js'), 'utf8'), ctx);
const { applyReviews, changeoverDates, chgFor, doneNewer } = ctx; let n = 0; const ok = (name, fn) => { fn(); n++; console.log('PASS', name); };
const U = (m, d) => vm.runInContext('Date.UTC(2026,' + (m - 1) + ',' + d + ')', ctx), iso = ms => new Date(ms).toISOString().slice(0, 10);
const row = (load, extra) => Object.assign({ key: 'K|A|B|BT1M', line: 'K', from: 'A', to: 'B', group: 'BT1M', load: U(...load), days: [U(load[0], load[1] - 3), U(load[0], load[1] - 2), U(load[0], load[1] - 1)], prep: 6, qtyB: 12, ratio: 0.5, pct: [100, 70, 30] }, extra);
const rev = (patch) => Object.assign({ key: 'K|A|B|BT1M', decision: 'KEEP', loadDate: '2026-12-10', qtyB: 12, at: '2026-11-29T09:00:00Z', by: 'Hoa' }, patch);
ok('a decision applies to EVERY loading event of the pair, and the pair is marked as repeated', () => {
  const rows = [row([12, 10]), row([12, 24])]; const out = applyReviews(rows, [rev({ decision: 'REMOVE' })]);
  assert.deepEqual(out.map(x => x.status), ['REMOVED', 'REMOVED']); assert.ok(out.every(x => x.flags.indexOf('repeat') >= 0)); assert.ok(out.every(x => x.flags.indexOf('dateMoved') < 0));
});
ok('an explicit loading date applies to the event it was set on only', () => {
  const rows = [row([12, 10]), row([12, 24])], out = applyReviews(rows, [rev({ loadDateActual: '2026-12-11' })]);
  assert.strictEqual(iso(out[0].loadActual), '2026-12-11'); assert.strictEqual(out[1].loadActual, undefined); assert.ok(out[0].flags.indexOf('dateSet') >= 0 && out[1].flags.indexOf('dateSet') < 0);
});
ok('the plan moved that changeover: the old explicit date is dropped and the row says "re-check" (dateMoved)', () => {
  const rows = [row([12, 14])], out = applyReviews(rows, [rev({ loadDateActual: '2026-12-11' })]);        // set on 10 Dec, plan now has it on 14 Dec
  assert.strictEqual(out[0].loadActual, undefined); assert.ok(out[0].flags.indexOf('dateMoved') >= 0); assert.strictEqual(out[0].status, 'KEPT');
});
ok('records written before this version (no planned date) still apply to the pair', () => {
  const rows = [row([12, 14])], out = applyReviews(rows, [rev({ loadDateActual: '2026-12-15', loadDate: undefined })]); assert.strictEqual(iso(out[0].loadActual), '2026-12-15');
});
ok('changeoverDates keeps one date per loading event of a pair', () => {
  const c = changeoverDates([rev({ loadDateActual: '2026-12-11' }), rev({ loadDate: '2026-12-24', loadDateActual: '2026-12-28', at: '2026-11-29T10:00:00Z' })]);
  assert.strictEqual(chgFor(c, { key: 'K|A|B|BT1M' }, '2026-12-10').date, '2026-12-11'); assert.strictEqual(chgFor(c, { key: 'K|A|B|BT1M' }, '2026-12-24').date, '2026-12-28'); assert.strictEqual(chgFor(c, { key: 'K|A|B|BT1M' }, '2026-12-17'), null);
});
const prop = (at, keys) => ({ at, by: 'Mai', groups: ['BT1M'], rows: keys.map(k => ({ key: k[0], load: k[1], group: 'BT1M', pu: 'PU1' })) });
ok('a completion is outdated when a newer proposal has rows that were not in the reviewed one', () => {
  const c = { at: '2026-11-29T09:00:00Z', pu: 'PU1', groups: [{ group: 'BT1M' }] };
  const p1 = prop('2026-11-28T09:00:00Z', [['a', '2026-12-01'], ['b', '2026-12-02']]), p2 = prop('2026-11-30T09:00:00Z', [['a', '2026-12-01'], ['b', '2026-12-05'], ['c', '2026-12-09']]);
  const r = doneNewer(c, [p1, p2]); assert.deepEqual([r.stale, r.n], [true, 2]);          // b moved + c new
});
ok('not outdated: no newer proposal, or the newer one has the same rows', () => {
  const c = { at: '2026-11-29T09:00:00Z', groups: [{ group: 'BT1M' }] }, p1 = prop('2026-11-28T09:00:00Z', [['a', '2026-12-01']]), p2 = prop('2026-11-30T09:00:00Z', [['a', '2026-12-01']]);
  assert.strictEqual(doneNewer(c, [p1]).stale, false); const r = doneNewer(c, [p1, p2]); assert.deepEqual([r.stale, r.n], [false, 0]);
});
console.log(n + ' passed');
