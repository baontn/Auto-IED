// ===================== PLAN BOARD, Gantt-like (v7.33, requested by the user) =====================
// One row per line (grouped by PU), one column per working day. A style gets its NAME only on its loading day (the next days of the bar stay empty); a style that is new on its loading day gets a status
// by the layout of the style it replaces: Match (same layout file / IE Tech confirmed) = "Không đổi" / Not change (green), Potential (first 14 characters equal) = "Dễ đổi" / Easy (orange), otherwise "Mới" / New (pink).
// Under the board: how many new styles load on each day (total, by status, by PU).
var GT = { from: '', weeks: 4, pu: '', q: '', st: '' };
function gtBase() { if (!REF.demand && REF.planRows && REF.db) REF.demand = buildDemand(REF.planRows, effDb(), REF.groups || {}); return REF.demand || REF.mbl || null; }
function gtClassifier() {
  var rows = layoutLike(lkFiles(), PS.shared || [], lkPlan(), { ops: false }), mid = {};
  rows.forEach(function (r) { if (r.matchId) mid[baseKey(r.style)] = r.matchId; });
  var idx = opSimIndex(lkFiles()), thr = LK.pct / 100;
  return function (a, b) {
    var ka = baseKey(a), kb = baseKey(b); if (ka === kb) return 'NC'; if (mid[ka] && mid[ka] === mid[kb]) return 'NC';
    if (ka.length >= 14 && kb.length >= 14 && ka.slice(0, 14) === kb.slice(0, 14)) return 'REPEAT';       // Potential match = Repeat (v7.38)
    var s = idx(a, b); return s && s.score >= thr ? 'EASY' : 'NEW';                                      // Compatible (operation tables >= threshold) = Easy
  };
}
function gtStName(s) { return s === 'EMPTY' ? t('gtEMPTY') : s === 'NC' ? t('gtNC') : s === 'REPEAT' ? t('gtREPEAT') : s === 'EASY' ? t('gtEASY') : t('gtNEW'); }
async function gtOpen() {
  if (typeof LCDIR !== 'undefined' && LCDIR) { try { PS.shared = await pReadDir(LCDIR, 'prep/shared'); } catch (e) { } }       // IE Tech's "same layout" confirmations
  if (window.ensurePrevLoaded) await ensurePrevLoaded();
  gtRender();
}
function gtIso(ms) { return new Date(ms).toISOString().slice(0, 10); }
function gtRange(base) {
  var D = base.dates.filter(function (d) { return new Date(d).getUTCDay() !== 0; }), today = Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
  var from = GT.from ? Date.parse(GT.from + 'T00:00:00Z') : (D.filter(function (d) { return d >= today; })[0] || D[0]); if (isNaN(from)) from = D[0];
  return { from: from, to: from + (7 * GT.weeks - 1) * 864e5 };
}
function gtData() {
  var base = gtBase(); if (!base) return null; var R = gtRange(base);
  return { R: R, X: planRuns(base, R.from, R.to, gtClassifier(), function (l) { return puOf(REF.pu || {}, l); }) };
}
function gtRender() {
  var host = $('gtC'); if (!host) return;
  var D = gtData(); if (!D) { host.innerHTML = '<div class="card"><div class="empty">' + esc(t('gtNeed')) + '</div></div>'; return; }
  var X = D.X, n = X.days.length, labelW = 170, cw = Math.max(24, Math.floor(((host.clientWidth || 1300) - labelW - 40) / Math.max(n, 1))), q = (GT.q || '').trim().toUpperCase();
  var pus = {}; Object.keys(X.lines).forEach(function (l) { pus[puOf(REF.pu || {}, l)] = 1; });
  var puList = Object.keys(pus).sort(function (a, b) { return (a === '?') - (b === '?') || a.localeCompare(b); });
  var h = '<div class="card"><div class="row"><h3 style="margin:4px 0">' + esc(t('gtTitle')) + '</h3><span style="margin-left:auto"></span><button class="bt-xl gtX">' + esc(t('lkExport')) + '</button></div>' +
    '<div class="muted small" style="margin:4px 0 8px">' + esc(t('gtNote')) + '</div>' +
    '<div class="row" style="gap:8px;flex-wrap:wrap;margin:6px 0"><label class="small">' + esc(t('gtFrom')) + ' <input type="date" class="gtFrom" value="' + gtIso(D.R.from) + '"></label>' +
    '<label class="small">' + esc(t('gtWeeks')) + ' <select class="gtWeeks">' + [2, 4, 6, 8].map(function (w) { return '<option value="' + w + '"' + (w === GT.weeks ? ' selected' : '') + '>' + w + '</option>'; }).join('') + '</select></label>' +
    '<select class="gtPu"><option value="">' + esc(t('idleAllPU')) + '</option>' + puList.map(function (p) { return '<option value="' + esc(p) + '"' + (p === GT.pu ? ' selected' : '') + '>' + esc(puNameC(p)) + '</option>'; }).join('') + '</select>' +
    '<input type="text" class="gtQ" placeholder="' + esc(t('gtSearch')) + '" value="' + esc(GT.q) + '" style="min-width:200px">' +
    '<div class="chips"><button data-gt-st="" class="' + (GT.st === '' ? 'on' : '') + '">' + esc(t('lkAll')) + '</button>' + ['NC', 'REPEAT', 'EASY', 'NEW', 'EMPTY'].map(function (s) { return '<button data-gt-st="' + s + '" class="gt-chip gt-' + s + (GT.st === s ? ' on' : '') + '">' + esc(gtStName(s)) + '</button>'; }).join('') + '</div></div>';
  var hdr = '<div class="gt-r gt-hd"><div class="gt-l"></div>' + X.days.map(function (d) { var dt = new Date(d), wd = (LANG === 'en' ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'])[dt.getUTCDay()]; return '<div class="gt-d' + (dt.getUTCDay() === 1 ? ' mon' : '') + '" style="width:' + cw + 'px"><b>' + wd + '</b><br>' + String(dt.getUTCDate()).padStart(2, '0') + '/' + String(dt.getUTCMonth() + 1).padStart(2, '0') + '</div>'; }).join('') + '</div>';
  var body = '', lastPu = null, lines = Object.keys(X.lines).sort(function (a, b) { var pa = puOf(REF.pu || {}, a), pb = puOf(REF.pu || {}, b); return (pa === '?') - (pb === '?') || pa.localeCompare(pb) || a.localeCompare(b); });
  lines.forEach(function (l) {
    var pu = puOf(REF.pu || {}, l), vis = X.lines[l]; if (GT.pu && pu !== GT.pu) return;
    if (q && l.toUpperCase().indexOf(q) < 0 && !vis.some(function (v) { return v.style.toUpperCase().indexOf(q) >= 0; })) return;
    if (pu !== lastPu) { body += '<div class="gt-pu">' + esc(puNameC(pu)) + '</div>'; lastPu = pu; }
    body += '<div class="gt-r"><div class="gt-l"><b>' + esc(l) + '</b></div><div class="gt-t" style="width:' + (n * cw) + 'px;background-size:' + cw + 'px 100%">' + vis.map(function (v) {
      if (v.i1 < v.i0) return '';
      var run = v.running || !v.startIn, cls = run ? 'RUN' : v.status, dim = GT.st && v.status !== GT.st ? ' dim' : '', tip = v.style + ' · ' + l + (v.startIn ? ' · ' + t('gtLoad', [gtIso(v.load)]) : '') + (v.prev ? ' · ' + t('gtPrev', [v.prev]) : '') + (v.status ? ' · ' + gtStName(v.status) : '');
      return '<div class="gt-b gt-' + cls + dim + '" style="left:' + (v.i0 * cw) + 'px;width:' + ((v.i1 - v.i0 + 1) * cw - 2) + 'px" title="' + esc(tip) + '">' + '<span class="nm">' + esc(v.style) + '</span><span class="st">' + esc(run ? t('gtRun') : gtStName(v.status)) + '</span></div>';
    }).join('') + ((X.empty[l] || []).map(function (e) { return '<div class="gt-b gt-EMPTY' + (GT.st && GT.st !== 'EMPTY' ? ' dim' : '') + '" style="left:' + (e.i0 * cw) + 'px;width:' + ((e.i1 - e.i0 + 1) * cw - 2) + 'px" title="' + esc(l + ' · ' + t('gtEMPTY') + ' · ' + gtIso(e.from) + (e.i1 > e.i0 ? ' → ' + gtIso(e.to) : '')) + '"><span class="nm">' + esc(t('gtEMPTY')) + '</span><span class="st">' + (e.i1 - e.i0 + 1) + ' ' + esc(t('gtDays')) + '</span></div>'; }).join('')) + '</div></div>';
  });
  var cell = function (v) { return '<div class="gt-c" style="width:' + cw + 'px">' + (v ? v : '') + '</div>'; }, sumRow = function (lbl, f, cls, get) { get = get || function (d) { return X.byDay[d]; }; return '<div class="gt-r gt-s ' + (cls || '') + '"><div class="gt-l">' + lbl + '</div>' + X.days.map(function (d) { return cell(f(get(d) || {})); }).join('') + '</div>'; }, sumRowOld = function (lbl, f, cls) { return '<div class="gt-r gt-s ' + (cls || '') + '"><div class="gt-l">' + lbl + '</div>' + X.days.map(function (d) { return cell(f(X.byDay[d] || { total: 0, NC: 0, EASY: 0, NEW: 0, pu: {} })); }).join('') + '</div>'; };
  var ST4 = ['NC', 'REPEAT', 'EASY', 'NEW', 'EMPTY'], sumFor = function (title, get) {
    return '<div class="gt-pu">' + esc(title) + '</div>' + sumRow('<b>' + esc(t('gtTotal')) + '</b>', function (b) { return (b.NC || 0) + (b.REPEAT || 0) + (b.EASY || 0) + (b.NEW || 0); }, 'tot', get) +
      ST4.map(function (s) { return sumRow('<span class="tag gt-tag gt-' + s + '">' + esc(gtStName(s)) + '</span>', function (b) { return b[s] || 0; }, '', get); }).join('');
  };
  var sum = sumFor(t('gtSum') + ' · ' + t('gtAllPu'), function (d) { return X.byDay[d]; }) + puList.filter(function (p) { return !GT.pu || p === GT.pu; }).map(function (p) { return sumFor(t('gtSum') + ' · ' + puNameC(p), function (d) { return (X.byPu[p] || {})[d]; }); }).join('');
  host.innerHTML = h + '<div class="gt-wrap"><div class="gt" style="--cw:' + cw + 'px">' + hdr + body + sum + '</div></div></div>';
  var g = function (c) { return host.querySelector(c); };
  g('.gtFrom').onchange = function () { GT.from = this.value; setTimeout(gtRender, 0); }; g('.gtWeeks').onchange = function () { GT.weeks = +this.value || 4; setTimeout(gtRender, 0); }; g('.gtPu').onchange = function () { GT.pu = this.value; setTimeout(gtRender, 0); };
  var qi = g('.gtQ'); qi.oninput = function () { GT.q = qi.value; var pos = qi.selectionStart; gtRender(); var q2 = host.querySelector('.gtQ'); q2.focus(); try { q2.setSelectionRange(pos, pos); } catch (e) { } };
  [].forEach.call(host.querySelectorAll('[data-gt-st]'), function (b) { b.onclick = function () { GT.st = b.dataset.gtSt; gtRender(); }; });
  g('.gtX').onclick = function () { gtExport().catch(function (e) { alert(t('xlErr', [e.message])); }); };
}
// Excel colours = the colours of the board (light theme): [fill, font]
var GT_XL = { NC: ['FFE7F6EC', 'FF15803D'], REPEAT: ['FFE6F0FF', 'FF0B5CAD'], EASY: ['FFFFE6C8', 'FFB45309'], NEW: ['FFFDE1EF', 'FFBE185D'], EMPTY: ['FFFDE8E8', 'FFC4202B'], RUN: ['FFF3F4F6', 'FF6B7280'] };
function gtPaint(c, k) { var x = GT_XL[k]; if (!x) return; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: x[0] } }; c.font = { bold: true, color: { argb: x[1] } }; }
// sheet PLAN = the board itself: one row per line (grouped by PU), one column per working day, coloured bars (merged cells) with "style · status"
function gtPlanSheet(wb, X) {
  var ws = wb.addWorksheet('PLAN'), n = X.days.length, thin = { style: 'thin', color: { argb: 'FFD1D5DB' } };
  var h = ws.addRow(['PU', 'Line'].concat(X.days.map(function (d) { return new Date(d); }))); h.font = { bold: true }; h.alignment = { horizontal: 'center' };
  for (var i = 0; i < n; i++) { var c = h.getCell(3 + i); c.numFmt = 'dd/mm'; if (new Date(X.days[i]).getUTCDay() === 1) c.border = { left: { style: 'medium', color: { argb: 'FF6B7280' } } }; }
  ws.getColumn(1).width = 14; ws.getColumn(2).width = 8; for (var k = 0; k < n; k++) ws.getColumn(3 + k).width = 6.5;
  var lines = Object.keys(X.lines).sort(function (a, b) { var pa = puOf(REF.pu || {}, a), pb = puOf(REF.pu || {}, b); return (pa === '?') - (pb === '?') || pa.localeCompare(pb) || a.localeCompare(b); });
  lines.forEach(function (l) {
    var r = ws.addRow([puNameC(puOf(REF.pu || {}, l)), l]), rn = r.number; r.height = 30; r.getCell(2).font = { bold: true };
    var cell = [], k;                                  // per working day: which bar covers it (empty days are drawn over a run, as on the board)
    (X.lines[l] || []).forEach(function (v, vi) { for (k = Math.max(v.i0, 0); k <= Math.min(v.i1, n - 1); k++) cell[k] = { id: 'r' + vi, key: v.running || !v.startIn ? 'RUN' : v.status, text: v.style + '\n' + (v.running || !v.startIn ? t('gtRun') : gtStName(v.status)) }; });
    (X.empty[l] || []).forEach(function (e, ei) { for (k = e.i0; k <= Math.min(e.i1, n - 1); k++) cell[k] = { id: 'e' + ei, key: 'EMPTY', text: t('gtEMPTY') }; });
    for (var i0 = 0; i0 < n;) {
      var c0 = cell[i0]; if (!c0) { i0++; continue; }
      var i1 = i0; while (i1 + 1 < n && cell[i1 + 1] && cell[i1 + 1].id === c0.id) i1++;
      var a = 3 + i0, b = 3 + i1; if (b > a) ws.mergeCells(rn, a, rn, b);
      for (var j = a; j <= b; j++) { var cj = r.getCell(j); gtPaint(cj, c0.key); cj.border = { top: thin, bottom: thin, left: j === a ? thin : undefined, right: j === b ? thin : undefined }; }
      var cc = r.getCell(a); cc.value = c0.text; cc.alignment = { wrapText: true, vertical: 'middle', horizontal: 'left' };
      i0 = i1 + 1;
    }
  });
  ws.views = [{ state: 'frozen', xSplit: 2, ySplit: 1 }];
  // legend
  ws.addRow([]); var lg = ws.addRow([t('gtLegend') || 'Legend']); lg.font = { bold: true };
  ['NC', 'REPEAT', 'EASY', 'NEW', 'EMPTY'].forEach(function (s) { var rr = ws.addRow(['', gtStName(s)]); ws.mergeCells(rr.number, 2, rr.number, 4); gtPaint(rr.getCell(2), s); });
  var rr = ws.addRow(['', t('gtRun')]); ws.mergeCells(rr.number, 2, rr.number, 4); gtPaint(rr.getCell(2), 'RUN');
}
// Excel: PLAN (coloured board) + EVENTS (one row per new style) + BY DAY with live COUNTIFS formulas over EVENTS
async function gtExport() {
  var D = gtData(); if (!D) return; var X = D.X, wb = new ExcelJS.Workbook(); gtPlanSheet(wb, X); var ws = wb.addWorksheet('EVENTS');
  ws.addRow(['Date', 'PU', 'Line', 'Style', 'Previous style', 'Status']).font = { bold: true }; ws.views = [{ state: 'frozen', ySplit: 1 }];
  X.events.slice().sort(function (a, b) { return a.day - b.day || a.pu.localeCompare(b.pu) || a.line.localeCompare(b.line); }).forEach(function (e) { var er = ws.addRow([new Date(e.day), e.pu, e.line, e.style, e.prev || '', gtStName(e.status)]); gtPaint(er.getCell(6), e.status); });
  ws.getColumn(1).numFmt = 'dd/mm/yyyy'; [12, 14, 8, 30, 30, 12].forEach(function (w, i) { ws.getColumn(i + 1).width = w; });
  var n = X.events.length + 1, sm = wb.addWorksheet('BY DAY'), st = ['NC', 'REPEAT', 'EASY', 'NEW', 'EMPTY'], pus = {};
  X.events.forEach(function (e) { pus[e.pu] = 1; }); var pl = Object.keys(pus).sort();
  var smh = sm.addRow(['Date', 'PU', 'New styles (total)'].concat(st.map(gtStName))); smh.font = { bold: true }; st.forEach(function (s, j) { gtPaint(smh.getCell(4 + j), s); }); sm.getColumn(1).numFmt = 'dd/mm/yyyy'; [12, 16, 18, 12, 12, 12, 12, 12].forEach(function (w, i) { sm.getColumn(i + 1).width = w; });
  var cnt = function (pu, d, s) { return X.events.filter(function (e) { return e.day === d && e.status === s && (pu === 'ALL' || e.pu === pu); }).length; }, r = 1;
  ['ALL'].concat(pl).forEach(function (pu) {
    X.days.forEach(function (d) {
      r++; var puc = pu === 'ALL' ? '"*"' : '$B' + r, row = [new Date(d), pu === 'ALL' ? 'ALL' : pu, null].concat(st.map(function (s, j) { return { formula: 'COUNTIFS(EVENTS!$A$2:$A$' + n + ',$A' + r + ',EVENTS!$B$2:$B$' + n + ',' + puc + ',EVENTS!$F$2:$F$' + n + ',"' + gtStName(s) + '")', result: cnt(pu, d, s) }; }));
      row[2] = { formula: 'SUM(D' + r + ':G' + r + ')', result: cnt(pu, d, 'NC') + cnt(pu, d, 'REPEAT') + cnt(pu, d, 'EASY') + cnt(pu, d, 'NEW') }; sm.addRow(row);
    });
  });
  var buf = await wb.xlsx.writeBuffer(), a = document.createElement('a'), d0 = new Date(), p = function (x) { return String(x).padStart(2, '0'); };
  a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = 'PLAN_BOARD_' + d0.getFullYear() + p(d0.getMonth() + 1) + p(d0.getDate()) + '.xlsx'; document.body.appendChild(a); a.click(); a.remove();
}
window.gtOpen = gtOpen;
