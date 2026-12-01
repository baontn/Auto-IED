// ===================== SIMILAR LAYOUTS board (v7.29, decided with the user) =====================
// Match = the same layout file covers the styles (Consolidator's layout scan) or IE Tech confirmed "same layout" while reviewing a changeover (prep/shared).
// Potential Match = the first 14 characters of the style name are equal (VSS26-00133-2301 / VSS26-00133-2302). A LIST for the Consolidator to read and export: IE Tech has nothing to do here.
var LK = { rows: [], level: '', q: '', inPlan: true, pu: '', pct: 70 };
try { var _lp = +localStorage.getItem('mdb_lkpct'); if (_lp >= 30 && _lp <= 100) LK.pct = _lp; } catch (e) { }
function lkPlan() {                                                       // styles of the plan: lines and first day
  var out = {}, A = REF.planRows; if (!A || !A.length) return out;
  var h = A[0], li = findCol(h, 'Line'), di = findCol(h, 'Date'), si = findCol(h, 'Style No');
  A.slice(1).forEach(function (r) {
    var s = String(r[si] == null ? '' : r[si]).trim(); if (!s || /^(not\s*set\s*up|n\/a|-)$/i.test(s)) return; var k = baseKey(s), d = r[di], ms = d instanceof Date ? Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) : null, l = String(r[li]).trim();
    var o = out[k] = out[k] || { name: s, lines: [], first: null }; if (l && o.lines.indexOf(l) < 0) o.lines.push(l); if (ms != null && (o.first == null || ms < o.first)) o.first = ms;
  });
  return out;
}
function lkFiles() { return DONE.length ? DONE : Object.keys(PREV || {}).map(function (p) { return { path: p, name: p.split('/').pop(), status: PREV[p].status || 'OK', units: PREV[p].units || [], type: PREV[p].type || '', obd: PREV[p].obd || 0 }; }); }
async function lkOpen() {
  if (typeof LCDIR !== 'undefined' && LCDIR) { try { PS.shared = await pReadDir(LCDIR, 'prep/shared'); } catch (e) { } }       // the latest "same layout" confirmations of IE Tech
  lkRender();
}
// machine profiles (machine group -> quantity) of the MACHINE DATABASE incl. the changes just approved; only = { baseKey: 1 } limits it (e.g. the plan styles sent with a proposal)
function lkProfiles(only) {
  var db = REF.db && typeof effDb === 'function' ? effDb() : null, out = {}; if (!db || !db.byKey) return out;
  Object.keys(db.byKey).forEach(function (k) {
    var e = db.byKey[k], nm = e.name || k, bk = baseKey(nm); if (only && !only[bk]) return;
    var g = toGroups(e.set, REF.groups || {}), p = {}; Object.keys(g).forEach(function (n) { if (g[n]) p[n.indexOf('? ') === 0 ? n.slice(2) : n] = g[n]; });
    if (Object.keys(p).length) out[bk] = { name: nm, prof: p };
  });
  return out;
}
function lkRows() { return layoutLike(lkFiles(), PS.shared || [], lkPlan(), { inPlan: LK.inPlan, profiles: lkProfiles(), pct: LK.pct }); }
function lkPuOf(r) { return r.lines.map(function (l) { return puOf(REF.pu || {}, l); }).filter(function (p, i, a) { return p && a.indexOf(p) === i; }); }
function lkDay(ms) { return ms == null ? '' : new Date(ms).toISOString().slice(0, 10); }
function lkSource(r) { return r.level === 'MATCH' ? r.source.split('+').map(function (x) { return t('lkSrc_' + x); }).join(' + ') : ''; }
function lkLvName(l) { return t('lv' + l); }
function lkFilter(rows) {
  var q = (LK.q || '').trim().toUpperCase(), keep = {};
  rows.forEach(function (r) { if ((!LK.level || r.level === LK.level) && (!LK.pu || lkPuOf(r).indexOf(LK.pu) >= 0) && (!q || (r.style + ' ' + r.files.join(' ') + ' ' + r.key14).toUpperCase().indexOf(q) >= 0)) keep[r.level + r.gid] = 1; });
  return rows.filter(function (r) { return keep[r.level + r.gid]; });            // a group is kept whole when any of its rows matches
}
function lkRender() {
  var host = $('lkC'); if (!host) return;
  var all = lkRows(), rows = lkFilter(all), g = function (L, rs) { return rs.filter(function (r) { return r.level === L && r.firstRow; }).length; }, st = function (L, rs) { return rs.filter(function (r) { return r.level === L; }).length; };
  var nFiles = lkFiles().filter(function (f) { return f.status === 'OK'; }).length, pus = {}; all.forEach(function (r) { lkPuOf(r).forEach(function (p) { pus[p] = 1; }); });
  var h = '<div class="card"><div class="row"><h3 style="margin:4px 0">' + esc(t('lkTitle')) + '</h3><span style="margin-left:auto"></span><button id="lkX">⬇ ' + esc(t('lkExport')) + '</button></div>' +
    '<div class="muted small" style="margin:4px 0 8px">' + esc(t('lkNote')) + '</div>' +
    (nFiles ? '' : '<div class="st-bad small" style="margin:4px 0">⚠ ' + esc(t('lkNoScan')) + '</div>') + (REF.planRows ? '' : '<div class="st-bad small" style="margin:4px 0">⚠ ' + esc(t('lkNoPlan')) + '</div>') + (REF.db ? '' : '<div class="st-bad small" style="margin:4px 0">⚠ ' + esc(t('lkNoDb')) + '</div>') +
    '<div class="views" style="margin:6px 0"><button class="v-same" disabled style="opacity:1;cursor:default"><b>' + g('MATCH', all) + '</b>' + esc(t('lkKpiMatch', [st('MATCH', all)])) + '</button><button class="v-issues" disabled style="opacity:1;cursor:default"><b>' + g('POTENTIAL', all) + '</b>' + esc(t('lkKpiPot', [st('POTENTIAL', all)])) + '</button><button class="v-checked" disabled style="opacity:1;cursor:default"><b>' + g('COMPATIBLE', all) + '</b>' + esc(t('lkKpiCom', [st('COMPATIBLE', all)])) + '</button></div>' +
    '<div class="row" style="gap:8px;flex-wrap:wrap;margin:6px 0"><div class="chips"><button data-lk-lv="" class="' + (LK.level === '' ? 'on' : '') + '">' + esc(t('lkAll')) + '</button><button data-lk-lv="MATCH" class="' + (LK.level === 'MATCH' ? 'on' : '') + '">' + esc(lkLvName('MATCH')) + '</button><button data-lk-lv="POTENTIAL" class="' + (LK.level === 'POTENTIAL' ? 'on' : '') + '">' + esc(lkLvName('POTENTIAL')) + '</button><button data-lk-lv="COMPATIBLE" class="' + (LK.level === 'COMPATIBLE' ? 'on' : '') + '">' + esc(lkLvName('COMPATIBLE')) + '</button></div>' +
    '<label class="small">' + esc(t('lkPct')) + ' <input type="number" id="lkPct" min="30" max="100" value="' + LK.pct + '" style="width:64px"> %</label>' +
    '<label class="small"><input type="checkbox" id="lkPlan"' + (LK.inPlan ? ' checked' : '') + '> ' + esc(t('lkInPlan')) + '</label>' +
    '<select id="lkPu"><option value="">' + esc(t('idleAllPU')) + '</option>' + Object.keys(pus).sort().map(function (p) { return '<option value="' + esc(p) + '"' + (p === LK.pu ? ' selected' : '') + '>' + esc(puNameC(p)) + '</option>'; }).join('') + '</select>' +
    '<input type="text" id="lkQ" placeholder="' + esc(t('lkSearch')) + '" value="' + esc(LK.q) + '" style="min-width:220px"></div>' +
    '<div class="tw" style="max-height:66vh"><table class="pg lk"><colgroup><col style="width:11%"><col style="width:9%"><col style="width:16%"><col style="width:8%"><col style="width:7%"><col style="width:14%"><col style="width:6%"><col style="width:8%"><col style="width:8%"><col style="width:13%"></colgroup><tr><th class="l">' + esc(t('lkColLevel')) + '</th><th class="l">' + esc(t('lkColKey')) + '</th><th class="l">' + esc(t('pgStyle')) + '</th><th class="l">' + esc(t('pgLine')) + '</th><th>' + esc(t('lkColFirst')) + '</th><th class="l">' + esc(t('lkColFiles')) + '</th><th>' + esc(t('lkColType')) + '</th><th class="l">' + esc(t('lkColSrc')) + '</th><th class="l">' + esc(t('lkColConf')) + '</th><th class="l">' + esc(t('lkColMach')) + '</th></tr>';
  rows.forEach(function (r) {
    var lvl = '<span class="tag ' + (r.level === 'MATCH' ? 't-ok' : r.level === 'COMPATIBLE' ? 't-info' : 't-warn') + '">' + esc(lkLvName(r.level)) + '</span>';
    h += '<tr' + (r.firstRow ? ' style="border-top:2px solid var(--line)"' : '') + '><td class="l">' + (r.firstRow ? lvl + ' <span class="muted small">' + esc(t('lkGroupOf', [r.size])) + '</span>' : '') + '</td><td class="l">' + (r.firstRow ? esc(r.key14 || r.matchId || (r.level === 'COMPATIBLE' ? r.cust : '')) : '') + '</td><td class="l"><b>' + esc(r.style) + '</b>' + (r.level === 'POTENTIAL' && r.matchId ? ' <span class="muted small">(' + esc(r.matchId) + ')</span>' : '') + '</td><td class="l">' + esc(r.lines.slice(0, 4).join(', ') + (r.lines.length > 4 ? ' …' : '')) + (r.lines.length ? ' <span class="muted small">' + esc(lkPuOf(r).join(', ')) + '</span>' : '') + '</td><td>' + esc(lkDay(r.planFirst)) + '</td><td class="l fl" title="' + esc(r.files.join(' · ')) + '">' + esc(r.files.join(' · ')) + '</td><td>' + esc(r.types + (r.obd ? ' · OBD ' + r.obd : '')) + '</td><td class="l">' + esc(lkSource(r)) + '</td><td class="l">' + esc(r.confirm) + '</td><td class="l">' + (r.level === 'COMPATIBLE' ? (r.firstRow ? '<span class="muted small">' + esc(t('lkAnchor')) + (r.more ? ' · ' + esc(t('lkMore', [r.more])) : '') + '</span>' : '<b>' + r.pct + '%</b> <span class="muted small">' + esc(r.diff) + '</span>') : '') + '</td></tr>';
  });
  if (!rows.length) h += '<tr><td class="l muted" colspan="10">' + esc(t('lkNone')) + '</td></tr>';
  host.innerHTML = h + '</table></div></div>';
  [].forEach.call(host.querySelectorAll('[data-lk-lv]'), function (b) { b.onclick = function () { LK.level = b.dataset.lkLv; lkRender(); }; });
  $('lkPlan').onchange = function () { LK.inPlan = this.checked; setTimeout(lkRender, 0); };
  $('lkPu').onchange = function () { LK.pu = this.value; setTimeout(lkRender, 0); };
  $('lkPct').onchange = function () { var v = Math.min(100, Math.max(30, +this.value || 70)); LK.pct = v; try { localStorage.setItem('mdb_lkpct', String(v)); } catch (e) { } setTimeout(lkRender, 0); };
  var q = $('lkQ'); q.oninput = function () { LK.q = q.value; var pos = q.selectionStart; lkRender(); var q2 = $('lkQ'); q2.focus(); try { q2.setSelectionRange(pos, pos); } catch (e) { } };
  $('lkX').onclick = function () { lkExport().catch(function (e) { alert(t('xlErr', [e.message])); }); };
}
// Excel: flat LIST (one row per style, the group id repeats) + SUMMARY with live formulas over the list
async function lkExport() {
  var rows = lkFilter(lkRows()), wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('LIST'), head = ['Level', 'Group', 'Key (14)', 'Match id', 'Style', 'In plan', 'Lines', 'PU', 'First day in plan', 'Layout files', 'Type', 'OBD', 'Source', 'IE Tech confirmed', 'First row of group', 'Customer', 'Machine match %', 'Machine differences'];
  ws.addRow(head).font = { bold: true }; ws.views = [{ state: 'frozen', ySplit: 1 }];
  rows.forEach(function (r) { ws.addRow([lkLvName(r.level), r.gid, r.key14, r.matchId, r.style, r.inPlan ? 'Y' : '', r.lines.join(', '), lkPuOf(r).join(', '), lkDay(r.planFirst), r.files.join(' · '), r.types, r.obd || null, lkSource(r), r.confirm, r.firstRow, r.cust, r.level === 'COMPATIBLE' && !r.firstRow ? r.pct : null, r.diff || '']); });
  [16, 9, 16, 9, 30, 8, 18, 14, 14, 40, 10, 8, 14, 20, 8, 10, 12, 26].forEach(function (w, i) { ws.getColumn(i + 1).width = w; });
  var n = rows.length + 1, sm = wb.addWorksheet('SUMMARY'); sm.addRow(['', lkLvName('MATCH'), lkLvName('POTENTIAL'), lkLvName('COMPATIBLE')]).font = { bold: true };
  var cnt = function (L, i) { return rows.filter(function (x) { return x.level === L && (i === 0 ? x.firstRow : i === 1 ? true : x.inPlan); }).length; };
  [['Groups', 'SUMIFS(LIST!$O$2:$O$' + n + ',LIST!$A$2:$A$' + n + ',"%L")'], ['Styles', 'COUNTIFS(LIST!$A$2:$A$' + n + ',"%L")'], ['Styles in the plan', 'COUNTIFS(LIST!$A$2:$A$' + n + ',"%L",LIST!$F$2:$F$' + n + ',"Y")']].forEach(function (d, i) {
    sm.addRow([d[0], { formula: d[1].replace('%L', lkLvName('MATCH')), result: cnt('MATCH', i) }, { formula: d[1].replace('%L', lkLvName('POTENTIAL')), result: cnt('POTENTIAL', i) }, { formula: d[1].replace('%L', lkLvName('COMPATIBLE')), result: cnt('COMPATIBLE', i) }]);
  });
  sm.getColumn(1).width = 22; sm.getColumn(2).width = 12; sm.getColumn(3).width = 18; sm.getColumn(4).width = 14;
  var buf = await wb.xlsx.writeBuffer(), a = document.createElement('a'), d0 = new Date(), p = function (x) { return String(x).padStart(2, '0'); };
  a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = 'SIMILAR_LAYOUTS_' + d0.getFullYear() + p(d0.getMonth() + 1) + p(d0.getDate()) + '.xlsx'; document.body.appendChild(a); a.click(); a.remove();
}
window.lkOpen = lkOpen;
