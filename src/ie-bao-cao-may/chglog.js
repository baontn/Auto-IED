// ===================== LOG OF MACHINE DATABASE CHANGES BY WEEK (v7.37, requested by the user) =====================
// Every "Lưu MACHINE DATABASE" writes one file data\machinedb\changelog\<time>_<name>.json (without the data folder: localStorage mdb_chglog) with one entry per saved style:
// PU (of the style's first line), NEW (no data before) / UPDATE, source (layout / costing ...), machines before -> after. The board counts DISTINCT styles per week (Monday-Sunday) and PU.
var CHG = { saves: [], loaded: false, weeks: 8, open: '' };
function chgIso(d) { var p = function (x) { return String(x).padStart(2, '0'); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
function chgMonday(at) { var d = new Date(at); if (isNaN(d)) return ''; return chgIso(new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7))); }
function chgSum(set) { var n = 0; Object.keys(set || {}).forEach(function (k) { n += +set[k] || 0; }); return n; }
function chgRecords(items) {
  return items.map(function (it) {
    var o = it.opts[it.sel], fl = it.firstLines && it.firstLines.length ? it.firstLines : (it.lines || []).slice(0, 1), cur = it.current || null, set = o.set || {}, ks = {}, ch = 0;
    Object.keys(set).concat(Object.keys(cur || {})).forEach(function (k) { ks[k] = 1; }); Object.keys(ks).forEach(function (k) { if ((+set[k] || 0) !== (cur ? (+cur[k] || 0) : 0)) ch++; });
    return { style: it.name, pu: fl.length ? (puOf(REF.pu || {}, fl[0]) || '?') : '?', line: fl.join(', '), kind: cur ? 'UPDATE' : 'NEW', source: o.type || '', file: o.file ? (typeof o.file === 'string' ? o.file : (o.file.name || o.file.path || '')) : '', before: cur ? chgSum(cur) : 0, after: chgSum(set), codes: ch };
  });
}
async function chgSave(items, user) {
  var recs = chgRecords(items); if (!recs.length) return;
  var now = new Date(), p = function (x) { return String(x).padStart(2, '0'); }, doc = { version: 1, at: now.toISOString(), by: user || '', items: recs };
  if (LCDIR) {
    var d = await (await LCDIR.getDirectoryHandle('machinedb', { create: true })).getDirectoryHandle('changelog', { create: true });
    var fh = await d.getFileHandle(now.getFullYear() + p(now.getMonth() + 1) + p(now.getDate()) + '-' + p(now.getHours()) + p(now.getMinutes()) + p(now.getSeconds()) + '_' + safeName(user || 'user') + '.json', { create: true }), w = await fh.createWritable();
    await w.write(JSON.stringify(doc, null, 1)); await w.close();
  } else { try { var a = JSON.parse(localStorage.getItem('mdb_chglog') || '[]'); a.push(doc); localStorage.setItem('mdb_chglog', JSON.stringify(a.slice(-300))); } catch (e) { } }
  CHG.loaded = false; chgRefresh();
}
async function chgLoad() {
  var saves = [];
  if (LCDIR) { try { var d = await (await LCDIR.getDirectoryHandle('machinedb')).getDirectoryHandle('changelog'); saves = await readJsonFiles(d, 'machinedb/changelog'); } catch (e) { } }
  try { saves = saves.concat(JSON.parse(localStorage.getItem('mdb_chglog') || '[]')); } catch (e) { }
  CHG.saves = saves; CHG.loaded = true;
}
// one entry per week + PU + style (the latest save of the week); rows sorted by week, PU, style
function chgRows() {
  var m = {};
  CHG.saves.forEach(function (s) { (s.items || []).forEach(function (r) {
    var wk = chgMonday(s.at); if (!wk) return; var k = wk + '|' + r.pu + '|' + skey(r.style), o = m[k];
    if (!o || String(s.at) > String(o.at)) m[k] = Object.assign({}, r, { week: wk, at: s.at, by: s.by });
  }); });
  return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.week.localeCompare(a.week) || (a.pu === '?') - (b.pu === '?') || a.pu.localeCompare(b.pu) || a.style.localeCompare(b.style); });
}
function chgWeekList(rows) {
  var thisWk = chgMonday(new Date()), out = [], d = new Date(thisWk + 'T00:00:00');
  for (var i = 0; i < CHG.weeks; i++) { out.push(chgIso(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 7 * i))); }
  return out;
}
function chgRender() {
  var host = $('chgC'); if (!host) return;
  var rows = chgRows(), wks = chgWeekList(rows), pus = {}; rows.forEach(function (r) { pus[r.pu] = 1; }); var pl = Object.keys(pus).sort(function (a, b) { return (a === '?') - (b === '?') || a.localeCompare(b); });
  var by = {}; rows.forEach(function (r) { var o = by[r.week + '|' + r.pu] = by[r.week + '|' + r.pu] || { n: 0, nw: 0, up: 0 }; o.n++; if (r.kind === 'NEW') o.nw++; else o.up++; });
  var cell = function (o) { return o ? '<b>' + o.n + '</b><div class="muted small">' + o.nw + ' ' + esc(t('dlogNew')) + ' · ' + o.up + ' ' + esc(t('dlogUpd')) + '</div>' : '<span class="muted">–</span>'; };
  var h = '<div class="row"><h3 style="margin:4px 0">' + esc(t('dlogTitle')) + '</h3><span style="margin-left:auto"></span><label class="small">' + esc(t('gtWeeks')) + ' <select class="dlogW">' + [4, 8, 13, 26].map(function (w) { return '<option value="' + w + '"' + (w === CHG.weeks ? ' selected' : '') + '>' + w + '</option>'; }).join('') + '</select></label> <button class="bt-xl dlogX">' + esc(t('lkExport')) + '</button></div>' +
    '<div class="muted small" style="margin:4px 0 8px">' + esc(t('dlogNote')) + '</div>';
  if (!rows.length) { host.innerHTML = h + '<div class="empty">' + esc(t('dlogNone')) + '</div>'; chgBind(host); return; }
  h += '<div class="tw"><table class="pg"><tr><th class="l">' + esc(t('dlogWeek')) + '</th>' + pl.map(function (p) { return '<th>' + esc(puLbl(p)) + '</th>'; }).join('') + '<th>' + esc(t('gtTotal')) + '</th></tr>' +
    wks.map(function (w) {
      var tot = { n: 0, nw: 0, up: 0 }; pl.forEach(function (p) { var o = by[w + '|' + p]; if (o) { tot.n += o.n; tot.nw += o.nw; tot.up += o.up; } });
      return '<tr data-dw="' + w + '" style="cursor:pointer' + (CHG.open === w ? ';background:var(--sel)' : '') + '"><td class="l"><b>' + esc(w) + '</b></td>' + pl.map(function (p) { return '<td>' + cell(by[w + '|' + p]) + '</td>'; }).join('') + '<td>' + cell(tot.n ? tot : null) + '</td></tr>';
    }).join('') + '</table></div>';
  if (CHG.open) {
    var dl = rows.filter(function (r) { return r.week === CHG.open; });
    h += '<h4 style="margin:10px 0 4px">' + esc(t('dlogDetail', [CHG.open, dl.length])) + '</h4><div class="tw" style="max-height:50vh"><table class="pg"><tr><th class="l">PU</th><th class="l">' + esc(t('dlogStyle')) + '</th><th class="l">' + esc(t('dlogLine')) + '</th><th class="l">' + esc(t('dlogKind')) + '</th><th class="l">' + esc(t('dlogSrc')) + '</th><th class="l">' + esc(t('dlogFile')) + '</th><th>' + esc(t('dlogBefore')) + '</th><th>' + esc(t('dlogAfter')) + '</th><th>' + esc(t('dlogCodes')) + '</th><th class="l">' + esc(t('aThBy')) + '</th><th class="l">' + esc(t('aThTime')) + '</th></tr>' +
      dl.map(function (r) { return '<tr><td class="l">' + esc(puLbl(r.pu)) + '</td><td class="l">' + esc(r.style) + '</td><td class="l">' + esc(r.line) + '</td><td class="l"><span class="tag ' + (r.kind === 'NEW' ? 't-info' : 't-warn') + '">' + esc(r.kind === 'NEW' ? t('dlogNew') : t('dlogUpd')) + '</span></td><td class="l">' + esc(r.source) + '</td><td class="l">' + esc(r.file) + '</td><td>' + r.before + '</td><td>' + r.after + '</td><td>' + r.codes + '</td><td class="l">' + esc(r.by) + '</td><td class="l">' + esc(stamp16(r.at)) + '</td></tr>'; }).join('') + '</table></div>';
  }
  host.innerHTML = h; chgBind(host);
}
function chgBind(host) {
  var w = host.querySelector('.dlogW'); if (w) w.onchange = function () { CHG.weeks = +this.value || 8; setTimeout(chgRender, 0); };
  var x = host.querySelector('.dlogX'); if (x) x.onclick = function () { chgExport().catch(function (e) { alert(t('xlErr', [e.message])); }); };
  [].forEach.call(host.querySelectorAll('[data-dw]'), function (tr) { tr.onclick = function () { CHG.open = CHG.open === tr.dataset.dw ? '' : tr.dataset.dw; chgRender(); }; });
}
async function chgRefresh() { if (!CHG.loaded) await chgLoad(); chgRender(); }
// Excel: LOG (one row per week + PU + style) and WEEKLY (COUNTIFS formulas over LOG)
async function chgExport() {
  if (!CHG.loaded) await chgLoad();
  var rows = chgRows().slice().sort(function (a, b) { return a.week.localeCompare(b.week) || a.pu.localeCompare(b.pu) || a.style.localeCompare(b.style); }), wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('LOG');
  ws.addRow(['Week (Monday)', 'PU', 'Style', 'Kind', 'Source', 'Layout file', 'Lines', 'Machines before', 'Machines after', 'Machine codes changed', 'By', 'Saved at']).font = { bold: true }; ws.views = [{ state: 'frozen', ySplit: 1 }];
  rows.forEach(function (r) { ws.addRow([new Date(r.week + 'T00:00:00Z'), r.pu === '?' ? t('noPu') : r.pu, r.style, r.kind, r.source, r.file, r.line, r.before, r.after, r.codes, r.by, r.at ? new Date(r.at) : '']); });
  ws.getColumn(1).numFmt = 'dd/mm/yyyy'; ws.getColumn(12).numFmt = 'dd/mm/yyyy hh:mm'; [14, 14, 30, 9, 10, 34, 14, 10, 10, 12, 14, 18].forEach(function (w, i) { ws.getColumn(i + 1).width = w; });
  var n = rows.length + 1, wk = {}, pus = {}; rows.forEach(function (r) { wk[r.week] = 1; pus[r.pu === '?' ? t('noPu') : r.pu] = 1; });
  var W = Object.keys(wk).sort(), P = Object.keys(pus).sort(), sm = wb.addWorksheet('WEEKLY');
  sm.addRow(['Week (Monday)', 'PU', 'Styles changed', 'NEW', 'UPDATE']).font = { bold: true }; sm.getColumn(1).numFmt = 'dd/mm/yyyy'; [14, 16, 14, 8, 10].forEach(function (w, i) { sm.getColumn(i + 1).width = w; });
  var r0 = 1;
  W.forEach(function (w) { P.concat(['ALL']).forEach(function (p) {
    r0++; var sel = rows.filter(function (r) { return r.week === w && (p === 'ALL' || (r.pu === '?' ? t('noPu') : r.pu) === p); }), pc = p === 'ALL' ? '"*"' : '$B' + r0;
    var f = function (kind) { return 'COUNTIFS(LOG!$A$2:$A$' + n + ',$A' + r0 + ',LOG!$B$2:$B$' + n + ',' + pc + (kind ? ',LOG!$D$2:$D$' + n + ',"' + kind + '"' : '') + ')'; };
    sm.addRow([new Date(w + 'T00:00:00Z'), p, { formula: f(''), result: sel.length }, { formula: f('NEW'), result: sel.filter(function (r) { return r.kind === 'NEW'; }).length }, { formula: f('UPDATE'), result: sel.filter(function (r) { return r.kind === 'UPDATE'; }).length }]);
  }); });
  var buf = await wb.xlsx.writeBuffer(), a = document.createElement('a'), d0 = new Date(), p2 = function (x) { return String(x).padStart(2, '0'); };
  a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = 'DB_CHANGE_LOG_' + d0.getFullYear() + p2(d0.getMonth() + 1) + p2(d0.getDate()) + '.xlsx'; document.body.appendChild(a); a.click(); a.remove();
}
window.chgRefresh = chgRefresh;
