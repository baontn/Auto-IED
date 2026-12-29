// ===================== EXPORT FOR POWER BI (v7.39, requested by the user) =====================
// Writes flat UTF-8 CSV files (with BOM, comma separated, ISO dates, fixed column names) into data\powerbi\ so ONE Power BI report keeps working week after week.
// Tables: Checks, CheckDetails, Variations, DbChanges, Reviews, Actions, PlanEvents. Nothing leaves the PC; the PowerBI\*.pq files read these CSV files.
var PBI = { last: null, busy: false };
function pbiCsv(cols, rows) {
  var q = function (v) { if (v === null || v === undefined) return ''; v = String(v); return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  return '﻿' + [cols.join(',')].concat(rows.map(function (r) { return cols.map(function (c) { return q(r[c]); }).join(','); })).join('\r\n') + '\r\n';
}
// scalar fields of a record (arrays of scalars joined by ';'), used for the tables whose shape is open (variations, reviews, actions)
function pbiFlat(o) {
  var r = {}; Object.keys(o || {}).forEach(function (k) { var v = o[k]; if (v === null || v === undefined) return;
    if (Array.isArray(v)) { if (v.every(function (x) { return typeof x !== 'object'; })) r[k] = v.join(';'); } else if (typeof v !== 'object') r[k] = v; });
  return r;
}
function pbiCols(rows, first) { var m = {}, out = (first || []).slice(); out.forEach(function (c) { m[c] = 1; }); rows.forEach(function (r) { Object.keys(r).forEach(function (k) { if (!m[k]) { m[k] = 1; out.push(k); } }); }); return out; }
function pbiDay(s) { var d = new Date(s); return isNaN(d) ? '' : chgIso(d); }
async function pbiRead(path) {
  var d = LCDIR; try { path.split('/').forEach(function () { }); for (var i = 0; i < path.split('/').length; i++) d = await d.getDirectoryHandle(path.split('/')[i]); return await readJsonFiles(d); } catch (e) { return []; }
}
async function pbiTables() {
  var T = {}, val = await pbiRead('validations'), vr = await pbiRead('variations'), rv = await pbiRead('prep/reviews'), ac = await pbiRead('prep/actions');
  var puName = function (l) { return puOf(REF.pu || {}, l) || '?'; };
  var vals = val.filter(function (v) { return v && v.style; });
  T.Checks = { cols: ['valId', 'style', 'status', 'pu', 'user', 'role', 'savedAt', 'savedDate', 'layoutType', 'layoutFiles', 'selfCheck', 'groupDiffCount', 'comment'], rows: vals.map(function (v) {
    var f = pbiFlat(v); f.savedDate = pbiDay(v.savedAt); return f; }) };
  var det = []; vals.forEach(function (v) { (v.details || []).forEach(function (d) { det.push({ valId: v.valId, style: v.style, status: v.status, pu: v.pu, machine: d.machine, group: d.group, db: d.db, lay: d.lay, diff: d.diff, result: d.result }); }); });
  T.CheckDetails = { cols: ['valId', 'style', 'status', 'pu', 'machine', 'group', 'db', 'lay', 'diff', 'result'], rows: det };
  var vrr = vr.map(pbiFlat); vrr.forEach(function (r) { r.savedDate = pbiDay(r.at || r.savedAt); }); T.Variations = { cols: pbiCols(vrr, ['style', 'action', 'pu', 'by', 'at', 'savedDate']), rows: vrr };
  await chgLoad(); var ch = []; CHG.saves.forEach(function (s) { (s.items || []).forEach(function (it) { ch.push({ week: chgMonday(s.at), savedAt: s.at, savedDate: pbiDay(s.at), by: s.by, style: it.style, pu: it.pu, line: it.line, kind: it.kind, source: it.source, file: it.file, before: it.before, after: it.after, codes: it.codes }); }); });
  T.DbChanges = { cols: ['week', 'savedAt', 'savedDate', 'by', 'style', 'pu', 'line', 'kind', 'source', 'file', 'before', 'after', 'codes'], rows: ch };
  var rr = rv.map(function (r) { var f = pbiFlat(r), p = String(r.key || '').split('|'); f.line = p[0] || ''; f.fromStyle = p[1] || ''; f.toStyle = p[2] || ''; f.group = f.group || p[3] || ''; f.pu = puName(f.line); return f; });
  T.Reviews = { cols: pbiCols(rr, ['key', 'line', 'pu', 'fromStyle', 'toStyle', 'group', 'decision', 'qty', 'prepDays', 'loadDate', 'reason', 'by', 'at']), rows: rr };
  var last = {}; ac.forEach(function (a) { if (a && a.id && (!last[a.id] || String(a.at) > String(last[a.id].at))) last[a.id] = a; });
  var aa = Object.keys(last).map(function (k) { return pbiFlat(last[k]); }); T.Actions = { cols: pbiCols(aa, ['id', 'group', 'type', 'qty', 'from', 'to', 'pu', 'line', 'style', 'n', 'status', 'note', 'by', 'at']), rows: aa };
  var ev = [], base = gtBase();
  if (base && base.dates && base.dates.length) { var W = base.dates.filter(function (d) { return new Date(d).getUTCDay() !== 0; });
    var X = planRuns(base, W[0], W[W.length - 1], gtClassifier(), puName);
    X.events.forEach(function (e) { ev.push({ date: gtIso(e.day), pu: e.pu, line: e.line, style: e.style, previousStyle: e.prev || '', status: e.status, statusName: { NC: 'Not change', REPEAT: 'Repeat', EASY: 'Easy', NEW: 'New' }[e.status] || e.status }); }); }
  T.PlanEvents = { cols: ['date', 'pu', 'line', 'style', 'previousStyle', 'status', 'statusName'], rows: ev };
  return T;
}
async function pbiExport() {
  if (!LCDIR) { $('pbiNote').textContent = t('pbiNeedDir'); return; }
  var T = await pbiTables(), d = await LCDIR.getDirectoryHandle('powerbi', { create: true }), sum = [];
  var names = Object.keys(T);
  for (var i = 0; i < names.length; i++) {          // one file after the other (shared path cursor in the test mock)
    var n = names[i], fh = await d.getFileHandle(n + '.csv', { create: true }), w = await fh.createWritable(); await w.write(pbiCsv(T[n].cols, T[n].rows)); await w.close(); sum.push(n + ' ' + T[n].rows.length);
  }
  PBI.last = { at: new Date().toISOString(), sum: sum }; pbiRender();
}
function pbiRender() {
  var h = $('pbiC'); if (!h) return;
  h.innerHTML = '<h3>' + esc(t('pbiTitle')) + '</h3><div class="muted small">' + esc(t('pbiNote')) + '</div><div class="row" style="margin:8px 0"><button class="primary" id="pbiGo">' + esc(t('pbiBtn')) + '</button><span class="muted" id="pbiNote">' +
    (PBI.last ? esc(t('pbiDone') + ' ' + PBI.last.sum.join(' · ')) : '') + '</span></div>';
  $('pbiGo').onclick = function () { window.pbiExport().catch(function (e) { $('pbiNote').textContent = e.message; }); };
}
window.pbiTables = pbiTables;
