'use strict';
const assert = require('assert');
const C = require('../../src/kaizen/core.js');

// 1. 6-month SAH & Counter check tiers
const mQtr = C.calcMetrics({
  samBefore: 0.98, samAfter: 0.58, qty6m: 665281, kaizenDate: '2026-01-01'
});
assert.strictEqual(mQtr.samSaving, 0.4);
assert.ok(mQtr.pctProd > 0.40 && mQtr.pctProd < 0.41);
assert.ok(mQtr.sahSaving > 4400);
assert.strictEqual(mQtr.counterCheck, 'Token/Quarterly');
assert.strictEqual(mQtr.commPdnDate, '2026-06-01');
assert.strictEqual(mQtr.convertSamDate, '2026-07-01');
assert.strictEqual(mQtr.actualApplyDate, '2027-01-01');
assert.strictEqual(mQtr.commPdnLabel, 'Jun-26');
assert.strictEqual(mQtr.convertSamLabel, 'Jul-26');

const mTok = C.calcMetrics({ samBefore: 0.60, samAfter: 0.50, qty6m: 25000, kaizenDate: '2026-03-15' });
assert.strictEqual(mTok.counterCheck, 'Token');

const mStar = C.calcMetrics({ samBefore: 0.50, samAfter: 0.48, qty6m: 10000, kaizenDate: '2026-03-15' });
assert.strictEqual(mStar.counterCheck, 'Star');

const m6s = C.calcMetrics({ samBefore: 0, samAfter: 0, qty6m: 0, remarks: '6S workspace improvement', kaizenDate: '2026-03-15' });
assert.strictEqual(m6s.counterCheck, '6S');

// 2. PU normalization
assert.strictEqual(C.normPU('PU2 _Spt'), 'PU2 Sport');
assert.strictEqual(C.normPU('PU2_Spt'), 'PU2 Sport');
assert.strictEqual(C.normPU('Pu3'), 'PU3');

// 3. Auto KP numbering
const kp = C.nextKpNumber(2026, [{ kpNo: 'KP-2059.2026' }, { kpNo: 'KP-1999.2026' }], { '2026': 2050 });
assert.strictEqual(kp.kpNo, 'KP-2060.2026');
assert.strictEqual(kp.seq, 2060);

// 4. Duplicate Operation Code checker (exact + fuzzy)
const dups = C.checkDuplicateCodes(
  ['NBPFSNAT0141', 'NBBW1ZAT4046'],
  'KZ_NEW',
  [{ id: 'KZ_OLD', kpNo: 'KP-1706.2026', status: 'APPROVED', pu: 'PU1', projectName: 'Combine 34/35', operations: [{ code: 'NBPFSNAT0141' }] }],
  [{ code: 'NBBW1ZAT4045', period: 'Jan-June 2026' }]
);
assert.strictEqual(dups.length, 2);
assert.strictEqual(dups[0].matchType, 'EXACT');
assert.strictEqual(dups[1].matchType, 'SIMILAR');

// 5. GSD paste parser & Git-style LCS diff
const gsd = C.parseGsdPaste('OM2T\t2\tTake two panels\t154\t0.077\nOMOT\t2\tMove panel\t78\t0.039\nTTUT\t1\tManual scissor trim\t40\t0.020');
assert.strictEqual(gsd.length, 3);
assert.strictEqual(C.sumGsdSam(gsd), 0.136);
const gsdAfter = C.parseGsdPaste('OM2T\t2\tTake two panels\t154\t0.077\nOMOT\t1\tMove panel\t39\t0.020\nAUTO1\t1\tAuto thread cut\t10\t0.005');
const diff = C.diffGsdRows(gsd, gsdAfter);
assert.strictEqual(diff.stats.same, 1);
assert.strictEqual(diff.stats.modified, 1);
assert.strictEqual(diff.stats.removed, 1);
assert.strictEqual(diff.stats.added, 1);
assert.strictEqual(diff.stats.samDelta, -0.034);

// 6. SAM Saving lookup builder + SAM Saving workbook parser (Data Conso / New Style Ops)
const wbRecs = C.parseSamWorkbook({
  'Data Conso': [
    ['StyleNo', 'OperationNo', 'GxCode', 'Opn Name', 'Machine', 'BaseSAM'],
    ['HMM26-00059-3302(XX)', 31, 'NSMNPUPU0074', 'manualRemove basting threads*10', 'MAN', 0.539]
  ]
});
assert.strictEqual(wbRecs.length, 1);
assert.strictEqual(wbRecs[0].opNo, '31');
assert.strictEqual(wbRecs[0].smv, 0.539);

