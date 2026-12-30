'use strict';
const assert = require('assert');
const C = require('../../src/sam-saving/core.js');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('  PASS:', name);
}

console.log('Running SAM Saving core unit tests...');

test('parseDataConso parses two-row header (Version A / MK026) and rows', () => {
  const rows = [
    [null, null, null, null, null, null, null, 'Version A', 'MK026', null],
    ['StyleNo', 'OperationNo', 'GxCode', 'Opn Name', 'Machine', 'Type', 'Department', 'BaseSAM', 'BaseSAM', 'MK026 Eff date'],
    ['ST001', 10, 'OP-001', 'Join Shoulder', '4OLM', 'S', 'Sewing', 0.55, 0.48, '2026-08-01'],
    ['ST001', 20, 'OP-002', 'Hem Bottom', '3CSM', 'S', 'Sewing', 0.70, 0.70, '2026-08-01'],
    ['ST002', 10, 'OP-001', 'Join Shoulder', '4OLM', 'S', 'Sewing', 0.55, 0.42, '2026-09-15'],
    ['ST002', 30, 'OP-003', 'Close Side', '4OLM', 'S', 'Sewing', 0.60, 0.65, '2026-09-15'],
    ['ST002', 40, 'OP-004', 'Only Ver A', '1SLM', 'S', 'Sewing', 0.35, null, null]
  ];
  const parsed = C.parseDataConso(rows);
  assert.strictEqual(parsed.styleCount, 2);
  assert.strictEqual(parsed.rows.length, 5);
  assert.strictEqual(parsed.rows[0].codeKey, 'OP001');
  assert.strictEqual(parsed.rows[0].verA, 0.55);
  assert.strictEqual(parsed.rows[0].mk, 0.48);
});

test('buildCoreLibrary keeps unique code, picks latest MK026 Eff Date, filters MK026 < VerA', () => {
  const rows = [
    [null, null, null, null, null, null, null, 'Version A', 'MK026', null],
    ['StyleNo', 'OperationNo', 'GxCode', 'Opn Name', 'Machine', 'Type', 'Department', 'BaseSAM', 'BaseSAM', 'MK026 Eff date'],
    // OP001: older date has 0.48, newer date has 0.42 -> must pick 0.42 (2026-09-15)
    ['ST001', 10, 'OP001', 'Join Shoulder', '4OLM', 'S', 'Sewing', 0.55, 0.48, '2026-08-01'],
    ['ST002', 10, 'OP001', 'Join Shoulder', '4OLM', 'S', 'Sewing', 0.55, 0.42, '2026-09-15'],
    // OP002: equal SAM -> excluded
    ['ST001', 20, 'OP002', 'Hem Bottom', '3CSM', 'S', 'Sewing', 0.70, 0.70, '2026-08-01'],
    // OP003: MK026 > VerA -> excluded
    ['ST002', 30, 'OP003', 'Close Side', '4OLM', 'S', 'Sewing', 0.60, 0.65, '2026-09-15'],
    // OP004: older date had MK < VerA (0.30 < 0.40), newer date has MK >= VerA (0.45 >= 0.40) -> latest is NOT < VerA so excluded
    ['ST001', 40, 'OP004', 'Tack Loop', '1SLM', 'S', 'Sewing', 0.40, 0.30, '2026-07-01'],
    ['ST002', 40, 'OP004', 'Tack Loop', '1SLM', 'S', 'Sewing', 0.40, 0.45, '2026-10-01']
  ];
  const parsed = C.parseDataConso(rows);
  const lib = C.buildCoreLibrary(parsed, []);
  assert.strictEqual(lib.stats.dbCoreCount, 1);
  assert.strictEqual(lib.list.length, 1);
  assert.strictEqual(lib.map['OP001'].mk, 0.42);
  assert.strictEqual(lib.map['OP001'].effDate, '2026-09-15');
  assert.strictEqual(lib.map['OP001'].sourceStyle, 'ST002');
  assert.strictEqual(lib.map['OP002'], undefined);
  assert.strictEqual(lib.map['OP003'], undefined);
  assert.strictEqual(lib.map['OP004'], undefined);
});

test('compareStyleWithLibrary proposes MK026 SAM and extractNewLibraryAdditions captures new saved codes', () => {
  const libMap = {
    OP001: { code: 'OP001', codeKey: 'OP001', opName: 'Join Shoulder', machine: '4OLM', type: 'S', dept: 'Sewing', verA: 0.55, mk: 0.42, effDate: '2026-09-15' }
  };
  const styleOps = [
    { opNo: '10', code: 'OP001', codeKey: 'OP001', opName: 'Join Shoulder', machine: '4OLM', type: 'S', dept: 'Sewing', verA: 0.55 },
    { opNo: '20', code: 'NEW99', codeKey: 'NEW99', opName: 'Attach Elastic', machine: '2CCT', type: 'S', dept: 'Sewing', verA: 0.80 }
  ];
  const cmp = C.compareStyleWithLibrary(styleOps, libMap, null);
  assert.strictEqual(cmp.summary.inLibCount, 1);
  assert.strictEqual(cmp.summary.needSavingCount, 1);
  assert.strictEqual(cmp.rows[0].proposedSam, 0.42);
  assert.strictEqual(cmp.rows[1].proposedSam, null);

  // IE applies proposed for OP001 and enters manual saving 0.68 for NEW99
  cmp.rows[0].newSam = 0.42;
  cmp.rows[0].action = 'APPLY_LIB';
  cmp.rows[1].newSam = 0.68;
  cmp.rows[1].action = 'MANUAL_SAVING';
  cmp.rows[1].remark = 'Auto folder';

  const adds = C.extractNewLibraryAdditions('ST_NEW_01', cmp.rows, libMap, 'Bao', '2026-12-19');
  assert.strictEqual(adds.length, 1);
  assert.strictEqual(adds[0].codeKey, 'NEW99');
  assert.strictEqual(adds[0].mk, 0.68);
  assert.strictEqual(adds[0].savedBy, 'Bao');
  assert.strictEqual(adds[0].savedDate, '2026-12-19');
  assert.strictEqual(adds[0].sourceStyle, 'ST_NEW_01');
  assert.strictEqual(adds[0].remark, 'Auto folder');

  // Rebuilding library with additions includes NEW99
  const lib2 = C.buildCoreLibrary({ rows: [] }, adds);
  assert.strictEqual(lib2.map['NEW99'].mk, 0.68);
  assert.strictEqual(lib2.map['NEW99'].savedBy, 'Bao');
  assert.strictEqual(lib2.map['NEW99'].source, 'IE Saving');
});

