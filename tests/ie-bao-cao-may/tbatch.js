// v7.50: IE Tech batch blocks (pure logic). node tests/ie-bao-cao-may/tbatch.js
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '../../src/ie-bao-cao-may/prep.js'), 'utf8');
const m = src.match(/function prepBatchBlocks\(rows, simFn\) \{[\s\S]*?\n\}\n/); assert(m, 'prepBatchBlocks not found');
const ctx = vm.createContext({}); vm.runInContext(m[0], ctx); const B = (r, f) => JSON.parse(JSON.stringify(ctx.prepBatchBlocks(r, f)));
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('PASS', name); };
const R = (line, from, to, st, load) => ({ key: line + '|' + from + '|' + to + '|BT1M', line, from, to, status: st || 'PENDING', load: load || '2026-12-28', prep: 3 });
ok('only PENDING rows form blocks; a lone changeover is not a block', () => { assert.deepStrictEqual(B([R('A1', 'X', 'Y'), R('A2', 'P', 'Q'), R('A3', 'X', 'Y', 'KEPT')]), []); });
ok('the same changeover on two lines is one "pair" block, sorted by line', () => {
  const b = B([R('B2', 'X', 'Y'), R('B1', 'X', 'Y'), R('C1', 'P', 'Q')]); assert.strictEqual(b.length, 1); assert.strictEqual(b[0].id, 'pair'); assert.deepStrictEqual(b[0].rows.map(x => x.line), ['B1', 'B2']); assert.strictEqual(b[0].from, 'X');
});
ok('rows on a same-layout file go to ONE "same" block (first), not into pair blocks', () => {
  const sim = x => x.to === 'Q' ? { files: ['q.xlsx'] } : null; const b = B([R('A1', 'P', 'Q'), R('A2', 'P', 'Q'), R('B1', 'X', 'Y'), R('B2', 'X', 'Y')], sim);
  assert.deepStrictEqual(b.map(x => x.id), ['same', 'pair']); assert.strictEqual(b[0].rows.length, 2); assert.deepStrictEqual(b[0].files, ['q.xlsx']);
});
ok('empty / missing input and rows without from or to are safe', () => { assert.deepStrictEqual(B(null), []); assert.deepStrictEqual(B([R('A1', '', 'Y'), R('A2', '', 'Y')]), []); });
console.log(n, 'passed');
