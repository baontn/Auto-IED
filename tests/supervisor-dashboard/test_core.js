// Supervisor Dashboard pure logic. Run: node tests/supervisor-dashboard/test_core.js  (synthetic data only)
const SD = require('../../src/supervisor-dashboard/core.js'), assert = require('assert');
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('PASS', name); };
const NOW = Date.UTC(2026, 11, 22, 5), DAY = 864e5, iso = d => new Date(NOW - d * DAY).toISOString(), serial = d => Math.round((NOW + d * DAY) / DAY + 25569);
const plan = { lineUnit: { A1: 'PU1', B1: 'PU2' }, styles: { S1: { style: 'S1', firstDate: serial(2), firstLines: ['A1'], qty: 1200, customer: 'C1' }, S2: { style: 'S2', firstDate: serial(30), firstLines: ['B1'], qty: 500 }, S3: { style: 'S3', firstDate: serial(-1), firstLines: ['A1'], qty: 600 }, S4: { style: 'S4', firstDate: serial(1), firstLines: ['A1'], baseline: true } } };
const saved = [{ styleKey: 'S3', style: 'S3', savedAt: iso(1), savedBy: 'Hoa', summary: { totalVerA: 10, totalFinal: 8, totalSaving: 2 } }, { styleKey: 'S9', style: 'S9', savedAt: iso(40), savedBy: 'Lan', summary: { totalVerA: 20, totalFinal: 15, totalSaving: 5 } }];
ok('SAM: saving, SAH only with quantity, coverage and pending list', () => {
  const r = SD.samSummary(saved, plan, { now: NOW });
  assert.strictEqual(r.n, 2); assert.strictEqual(r.saving, 7); assert.ok(Math.abs(r.pct - 7 / 30 * 100) < 1e-9);
  assert.ok(Math.abs(r.sah - 600 * 2 / 60) < 1e-9, 'SAH of S3 only (S9 has no plan quantity)'); assert.strictEqual(r.sahKnown, 1);
  assert.deepStrictEqual([r.plan.total, r.plan.saved], [3, 1], 'baseline S4 is not counted');
  assert.deepStrictEqual(r.pending.map(x => x.key), ['S1'], 'only an unsaved style loading within 14 days'); assert.strictEqual(r.pending[0].daysLeft, 2);
});
ok('SAM: period and PU filters', () => {
  assert.strictEqual(SD.samSummary(saved, plan, { now: NOW, from: NOW - 7 * DAY }).n, 1);
  const p = SD.samSummary(saved, plan, { now: NOW, pu: 'PU2' }); assert.strictEqual(p.n, 0); assert.strictEqual(p.plan.total, 1);
  assert.deepStrictEqual(SD.samSummary(saved, plan, { now: NOW }).byPerson.map(x => x.name), ['Hoa', 'Lan']);
});
const vals = [{ style: 'A1', status: 'FAIL', pu: 'PU1', user: 'Hoa', savedAt: iso(6) }, { style: 'A1', status: 'FAIL', pu: 'PU1', user: 'Hoa', savedAt: iso(5) }, { style: 'B1', status: 'PASS', pu: 'PU2', user: 'Lan', savedAt: iso(2) }, { style: 'C1', status: 'ACCEPTED', pu: 'PU1', user: 'Lan', savedAt: iso(1) }, { style: 'D1', status: 'APPROVED', pu: 'PU1', savedAt: iso(1) }];
ok('LC: latest per style, approvals ignored, fail age and rounds', () => {
  const r = SD.lcSummary(vals, [], { now: NOW }); assert.deepStrictEqual([r.total, r.PASS, r.ACCEPTED, r.FAIL], [3, 1, 1, 1]);
  assert.strictEqual(r.fails[0].age, 5); assert.strictEqual(r.fails[0].rounds, 2); assert.strictEqual(SD.lcSummary(vals, [], { now: NOW, pu: 'PU2' }).total, 1);
});
ok('LC: latest action per style, open ones counted', () => {
  const r = SD.lcSummary(vals, [{ style: 'A1', action: 'LAYOUT_TO_FIX', at: iso(3) }, { style: 'A1', action: 'TECH_LAYOUT_FIXED', at: iso(2) }, { style: 'B1', action: 'LAYOUT_TO_FIX', at: iso(2) }], { now: NOW });
  assert.deepStrictEqual(r.acts, { TECH_LAYOUT_FIXED: 1, LAYOUT_TO_FIX: 1 }); assert.strictEqual(r.openActs, 1);
});
const today = SD.isoDay(NOW), dayIso = d => SD.isoDay(NOW + d * DAY);
const rows = [{ key: 'G1|X|Y|BT', group: 'BT', pu: 'PU1', load: dayIso(3), days: [dayIso(-1), dayIso(0)] }, { key: 'G1|Y|Z|BT', group: 'BT', pu: 'PU1', load: dayIso(6), days: [dayIso(3)] }, { key: 'G2|X|Y|BT', group: 'BT', pu: 'PU2', load: dayIso(6), days: [dayIso(3)] }, { key: 'G3|X|Y|BT', group: 'BT', pu: 'PU1', load: dayIso(7), days: [dayIso(4)] }, { key: 'H1|X|Y|SN', group: 'SN', pu: 'PU1', load: dayIso(7), days: [dayIso(4)] }];
const props = [{ at: iso(5), groups: ['BT'], rows: [{ key: 'OLD|X|Y|BT', group: 'BT', pu: 'PU1', load: dayIso(1), days: [dayIso(-3)] }] }, { at: iso(1), by: 'Mai', groups: ['BT', 'SN'], rows }];
const revs = [{ key: 'G1|Y|Z|BT', decision: 'KEEP', at: iso(0), by: 'T' }, { key: 'G2|X|Y|BT', decision: 'ADJUST', at: iso(0) }, { key: 'G3|X|Y|BT', decision: 'REMOVE', at: iso(1) }, { key: 'G3|X|Y|BT', decision: 'DATE', undo: true, at: iso(0) }, { key: 'H1|X|Y|SN', decision: 'DATE', at: iso(0) }];
ok('Prep: only the latest proposal of a group, decisions and undo, overdue', () => {
  const r = SD.prepSummary(props, revs, [], [], { now: NOW }); assert.strictEqual(r.rows, 5, 'the older proposal row is replaced');
  assert.deepStrictEqual([r.PENDING, r.KEPT, r.ADJUSTED, r.REMOVED], [3, 1, 1, 0], 'undo and date-only records are pending again');
  assert.strictEqual(r.overdue, 1); assert.strictEqual(SD.prepSummary(props, revs, [], [], { now: NOW, pu: 'PU2' }).rows, 1);
});
ok('Prep: actions use the latest record per id and skip cancelled', () => {
  const a = [{ id: 1, group: 'BT', type: 'RENT', status: 'PLANNED', at: iso(4) }, { id: 1, group: 'BT', type: 'RENT', status: 'CONFIRMED', at: iso(1) }, { id: 2, group: 'SN', type: 'BUY', status: 'PLANNED', at: iso(6), qty: 3 }, { id: 3, group: 'SN', type: 'BUY', status: 'CANCELLED', at: iso(1) }];
  const r = SD.prepSummary([], [], [], a, { now: NOW }).actions; assert.deepStrictEqual(r.byStatus, { CONFIRMED: 1, PLANNED: 1 }); assert.strictEqual(r.total, 2); assert.strictEqual(r.open[0].age, 6);
});
ok('Feed and CSV', () => {
  const f = SD.feed([{ at: iso(3), tool: 'LC', user: 'a' }, { at: iso(1), tool: 'SAM', user: 'b' }, { at: iso(40), tool: 'LC' }, { tool: 'LC' }], { from: NOW - 10 * DAY }); assert.deepStrictEqual(f.map(x => x.tool), ['SAM', 'LC']);
  const c = SD.csv([['a', 'b,c', 'd"e']]); assert.ok(c.startsWith('\ufeff') && c.includes('"b,c","d""e"'));
});