test('parseMasterPlanRows supports both MasterPlan-Full and Report formats', () => {
  const fullRows = [
    ['Line', 'GOP', 'Style No', 'Date'],
    ['B01', 'B0146352', 'ST-A', '2026-12-15'],
    ['B02', 'B0246352', 'ST-B', '2026-12-16']
  ];
  const p1 = C.parseMasterPlanRows(fullRows);
  assert.strictEqual(p1.mode, 'full');
  assert.strictEqual(Object.keys(p1.styles).length, 2);

  const reportRows = [
    [null, null, null, null, null],
    ['Bu', 'Customer', 'Unit', 'Line', 'Style No', 'Sewing Start Date', 'Plan Order QTY'],
    ['M&S', 'M&S', 'PU2 INT', 'G01', 'MNS25-00013-1103(MB)', new Date('2026-12-15T00:00:00Z'), 500],
    ['M&S', 'M&S', 'PU2 INT', 'G02', 'HMM26-00206-1103(XX)', new Date('2026-12-18T00:00:00Z'), 1200]
  ];
  const p2 = C.parseMasterPlanRows(reportRows);
  assert.strictEqual(p2.mode, 'report');
  assert.strictEqual(p2.lineUnit['G01'], 'PU2 INT');
  assert.strictEqual(Object.keys(p2.styles).length, 2);

  const planRows = [
    ['Unit', 'Line', 'cust_name_short', 'Plan_Date', 'Style_Code', 'Plan_Qty'],
    ['CMVN2', 'X01', 'H&M', new Date('2026-12-14T00:00:00Z'), 'HMM26-00100-1108(M1)', 589],
    ['CMVN2', 'X01', 'H&M', new Date('2026-12-15T00:00:00Z'), 'HMM26-00100-1108(M1)', 637]
  ];
  const p3 = C.parseMasterPlanRows(planRows);
  assert.strictEqual(p3.mode, 'plan');
  assert.strictEqual(p3.lineUnit['X01'], 'CMVN2');
  assert.strictEqual(p3.styleMeta['HMM26-00100-1108(M1)'].qty, 1226);
});

test('parseNewStylesSheet reads StyleNo and DataSource', () => {
  const rows = [
    ['StyleNo', 'DataSource', 'OpCount', 'PlanFirstDate', 'Lines', 'TotalPlanQty'],
    ['ST-DB1', 'DB1 (MK023)', 45, '2026-12-18', 'G01,G02', 1500],
    ['ST-DB2', 'DB2 (Costing)', 38, '2026-12-20', 'G03', 800]
  ];
  const res = C.parseNewStylesSheet(rows);
  assert.strictEqual(res.set.size, 2);
  assert.strictEqual(res.set.has('ST-DB1'), true);
  assert.strictEqual(res.meta['ST-DB2'].dataSource, 'DB2 (Costing)');
});

