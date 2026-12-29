// ===================== Supervisor Dashboard: folder reading + screens =====================
var S = { user: null, dir: null, d: null, files: 0, map: null, pu: null, per: 30, wk: null, attF: 'ALL', attMore: false, dr: null, dpu: '', kzTab: 'month', loading: false };      // S.pu: null = not chosen yet, '' = all PUs; S.wk = Monday (ms) of the chosen week
function $(id) { return document.getElementById(id); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function fmt(n, d) { return n == null || isNaN(n) ? '–' : Number(n).toLocaleString(undefined, { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
function p2(x) { return (x < 10 ? '0' : '') + x; }
function dt(ms) { if (ms == null) return '–'; var d = new Date(ms); return p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + d.getFullYear(); }
function dd(ms) { if (ms == null) return '–'; var d = new Date(ms); return p2(d.getDate()) + '/' + p2(d.getMonth() + 1); }
function dtm(ms) { if (ms == null) return '–'; var d = new Date(ms); return dt(ms) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()); }
function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
function isoWeekNo(ms) { var d = new Date(ms); d = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); var n = d.getUTCDay() || 7; d.setUTCDate(d.getUTCDate() + 4 - n); var y0 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1)); return Math.ceil(((d - y0) / 864e5 + 1) / 7); }
function wkText(ws) { return t('wkLbl', [isoWeekNo(ws), dd(ws), dd(SD.addDays(ws, 6))]); }
// remembered folder handle & cache (IndexedDB of this page only, single reused connection)
var _idbP = null;
function idb() {
  if (_idbP) return _idbP;
  _idbP = new Promise(function (res, rej) {
    var q = indexedDB.open('supdash', 1);
    q.onupgradeneeded = function () { q.result.createObjectStore('kv'); };
    q.onsuccess = function () { res(q.result); };
    q.onerror = function () { _idbP = null; rej(q.error); };
  });
  return _idbP;
}
async function kvGet(k) { try { var db = await idb(); return await new Promise(function (r) { var q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = function () { r(q.result); }; q.onerror = function () { r(null); }; }); } catch (e) { return null; } }
async function kvSet(k, v) { try { var db = await idb(); await new Promise(function (r) { var tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = r; tx.onerror = r; }); } catch (e) { } }
async function sub(root, path) { var d = root; try { for (var p of path.split('/')) d = await d.getDirectoryHandle(p); return d; } catch (e) { return null; } }
async function listFiles(dir, ext) { var out = []; if (!dir) return out; try { for await (var e of dir.values()) if (e.kind === 'file' && e.name.toLowerCase().slice(-ext.length) === ext) out.push(e); } catch (x) { } return out; }
async function pool(items, fn) { var i = 0, out = []; async function w() { while (i < items.length) { var it = items[i++]; try { var r = await fn(it); if (r != null) out.push(r); } catch (e) { } } } var ws = []; for (var k = 0; k < Math.min(16, items.length); k++) ws.push(w()); await Promise.all(ws); return out; }
// immutable=true (append-only timestamped folders like validations/ & variations/): skip SMB getFile() stat completely when filename is already cached
async function readJson(root, path, immutable) {
  var fs = await listFiles(await sub(root, path), '.json'); S.files += fs.length;
  var ck = 'jc1|' + (root ? root.name : '') + '|' + path;
  if (!fs.length) { kvSet(ck, {}); return []; }
  var cache = await kvGet(ck); if (!cache || typeof cache !== 'object') cache = {};
  var next = {}, out = [], toRead = [], dirty = false;
  for (var i = 0; i < fs.length; i++) {
    var fh = fs[i], fn = fh.name, c = cache[fn];
    if (immutable && c && Object.prototype.hasOwnProperty.call(c, 'o')) {
      next[fn] = c;
      if (c.o !== null) out.push(c.o);
    } else toRead.push(fh);
  }
  if (toRead.length) {
    var read = await pool(toRead, async function (fh) {
      var f = await fh.getFile(), fn = fh.name, c = cache[fn];
      if (c && c.lm === f.lastModified && c.sz === f.size) { next[fn] = c; return c.o; }
      var obj = JSON.parse(await f.text());
      next[fn] = { lm: f.lastModified, sz: f.size, o: obj }; dirty = true;
      return obj;
    });
    for (var j = 0; j < read.length; j++) out.push(read[j]);
  }
  if (dirty || Object.keys(next).length !== Object.keys(cache).length) kvSet(ck, next);
  return out;
}
// freezeBefore: ISO prefix ('YYYY-MM-DD' or 'YYYY-MM'); cached files with an older date prefix never change -> skip SMB getFile() stat
async function readJsonl(root, path, tool, freezeBefore) {
  var fs = await listFiles(await sub(root, path), '.jsonl'); S.files += fs.length;
  var ck = 'jlc1|' + (root ? root.name : '') + '|' + path;
  if (!fs.length) { kvSet(ck, {}); return []; }
  var cache = await kvGet(ck); if (!cache || typeof cache !== 'object') cache = {};
  var next = {}, chunks = [], toRead = [], dirty = false;
  for (var i = 0; i < fs.length; i++) {
    var fh = fs[i], fn = fh.name, c = cache[fn];
    var frozen = freezeBefore && fn.length >= freezeBefore.length && /^\d{4}-\d{2}/.test(fn) && fn.slice(0, freezeBefore.length) < freezeBefore;
    if (frozen && c && Array.isArray(c.o)) { next[fn] = c; chunks.push(c.o); }
    else toRead.push(fh);
  }
  if (toRead.length) {
    var read = await pool(toRead, async function (fh) {
      var f = await fh.getFile(), fn = fh.name, c = cache[fn];
      if (c && c.lm === f.lastModified && c.sz === f.size && Array.isArray(c.o)) { next[fn] = c; return c.o; }
      var o = [];
      (await f.text()).split(/\r?\n/).forEach(function (l) { if (l.trim()) { try { var j = JSON.parse(l); j.tool = tool; o.push(j); } catch (e) { } } });
      next[fn] = { lm: f.lastModified, sz: f.size, o: o }; dirty = true;
      return o;
    });
    for (var j = 0; j < read.length; j++) chunks.push(read[j]);
  }
  if (dirty || Object.keys(next).length !== Object.keys(cache).length) kvSet(ck, next);
  return [].concat.apply([], chunks);
}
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
var _loadSeq = 0;
function snapKey() { return 'snap1|' + (S.dir ? S.dir.name : ''); }
function saveSnap() {
  if (!S.dir || !S.d) return;
  kvSet(snapKey(), {
    vals: S.d.vals, vars: S.d.vars, saved: S.d.saved, plan: S.d.plan, samPlan: S.d.samPlan,
    shortage: S.d.shortage, kz: S.d.kz, kzCfg: S.d.kzCfg, rev: S.d.rev,
    lcAct: (S.d.lcAct || []).slice(0, 120), samAct: (S.d.samAct || []).slice(0, 120),
    at: S.d.at, files: S.files
  });
}
async function load(forceMap) {
  if (!S.dir) { render(); return; }
  var seq = ++_loadSeq;
  S.loading = true;
  // Instant cache-first render (stale-while-revalidate): show last snapshot immediately while syncing live files
  if (!S.d) {
    var snap = await kvGet(snapKey());
    if (seq !== _loadSeq) return;
    if (snap && snap.vals) { S.d = snap; S.files = snap.files || 0; }
  }
  render();
  try {
    S.files = 0;
    if (forceMap || !S.map) { await loadMap(); if (seq !== _loadSeq) return; render(); }
    // Phase 1 (Core KPIs, Needs Attention, Flow, Approvals) — render immediately once these finish
    var r = await Promise.all([
      readJson(S.dir, 'validations', true),
      readJson(S.dir, 'variations', true),
      readJson(S.dir, 'sam_saving/styles', false),
      readOne(S.dir, 'stylePlan.json'),
      (async function () { var s = await sub(S.dir, 'sam_saving'); return (s && await readOne(s, 'style_plan.json')) || await readOne(S.dir, 'style_plan.json'); })(),
      (async function () { var s = await sub(S.dir, 'prep'); return s ? await readOne(s, 'shortage.json') : null; })(),
      readJson(S.dir, 'kaizen/items', false),
      (async function () { var s = await sub(S.dir, 'kaizen'); return s ? await readOne(s, 'config.json') : null; })(),
      readJson(S.dir, 'sam_saving/reviews', false)
    ]);
    if (seq !== _loadSeq) return;
    var prevLcAct = (S.d && S.d.lcAct) || [], prevSamAct = (S.d && S.d.samAct) || [];
    S.d = { vals: r[0], vars: r[1], lcAct: prevLcAct, saved: r[2], samAct: prevSamAct, plan: r[3] || r[4] || { styles: {} }, samPlan: r[4] || r[3] || { styles: {} }, shortage: r[5], kz: r[6], kzCfg: r[7], rev: r[8], at: Date.now() };
    S.err = '';
    S.loading = false;
    render();
    saveSnap();
    // Phase 2 (Activity logs only — non-blocking background refresh for Recent Activity widget & drawer)
    var yest = SD.isoDay(Date.now() - 864e5), curMo = SD.isoDay(Date.now()).slice(0, 7);
    Promise.all([
      readJsonl(S.dir, 'activity', 'LC', yest),
      readJsonl(S.dir, 'sam_saving/activity', 'SAM', curMo)
    ]).then(function (ar) {
      if (seq !== _loadSeq || !S.d) return;
      S.d.lcAct = ar[0]; S.d.samAct = ar[1];
      render();
      saveSnap();
    }).catch(function () { });
  } catch (e) {
    if (seq !== _loadSeq) return;
    S.err = e.message; if (!S.d) S.d = null;
    S.loading = false; render();
  }
}
async function chooseDir() {
  var h; try { h = await showDirectoryPicker({ id: 'sdData', mode: 'read' }); } catch (e) { return; }
  S.dir = h; S.pending = null; await kvSet('dir', h); await loadMap(); paintLogin();
}
async function reconnect() {                                           // the folder handle is remembered; granted = no click needed
  var h = await kvGet('dir'); if (!h) return;
  S.dirName = h.name;
  try { var p = await h.queryPermission({ mode: 'read' }); if (p === 'granted') S.dir = h; else S.pending = h; } catch (e) { S.pending = h; }
}
function from() { return S.per ? Date.now() - S.per * 864e5 : null; }