ok('PU mapping like Layout Check: header in the first rows, base line fallback, sorted choices', () => {
  const rows = [['Line mapping'], [], ['Line', 'PU'], ['A1', 'PU1'], ['b1', ' PU2 Sport'], ['G01', 'PU10'], ['H1', 'PU2 Intimate'], [null, 'PU9'], ['x', null]];
  const m = SD.parseLineMap(rows); assert.deepStrictEqual(m, { A1: 'PU1', B1: 'PU2 SPORT', G01: 'PU10', H1: 'PU2 INTIMATE' });
  assert.strictEqual(SD.lookupPU(m, 'a1-c'), 'PU1'); assert.strictEqual(SD.lookupPU(m, 'B1 (x)'), 'PU2 SPORT'); assert.strictEqual(SD.lookupPU(m, 'Z9'), 'UNMAPPED');
  assert.deepStrictEqual(SD.puChoices(m), ['PU1', 'PU2 INTIMATE', 'PU2 SPORT', 'PU10'], 'PU2 before PU10'); assert.deepStrictEqual(SD.parseLineMap([['a', 'b']]), {});
});
ok('PU of styles / records comes from the Linemapping, the record snapshot is only a fallback', () => {
  const map = { A1: 'PU1', B1: 'PU2' }, pl = { styles: { S1: { style: 'S1', firstDate: serial(2), firstLines: ['A1-C'], qty: 10 }, S2: { style: 'S2', firstDate: serial(3), firstLines: ['B1'] } } };
  const sm = SD.samSummary([], pl, { now: NOW, lineMap: map, pu: 'PU1' }); assert.deepStrictEqual(sm.pending.map(x => x.key), ['S1']);
  const v = [{ style: 'S1', status: 'FAIL', pu: 'OLDPU', user: 'a', savedAt: iso(1) }, { style: 'ZZ', status: 'PASS', pu: 'PU2', user: 'b', savedAt: iso(1) }];
  assert.strictEqual(SD.lcSummary(v, [], { now: NOW, lineMap: map, plan: pl, pu: 'PU1' }).FAIL, 1, 'S1 is PU1 now although the record says OLDPU'); assert.strictEqual(SD.lcSummary(v, [], { now: NOW, lineMap: map, plan: pl, pu: 'PU2' }).total, 1, 'ZZ is not in the plan: the record PU is used');
  const nc = SD.lcSummary(v.slice(1), [], { now: NOW, lineMap: map, plan: pl, pu: 'PU2' }); assert.deepStrictEqual(nc.notChecked.map(x => x.style), ['S2'], 'planned, not passed, loads within 14 days');
});
ok('Prep rows and actions follow the PU of the line', () => {
  const map = { G1: 'PU1', G2: 'PU2' }, pr = [{ at: iso(1), groups: ['BT'], rows: [{ key: 'G1|X|Y|BT', line: 'G1', group: 'BT', pu: 'WRONG', load: dayIso(3), days: [dayIso(-1)] }, { key: 'G2|X|Y|BT', line: 'G2', group: 'BT', pu: 'WRONG', load: dayIso(3), days: [dayIso(1)] }] }];
  assert.strictEqual(SD.prepSummary(pr, [], [], [], { now: NOW, lineMap: map, pu: 'PU1' }).rows, 1);
  const a = [{ id: 1, group: 'BT', type: 'DELAY', status: 'PLANNED', line: 'G2', at: iso(2) }, { id: 2, group: 'BT', type: 'RENT', status: 'PLANNED', at: iso(2) }];
  assert.strictEqual(SD.prepSummary([], [], [], a, { now: NOW, lineMap: map, pu: 'PU1' }).actions.total, 1, 'the DELAY of a PU2 line is hidden, the group-wide RENT stays');
});
ok('Needs attention: ranked, bad before warn, capped', () => {
  const sam = { pending: [{ style: 'P', daysLeft: 2 }, { style: 'Q', daysLeft: 6 }] }, lc = { fails: [{ style: 'F', rounds: 3, age: 5 }, { style: 'G', rounds: 1, age: 1 }], notChecked: [{ style: 'N', daysLeft: 1 }] };
  const pr = { PENDING: 5, overdue: 2, byGroup: [{ group: 'BT', overdue: 2 }], actions: { open: [{ type: 'RENT', qty: 2, group: 'BT', age: 6 }] } };
  const r = SD.attention(sam, lc, pr, {}); assert.strictEqual(r.items[0].key, 'attPrep'); assert.strictEqual(r.items[1].key, 'attLcFlag'); assert.ok(r.items.slice(0, r.bad).every(x => x.sev === 'bad')); assert.ok(r.items.slice(r.bad).every(x => x.sev === 'warn'));
  assert.strictEqual(SD.attention(sam, lc, pr, { max: 2 }).items.length, 2); assert.strictEqual(SD.attention(sam, lc, pr, { max: 2 }).total, r.total);
});
console.log(n, 'passed');