test('matchStandardSavingRule matches all 12 factory saving rules (Cutting, QC, Packing, Bra/Panty/Straps Bundling, Bartack/Zigzag, ICKM by suffix)', () => {
  // 1a. Cutting Auto cut (-20%)
  const rAutoCut = C.matchStandardSavingRule({ opNo: '5', opName: 'Automatic cutting machines', machine: 'CACM', type: 'C', dept: 'Cutting', verA: 0.2000 });
  assert.strictEqual(rAutoCut.id, 'AUTO_CUT');
  assert.strictEqual(rAutoCut.proposedSam, 0.16);

  // 1b. Cutting Auto trải / Spread fabric (-30%)
  const rSpread = C.matchStandardSavingRule({ opNo: '1', opName: 'Automatically spread fabric', machine: 'ASDM', type: 'C', dept: 'Cutting', verA: 0.2000 });
  assert.strictEqual(rSpread.id, 'AUTO_SPREAD');
  assert.strictEqual(rSpread.proposedSam, 0.14);

  // 1c. Cutting Bundling OPN 390 (-10%, Follow number of cut part)
  const rCut390 = C.matchStandardSavingRule({ opNo: '390', opName: 'Bundle cut panel', machine: 'MNHD', type: 'C', dept: 'Cutting', verA: 0.2000 });
  assert.strictEqual(rCut390.id, 'CUT_BUNDLING_390');
  assert.strictEqual(rCut390.proposedSam, 0.18);
  assert.strictEqual(rCut390.remark, 'Follow number of cut part');

  // 2. QC OPN 104 & 105 (-15%)
  const rQc104 = C.matchStandardSavingRule({ opNo: '104', opName: 'GMT INLINE INSPECTION', machine: 'MNHD', type: 'I', dept: 'Quality', verA: 1.0000 });
  assert.strictEqual(rQc104.id, 'QC_104_105');
  assert.strictEqual(rQc104.proposedSam, 0.85);
  const rQc105 = C.matchStandardSavingRule({ opNo: '105', opName: 'Endline', machine: 'MNHD', type: 'N', dept: 'Manual', verA: 0.4000 });
  assert.strictEqual(rQc105.id, 'QC_104_105');
  assert.strictEqual(rQc105.proposedSam, 0.34);

  // 3a. Packing 110 (-2%)
  const rP110 = C.matchStandardSavingRule({ opNo: '110', opName: 'Packing', machine: 'MNHD', type: 'F', dept: 'Packing/Iron', verA: 0.5000 });
  assert.strictEqual(rP110.id, 'PACKING_110');
  assert.strictEqual(rP110.proposedSam, 0.49);

  // 3b. Packing 120 (-17%)
  const rP120 = C.matchStandardSavingRule({ opNo: '120', opName: 'CARTONING', machine: 'MNHD', type: 'F', dept: 'Packing/Iron', verA: 0.2000 });
  assert.strictEqual(rP120.id, 'PACKING_120');
  assert.strictEqual(rP120.proposedSam, 0.166);

  // 4a. Bra Bundling (-0.010 deduction on Bra sewing ops)
  const rBraBund = C.matchStandardSavingRule({ style: 'HMM26-00080-3801(H1)', opNo: '35', code: 'NBNKOLAT2245', opName: 'OL join neckline', machine: '4OLM', type: 'S', dept: 'Sewing', verA: 0.4851 });
  assert.strictEqual(rBraBund.id, 'BRA_BUNDLING');
  assert.strictEqual(rBraBund.proposedSam, 0.4751);

  // 4b. Panty Bundling (-0.005 deduction on Panty sewing ops)
  const rPantyBund = C.matchStandardSavingRule({ style: 'ANF26-00015-3903(H1)', opNo: '44', code: 'NKSEOLJN2290', opName: 'OLM join side seam', machine: '4OLM', type: 'S', dept: 'Sewing', verA: 0.5095 });
  assert.strictEqual(rPantyBund.id, 'PANTY_BUNDLING');
  assert.strictEqual(rPantyBund.proposedSam, 0.5045);

  // 4c. Straps Bundling (-0.005 deduction on Strap ops, even on BT1M strap op)
  const rStrap = C.matchStandardSavingRule({ opNo: '503', opName: 'Bartack shoulder strap', machine: 'BT1M', type: 'T', dept: 'Strap', verA: 0.1628 });
  assert.strictEqual(rStrap.id, 'STRAPS_BUNDLING');
  assert.strictEqual(rStrap.proposedSam, 0.1578);

  // 4d. Bra + Panty Bartack & Zigzag OPN (-10%)
  const rBt = C.matchStandardSavingRule({ style: 'HMM26-00080-3801(H1)', opNo: '42', opName: 'Bartack *2', machine: 'BT1M', type: 'S', dept: 'Sewing', verA: 0.2000 });
  assert.strictEqual(rBt.id, 'BARTACK_ZIGZAG');
  assert.strictEqual(rBt.proposedSam, 0.18);
  const rZz = C.matchStandardSavingRule({ style: 'ANF26-00015-3903(H1)', opNo: '33', opName: '1ZZ topstitch leg', machine: '1ZZF', type: 'S', dept: 'Sewing', verA: 0.4000 });
  assert.strictEqual(rZz.id, 'BARTACK_ZIGZAG');
  assert.strictEqual(rZz.proposedSam, 0.36);

  // 5a. Áo ngắn (11xx, 23xx, 38xx, 41xx) + ICKM -> Target SAM 0.2096
  for (const st of ['MNS26-00410-1105(MB)', 'VSS26-00100-2301(XX)', 'HMM26-00080-3801(H1)', 'HMM26-00096-4102(XX)']) {
    const rShort = C.matchStandardSavingRule({ style: st, opNo: '97', opName: 'Insert foam pad *2', machine: 'ICKM', type: 'S', dept: 'Sewing', verA: 0.3367 });
    assert.strictEqual(rShort.id, 'ICKM_SHORT_TOP');
    assert.strictEqual(rShort.proposedSam, 0.2096);
  }

  // 5b. Áo dài (40xx) + ICKM -> Target SAM 0.2833
  const rLong = C.matchStandardSavingRule({ style: 'ANF26-00048-4003(H1)', opNo: '97', opName: 'Insert foam pad *2+turn inner', machine: 'ICKM', type: 'Y', dept: 'Sewing', verA: 0.4230 });
  assert.strictEqual(rLong.id, 'ICKM_LONG_TOP');
  assert.strictEqual(rLong.proposedSam, 0.2833);

  // Preset % deduct
  assert.strictEqual(C.applyPctDeduct(1.0, 2), 0.98);
  assert.strictEqual(C.applyPctDeduct(1.0, 17), 0.83);
});

test('buildCoreLibrary lets newer MK026 EffDate supersede older IE Saving (even when raised >= VerA)', () => {
  const rows = [
    [null, null, null, null, null, null, null, 'Version A', 'MK026', null],
    ['StyleNo', 'OperationNo', 'GxCode', 'Opn Name', 'Machine', 'Type', 'Department', 'BaseSAM', 'BaseSAM', 'MK026 Eff date'],
    // Official MK026 revised on 2026-12-18 back to 0.55 (= VerA), meaning old saving wasn't feasible
    ['ST1', 10, 'OP100', 'Op A', '1SLM', 'S', 'Sewing', 0.55, 0.55, '2026-12-18']
  ];
  const parsed = C.parseDataConso(rows);
  const oldManual = [{ code: 'OP100', codeKey: 'OP100', verA: 0.55, mk: 0.40, savedDate: '2026-12-10', savedBy: 'Bao', sourceStyle: 'ST1' }];
  const lib = C.buildCoreLibrary(parsed, oldManual);
  assert.strictEqual(lib.map['OP100'], undefined);
});

test('computeDashboardData aggregates savings by PU x Department with SAM and Plan Qty (SAH)', () => {
  const libMap = {
    C1: { code: 'C1', codeKey: 'C1', opName: 'Sew', machine: '4OLM', type: 'S', dept: 'Sewing', verA: 1.0, mk: 0.8, effDate: '2026-12-01' }
  };
  const opsByStyle = {
    ST1: [
      { opNo: '1', code: 'C1', codeKey: 'C1', opName: 'Sew', machine: '4OLM', type: 'S', dept: 'Sewing', verA: 1.0 },
      { opNo: '2', code: 'C2', codeKey: 'C2', opName: 'Spread fabric', machine: 'ASDM', type: 'C', dept: 'Cutting', verA: 0.5 }
    ]
  };
  const items = [{ key: 'ST1', style: 'ST1', pus: ['PU2 INT'], qty: 600 }];
  const dash = C.computeDashboardData(items, k => opsByStyle[k] || [], libMap, {}, 'ACTUAL_AND_PROPOSED');
  // Sewing saves 0.20 SAM * 600 = 120 min = 2.0 SAH; Cutting Spread saves 30% of 0.5 = 0.15 SAM * 600 = 90 min = 1.5 SAH
  assert.strictEqual(dash.totals.totalQty, 600);
  assert.strictEqual(dash.totals.totalSavedSam, 0.35);
  assert.strictEqual(dash.totals.totalSahSaved, 3.5);
  assert.strictEqual(dash.byPuDept.length, 2);
});