const sam = C.buildSamLookup(
  { styles: { K1: { style: 'HMM26-00149-3906(XX)', qty: 45000, customer: 'HM' } } },
  [{ style: 'HMM26-00149-3906(XX)', ops: [{ opNo: 34, code: 'NKLGOLAT2106', opName: '3OL join', verA: 1.3223 }] }],
  [],
  wbRecs
);
assert.strictEqual(sam.styles.length, 2);
assert.strictEqual(sam.opsByCode['NKLGOLAT2106'].smv, 1.3223);
assert.strictEqual(sam.opsByCode['NKLGOLAT2106'].opNo, '34');
assert.strictEqual(sam.opsByCode['NSMNPUPU0074'].desc, 'manualRemove basting threads*10');
assert.strictEqual(sam.opsByCode['NSMNPUPU0074'].machine, 'MAN');
assert.strictEqual(sam.opsByStyle['HMM26-00059-3302(XX)'].length, 1);

// 7. Multi-style qty breakdown & auto-sum + multi-OPN GSD + multi-video helpers
const sb = C.collectStyleBreakdown(
  [{ styles: ['HMM26-00149-3906(XX)', 'PKS25-00320-1104(M5)'] }],
  { 'PKS25-00320-1104(M5)': 25000 },
  sam.stylesByKey
);
assert.strictEqual(sb.styles.length, 2);
assert.strictEqual(sb.totalQty, 70000);

const mMulti = C.calcMetrics({
  gsdBlocks: [
    { label: 'OPN 34', before: [{ sam: 0.62 }], after: [{ sam: 0.58 }] },
    { label: 'OPN 35', before: [{ sam: 0.36 }], after: [] }
  ],
  qty6m: 120000,
  kaizenDate: '2026-01-01'
});
assert.strictEqual(mMulti.samBefore, 0.98);
assert.strictEqual(mMulti.samAfter, 0.58);
assert.strictEqual(mMulti.sahSaving, 800);

assert.strictEqual(C.getVideos({ videoBefore: 'https://a.mp4' }, 'Before').length, 1);

// 9. ACE Code Library, Machine Allowance & Bundling calculation (v1.7.0)
assert.ok(C.ACE_CODE_LIB.length >= 50, 'ACE_CODE_LIB has all IEES standard codes');
assert.strictEqual(C.lookupAceCode('OM2H').tmu, 72);
assert.strictEqual(C.lookupAceCode('omot').tmu, 39);
assert.strictEqual(C.lookupAceCode('GB15').tmu, 10);
assert.strictEqual(C.lookupAceCode('AAPT15').tmu, 40);
assert.strictEqual(C.getMachineAllowance('4OLM').factor, 1.15);
assert.strictEqual(C.getMachineAllowance('1SLM').factor, 1.18);
assert.strictEqual(C.getMachineAllowance('TZZM').factor, 1.25);
assert.strictEqual(C.getMachineAllowance('Manual').factor, 1.17);
assert.strictEqual(C.getMachineAllowance('').factor, 1);
var aceTot = C.calcAceTotal([{ sam: 0.4000 }, { sam: 0.0624 }], 0.02, 1.15);
assert.strictEqual(aceTot.rawSam, 0.4624);
assert.strictEqual(aceTot.bundling, 0.02);
assert.strictEqual(aceTot.totalSam, 0.5548);

// 10. Similar Styles & Auto-Sum 6M Qty (v1.8.0)
var simLookup = {
  stylesByKey: {
    'ST-A': { style: 'ST-A', qty: 10000 },
    'ST-B': { style: 'ST-B', qty: 15000 },
    'ST-C': { style: 'ST-C', qty: 8000 }
  },
  opsByStyle: {
    'ST-A': [{ code: 'OP_X' }],
    'ST-B': [{ code: 'OP_X' }],
    'ST-C': [{ code: 'OP_Y' }]
  }
};
var simSugg = C.findSimilarStyles([{ code: 'OP_X', styles: ['ST-A'] }], ['ST-A'], simLookup);
assert.strictEqual(simSugg[0].style, 'ST-B');
assert.strictEqual(simSugg[0].reason, 'sameOp');
var simSb = C.collectStyleBreakdown([{ code: 'OP_X', styles: ['ST-A'] }], {}, simLookup.stylesByKey, ['ST-B', 'ST-C']);
assert.strictEqual(simSb.styles.length, 3);
assert.strictEqual(simSb.totalQty, 33000);
assert.strictEqual(simSb.styles[0].isSimilar, false);
assert.strictEqual(simSb.styles[1].isSimilar, true);

console.log('ALL KZCore unit tests passed!');
