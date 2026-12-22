// ===================== Supervisor Dashboard: folder reading + screen =====================
var S = { dir: null, d: null, files: 0 };
function $(id) { return document.getElementById(id); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function fmt(n, d) { return n == null || isNaN(n) ? '–' : Number(n).toLocaleString(undefined, { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
function dt(ms) { if (ms == null) return '–'; var d = new Date(ms), p = function (x) { return (x < 10 ? '0' : '') + x; }; return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear(); }
function dtm(ms) { if (ms == null) return '–'; var d = new Date(ms), p = function (x) { return (x < 10 ? '0' : '') + x; }; return dt(ms) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); }
// remembered folder handle (IndexedDB of this page only)
function idb() { return new Promise(function (res, rej) { var q = indexedDB.open('supdash', 1); q.onupgradeneeded = function () { q.result.createObjectStore('kv'); }; q.onsuccess = function () { res(q.result); }; q.onerror = function () { rej(q.error); }; }); }
async function kvGet(k) { try { var db = await idb(); return await new Promise(function (r) { var q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = function () { r(q.result); }; q.onerror = function () { r(null); }; }); } catch (e) { return null; } }
async function kvSet(k, v) { try { var db = await idb(); await new Promise(function (r) { var tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = r; tx.onerror = r; }); } catch (e) { } }
async function sub(root, path) { var d = root; try { for (var p of path.split('/')) d = await d.getDirectoryHandle(p); return d; } catch (e) { return null; } }
async function listFiles(dir, ext) { var out = []; if (!dir) return out; try { for await (var e of dir.values()) if (e.kind === 'file' && e.name.toLowerCase().slice(-ext.length) === ext) out.push(e); } catch (x) { } return out; }
async function pool(items, fn) { var i = 0, out = []; async function w() { while (i < items.length) { var it = items[i++]; try { var r = await fn(it); if (r != null) out.push(r); } catch (e) { } } } var ws = []; for (var k = 0; k < Math.min(16, items.length); k++) ws.push(w()); await Promise.all(ws); return out; }
async function readJson(root, path) { var fs = await listFiles(await sub(root, path), '.json'); S.files += fs.length; return pool(fs, async function (f) { return JSON.parse(await (await f.getFile()).text()); }); }
async function readJsonl(root, path, tool) { var fs = await listFiles(await sub(root, path), '.jsonl'); S.files += fs.length; var all = await pool(fs, async function (f) { var o = []; (await (await f.getFile()).text()).split(/\r?\n/).forEach(function (l) { if (l.trim()) { try { var j = JSON.parse(l); j.tool = tool; o.push(j); } catch (e) { } } }); return o; }); return [].concat.apply([], all); }
async function readOne(root, name) { try { return JSON.parse(await (await (await root.getFileHandle(name)).getFile()).text()); } catch (e) { return null; } }

async function load() {
  if (!S.dir) { $('msg').textContent = t('needDir'); render(); return; }
  $('msg').textContent = t('loading'); S.files = 0;
  try {
    var r = await Promise.all([readJson(S.dir, 'validations'), readJson(S.dir, 'variations'), readJsonl(S.dir, 'activity', 'LC'), readJson(S.dir, 'prep/proposals'), readJson(S.dir, 'prep/reviews'), readJson(S.dir, 'prep/complete'), readJson(S.dir, 'prep/actions'),
      readJson(S.dir, 'sam_saving/styles'), readJsonl(S.dir, 'sam_saving/activity', 'SAM'), (async function () { var s = await sub(S.dir, 'sam_saving'); return (s && await readOne(s, 'style_plan.json')) || await readOne(S.dir, 'style_plan.json') || await readOne(S.dir, 'stylePlan.json'); })()]);
    S.d = { vals: r[0], vars: r[1], lcAct: r[2], props: r[3], revs: r[4], comp: r[5], acts: r[6], saved: r[7], samAct: r[8], plan: r[9] || { styles: {} } };
    $('msg').textContent = t('loaded', [S.files, dtm(Date.now())]);
  } catch (e) { $('msg').textContent = t('err', [e.message]); S.d = null; }
  render();
}
async function connect() {
  try { S.dir = await showDirectoryPicker({ mode: 'read' }); await kvSet('dir', S.dir); } catch (e) { return; }
  load();
}
async function reconnect() {
  var h = await kvGet('dir'); if (!h) return;
  try { var p = await h.queryPermission({ mode: 'read' }); if (p === 'granted') { S.dir = h; return; } if (p === 'prompt') { S.pending = h; } } catch (e) { }
}
function from() { var d = +$('fPer').value; return d ? Date.now() - d * 864e5 : null; }
function bars(list, key, label) {          // weekly bars (inline SVG)
  if (!list.length) return '<div class="empty">' + esc(t('empty')) + '</div>';
  var max = Math.max.apply(null, list.map(function (x) { return x[key]; })) || 1, w = 34, h = 90, W = list.length * w + 10;
  return '<svg width="' + W + '" height="' + (h + 30) + '" role="img">' + list.map(function (x, i) { var bh = Math.round(x[key] / max * h); return '<rect x="' + (6 + i * w) + '" y="' + (h - bh + 4) + '" width="' + (w - 8) + '" height="' + bh + '" fill="var(--accent)"><title>' + esc(label(x)) + '</title></rect><text x="' + (6 + i * w) + '" y="' + (h + 18) + '">' + esc(dt(x.week).slice(0, 5)) + '</text><text x="' + (6 + i * w) + '" y="' + (h - bh) + '">' + fmt(x[key], x[key] < 100 ? 1 : 0) + '</text>'; }).join('') + '</svg>';
}
function kpi(label, val, cls, note) { return '<div class="kpi ' + (cls || '') + '"><div class="muted small">' + esc(label) + '</div><div class="big">' + val + '</div>' + (note ? '<div class="muted small">' + esc(note) + '</div>' : '') + '</div>'; }
function table(head, rows, cls) { return '<div class="scroll"><table><thead><tr>' + head.map(function (h, i) { return '<th' + (cls && cls[i] ? ' class="n"' : '') + '>' + esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>' + (rows.length ? rows.map(function (r) { return '<tr>' + r.map(function (c, i) { return '<td' + (cls && cls[i] ? ' class="n"' : '') + '>' + c + '</td>'; }).join('') + '</tr>'; }).join('') : '<tr><td colspan="' + head.length + '" class="empty">' + esc(t('empty')) + '</td></tr>') + '</tbody></table></div>'; }
function puList(d) { var s = {}; (d.vals || []).forEach(function (v) { if (v.pu) s[v.pu] = 1; }); (d.props || []).forEach(function (p) { (p.rows || []).forEach(function (r) { if (r.pu) s[r.pu] = 1; }); });
  var lu = (d.plan && d.plan.lineUnit) || {}; Object.keys(lu).forEach(function (k) { s[lu[k]] = 1; }); return Object.keys(s).sort(); }
function fillPu(d) { var cur = $('fPu').value, l = puList(d); $('fPu').innerHTML = '<option value="">' + esc(t('allPu')) + '</option>' + l.map(function (p) { return '<option' + (p === cur ? ' selected' : '') + '>' + esc(p) + '</option>'; }).join(''); }

function render() {
  [].forEach.call(document.querySelectorAll('[data-t]'), function (e) { e.textContent = t(e.dataset.t); });
  [].forEach.call(document.querySelectorAll('.lang [data-lang]'), function (b) { b.classList.toggle('on', b.dataset.lang === LANG); });
  var host = $('main'), d = S.d; if (!d) { host.innerHTML = '<div class="card"><div class="empty">' + esc(t('needDir')) + '</div></div>'; return; }
  fillPu(d); var pu = $('fPu').value, fr = from(), now = Date.now();
  var sam = SD.samSummary(d.saved, d.plan, { pu: pu, from: fr, now: now }), lc = SD.lcSummary(d.vals, d.vars, { pu: pu, from: fr, now: now }), pr = SD.prepSummary(d.props, d.revs, d.comp, d.acts, { pu: pu, now: now });
  var urgent = sam.pending.filter(function (x) { return x.daysLeft <= 3; }).length, planned = pr.actions.byStatus.PLANNED || 0;
  var h = '<div class="card"><h2>' + esc(t('ovTitle')) + '</h2><div class="kpis">' + kpi(t('ovSam'), fmt(sam.saving, 1), 'ok', sam.n + ' ' + t('styles').toLowerCase()) + kpi(t('ovFail'), lc.FAIL, lc.FAIL ? 'bad' : 'ok') + kpi(t('ovPend'), pr.PENDING, pr.PENDING ? 'warn' : 'ok') + kpi(t('ovOver'), pr.overdue, pr.overdue ? 'bad' : 'ok') + kpi(t('ovAct'), planned, planned ? 'warn' : 'ok') + kpi(t('ovCost'), sam.pending.length, urgent ? 'bad' : sam.pending.length ? 'warn' : 'ok', urgent ? urgent + ' ≤ 3' + t('d') : '') + '</div></div>';
  // ---- SAM Saving
  h += '<div class="card"><h2>' + esc(t('samTitle')) + ' <a class="homebtn small" href="../sam-saving/SamSaving.html">' + esc(t('openTool')) + '</a></h2><div class="muted small">' + esc(t('samNote')) + '</div><div class="kpis">' +
    kpi(t('kStyles'), sam.n) + kpi(t('kSaving'), fmt(sam.saving, 1)) + kpi(t('kPct'), fmt(sam.pct, 1) + ' %') + kpi(t('kSah'), fmt(sam.sah, 1), '', t('kSahNote')) + kpi(t('kCover'), sam.plan.saved + ' / ' + sam.plan.total, '', sam.plan.total ? fmt(sam.plan.saved / sam.plan.total * 100, 0) + ' %' : '') + kpi(t('kLast'), sam.last ? dt(sam.last.at) : '–', '', sam.last ? sam.last.by : '') + '</div><div class="cols"><div><h3>' + esc(t('week')) + ' · ' + esc(t('saving')) + '</h3>' +
    bars(sam.byWeek, 'saving', function (x) { return dt(x.week) + ': ' + fmt(x.saving, 1) + ' / ' + x.n; }) + '<h3>' + esc(t('person')) + '</h3>' +
    table([t('person'), t('styles'), t('saving'), t('pct'), t('sah'), t('last')], sam.byPerson.map(function (p) { return [esc(p.name), p.n, fmt(p.saving, 1), fmt(p.pct, 1), fmt(p.sah, 1), dt(p.last)]; }), [0, 1, 1, 1, 1, 0].map(function (x, i) { return i > 0 && i < 5; })) +
    '</div><div><h3>' + esc(t('puCol')) + '</h3>' + table([t('puCol'), t('planned'), t('saved'), t('saving'), t('sah')], sam.byPU.map(function (b) { return [esc(b.pu), b.planned, b.n, fmt(b.saving, 1), fmt(b.sah, 1)]; }), [0, 1, 1, 1, 1]) +
    '<h3>' + esc(t('pendTitle', [14])) + '</h3>' + table([t('style'), t('puCol'), t('customer'), t('first'), t('left'), t('qty')], sam.pending.slice(0, 80).map(function (x) { return [esc(x.style), esc(x.pu), esc(x.customer), dt(x.first), '<span class="tag ' + (x.daysLeft < 0 ? 't-bad' : x.daysLeft <= 3 ? 't-bad' : x.daysLeft <= 7 ? 't-warn' : 't-info') + '">' + (x.daysLeft < 0 ? esc(t('overdue')) : x.daysLeft + t('d')) + '</span>', fmt(x.qty)]; }), [0, 0, 0, 0, 0, 1]) + '</div></div></div>';
  // ---- Layout Check
  h += '<div class="card"><h2>' + esc(t('lcTitle')) + ' <a class="homebtn small" href="../layout-check/LayoutCheck.html">' + esc(t('openTool')) + '</a></h2><div class="muted small">' + esc(t('lcNote')) + '</div><div class="kpis">' + kpi(t('lcTotal'), lc.total) + kpi(t('lcPass'), lc.PASS, 'ok') + kpi(t('lcAcc'), lc.ACCEPTED, lc.ACCEPTED ? 'warn' : '') + kpi(t('lcFail'), lc.FAIL, lc.FAIL ? 'bad' : 'ok') + kpi(t('lcRecent'), lc.recent) + kpi(t('lcOpen'), lc.openActs, lc.openActs ? 'warn' : 'ok') + '</div><div class="cols"><div><h3>' + esc(t('failTitle')) + '</h3>' +
    table([t('style'), t('puCol'), t('by'), t('age'), t('rounds')], lc.fails.slice(0, 80).map(function (f) { return [esc(f.style), esc(f.pu), esc(f.by), '<span class="tag ' + (f.age > 3 ? 't-bad' : 't-warn') + '">' + (f.age == null ? '–' : f.age) + '</span>', f.rounds >= 2 ? '<span class="tag t-bad" title="' + esc(t('flag')) + '">' + f.rounds + '</span>' : f.rounds]; }), [0, 0, 0, 0, 1]) +
    '</div><div><h3>' + esc(t('puCol')) + '</h3>' + table([t('puCol'), t('lcPass'), t('lcAcc'), t('lcFail')], lc.byPU.map(function (b) { return [esc(b.pu), b.PASS, b.ACCEPTED, b.FAIL]; }), [0, 1, 1, 1]) + '<h3>' + esc(t('person')) + '</h3>' +
    table([t('person'), t('lcTotal'), t('lcPass'), t('lcAcc'), t('lcFail')], lc.byPerson.map(function (p) { return [esc(p.name), p.n, p.PASS, p.ACCEPTED, p.FAIL]; }), [0, 1, 1, 1, 1]) + '<h3>' + esc(t('lcActs')) + '</h3>' + table(['', '#'], Object.keys(lc.acts).sort().map(function (k) { return [esc(k), lc.acts[k]]; }), [0, 1]) + '</div></div></div>';
  // ---- IBM prep
  h += '<div class="card"><h2>' + esc(t('prepTitle')) + ' <a class="homebtn small" href="../ie-bao-cao-may/IE_BaoCaoMay.html">' + esc(t('openTool')) + '</a></h2><div class="muted small">' + esc(t('prepNote')) + '</div><div class="kpis">' + kpi(t('pRows'), pr.rows) + kpi(t('pPend'), pr.PENDING, pr.PENDING ? 'warn' : 'ok') + kpi(t('pOver'), pr.overdue, pr.overdue ? 'bad' : 'ok') + kpi(t('pKept'), pr.KEPT) + kpi(t('pAdj'), pr.ADJUSTED) + kpi(t('pRem'), pr.REMOVED) + kpi(t('pComplete'), pr.complete, '', pr.lastComplete ? dt(pr.lastComplete.at) + ' · ' + pr.lastComplete.by : t('none')) + kpi(t('pLastProp'), pr.lastProp ? dt(pr.lastProp.at) : t('none'), '', pr.lastProp ? pr.lastProp.by : '') + '</div><div class="cols"><div><h3>' + esc(t('group')) + '</h3>' +
    table([t('group'), t('pRows'), t('pPend'), t('pOver')], pr.byGroup.map(function (g) { return [esc(g.group), g.rows, g.PENDING, g.overdue ? '<span class="tag t-bad">' + g.overdue + '</span>' : 0]; }), [0, 1, 1, 1]) + '</div><div><h3>' + esc(t('actTitle')) + ' · ' + esc(t('aPlanned')) + '</h3>' +
    table([t('group'), t('aType'), t('aQty'), t('by'), t('age')], pr.actions.open.slice(0, 60).map(function (a) { return [esc(a.group), esc(a.type), a.qty == null ? '' : a.qty, esc(a.by), a.age == null ? '–' : a.age + t('d')]; }), [0, 0, 1, 0, 1]) + '<div class="muted small">' + esc(t('aPlanned')) + ': ' + (pr.actions.byStatus.PLANNED || 0) + ' · ' + esc(t('aConf')) + ': ' + (pr.actions.byStatus.CONFIRMED || 0) + '</div></div></div></div>';
  // ---- activity feed
  var items = (d.lcAct || []).concat(d.samAct || [], (d.revs || []).map(function (r) { return { at: r.at, user: r.by, tool: 'IBM', action: 'REVIEW ' + (r.undo ? 'UNDO' : r.decision), style: String(r.key || '').split('|').slice(0, 3).join(' | ') }; }), (d.acts || []).map(function (a) { return { at: a.at, user: a.by, tool: 'IBM', action: 'ACTION ' + a.type + ' ' + a.status, style: a.group, detail: a.note }; }));
  var fd = SD.feed(items, { from: fr, max: 80 }); S.feedRows = fd;
  h += '<div class="card"><h2>' + esc(t('feedTitle')) + ' <button id="bCsv" class="small">' + esc(t('exportCsv')) + '</button></h2>' + table([t('at'), t('tool'), t('by'), t('what'), t('style'), t('detail')], fd.map(function (e) { return [dtm(e.at), '<span class="tag t-info">' + esc(e.tool) + '</span>', esc(e.by), esc(e.what), esc(e.style), esc(String(e.detail).slice(0, 120))]; })) + '</div><div class="muted small">' + esc(t('foot')) + '</div>';
  host.innerHTML = h;
  $('bCsv').onclick = function () { var rows = [[t('at'), t('tool'), t('by'), t('what'), t('style'), t('detail')]].concat((S.feedRows || []).map(function (e) { return [new Date(e.at).toISOString(), e.tool, e.by, e.what, e.style, e.detail]; })); var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([SD.csv(rows)], { type: 'text/csv' })); a.download = 'supervisor_activity.csv'; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000); };
}
$('bDir').onclick = connect;
$('bRef').onclick = async function () { if (S.pending && !S.dir) { try { if ((await S.pending.requestPermission({ mode: 'read' })) === 'granted') S.dir = S.pending; } catch (e) { } } load(); };
$('fPu').onchange = render; $('fPer').onchange = function () { try { localStorage.setItem('sd_per', $('fPer').value); } catch (e) { } render(); };
[].forEach.call(document.querySelectorAll('.lang [data-lang]'), function (b) { b.onclick = function () { LANG = b.dataset.lang; try { localStorage.setItem('ie_site_lang', LANG); } catch (e) { } document.documentElement.lang = LANG; render(); }; });
try { var _p = localStorage.getItem('sd_per'); if (_p != null) $('fPer').value = _p; else $('fPer').value = '30'; } catch (e) { $('fPer').value = '30'; }
document.documentElement.lang = LANG;
(async function () { await reconnect(); if (S.dir) load(); else { $('msg').textContent = t('needDir'); S.pending && ($('msg').textContent = t('noPerm')); render(); } })();