test('computeDashboardData includes MK026 styles (Original VerA vs MK026 SAM) as confirmed MK026 SAH', () => {
  const opsByStyle = {
    ST_MK: [
      { opNo: '1', code: 'M1', codeKey: 'M1', opName: 'Sew', machine: '4OLM', type: 'S', dept: 'Sewing', verA: 1.0, mk: 0.75 },
      { opNo: '2', code: 'M2', codeKey: 'M2', opName: 'Cut', machine: 'CACM', type: 'C', dept: 'Cutting', verA: 0.4, mk: 0.30 }
    ]
  };
  const items = [{ key: 'ST_MK', style: 'ST_MK', pus: ['PU2 INT'], qty: 1200 }];
  const dash = C.computeDashboardData(items, k => opsByStyle[k] || [], {}, {}, 'ACTUAL_ONLY');
  // Sewing: 0.25 * 1200 / 60 = 5.0 SAH; Cutting: 0.10 * 1200 / 60 = 2.0 SAH -> Total MK026 SAH = 7.0
  assert.strictEqual(dash.totals.mk026Styles, 1);
  assert.strictEqual(dash.totals.totalVerA, 1.4);
  assert.strictEqual(dash.totals.totalFinalSam, 1.05);
  assert.strictEqual(dash.totals.mk026Sah, 7);
  assert.strictEqual(dash.totals.totalSahSaved, 7);
});

test('mergeDailyPlanHistory freezes past days (< today) and updates today/future days (>= today)', () => {
  const d11 = C.toSerial('2026-12-11');
  const d15 = C.toSerial('2026-12-15');
  const d19 = C.toSerial('2026-12-19');
  const d20 = C.toSerial('2026-12-20');

  // Plan loaded on Dec 11 had qty for Dec 11, Dec 15, Dec 19
  const hist1 = C.mergeDailyPlanHistory(null, [
    { d: d11, sk: 'ST1', style: 'ST1', ln: 'G01', pu: 'PU2', customer: 'M&S', qty: 500 },
    { d: d15, sk: 'ST1', style: 'ST1', ln: 'G01', pu: 'PU2', customer: 'M&S', qty: 600 },
    { d: d19, sk: 'ST1', style: 'ST1', ln: 'G01', pu: 'PU2', customer: 'M&S', qty: 700 }
  ], d11);

  // Plan reloaded on Dec 19 only has Dec 19 (updated to 800) and Dec 20 (900)
  const hist2 = C.mergeDailyPlanHistory(hist1, [
    { d: d19, sk: 'ST1', style: 'ST1', ln: 'G01', pu: 'PU2', customer: 'M&S', qty: 800 },
    { d: d20, sk: 'ST1', style: 'ST1', ln: 'G01', pu: 'PU2', customer: 'M&S', qty: 900 }
  ], d19);

  // Dec 11 & Dec 15 must stay frozen! Dec 19 updated to 800, Dec 20 added as 900
  assert.strictEqual(hist2.frozenDays, 2);
  assert.strictEqual(hist2.days['2026-12-11']['ST1|PU2'].qty, 500);
  assert.strictEqual(hist2.days['2026-12-15']['ST1|PU2'].qty, 600);
  assert.strictEqual(hist2.days['2026-12-19']['ST1|PU2'].qty, 800);
  assert.strictEqual(hist2.days['2026-12-20']['ST1|PU2'].qty, 900);

  // Dashboard byMonth & byCustomer uses full frozen+current qty (500+600+800+900 = 2800)
  const opsByStyle = { ST1: [{ opNo: '1', code: 'C1', codeKey: 'C1', opName: 'Sew', machine: '4OLM', type: 'S', dept: 'Sewing', verA: 1.0, mk: 0.7 }] };
  const items = [{ key: 'ST1', style: 'ST1', pus: ['PU2'], customer: 'M&S', qty: 1700 }];
  const dash = C.computeDashboardData(items, k => opsByStyle[k] || [], {}, {}, 'ACTUAL_ONLY', { dailyHistory: hist2, puChartDept: 'C&M' });
  assert.strictEqual(dash.byMonth.length, 1);
  assert.strictEqual(dash.byMonth[0].month, '2026-12');
  assert.strictEqual(dash.byMonth[0].qty, 2800);
  assert.strictEqual(dash.byMonth[0].sahSaved, 14); // 0.30 * 2800 / 60 = 14.0 SAH
  assert.strictEqual(dash.byCustomer[0].customer, 'M&S');
  assert.strictEqual(dash.byCustomer[0].sahSaved, 14);
});

test('computeDashboardData global deptFilter filters totals, byMonth, byPU, byCustomer, and returns allDepts', () => {
  const opsByStyle = {
    ST1: [
      { opNo: '1', code: 'C1', codeKey: 'C1', opName: 'Sew', machine: '4OLM', type: 'S', dept: 'Sewing', verA: 1.0, mk: 0.8 },
      { opNo: '2', code: 'C2', codeKey: 'C2', opName: 'Cut', machine: 'CACM', type: 'C', dept: 'Cutting', verA: 0.5, mk: 0.35 }
    ]
  };
  const items = [{ key: 'ST1', style: 'ST1', pus: ['PU1'], customer: 'H&M', qty: 600 }];
  const dashCut = C.computeDashboardData(items, k => opsByStyle[k] || [], {}, {}, 'ACTUAL_ONLY', { deptFilter: 'Cutting' });
  assert.deepStrictEqual(dashCut.allDepts, ['C&M', 'Cutting']);
  assert.strictEqual(dashCut.totals.totalVerA, 0.5);
  assert.strictEqual(dashCut.totals.totalSavedSam, 0.15);
  assert.strictEqual(dashCut.totals.totalSahSaved, 1.5);
  assert.strictEqual(dashCut.byPU[0].sahSaved, 1.5);
  assert.strictEqual(dashCut.byCustomer[0].sahSaved, 1.5);
  assert.strictEqual(dashCut.byDept.length, 1);
  assert.strictEqual(dashCut.byDept[0].dept, 'Cutting');
});