// ---------- small builders ----------
function tag(cls, txt) { return '<span class="tag ' + cls + '">' + esc(txt) + '</span>'; }
function sev(cls, txt) { return '<span class="sev ' + cls + '">' + esc(txt) + '</span>'; }
function kpi(open, label, pill, big, unit, foot) { return '<button class="kpi" data-open="' + open + '"><div class="top"><span class="name">' + esc(label) + '</span>' + pill + '</div><div class="num">' + big + ' <small>' + esc(unit) + '</small></div><div class="foot">' + foot + '&nbsp;</div></button>'; }
function table(head, rows, num) { return '<div class="scroll"><table><thead><tr>' + head.map(function (h, i) { return '<th' + (num && num[i] ? ' class="n"' : '') + '>' + esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>' + (rows.length ? rows.map(function (r) { return '<tr>' + r.map(function (c, i) { return '<td' + (num && num[i] ? ' class="n"' : '') + '>' + c + '</td>'; }).join('') + '</tr>'; }).join('') : '<tr><td colspan="' + head.length + '" class="empty">' + esc(t('empty')) + '</td></tr>') + '</tbody></table></div>'; }
function chipRow(items, cur, attr) { return '<div class="chips" style="margin-bottom:10px">' + items.map(function (x) { return '<button class="chip" ' + attr + '="' + esc(x[0]) + '" aria-pressed="' + (x[0] === cur) + '">' + esc(x[1]) + '</button>'; }).join('') + '</div>'; }
function stack(tool, parts, label) { var seg = parts.filter(function (p) { return p[1] > 0; }); return '<div class="stack" role="group" aria-label="' + esc(label) + '">' + seg.map(function (p) { return '<i class="' + p[2] + '" data-flow="' + tool + '|' + p[0] + '" style="flex:' + p[1] + '" tabindex="0" role="button" aria-label="' + esc(p[3] + ' ' + p[1]) + '" title="' + esc(p[3] + ' ' + p[1]) + '"></i>'; }).join('') + '</div><div class="legend">' + parts.map(function (p) { return '<button class="lg" data-flow="' + tool + '|' + p[0] + '" style="--c:var(' + p[4] + ')">' + esc(p[3] + ' ' + p[1]) + '</button>'; }).join('') + '</div>'; }
var LCST = { PASS: ['stPass', 't-ok'], ACCEPTED: ['stAcc', 't-ok'], FAIL: ['stFail', 't-bad'], NC: ['stNotChecked', 't-warn'] };
var SAMST = { SAVED: ['stSaved', 't-ok'], D3: ['stD3', 't-bad'], D7: ['stD7', 't-warn'], D14: ['stD8', 't-mute'] };

// ---------- screens ----------
// ---------- login: one time, then remembered (same as Layout Check: name, PU, data folder) ----------
function puOptions() {
  var pus = S.map ? SD.puChoices(S.map) : [], saved = lsGet('sd_pu');
  if (!pus.length && saved && saved !== '*') pus = [saved];
  return pus;
}
function paintLogin() {
  var dirOk = !!(S.dir || S.pending), name = S.dir ? S.dir.name : (S.pending ? S.pending.name : '');
  $('lgDir').innerHTML = (dirOk ? '✅ ' : '❌ ') + esc(t('dataFolder')) + ': ' + (dirOk ? '<b>' + esc(name) + '</b>' : esc(t('notChosen')));
  $('lgDirBtn').textContent = dirOk ? t('change') : t('choose');
  var pus = puOptions(), cur = $('lgPU').value || lsGet('sd_pu') || '', sel = $('lgPU');
  sel.innerHTML = pus.map(function (p) { return '<option value="' + esc(p) + '">' + esc(p) + '</option>'; }).join('') + (pus.length ? '<option value="*">' + esc(t('gateAll')) + '</option>' : '');
  sel.value = (cur === '*' || pus.indexOf(cur) >= 0) ? cur : (pus[0] || ''); sel.disabled = !pus.length;
  $('lgMsg').textContent = S.mapErr ? t(S.mapErr) : ''; $('lgMsg').hidden = !S.mapErr;
  if (!$('lgName').value) $('lgName').value = lsGet('sd_name') || '';
  [].forEach.call(document.querySelectorAll('#login [data-t]'), function (e) { e.textContent = t(e.dataset.t); });
  $('lgName').placeholder = t('namePh');
}
function showLogin() { S.user = null; $('login').hidden = false; paintLogin(); render(); }
async function startSession() {
  var name = $('lgName').value.trim().replace(/\s+/g, ' '), msg = $('lgMsg'); msg.hidden = true;
  if (name.length < 2) { msg.textContent = t('needName'); msg.hidden = false; return; }
  if (!S.dir && S.pending) { try { if ((await S.pending.requestPermission({ mode: 'read' })) === 'granted') { S.dir = S.pending; S.pending = null; } } catch (e) { } }
  if (!S.dir) { msg.textContent = t('needFolder'); msg.hidden = false; return; }
  if (!S.map) await loadMap(); paintLogin();
  var pu = $('lgPU').value; if (!pu) { msg.textContent = S.mapErr ? t(S.mapErr) : t('needFolder'); msg.hidden = false; return; }
  lsSet('sd_name', name); lsSet('sd_pu', pu); S.user = { name: name }; S.pu = pu === '*' ? '' : pu; S.attF = 'ALL'; $('login').hidden = true; load();
}
function ctlHtml() {
  var pus = S.map ? SD.puChoices(S.map) : [], cur = S.pu === '' ? '*' : S.pu;
  var h = '<div class="seg" role="group" aria-label="' + esc(t('puSegLbl')) + '">' + pus.map(function (p) { return '<button data-pu="' + esc(p) + '" aria-pressed="' + (p === cur) + '">' + esc(p) + '</button>'; }).join('') + '<button data-pu="*" aria-pressed="' + (cur === '*') + '">' + esc(t('gateAll')) + '</button></div>';
  h += '<div class="seg" role="group" aria-label="' + esc(t('perLbl')) + '">' + [[7, t('d7')], [30, t('d30')], [90, t('d90')], [0, t('all')]].map(function (x) { return '<button data-per="' + x[0] + '" aria-pressed="' + (S.per === x[0]) + '">' + esc(x[1]) + '</button>'; }).join('') + '</div>';
  h += '<div class="seg" role="group"><button data-wk="-1" title="' + esc(t('wkPrev')) + '" aria-label="' + esc(t('wkPrev')) + '">◀</button><span class="wkt">' + esc(wkText(S.wk)) + '</span><button data-wk="1" title="' + esc(t('wkNext')) + '" aria-label="' + esc(t('wkNext')) + '">▶</button><button data-wk="0">' + esc(t('wkThis')) + '</button></div>';
  return h;
}
function compute() {
  var d = S.d, pu = S.pu, o = { pu: pu, from: from(), now: Date.now(), lineMap: S.map || {}, plan: d.plan, weekStart: S.wk }, r = {};
  r.o = o; r.sam = SD.samSummary(d.saved, d.samPlan, o); r.lc = SD.lcSummary(d.vals, d.vars, o);
  r.lcw = SD.lcWeek(d.vals, d.plan, o); r.samw = SD.samWeek(d.saved, d.samPlan, o); r.prep = SD.prepStatus(d.shortage, { pu: pu });
  var kcfg = Object.assign({}, KZCore.DEFAULT_CONFIG, d.kzCfg || {}), kzCalc = function (it) { return KZCore.calcMetrics(it, kcfg); };
  var dn = new Date(o.now), yr = dn.getFullYear(), mo = dn.getMonth();
  r.kzMoLbl = p2(mo + 1) + '/' + yr; r.kzYrLbl = String(yr);
  r.kz = SD.kaizenSummary(d.kz, { pu: pu, from: Date.UTC(yr, mo, 1), to: Date.UTC(yr, mo + 1, 1), byKaizenDate: true, now: o.now, calc: kzCalc });
  r.kzYear = SD.kaizenSummary(d.kz, { pu: pu, from: Date.UTC(yr, 0, 1), to: Date.UTC(yr + 1, 0, 1), byKaizenDate: true, now: o.now, calc: kzCalc });
  r.kz.miles = r.kzYear.miles;
  r.kzData = !!(d.kz && d.kz.length); r.rv = SD.samReviews(d.rev, { pu: pu, now: o.now });
  r.at = SD.attention(r.sam, r.lc, r.prep, { max: 500, now: o.now, kz: r.kzData ? r.kz : null, rv: r.rv });
  return r;
}
function dashboard() {
  var host = $('main'), d = S.d;
  if (!d) { host.innerHTML = '<div class="card"><div class="empty">' + esc(S.loading ? t('loading') : t('err', [S.err || ''])) + '</div></div>'; return; }
  var c = compute(), sam = c.sam, lc = c.lc, lcw = c.lcw, samw = c.samw, prep = c.prep, at = c.at, kz = c.kz;
  var flagged = lc.fails.filter(function (f) { return f.rounds >= 2; }).length, urgent = sam.pending.filter(function (x) { return x.daysLeft <= 3; }).length;
  // 1. four tiles
  var f = lcw.counts.FAIL, nc = lcw.counts.NC;
  var h = '<div class="kpis">' +
    kpi('LC', t('tLc'), f ? sev('t-bad', t('sevAct', [f])) : nc ? sev('t-warn', t('sevNC', [nc])) : sev('t-ok', t('sevOk')), f, t('tFailWeek'), esc(t('tLcSub', [lcw.done, lcw.total])) + (flagged ? ' · ' + esc(t('tFlagAll', [flagged])) : '')) +
    (prep ? kpi('PREP', t('tPrep'), prep.counts.SHORT ? sev('t-bad', t('sevShort', [prep.counts.SHORT])) : prep.counts.TIGHT ? sev('t-warn', t('sevTight', [prep.counts.TIGHT])) : sev('t-ok', t('sevOk')), prep.totalShort, t('tPrepUnit'), esc(t('tPrepSub', [SD.dm(prep.firstShort) || '–', prep.counts.SHORT, prep.groups.length])))
      : kpi('PREP', t('tPrep'), sev('t-info', t('sevNoData')), '–', '', esc(t('tPrepNone')))) +
    kpi('SAM', t('tSam'), urgent ? sev('t-bad', t('sevD3', [urgent])) : c.rv.pending.length ? sev(c.rv.pending.some(function (x) { return x.wait >= 3; }) ? 't-bad' : 't-warn', t('sevRv', [c.rv.pending.length])) : sev('t-ok', t('sevSamOk')), fmt(sam.saving, 1), t('tSamUnit', [fmt(sam.pct, 0)]), esc(t('tSamSub', [samw.counts.SAVED, samw.total])) + (c.rv.pending.length ? ' · ' + esc(t('tRvFoot', [c.rv.pending.length])) : '')) +
    (c.kzData ? kpi('KZ', t('tKz') + ' · ' + c.kzMoLbl, kz.counts.SUBMITTED ? sev(kz.pending.some(function (x) { return x.wait >= 3; }) ? 't-bad' : 't-warn', t('sevKzWait', [kz.counts.SUBMITTED])) : sev('t-ok', t('sevOk')), kz.counts.APPROVED, t('tKzUnit'), esc(t('tKzSub', [fmt(kz.sah, 0), kz.tiers['Token/Quarterly']])))
      : kpi('KZ', t('tKz'), sev('t-info', t('sevNoData')), '–', '', esc(t('tKzNone')))) + '</div>';
  // 2. needs attention + saved per week
  var items = at.all.filter(function (x) { return S.attF === 'ALL' || x.tool === S.attF; }), lim = S.attMore ? 500 : 6, shown = items.slice(0, lim), bad = shown.filter(function (x) { return x.sev === 'bad'; }), soon = shown.filter(function (x) { return x.sev !== 'bad'; });
  var rowH = function (x) { var open = ({ LC: 'LC', SAM: 'SAM', IBM: 'PREP', KZ: 'KZ' })[x.tool], lab = ({ flag: t('tagFlag'), fail: t('tagFail'), short: t('tagShort'), d3: t('tagD3'), soon: t('tagSoon'), wait: t('tagKzWait'), ms: t('tagOverdue') })[x.tag] || x.tag; return '<button class="row" data-open="' + open + '"><span class="ic ' + (x.sev === 'bad' ? 't-bad' : 't-warn') + '">' + (x.sev === 'bad' ? '!' : '•') + '</span><span>' + esc(t(x.key, x.args)) + '</span><span class="meta"><span class="tool">' + esc(x.tool) + '</span>' + tag(x.sev === 'bad' ? 't-bad' : 't-warn', lab) + '</span><span>›</span></button>'; };
  var filt = [['ALL', t('attAll') + ' ' + at.total], ['LC', 'LC ' + at.byTool.LC], ['SAM', 'SAM ' + at.byTool.SAM], ['IBM', 'IBM ' + at.byTool.IBM]].concat(c.kzData ? [['KZ', 'KZ ' + at.byTool.KZ]] : []);
  h += '<div class="grid"><div><section class="card"><div class="hd"><h2>' + esc(t('attTitle')) + ' <span class="cnt">' + at.total + '</span></h2>' + chipRow(filt, S.attF, 'data-attf').replace('margin-bottom:10px', 'margin:0') + '</div>' +
    (shown.length ? (bad.length ? '<div class="grp">' + sev('t-bad', t('grpNow')) + ' ' + bad.length + '</div>' + bad.map(rowH).join('') : '') + (soon.length ? '<div class="grp">' + sev('t-warn', t('grpSoon')) + ' ' + soon.length + '</div>' + soon.map(rowH).join('') : '') : '<div class="empty">' + esc(t('attNone')) + '</div>') +
    (items.length > 6 ? '<button class="more" data-more="1">' + esc(S.attMore ? t('showLess') : t('showMore', [items.length - 6])) + '</button>' : '') + '</section>';
  // work flow (week)
  var lcp = [['PASS', lcw.counts.PASS, 'c-ok', t('stPass'), '--ok'], ['ACCEPTED', lcw.counts.ACCEPTED, 'c-okl', t('stAcc'), '--okl'], ['FAIL', lcw.counts.FAIL, 'c-bad', t('stFail'), '--bad'], ['NC', lcw.counts.NC, 'c-warn', t('stNotChecked'), '--amber']];
  var smp = [['SAVED', samw.counts.SAVED, 'c-ok', t('stSaved'), '--ok'], ['D14', samw.counts.D14, 'c-mute', t('stD8'), '--gray'], ['D7', samw.counts.D7, 'c-warn', t('stD7'), '--amber'], ['D3', samw.counts.D3, 'c-bad', t('stD3'), '--bad']];
  var prp = prep ? [['ENOUGH', prep.counts.ENOUGH, 'c-ok', t('stEnough'), '--ok'], ['TIGHT', prep.counts.TIGHT, 'c-warn', t('stTight', [10]), '--amber'], ['SHORT', prep.counts.SHORT, 'c-bad', t('stShort'), '--bad']] : null;
  var kzp = [['APPROVED', kz.counts.APPROVED, 'c-ok', t('kzApproved'), '--ok'], ['SUBMITTED', kz.counts.SUBMITTED, 'c-warn', t('kzSubmitted'), '--amber'], ['REVISION', kz.counts.REVISION + kz.counts.DRAFT, 'c-mute', t('kzRevision'), '--gray'], ['REJECTED', kz.counts.REJECTED, 'c-bad', t('kzRejected'), '--bad']];
  h += '<section class="card"><div class="hd"><h2>' + esc(t('flowTitle')) + '</h2><span class="muted small">' + esc(t('flowHint')) + '</span></div>' +
    '<div class="flow"><div class="lbl"><button class="lnk" data-flow="LC|ALL"><b>' + esc(t('tLc')) + '</b></button><span class="muted small">' + esc(t('flowLc', [lcw.done, lcw.total])) + '</span></div>' + stack('LC', lcp, t('tLc')) + '</div>' +
    '<div class="flow"><div class="lbl"><button class="lnk" data-flow="PREP|ALL"><b>' + esc(t('tPrep')) + '</b></button><span class="muted small">' + (prep ? esc(t('flowPrep', [prep.groups.length])) : esc(t('tPrepNone'))) + '</span></div>' + (prp ? stack('PREP', prp, t('tPrep')) : '') + '</div>' +
    '<div class="flow"><div class="lbl"><button class="lnk" data-flow="SAM|ALL"><b>' + esc(t('tSam')) + '</b></button><span class="muted small">' + esc(t('flowSam', [samw.done, samw.total])) + '</span></div>' + stack('SAM', smp, t('tSam')) + '</div>' +
    '<div class="flow"><div class="lbl"><button class="lnk" data-flow="KZ|ALL"><b>' + esc(t('tKz')) + '</b></button><span class="muted small">' + (c.kzData ? esc(t('flowKz', [kz.total, fmt(kz.sah, 0), c.kzMoLbl])) : esc(t('tKzNone'))) + '</span></div>' + (c.kzData ? stack('KZ', kzp, t('tKz')) : '') + '</div></section></div>';
  // right column: saved per week (click = styles + saving % + operations), who did what, recent activity
  var wk = sam.byWeek.slice(-8), mx = Math.max.apply(null, wk.map(function (x) { return x.n; }).concat([1]));
  var perMap = {}; sam.byPerson.forEach(function (x) { perMap[x.name] = perMap[x.name] || { sam: 0, lc: 0 }; perMap[x.name].sam = x.n; }); lc.byPerson.forEach(function (x) { perMap[x.name] = perMap[x.name] || { sam: 0, lc: 0 }; perMap[x.name].lc = x.n; });
  var who = Object.keys(perMap).sort(function (a, b) { return perMap[b].sam + perMap[b].lc - perMap[a].sam - perMap[a].lc; }).slice(0, 6), wmax = Math.max.apply(null, who.map(function (n) { return perMap[n].sam + perMap[n].lc; }).concat([1]));
  var fd = SD.feed((d.lcAct || []).concat(d.samAct || []), { from: from(), max: 4 });
  var kzTop = c.kzData ? '<section class="card"><div class="hd"><h2>' + esc(t('kzTopTitle', [c.kzMoLbl])) + '</h2><div style="display:flex;gap:6px"><button class="small" data-open-kz="month">' + esc(t('attAll')) + '</button><button class="small" data-open-kz="year">' + esc(t('kzAllYearBtn', [c.kzYrLbl])) + '</button></div></div>' + (kz.top.length ? (function () { var m = Math.max.apply(null, kz.top.map(function (x) { return x.sah; }).concat([1])); return kz.top.map(function (x) { return '<div class="person"><span>' + esc(x.name) + '</span><span class="pbar"><i style="width:' + Math.round(x.sah / m * 100) + '%"></i></span><span class="muted small">' + esc(t('kzTopRow', [fmt(x.sah, 0), x.n])) + '</span></div>'; }).join(''); })() : '<div class="muted small">' + esc(t('empty')) + '</div>') + '</section>' : '';
  h += '<div>' + kzTop + '<section class="card"><div class="hd"><h2>' + esc(t('savedWkTitle')) + '</h2><span class="muted small">' + esc(t('tSam')) + '</span></div>' +
    (wk.length ? '<div class="bars" role="group" aria-label="' + esc(t('savedWkTitle')) + '">' + wk.map(function (x) { return '<button data-saved="' + x.week + '" aria-pressed="' + (x.week === S.wk) + '" title="' + esc(wkText(x.week) + ': ' + x.n) + '"><span>' + x.n + '</span><i style="height:' + Math.max(4, Math.round(x.n / mx * 60)) + 'px"></i><span>W' + isoWeekNo(x.week) + '</span></button>'; }).join('') + '</div>' : '<div class="muted small">' + esc(t('empty')) + '</div>') + '</section>' +
    '<section class="card"><div class="hd"><h2>' + esc(t('whoTitle')) + '</h2><span class="muted small">' + esc(S.per ? t('d' + S.per) : t('all')) + '</span></div>' + (who.length ? who.map(function (n) { var v = perMap[n]; return '<div class="person"><span>' + esc(n) + '</span><div class="pbar"><i style="width:' + Math.round((v.sam + v.lc) / wmax * 100) + '%"></i></div><span class="muted small">' + esc(t('whoRow', [v.sam, v.lc])) + '</span></div>'; }).join('') : '<div class="muted small">' + esc(t('empty')) + '</div>') + '</section>' +
    '<section class="card"><div class="hd"><h2>' + esc(t('feedTitle')) + '</h2><button class="small" data-open="ACT">' + esc(t('attAll')) + '</button></div>' + (fd.length ? fd.map(function (e) { return '<div class="person" style="grid-template-columns:96px 1fr 44px"><span class="muted small">' + esc(dd(e.at) + ' ' + p2(new Date(e.at).getHours()) + ':' + p2(new Date(e.at).getMinutes())) + '</span><span>' + esc((e.by ? e.by + ' · ' : '') + e.what + ' ' + e.style) + '</span><span class="tool">' + esc(e.tool) + '</span></div>'; }).join('') : '<div class="muted small">' + esc(t('empty')) + '</div>') + '</section></div></div>';
  h += '<div class="muted small">' + esc(t('foot')) + '</div>';
  host.innerHTML = h;
}

// ---------- drawer ----------
function openDrawer(kind, st, el) { S.dr = { kind: kind, st: st || 'ALL', el: el || null }; S.dpu = S.pu || ''; if (kind === 'KZ' && S.kzTab !== 'year') S.kzTab = 'month'; drawer(true); }
function closeDrawer() { var el = S.dr && S.dr.el; S.dr = null; drawer(); if (el && document.body.contains(el)) el.focus(); }
function wkSwitch() { return '<div class="dwk"><button data-wk="-1" aria-label="' + esc(t('wkPrev')) + '">◀</button><b>' + esc(wkText(S.wk)) + '</b><button data-wk="1" aria-label="' + esc(t('wkNext')) + '">▶</button><button data-wk="0">' + esc(t('wkThis')) + '</button></div>'; }
function drawer(focus) {
  var on = !!(S.dr && S.d); $('drawer').classList.toggle('on', on); $('scrim').classList.toggle('on', on); if (!on) return;
  var k = S.dr.kind, st = S.dr.st, c = compute(), title = '', body = '';
  if (S.dr.sel) { var dv = detailView(c); if (dv) { $('dtitle').textContent = dv.title; $('dbody').innerHTML = dv.body; $('dclose').setAttribute('aria-label', t('closeLbl')); if (focus) $('drawer').focus(); fillEvidence(); return; } S.dr.sel = null; }
  if (k === 'LC' || k === 'SAM') {
    var W = k === 'LC' ? c.lcw : c.samw, ST = k === 'LC' ? LCST : SAMST, order = Object.keys(ST), rows = W.rows.filter(function (r) { return st === 'ALL' || r.status === st; });
    title = t(k === 'LC' ? 'tLc' : 'tSam');
    body = (k === 'SAM' ? rvSection(c) : '') + wkSwitch() + chipRow([['ALL', t('xAll', [W.total])]].concat(order.map(function (s) { return [s, t(ST[s][0]) + ' ' + W.counts[s]]; })), st, 'data-dst') +
      table([t('style'), t('xLine'), t('first'), t('xStatus'), t(k === 'LC' ? 'xChecked' : 'xSavedBy')], rows.map(function (r) { return [esc(r.style), esc(r.lines), dd(r.first), tag(ST[r.status][1], t(ST[r.status][0])), esc(r.by ? r.by + (k === 'LC' && r.rounds > 1 ? ' · ' + r.rounds : '') + (k === 'SAM' && r.saving != null ? ' · −' + fmt(r.saving, 2) : '') : '–')]; })) + '<p class="muted small">' + esc(t('dWeekNote')) + '</p>';
  } else if (k === 'KZ') {
    var tab = S.kzTab === 'year' ? 'year' : 'month';
    var Z = tab === 'year' ? c.kzYear : c.kz, KST = { APPROVED: ['kzApproved', 't-ok'], SUBMITTED: ['kzSubmitted', 't-warn'], REVISION: ['kzRevision', 't-mute'], DRAFT: ['kzDraft', 't-mute'], REJECTED: ['kzRejected', 't-bad'] }, zr = Z.rows.filter(function (r) { return st === 'ALL' || r.status === st; });
    title = t('tKz') + ' · ' + (tab === 'year' ? c.kzYrLbl : c.kzMoLbl);
    var kzTabs = chipRow([['month', t('kzTabMonth', [c.kzMoLbl]) + ' (' + c.kz.total + ')'], ['year', t('kzTabYear', [c.kzYrLbl]) + ' (' + c.kzYear.total + ')']], tab, 'data-kzt');
    var kzSum = '<p style="margin:0 0 10px"><b>' + esc(t('kzSumLine', [Z.counts.APPROVED, fmt(Z.sah, 0), Z.tiers['Token/Quarterly']])) + '</b></p>';
    body = kzTabs + kzSum + chipRow([['ALL', t('xAll', [Z.total])]].concat(Object.keys(KST).map(function (s2) { return [s2, t(KST[s2][0]) + ' ' + Z.counts[s2]]; })), st, 'data-dst') +
      table([t('kzNo'), t('kzDate'), t('kzProject'), t('puCol'), t('kzBy'), t('xStatus'), t('kzSah'), t('kzTier'), t('kzWait'), ''], zr.map(function (r) { return [esc(r.kpNo || '–'), esc(r.kaizenDate ? SD.dm(r.kaizenDate) : dd(r.at)), esc(r.name), esc(r.pu), esc(r.by), tag(KST[r.status][1], t(KST[r.status][0])), fmt(r.sah, 1), esc(r.tier), r.status === 'SUBMITTED' ? t('kzDays', [r.wait]) : '', r.status === 'SUBMITTED' ? '<button class="small" data-sel="KZ:' + esc(r.id) + '">' + esc(canDecide(r.pu) ? t('decide') : t('view')) + '</button>' : '']; }), [0, 0, 0, 0, 0, 0, 1, 0, 1, 0]) +
      '<h3>' + esc(t('kzMsTitle')) + '</h3>' + (Z.miles.length ? table([t('kzNo'), t('kzProject'), t('puCol'), t('kzMsKind'), t('kzMsDate'), t('left')], Z.miles.map(function (m) { return [esc(m.kpNo || '–'), esc(m.name), esc(m.pu), t(m.kind === 'PDN' ? 'kzMsPdn' : 'kzMsSam'), dd(Date.parse(m.date)), tag(m.days < 0 ? 't-bad' : 't-warn', m.days < 0 ? t('kzLate', [-m.days]) : t('kzDays', [m.days]))]; }), [0, 0, 0, 0, 0, 0]) : '<p class="muted">' + esc(t('kzMsNone')) + '</p>') +
      '<p class="muted small">' + esc(t('kzNote')) + '</p>';
  } else if (k === 'SAVED') {
    var V = SD.samSavedWeek(S.d.saved, S.d.samPlan, { weekStart: S.wk, pu: S.pu, lineMap: S.map || {} });
    title = t('savedWkDrawer', [isoWeekNo(S.wk)]);
    body = wkSwitch() + '<p><b>' + esc(t('savedWkTotal', [V.total.n, fmt(V.total.saving, 2), fmt(V.total.pct, 1), V.total.opsSaved, V.total.opsTotal])) + '</b></p>' +
      table([t('style'), t('puCol'), t('xSavedBy'), t('xSavedAt'), t('xVerA'), t('xFinal'), t('xSave'), t('xPct'), t('xOps')], V.rows.map(function (r) { return [esc(r.style), esc(r.pu), esc(r.by), dd(r.at), fmt(r.verA, 2), fmt(r.final, 2), fmt(r.saving, 2), fmt(r.pct, 1) + ' %', r.opsSaved + ' / ' + r.opsTotal]; }), [0, 0, 0, 0, 1, 1, 1, 1, 1]) + '<p class="muted small">' + esc(t('savedWkNote')) + '</p>';
  } else if (k === 'PREP') {
    title = t('tPrep'); var P = SD.prepStatus(S.d.shortage, { pu: S.dpu });
    if (!P) body = '<p class="muted">' + esc(t('pNoSnap')) + '</p>';
    else body = '<h3 style="margin-top:0">1 · ' + esc(t('p1')) + '</h3>' + table([t('xGroup'), t('xNeed'), t('xAvail'), t('xShortC'), t('xFirst'), t('xStatus')], P.groups.map(function (g) { return [esc(g.group), g.need, g.avail, g.short ? tag(g.status === 'SHORT' ? 't-bad' : 't-warn', g.short) : '0', esc(g.firstShort ? SD.dm(g.firstShort) : '–'), tag(({ SHORT: 't-bad', TIGHT: 't-warn', ENOUGH: 't-ok' })[g.status], g.status === 'SHORT' ? t('stShort') : g.status === 'TIGHT' ? t('stTight', [10]) : t('stEnough'))]; }), [0, 1, 1, 1, 0, 0]) +
      '<p class="muted small">' + esc(t('pNote1')) + (P.at ? ' ' + esc(t('pSnapAt', [dtm(P.at), P.by])) : '') + '</p>' +
      '<h3>2 · ' + esc(t('p2', [S.dpu || t('gateAll')])) + '</h3>' + chipRow(P.pus.map(function (p) { return [p, p]; }).concat([['', t('gateAll')]]), S.dpu, 'data-dpu') +
      table([t('xGroup'), t('xInUse'), t('xPrepped'), t('xIdle')], P.puUse.map(function (g) { return [esc(g.group), g.inUse, g.prepped, g.idle]; }), [0, 1, 1, 1]) + '<p class="muted small">' + esc(t('pNote2')) + '</p>';
  } else {
    title = t('feedTitle'); var fd = SD.feed((S.d.lcAct || []).concat(S.d.samAct || []), { from: from(), max: 80 }); S.feedRows = fd;
    body = '<div style="margin-bottom:8px"><button class="bt-xl" id="bCsv">' + esc(t('exportCsv')) + '</button></div>' + table([t('at'), t('tool'), t('by'), t('what'), t('style'), t('detail')], fd.map(function (e) { return [dtm(e.at), tag('t-info', e.tool), esc(e.by), esc(e.what), esc(e.style), esc(String(e.detail).slice(0, 120))]; }));
  }
  $('dtitle').textContent = title; $('dbody').innerHTML = body; $('dclose').setAttribute('aria-label', t('closeLbl'));
  if ($('bCsv')) $('bCsv').onclick = exportCsv; if (focus) $('drawer').focus();
}

// ---------- Kaizen evidence: ACE code (before / after), photos, videos ----------
var MEDIA = {};                                                        // blob URLs made while the page is open
function aceHtml(it) {
  var blocks = KZCore.getGsdBlocks(it).filter(function (b) { return (b.before && b.before.length) || (b.after && b.after.length); });
  if (!blocks.length) return '<p class="muted small">' + esc(t('aceNone')) + '</p>';
  var totB = 0, totA = 0, rem = 0, add = 0, mod = 0, body = [];
  blocks.forEach(function (blk) {
    var b = blk.before || [], a = blk.after || [], sb = KZCore.sumGsdSam(b), sa = KZCore.sumGsdSam(a), d = KZCore.diffGsdRows(b, a); totB += sb; totA += sa; rem += d.stats.removed; add += d.stats.added; mod += d.stats.modified;
    if (blocks.length > 1) body.push('<tr class="dgrp"><td colspan="4">' + esc(blk.label || 'OPN') + ' – ' + sb.toFixed(4) + '</td><td colspan="4">' + esc(blk.label || 'OPN') + ' – ' + sa.toFixed(4) + '</td></tr>');
    d.rows.forEach(function (row) {
      var L = row.left, R = row.right, lc = row.kind === 'DEL' || row.kind === 'DEL_ADD' ? 'dd-del' : row.kind === 'MOD' ? 'dd-mod' : L ? '' : 'dd-emp', rc = row.kind === 'ADD' || row.kind === 'DEL_ADD' ? 'dd-add' : row.kind === 'MOD' ? 'dd-mod' : R ? '' : 'dd-emp';
      body.push('<tr><td class="' + lc + '">' + (L ? '<b>' + esc(L.code) + '</b>' : '') + '</td><td class="n ' + lc + '">' + (L ? esc(L.freq) : '') + '</td><td class="' + lc + '">' + (L ? esc(L.desc) : '') + '</td><td class="n ' + lc + '">' + (L ? esc(L.sam) : '') + '</td>' +
        '<td class="' + rc + '" style="border-left:2px solid var(--line)">' + (R ? '<b>' + esc(R.code) + '</b>' : '') + '</td><td class="n ' + rc + '">' + (R ? esc(R.freq) : '') + '</td><td class="' + rc + '">' + (R ? esc(R.desc) : '') + '</td><td class="n ' + rc + '">' + (R ? esc(R.sam) : '') + '</td></tr>');
    });
  });
  var dl = Math.round((totA - totB) * 10000) / 10000;
  return '<div class="small" style="margin:6px 0">' + tag('t-bad', '-' + rem + ' ' + t('aceRem')) + ' ' + tag('t-ok', '+' + add + ' ' + t('aceAdd')) + (mod ? ' ' + tag('t-warn', '~' + mod + ' ' + t('aceMod')) : '') + ' ' + tag(dl <= 0 ? 't-ok' : 't-bad', 'Δ ' + (dl > 0 ? '+' : '') + dl.toFixed(4)) + '</div>' +
    '<div class="scroll" style="max-height:300px"><table><thead><tr><th colspan="4">' + esc(t('kzBefore')) + ' (' + totB.toFixed(4) + ')</th><th colspan="4" style="border-left:2px solid var(--line)">' + esc(t('kzAfter')) + ' (' + totA.toFixed(4) + ')</th></tr><tr><th>' + esc(t('aceCode')) + '</th><th class="n">F</th><th>' + esc(t('aceDesc')) + '</th><th class="n">SAM</th><th style="border-left:2px solid var(--line)">' + esc(t('aceCode')) + '</th><th class="n">F</th><th>' + esc(t('aceDesc')) + '</th><th class="n">SAM</th></tr></thead><tbody>' + body.join('') + '</tbody></table></div>';
}
function evidenceHtml(it) {
  var h = '<h3>' + esc(t('aceTitle')) + '</h3>' + aceHtml(it) + '<h3>' + esc(t('evTitle')) + '</h3>';
  ['Before', 'After'].forEach(function (side) {
    var vids = KZCore.getVideos(it, side), imgs = it['images' + side] || [];
    h += '<div class="mbx"><b>' + esc(t(side === 'Before' ? 'kzBefore' : 'kzAfter')) + '</b><div class="thumbs" data-imgs="' + side + '">' + (imgs.length ? '<span class="muted small">…</span>' : '<span class="muted small">' + esc(t('noPhoto')) + '</span>') + '</div>' +
      vids.map(function (v, i) { return '<div style="margin-top:6px"><button class="small" data-vid="' + side + ':' + i + '">🎬 ' + esc(v.label || t('kzVideo')) + '</button> <span class="muted small">' + esc((v.ref || '').replace(/^(media:|vdir:|vfile:)/, '')) + '</span></div>'; }).join('') + '</div>';
  });
  return h + '<div id="dvid"></div>';
}
async function mediaUrl(ref) {                                          // photo: data URL or data\kaizen\media\<file>
  if (!ref) return ''; if (ref.indexOf('data:') === 0) return ref; if (ref.indexOf('media:') !== 0) return '';
  var f = ref.slice(6); if (MEDIA[f]) return MEDIA[f];
  try { var k = await sub(S.dir, 'kaizen/media'); if (!k) return ''; MEDIA[f] = URL.createObjectURL(await (await k.getFileHandle(f)).getFile()); return MEDIA[f]; } catch (e) { return ''; }
}
async function findFile(dir, name, depth) {
  try { for await (var e of dir.values()) if (e.kind === 'file' && e.name === name) return e; } catch (x) { }
  if (depth > 0) { try { for await (var d of dir.values()) if (d.kind === 'directory') { var r = await findFile(d, name, depth - 1); if (r) return r; } } catch (x) { } } return null;
}
async function videoUrl(ref) {                                          // http(s) link | media:<file> in data\kaizen\media | vdir: / vfile: = file in the video folder the Kaizen tool uses (picked once here)
  ref = String(ref || '').trim(); if (/^https?:\/\//i.test(ref)) return ref; if (MEDIA[ref]) return MEDIA[ref];
  var name = ref.replace(/^(media:|vdir:|vfile:)/, '');
  if (ref.indexOf('media:') === 0) { var u = await mediaUrl(ref); if (u) return u; }
  var vd = S.videoDir || (S.videoDir = await kvGet('videoDir'));
  if (vd) { try { if ((await vd.queryPermission({ mode: 'read' })) !== 'granted') await vd.requestPermission({ mode: 'read' }); } catch (e) { } }
  if (!vd) { try { vd = S.videoDir = await showDirectoryPicker({ id: 'sdVideo', mode: 'read' }); await kvSet('videoDir', vd); } catch (e) { return ''; } }
  var fh = null;
  if (ref.indexOf('vdir:') === 0) { try { var cur = vd, parts = name.split('/'); for (var i = 0; i < parts.length - 1; i++) cur = await cur.getDirectoryHandle(parts[i]); fh = await cur.getFileHandle(parts[parts.length - 1]); } catch (e) { fh = null; } }
  if (!fh) fh = await findFile(vd, name.split('/').pop(), 4);
  if (!fh) return ''; return (MEDIA[ref] = URL.createObjectURL(await fh.getFile()));
}
async function fillEvidence() {
  var sel = S.dr && S.dr.sel; if (!sel || sel.indexOf('KZ:') !== 0) return; var it = (S.d.kz || []).filter(function (x) { return x.id === sel.slice(3); })[0]; if (!it) return;
  for (var side of ['Before', 'After']) {
    var box = document.querySelector('[data-imgs="' + side + '"]'); if (!box) continue; var imgs = it['images' + side] || []; if (!imgs.length) continue; var out = [];
    for (var r of imgs) { var u = await mediaUrl(r); if (u) out.push('<a href="' + esc(u) + '" target="_blank" rel="noopener"><img src="' + esc(u) + '" alt=""></a>'); }
    box.innerHTML = out.join('') || '<span class="muted small">' + esc(t('noPhoto')) + '</span>';
  }
}
async function playVideo(side, i) {
  var it = (S.d.kz || []).filter(function (x) { return x.id === S.dr.sel.slice(3); })[0], v = it && KZCore.getVideos(it, side)[i]; if (!v) return;
  var host = $('dvid'), raw = String(v.ref || '').trim();
  if (/^(file:|\\\\|[A-Za-z]:[\\\/]|\/)/.test(raw)) {                       // a plain path (network share / disk): the browser cannot read it from a page; give the path to copy and a link that works when this page is opened from a file
    var href = /^file:/i.test(raw) ? raw : 'file:///' + raw.replace(/^\\\\/, '').replace(/\\/g, '/');
    host.innerHTML = '<p class="small"><b>' + esc(v.label || t('kzVideo')) + '</b><br><code>' + esc(raw) + '</code></p><p class="muted small">' + esc(t('vidPath')) + '</p><a href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(t('vidOpen')) + '</a>'; return;
  }
  host.innerHTML = '<p class="muted small">' + esc(t('vidLoading')) + '</p>'; var u = await videoUrl(v.ref);
  if (!u) { host.innerHTML = '<p class="tag t-warn" style="white-space:normal">' + esc(t('vidNotFound', [String(v.ref || '').replace(/^(media:|vdir:|vfile:)/, '')])) + '</p>'; return; }
  host.innerHTML = '<div class="small"><b>' + esc(v.label || t('kzVideo')) + '</b> · <a href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(t('vidOpen')) + '</a></div><video controls autoplay style="width:100%;max-height:360px;background:#000;border-radius:8px" src="' + esc(u) + '"></video>';
}
// ---------- decisions: the Supervisor of the Main PU approves from here (the ONLY place this page writes) ----------
function canDecide(pu) { return SD.puMatch(pu, S.pu); }
function rvSection(c) {
  var P = c.rv.pending; if (!P.length) return '<p class="muted small">' + esc(t('rvNone')) + '</p>';
  return '<h3 style="margin-top:0">' + esc(t('rvTitle', [P.length])) + '</h3><p class="muted small">' + esc(t('rvHint')) + '</p>' +
    table([t('style'), t('rvFrom'), t('rvTarget'), t('rvBy'), t('xSavedAt'), t('kzWait'), ''], P.map(function (x) { return [esc(x.style), esc(x.fromPu), esc(x.targetPu), esc(x.by), dd(x.at), t('kzDays', [x.wait]), '<button class="small" data-sel="RV:' + esc(x.key) + '">' + esc(canDecide(x.targetPu) ? t('decide') : t('view')) + '</button>']; }), [0, 0, 0, 0, 0, 1, 0]) + '<hr style="border:0;border-top:1px solid var(--line);margin:14px 0">';
}
function kv(a, b) { return '<tr><th style="width:34%">' + esc(a) + '</th><td>' + (b == null || b === '' ? '–' : esc(b)) + '</td></tr>'; }
function decisionBar(type, id, can, rejectNeedsNote) {
  if (!can) return '<p class="tag t-warn" style="white-space:normal">' + esc(t('noRight', [S.pu || ''])) + '</p>';
  return '<label class="small muted" for="dnote">' + esc(t('noteLbl')) + '</label><textarea id="dnote" rows="3" style="width:100%;font:inherit;padding:6px 8px;border:1px solid var(--line);border-radius:8px;background:var(--panel);color:var(--text)"></textarea>' +
    '<div id="dmsg" class="tag t-bad" hidden style="margin:6px 0;white-space:normal"></div>' +
    '<div class="mrow" style="margin-top:8px;flex-wrap:wrap"><button class="ok" data-act="' + type + ':' + esc(id) + ':APPROVED">' + esc(t('btnApprove')) + '</button>' +
    (type === 'KZ' ? '<button class="bt-warn" data-act="KZ:' + esc(id) + ':REVISION">' + esc(t('btnRevise')) + '</button>' : '') + '<button class="bt-bad" data-act="' + type + ':' + esc(id) + ':REJECTED">' + esc(t('btnReject')) + '</button></div><p class="muted small">' + esc(t('decideNote', [t('writeNote')])) + '</p>';
}
function detailView(c) {
  var parts = String(S.dr.sel).split(':'), type = parts[0], id = parts.slice(1).join(':'), back = '<button data-back="1">‹ ' + esc(t('back')) + '</button>';
  if (type === 'KZ') {
    var it = (S.d.kz || []).filter(function (x) { return x.id === id; })[0]; if (!it || it.status !== 'SUBMITTED') return null;
    var m = KZCore.calcMetrics(it, Object.assign({}, KZCore.DEFAULT_CONFIG, S.d.kzCfg || {})), emps = (it.employees || []).map(function (e) { return e.name; }).join(', ') || it.createdBy;
    return { title: t('tKz') + ' · ' + (it.projectName || ''), body: back + '<table style="margin:10px 0"><tbody>' + kv(t('kzProject'), it.projectName) + kv(t('puCol'), it.pu) + kv(t('kzBy'), emps) + kv(t('kzType'), it.kaizenType) + kv(t('kzDate'), it.kaizenDate) +
      kv(t('kzProblem'), it.problemStatement) + kv(t('kzBefore'), it.beforeDesc) + kv(t('kzAfter'), it.afterDesc) + kv('SAM ' + t('kzBeforeW'), fmt(m.samBefore, 3)) + kv('SAM ' + t('kzAfterW'), fmt(m.samAfter, 3)) + kv(t('kzPct'), fmt(m.pctProd * 100, 1) + ' %') +
      kv(t('kzQty'), fmt(m.qty6m)) + kv(t('kzSah'), fmt(m.sahSaving, 1)) + kv(t('kzTier'), m.counterCheck) + '</tbody></table>' + evidenceHtml(it) + decisionBar('KZ', id, canDecide(it.pu)) };
  }
  var r = (S.d.rev || []).filter(function (x) { return x.styleKey === id; })[0]; if (!r || r.status !== 'PENDING') return null; var sm = r.summary || {};
  var rows = (r.rows || []).filter(function (x) { return x.newSam != null; });
  return { title: t('tSam') + ' · ' + (r.style || id), body: back + '<table style="margin:10px 0"><tbody>' + kv(t('style'), r.style) + kv(t('customer'), r.customer) + kv(t('rvFrom'), r.fromPu) + kv(t('rvTarget'), r.targetPu) + kv(t('rvBy'), r.sentBy) + kv(t('xSavedAt'), dtm(SD.toMs(r.sentAt))) + kv(t('xLine'), r.lines) +
    kv(t('xVerA'), fmt(sm.totalVerA, 2)) + kv(t('xFinal'), fmt(sm.totalFinal, 2)) + kv(t('xSave'), fmt(sm.totalSaving, 2) + (sm.savingPct != null ? ' (' + fmt(sm.savingPct, 1) + ' %)' : '')) + '</tbody></table>' +
    (rows.length ? table([t('xOp'), t('opName'), t('xVerA'), t('rvProp'), t('xFinal')], rows.map(function (x) { return [esc(x.opNo), esc(x.opName), fmt(x.verA, 3), fmt(x.proposedSam, 3), fmt(x.newSam, 3)]; }), [0, 0, 1, 1, 1]) : '') + decisionBar('RV', id, canDecide(r.targetPu)) };
}
// write access is asked only when the first decision is made (the page opens the folder read-only)
async function ensureWrite() {
  try { if ((await S.dir.queryPermission({ mode: 'readwrite' })) === 'granted') return true; return (await S.dir.requestPermission({ mode: 'readwrite' })) === 'granted'; } catch (e) { return false; }
}
async function subCreate(root, path) { var d = root; for (var p of path.split('/')) d = await d.getDirectoryHandle(p, { create: true }); return d; }
async function writeText(dir, name, text) { var fh = await dir.getFileHandle(name, { create: true }), w = await fh.createWritable(); await w.write(text); await w.close(); }
async function appendLine(dir, name, line) { var prev = ''; try { prev = await (await (await dir.getFileHandle(name)).getFile()).text(); } catch (e) { } if (prev && prev.slice(-1) !== '\n') prev += '\n'; await writeText(dir, name, prev + line + '\n'); }
function dmsg(key, a) { var m = $('dmsg'); if (m) { m.textContent = t(key, a); m.hidden = false; } }
async function decide(type, id, decision) {
  var note = ($('dnote') && $('dnote').value || '').trim();
  if (decision !== 'APPROVED' && !note) return dmsg('needNote');
  if (!(await ensureWrite())) return dmsg('noWrite');
  document.querySelectorAll('[data-act]').forEach(function (b) { b.disabled = true; });
  try {
    var now = new Date().toISOString(), who = S.user.name;
    if (type === 'KZ') {
      var kzDir = await subCreate(S.dir, 'kaizen'), itDir = await subCreate(kzDir, 'items'), cur = await readOne(itDir, id + '.json');
      if (!cur || cur.status !== 'SUBMITTED') { dmsg('changed'); return load(); }
      if (!canDecide(cur.pu)) return dmsg('noRight', [S.pu]);
      if (decision === 'APPROVED' && !cur.kpNo) {
        var yr = Number((cur.kaizenDate || now).slice(0, 4)) || new Date().getFullYear(), all = await readJson(S.dir, 'kaizen/items'), counter = (await readOne(kzDir, 'kp_counter.json')) || {};
        var gen = await KZCore.reserveKpNumber(kzDir, yr, id, who, all, counter), now2 = await readOne(itDir, id + '.json');
        if (!now2 || now2.status !== 'SUBMITTED' || now2.updatedAt !== cur.updatedAt) { dmsg('changed'); return load(); }      // decided or edited by somebody else meanwhile
        cur.kpNo = gen.kpNo; counter = (await readOne(kzDir, 'kp_counter.json')) || {}; if (!(counter[String(gen.year)] > gen.seq)) counter[String(gen.year)] = gen.seq; await writeText(kzDir, 'kp_counter.json', JSON.stringify(counter, null, 2));
      }
      cur.status = decision; cur.reviewComment = note; cur.reviewedBy = who; cur.reviewedAt = now; cur.updatedAt = now;
      await writeText(itDir, id + '.json', JSON.stringify(cur, null, 2));
      await appendLine(await subCreate(kzDir, 'activity'), now.slice(0, 10) + '.jsonl', JSON.stringify({ at: now, by: who, role: 'sup', pu: cur.pu, action: decision === 'APPROVED' ? 'APPROVE' : decision === 'REVISION' ? 'REVISION' : 'REJECT', id: cur.id, kpNo: cur.kpNo || '', status: decision, via: 'dashboard' }));
      if (S.d && S.d.kz) { var ki = S.d.kz.findIndex(function (x) { return x && x.id === cur.id; }); if (ki >= 0) S.d.kz[ki] = cur; else S.d.kz.push(cur); }
    } else {
      var ssDir = await subCreate(S.dir, 'sam_saving'), rvDir = await subCreate(ssDir, 'reviews'), fn = id.replace(/[^A-Za-z0-9._-]/g, '_') + '.json', rv = await readOne(rvDir, fn);
      if (!rv || rv.status !== 'PENDING') { dmsg('changed'); return load(); }
      if (!canDecide(rv.targetPu)) return dmsg('noRight', [S.pu]);
      rv.status = decision; rv.reviewedBy = who; rv.reviewedAt = now; rv.reviewNote = note;
      await writeText(rvDir, fn, JSON.stringify(rv, null, 2));
      await appendLine(await subCreate(ssDir, 'activity'), now.slice(0, 7) + '.jsonl', JSON.stringify({ at: now, user: who, role: 'Supervisor', action: decision === 'APPROVED' ? 'APPROVE_REVIEW' : 'REJECT_REVIEW', style: rv.style, detail: rv.fromPu + ' → ' + rv.targetPu + (note ? ' · ' + note : '') + ' (dashboard)' }));
      if (S.d && S.d.rev) { var ri = S.d.rev.findIndex(function (x) { return x && x.styleKey === rv.styleKey; }); if (ri >= 0) S.d.rev[ri] = rv; else S.d.rev.push(rv); }
    }
    S.dr.sel = null; S.flash = t('doneMsg', [t(decision === 'APPROVED' ? 'btnApprove' : decision === 'REVISION' ? 'btnRevise' : 'btnReject')]);
    if (S.d) { S.d.at = Date.now(); saveSnap(); }
    render();
    if (S.dr) $('dbody').insertAdjacentHTML('afterbegin', '<p class="tag t-ok" style="white-space:normal">' + esc(S.flash) + '</p>');
  } catch (e) { dmsg('writeFail', [e.message]); document.querySelectorAll('[data-act]').forEach(function (b) { b.disabled = false; }); }
}
function exportCsv() { var rows = [[t('at'), t('tool'), t('by'), t('what'), t('style'), t('detail')]].concat((S.feedRows || []).map(function (e) { return [new Date(e.at).toISOString(), e.tool, e.by, e.what, e.style, e.detail]; })); var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([SD.csv(rows)], { type: 'text/csv' })); a.download = 'supervisor_activity.csv'; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000); }

function render() {
  [].forEach.call(document.querySelectorAll('[data-t]'), function (e) { e.textContent = t(e.dataset.t); });
  [].forEach.call(document.querySelectorAll('.lang [data-lang]'), function (b) { b.classList.toggle('on', b.dataset.lang === LANG); });
  var inDash = !!(S.user && S.dir && S.pu !== null); $('bRef').hidden = !inDash; $('btnLogout').hidden = !inDash; $('userChip').hidden = !inDash; $('userChip').textContent = S.user ? '👤 ' + S.user.name : ''; $('ctl').innerHTML = inDash ? ctlHtml() : '';
  $('msg').innerHTML = S.dir && S.d ? '<span class="dot"></span>' + esc(t('loaded', [S.files, dtm(S.d.at)])) + (S.loading ? ' · ' + esc(t('loading')) : '') : esc(S.loading ? t('loading') : '');
  if (inDash) dashboard(); else $('main').innerHTML = '';
  drawer();
}
document.addEventListener('click', function (e) {
  var b;
  if ((b = e.target.closest('[data-pu]'))) { var v = b.dataset.pu; lsSet('sd_pu', v); S.pu = v === '*' ? '' : v; S.attF = 'ALL'; return render(); }
  if ((b = e.target.closest('[data-per]'))) { S.per = +b.dataset.per; lsSet('sd_per', String(S.per)); return render(); }
  if ((b = e.target.closest('[data-wk]'))) { var n = +b.dataset.wk; S.wk = n === 0 ? SD.weekStart(Date.now()) : SD.addDays(S.wk, 7 * n); return render(); }
  if ((b = e.target.closest('[data-flow]'))) { var f = b.dataset.flow.split('|'); return openDrawer(f[0], f[1], b); }
  if ((b = e.target.closest('[data-saved]'))) { S.wk = +b.dataset.saved; render(); return openDrawer('SAVED', 'ALL', null); }
  if ((b = e.target.closest('[data-open-kz]'))) { S.kzTab = b.dataset.openKz === 'year' ? 'year' : 'month'; return openDrawer('KZ', 'ALL', b); }
  if ((b = e.target.closest('[data-kzt]'))) { S.kzTab = b.dataset.kzt === 'year' ? 'year' : 'month'; if (S.dr) S.dr.st = 'ALL'; return drawer(); }
  if ((b = e.target.closest('[data-open]'))) { if (b.dataset.open === 'KZ') S.kzTab = 'month'; return openDrawer(b.dataset.open, 'ALL', b); }
  if ((b = e.target.closest('[data-attf]'))) { S.attF = b.dataset.attf; return render(); }
  if ((b = e.target.closest('[data-more]'))) { S.attMore = !S.attMore; return render(); }
  if ((b = e.target.closest('[data-dst]'))) { S.dr.st = b.dataset.dst; return drawer(); }
  if ((b = e.target.closest('[data-vid]'))) { var vv = b.dataset.vid.split(':'); return playVideo(vv[0], +vv[1]); }
  if ((b = e.target.closest('[data-sel]'))) { S.dr.sel = b.dataset.sel; return drawer(); }
  if (e.target.closest('[data-back]')) { S.dr.sel = null; return drawer(); }
  if ((b = e.target.closest('[data-act]'))) { var a = b.dataset.act.split(':'); return decide(a[0], a.slice(1, -1).join(':'), a[a.length - 1]); }
  if ((b = e.target.closest('[data-dpu]'))) { S.dpu = b.dataset.dpu; return drawer(); }
  if (e.target.id === 'scrim' || e.target.closest('#dclose')) return closeDrawer();
});
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && S.dr) return closeDrawer();
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('i[data-flow]')) { e.preventDefault(); e.target.click(); }
});
$('lgDirBtn').onclick = chooseDir; $('lgStart').onclick = startSession; $('btnLogout').onclick = showLogin;
$('lgName').onkeydown = function (e) { if (e.key === 'Enter') startSession(); };
$('bRef').onclick = function () { load(true); };
[].forEach.call(document.querySelectorAll('.lang [data-lang]'), function (b) { b.onclick = function () { LANG = b.dataset.lang; lsSet('ie_site_lang', LANG); document.documentElement.lang = LANG; render(); paintLogin(); }; });
S.per = lsGet('sd_per') != null && [0, 7, 30, 90].indexOf(+lsGet('sd_per')) >= 0 ? +lsGet('sd_per') : 30; S.wk = SD.weekStart(Date.now());
document.documentElement.lang = LANG;
// start: remembered name + PU + a folder that is still allowed -> straight in; otherwise the login (prefilled) and one click on Start
(async function () {
  await reconnect(); if (S.dir) await loadMap();
  var nm = (lsGet('sd_name') || '').trim(), pu = lsGet('sd_pu');
  if (S.dir && nm.length >= 2 && pu && !S.mapErr && (pu === '*' || (S.map && SD.puChoices(S.map).indexOf(pu) >= 0))) { S.user = { name: nm }; S.pu = pu === '*' ? '' : pu; $('login').hidden = true; load(); }
  else { paintLogin(); render(); }
})();
