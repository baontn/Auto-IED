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

  // ---- PU of a planned style: the PU of the line(s) it first loads on ----
  function puOfPlanStyle(p, lineMap, lineUnit) {
    var set = {}; ((p && p.firstLines) || []).forEach(function (l) { var k = up(l); var pu = (lineMap && lineMap[k]) || (lineUnit && lineUnit[k]) || ''; if (pu) set[pu] = 1; });
    var out = Object.keys(set); return out.length ? out : ['?'];
  }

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
    var real = (vals || []).filter(function (v) { return v && v.status && v.status !== 'APPROVED' && (!pu || v.pu === pu); });
    var rounds = {}; real.forEach(function (v) { bump(rounds, up(v.style)); });
    var latest = latestBy(real, function (v) { return up(v.style); }, function (v) { return v.savedAt; });
    var out = { total: latest.length, PASS: 0, ACCEPTED: 0, FAIL: 0, byPU: [], fails: [], recent: 0, byPerson: [], acts: {}, openActs: 0 }, byPu = {}, per = {};
    latest.forEach(function (v) {
      var at = toMs(v.savedAt); out[v.status] = (out[v.status] || 0) + 1;
      var B = byPu[v.pu || '?'] = byPu[v.pu || '?'] || { pu: v.pu || '?', PASS: 0, ACCEPTED: 0, FAIL: 0, n: 0 }; B.n++; B[v.status] = (B[v.status] || 0) + 1;
      if (v.status === 'FAIL') out.fails.push({ style: v.style, pu: v.pu || '?', by: v.user || '', at: at, age: ageDays(at, now), rounds: rounds[up(v.style)] });
      if (inWindow(at, from)) { out.recent++; var P = per[v.user || '?'] = per[v.user || '?'] || { name: v.user || '?', n: 0, PASS: 0, ACCEPTED: 0, FAIL: 0 }; P.n++; P[v.status] = (P[v.status] || 0) + 1; }
    });
    out.fails.sort(function (a, b) { return (b.age || 0) - (a.age || 0) || a.style.localeCompare(b.style); });
    out.byPU = Object.keys(byPu).sort().map(function (k) { return byPu[k]; });
    out.byPerson = Object.keys(per).map(function (k) { return per[k]; }).sort(function (a, b) { return b.n - a.n || a.name.localeCompare(b.name); });
    var lastAct = latestBy(acts || [], function (a) { return up(a.style); }, function (a) { return a.at; });
    lastAct.forEach(function (a) { bump(out.acts, a.action || '?'); if (a.action && a.action !== 'REOPEN' && !/FIXED|CLOSED|VERIFIED|DB_APPROVED/.test(a.action)) out.openActs++; });
    return out;
  }

  // ---- IE Báo cáo máy: prep review, completion, actions ----
  // props = prep/proposals, reviews = prep/reviews, complete = prep/complete, actions = prep/actions (latest per id)
  function prepSummary(props, reviews, complete, actions, o) {
    o = o || {}; var now = o.now || Date.now(), today = isoDay(now), pu = o.pu || '';
    var latestFor = {}; (props || []).forEach(function (p) { (p.groups || []).forEach(function (g) { if (!latestFor[g] || String(p.at) > String(latestFor[g].at)) latestFor[g] = p; }); });
    var last = {}; (reviews || []).slice().sort(function (a, b) { return String(a.at).localeCompare(String(b.at)); }).forEach(function (r) { last[r.key] = r; });
    var rows = {}; (props || []).forEach(function (p) { (p.rows || []).forEach(function (r) { var L = latestFor[r.group]; if (L && L !== p) return; if (pu && r.pu !== pu) return; rows[r.key + '@' + r.load] = r; }); });
    var out = { rows: 0, PENDING: 0, KEPT: 0, ADJUSTED: 0, REMOVED: 0, overdue: 0, byGroup: [], proposals: (props || []).length, lastProp: null, complete: (complete || []).length, lastComplete: null, actions: { total: 0, byStatus: {}, byType: {}, open: [] } }, grp = {};
    Object.keys(rows).forEach(function (k) {
      var x = rows[k], r = last[x.key], st = 'PENDING';
      if (r && !r.undo && r.decision !== 'DATE') st = r.decision === 'REMOVE' ? 'REMOVED' : r.decision === 'ADJUST' ? 'ADJUSTED' : 'KEPT';
      out.rows++; out[st]++; var G = grp[x.group] = grp[x.group] || { group: x.group, rows: 0, PENDING: 0, overdue: 0 }; G.rows++;
      if (st === 'PENDING') { G.PENDING++; if ((x.days || [])[0] && (x.days || [])[0] <= today) { out.overdue++; G.overdue++; } }
    });
    out.byGroup = Object.keys(grp).sort().map(function (k) { return grp[k]; }).sort(function (a, b) { return b.overdue - a.overdue || b.PENDING - a.PENDING || a.group.localeCompare(b.group); });
    (props || []).forEach(function (p) { var a = toMs(p.at); if (a != null && (!out.lastProp || a > out.lastProp.at)) out.lastProp = { at: a, by: p.by || '' }; });
    (complete || []).forEach(function (p) { var a = toMs(p.at || p.doneAt); if (a != null && (!out.lastComplete || a > out.lastComplete.at)) out.lastComplete = { at: a, by: p.by || p.user || '' }; });
    var acts = latestBy(actions || [], function (a) { return a.id; }, function (a) { return a.at; });
    acts.forEach(function (a) { if (a.status === 'CANCELLED') return; out.actions.total++; bump(out.actions.byStatus, a.status || '?'); bump(out.actions.byType, a.type || '?'); if (a.status === 'PLANNED') out.actions.open.push({ group: a.group, type: a.type, qty: a.qty, by: a.by || '', at: toMs(a.at), age: ageDays(toMs(a.at), now), note: a.note || '' }); });
    out.actions.open.sort(function (a, b) { return (b.age || 0) - (a.age || 0); });
    return out;
  }

  // ---- activity feed from the three tools ----
  function feed(items, o) {
    o = o || {}; var from = o.from == null ? null : o.from;
    return (items || []).map(function (e) { return { at: toMs(e.at), tool: e.tool, by: e.user || e.by || '', what: e.action || e.type || '', style: e.style || '', detail: e.detail || e.note || '' }; })
      .filter(function (e) { return e.at != null && inWindow(e.at, from); }).sort(function (a, b) { return b.at - a.at; }).slice(0, o.max || 60);
  }
  function csv(rows) { return '\ufeff' + rows.map(function (r) { return r.map(function (c) { var s = String(c == null ? '' : c); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(','); }).join('\r\n') + '\r\n'; }
  return { up: up, isoDay: isoDay, toMs: toMs, weekStart: weekStart, ageDays: ageDays, latestBy: latestBy, puOfPlanStyle: puOfPlanStyle, samSummary: samSummary, lcSummary: lcSummary, prepSummary: prepSummary, feed: feed, csv: csv, round: round };
})();
if (typeof module !== 'undefined') module.exports = SD;