test('buildCostingStatusRows ranks DB2 Costing styles by days remaining and flags <= 3 days as URGENT', () => {
  const today = C.toSerial('2026-12-19');
  const spStyles = {
    ST_URG: { style: 'ST_URG', firstDate: today + 2, firstLines: ['G01'], customer: 'M&S', qty: 1200 },
    ST_OVER: { style: 'ST_OVER', firstDate: today - 1, firstLines: ['G02'], customer: 'H&M', qty: 800 },
    ST_SOON: { style: 'ST_SOON', firstDate: today + 6, firstLines: ['G03'], customer: 'NIKE', qty: 1500 },
    ST_MK023: { style: 'ST_MK023', firstDate: today + 1, firstLines: ['G04'], customer: 'ADIDAS', qty: 900 }
  };
  const nsMeta = {
    ST_URG: { style: 'ST_URG', dataSource: 'DB2 (Costing)', opCount: 40 },
    ST_OVER: { style: 'ST_OVER', dataSource: 'DB2 (Costing)', opCount: 32 },
    ST_SOON: { style: 'ST_SOON', dataSource: 'DB2 (Costing)', opCount: 55 },
    ST_MK023: { style: 'ST_MK023', dataSource: 'DB1 (MK023)', opCount: 45 }
  };
  const rows = C.buildCostingStatusRows(spStyles, nsMeta, {}, () => [], () => ['PU2 INT'], today, { stage: 'COSTING_ONLY' });
  assert.strictEqual(rows.length, 3);
  assert.strictEqual(rows[0].style, 'ST_OVER');
  assert.strictEqual(rows[0].urgency, 'OVERDUE');
  assert.strictEqual(rows[0].rank, 1);
  assert.strictEqual(rows[1].style, 'ST_URG');
  assert.strictEqual(rows[1].daysRemain, 2);
  assert.strictEqual(rows[1].urgency, 'URGENT');
  assert.strictEqual(rows[2].style, 'ST_SOON');
  assert.strictEqual(rows[2].urgency, 'SOON');
});

test('computeStatusByPU counts Complete Saving (MK026 + IE Saved), MK023, and Costing per PU', () => {
  const spStyles = {
    S_MK026: { style: 'S_MK026', firstDate: 46000, firstLines: ['A01'] },
    S_IESAV: { style: 'S_IESAV', firstDate: 46001, firstLines: ['A02'] },
    S_MK023: { style: 'S_MK023', firstDate: 46002, firstLines: ['A03'] },
    S_COST:  { style: 'S_COST',  firstDate: 46003, firstLines: ['G01'] }
  };
  const consoByStyle = {
    S_MK026: { ops: [{ code: 'OP1', verA: 1.0, mk: 0.8 }] }
  };
  const nsMeta = {
    S_IESAV: { dataSource: 'DB2 (Costing)' },
    S_MK023: { dataSource: 'DB1 (MK023)' },
    S_COST:  { dataSource: 'DB2 (Costing)' }
  };
  const savedStyles = {
    S_IESAV: { savedAt: '2026-12-20T00:00:00Z', savedBy: 'Bao' }
  };
  const pusOf = r => r.firstLines[0].startsWith('A') ? ['PU1'] : ['PU2'];
  const res = C.computeStatusByPU(spStyles, consoByStyle, nsMeta, savedStyles, pusOf, {});
  assert.strictEqual(res.totals.total, 4);
  assert.strictEqual(res.totals.complete, 2);
  assert.strictEqual(res.totals.mk026, 1);
  assert.strictEqual(res.totals.ieSaved, 1);
  assert.strictEqual(res.totals.mk023, 1);
  assert.strictEqual(res.totals.costing, 1);
  assert.strictEqual(res.totals.pct, 50);
  const pu1 = res.byPu.find(x => x.pu === 'PU1');
  const pu2 = res.byPu.find(x => x.pu === 'PU2');
  assert.strictEqual(pu1.complete, 2);
  assert.strictEqual(pu1.mk023, 1);
  assert.strictEqual(pu1.costing, 0);
  assert.strictEqual(pu1.pct, 67);
  assert.strictEqual(pu2.complete, 0);
  assert.strictEqual(pu2.costing, 1);
  assert.strictEqual(pu2.pct, 0);
});

test('checkCrossPuRule enforces PU1 (VSS/PNK/AEO), PU3 (UQO), and PU2 (remaining) Main PU ownership', () => {
  const pus = ['PU1', 'PU2 Intimate', 'PU2 Sport', 'PU3'];
  // PU1 running own customers (VSS, PNK, AEO) -> no cross-PU approval needed
  assert.strictEqual(C.checkCrossPuRule('PU1', 'VSS', pus).required, false);
  assert.strictEqual(C.checkCrossPuRule('PU1', 'PNK', pus).required, false);
  assert.strictEqual(C.checkCrossPuRule('PU1', 'AEO', pus).required, false);
  // PU1 running UQO -> must send to PU3
  const r1 = C.checkCrossPuRule('PU1', 'UQO', pus);
  assert.strictEqual(r1.required, true);
  assert.strictEqual(r1.defaultTarget, 'PU3');
  // PU1 running H&M (remaining) -> must send to PU2
  const r2 = C.checkCrossPuRule('PU1', 'H&M', pus);
  assert.strictEqual(r2.required, true);
  assert.ok(/PU2/i.test(r2.defaultTarget));
  // PU3 running UQO -> no approval needed
  assert.strictEqual(C.checkCrossPuRule('PU3', 'UNIQLO', pus).required, false);
  // PU3 running NIKE (remaining) -> must send to PU2
  const r3 = C.checkCrossPuRule('PU3', 'NIKE', pus);
  assert.strictEqual(r3.required, true);
  assert.ok(/PU2/i.test(r3.defaultTarget));
  // PU3 running VSS -> must send to PU1
  const r4 = C.checkCrossPuRule('PU3', 'VS', pus);
  assert.strictEqual(r4.required, true);
  assert.strictEqual(r4.defaultTarget, 'PU1');
  // PU2 running M&S (remaining) -> no approval needed
  assert.strictEqual(C.checkCrossPuRule('PU2 Intimate', 'M&S', pus).required, false);
  // PU2 running UQO -> must send to PU3
  const r5 = C.checkCrossPuRule('PU2 Sport', 'UNIQLO', pus);
  assert.strictEqual(r5.required, true);
  assert.strictEqual(r5.defaultTarget, 'PU3');
  // PU2 running VSS -> must send to PU1
  const r6 = C.checkCrossPuRule('PU2 Intimate', 'VS', pus);
  assert.strictEqual(r6.required, true);
  assert.strictEqual(r6.defaultTarget, 'PU1');
});

