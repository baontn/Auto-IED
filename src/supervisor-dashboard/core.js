// ===================== Supervisor Dashboard: pure logic (no DOM) =====================
// Reads the records written by Layout Check, IE Báo cáo máy and SAM Saving into the shared `data` folder and summarises them. Nothing is written back.
var SD = (function () {
  var DAY = 864e5;
  function up(s) { return String(s == null ? '' : s).toUpperCase().replace(/\s+/g, ''); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function isoDay(ms) { var d = new Date(ms); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function toMs(v) { if (v == null || v === '') return null; if (typeof v === 'number') return v > 20000 && v < 80000 ? Math.round((v - 25569) * DAY) : v; var m = Date.parse(v); return isNaN(m) ? null : m; }
  function startOfDay(ms) { var d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }
  function weekStart(ms) { var d = new Date(startOfDay(ms)); var wd = (d.getDay() + 6) % 7; return new Date(d.getFullYear(), d.getMonth(), d.getDate() - wd).getTime(); }
  function ageDays(atMs, nowMs) { return atMs == null ? null : Math.max(0, Math.floor((startOfDay(nowMs) - startOfDay(atMs)) / DAY)); }
  function latestBy(list, keyFn, atFn) {                                   // latest record per key (ties: the later one in the list)
    var m = {}; (list || []).forEach(function (r) { var k = keyFn(r); if (k == null || k === '') return; var a = String(atFn(r) || ''); if (!m[k] || a >= m[k].a) m[k] = { a: a, r: r }; });
    return Object.keys(m).map(function (k) { return m[k].r; });
  }
  function inWindow(ms, fromMs) { return fromMs == null || (ms != null && ms >= fromMs); }
  function bump(o, k, n) { o[k] = (o[k] || 0) + (n == null ? 1 : n); }
  function round(x, d) { var f = Math.pow(10, d || 1); return Math.round(x * f) / f; }

  // ---- PU mapping: the same rules as Layout Check (Linemapping.xlsx, columns Line | PU; a line like J03-C or J03 (x) falls back to the text before - _ space or "(") ----
  function K(v) { return v == null ? '' : String(v).trim().toUpperCase(); }
  function baseLine(x) { x = K(x); var m = x.match(/^[^\-_ (]+/); return m ? m[0] : x; }
  function lookupPU(map, ln) { var k = K(ln); if (!k) return 'UNMAPPED'; if (map && map[k]) return map[k]; return (map && map[baseLine(k)]) || 'UNMAPPED'; }
  function parseLineMap(rows) {                                           // rows = sheet as array of arrays; the header row (Line, PU) is looked for in the first 20 rows
    var h = null; for (var i = 0; i < Math.min(rows.length, 20) && !h; i++) { var r = rows[i] || [], c = {}; r.forEach(function (v, j) { var n = K(v); if (n === 'LINE' || n === 'PU') c[n] = j; }); if (c.LINE != null && c.PU != null) h = { row: i, col: c }; }
    var map = {}; if (!h) return map;
    for (var k = h.row + 1; k < rows.length; k++) { var q = rows[k] || [], l = K(q[h.col.LINE]), pu = K(q[h.col.PU]); if (l && pu) map[l] = pu; }
    return map;
  }
  function puSortKey(x) { return String(x).replace(/(\d+)/g, function (m) { return ('000000' + m).slice(-6); }); }
  function puChoices(map) { var s = {}; Object.keys(map || {}).forEach(function (k) { s[map[k]] = 1; }); return Object.keys(s).sort(function (a, b) { return puSortKey(a).localeCompare(puSortKey(b)); }); }
  function pusOf(map, lines, lineUnit) {
    var set = {}; (lines || []).forEach(function (l) { var p = lookupPU(map, l); if (p === 'UNMAPPED' && lineUnit && lineUnit[K(l)]) p = lineUnit[K(l)]; set[p] = 1; });
    var out = Object.keys(set); return out.length ? out : ['UNMAPPED'];
  }
  function puOfPlanStyle(p, lineMap, lineUnit) { return pusOf(lineMap, (p && p.firstLines) || [], lineUnit); }

  // ---- SAM Saving ----
  // saved = records of sam_saving/styles/*.json { styleKey, style, savedAt, savedBy, summary{totalVerA,totalFinal,totalSaving,savingPct} }; plan = style_plan.json { styles{key:{style,firstDate(serial),firstLines,qty,baseline}}, lineUnit }
  function samSummary(saved, plan, o) {
    o = o || {}; var now = o.now || Date.now(), from = o.from == null ? null : o.from, pu = o.pu || '', lineMap = o.lineMap || {}, styles = (plan && plan.styles) || {}, lu = (plan && plan.lineUnit) || {};
    var out = { n: 0, verA: 0, final: 0, saving: 0, pct: 0, sah: 0, sahKnown: 0, byPerson: [], byWeek: [], byPU: [], pending: [], plan: { total: 0, saved: 0 }, last: null }, per = {}, wk = {}, byPu = {};
    var puFor = function (key) { return puOfPlanStyle(styles[key], lineMap, lu); };
    var samePu = function (key) { return !pu || puFor(key).indexOf(pu) >= 0; };
    (saved || []).forEach(function (r) {
      var at = toMs(r.savedAt); if (!inWindow(at, from)) return; var sk = r.styleKey || up(r.style); if (!samePu(sk)) return;
      var s = r.summary || {}, va = +s.totalVerA || 0, fi = +s.totalFinal || 0, sv = s.totalSaving != null ? +s.totalSaving : va - fi, qty = styles[sk] ? (+styles[sk].qty || 0) : 0, sah = qty ? qty * sv / 60 : 0;
      out.n++; out.verA += va; out.final += fi; out.saving += sv; if (qty) { out.sah += sah; out.sahKnown++; }
      var P = per[r.savedBy || '?'] = per[r.savedBy || '?'] || { name: r.savedBy || '?', n: 0, saving: 0, verA: 0, sah: 0, last: null }; P.n++; P.saving += sv; P.verA += va; P.sah += sah; if (at != null && (P.last == null || at > P.last)) P.last = at;
      if (at != null) { var w = weekStart(at), W = wk[w] = wk[w] || { week: w, n: 0, saving: 0, sah: 0 }; W.n++; W.saving += sv; W.sah += sah; }
      puFor(sk).forEach(function (p) { var B = byPu[p] = byPu[p] || { pu: p, n: 0, saving: 0, sah: 0, planned: 0 }; B.n++; B.saving += sv; B.sah += sah; });
      if (at != null && (out.last == null || at > out.last.at)) out.last = { at: at, by: r.savedBy || '', style: r.style || sk };
    });
    out.pct = out.verA > 0 ? out.saving / out.verA * 100 : 0;
    out.byPerson = Object.keys(per).map(function (k) { var P = per[k]; P.pct = P.verA > 0 ? P.saving / P.verA * 100 : 0; return P; }).sort(function (a, b) { return b.n - a.n || a.name.localeCompare(b.name); });
    out.byWeek = Object.keys(wk).map(Number).sort(function (a, b) { return a - b; }).map(function (k) { return wk[k]; });
    // plan coverage: styles of the plan (not the baseline load) vs styles saved by an IE in the tool. MK026-done styles are NOT in the data folder, so "not saved here" can still be fine
    var savedKey = {}; (saved || []).forEach(function (r) { savedKey[r.styleKey || up(r.style)] = 1; });
    var today = startOfDay(now), horizon = o.horizonDays == null ? 14 : o.horizonDays;
    Object.keys(styles).forEach(function (sk) {
      var p = styles[sk]; if (p.baseline || !samePu(sk)) return; var fd = toMs(p.firstDate); if (fd == null) return;
      out.plan.total++; var isSaved = !!savedKey[sk]; if (isSaved) out.plan.saved++;
      puFor(sk).forEach(function (q) { var B = byPu[q] = byPu[q] || { pu: q, n: 0, saving: 0, sah: 0, planned: 0 }; B.planned++; });
      var left = Math.round((fd - today) / DAY);
      if (!isSaved && left <= horizon) out.pending.push({ key: sk, style: p.style || sk, customer: p.customer || '', pu: puFor(sk).join(', '), first: fd, daysLeft: left, qty: +p.qty || 0 });
    });
    out.pending.sort(function (a, b) { return a.daysLeft - b.daysLeft || a.style.localeCompare(b.style); });
    out.byPU = Object.keys(byPu).sort().map(function (k) { return byPu[k]; });
    return out;
  }

  // ---- Layout Check ----
  // vals = validations/*.json { style, status PASS|ACCEPTED|FAIL, pu, user, savedAt }, acts = variations/*.json { style, action, by, at }
  function lcSummary(vals, acts, o) {
    o = o || {}; var now = o.now || Date.now(), from = o.from == null ? null : o.from, pu = o.pu || '';
    var styles = (o.plan && o.plan.styles) || {}, lineMap = o.lineMap || {}, byName = {}; Object.keys(styles).forEach(function (k) { byName[up(styles[k].style || k)] = styles[k]; });
    var puOfV = function (v) { var p = byName[up(v.style)]; var l = p ? pusOf(lineMap, p.firstLines, (o.plan && o.plan.lineUnit) || null).filter(function (x) { return x !== 'UNMAPPED'; }) : []; return l.length ? l : [v.pu || 'UNMAPPED']; };
    var real = (vals || []).filter(function (v) { return v && v.status && v.status !== 'APPROVED'; }).map(function (v) { return Object.assign({}, v, { _pus: puOfV(v) }); }).filter(function (v) { return !pu || v._pus.indexOf(pu) >= 0; });
    var rounds = {}; real.forEach(function (v) { bump(rounds, up(v.style)); });
    var latest = latestBy(real, function (v) { return up(v.style); }, function (v) { return v.savedAt; });
    var out = { total: latest.length, PASS: 0, ACCEPTED: 0, FAIL: 0, byPU: [], fails: [], recent: 0, byPerson: [], acts: {}, openActs: 0, byWeek: [], notChecked: [] }, wk = {}, byPu = {}, per = {};
    latest.forEach(function (v) {
      var at = toMs(v.savedAt); out[v.status] = (out[v.status] || 0) + 1;
      v._pus.forEach(function (pp) { var B = byPu[pp] = byPu[pp] || { pu: pp, PASS: 0, ACCEPTED: 0, FAIL: 0, n: 0 }; B.n++; B[v.status] = (B[v.status] || 0) + 1; });
      if (v.status === 'FAIL') out.fails.push({ style: v.style, pu: v._pus.join(', '), by: v.user || '', at: at, age: ageDays(at, now), rounds: rounds[up(v.style)] });
      if (inWindow(at, from)) { out.recent++; if (at != null) { var w0 = weekStart(at), W0 = wk[w0] = wk[w0] || { week: w0, n: 0 }; W0.n++; } var P = per[v.user || '?'] = per[v.user || '?'] || { name: v.user || '?', n: 0, PASS: 0, ACCEPTED: 0, FAIL: 0 }; P.n++; P[v.status] = (P[v.status] || 0) + 1; }
    });
    out.fails.sort(function (a, b) { return (b.age || 0) - (a.age || 0) || a.style.localeCompare(b.style); });
    out.byPU = Object.keys(byPu).sort().map(function (k) { return byPu[k]; });
    out.byPerson = Object.keys(per).map(function (k) { return per[k]; }).sort(function (a, b) { return b.n - a.n || a.name.localeCompare(b.name); });
    out.byWeek = Object.keys(wk).map(Number).sort(function (a, b) { return a - b; }).map(function (k) { return wk[k]; });
    // plan styles of this PU that are not passed yet and load within the horizon (Layout Check "styleList": not Pass / Accepted)
    var passed = {}; latest.forEach(function (v) { if (v.status !== 'FAIL') passed[up(v.style)] = 1; }); var failed = {}; latest.forEach(function (v) { if (v.status === 'FAIL') failed[up(v.style)] = 1; });
    var today = startOfDay(now), hz = o.horizonDays == null ? 14 : o.horizonDays;
    Object.keys(styles).forEach(function (k) { var p = styles[k]; if (p.baseline) return; var nm = up(p.style || k); if (passed[nm] || failed[nm]) return; var ps = pusOf(lineMap, p.firstLines, (o.plan && o.plan.lineUnit) || null); if (pu && ps.indexOf(pu) < 0) return; var fd = toMs(p.firstDate); if (fd == null) return; var left = Math.round((fd - today) / DAY); if (left <= hz) out.notChecked.push({ style: p.style || k, pu: ps.join(', '), first: fd, daysLeft: left }); });
    out.notChecked.sort(function (a, b) { return a.daysLeft - b.daysLeft || a.style.localeCompare(b.style); });
    var lastAct = latestBy(acts || [], function (a) { return up(a.style); }, function (a) { return a.at; });
    lastAct.forEach(function (a) { bump(out.acts, a.action || '?'); if (a.action && a.action !== 'REOPEN' && !/FIXED|CLOSED|VERIFIED|DB_APPROVED/.test(a.action)) out.openActs++; });
    return out;
  }

  // ---- styles loading in one week (Monday..Sunday): Layout Check status and SAM Saving status per plan style ----
  function addDays(ms, n) { var d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime(); }
  function weekStyles(plan, o, fn) {                                       // plan styles whose first loading date is in the week o.weekStart, of the chosen PU (o.pu '' = all)
    o = o || {}; var ws = o.weekStart == null ? weekStart(o.now || Date.now()) : o.weekStart, we = addDays(ws, 7), lineMap = o.lineMap || {}, styles = (plan && plan.styles) || {}, lu = (plan && plan.lineUnit) || {}, out = [];
    Object.keys(styles).forEach(function (k) {
      var p = styles[k]; if (p.baseline) return; var fd = toMs(p.firstDate); if (fd == null || fd < ws || fd >= we) return;
      var ps = pusOf(lineMap, p.firstLines, lu); if (o.pu && ps.indexOf(o.pu) < 0) return;
      out.push(fn(k, p, fd, ps));
    });
    out.sort(function (a, b) { return a.first - b.first || a.style.localeCompare(b.style); });
    return { ws: ws, rows: out };
  }
  // status of a style = its latest Layout Check record: PASS | ACCEPTED | FAIL, else NC (not checked)
  function lcWeek(vals, plan, o) {
    o = o || {}; var real = (vals || []).filter(function (v) { return v && v.status && v.status !== 'APPROVED'; }), rounds = {}; real.forEach(function (v) { bump(rounds, up(v.style)); });
    var last = {}; latestBy(real, function (v) { return up(v.style); }, function (v) { return v.savedAt; }).forEach(function (v) { last[up(v.style)] = v; });
    var now = o.now || Date.now(), W = weekStyles(plan, o, function (k, p, fd, ps) {
      var nm = p.style || k, v = last[up(nm)], at = v ? toMs(v.savedAt) : null;
      return { key: k, style: nm, pu: ps.join(', '), lines: (p.firstLines || []).join(', '), first: fd, status: v ? v.status : 'NC', by: v ? (v.user || '') : '', at: at, age: ageDays(at, now), rounds: v ? rounds[up(nm)] : 0 };
    });
    var c = { PASS: 0, ACCEPTED: 0, FAIL: 0, NC: 0 }; W.rows.forEach(function (r) { c[r.status] = (c[r.status] || 0) + 1; });
    return { ws: W.ws, total: W.rows.length, counts: c, done: W.rows.length ? Math.round((c.PASS + c.ACCEPTED) / W.rows.length * 100) : 0, rows: W.rows };
  }
  // status of a style = saved by an IE in SAM Saving (SAVED), else by days left to the first loading day: D3 (3 or less, late included) | D7 (4-7) | D14 (8 or more)
  function samWeek(saved, plan, o) {
    o = o || {}; var now = o.now || Date.now(), today = startOfDay(now), sv = {};
    latestBy(saved || [], function (r) { return r.styleKey || up(r.style); }, function (r) { return r.savedAt; }).forEach(function (r) { sv[r.styleKey || up(r.style)] = r; });
    var W = weekStyles(plan, o, function (k, p, fd, ps) {
      var r = sv[k], left = Math.round((fd - today) / DAY), st = r ? 'SAVED' : left <= 3 ? 'D3' : left <= 7 ? 'D7' : 'D14', s = r ? (r.summary || {}) : {};
      return { key: k, style: p.style || k, pu: ps.join(', '), lines: (p.firstLines || []).join(', '), first: fd, status: st, by: r ? (r.savedBy || '') : '', at: r ? toMs(r.savedAt) : null, saving: r ? (s.totalSaving != null ? +s.totalSaving : (+s.totalVerA || 0) - (+s.totalFinal || 0)) : null, daysLeft: left };
    });
    var c = { SAVED: 0, D3: 0, D7: 0, D14: 0 }; W.rows.forEach(function (r) { c[r.status]++; });
    return { ws: W.ws, total: W.rows.length, counts: c, done: W.rows.length ? Math.round(c.SAVED / W.rows.length * 100) : 0, rows: W.rows };
  }

  // styles saved by an IE in SAM Saving during the week o.weekStart (by save date): SAM before / after, saving %, operations saved (new SAM below Ver A) of all operations
  function opsSavedOf(ops) { var n = 0, tot = 0; (ops || []).forEach(function (x) { tot++; if (x && x.verA != null && x.newSam != null && +x.newSam < +x.verA - 1e-9) n++; }); return { saved: n, total: tot }; }
  function samSavedWeek(saved, plan, o) {
    o = o || {}; var ws = o.weekStart == null ? weekStart(o.now || Date.now()) : o.weekStart, we = addDays(ws, 7), lineMap = o.lineMap || {}, styles = (plan && plan.styles) || {}, lu = (plan && plan.lineUnit) || {}, rows = [];
    latestBy(saved || [], function (r) { return r.styleKey || up(r.style); }, function (r) { return r.savedAt; }).forEach(function (r) {
      var at = toMs(r.savedAt); if (at == null || at < ws || at >= we) return; var sk = r.styleKey || up(r.style), p = styles[sk], ps = p ? pusOf(lineMap, p.firstLines, lu) : ['?'];
      if (o.pu && ps.indexOf(o.pu) < 0) return;
      var s = r.summary || {}, va = +s.totalVerA || 0, fi = +s.totalFinal || 0, sv = s.totalSaving != null ? +s.totalSaving : va - fi, ops = opsSavedOf(r.ops);
      rows.push({ key: sk, style: r.style || sk, pu: ps.join(', '), by: r.savedBy || '', at: at, verA: va, final: fi, saving: sv, pct: s.savingPct != null ? +s.savingPct : (va > 0 ? sv / va * 100 : 0), opsSaved: ops.saved, opsTotal: ops.total || +s.totalOps || 0 });
    });
    rows.sort(function (a, b) { return b.at - a.at; });
    var t = { n: rows.length, verA: 0, saving: 0, opsSaved: 0, opsTotal: 0 }; rows.forEach(function (r) { t.verA += r.verA; t.saving += r.saving; t.opsSaved += r.opsSaved; t.opsTotal += r.opsTotal; });
    t.pct = t.verA > 0 ? t.saving / t.verA * 100 : 0;
    return { ws: ws, rows: rows, total: t };
  }

  // ---- Prep machines (supervisor view = machine status only): snapshot written by IE Bao cao may as data\prep\shortage.json ----
  // { version:1, at, by, groups:[{ group, need (peak need in the period), avail, firstShort 'YYYY-MM-DD'|'', pus:{ 'PU1':{inUse, prepped, idle} } }] }
  // ENOUGH: available >= need and the spare is at least tightPct % of the need; TIGHT: spare under tightPct %; SHORT: need above available
  function prepStatus(snap, o) {
    o = o || {}; if (!snap || !snap.groups || !snap.groups.length) return null;
    var tp = o.tightPct == null ? 10 : o.tightPct, pu = o.pu || '', out = { at: toMs(snap.at), by: snap.by || '', groups: [], counts: { ENOUGH: 0, TIGHT: 0, SHORT: 0 }, totalShort: 0, firstShort: '', puUse: [], pus: [] }, puSet = {};
    snap.groups.forEach(function (g) {
      var need = +g.need || 0, av = +g.avail || 0, spare = av - need, st = need > av ? 'SHORT' : (need > 0 && spare / need * 100 < tp ? 'TIGHT' : 'ENOUGH'), sh = Math.max(0, -spare);
      out.counts[st]++; out.totalShort += sh; if (sh && g.firstShort && (!out.firstShort || g.firstShort < out.firstShort)) out.firstShort = g.firstShort;
      out.groups.push({ group: g.group, need: need, avail: av, short: sh, status: st, firstShort: sh ? (g.firstShort || '') : '' });
      var pm = g.pus || {}; Object.keys(pm).forEach(function (q) { puSet[K(q)] = 1; });
      var use = { group: g.group, inUse: 0, prepped: 0, idle: 0, status: st }, any = false;
      Object.keys(pm).forEach(function (q) { if (pu && K(q) !== K(pu)) return; any = true; use.inUse += +pm[q].inUse || 0; use.prepped += +pm[q].prepped || 0; use.idle += +pm[q].idle || 0; });
      if (any) out.puUse.push(use);
    });
    var rank = { SHORT: 0, TIGHT: 1, ENOUGH: 2 };
    out.groups.sort(function (a, b) { return rank[a.status] - rank[b.status] || b.short - a.short || a.group.localeCompare(b.group); });
    out.puUse.sort(function (a, b) { return rank[a.status] - rank[b.status] || b.idle - a.idle || a.group.localeCompare(b.group); });
    out.pus = Object.keys(puSet).sort(function (a, b) { return puSortKey(a).localeCompare(puSortKey(b)); });
    return out;
  }
  function dm(iso) { var m = String(iso || '').match(/^(\d{4})-(\d\d)-(\d\d)/); return m ? m[3] + '/' + m[2] : ''; }



  // ---- Who may decide for a PU (same idea as SAM Saving "Main PU"): the viewed PU equals the target PU or the same group (PU2 Sport / PU2 Intimate = PU2); All PUs ('') may decide for any ----
  function puGroup(x) { x = String(x || '').toUpperCase(); var m = x.match(/\bPU\s*(\d)/); return m ? 'PU' + m[1] : ''; }
  function puMatch(target, viewPu) {
    if (!viewPu) return true; var a = String(target || '').trim().toUpperCase(), b = String(viewPu).trim().toUpperCase();
    return !!a && (a === b || (puGroup(a) !== '' && puGroup(a) === puGroup(b)));
  }
  // ---- SAM Saving: Main PU cross-check requests (data\sam_saving\reviews\*.json, status PENDING | APPROVED | REJECTED) waiting for the Main PU in view ----
  function samReviews(reviews, o) {
    o = o || {}; var now = o.now || Date.now(), out = { pending: [], approved: 0, rejected: 0 };
    (reviews || []).forEach(function (r) {
      if (!r || !r.styleKey) return;
      if (r.status === 'APPROVED') { if (puMatch(r.targetPu, o.pu)) out.approved++; return; }
      if (r.status === 'REJECTED') { if (puMatch(r.targetPu, o.pu)) out.rejected++; return; }
      if (r.status !== 'PENDING' || !puMatch(r.targetPu, o.pu)) return;
      var at = toMs(r.sentAt); out.pending.push({ key: r.styleKey, style: r.style || r.styleKey, fromPu: r.fromPu || '', targetPu: r.targetPu || '', by: r.sentBy || '', at: at, wait: at == null ? 0 : ageDays(at, now), summary: r.summary || {}, rec: r });
    });
    out.pending.sort(function (a, b) { return b.wait - a.wait; }); return out;
  }

  // ---- Kaizen (data\kaizen\items\*.json written by the Kaizen tool) ----
  // items = Kaizen records; o.calc = Kaizen core calcMetrics(item, cfg) (KZCore, inlined in the page); o.pu = '' for all PUs; o.from = window start (ms) on the record's last change; o.now
  // counts per status, SAH saved by approved items, approvals waiting (SUBMITTED), the 5-month PDN / 6-month SAM milestones of approved items, top people by SAH
  function kaizenSummary(items, o) {
    o = o || {}; var now = o.now || Date.now(), calc = o.calc || function () { return { sahSaving: 0, counterCheck: 'Star', commPdnDate: '', convertSamDate: '' }; };
    var out = { counts: { APPROVED: 0, SUBMITTED: 0, REVISION: 0, REJECTED: 0, DRAFT: 0 }, total: 0, sah: 0, tiers: { 'Token/Quarterly': 0, Token: 0, Star: 0, '6S': 0 }, pending: [], miles: [], rows: [], top: [] }, per = {};
    (items || []).forEach(function (it) {
      if (!it || !it.id || !out.counts.hasOwnProperty(it.status)) return;
      if (o.pu && K(it.pu) !== K(o.pu)) return;
      var at = o.byKaizenDate ? (toMs(it.kaizenDate) || toMs(it.submittedAt) || toMs(it.updatedAt)) : (toMs(it.submittedAt) || toMs(it.updatedAt) || toMs(it.kaizenDate));
      var inWin = inWindow(at, o.from == null ? null : o.from) && (o.to == null || (at != null && at < o.to));
      if (!inWin && it.status !== 'SUBMITTED') return;
      var m = calc(it) || {}, sah = +m.sahSaving || 0, nm = (it.employees && it.employees[0] && it.employees[0].name) || it.createdBy || '';
      var row = { id: it.id, kpNo: it.kpNo || '', name: it.projectName || it.title || '', pu: it.pu || '', by: nm, status: it.status, at: at, kaizenDate: it.kaizenDate || '', sah: sah, tier: m.counterCheck || '' };
      out.counts[it.status]++; out.total++; out.rows.push(row);
      if (it.status === 'SUBMITTED') { var w = toMs(it.submittedAt) || toMs(it.updatedAt); row.wait = w == null ? 0 : ageDays(w, now); out.pending.push(row); }
      if (it.status !== 'APPROVED') return;
      out.sah += sah; out.tiers[m.counterCheck] = (out.tiers[m.counterCheck] || 0) + 1;
      var k = up(nm) || '?'; per[k] = per[k] || { name: nm, n: 0, sah: 0 }; per[k].n++; per[k].sah += sah;
      var today = isoDay(now);
      if (m.commPdnDate && !it.pdnCommunicated && m.commPdnDate <= isoDay(now + 45 * DAY)) out.miles.push({ kind: 'PDN', id: it.id, kpNo: row.kpNo, name: row.name, pu: row.pu, date: m.commPdnDate, days: Math.round((Date.parse(m.commPdnDate) - Date.parse(today)) / DAY) });
      if (m.convertSamDate && !it.samConverted && m.convertSamDate <= isoDay(now + 45 * DAY)) out.miles.push({ kind: 'SAM', id: it.id, kpNo: row.kpNo, name: row.name, pu: row.pu, date: m.convertSamDate, days: Math.round((Date.parse(m.convertSamDate) - Date.parse(today)) / DAY) });
    });
    out.sah = Math.round(out.sah * 100) / 100;
    out.pending.sort(function (a, b) { return b.wait - a.wait; }); out.miles.sort(function (a, b) { return a.days - b.days; }); out.rows.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    out.top = Object.keys(per).map(function (k) { per[k].sah = Math.round(per[k].sah * 100) / 100; return per[k]; }).sort(function (a, b) { return b.sah - a.sah; }).slice(0, 6);
    return out;
  }

  // ---- "Needs attention": one ranked list over the three tools (+ Kaizen when o.kz = kaizenSummary()) ----
  // bad = act now, warn = soon. rank: bad before warn, then the oldest / closest first. prep = prepStatus() or null
  function attention(sam, lc, prep, o) {
    o = o || {}; var out = [], lim = o.max || 12, today = isoDay(o.now || Date.now()), in3 = isoDay(addDays(startOfDay(o.now || Date.now()), 3));
    lc.fails.forEach(function (f) { out.push({ sev: 'bad', tag: f.rounds >= 2 ? 'flag' : 'fail', tool: 'LC', key: f.rounds >= 2 ? 'attLcFlag' : 'attLcFail', args: [f.style, f.rounds, f.age == null ? '?' : f.age], rank: 900 + (f.rounds >= 2 ? 50 : 0) + (f.age || 0) }); });
    sam.pending.forEach(function (x) { if (x.daysLeft <= 3) out.push({ sev: 'bad', tag: 'd3', tool: 'SAM', key: x.daysLeft < 0 ? 'attSamLate' : 'attSam', args: [x.style, Math.abs(x.daysLeft)], rank: 800 - x.daysLeft }); });
    lc.notChecked.forEach(function (x) { if (x.daysLeft <= 3) out.push({ sev: 'bad', tag: 'd3', tool: 'LC', key: x.daysLeft < 0 ? 'attLcNotLate' : 'attLcNot', args: [x.style, Math.abs(x.daysLeft)], rank: 700 - x.daysLeft }); });
    if (prep) prep.groups.forEach(function (g) { if (g.status === 'SHORT') { var soon = g.firstShort && g.firstShort <= in3; out.push({ sev: soon ? 'bad' : 'warn', tag: 'short', tool: 'IBM', key: 'attShort', args: [g.group, g.short, dm(g.firstShort) || '?', g.need, g.avail], rank: (soon ? 600 : 400) + g.short }); } });
    var s7 = sam.pending.filter(function (x) { return x.daysLeft > 3 && x.daysLeft <= 7; }).length; if (s7) out.push({ sev: 'warn', tag: 'soon', tool: 'SAM', key: 'attSam7', args: [s7], rank: 300 });
    var l7 = lc.notChecked.filter(function (x) { return x.daysLeft > 3 && x.daysLeft <= 7; }).length; if (l7) out.push({ sev: 'warn', tag: 'soon', tool: 'LC', key: 'attLc7', args: [l7], rank: 290 });
    (o.rv ? o.rv.pending : []).forEach(function (x) { out.push({ sev: x.wait >= 3 ? 'bad' : 'warn', tag: 'wait', tool: 'SAM', key: 'attSamRev', args: [x.style, x.fromPu || '?', x.wait], rank: 660 + x.wait }); });
    var kz = o.kz;
    if (kz) {
      kz.pending.forEach(function (x) { out.push({ sev: x.wait >= 3 ? 'bad' : 'warn', tag: 'wait', tool: 'KZ', key: 'attKzWait', args: [(x.kpNo ? x.kpNo + ' ' : '') + x.name, x.wait], rank: 650 + x.wait }); });
      kz.miles.forEach(function (x) { if (x.days < 0) out.push({ sev: 'bad', tag: 'ms', tool: 'KZ', key: x.kind === 'PDN' ? 'attKzPdn' : 'attKzSam', args: [(x.kpNo ? x.kpNo + ' ' : '') + x.name, -x.days], rank: 500 - x.days }); });
      var soonM = kz.miles.filter(function (x) { return x.days >= 0; }).length; if (soonM) out.push({ sev: 'warn', tag: 'soon', tool: 'KZ', key: 'attKzSoon', args: [soonM], rank: 280 });
    }
    out.sort(function (a, b) { return (b.sev === 'bad') - (a.sev === 'bad') || b.rank - a.rank; });
    var all = o.max === 0 ? out : out;
    return { total: out.length, bad: out.filter(function (x) { return x.sev === 'bad'; }).length, byTool: { LC: out.filter(function (x) { return x.tool === 'LC'; }).length, SAM: out.filter(function (x) { return x.tool === 'SAM'; }).length, IBM: out.filter(function (x) { return x.tool === 'IBM'; }).length, KZ: out.filter(function (x) { return x.tool === 'KZ'; }).length }, items: out.slice(0, lim), all: all };
  }
  // ---- activity feed from the three tools ----
  function feed(items, o) {
    o = o || {}; var from = o.from == null ? null : o.from;
    return (items || []).map(function (e) { return { at: toMs(e.at), tool: e.tool, by: e.user || e.by || '', what: e.action || e.type || '', style: e.style || '', detail: e.detail || e.note || '' }; })
      .filter(function (e) { return e.at != null && inWindow(e.at, from); }).sort(function (a, b) { return b.at - a.at; }).slice(0, o.max || 60);
  }
  function csv(rows) { return '\ufeff' + rows.map(function (r) { return r.map(function (c) { var s = String(c == null ? '' : c); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(','); }).join('\r\n') + '\r\n'; }
  return { K: K, lookupPU: lookupPU, parseLineMap: parseLineMap, puChoices: puChoices, pusOf: pusOf, attention: attention, samReviews: samReviews, puMatch: puMatch, kaizenSummary: kaizenSummary, lcWeek: lcWeek, samWeek: samWeek, samSavedWeek: samSavedWeek, opsSavedOf: opsSavedOf, prepStatus: prepStatus, addDays: addDays, dm: dm, up: up, isoDay: isoDay, toMs: toMs, weekStart: weekStart, ageDays: ageDays, latestBy: latestBy, puOfPlanStyle: puOfPlanStyle, samSummary: samSummary, lcSummary: lcSummary, feed: feed, csv: csv, round: round };
})();
if (typeof module !== 'undefined') module.exports = SD;
