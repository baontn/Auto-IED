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
const DOW = (NOW => (new Date(NOW).getDay() + 6) % 7)(NOW);                         // 0 = Monday
const WS = SD.weekStart(NOW), WE = SD.addDays(WS, 7), inWk = k => serial(k - DOW) ;     // serial of the Monday + k
const wkPlan = { lineUnit: {}, styles: {
  W1: { style: 'W1', firstDate: serial(-DOW), firstLines: ['A1'] }, W2: { style: 'W2', firstDate: serial(1 - DOW), firstLines: ['A1'] }, W3: { style: 'W3', firstDate: serial(2 - DOW), firstLines: ['B1'] },
  W4: { style: 'W4', firstDate: serial(3 - DOW), firstLines: ['A1'] }, OUT: { style: 'OUT', firstDate: serial(8 - DOW), firstLines: ['A1'] }, BASE: { style: 'BASE', firstDate: serial(-DOW), firstLines: ['A1'], baseline: true } } };
ok('LC week: styles loading in the week by their latest check status, PU filter, baseline and other weeks left out', () => {
  const vals = [{ style: 'W1', status: 'PASS', user: 'Hoa', savedAt: iso(1) }, { style: 'W2', status: 'FAIL', user: 'Lan', savedAt: iso(3) }, { style: 'W2', status: 'FAIL', user: 'Lan', savedAt: iso(1) }, { style: 'W3', status: 'ACCEPTED', user: 'Mai', savedAt: iso(1) }, { style: 'W4', status: 'APPROVED', user: 'X', savedAt: iso(1) }];
  const r = SD.lcWeek(vals, wkPlan, { now: NOW, weekStart: WS, lineMap: { A1: 'PU1', B1: 'PU2' } });
  assert.deepStrictEqual(r.counts, { PASS: 1, ACCEPTED: 1, FAIL: 1, NC: 1 }); assert.strictEqual(r.total, 4); assert.strictEqual(r.done, 50);
  assert.deepStrictEqual(r.rows.map(x => x.style), ['W1', 'W2', 'W3', 'W4'], 'sorted by loading date; OUT (next week) and BASE (baseline) are not here'); assert.strictEqual(r.rows[1].rounds, 2);
  const p1 = SD.lcWeek(vals, wkPlan, { now: NOW, weekStart: WS, lineMap: { A1: 'PU1', B1: 'PU2' }, pu: 'PU2' }); assert.deepStrictEqual(p1.rows.map(x => x.style), ['W3']);
  assert.strictEqual(SD.lcWeek(vals, wkPlan, { now: NOW, weekStart: SD.addDays(WS, 7), lineMap: { A1: 'PU1' } }).rows.length, 1, 'next week has OUT');
});
ok('SAM week: saved or by days left (3 or less incl. late, 4-7, 8+) for the styles loading in the week', () => {
  const sv = [{ styleKey: 'W1', style: 'W1', savedAt: iso(2), savedBy: 'Hoa', summary: { totalVerA: 10, totalFinal: 8 } }];
  const r = SD.samWeek(sv, wkPlan, { now: NOW, weekStart: SD.addDays(WS, 7), lineMap: { A1: 'PU1' } }); assert.strictEqual(r.rows[0].style, 'OUT');
  const w = SD.samWeek(sv, wkPlan, { now: NOW, weekStart: WS, lineMap: { A1: 'PU1', B1: 'PU2' } }); assert.strictEqual(w.rows.find(x => x.style === 'W1').status, 'SAVED'); assert.strictEqual(w.rows.find(x => x.style === 'W1').saving, 2);
  assert.strictEqual(w.counts.SAVED + w.counts.D3 + w.counts.D7 + w.counts.D14, w.total); assert.strictEqual(w.rows.filter(x => x.status !== 'SAVED').every(x => (x.daysLeft <= 3 ? 'D3' : x.daysLeft <= 7 ? 'D7' : 'D14') === x.status), true);
});
ok('Styles saved in a week: saving, saving % and operations saved of the saved record', () => {
  const ops = [{ opNo: 1, verA: 2, newSam: 1.5 }, { opNo: 2, verA: 3, newSam: 3 }, { opNo: 3, verA: 4, newSam: 3 }, { opNo: 4, verA: null, newSam: null }];
  const sv = [{ styleKey: 'W1', style: 'W1', savedAt: new Date(SD.addDays(WS, 1) + 36e5 * 10).toISOString(), savedBy: 'Hoa', summary: { totalVerA: 9, totalFinal: 7.5, totalSaving: 1.5, savingPct: 16.6667 }, ops }, { styleKey: 'W2', style: 'W2', savedAt: new Date(SD.addDays(WS, -3)).toISOString(), savedBy: 'Lan', summary: { totalVerA: 5, totalFinal: 4 }, ops: [] }];
  const r = SD.samSavedWeek(sv, wkPlan, { weekStart: WS, lineMap: { A1: 'PU1' } });
  assert.strictEqual(r.rows.length, 1); assert.deepStrictEqual([r.rows[0].opsSaved, r.rows[0].opsTotal], [2, 4]); assert.ok(Math.abs(r.rows[0].pct - 16.6667) < 1e-6); assert.strictEqual(r.total.saving, 1.5); assert.strictEqual(r.total.opsSaved, 2);
  assert.strictEqual(SD.samSavedWeek(sv, wkPlan, { weekStart: WS, lineMap: { A1: 'PU1' }, pu: 'PU2' }).rows.length, 0, 'PU filter');
  assert.deepStrictEqual(SD.opsSavedOf([{ verA: 1, newSam: 1 }, { verA: 1, newSam: 0.9 }]), { saved: 1, total: 2 });
});
ok('Prep machines: ENOUGH / TIGHT (spare under 10 %) / SHORT from the shortage snapshot, PU usage, no snapshot = null', () => {
  const snap = { at: iso(0), by: 'Cons', groups: [
    { group: 'BT1M', need: 22, avail: 18, firstShort: '2026-12-28', pus: { PU1: { inUse: 9, prepped: 3, idle: 0 }, 'PU2 SPORT': { inUse: 5, prepped: 0, idle: 2 } } },
    { group: 'SN2M', need: 40, avail: 43, pus: { PU1: { inUse: 24, prepped: 5, idle: 2 } } },
    { group: 'OL5T', need: 15, avail: 20, pus: { PU1: { inUse: 8, prepped: 0, idle: 3 } } }, { group: 'FL4M', need: 12, avail: 8, firstShort: '2026-12-24', pus: {} }] };
  const r = SD.prepStatus(snap, {}); assert.deepStrictEqual(r.counts, { ENOUGH: 1, TIGHT: 1, SHORT: 2 }); assert.strictEqual(r.totalShort, 8); assert.strictEqual(r.firstShort, '2026-12-24');
  assert.deepStrictEqual(r.groups.map(g => g.group), ['BT1M', 'FL4M', 'SN2M', 'OL5T'], 'short first (most short first), then tight, then enough'); assert.strictEqual(r.groups[2].status, 'TIGHT');
  const p1 = SD.prepStatus(snap, { pu: 'PU1' }); assert.deepStrictEqual(p1.puUse.map(x => [x.group, x.inUse, x.prepped, x.idle]), [['BT1M', 9, 3, 0], ['SN2M', 24, 5, 2], ['OL5T', 8, 0, 3]]);
  const all = SD.prepStatus(snap, {}); assert.strictEqual(all.puUse.find(x => x.group === 'BT1M').inUse, 14, 'all PUs add up'); assert.deepStrictEqual(all.pus, ['PU1', 'PU2 SPORT']);
  assert.strictEqual(SD.prepStatus(null, {}), null); assert.strictEqual(SD.prepStatus({ groups: [] }, {}), null);
  assert.strictEqual(SD.prepStatus({ groups: [{ group: 'X', need: 100, avail: 109 }] }, {}).groups[0].status, 'TIGHT'); assert.strictEqual(SD.prepStatus({ groups: [{ group: 'X', need: 100, avail: 110 }] }, {}).groups[0].status, 'ENOUGH');
});
ok('Needs attention: ranked, bad before warn, machine shortage, filters by tool', () => {
  const sam = { pending: [{ style: 'P', daysLeft: 2 }, { style: 'Q', daysLeft: 6 }] }, lc = { fails: [{ style: 'F', rounds: 3, age: 5 }, { style: 'G', rounds: 1, age: 1 }], notChecked: [{ style: 'N', daysLeft: 1 }] };
  const prep = SD.prepStatus({ groups: [{ group: 'BT1M', need: 22, avail: 18, firstShort: SD.isoDay(NOW + DAY) }, { group: 'SN2M', need: 40, avail: 30, firstShort: SD.isoDay(NOW + 20 * DAY) }] }, {});
  const r = SD.attention(sam, lc, prep, { now: NOW, max: 100 }); assert.strictEqual(r.items[0].key, 'attLcFlag');
  assert.ok(r.items.slice(0, r.bad).every(x => x.sev === 'bad')); assert.ok(r.items.slice(r.bad).every(x => x.sev === 'warn'));
  const sh = r.items.filter(x => x.key === 'attShort'); assert.deepStrictEqual(sh.map(x => [x.args[0], x.sev]), [['BT1M', 'bad'], ['SN2M', 'warn']], 'short within 3 days = act now, later = soon');
  assert.deepStrictEqual(r.byTool, { LC: 3, SAM: 2, IBM: 2, KZ: 0 }); assert.strictEqual(SD.attention(sam, lc, null, { now: NOW }).byTool.IBM, 0);
  assert.strictEqual(SD.attention(sam, lc, prep, { now: NOW, max: 2 }).items.length, 2); assert.strictEqual(SD.attention(sam, lc, prep, { now: NOW, max: 2 }).total, r.total);
});
ok('Kaizen: counts by status, PU / period filters, waiting approval, milestones, attention rows', () => {
  const KZ = require('../../src/kaizen/core.js'), calc = it => KZ.calcMetrics(it, KZ.DEFAULT_CONFIG), day = d => new Date(NOW - d * DAY).toISOString().slice(0, 10);
  const it = (id, status, pu, d, extra) => Object.assign({ id, status, pu, projectName: 'P' + id, kpNo: status === 'APPROVED' ? 'KP-000' + id + '.2026' : '', createdBy: 'Hoa', kaizenDate: day(d), updatedAt: iso(d), samBefore: 2, samAfter: 1, qty6m: 6000 }, extra || {});
  const items = [it(1, 'APPROVED', 'PU1', 10, { kaizenDate: day(160) }), it(2, 'SUBMITTED', 'PU1', 5, { submittedAt: iso(5) }), it(3, 'SUBMITTED', 'PU2', 1, { submittedAt: iso(1) }), it(4, 'REJECTED', 'PU1', 3), it(5, 'APPROVED', 'PU1', 90), it(6, 'APPROVED', 'PU2', 5, { pdnCommunicated: true, samConverted: true })];
  const a = SD.kaizenSummary(items, { now: NOW, calc, from: NOW - 30 * DAY });
  assert.deepStrictEqual([a.counts.APPROVED, a.counts.SUBMITTED, a.counts.REJECTED], [2, 2, 1], 'item 5 (90 days) is outside the period');
  const b = SD.kaizenSummary(items, { now: NOW, calc, pu: 'PU1', from: NOW - 30 * DAY });
  assert.deepStrictEqual([b.counts.APPROVED, b.counts.SUBMITTED], [1, 1]); assert.strictEqual(b.pending[0].wait, 5); assert.strictEqual(b.sah, 100, '(2-1) x 6000 / 60');
  assert.deepStrictEqual(b.miles.map(m => m.kind), ['PDN', 'SAM'], 'approved 160 days ago: PDN (+5 months) and SAM (+6 months) due, both overdue or close'); assert.ok(b.miles[0].days < 0);
  const at = SD.attention({ pending: [], byWeek: [] }, { fails: [], notChecked: [] }, null, { now: NOW, kz: b });
  assert.deepStrictEqual(at.all.filter(x => x.tool === 'KZ').map(x => x.key).sort(), ['attKzPdn', 'attKzWait'].concat(b.miles[1].days < 0 ? ['attKzSam'] : ['attKzSoon']).sort());
  assert.strictEqual(at.all.find(x => x.key === 'attKzWait').sev, 'bad', '5 days waiting = act now'); assert.strictEqual(at.byTool.KZ, at.all.filter(x => x.tool === 'KZ').length);
});
ok('SAM Saving reviews: only PENDING ones for the viewed Main PU (group match), oldest first, attention rows', () => {
  const rv = (k, to, st, d) => ({ styleKey: k, style: k, fromPu: 'PU3', targetPu: to, status: st, sentAt: iso(d), sentBy: 'X' });
  const list = [rv('A', 'PU1', 'PENDING', 5), rv('B', 'PU2 Sport', 'PENDING', 1), rv('C', 'PU1', 'APPROVED', 2), rv('D', 'PU2 Intimate', 'PENDING', 9), rv('E', 'PU1', 'REJECTED', 1)];
  const a = SD.samReviews(list, { now: NOW, pu: 'PU2 Sport' });
  assert.deepStrictEqual(a.pending.map(x => x.key), ['D', 'B'], 'PU2 Sport and PU2 Intimate are one group (as in SAM Saving)');
  const b = SD.samReviews(list, { now: NOW, pu: 'PU1' }); assert.deepStrictEqual([b.pending.map(x => x.key), b.approved, b.rejected], [['A'], 1, 1]);
  assert.strictEqual(SD.samReviews(list, { now: NOW, pu: '' }).pending.length, 3, 'All PUs sees every pending one');
  const at = SD.attention({ pending: [], byWeek: [] }, { fails: [], notChecked: [] }, null, { now: NOW, rv: b });
  assert.deepStrictEqual(at.all.map(x => [x.key, x.sev, x.tool]), [['attSamRev', 'bad', 'SAM']]); assert.strictEqual(at.byTool.SAM, 1);
});
ok('Kaizen & Prep PU filter: case-insensitive match for PU2 Intimate / PU2 Sport (Problem 3)', () => {
  const KZ = require('../../src/kaizen/core.js'), calc = it => KZ.calcMetrics(it, KZ.DEFAULT_CONFIG), day = d => new Date(NOW - d * DAY).toISOString().slice(0, 10);
  const items = [
    { id: 'k1', status: 'APPROVED', pu: 'PU2 Intimate', projectName: 'Int1', kpNo: 'KP-1', createdBy: 'An', kaizenDate: day(2), updatedAt: iso(2), samBefore: 2, samAfter: 1, qty6m: 6000 },
    { id: 'k2', status: 'SUBMITTED', pu: 'PU2 Sport', projectName: 'Spt1', kpNo: '', createdBy: 'Binh', kaizenDate: day(1), submittedAt: iso(1), updatedAt: iso(1), samBefore: 2, samAfter: 1.5, qty6m: 6000 }
  ];
  const rInt = SD.kaizenSummary(items, { now: NOW, calc, pu: 'PU2 INTIMATE', from: NOW - 30 * DAY });
  const rSpt = SD.kaizenSummary(items, { now: NOW, calc, pu: 'PU2 SPORT', from: NOW - 30 * DAY });
  assert.strictEqual(rInt.counts.APPROVED, 1); assert.strictEqual(rInt.total, 1);
  assert.strictEqual(rSpt.counts.SUBMITTED, 1); assert.strictEqual(rSpt.total, 1);
  const ps = SD.prepStatus({ groups: [{ group: 'BT1M', need: 15, avail: 10, firstShort: '2026-12-28', pus: { 'PU2 Sport': { inUse: 8, prepped: 2, idle: 0 } } }] }, { pu: 'PU2 SPORT' });
  assert.deepStrictEqual(ps.puUse.map(x => [x.group, x.inUse, x.prepped]), [['BT1M', 8, 2]]);
});
ok('IBM buildShortageSnapshot feeds SD.prepStatus cleanly (Problem 6)', () => {
  const fs = require('fs'), vm = require('vm');
  const ctx = {};
  vm.runInNewContext(fs.readFileSync('src/ie-bao-cao-may/prep.js', 'utf8'), ctx);
  const models = [
    { g: 'BT1M', M: { avail: 18, days: ['2026-12-28', '2026-12-29'], total: { '2026-12-28': 22, '2026-12-29': 16 }, prodPu: { 'PU1|2026-12-28': 10, 'PU2 Sport|2026-12-28': 8 }, prepPu: { 'PU1|2026-12-28': 4 } }, s: { worst: '2026-12-28', first: '2026-12-28', gap: 4 } },
    { g: 'SN2M', M: { avail: 50, days: ['2026-12-28'], total: { '2026-12-28': 30 }, prodPu: { 'PU1|2026-12-28': 30 }, prepPu: {} }, s: { worst: null, first: null, gap: 0 } }
  ];
  const snap = ctx.buildShortageSnapshot(models, 'Consolidator', iso(0));
  assert.strictEqual(snap.version, 1); assert.strictEqual(snap.groups.length, 2);
  const st = SD.prepStatus(snap, { pu: 'PU2 SPORT' });
  assert.deepStrictEqual(st.counts, { ENOUGH: 1, TIGHT: 0, SHORT: 1 });
  assert.strictEqual(st.totalShort, 4); assert.strictEqual(st.firstShort, '2026-12-28');
  assert.deepStrictEqual(st.puUse.map(x => [x.group, x.inUse, x.prepped]), [['BT1M', 8, 0]]);
});
ok('Kaizen byKaizenDate: current month vs all year ignores recent import updatedAt', () => {
  const KZ = require('../../src/kaizen/core.js'), calc = it => KZ.calcMetrics(it, KZ.DEFAULT_CONFIG);
  const items = [
    { id: 'm1', status: 'APPROVED', pu: 'PU1', projectName: 'DecKZ', kpNo: 'KP-1', createdBy: 'An', kaizenDate: '2026-12-10', updatedAt: iso(1), samBefore: 2, samAfter: 1, qty6m: 6000 },
    { id: 'y1', status: 'APPROVED', pu: 'PU1', projectName: 'MayImported', kpNo: 'KP-2', createdBy: 'An', kaizenDate: '2026-05-15', updatedAt: iso(1), samBefore: 2, samAfter: 1, qty6m: 6000 },
    { id: 'p1', status: 'SUBMITTED', pu: 'PU1', projectName: 'PendingNov', kpNo: '', createdBy: 'An', kaizenDate: '2026-11-28', submittedAt: iso(2), updatedAt: iso(2), samBefore: 2, samAfter: 1, qty6m: 6000 }
  ];
  const mo = SD.kaizenSummary(items, { now: NOW, calc, from: Date.UTC(2026, 11, 1), to: Date.UTC(2027, 0, 1), byKaizenDate: true });
  const yr = SD.kaizenSummary(items, { now: NOW, calc, from: Date.UTC(2026, 0, 1), to: Date.UTC(2027, 0, 1), byKaizenDate: true });
  assert.strictEqual(mo.counts.APPROVED, 1, 'only December kaizenDate counted in current month');
  assert.strictEqual(mo.counts.SUBMITTED, 1, 'pending approval still shown');
  assert.strictEqual(yr.counts.APPROVED, 2, 'all-year tab includes May + December');
});
console.log(n, 'passed');