test('normalizePU unifies PU2 INT / PU2 Intimate and computeStatusByPU tracks Waiting Approval + current week only', () => {
  assert.strictEqual(C.normalizePU('PU2 INT'), 'PU2 Intimate');
  assert.strictEqual(C.normalizePU('pu2 intimate'), 'PU2 Intimate');
  assert.strictEqual(C.normalizePU('PU2 SPORT'), 'PU2 Sport');
  assert.strictEqual(C.normalizePU('PU2 SPT'), 'PU2 Sport');
  assert.strictEqual(C.normalizePU('PU2 NIK'), 'PU2 Sport');
  assert.strictEqual(C.normalizePU('PU2 NIKE'), 'PU2 Sport');

  const spStyles = {
    S_WK_OK:   { style: 'S_WK_OK',   firstDate: 46010, firstLines: ['G01'] },
    S_WK_WAIT: { style: 'S_WK_WAIT', firstDate: 46012, firstLines: ['G02'] },
    S_OLD:     { style: 'S_OLD',     firstDate: 46000, firstLines: ['G03'] }
  };
  const consoByStyle = { S_WK_OK: { ops: [{ code: 'OP1', verA: 1.0, mk: 0.8 }] } };
  const nsMeta = { S_WK_WAIT: { dataSource: 'DB2 (Costing)' }, S_OLD: { dataSource: 'DB2 (Costing)' } };
  const reviews = { S_WK_WAIT: { status: 'PENDING', targetPu: 'PU1' } };
  const pusOf = r => r.firstLines[0] === 'G01' ? ['PU2 INT'] : ['PU2 Intimate'];

  const res = C.computeStatusByPU(spStyles, consoByStyle, nsMeta, {}, pusOf, { wkStart: 46009, wkEnd: 46015, reviews });
  assert.strictEqual(res.byPu.length, 1); // PU2 INT and PU2 Intimate merged!
  assert.strictEqual(res.byPu[0].pu, 'PU2 Intimate');
  assert.strictEqual(res.byPu[0].total, 2); // S_OLD outside current week excluded!
  assert.strictEqual(res.byPu[0].complete, 1);
  assert.strictEqual(res.byPu[0].waiting, 1);
  assert.strictEqual(res.byPu[0].pct, 50);
});

test('multi-version SAM proposals prioritize Same Customer -> Same PU -> Other and retain all options', () => {
  const rows = [
    [null, null, null, null, null, null, null, 'Version A', 'MK026', null],
    ['StyleNo', 'OperationNo', 'GxCode', 'Opn Name', 'Machine', 'Type', 'Department', 'BaseSAM', 'BaseSAM', 'MK026 Eff date'],
    // Same code OP900 saved in 3 styles across different Customers & PUs
    ['ST_VSS_OLD', 10, 'OP900', 'Join Band', '4OLM', 'S', 'Sewing', 0.60, 0.45, '2026-08-01'],
    ['ST_PNK_MID', 10, 'OP900', 'Join Band', '4OLM', 'S', 'Sewing', 0.60, 0.48, '2026-09-01'],
    ['ST_UQO_NEW', 10, 'OP900', 'Join Band', '4OLM', 'S', 'Sewing', 0.60, 0.40, '2026-11-01']
  ];
  const parsed = C.parseDataConso(rows);
  const styleInfoMap = {
    ST_VSS_OLD: { customer: 'VSS', pu: 'PU1', pus: ['PU1'] },
    ST_PNK_MID: { customer: 'PNK', pu: 'PU1', pus: ['PU1'] },
    ST_UQO_NEW: { customer: 'UQO', pu: 'PU3', pus: ['PU3'] }
  };
  const lib = C.buildCoreLibrary(parsed, [], styleInfoMap);
  assert.strictEqual(lib.map['OP900'].options.length, 3);

  const ops = [{ opNo: '10', code: 'OP900', codeKey: 'OP900', opName: 'Join Band', machine: '4OLM', type: 'S', dept: 'Sewing', verA: 0.60 }];

  // Case 1: Target style is Customer VSS in PU1 -> Same Customer (0.45) wins over newer UQO (0.40) and Same PU PNK (0.48)
  const c1 = C.compareStyleWithLibrary(ops, lib.map, null, { customer: 'VSS', pu: 'PU1', pus: ['PU1'] });
  assert.strictEqual(c1.rows[0].proposedSam, 0.45);
  assert.strictEqual(c1.rows[0].proposedMatchCode, 'SAME_CUST');
  assert.strictEqual(c1.rows[0].libOptions.length, 3);
  assert.deepStrictEqual(c1.rows[0].libOptions.map(o => o.matchCode), ['SAME_CUST', 'SAME_PU', 'OTHER']);

  // Case 2: Target style is Customer AEO in PU1 -> No AEO in library, so Same PU (PU1: PNK newer than VSS -> 0.48) wins over UQO (0.40)
  const c2 = C.compareStyleWithLibrary(ops, lib.map, null, { customer: 'AEO', pu: 'PU1', pus: ['PU1'] });
  assert.strictEqual(c2.rows[0].proposedSam, 0.48);
  assert.strictEqual(c2.rows[0].proposedMatchCode, 'SAME_PU');
  assert.deepStrictEqual(c2.rows[0].libOptions.map(o => o.mk), [0.48, 0.45, 0.40]);

  // Case 3: Target style is Customer H&M in PU2 Intimate -> Neither customer nor PU matches, fallback to newest Other (UQO 0.40)
  const c3 = C.compareStyleWithLibrary(ops, lib.map, null, { customer: 'H&M', pu: 'PU2 INT', pus: ['PU2 INT'] });
  assert.strictEqual(c3.rows[0].proposedSam, 0.40);
  assert.strictEqual(c3.rows[0].proposedMatchCode, 'OTHER');
});

