// ===================== Supervisor Dashboard: folder reading + screens =====================
var S = { dir: null, d: null, files: 0, map: null, pu: null, tab: 'sam', loading: false };      // S.pu: null = not chosen yet, '' = all PUs
function $(id) { return document.getElementById(id); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function fmt(n, d) { return n == null || isNaN(n) ? '–' : Number(n).toLocaleString(undefined, { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
function p2(x) { return (x < 10 ? '0' : '') + x; }
function dt(ms) { if (ms == null) return '–'; var d = new Date(ms); return p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + d.getFullYear(); }
function dtm(ms) { if (ms == null) return '–'; var d = new Date(ms); return dt(ms) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()); }
function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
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

// PU mapping = Layout Check: Linemapping.xlsx in the data folder (columns Line | PU)
async function loadMap() {
  S.mapErr = ''; S.map = null;
  if (typeof XLSX === 'undefined') { S.mapErr = 'gateNoLib'; return; }
  try {
    var fh = await S.dir.getFileHandle('Linemapping.xlsx'), wb = XLSX.read(await (await fh.getFile()).arrayBuffer(), { type: 'array' });
    var rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null, blankrows: true });
    S.map = SD.parseLineMap(rows); if (!Object.keys(S.map).length) S.mapErr = 'gateNoMap';
  } catch (e) { S.mapErr = 'gateNoMap'; }
}
async function load() {
  if (!S.dir) { render(); return; }
  S.loading = true; S.files = 0; render();
  try {
    await loadMap(); render();
    var r = await Promise.all([readJson(S.dir, 'validations'), readJson(S.dir, 'variations'), readJsonl(S.dir, 'activity', 'LC'), readJson(S.dir, 'prep/proposals'), readJson(S.dir, 'prep/reviews'), readJson(S.dir, 'prep/complete'), readJson(S.dir, 'prep/actions'),
      readJson(S.dir, 'sam_saving/styles'), readJsonl(S.dir, 'sam_saving/activity', 'SAM'), readOne(S.dir, 'stylePlan.json'), (async function () { var s = await sub(S.dir, 'sam_saving'); return (s && await readOne(s, 'style_plan.json')) || await readOne(S.dir, 'style_plan.json'); })()]);
    S.d = { vals: r[0], vars: r[1], lcAct: r[2], props: r[3], revs: r[4], comp: r[5], acts: r[6], saved: r[7], samAct: r[8], plan: r[9] || r[10] || { styles: {} }, samPlan: r[10] || r[9] || { styles: {} }, at: Date.now() };       // Layout Check plan (data\\stylePlan.json) and SAM Saving plan (sam_saving\\style_plan.json, else the Layout Check one)
    S.err = '';
  } catch (e) { S.err = e.message; S.d = null; }
  S.loading = false; render();
}
async function connect() { try { S.dir = await showDirectoryPicker({ mode: 'read' }); await kvSet('dir', S.dir); S.pu = null; } catch (e) { return; } load(); }
async function reconnect() {
  var h = await kvGet('dir'); if (!h) return;
  try { var p = await h.queryPermission({ mode: 'read' }); if (p === 'granted') S.dir = h; else if (p === 'prompt') S.pending = h; } catch (e) { }
}
function from() { var d = +$('fPer').value; return d ? Date.now() - d * 864e5 : null; }

// ---------- small builders ----------
function kpiTile(cls, label, big, unit, sub, go) { return '<div class="card tile go ' + cls + '" data-go="' + go + '" tabindex="0" role="button"><div class="lbl">' + esc(label) + '</div><div class="big">' + big + ' <small>' + esc(unit) + '</small></div><div class="muted small">' + sub + '&nbsp;</div></div>'; }
function stageBox(cls, n, label) { return '<div class="' + cls + '"><b>' + n + '</b>' + esc(label) + '</div>'; }
function bar(pct, cls) { return '<div class="bar"><i style="width:' + Math.max(0, Math.min(100, pct)) + '%;' + (cls ? 'background:var(--' + cls + ')' : '') + '"></i></div>'; }
function spark(list, key) { if (!list.length) return '<div class="muted small">' + esc(t('empty')) + '</div>'; var max = Math.max.apply(null, list.map(function (x) { return x[key]; })) || 1; return '<div class="spark">' + list.slice(-8).map(function (x) { return '<i style="height:' + Math.round(x[key] / max * 100) + '%" title="' + esc(dt(x.week) + ': ' + fmt(x[key], x[key] < 100 ? 1 : 0)) + '"></i>'; }).join('') + '</div>'; }
function table(head, rows, num) { return '<div class="scroll"><table><thead><tr>' + head.map(function (h, i) { return '<th' + (num && num[i] ? ' class="n"' : '') + '>' + esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>' + (rows.length ? rows.map(function (r) { return '<tr>' + r.map(function (c, i) { return '<td' + (num && num[i] ? ' class="n"' : '') + '>' + c + '</td>'; }).join('') + '</tr>'; }).join('') : '<tr><td colspan="' + head.length + '" class="empty">' + esc(t('empty')) + '</td></tr>') + '</tbody></table></div>'; }
function daysTag(left) { return '<span class="tag ' + (left <= 3 ? 't-bad' : left <= 7 ? 't-warn' : 't-info') + '">' + (left < 0 ? esc(t('overdue')) : left + t('d')) + '</span>'; }

// ---------- screens ----------
function gate() {
  var host = $('main'); if (!S.dir) { host.innerHTML = '<div class="gate card"><h2>' + esc(t('gateTitle')) + '</h2><p class="muted">' + esc(t('gateDir')) + '</p><p><button class="primary" id="gDir">' + esc(t('connect')) + '</button></p></div>'; $('gDir').onclick = connect; return; }
  var pus = S.map ? SD.puChoices(S.map) : [], last = lsGet('sd_pu');
  var h = '<div class="gate card"><h2>' + esc(t('gateTitle')) + '</h2><p class="muted">' + esc(t('gateHint')) + '</p>';
  if (S.mapErr) h += '<p class="tag t-bad">' + esc(t(S.mapErr)) + '</p>';
  h += '<div class="pubtns">' + pus.map(function (p) { return '<button data-pu="' + esc(p) + '"' + (p === last ? ' class="last"' : '') + '>' + esc(p) + (p === last ? '<small>' + esc(t('gateLast')) + '</small>' : '') + '</button>'; }).join('') + (pus.length ? '<button data-pu="*"' + (last === '*' ? ' class="last"' : '') + '>' + esc(t('gateAll')) + (last === '*' ? '<small>' + esc(t('gateLast')) + '</small>' : '') + '</button>' : '') + '</div>';
  if (S.loading) h += '<div class="muted small">' + esc(t('loading')) + '</div>';
  host.innerHTML = h + '</div>';
  [].forEach.call(host.querySelectorAll('[data-pu]'), function (b) { b.onclick = function () { var v = b.dataset.pu; lsSet('sd_pu', v); S.pu = v === '*' ? '' : v; render(); }; });
}
function dashboard() {
  var host = $('main'), d = S.d;
  if (!d) { host.innerHTML = '<div class="card"><div class="empty">' + esc(S.loading ? t('loading') : t('err', [S.err || ''])) + '</div></div>'; return; }
  var pu = S.pu, fr = from(), now = Date.now(), o = { pu: pu, from: fr, now: now, lineMap: S.map || {}, plan: d.plan };
  var sam = SD.samSummary(d.saved, d.samPlan, o), lc = SD.lcSummary(d.vals, d.vars, o), pr = SD.prepSummary(d.props, d.revs, d.comp, d.acts, o), at = SD.attention(sam, lc, pr, { max: 12 });
  var urgent = sam.pending.filter(function (x) { return x.daysLeft <= 3; }).length, flagged = lc.fails.filter(function (f) { return f.rounds >= 2; }).length, planned = pr.actions.open.length, oldest = pr.actions.open.length ? pr.actions.open[0].age : null;
  var cov = sam.plan.total ? Math.round(sam.plan.saved / sam.plan.total * 100) : 0;
  // 1. traffic-light tiles
  var h = '<div class="tiles">' + kpiTile(lc.FAIL ? 'b' : lc.notChecked.length ? 'w' : '', t('tLc'), lc.FAIL, t('tFail'), flagged ? esc(t('tFlag', [flagged])) : esc(t('tAllGood')), 'lc') +
    kpiTile(pr.overdue ? 'b' : pr.PENDING ? 'w' : '', t('tPrep'), pr.PENDING, t('tPendIE'), esc(t('tOverdue', [pr.overdue])), 'prep') +
    kpiTile((oldest || 0) >= 3 ? 'b' : planned ? 'w' : '', t('tAct'), planned, t('tNotConf'), oldest != null ? esc(t('tOldest', [oldest])) : '', 'prep') +
    kpiTile(urgent ? 'b' : sam.pending.length ? 'w' : '', t('tSam'), fmt(sam.saving, 1), 'SAM · ' + fmt(sam.pct, 0) + ' %', esc(t('tCover', [cov])) + (urgent ? ' · ' + esc(t('tSoon3', [urgent])) : ''), 'sam') + '</div>';
  // 2. needs attention + this week
  var perMap = {}; sam.byPerson.forEach(function (x) { perMap[x.name] = perMap[x.name] || { sam: 0, lc: 0 }; perMap[x.name].sam = x.n; }); lc.byPerson.forEach(function (x) { perMap[x.name] = perMap[x.name] || { sam: 0, lc: 0 }; perMap[x.name].lc = x.n; });
  var who = Object.keys(perMap).sort(function (a, b) { return perMap[b].sam + perMap[b].lc - perMap[a].sam - perMap[a].lc; }).slice(0, 6);
  h += '<div class="two"><div class="card"><h2>' + esc(t('attTitle')) + ' <span class="muted small">' + (at.total ? at.total : '') + '</span></h2>' + (at.items.length ? at.items.map(function (x) { return '<div class="attn go" data-go="' + ({ LC: 'lc', SAM: 'sam', IBM: 'prep' })[x.tool] + '"><span class="tag ' + (x.sev === 'bad' ? 't-bad' : 't-warn') + '">' + esc(({ overdue: t('tagOverdue'), flag: t('tagFlag'), fail: t('tagFail'), soon: t('tagSoon'), wait: t('tagWait'), d3: t('tagD3') })[x.tag] || x.tag) + '</span><span class="tag t-info">' + esc(x.tool) + '</span><span>' + esc(t(x.key, x.args)) + '</span></div>'; }).join('') : '<div class="empty">' + esc(t('attNone')) + '</div>') + '</div>' +
    '<div class="card"><h2>' + esc(t('weekTitle')) + '</h2><h3>' + esc(t('wkSam')) + '</h3>' + spark(sam.byWeek, 'n') + '<h3 style="margin-top:10px">' + esc(t('wkLc')) + '</h3>' + spark(lc.byWeek, 'n') + '<h3 style="margin-top:10px">' + esc(t('whoTitle')) + '</h3>' + (who.length ? who.map(function (n) { return '<div class="rowc" style="display:flex;justify-content:space-between"><span>' + esc(n) + '</span><span class="muted small">' + esc(t('whoRow', [perMap[n].sam, perMap[n].lc])) + '</span></div>'; }).join('') : '<div class="muted small">' + esc(t('empty')) + '</div>') + '</div></div>';
  // 3. flow boards (stages of each tool)
  var lcOpen = lc.notChecked.length + lc.FAIL + lc.ACCEPTED + lc.PASS, lcDone = lc.PASS + lc.ACCEPTED, decided = pr.rows ? Math.round((pr.rows - pr.PENDING) / pr.rows * 100) : 0;
  var s3 = sam.pending.filter(function (x) { return x.daysLeft <= 3; }).length, s7 = sam.pending.filter(function (x) { return x.daysLeft > 3 && x.daysLeft <= 7; }).length, s14 = sam.pending.filter(function (x) { return x.daysLeft > 7; }).length;
  h += '<h3 class="muted small" style="margin:4px 2px">' + esc(t('flowTitle')) + '</h3><div class="board">' +
    '<div class="card go" data-go="lc" tabindex="0" role="button"><h2>' + esc(t('tLc')) + '</h2><div class="stage">' + stageBox(lc.notChecked.length ? 'wr' : 'gd', lc.notChecked.length, t('stNotChecked')) + stageBox(lc.FAIL ? 'bd' : 'gd', lc.FAIL, t('stFail')) + stageBox(lc.ACCEPTED ? 'wr' : 'gd', lc.ACCEPTED, t('stAcc')) + stageBox('gd', lc.PASS, t('stPass')) + '</div>' + bar(lcOpen ? lcDone / lcOpen * 100 : 0) + '<div class="small muted">' + esc(t('flowDone', [lcOpen ? Math.round(lcDone / lcOpen * 100) : 0])) + '</div></div>' +
    '<div class="card go" data-go="prep" tabindex="0" role="button"><h2>' + esc(t('tPrep')) + '</h2><div class="stage">' + stageBox(pr.PENDING ? (pr.overdue ? 'bd' : 'wr') : 'gd', pr.PENDING, t('stWait')) + stageBox('gd', pr.KEPT, t('stKept')) + stageBox('gd', pr.ADJUSTED, t('stAdj')) + stageBox('gd', pr.REMOVED, t('stRem')) + '</div>' + bar(decided, pr.overdue ? 'warn' : '') + '<div class="small muted">' + esc(t('flowDecided', [decided])) + (pr.overdue ? ' · ' + esc(t('tOverdue', [pr.overdue])) : '') + '</div></div>' +
    '<div class="card go" data-go="sam" tabindex="0" role="button"><h2>' + esc(t('tSam')) + '</h2><div class="stage">' + stageBox('gd', sam.plan.saved, t('stSaved')) + stageBox(s3 ? 'bd' : 'gd', s3, t('stD3')) + stageBox(s7 ? 'wr' : 'gd', s7, t('stD7')) + stageBox(s14 ? 'wr' : 'gd', s14, t('stD14')) + '</div>' + bar(cov) + '<div class="small muted">' + esc(t('tCover', [cov])) + '</div></div></div>';
  // 4. detail tabs
  var tabs = [['sam', t('tSam')], ['lc', t('tLc')], ['prep', t('tPrep')], ['act', t('feedTitle')]];
  h += '<h3 class="muted small" style="margin:4px 2px">' + esc(t('detailTitle')) + '</h3><div class="tabs2">' + tabs.map(function (x) { return '<button data-tab="' + x[0] + '" class="' + (S.tab === x[0] ? 'on' : '') + '">' + esc(x[1]) + '</button>'; }).join('') + '</div><div class="card" id="detail">' + detail(sam, lc, pr, d, fr) + '</div><div class="muted small" style="margin-top:8px">' + esc(t('foot')) + '</div>';
  host.innerHTML = h;
  [].forEach.call(host.querySelectorAll('[data-tab]'), function (b) { b.onclick = function () { S.tab = b.dataset.tab; render(); }; });
  [].forEach.call(host.querySelectorAll('[data-go]'), function (b) { var go = function () { S.tab = b.dataset.go; render(); var e = $('detail'); if (e && e.scrollIntoView) e.scrollIntoView({ behavior: 'smooth', block: 'start' }); }; b.onclick = go; b.onkeydown = function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(); } }; });
  if ($('bCsv')) $('bCsv').onclick = exportCsv;
}
function detail(sam, lc, pr, d, fr) {
  if (S.tab === 'sam') return '<div class="muted small">' + esc(t('samNote')) + '</div><div class="cols"><div><h3>' + esc(t('person')) + '</h3>' + table([t('person'), t('styles'), t('saving'), t('pct'), t('sah'), t('last')], sam.byPerson.map(function (p) { return [esc(p.name), p.n, fmt(p.saving, 1), fmt(p.pct, 1), fmt(p.sah, 1), dt(p.last)]; }), [0, 1, 1, 1, 1, 0]) + '<h3>' + esc(t('puCol')) + '</h3>' + table([t('puCol'), t('planned'), t('saved'), t('saving'), t('sah')], sam.byPU.map(function (b) { return [esc(b.pu), b.planned, b.n, fmt(b.saving, 1), fmt(b.sah, 1)]; }), [0, 1, 1, 1, 1]) + '<div class="muted small">' + esc(t('kSahNote')) + '</div></div><div><h3>' + esc(t('pendTitle', [14])) + '</h3>' + table([t('style'), t('puCol'), t('customer'), t('first'), t('left'), t('qty')], sam.pending.slice(0, 80).map(function (x) { return [esc(x.style), esc(x.pu), esc(x.customer), dt(x.first), daysTag(x.daysLeft), fmt(x.qty)]; }), [0, 0, 0, 0, 0, 1]) + '</div></div>';
  if (S.tab === 'lc') return '<div class="muted small">' + esc(t('lcNote')) + '</div><div class="cols"><div><h3>' + esc(t('failTitle')) + '</h3>' + table([t('style'), t('puCol'), t('by'), t('age'), t('rounds')], lc.fails.slice(0, 80).map(function (f) { return [esc(f.style), esc(f.pu), esc(f.by), '<span class="tag ' + (f.age > 3 ? 't-bad' : 't-warn') + '">' + (f.age == null ? '–' : f.age) + '</span>', f.rounds >= 2 ? '<span class="tag t-bad" title="' + esc(t('flag')) + '">' + f.rounds + '</span>' : f.rounds]; }), [0, 0, 0, 0, 1]) + '<h3>' + esc(t('stNotChecked')) + '</h3>' + table([t('style'), t('puCol'), t('first'), t('left')], lc.notChecked.slice(0, 60).map(function (x) { return [esc(x.style), esc(x.pu), dt(x.first), daysTag(x.daysLeft)]; })) + '</div><div><h3>' + esc(t('person')) + '</h3>' + table([t('person'), t('lcTotal'), t('lcPass'), t('lcAcc'), t('lcFail')], lc.byPerson.map(function (p) { return [esc(p.name), p.n, p.PASS, p.ACCEPTED, p.FAIL]; }), [0, 1, 1, 1, 1]) + '<h3>' + esc(t('lcActs')) + '</h3>' + table(['', '#'], Object.keys(lc.acts).sort().map(function (k) { return [esc(k), lc.acts[k]]; }), [0, 1]) + '</div></div>';
  if (S.tab === 'prep') return '<div class="muted small">' + esc(t('prepNote')) + '</div><div class="cols"><div><h3>' + esc(t('group')) + '</h3>' + table([t('group'), t('pRows'), t('pPend'), t('pOver')], pr.byGroup.map(function (g) { return [esc(g.group), g.rows, g.PENDING, g.overdue ? '<span class="tag t-bad">' + g.overdue + '</span>' : 0]; }), [0, 1, 1, 1]) + '<div class="muted small">' + esc(t('pComplete')) + ': ' + pr.complete + (pr.lastComplete ? ' · ' + dt(pr.lastComplete.at) + ' · ' + esc(pr.lastComplete.by) : '') + ' · ' + esc(t('pLastProp')) + ': ' + (pr.lastProp ? dt(pr.lastProp.at) + ' · ' + esc(pr.lastProp.by) : esc(t('none'))) + '</div></div><div><h3>' + esc(t('actTitle')) + ' · ' + esc(t('aPlanned')) + '</h3>' + table([t('group'), t('aType'), t('aQty'), t('by'), t('age')], pr.actions.open.slice(0, 60).map(function (a) { return [esc(a.group), esc(a.type), a.qty == null ? '' : a.qty, esc(a.by), a.age == null ? '–' : a.age + t('d')]; }), [0, 0, 1, 0, 1]) + '<div class="muted small">' + esc(t('aPlanned')) + ': ' + (pr.actions.byStatus.PLANNED || 0) + ' · ' + esc(t('aConf')) + ': ' + (pr.actions.byStatus.CONFIRMED || 0) + '</div></div></div>';
  var items = (d.lcAct || []).concat(d.samAct || [], (d.revs || []).map(function (r) { return { at: r.at, user: r.by, tool: 'IBM', action: 'REVIEW ' + (r.undo ? 'UNDO' : r.decision), style: String(r.key || '').split('|').slice(0, 3).join(' | ') }; }), (d.acts || []).map(function (a) { return { at: a.at, user: a.by, tool: 'IBM', action: 'ACTION ' + a.type + ' ' + a.status, style: a.group, detail: a.note }; }));
  var fd = SD.feed(items, { from: fr, max: 80 }); S.feedRows = fd;
  return '<div class="row"><button id="bCsv" class="small">' + esc(t('exportCsv')) + '</button></div>' + table([t('at'), t('tool'), t('by'), t('what'), t('style'), t('detail')], fd.map(function (e) { return [dtm(e.at), '<span class="tag t-info">' + esc(e.tool) + '</span>', esc(e.by), esc(e.what), esc(e.style), esc(String(e.detail).slice(0, 120))]; }));
}
function exportCsv() { var rows = [[t('at'), t('tool'), t('by'), t('what'), t('style'), t('detail')]].concat((S.feedRows || []).map(function (e) { return [new Date(e.at).toISOString(), e.tool, e.by, e.what, e.style, e.detail]; })); var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([SD.csv(rows)], { type: 'text/csv' })); a.download = 'supervisor_activity.csv'; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000); }