test('buildEtsExportSheetData matches ETS fm_styleGxset1 template structure and totals', () => {
  const draftRows = [
    { opNo: '8', code: 'OSRS27TRWC1', opName: 'Auto cut Main part', machine: '1CSM', type: 'C', dept: 'Cutting', verA: 0.50, newSam: 0.40, remark: 'Auto cut -20%' },
    { opNo: '31', code: 'LAB0000278', opName: 'SN Attach Label', machine: 'BT1M', type: 'S', dept: 'Sewing', verA: 0.268, newSam: null, remark: '' },
    { opNo: '110', code: 'PONPB00001', opName: 'Packing polybag', machine: 'MNHD', type: 'F', dept: 'Packing', verA: 0.54, newSam: 0.5292, remark: '-2%' }
  ];
  const ets = C.buildEtsExportSheetData('OSRS27TRW200', draftRows, {
    customer: 'VSS',
    userName: 'Nguyen Thi My Duyen',
    effDate: '2026-12-29',
    nowDate: new Date(2026, 11, 29, 10, 30, 0)
  });

  assert.strictEqual(ets.sheetName, 'fm_styleGxset1');
  assert.strictEqual(ets.fileName, 'mk026-OSRS27TRW200.xlsx');
  assert.strictEqual(ets.aoa[0][0], 'CRYSTAL MARTIN VIETNAM');
  assert.strictEqual(ets.aoa[1][0], 'ETS系统');
  assert.strictEqual(ets.aoa[2][0], ' 款式工序表');
  assert.strictEqual(ets.aoa[3][9], '用  户  ID: Nguyen Thi My Duyen');
  assert.strictEqual(ets.aoa[4][0], '款号: OSRS27TRW200');
  assert.strictEqual(ets.aoa[4][9], '生效日期:2026-12-29');
  assert.strictEqual(ets.aoa[5][0], '款式描述: OSRS27TRW200');
  assert.strictEqual(ets.aoa[6][0], '客户: VSS');
  assert.strictEqual(ets.aoa[7][0], '工 序 号');
  assert.strictEqual(ets.aoa[7][7], '大码');
  assert.strictEqual(ets.aoa[7][9], '小码');
  assert.strictEqual(ets.aoa[8][7], 'SAM');
  assert.strictEqual(ets.aoa[8][9], 'SAM');

  // Row 11 (index 10): first op uses saved SAM 0.40, target 480/0.40 = 1200, C&M = Y
  assert.strictEqual(ets.aoa[10][0], 8);
  assert.strictEqual(ets.aoa[10][1], 'OSRS27TRWC1');
  assert.strictEqual(ets.aoa[10][5], 'Y');
  assert.strictEqual(ets.aoa[10][7], 0.4);
  assert.strictEqual(ets.aoa[10][9], 0.4);
  assert.strictEqual(ets.aoa[10][11], 1200);
  assert.strictEqual(ets.aoa[10][14], 'Auto cut -20%');
  assert.strictEqual(ets.aoa[10][15], 'ACE');

  // Row 12 (index 11): second op falls back to verA 0.268, target 480/0.268 = 1791
  assert.strictEqual(ets.aoa[11][7], 0.268);
  assert.strictEqual(ets.aoa[11][11], 1791);

  // Totals: totalSam = 0.40 + 0.268 + 0.5292 = 1.1972; totalCm = 0.40 + 0.268 = 0.668
  assert.strictEqual(ets.summary.totalSam, 1.1972);
  assert.strictEqual(ets.summary.totalCm, 0.668);
  const totRow = ets.aoa.find(r => r && r[0] === '大码总 SAM:');
  const cmRow = ets.aoa.find(r => r && r[0] === '大码总 C&M:');
  assert.strictEqual(totRow[2], 1.1972);
  assert.strictEqual(cmRow[2], 0.668);
});

test('draft saved styles stay pending in Status, Costing Status, and Dashboard ACTUAL_ONLY', () => {
  const spStyles = {
    ST_DRAFT: { style: 'ST_DRAFT', firstDate: 46010, firstLines: ['A01'], customer: 'VSS', qty: 1000 }
  };
  const nsMeta = { ST_DRAFT: { dataSource: 'DB2 (Costing)', qty: 1000, opCount: 1 } };
  const opsMap = { ST_DRAFT: [{ opNo: '10', code: 'OP1', codeKey: 'OP1', opName: 'Op 1', machine: '4OLM', type: 'S', dept: 'Sewing', verA: 1.0 }] };
  const savedStyles = {
    ST_DRAFT: {
      styleKey: 'ST_DRAFT', style: 'ST_DRAFT', isDraft: true,
      draftAt: '2026-12-29T10:00:00Z', draftBy: 'Bao', savedAt: '',
      ops: [{ opNo: '10', code: 'OP1', codeKey: 'OP1', verA: 1.0, newSam: 0.8, action: 'MANUAL_SAVING', remark: 'wip' }]
    }
  };
  const pusOf = () => ['PU1'];

  // Status by PU: must NOT be counted as complete; stays in costing
  const st = C.computeStatusByPU(spStyles, {}, nsMeta, savedStyles, pusOf, { wkStart: 46009, wkEnd: 46015 });
  assert.strictEqual(st.totals.complete, 0);
  assert.strictEqual(st.totals.costing, 1);

  // Costing status: shows 'Draft' and draftBy
  const cs = C.buildCostingStatusRows(spStyles, nsMeta, savedStyles, sk => opsMap[sk], pusOf, 46008, { stage: 'COSTING_ONLY' });
  assert.strictEqual(cs.length, 1);
  assert.strictEqual(cs[0].savingStatus, 'Draft');
  assert.strictEqual(cs[0].savedBy, 'Bao');

  // Dashboard ACTUAL_ONLY: draft saving does NOT inflate confirmed IE SAH
  const items = [{ key: 'ST_DRAFT', style: 'ST_DRAFT', pus: ['PU1'], customer: 'VSS', qty: 1000 }];
  const dashActual = C.computeDashboardData(items, sk => opsMap[sk], {}, savedStyles, 'ACTUAL_ONLY');
  assert.strictEqual(dashActual.totals.ieSavedStyles, 0);
  assert.strictEqual(dashActual.totals.totalSavedSam, 0);
});

test('parseDataConso 16-col Big/Small SAM + ETS fields, New Style Ops 14-col, and Option C Small SAM + Costing ETS export', () => {
  // 1. New 16-col Data Conso layout
  const consoRows = [
    [null, null, null, null, null, null, null, 'MK023', null, 'MK026', null, null, null, null, null, null],
    ['StyleNo', 'OperationNo', 'GxCode', 'Opn Name', 'Machine', 'Type', 'Department', 'Big SAM', 'Small SAM', 'Big SAM', 'Small SAM', 'MK026 Eff date', 'GxLevel', 'CM', 'IsSpecial', 'Remark'],
    ['ST_MK23', 10, 'OP100', '车缝 Join Side', '4OLM', 'S', 'Sewing', 0.5000, 0.4500, null, null, null, 'B', 'Y', true, 'DB note']
  ];
  const parsed = C.parseDataConso(consoRows);
  const op = parsed.byStyle['ST_MK23'].ops[0];
  assert.strictEqual(op.opName, '车缝 Join Side');
  assert.strictEqual(op.verA, 0.5);
  assert.strictEqual(op.smallSam, 0.45);
  assert.strictEqual(op.gxLevel, 'B');
  assert.strictEqual(op.cm, 'Y');
  assert.strictEqual(op.isSpecial, 1);
  assert.strictEqual(op.dbRemark, 'DB note');

  // Compare & apply -20% saving (0.50 -> 0.40): Option C scales Small SAM 0.45 * (0.40/0.50) = 0.36
  const cmp = C.compareStyleWithLibrary([op], {}, null);
  cmp.rows[0].newSam = 0.40;
  const etsMk = C.buildEtsExportSheetData('ST_MK23', cmp.rows, { customer: 'VSS', userName: 'Bao', effDate: '2026-12-30' });
  const r11 = etsMk.aoa[10];
  assert.strictEqual(r11[4], 'B');       // GxLevel
  assert.strictEqual(r11[5], 'Y');       // CM
  assert.strictEqual(r11[7], 0.4);       // Big SAM
  assert.strictEqual(r11[9], 0.36);      // Small SAM scaled proportionally (-20%)
  assert.strictEqual(r11[13], 1);        // IsSpecial True -> 1
  assert.strictEqual(r11[14], 'DB note');// Remark preserved
  assert.strictEqual(r11[15], 'ACE');    // MK023 -> ACE
  assert.strictEqual(etsMk.summary.totalSam, 0.4);
  assert.strictEqual(etsMk.summary.totalSmallSam, 0.36);

  // 2. New 14-col New Style Ops (Costing DB2)
  const nsoRows = [
    ['StyleNo', 'OperationNo', 'GxCode', 'Opn Name', 'Machine', 'Type', 'Department', 'Big SAM', 'Small SAM', 'GxLevel', 'CM', 'IsSpecial', 'Remark', 'DataSource'],
    ['ST_COST', 20, 'OPCOST1', 'Attach Elastic 车橡筋', '2CSM', 'S', 'Sewing', 0.8000, 0.8000, '', 'Y', '', '', 'DB2']
  ];
  const bySt = C.parseStyleImportRows(nsoRows);
  const cOp = bySt['ST_COST'].ops[0];
  assert.strictEqual(cOp.dataSource, 'DB2');
  const cmpC = C.compareStyleWithLibrary([cOp], {}, null);
  cmpC.rows[0].newSam = 0.72;
  const etsCost = C.buildEtsExportSheetData('ST_COST', cmpC.rows, { customer: 'UQO', userName: 'Bao', effDate: '2026-12-30', dataSource: 'DB2 (Costing)' });
  const rc11 = etsCost.aoa[10];
  assert.strictEqual(rc11[4], '');         // Costing GxLevel blank
  assert.strictEqual(rc11[5], 'Y');        // Costing CM from MD_OperationType
  assert.strictEqual(rc11[7], 0.72);       // Big SAM
  assert.strictEqual(rc11[9], 0.72);       // Small SAM = Big SAM
  assert.strictEqual(rc11[13], '');        // Costing IsSpecial blank
  assert.strictEqual(rc11[15], 'Costing'); // Costing -> "Costing"
});

test('department grouping maps PUR, Bonding, Sewing, and Strap into C&M and S2 into Manual', () => {
  ['S', 'B', 'PUR', 'PUR2', 'T'].forEach(t => assert.strictEqual(C.mapDepartment(t), 'C&M'));
  assert.strictEqual(C.mapDepartment('S2'), 'Manual');
  assert.strictEqual(C.normalizeDepartment('Sewing', 'S2'), 'Manual');
  assert.strictEqual(C.normalizeDepartment('C&M', 'S2'), 'Manual');
  ['Sewing', 'PUR', 'PUR2', 'Bonding', 'Strap', 'Straps', 'C&M'].forEach(d => assert.strictEqual(C.normalizeDepartment(d, ''), 'C&M'));
  assert.strictEqual(C.normalizeDepartment('Cutting', 'C'), 'Cutting');
  assert.strictEqual(C.normalizeDepartment('Quality', 'I'), 'Quality');
  assert.strictEqual(C.normalizeDepartment('Packing/Iron', 'F'), 'Packing/Iron');
  assert.strictEqual(C.normalizeDepartment('Moulding', 'M'), 'Moulding');
});

console.log(`All ${passed} tests passed!`);