function render() {
  [].forEach.call(document.querySelectorAll('[data-t]'), function (e) { e.textContent = t(e.dataset.t); });
  [].forEach.call(document.querySelectorAll('.lang [data-lang]'), function (b) { b.classList.toggle('on', b.dataset.lang === LANG); });
  var inDash = S.dir && S.pu !== null; $('bPu').hidden = !inDash; $('fPer').hidden = !inDash; $('bRef').hidden = !S.dir;
  if (inDash) $('bPu').textContent = '▾ ' + t('puLbl', [S.pu || t('gateAll')]) + ' · ' + t('changePu');
  $('msg').textContent = S.dir && S.d && !S.loading ? t('loaded', [S.files, dtm(S.d.at)]) : (S.loading ? t('loading') : '');
  if (!inDash) gate(); else dashboard();
}
$('bDir').onclick = connect; $('bPu').onclick = function () { S.pu = null; render(); };
$('bRef').onclick = async function () { if (S.pending && !S.dir) { try { if ((await S.pending.requestPermission({ mode: 'read' })) === 'granted') S.dir = S.pending; } catch (e) { } } load(); };
$('fPer').onchange = function () { lsSet('sd_per', $('fPer').value); render(); };
[].forEach.call(document.querySelectorAll('.lang [data-lang]'), function (b) { b.onclick = function () { LANG = b.dataset.lang; lsSet('ie_site_lang', LANG); document.documentElement.lang = LANG; render(); }; });
$('fPer').value = lsGet('sd_per') != null ? lsGet('sd_per') : '30'; if (!$('fPer').value) $('fPer').value = '30';
document.documentElement.lang = LANG;
(async function () { await reconnect(); if (S.dir) load(); else render(); })();
