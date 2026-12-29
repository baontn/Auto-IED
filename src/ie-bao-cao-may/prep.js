// ===================== MACHINE GROUP ANALYSIS + PREP (pure functions) =====================
var PREP_DEFAULT = { ratios: { BT1M: 0.5 }, days: 3 };
function baseKey(s) { return skey(s).replace(/\(.*$/, ''); }                // style without (size) and suffix
// Excel dates read by SheetJS can sit a few seconds before midnight of the day (e.g. 23:59:30 the day before in Vietnam time): round to the nearest day by adding 12 h before reading the local fields
function dk(d) { if (!(d instanceof Date)) return null; var r = new Date(d.getTime() + 432e5); return Date.UTC(r.getFullYear(), r.getMonth(), r.getDate()); }
function dFromKey(k) { var d = new Date(k); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); }
// MACHINE BY LINE: Line | Date | GOP | Style No | MACHINE GROUP | Qty
function loadMbl(aoa) {
  var h = aoa[0] || [], c = { l: findCol(h, 'Line'), d: findCol(h, 'Date'), s: findCol(h, 'Style No'), g: findCol(h, 'MACHINE GROUP'), q: findCol(h, 'Qty') };
  var lines = {}, byGroup = {}, dates = {};
  aoa.slice(1).forEach(function (r) {
    var d = dk(r[c.d]), l = String(r[c.l] || '').trim(), s = String(r[c.s] || '').trim(), g = String(r[c.g] || '').trim(), q = +r[c.q] || 0;
    if (d == null || !l || !s || /^(not\s*set\s*up|n\/a|-)$/i.test(s)) return;           // idle line, not a style
    dates[d] = 1;
    var L = lines[l] = lines[l] || {}, D = L[d] = L[d] || {}, S = D[s] = D[s] || {};
    if (g && q) { S[g] = (S[g] || 0) + q; }
  });
  // Sundays are not working days. A style that STARTS on a Sunday (not running the previous planned day, not already on the Monday) starts on the Monday instead,
  // so it is never lost; Sunday days of styles that are already running are simply ignored. Prep is counted back from the Saturday before (see buildPrep).
  Object.keys(lines).forEach(function (l) {
    var L = lines[l], ds = Object.keys(L).map(Number).sort(function (x, y) { return x - y; });
    ds.forEach(function (d, i) {
      if (new Date(d).getUTCDay() !== 0) return;
      var mon = d + 864e5, prev = i > 0 ? L[ds[i - 1]] : {};
      Object.keys(L[d]).forEach(function (st) { if (!prev[st] && !(L[mon] && L[mon][st])) { (L[mon] = L[mon] || {})[st] = L[d][st]; dates[mon] = 1; } });
      delete L[d];
    });
  });
  Object.keys(dates).forEach(function (d) { if (new Date(+d).getUTCDay() === 0) delete dates[d]; });
  Object.keys(lines).forEach(function (l) { Object.keys(lines[l]).forEach(function (d) { var D = lines[l][d]; Object.keys(D).forEach(function (st) { Object.keys(D[st]).forEach(function (g) { var B = byGroup[g] = byGroup[g] || {}; B[d] = (B[d] || 0) + D[st][g]; }); }); }); });
  return { lines: lines, byGroup: byGroup, dates: Object.keys(dates).map(Number).sort(function (a, b) { return a - b; }) };
}
// MC STATUS: "MC used for PDN" per machine group, plus every column of its formula with its sign
// e.g. =(D3+F3+G3)-(E3+H3+...)  ->  + Machine in house, + RENT, + BORROW, - BROKEN, - LENDING, - TRA ...
function formulaSigns(f) {
  var out = {}, stack = [1], sign = 1, i = 0, src = String(f || '').replace(/^=/, '').replace(/\s+/g, '');
  while (i < src.length) {
    var ch = src[i];
    if (ch === '+') { sign = 1; i++; } else if (ch === '-') { sign = -1; i++; }
    else if (ch === '(') { stack.push(stack[stack.length - 1] * sign); sign = 1; i++; }
    else if (ch === ')') { stack.pop(); sign = 1; i++; }
    else { var m = src.slice(i).match(/^\$?([A-Z]{1,3})\$?\d+/); if (m) { out[m[1]] = stack[stack.length - 1] * sign; i += m[0].length; sign = 1; } else i++; }
  }
  return out;
}
function loadAvail(aoa, groups, ws) {
  var hi = aoa.findIndex(function (r) { return r.some(function (x) { return norm(x) === 'machinecode'; }); }); if (hi < 0) return {};
  var h = aoa[hi], ci = findCol(h, 'Machine code'), ui = h.findIndex(function (x) { return /^mcusedforpdn/.test(norm(x)); }), av = {}, comp = {};
  if (ui < 0) return av;
  // signs from the formula of the first data row; fallback: RENT / BORROW / in house add, the rest subtract
  var sign = {}, f = null;
  if (ws) for (var r = hi + 1; r < Math.min(aoa.length, hi + 30) && !f; r++) { var c = ws[XLSX.utils.encode_cell({ r: r, c: ui })]; if (c && c.f) f = c.f; }
  var bySign = f ? formulaSigns(f) : null;
  for (var c2 = 0; c2 < ui; c2++) {
    var name = String(h[c2] || '').trim(); if (!name || c2 <= ci + 1) continue;
    var col = XLSX.utils.encode_col(c2);
    if (bySign) { if (bySign[col]) sign[c2] = bySign[col]; }
    else sign[c2] = /in\s*house|^rent|^borrow/i.test(name) ? 1 : -1;
  }
  var cols = Object.keys(sign).map(Number);
  var canon = {}; Object.keys(groups || {}).forEach(function (k) { var v = groups[k]; if (v) canon[skey(v)] = v; });       // MC STATUS may list the GROUP name itself (e.g. "AMS BIG SIZE 3020"): skey() strips the spaces, the demand uses the group name as written
  aoa.slice(hi + 1).forEach(function (row) {
    var code = skey(row[ci]); if (!code) return;
    var g = groups[code] || canon[code] || code, e = comp[g] = comp[g] || {};
    av[g] = (av[g] || 0) + (+row[ui] || 0);
    cols.forEach(function (k) { var v = +row[k] || 0; if (v) e[k] = (e[k] || 0) + v; });
  });
  av.__parts = { cols: cols.map(function (k) { return { idx: k, name: String(h[k]).trim(), sign: sign[k] }; }), byGroup: comp, formula: f || '' };
  return av;
}
// IE Tech pressed "Cùng layout": stored as a REMOVE with reason "Cùng layout" / "Same layout" (and sameLayout:true since v7.10)
function isSameRemoval(r) { return !!(r && r.decision === 'REMOVE' && (r.sameLayout || r.reason === 'Cùng layout' || r.reason === 'Same layout')); }
function psLabel(x) { return t(x.status === 'REMOVED' && x.sameRem ? 'ps_AUTO_SKIP' : 'ps_' + x.status); }     // "Cùng layout — bỏ" instead of just "Đã bỏ"
function psCls(x) { return x.status === 'REMOVED' && x.sameRem ? 't-ok' : { PENDING: 't-warn', KEPT: 't-ok', ADJUSTED: 't-info', REMOVED: 't-bad', AUTO_SKIP: 't-ok' }[x.status]; }
function loadPuList(aoa) { var m = {}, h = aoa[0] || [], li = findCol(h, 'Line'), pi = findCol(h, 'PU'); aoa.slice(1).forEach(function (r) { var l = String(r[li] || '').trim().toUpperCase(); if (l) m[l] = String(r[pi] || '').trim(); }); return m; }
// v7.33: PU names come from Linemapping.xlsx of the data folder (the file Layout Check uses: PU2 Sport / PU2 Intimate ...) first, then from PU LIST of the MC Report for the lines it does not list
function loadPuMap(aoa) {
  var m = {}; (aoa || []).slice(0, 8).some(function (h, i) {
    var li = findCol(h || [], 'Line'), pi = findCol(h || [], 'PU'); if (li < 0 || pi < 0) return false;
    aoa.slice(i + 1).forEach(function (r) { var l = String(r[li] || '').trim().toUpperCase(); if (l) m[l] = String(r[pi] || '').trim(); }); return true;
  }); return m;
}
function mergePuMaps(mc, lm) { var o = Object.assign({}, mc || {}); Object.keys(lm || {}).forEach(function (k) { if (lm[k]) o[k] = lm[k]; }); return o; }
function puOf(m, line) { var k = String(line).trim().toUpperCase(); if (m[k]) return m[k]; var b = k.match(/^[^\-_ (]+/); return (b && m[b[0]]) || '?'; }
// demand from the latest plan x MACHINE DATABASE (latest date per style, totals per machine group) = MACHINE BY LINE
function buildDemand(planAoa, db, groups) {
  var h = planAoa[0] || [], li = findCol(h, 'Line'), di = findCol(h, 'Date'), si = findCol(h, 'Style No'), gi = findCol(h, 'GOP');
  var aoa = [['Line', 'Date', 'GOP', 'Style No', 'MACHINE GROUP', 'Qty']], missing = {}, cache = {};
  planAoa.slice(1).forEach(function (r) {
    var style = String(r[si] == null ? '' : r[si]).trim(); if (!style || /^(not\s*set\s*up|n\/a|-)$/i.test(style)) return;
    var k = skey(style), e = db.byKey[k];
    if (!e) { var m = missing[k] = missing[k] || { style: style, first: null, lines: {} }; var d = r[di]; if (d instanceof Date && (!m.first || dk(d) < m.first.getTime())) m.first = new Date(dk(d)); m.lines[String(r[li]).trim()] = 1;
      aoa.push([r[li], r[di], r[gi], style, '', 0]); return; }                 // keeps the line's style sequence right (no machines known)
    var gs = cache[k] = cache[k] || toGroups(e.set, groups);
    Object.keys(gs).forEach(function (g) { if (gs[g]) aoa.push([r[li], r[di], r[gi], style, g.indexOf('? ') === 0 ? g.slice(2) : g, gs[g]]); });
  });
  var out = loadMbl(aoa); out.missing = Object.keys(missing).map(function (k) { var m = missing[k]; return { style: m.style, first: m.first, lines: Object.keys(m.lines) }; });
  return out;
}
// what changed between the MC Report's MACHINE BY LINE and the latest plan (styles with machine data only), merged into date ranges
function planChanges(oldM, newM, fromKey, hasData) {
  var out = [], lines = {}; Object.keys(oldM.lines).concat(Object.keys(newM.lines)).forEach(function (l) { lines[l] = 1; });
  var pick = function (o) { return Object.keys(o || {}).filter(hasData).sort().join(' + '); };
  Object.keys(lines).sort().forEach(function (l) {
    var A = oldM.lines[l] || {}, B = newM.lines[l] || {}, days = {}, cur = null;
    Object.keys(A).concat(Object.keys(B)).forEach(function (d) { if (+d >= fromKey) days[d] = 1; });
    Object.keys(days).map(Number).sort(function (a, b) { return a - b; }).forEach(function (d) {
      var a = pick(A[d]), b = pick(B[d]);
      if (a === b) { cur = null; return; }
      if (cur && cur.old === a && cur.now === b) { cur.to = d; cur.days++; return; }
      cur = { line: l, from: d, to: d, days: 1, old: a, now: b }; out.push(cur);
    });
  });
  return out;
}
// risk ranking: available vs peak daily demand (+ flat %) over the next N days
// v7.23: label of a machine group. prod / total = machines needed per day (production only / with prep and spare), days = working days of the window.
// STRUCTURAL: production alone is short on >= pct % of the days; PEAK: on fewer days; PREPONLY: production fits (gap of 1 machine or less) and only prep / spare make it short; OK.
function structPct() { try { var v = +localStorage.getItem('mdb_struct'); return v >= 10 && v <= 100 ? v : 60; } catch (e) { return 60; } }
function groupLabel(prod, total, days, avail, pct) {
  if (avail == null || !days.length) return { label: '', share: 0, prodDays: 0, gap: 0 };
  var gap = 0, pd = days.filter(function (d) { var q = prod[d] || 0; if (q > avail && q - avail > gap) gap = q - avail; return q > avail; }), td = days.filter(function (d) { return (total[d] || 0) > avail; });
  var share = Math.round(100 * pd.length / days.length);
  return { label: gap > 1 ? (share >= (pct || 60) ? 'STRUCTURAL' : 'PEAK') : (td.length ? 'PREPONLY' : 'OK'), share: share, prodDays: pd.length, gap: gap };
}
function rankGroups(mbl, avail, fromKey, nDays, flat, pct) {
  var to = fromKey + nDays * 864e5, out = [];
  Object.keys(mbl.byGroup).forEach(function (g) {
    var peak = 0, first = null, a = avail[g], pk = null, pr = {}, tt = {}, dl = [];
    mbl.dates.forEach(function (d) { if (d < fromKey || d > to || new Date(d).getUTCDay() === 0) return; dl.push(d); pr[d] = mbl.byGroup[g][d] || 0; tt[d] = Math.ceil(pr[d] * (1 + flat)); var need = Math.ceil((mbl.byGroup[g][d] || 0) * (1 + flat)); if (need > peak) { peak = need; pk = d; } if (a != null && need > a && first == null) first = d; });
    out.push({ group: g, avail: a, peak: peak, bal: a == null ? null : a - peak, first: first, est: pk == null ? 0 : estQtyOfMbl(mbl, g, pk), lab: groupLabel(pr, tt, dl, a, pct) });
  });
  return out.sort(function (x, y) { return (x.bal == null) - (y.bal == null) || x.bal - y.bal || x.group.localeCompare(y.group); });
}
// ===================== OPERATION SIMILARITY (v7.38, requested by the user) =====================
// Compatible = the operation tables of two layouts (actions, machines, specs from the remarks, size, order) score >= the threshold (default 70 %). The score is opSim() of the profiles that the scan saves per sheet (core.js opProfile).
var OP_W0 = { action: 35, machine: 30, spec: 15, size: 10, order: 10 }, OP_MIN = 3;
function opWeights() { var w = Object.assign({}, OP_W0); try { var j = JSON.parse(localStorage.getItem('mdb_opw') || 'null'); if (j) Object.keys(w).forEach(function (k) { if (j[k] >= 0) w[k] = +j[k]; }); } catch (e) { } return w; }
function opCos(a, b) { var ks = {}, d = 0, na = 0, nb = 0; Object.keys(a).concat(Object.keys(b)).forEach(function (k) { ks[k] = 1; }); Object.keys(ks).forEach(function (k) { var x = a[k] || 0, y = b[k] || 0; d += x * y; na += x * x; nb += y * y; }); return na && nb ? d / Math.sqrt(na * nb) : 0; }
function opMin(a, b) { var ks = {}, m = 0, ta = 0, tb = 0; Object.keys(a).concat(Object.keys(b)).forEach(function (k) { ks[k] = 1; }); Object.keys(ks).forEach(function (k) { m += Math.min(a[k] || 0, b[k] || 0); ta += a[k] || 0; tb += b[k] || 0; }); return Math.max(ta, tb) ? m / Math.max(ta, tb) : 0; }
function opLcs(a, b) { var n = a.length, m = b.length; if (!n || !m) return 0; var prev = new Array(m + 1).fill(0), cur = new Array(m + 1), i, j; for (i = 1; i <= n; i++) { cur[0] = 0; for (j = 1; j <= m; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]); var t = prev; prev = cur; cur = t; } return prev[m] / Math.max(n, m); }
// -> { score 0..1, parts { action, machine, spec (null when neither has spec tags), size, order }, cut: true when the score was bounded without the slow parts }; minScore lets the caller skip hopeless pairs
function opSim(A, B, W, minScore) {
  W = W || opWeights(); var P = { action: opCos(A.prof, B.prof), machine: opMin(A.mach, B.mach), size: Math.min(A.n, B.n) / Math.max(A.n, B.n), spec: null, order: null };
  var sa = {}, both = 0; A.spec.forEach(function (k) { sa[k] = 1; }); B.spec.forEach(function (k) { if (sa[k]) both++; });
  var un = A.spec.length + B.spec.length - both; P.spec = un ? both / un : null;
  var wsum = W.action + W.machine + W.size + W.order + (P.spec == null ? 0 : W.spec); if (!wsum) return { score: 0, parts: P };
  var cheap = W.action * P.action + W.machine * P.machine + W.size * P.size + (P.spec == null ? 0 : W.spec * P.spec);
  if (minScore != null && (cheap + W.order) / wsum < minScore) return { score: (cheap + W.order * 0.5) / wsum, parts: P, cut: true };
  P.order = opLcs(A.seq, B.seq);
  return { score: (cheap + W.order * P.order) / wsum, parts: P };
}
var OP_PRODUCT = { 11: ['BRA', 'Upper'], 12: ['BRIEF', 'Bottom'], 13: ['SPORT BRA', 'Upper'], 14: ['BLOOMER / BOXER / BOY LEG', 'Bottom'], 15: ['BODICE / BUSTIER / CORSET', 'Upper'], 16: ['GARTER BELT', 'All'], 17: ['SKIRT W/SUSPENDER', 'Bottom'], 18: ['BRIEF W/SUSPENDER', 'Bottom'],
  19: ['STRING / T-BACK / THONG', 'Bottom'], 20: ['CAMISOLE / VEST', 'Upper'], 21: ['GIRDLE / WAISPIE', 'Upper'], 22: ['SLEEPWEAR', 'Sleepwear'], 23: ['SWIMWEAR', 'All'], 24: ['CHEMISE / SLIP', 'All'], 25: ['BABYDOLL', 'Bottom'], 26: ['PANTY', 'Bottom'],
  27: ['SPORT VEST', 'Upper'], 28: ['SPORT SHORTS', 'Bottom'], 29: ['SPORT TROUSERS', 'Bottom'], 30: ['T-SHIRT', 'Upper'], 31: ['APRON', 'Upper'], 32: ['COAT / KIMONO', 'Upper'], 33: ['ROMPER / TEDDY / ONE-PIECE', 'All'], 34: ['EYESHADE / EYEMASK', 'Upper'],
  35: ['ACCESSORIES', 'Upper'], 36: ['PYJAMA TOP', 'Sleepwear'], 37: ['PYJAMA PANT', 'Sleepwear'], 38: ['BRA FOR SWIMWEAR', 'Upper'], 39: ['PANTY FOR SWIMWEAR', 'Bottom'], 40: ['SWIMSUIT', 'All'], 41: ['SW BANDEAU', 'Upper'], 42: ['SW HIPSTER', 'Bottom'],
  43: ['SW HIGHWAIST BRIEF', 'Bottom'], 44: ['SW TIE TANGA', 'Bottom'] };
// product code of a style name: customer(3)+year(2) - serial - product(2)+version(2)[special process]  e.g. DMO26-00105-1201 -> 12 BRIEF; special customer codes have none
function styleProduct(name) {
  var m = /^[A-Z0-9]{3}\d{2}-[A-Z0-9]+-(\d{2})(\d{2})([A-Z0-9]*)/.exec(skey(name)); if (!m) return null;
  var p = OP_PRODUCT[+m[1]]; return p ? { code: +m[1], en: p[0], group: p[1], version: m[2], special: m[3] } : { code: +m[1], en: '', group: '', version: m[2], special: m[3] };
}
// the product-type gate of a pair: same product 1, same group 0.9, one of them "All" / unknown 0.9, different groups 0.6, no product code 1
function opGate(a, b) {
  var pa = styleProduct(a), pb = styleProduct(b); if (!pa || !pb || !pa.group || !pb.group) return 1; if (pa.code === pb.code) return 1;
  if (pa.group === pb.group || pa.group === 'All' || pb.group === 'All') return 0.9; return 0.6;
}
// one operation profile per style from the scan files: every sheet (unit) of a file whose style text names the style is merged (Prep + Ass); between files the Bulk layout, higher OBD and the later one win
function styleOps(files) {
  var best = {};
  (files || []).forEach(function (f, fi) {
    if (f.status !== 'OK') return; var per = {};
    (f.units || []).forEach(function (u) {
      if (!u.op || !u.op.n) return; var names = {}; expandStyles(u.styleText).forEach(function (n) { names[baseKey(n)] = n; }); if (!Object.keys(names).length) expandStyles(f.name).forEach(function (n) { names[baseKey(n)] = n; });
      Object.keys(names).forEach(function (k) {
        var o = per[k] = per[k] || { key: k, name: names[k], op: null, qty: {}, file: f.name, rank: [f.type === 'Bulk' ? 1 : 0, f.obd || 0, fi] };
        o.op = opMerge(o.op, u.op); (u.rows || []).forEach(function (r) { var mc = String(r[0] || '').toUpperCase(); o.qty[mc] = (o.qty[mc] || 0) + (+r[1] || 0); });
      });
    });
    Object.keys(per).forEach(function (k) { var o = per[k], b = best[k]; if (!b || o.rank[0] > b.rank[0] || (o.rank[0] === b.rank[0] && (o.rank[1] > b.rank[1] || (o.rank[1] === b.rank[1] && o.rank[2] > b.rank[2])))) best[k] = o; });
  });
  return best;
}
// pair score by style names: fn(a, b) -> { score (gated), raw, gate, parts } or null (no operation table of one of them)
function opSimIndex(files, opts) {
  opts = opts || {}; var S = styleOps(files), W = opts.W || opWeights(), cache = {};
  var fn = function (a, b) {
    var ka = baseKey(a), kb = baseKey(b), x = S[ka], y = S[kb]; if (!x || !y || x.op.n < OP_MIN || y.op.n < OP_MIN) return null; if (ka === kb) return { score: 1, raw: 1, gate: 1, parts: {} };
    var id = ka < kb ? ka + '|' + kb : kb + '|' + ka; if (cache[id]) return cache[id];
    var r = opSim(x.op, y.op, W), g = opts.gate === false ? 1 : opGate(a, b); return (cache[id] = { score: r.score * g, raw: r.score, gate: g, parts: r.parts });
  };
  fn.styles = S; return fn;
}
// v7.29: board of styles with similar layouts (decided with the user). Levels: MATCH = the same layout file covers the styles (scan) or IE Tech confirmed "same layout" (prep/shared);
// POTENTIAL = the first 14 characters of the style name are equal (e.g. VSS26-00133-2301 / VSS26-00133-2302) and the styles are not one Match group yet.
// files = scan result files {path, name, status, units[{styleText}], type, obd}; manual = prep/shared records {styles:[A,B], by, at}; plan = { baseKey: { name, lines[], first (ms) } }; opts.inPlan = keep only groups with a style in the plan
// v7.33: Plan board (Gantt-like). mbl = demand by line and day (no estimates), cls(prevStyle, style) -> 'NC' | 'REPEAT' | 'EASY' | 'NEW', puOfLine(line) -> PU name.
// A run = consecutive working days of one style on a line. Only a style that is NEW on its loading day gets a name and a status; the first style of a line is already running (no status, not counted).
// v7.45: extra lines made by the Master Plan macro for styles that run beside the main style of a line (J01-C, J01-D ... also -B): never estimated / stretched, no empty days
function extraLine(l) { return /-[B-Z]$/i.test(String(l == null ? '' : l).trim()); }
function planRuns(mbl, fromMs, toMs, cls, puOfLine) {
  var W = mbl.dates.filter(function (d) { return new Date(d).getUTCDay() !== 0; }), days = W.filter(function (d) { return d >= fromMs && d <= toMs; }), out = { days: days, lines: {}, byDay: {}, events: [], empty: {}, byPu: {} };
  var at = function (ms) { for (var i = 0; i < days.length; i++) if (days[i] >= ms) return i; return days.length; }, upTo = function (ms) { var j = -1; for (var i = 0; i < days.length; i++) if (days[i] <= ms) j = i; return j; };
  Object.keys(mbl.lines).forEach(function (line) {
    var L = mbl.lines[line], seq = [], runs = [], vis = [];
    W.forEach(function (d) { var e = L[d]; if (e) { var s = Object.keys(e)[0]; if (s) seq.push([d, s]); } });
    seq.forEach(function (x) { var r = runs[runs.length - 1]; if (r && r.style === x[1]) r.last = x[0]; else runs.push({ style: x[1], first: x[0], last: x[0] }); });
    runs.forEach(function (r, i) {
      if (r.last < fromMs || r.first > toMs) return;
      var running = i === 0, prev = i > 0 ? runs[i - 1].style : null, st = running ? null : cls(prev, r.style), startIn = r.first >= fromMs;
      var v = { style: r.style, prev: prev, status: st, running: running, startIn: startIn, load: r.first, i0: at(Math.max(r.first, fromMs)), i1: upTo(Math.min(r.last, toMs)) };
      vis.push(v);
      if (startIn && !running) {
        var b = out.byDay[r.first] = out.byDay[r.first] || { total: 0, NC: 0, REPEAT: 0, EASY: 0, NEW: 0, EMPTY: 0, pu: {} }, p = puOfLine(line) || '?';
        b.total++; b[st]++; b.pu[p] = (b.pu[p] || 0) + 1; out.events.push({ line: line, pu: p, day: r.first, style: r.style, prev: prev, status: st });
        var q = (out.byPu[p] = out.byPu[p] || {})[r.first] = (out.byPu[p][r.first] || { NC: 0, REPEAT: 0, EASY: 0, NEW: 0, EMPTY: 0 }); q[st]++;
      }
    });
    // empty working days (v7.34): no entry for the line on a working day after its first entry (gap between styles or tail after the last one; the days before the first entry are not counted)
    var first = seq.length ? seq[0][0] : null, em = [];
    if (first != null && !extraLine(line)) days.forEach(function (d, i) {
      if (d <= first || seq.some(function (x) { return x[0] === d; })) return;
      var last = em[em.length - 1]; if (last && last.i1 === i - 1) { last.i1 = i; last.to = d; } else em.push({ i0: i, i1: i, from: d, to: d });
      var p = puOfLine(line) || '?', b = out.byDay[d] = out.byDay[d] || { total: 0, NC: 0, REPEAT: 0, EASY: 0, NEW: 0, EMPTY: 0, pu: {} }; b.EMPTY++; out.events.push({ line: line, pu: p, day: d, style: '', prev: '', status: 'EMPTY' });
      var q = (out.byPu[p] = out.byPu[p] || {})[d] = (out.byPu[p][d] || { NC: 0, REPEAT: 0, EASY: 0, NEW: 0, EMPTY: 0 }); q.EMPTY++;
    });
    if (em.length) out.empty[line] = em;
    if (vis.length || em.length) out.lines[line] = vis;
  });
  return out;
}
// customer of a style = the letters before the season digits of the first code part (VSS26-00133-2301 -> VSS); special codes (SP34558V01, S2707XXX...) have none
function styleCustomer(name) { var m = /^([A-Z]+)\d*-/.exec(skey(name)); return m ? m[1] : ''; }
// share of machines in common: sum over machine groups of min(a, b) / the larger total (a, b = { group: qty })
function machineMatch(a, b) { var ta = 0, tb = 0, mm = 0; Object.keys(a || {}).forEach(function (k) { ta += a[k] || 0; if (b && b[k]) mm += Math.min(a[k] || 0, b[k]); }); Object.keys(b || {}).forEach(function (k) { tb += b[k] || 0; }); var d = Math.max(ta, tb); return d > 0 ? mm / d : 0; }
function machineDiff(a, b) { var ks = {}, out = []; Object.keys(a || {}).concat(Object.keys(b || {})).forEach(function (k) { ks[k] = 1; }); Object.keys(ks).forEach(function (k) { var d = ((b || {})[k] || 0) - ((a || {})[k] || 0); if (d) out.push([k, d]); }); out.sort(function (x, y) { return Math.abs(y[1]) - Math.abs(x[1]) || x[0].localeCompare(y[0]); }); return out.slice(0, 4).map(function (x) { return x[0] + ' ' + (x[1] > 0 ? '+' : '−') + Math.abs(x[1]); }).join(', '); }
function layoutLike(files, manual, plan, opts) {
  opts = opts || {}; var S = {}, par = {};
  var st = function (name) { var k = baseKey(name); if (!k) return null; if (!S[k]) { S[k] = { key: k, name: String(name).trim(), files: {}, plan: null, conf: [], viaFile: false, viaIe: false }; par[k] = k; } return S[k]; };
  var find = function (k) { while (par[k] !== k) { par[k] = par[par[k]]; k = par[k]; } return k; }, uni = function (a, b) { a = find(a); b = find(b); if (a !== b) par[b] = a; };
  Object.keys(plan || {}).forEach(function (k) { var p = plan[k], s = st(p.name); if (s) s.plan = p; });
  (files || []).forEach(function (f) {
    if (f.status !== 'OK') return; var names = {}; (f.units || []).forEach(function (u) { expandStyles(u.styleText).forEach(function (s) { names[baseKey(s)] = s; }); });
    if (!Object.keys(names).length) expandStyles(f.name).forEach(function (s) { names[baseKey(s)] = s; });
    var ks = Object.keys(names).map(function (k) { var s = st(names[k]); s.files[f.path] = { name: f.name, type: f.type || '', obd: f.obd || 0 }; return s.key; });
    for (var i = 1; i < ks.length; i++) { uni(ks[0], ks[i]); } if (ks.length > 1) ks.forEach(function (k) { S[k].viaFile = true; });
  });
  (manual || []).forEach(function (m) { var ks = (m.styles || []).map(function (n) { var s = st(n); return s && s.key; }).filter(Boolean); for (var i = 1; i < ks.length; i++) uni(ks[0], ks[i]); ks.forEach(function (k) { S[k].viaIe = true; S[k].conf.push({ by: m.by || '', at: m.at || '' }); }); });
  var comps = {}; Object.keys(S).forEach(function (k) { (comps[find(k)] = comps[find(k)] || []).push(S[k]); });
  var inPlan = function (m) { return m.some(function (s) { return !!s.plan; }); }, firstOf = function (m) { var f = null; m.forEach(function (s) { if (s.plan && s.plan.first != null && (f == null || s.plan.first < f)) f = s.plan.first; }); return f; };
  var out = [], gid = 0, compId = {};
  var push = function (level, key14, members, extra) {
    if (opts.inPlan && !inPlan(members)) return; gid++; var gf = firstOf(members); extra = extra || {};
    (level === 'COMPATIBLE' ? members : members.slice().sort(function (a, b) { return (a.plan ? 0 : 1) - (b.plan ? 0 : 1) || a.key.localeCompare(b.key); })).forEach(function (s, i) {
      var cf = s.conf.slice().sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); })[0] || null, ff = Object.keys(s.files).map(function (p) { return s.files[p]; });
      out.push({ level: level, gid: gid, key14: key14 || '', size: members.length, firstRow: i === 0 ? 1 : 0, style: s.name, inPlan: !!s.plan, lines: s.plan ? s.plan.lines.slice() : [], planFirst: s.plan ? s.plan.first : null,
        files: ff.map(function (x) { return x.name; }), types: ff.map(function (x) { return x.type; }).filter(Boolean).join(', '), obd: Math.max.apply(null, [0].concat(ff.map(function (x) { return x.obd || 0; }))),
        source: level === 'MATCH' ? [s.viaFile ? 'FILE' : '', s.viaIe ? 'IETECH' : ''].filter(Boolean).join('+') : '', confirm: cf ? cf.by + (cf.at ? ' · ' + String(cf.at).slice(0, 10) : '') : '', matchId: compId[s.key] || '', groupFirst: gf,
        cust: styleCustomer(s.name), prod: (styleProduct(s.name) || {}).en || '', pct: extra[s.key] ? extra[s.key].pct : null, diff: extra[s.key] ? extra[s.key].diff : '', more: i === 0 ? (extra.__more || 0) : 0 });
    });
  };
  var ci = 0; Object.keys(comps).forEach(function (r) { if (comps[r].length > 1) { ci++; comps[r].forEach(function (s) { compId[s.key] = 'M' + ci; }); } });
  Object.keys(comps).forEach(function (r) { if (comps[r].length > 1) push('MATCH', '', comps[r]); });
  var by14 = {}; Object.keys(S).forEach(function (k) { if (k.length >= 14) (by14[k.slice(0, 14)] = by14[k.slice(0, 14)] || []).push(S[k]); });
  Object.keys(by14).sort().forEach(function (k14) {
    var m = by14[k14]; if (m.length < 2) return; var ids = {}; m.forEach(function (s) { ids[compId[s.key] || s.key] = 1; });
    if (Object.keys(ids).length < 2) return;                                   // every member is already one Match group
    // styles that are already one Match group are not a Potential pair: only one representative of each Match group (a style in the plan first) goes into the Potential group
    var rep = {}, ms = [];
    m.forEach(function (x) { var id = compId[x.key]; if (!id) { ms.push(x); return; } if (!rep[id]) { rep[id] = x; ms.push(x); } else if (!rep[id].plan && x.plan) { ms[ms.indexOf(rep[id])] = x; rep[id] = x; } });
    push('POTENTIAL', k14, ms);
  });
  // COMPATIBLE (v7.38, decided with the user; replaces the v7.30 rule "same customer + machines"): the operation tables of the two layouts score >= opts.pct % (default 70) in opSim(), product-type gate included.
  // Star groups around an anchor (a style in the plan first, partners max 8, each style used once); pairs that are already one Match group or share the 14 characters are not repeated here.
  var OPS = opts.ops === false ? {} : styleOps(files);
  if (Object.keys(OPS).length) {
    var thr = (opts.pct || 70) / 100, maxP = opts.maxPartners || 8, W = opts.W || opWeights(), used = {}, nodes = {};
    Object.keys(OPS).forEach(function (k) { if (OPS[k].op.n >= OP_MIN) nodes[k] = { key: k, name: (S[k] && S[k].name) || OPS[k].name, op: OPS[k].op, qty: OPS[k].qty, plan: S[k] ? S[k].plan : (plan || {})[k] || null }; });
    var seeds = Object.keys(nodes).filter(function (k) { return !opts.inPlan || nodes[k].plan; }).sort(function (a, b) { var A = nodes[a].plan, B = nodes[b].plan; return (!A - !B) || ((A && B) ? (A.first == null) - (B.first == null) || A.first - B.first : 0) || a.localeCompare(b); });
    seeds.forEach(function (sk) {
      if (used[sk]) return; var sn = nodes[sk], cand = [];
      Object.keys(nodes).forEach(function (k) {
        if (k === sk || used[k]) return; if (compId[sk] && compId[sk] === compId[k]) return; if (sk.length >= 14 && k.length >= 14 && sk.slice(0, 14) === k.slice(0, 14)) return;
        var g = opts.gate === false ? 1 : opGate(sn.name, nodes[k].name); if (g < thr) return; var r = opSim(sn.op, nodes[k].op, W, thr / g); if (r.cut) return; var sc = r.score * g; if (sc >= thr) cand.push([k, sc]);
      });
      if (!cand.length) return; cand.sort(function (a, b) { return b[1] - a[1] || a[0].localeCompare(b[0]); });
      var chosen = cand.slice(0, maxP), extra = { __more: cand.length - chosen.length }; extra[sk] = { pct: 100, diff: '' };
      var members = [st(sn.name)]; used[sk] = 1;
      chosen.forEach(function (c) { var s = st(nodes[c[0]].name); if (!s.plan && nodes[c[0]].plan) s.plan = nodes[c[0]].plan; members.push(s); used[c[0]] = 1; extra[c[0]] = { pct: Math.round(c[1] * 100), diff: machineDiff(sn.qty, nodes[c[0]].qty) }; });
      if (!members[0].plan && sn.plan) members[0].plan = sn.plan;
      push('COMPATIBLE', '', members, extra);
    });
  }
  // Match first, then Potential, then Compatible; inside a level the group with the earliest plan date first (no plan last); the rows of a group stay together
  var rank = { MATCH: 0, POTENTIAL: 1, COMPATIBLE: 2 };
  out.sort(function (a, b) { return (rank[a.level] - rank[b.level]) || ((a.groupFirst == null) - (b.groupFirst == null)) || (a.groupFirst - b.groupFirst) || a.gid - b.gid; });
  return out;
}
// which styles share a layout file (from the scan) + the manual "Dùng chung layout" list
function sharedIndex(files, manual) {
  var byStyle = {};
  (files || []).forEach(function (f) {
    if (f.status !== 'OK') return;
    var st = {}; (f.units || []).forEach(function (u) { expandStyles(u.styleText).forEach(function (s) { st[baseKey(s)] = 1; }); });
    if (!Object.keys(st).length) expandStyles(f.name).forEach(function (s) { st[baseKey(s)] = 1; });
    Object.keys(st).forEach(function (k) { (byStyle[k] = byStyle[k] || {})['F:' + f.path] = f.name; });
  });
  (manual || []).forEach(function (m, i) { (m.styles || []).forEach(function (s) { (byStyle[baseKey(s)] = byStyle[baseKey(s)] || {})['M:' + i] = 'list ' + (m.by || ''); }); });
  return function (a, b) {
    var x = byStyle[baseKey(a)], y = byStyle[baseKey(b)]; if (!x || !y || baseKey(a) === baseKey(b)) return baseKey(a) === baseKey(b) ? 'same style' : null;
    for (var k in x) if (y[k]) return k[0] === 'F' ? 'file' : 'list';
    return null;
  };
}
// ---- v7.21 (decided with the user): the prep (changeover) machines are NOT the same on every prep day. The day before loading (D-1) uses 100 % of the prep quantity, D-2 70 %, D-3 30 %;
// more prep days than percentages use the LAST percentage (30 %). The Consolidator sets the default per machine group, IE Tech can change it per row (review.prepPct).
var PREP_PCT_DEFAULT = [100, 70, 30];
function prepPctList(x) { var a = x.pctRow && x.pctRow.length ? x.pctRow : (x.pct && x.pct.length ? x.pct : PREP_PCT_DEFAULT); return a; }
function prepPctAt(x, i) { var n = (x.days || []).length, a = prepPctList(x), k = n - i; return +a[Math.min(Math.max(k, 1), a.length) - 1]; }       // i = index in x.days (ascending), k = days before loading
function prepQtyAt(x, i) { return x.eff ? Math.ceil(x.eff * prepPctAt(x, i) / 100 - 1e-9) : 0; }
function prepQtyOn(x, d) { var i = (x.days || []).indexOf(d); return i < 0 ? 0 : prepQtyAt(x, i); }
function pctOfRules(rules, g) { var a = (rules.pctBy || {})[g] || rules.pct; return a && a.length ? a.slice() : PREP_PCT_DEFAULT.slice(); }
// prep rows for the chosen groups: every style that starts on a line (not running there the previous working day)
function buildPrep(mbl, groups, rules, share, puMap, fromKey, toKey) {
  var rows = [], seen = {}, D = mbl.dates;
  Object.keys(mbl.lines).forEach(function (line) {
    var L = mbl.lines[line], own = D.filter(function (d) { return L[d]; });   // the line's own scheduled days (Sundays included when planned)
    own.forEach(function (d, i) {
      if (i === 0 || d < fromKey || d > toKey) return;                       // first day of the line in the plan: already running, no prep
      var before = Object.keys(L[own[i - 1]]);
      Object.keys(L[d]).forEach(function (B) {
        if (before.indexOf(B) >= 0) return;
        var same = null; before.forEach(function (A) { if (!same) same = share(A, B); });
        groups.forEach(function (g) {
          var q = L[d][B][g] || 0, r = rules.ratios[g] != null ? rules.ratios[g] : 0; if (!q || !(r > 0)) return;
          var key = [line, before.join(' + '), B, g].join('|'); if (seen[key + '|' + d]) return; seen[key + '|' + d] = 1;
          var n = rules.daysBy && rules.daysBy[g] || rules.days, days = [];
          for (var t = d - 864e5, k = 0; days.length < n && k < 14; t -= 864e5, k++) if (new Date(t).getUTCDay() !== 0) days.unshift(t);   // prep on the N days before loading, Sundays skipped
          rows.push({ key: key, line: line, pu: puOf(puMap, line), from: before.join(' + '), to: B, group: g, load: d, qtyB: q, ratio: r, pct: pctOfRules(rules, g), days: days, prep: Math.ceil(r * q - 1e-9), same: same });
        });
      });
    });
  });
  return rows.sort(function (a, b) { return a.days[0] - b.days[0] || a.line.localeCompare(b.line); });
}
// IE Tech decisions: KEEP / ADJUST / REMOVE, latest per key
// v7.17 (decided with the user): the loading date is per CHANGEOVER (line | previous style | next style), not per machine group. The latest date set by IE Tech in ANY group
// (ZZM, ZZF ...) applies to every group of that changeover; setting the planned date again cancels it. Prep days stay per group.
function chgKey(key) { var i = String(key).lastIndexOf('|'); return i < 0 ? String(key) : String(key).slice(0, i); }
function changeoverDates(reviews) {
  var m = {}; (reviews || []).slice().sort(function (a, b) { return String(a.at).localeCompare(String(b.at)); }).forEach(function (r) {
    if (!(r && r.key && r.loadDateActual)) return; var ck = chgKey(r.key), rec = { date: r.loadDateActual, at: r.at, planned: r.loadDate || null, own: r.key };
    m[ck] = rec; if (r.loadDate) m[ck + '@' + r.loadDate] = rec;                       // v7.27: a date belongs to ONE loading event (the planned date it was set on)
  });
  return m;
}
var CHG_DATES = {};      // changeover dates set by IE Tech (changeoverDates), set by the screen before it builds a grid
// groups WITHOUT prep rows (ratio 0, e.g. ZZF) have no row to carry the date: the production of their next style follows the changeover date too (pseudo rows from the grid itself)
function ghostRows(styles, realRows, line, chg) {
  var toMs = function (k) { return isNaN(+k) ? Date.parse(k + 'T00:00:00Z') : +k; }, iso = function (ms) { return new Date(ms).toISOString().slice(0, 10); };
  var first = {}, names = Object.keys(styles).filter(function (s) { var ks = Object.keys(styles[s]); if (!ks.length) return false; first[s] = Math.min.apply(null, ks.map(toMs)); return true; }).sort(function (a, b) { return first[a] - first[b]; }), out = [];
  for (var i = 1; i < names.length; i++) {
    var A = names[i - 1], B = names[i], ck = [line, A, B].join('|'), c = chg[ck + '@' + iso(first[B])] || (chg[ck] && chg[ck].planned == null ? chg[ck] : null); if (!c) continue;
    if (realRows.some(function (r) { return r.line === line && r.to === B && String(r.from || '').split(' + ').indexOf(A) >= 0; })) continue;
    var q = null; Object.keys(styles[B]).forEach(function (k) { if (toMs(k) === first[B]) q = styles[B][k]; });
    out.push({ line: line, from: A, to: B, load: iso(first[B]), loadActual: c.date, qtyB: q });
  }
  return out;
}
// the date set in ANOTHER group only counts while the plan still shows the changeover on the date it had when IE Tech set it (a changed plan = a new changeover); a group's own saved date always counts (as before)
// v7.27 (decided with the user): an explicit loading date belongs to the loading event it was set on (the planned date at that time). When the plan moves that changeover the old date is NOT applied any more (the row is flagged "dateMoved": re-check). Records written before this version have no planned date and still apply to the pair.
function chgFor(chg, x, loadIso, r) {
  var ck = chgKey(x.key), c = chg[ck + '@' + loadIso]; if (c) return c;
  c = chg[ck]; return c && c.planned == null ? c : null;
}
// loading events of each decision key (line|from|to|group): a decision / quantity / prep % applies to ALL of them; 'repeat' marks the pair that occurs more than once
function loadsByKey(list) { var m = {}; list.forEach(function (x) { var iso = typeof x.load === 'number' ? new Date(x.load).toISOString().slice(0, 10) : x.load; (m[x.key] = m[x.key] || {})[iso] = 1; }); return m; }
// the plan moved the loading event a decision / date was recorded on: it no longer exists at that date
function planMoved(r, loads) { return !!(r && r.loadDate && loads[r.key] && !loads[r.key][r.loadDate]); }
// a completion ("Hoàn tất duyệt") is outdated when a newer proposal brought rows that did not exist in the one IE Tech reviewed: { stale, n, at }
function doneNewer(c, props) {
  var gs = (c.groups || []).map(function (g) { return g.group; }).filter(Boolean), has = function (p, g) { return !g || (p.groups || []).indexOf(g) >= 0; };
  var cur = {}, old = {}, newest = null, pu = c.pu || '';
  var gl = gs.length ? gs : (function () { var o = {}; (props || []).forEach(function (p) { (p.groups || []).forEach(function (g) { o[g] = 1; }); }); return Object.keys(o); })();
  gl.forEach(function (g) {
    var ps = (props || []).filter(function (p) { return has(p, g); }).sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); }); if (!ps.length) return;
    var latest = ps[0], was = ps.filter(function (p) { return String(p.at) <= String(c.at); })[0];
    if (String(latest.at) <= String(c.at)) return;
    if (!newest || String(latest.at) > String(newest)) newest = latest.at;
    var oldSet = {}; if (was) (was.rows || []).forEach(function (r) { if (r.group === g) oldSet[r.key + '@' + r.load] = 1; });
    (latest.rows || []).forEach(function (r) { if (r.group === g && (!pu || r.pu === pu) && !oldSet[r.key + '@' + r.load]) cur[r.key + '@' + r.load] = 1; });
  });
  var n = Object.keys(cur).length; return { stale: n > 0, n: n, at: newest };
}
function applyReviews(rows, reviews) {
  var last = {}, chg = changeoverDates(reviews); (reviews || []).slice().sort(function (a, b) { return String(a.at).localeCompare(String(b.at)); }).forEach(function (r) { last[r.key] = r; });
  var LB = loadsByKey(rows);
  rows.forEach(function (x) {
    var r = last[x.key], ch = chgFor(chg, x, new Date(x.load).toISOString().slice(0, 10), r); if (planMoved(r, LB)) { x.flagsPre = ['dateMoved']; } if (Object.keys(LB[x.key] || {}).length > 1) x.flagsPre = (x.flagsPre || []).concat('repeat'); x.review = r || null; x.flags = (x.flagsPre || []).slice(); delete x.flagsPre; x.dateAt = ch ? ch.at : null; x.pctRow = r && Array.isArray(r.prepPct) ? r.prepPct : null;
    if ((r && r.prepDays) || ch) {                                            // IE Tech set the real loading date (any group of the changeover) and / or the number of prep days
      var L = ch ? Date.parse(ch.date + 'T00:00:00Z') : x.load;
      x.days = prepDaysBefore(L, (r && r.prepDays) || x.days.length);
      if (ch && L !== x.load) { x.loadActual = L; x.flags.push('dateSet'); }
      if (r && r.prepDays) x.flags.push('daysSet');
    }
    if (!r || r.decision === 'DATE') { x.status = x.same ? 'AUTO_SKIP' : 'PENDING'; x.eff = x.same ? 0 : x.prep; return; }       // 'DATE' = only the loading date was set (end date of a style), no decision on the prep
    if (r.decision === 'REMOVE') { x.status = 'REMOVED'; x.eff = 0; x.sameRem = isSameRemoval(r); return; }
    if (r.qtyBActual != null && r.qtyBActual !== x.qtyB && !(r.qtyB != null && r.qtyB !== x.qtyB)) { x.qtyAct = +r.qtyBActual; x.flags.push('layoutQty'); }     // the layout quantity also changes the production of the style on the line
    if (r.decision === 'ADJUST') {
      if (r.qtyB != null && r.qtyB !== x.qtyB) { x.status = 'PENDING'; x.eff = x.prep; x.flags.push('qtyChanged'); return; }
      x.status = 'ADJUSTED'; x.eff = +r.qty || 0; return;
    }
    x.status = 'KEPT'; x.eff = r.qtyBActual != null ? Math.ceil(x.ratio * r.qtyBActual - 1e-9) : x.prep;
    if (r.qtyBActual != null && x.flags.indexOf('layoutQty') < 0) x.flags.push('layoutQty');
  });
  return rows;
}
// ---- end date of the running style (set by IE Tech): record { line, style, endDate:'YYYY-MM-DD' | '', planEnd, by, at } ----
function nextWorkDayMs(ms) { var d = ms + 864e5; while (new Date(d).getUTCDay() === 0) d += 864e5; return d; }
function latestEnds(list) {
  var m = {}; (list || []).slice().sort(function (a, b) { return String(a.at).localeCompare(String(b.at)); }).forEach(function (r) { if (r && r.line && r.style) m[r.line + '|' + r.style + (r.group && 'qty' in r ? '|' + r.group : '')] = r; });      // v7.44: a record with group + qty = machines of the running style in that group
  return m;
}
// the style running on the first scheduled day of the line
function runningStyle(styles, days) {
  var names = Object.keys(styles);
  for (var i = 0; i < days.length; i++) for (var k = 0; k < names.length; k++) if (styles[names[k]][days[i]] != null) return names[k];
  return null;
}
// last day of the first (currently running) run of style S: contiguous days from its first day
function runEnd(styles, S, days) {
  var q = styles[S]; if (!q) return null; var first = -1;
  for (var i = 0; i < days.length; i++) if (q[days[i]] != null) { first = i; break; }
  if (first < 0) return null; var last = first;
  for (var j = first + 1; j < days.length && q[days[j]] != null; j++) last = j;
  return days[last];
}
// the LAST style of a line (nothing follows it, v7.42): its last production day, and the style itself
function lastStyle(styles, days) {
  var best = null, bi = -1; Object.keys(styles).forEach(function (S) { for (var i = days.length - 1; i >= 0; i--) if (styles[S][days[i]] != null) { if (i > bi) { bi = i; best = S; } break; } });
  return best ? { style: best, end: days[bi] } : null;
}
// a style that has no following style ends on endMs: extended with its last quantity, or cut (like the running style)
function adjustTailEnd(styles, S, endMs, days, msOf) {
  var q = styles[S]; if (!q) return; var lastD = null; days.forEach(function (d) { if (q[d] != null) lastD = d; }); if (lastD == null) return; var lastMs = msOf(lastD);
  if (endMs > lastMs) { var v = q[lastD]; days.forEach(function (d) { var m = msOf(d); if (m > lastMs && m <= endMs) q[d] = v; }); }
  else if (endMs < lastMs) days.forEach(function (d) { var m = msOf(d); if (m > endMs && m <= lastMs) delete q[d]; });
  if (!Object.keys(q).length) delete styles[S];
}
// the running style now ends on endMs: extended with its last quantity, or cut
function adjustRunningEnd(styles, S, endMs, days, msOf) {
  var q = styles[S]; if (!q) return; var last = runEnd(styles, S, days); if (last == null) return; var lastMs = msOf(last);
  if (endMs > lastMs) { var v = q[last]; days.forEach(function (d) { var m = msOf(d); if (m > lastMs && m <= endMs) q[d] = v; }); }
  else if (endMs < lastMs) days.forEach(function (d) { var m = msOf(d); if (m > endMs && m <= lastMs) delete q[d]; });
  if (!Object.keys(q).length) delete styles[S];
}
// first changeover after the running style (all machine groups): loading date = next working day after the end date
function applyEndsToRows(rows, ends, asIso) {
  var toMs = function (v) { return typeof v === 'number' ? v : Date.parse(v + 'T00:00:00Z'); };
  var out = function (ms) { return asIso ? new Date(ms).toISOString().slice(0, 10) : ms; };
  var firstLoad = {};
  rows.forEach(function (x) { if (!x.from) return; x.from.split(' + ').forEach(function (A) { var k = x.line + '|' + A, m = toMs(x.load); if (firstLoad[k] == null || m < firstLoad[k]) firstLoad[k] = m; }); });
  rows.forEach(function (x) {
    if (!x.from) return;
    x.from.split(' + ').forEach(function (A) {
      var k = x.line + '|' + A, e = ends[k]; if (!e || !e.endDate || toMs(x.load) !== firstLoad[k]) return;
      if (x.dateAt && String(x.dateAt) > String(e.at)) return;      // a later explicit loading date wins
      var L = nextWorkDayMs(Date.parse(e.endDate + 'T00:00:00Z')); if (L === toMs(x.load)) return;
      x.days = prepDaysBefore(L, (x.days || []).length || 3).map(out); x.loadActual = out(L); x.flags = x.flags || []; if (x.flags.indexOf('endSet') < 0) x.flags.push('endSet');
    });
  });
}
// day grid for one group: production per line/style per day + prep rows + totals
// prep days: N working days before loading, Sundays skipped
function prepDaysBefore(loadMs, n) { var ds = []; for (var t = loadMs - 864e5, k = 0; ds.length < n && k < 40; t -= 864e5, k++) if (new Date(t).getUTCDay() !== 0) ds.unshift(t); return ds; }
// IE Tech moved the loading date: production on the line follows.
// earlier: the new style runs at its full quantity from the new date and replaces the previous style; later: the previous style continues until then
function shiftProduction(styles, x, loadMs, newMs, days, keyOf) {
  if (!newMs || newMs === loadMs || !x.to) return;
  var from = x.from ? x.from.split(' + ') : [], B = x.to;
  if (newMs < loadMs) days.forEach(function (d) {
    if (d < newMs || d >= loadMs) return; var k = keyOf(d);
    from.forEach(function (A) { if (styles[A]) { delete styles[A][k]; if (!Object.keys(styles[A]).length) delete styles[A]; } });
    (styles[B] = styles[B] || {})[k] = x.qtyB;
  });
  else {
    var A = from[0], aq = null;
    days.filter(function (d) { return d < loadMs; }).reverse().some(function (d) { var v = A && styles[A] && styles[A][keyOf(d)]; if (v) { aq = v; return true; } return false; });
    days.forEach(function (d) {
      if (d < loadMs || d >= newMs) return; var k = keyOf(d);
      if (styles[B]) { delete styles[B][k]; if (!Object.keys(styles[B]).length) delete styles[B]; }
      if (A && aq) (styles[A] = styles[A] || {})[k] = aq;
    });
  }
}
// IE Tech corrected the machines of style B per layout: production of B on the line follows from the loading day to the end of that run
// (the machines were wrong in the database, so the loading line must use the corrected number too; it stops mattering once the database has the same number)
function applyLayoutQty(styles, x, days, keyOf) {
  var q = x.qtyAct, S = x.to && styles[x.to]; if (q == null || !S) return;
  var ms = function (v) { return typeof v === 'number' ? v : Date.parse(v + 'T00:00:00Z'); }, L = ms(x.loadActual != null ? x.loadActual : x.load), on = false;
  for (var i = 0; i < days.length; i++) {
    var k = keyOf(days[i]);
    if (!on) { if (days[i] >= L && S[k] != null) on = true; else continue; }
    if (S[k] == null) break;
    S[k] = q;
  }
}
// v7.44: IE Tech sets the machines of the running style (every production day of it)
function setStyleQty(styles, S, q) { var d = styles[S]; if (!d) return; Object.keys(d).forEach(function (k) { if (d[k]) d[k] = q; }); }
function firstQty(styles, S) { var d = styles[S] || {}, k = Object.keys(d).filter(function (x) { return d[x]; }).sort()[0]; return k ? d[k] : null; }
function groupGrid(mbl, group, prepRows, avail, fromKey, toKey, puMap, ends) {
  var days = mbl.dates.filter(function (d) { return d >= fromKey && d <= toKey && new Date(d).getUTCDay() !== 0; });   // working days only: Sundays are not shown or counted
  var lines = {}, prodTot = {}, prepTot = {};
  Object.keys(mbl.lines).forEach(function (line) {
    var L = mbl.lines[line], styles = {};
    days.forEach(function (d) { Object.keys(L[d] || {}).forEach(function (s) { var q = L[d][s][group] || 0; if (q) (styles[s] = styles[s] || {})[d] = q; }); });
    var run0 = ends ? runningStyle(styles, days) : null;
    ghostRows(styles, prepRows.filter(function (x) { return x.group === group && x.line === line; }), line, CHG_DATES).forEach(function (x) { shiftProduction(styles, x, Date.parse(x.load + 'T00:00:00Z'), Date.parse(x.loadActual + 'T00:00:00Z'), days, function (d) { return d; }); });
    prepRows.forEach(function (x) { if (x.group === group && x.line === line && x.loadActual) shiftProduction(styles, x, x.load, x.loadActual, days, function (d) { return d; }); });
    prepRows.forEach(function (x) { if (x.group === group && x.line === line && x.qtyAct != null) applyLayoutQty(styles, x, days, function (d) { return d; }); });
    var q0 = run0 && ends[line + '|' + run0 + '|' + group]; if (q0 && q0.qty != null) setStyleQty(styles, run0, +q0.qty);
    var e0 = run0 && ends[line + '|' + run0]; if (e0 && e0.endDate) adjustRunningEnd(styles, run0, Date.parse(e0.endDate + 'T00:00:00Z'), days, function (d) { return d; });
    if (Object.keys(styles).length) lines[line] = { styles: styles, prep: [], idle: (mbl.idleBy || {})[line] || {}, est: (mbl.est || {})[line] || {} };
    Object.keys(styles).forEach(function (s) { Object.keys(styles[s]).forEach(function (d) { prodTot[d] = (prodTot[d] || 0) + styles[s][d]; }); });
  });
  prepRows.filter(function (x) { return x.group === group; }).forEach(function (x) {
    var L = lines[x.line] = lines[x.line] || { styles: {}, prep: [], idle: (mbl.idleBy || {})[x.line] || {}, est: (mbl.est || {})[x.line] || {} }; L.prep.push(x);
    x.days.forEach(function (d, i) { var q = prepQtyAt(x, i); if (q) prepTot[d] = (prepTot[d] || 0) + q; });
  });
  var order = Object.keys(lines).sort(function (a, b) { return puOf(puMap, a).localeCompare(puOf(puMap, b)) || a.localeCompare(b); });
  var a = avail[group], tot = {}, bal = {};
  days.forEach(function (d) { tot[d] = (prodTot[d] || 0) + (prepTot[d] || 0); bal[d] = a == null ? null : a - tot[d]; });
  return { days: days, lines: lines, order: order, prod: prodTot, prep: prepTot, total: tot, avail: a, bal: bal };
}

// ===================== RESIDUAL SHORTAGE after IE Tech's decisions, actions, what-if (pure functions) =====================
function isoMs(d) { return Date.parse(d + 'T00:00:00Z'); }
function msIso(ms) { return new Date(ms).toISOString().slice(0, 10); }
// Step 1: production per line/style after IE Tech's loading dates and end dates (the same adjustments as the IE Tech grid).
// G0 = latest proposal grid of the machine group (days as ISO strings), rows = prep rows of the group (decisions applied, dates as ISO), ends = latestEnds(...)
function adjustLines(G0, rows, ends) {
  var days = G0.days, dms = days.map(isoMs), G = { lines: {} }, runInfo = {};
  Object.keys(G0.lines).forEach(function (l) { var st = {}; Object.keys(G0.lines[l].styles).forEach(function (s) { st[s] = Object.assign({}, G0.lines[l].styles[s]); }); G.lines[l] = Object.assign({}, G0.lines[l], { styles: st }); });
  if (!G0.raw) {                                                               // v7.49: legacy proposals sent before v7.49 baked earlier IE Tech shifts into G0.lines; trim any stray baked-in cells of x.to before its effective loading date
    rows.forEach(function (x) {
      var L = G.lines[x.line], eff = x.loadActual || x.load;
      if (!L || !x.to || !x.from || !eff || !L.styles[x.to]) return;
      var iEff = days.indexOf(eff); if (iEff <= 0) return;
      var froms = x.from.split(' + '), S = L.styles[x.to];
      var fromStart = -1;
      for (var fi = 0; fi < iEff && fromStart < 0; fi++) if (froms.some(function (A) { return L.styles[A] && L.styles[A][days[fi]] != null; })) fromStart = fi;
      if (fromStart < 0) return;
      var cut = [];
      for (var k = iEff - 1; k >= fromStart && S[days[k]] != null; k--) cut.push(k);
      if (!cut.length) return;
      var A0 = froms[0], aq = null;
      for (var j = cut[cut.length - 1] - 1; j >= 0 && aq == null; j--) if (L.styles[A0] && L.styles[A0][days[j]]) aq = L.styles[A0][days[j]];
      cut.forEach(function (idx) {
        var dk = days[idx]; delete S[dk];
        if (aq != null && !froms.some(function (A) { return L.styles[A] && L.styles[A][dk] != null; })) (L.styles[A0] = L.styles[A0] || {})[dk] = aq;
      });
      if (!Object.keys(S).length) delete L.styles[x.to];
    });
  }
  Object.keys(G.lines).forEach(function (l) { ghostRows(G.lines[l].styles, rows.filter(function (x) { return x.line === l; }), l, CHG_DATES).forEach(function (x) { shiftProduction(G.lines[l].styles, x, isoMs(x.load), isoMs(x.loadActual), dms, msIso); }); });
  rows.forEach(function (x) { if (x.loadActual && G.lines[x.line]) shiftProduction(G.lines[x.line].styles, x, isoMs(x.load), isoMs(x.loadActual), dms, msIso); });
  rows.forEach(function (x) { if (x.qtyAct != null && G.lines[x.line]) applyLayoutQty(G.lines[x.line].styles, x, dms, msIso); });
  Object.keys(G0.lines).forEach(function (l) {
    var run = runningStyle(G0.lines[l].styles, days); if (!run) return;
    var pe = runEnd(G0.lines[l].styles, run, days), e = ends && ends[l + '|' + run];
    runInfo[l] = { style: run, plan: pe, eff: e && e.endDate ? e.endDate : pe, edited: !!(e && e.endDate && e.endDate !== pe) };
    var qe = ends && G0.group != null ? ends[l + '|' + run + '|' + G0.group] : null, pq = firstQty(G0.lines[l].styles, run);
    if (pq != null) runInfo[l].qty = { plan: pq, eff: qe && qe.qty != null ? +qe.qty : pq, edited: !!(qe && qe.qty != null && +qe.qty !== pq) };
    if (qe && qe.qty != null) setStyleQty(G.lines[l].styles, run, +qe.qty);
    if (e && e.endDate) adjustRunningEnd(G.lines[l].styles, run, isoMs(e.endDate), days, isoMs);
    // v7.42: the last style of the line (not the running one) can have its end date edited too
    var ls = lastStyle(G0.lines[l].styles, days);
    if (ls && ls.style !== run) {
      var te = ends && ends[l + '|' + ls.style];
      runInfo[l].tail = { style: ls.style, plan: ls.end, eff: te && te.endDate ? te.endDate : ls.end, edited: !!(te && te.endDate && te.endDate !== ls.end) };
      if (te && te.endDate) adjustTailEnd(G.lines[l].styles, ls.style, isoMs(te.endDate), days, isoMs);
    }
  });
  return { G: G, runInfo: runInfo };
}
// Step 2: totals per day: production + prep (eff of the rows) against the machines available
function totalsOf(G, rows, days, avail) {
  var prodPu = {}, prepPu = {}, prod = {}, prep = {}, total = {}, bal = {};
  Object.keys(G.lines).forEach(function (l) { var L = G.lines[l]; Object.keys(L.styles).forEach(function (s) { Object.keys(L.styles[s]).forEach(function (d) { var k = L.pu + '|' + d; prodPu[k] = (prodPu[k] || 0) + L.styles[s][d]; prod[d] = (prod[d] || 0) + L.styles[s][d]; }); }); });
  rows.forEach(function (x) { if (!x.eff) return; (x.days || []).forEach(function (d, i) { var q = prepQtyAt(x, i); if (!q) return; var k = x.pu + '|' + d; prepPu[k] = (prepPu[k] || 0) + q; prep[d] = (prep[d] || 0) + q; }); });
  days.forEach(function (d) { total[d] = (prod[d] || 0) + (prep[d] || 0); bal[d] = avail == null ? null : avail - total[d]; });
  return { days: days, avail: avail, G: G, prodPu: prodPu, prepPu: prepPu, prod: prod, prep: prep, total: total, bal: bal };
}
function groupModel(G0, rows, ends) { var A = adjustLines(G0, rows, ends), M = totalsOf(A.G, rows, G0.days, G0.avail); M.runInfo = A.runInfo; return M; }
// shortage summary of a model: days below zero, the worst day, first and last short day
function shortSummary(bal, days) {
  var neg = days.filter(function (d) { return bal[d] != null && bal[d] < 0; }), worst = null;
  neg.forEach(function (d) { if (!worst || bal[d] < bal[worst]) worst = d; });
  return { n: neg.length, of: days.length, days: neg, worst: worst, gap: worst ? -bal[worst] : 0, first: neg[0] || null, last: neg[neg.length - 1] || null, sum: neg.reduce(function (s, d) { return s - bal[d]; }, 0) };
}
// v7.53: snapshot for Supervisor Dashboard (data/prep/shortage.json)
// { version:1, at, by, groups:[{ group, need, avail, firstShort, pus:{ 'PU1':{inUse, prepped, idle} } }] }
function buildShortageSnapshot(models, by, at) {
  var groups = [];
  (models || []).forEach(function (x) {
    if (!x || !x.M || x.M.avail == null) return;
    var M = x.M, days = M.days || [], avail = +M.avail || 0;
    var need = 0, peakDay = (x.s && x.s.worst) || '';
    days.forEach(function (d) {
      var tot = (M.total && M.total[d]) || 0;
      if (tot > need || (!peakDay && tot === need)) { need = tot; peakDay = d; }
    });
    var pus = {};
    if (peakDay) {
      var seen = {}, suf = '|' + peakDay;
      var scan = function (map) {
        Object.keys(map || {}).forEach(function (k) {
          if (k.slice(-suf.length) === suf) seen[k.slice(0, -suf.length)] = 1;
        });
      };
      scan(M.prodPu); scan(M.prepPu);
      Object.keys(seen).forEach(function (p) {
        var inUse = (M.prodPu && M.prodPu[p + suf]) || 0;
        var prepped = (M.prepPu && M.prepPu[p + suf]) || 0;
        if (!inUse && !prepped) return;
        var k = String(p || '').trim().toUpperCase();
        if (!k || k === '?') return;
        var cur = pus[k] = pus[k] || { inUse: 0, prepped: 0, idle: 0 };
        cur.inUse += inUse; cur.prepped += prepped;
      });
    }
    groups.push({ group: x.g, need: need, avail: avail, firstShort: (x.s && x.s.first) || '', pus: pus });
  });
  return { version: 1, at: at || new Date().toISOString(), by: by || '', groups: groups };
}
// actions of the Consolidator (one record per change, latest per id wins)
var ACTION_TYPES = ['RENT', 'BUY', 'BORROW', 'AREA', 'DELAY', 'OTHER'], ACTION_QTY = ['RENT', 'BUY', 'BORROW', 'AREA', 'OTHER'];     // AREA = take machines back from an area that holds them (MC STATUS: lending, sample room, TRA...)     // DELAY moves a style (line, style, n working days); OTHER carries machines only when qty is given
function latestActions(list) {
  var m = {}; (list || []).slice().sort(function (a, b) { return String(a.at).localeCompare(String(b.at)); }).forEach(function (r) { if (r && r.id) m[r.id] = r; });
  return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return String(a.id).localeCompare(String(b.id)); });
}
function actionAppliesTo(a, group) { return a.status !== 'CANCELLED' && (a.type === 'DELAY' ? true : a.group === group); }
// machines added per day by the qty actions of a group (cancelled ignored): confirmed and still planned
function actionCover(actions, group, days) {
  var c = {}, p = {}; days.forEach(function (d) { c[d] = 0; p[d] = 0; });
  (actions || []).forEach(function (a) {
    if (a.group !== group || a.status === 'CANCELLED' || !(+a.qty) || ACTION_QTY.indexOf(a.type) < 0) return;
    days.forEach(function (d) { if ((!a.from || d >= a.from) && (!a.to || d <= a.to)) { if (a.status === 'CONFIRMED') c[d] += +a.qty; else p[d] += +a.qty; } });
  });
  return { confirmed: c, planned: p };
}
// delays of the actions in a state: 'confirmed' = confirmed only, 'all' = confirmed + planned (creation order)
function actionDelays(actions, state) {
  return (actions || []).filter(function (a) { return a.type === 'DELAY' && a.line && a.style && +a.n > 0 && (a.status === 'CONFIRMED' || (state === 'all' && a.status === 'PLANNED')); })
    .map(function (a) { return { line: a.line, style: a.style, n: +a.n }; });
}
// One delay on an adjusted grid (mutates G): `style` and every style after it on the line load n working days later, the style before it keeps running through the gap, their prep moves with them.
// Returns the prep rows after the move, or null when the line / style is not in this grid.
function delayStep(G, rows, days, line, style, n) {
  var idx = {}; days.forEach(function (d, i) { idx[d] = i; });
  var L = G.lines[line]; if (!L || !L.styles[style]) return null;
  var first = function (s) { var k = Object.keys(L.styles[s]).sort()[0]; return k || '9'; };
  var order = Object.keys(L.styles).sort(function (a, b) { return first(a).localeCompare(first(b)); }), at = order.indexOf(style), moved = order.slice(at), prev = at > 0 ? order[at - 1] : null;
  var old = {}; moved.forEach(function (s) { old[s] = L.styles[s]; });
  var gapStart = idx[first(style)];
  moved.forEach(function (s) {
    var q = {}; Object.keys(old[s]).forEach(function (d) { var j = idx[d] + n; if (idx[d] != null && j < days.length) q[days[j]] = old[s][d]; });
    if (Object.keys(q).length) L.styles[s] = q; else delete L.styles[s];
  });
  if (prev && L.styles[prev]) {
    var ks = Object.keys(L.styles[prev]).sort(), lastK = ks[ks.length - 1], v = L.styles[prev][lastK];
    for (var i = idx[lastK] + 1; i < gapStart + n && i < days.length; i++) L.styles[prev][days[i]] = v;
  }
  return rows.map(function (x) {
    if (x.line !== line || moved.indexOf(x.to) < 0) return x;
    var y = Object.assign({}, x); y.days = (x.days || []).map(function (d) { return idx[d] != null && idx[d] + n < days.length ? days[idx[d] + n] : null; }).filter(Boolean); return y;
  });
}
// Totals of a group with several delays applied one after the other (nothing is saved). `applied` = how many delays found their line and style in this group.
function scenarioModel(G0, rows, ends, delays) {
  var A = adjustLines(G0, rows, ends), rs = rows, applied = 0;
  (delays || []).forEach(function (d) { var r2 = delayStep(A.G, rs, G0.days, d.line, d.style, d.n); if (r2) { rs = r2; applied++; } });
  var M = totalsOf(A.G, rs, G0.days, G0.avail); M.applied = applied; return M;
}
// What-if for one delay: the totals of the scenario or null when the line / style is not in this group.
function delayModel(G0, rows, ends, line, style, n) { var M = scenarioModel(G0, rows, ends, [{ line: line, style: style, n: n }]); return M.applied ? M : null; }
// Balance per day of a group in the states: base (IE Tech decisions), after the confirmed actions, after confirmed + planned; `eff` = the effect of each action on its own (delay: balance with only that delay - base)
// A date move counts only while the plan still shows the style at its old date: when the style already loads at or after the target date the new plan contains the move (`applied`), it must not be counted twice.
function delayApplied(base, a) {
  var L = base.G.lines[a.line], ks = L && L.styles[a.style] ? Object.keys(L.styles[a.style]).sort() : null;
  return !!(ks && a.to && ks[0] >= a.to);
}
function actionStates(G0, rows, ends, base, actions, group) {
  var days = G0.days, all = (actions || []).filter(function (a) { return a.status !== 'CANCELLED' && (a.type === 'DELAY' || a.group === group); }), applied = {};
  var mine = all.filter(function (a) { if (a.type === 'DELAY' && delayApplied(base, a)) { applied[a.id] = true; return false; } return true; });
  var cov = actionCover(actions, group, days), Mc = scenarioModel(G0, rows, ends, actionDelays(mine, 'confirmed')), Ma = scenarioModel(G0, rows, ends, actionDelays(mine, 'all')), balC = {}, balA = {}, eff = {};
  days.forEach(function (d) { balC[d] = base.bal[d] == null ? null : Mc.bal[d] + cov.confirmed[d]; balA[d] = base.bal[d] == null ? null : Ma.bal[d] + cov.confirmed[d] + cov.planned[d]; });
  mine.forEach(function (a) {
    var e = {};
    if (a.type === 'DELAY') { var D = scenarioModel(G0, rows, ends, [{ line: a.line, style: a.style, n: +a.n }]); days.forEach(function (d) { e[d] = D.applied && base.bal[d] != null ? D.bal[d] - base.bal[d] : 0; }); }
    else days.forEach(function (d) { e[d] = (+a.qty && ACTION_QTY.indexOf(a.type) >= 0 && (!a.from || d >= a.from) && (!a.to || d <= a.to)) ? +a.qty : 0; });
    eff[a.id] = e;
  });
  all.forEach(function (a) { if (applied[a.id]) { var z = {}; days.forEach(function (d) { z[d] = 0; }); eff[a.id] = z; } });
  return { Mc: Mc, Ma: Ma, balC: balC, balA: balA, cov: cov, eff: eff, mine: mine, all: all, applied: applied };
}

// ===================== POOL of machine groups that can replace each other (v7.15) =====================
// def = { members: [g1, g2, ...], cover: { g: [h1, h2] } }: cover[g] = the groups whose SPARE machines may cover a shortage of g, in this order.
// 1 machine = 1 machine (the extra SAM of a replacement is not considered yet). Every group keeps its own numbers; the pool only moves spare machines to groups that are short.
// models[g] = { bal: { day: balance after production + prep }, total: {...}, avail } (the same numbers as the group's own table)
function poolModel(def, models, days) {
  var M = def.members, out = { members: M, days: days, bal: {}, short: {}, take: {}, after: {}, pairs: [], tot: {}, shortAfter: {} }, seen = {};
  M.forEach(function (g) { out.bal[g] = {}; out.short[g] = {}; out.after[g] = {}; (def.cover[g] || []).forEach(function (h) { if (h !== g && M.indexOf(h) >= 0 && !seen[g + '|' + h]) { seen[g + '|' + h] = 1; out.pairs.push([g, h]); out.take[g + '|' + h] = {}; } }); });
  days.forEach(function (d) {
    var spare = {}, left = {};
    M.forEach(function (g) { var b = models[g] && models[g].bal ? models[g].bal[d] : null; b = b == null ? 0 : b; out.bal[g][d] = b; spare[g] = Math.max(0, b); left[g] = Math.max(0, -b); out.short[g][d] = left[g]; out.after[g][d] = b; });
    out.pairs.forEach(function (pr) {
      var g = pr[0], h = pr[1], n = Math.min(left[g], spare[h]); out.take[g + '|' + h][d] = n; if (!n) return;
      left[g] -= n; spare[h] -= n; out.after[g][d] += n; out.after[h][d] -= n;
    });
    var tb = 0, sa = 0; M.forEach(function (g) { tb += out.bal[g][d]; sa += Math.max(0, -out.after[g][d]); });
    out.tot[d] = tb; out.shortAfter[d] = sa;
  });
  return out;
}

// ===================== EMPTY LINE DAYS ("Not Set up") + ADVANCE B (v7.22) =====================
// The MC Report / plan drop the "Not Set up" rows, so a line is EMPTY on a working day when it has no entry that day but has entries before and / or after.
// kind: gap = between two styles, lead = before the first style (ignored), trail = after the last style of the plan.
// Estimate (decided with the user): a gap of up to `cap` working days takes the machines of the style AFTER it ("Advance B"; the next style then starts earlier and its changeover prep follows);
// if that style has no machine data the style BEFORE it is dragged; after the last style the last style is dragged to the end of the plan; longer gaps and leading days stay empty (listed for Planning).
function entryQty(e) { var n = 0; if (e) Object.keys(e).forEach(function (s) { Object.keys(e[s]).forEach(function (g) { n += e[s][g] || 0; }); }); return n; }
function idleInfo(mbl, on, cap) {
  var D = mbl.dates, out = { list: [], by: {}, on: !!on, cap: cap };
  Object.keys(mbl.lines).forEach(function (line) {
    if (extraLine(line)) return;                                                // v7.45: extra lines (-B ... -Z) have no empty days and are never estimated
    var L = mbl.lines[line], own = D.filter(function (d) { return L[d]; }); if (!own.length) return;
    var firstOwn = own[0], lastOwn = own[own.length - 1], i = 0;
    while (i < D.length) {
      if (L[D[i]]) { i++; continue; }
      var j = i; while (j + 1 < D.length && !L[D[j + 1]]) j++;
      var days = D.slice(i, j + 1), kind = D[i] < firstOwn ? 'lead' : (D[i] > lastOwn ? 'trail' : 'gap'), a = i > 0 ? D[i - 1] : null, b = j + 1 < D.length ? D[j + 1] : null;
      var src = 'none', srcDay = null;
      if (on) {
        if (kind === 'gap' && days.length <= cap) { if (entryQty(L[b]) > 0) { src = 'B'; srcDay = b; } else if (entryQty(L[a]) > 0) { src = 'A'; srcDay = a; } }
        else if (kind === 'trail' && entryQty(L[a]) > 0) { src = 'drag'; srcDay = a; }
      }
      var mk = function (ds, sc, sd, capped) { return { line: line, kind: kind, days: ds, n: ds.length, from: ds[0], to: ds[ds.length - 1], A: a != null && L[a] ? Object.keys(L[a]) : [], B: b != null && L[b] ? Object.keys(L[b]) : [], src: sc, srcDay: sd, capped: !!capped, perDay: sc === 'none' ? 0 : entryQty(L[sd]) }; };
      var recs = src === 'drag' && days.length > cap ? [mk(days.slice(0, cap), 'drag', srcDay), mk(days.slice(cap), 'none', null, true)] : [mk(days, src, srcDay)];     // v7.23: the tail after the last style is dragged for at most `cap` working days, the rest stays unplanned (not counted)
      var m = out.by[line] = out.by[line] || {};
      recs.forEach(function (r) { out.list.push(r); r.days.forEach(function (d) { m[d] = { kind: kind, est: r.src !== 'none' }; }); });
      i = j + 1;
    }
  });
  out.list.sort(function (x, y) { return x.line.localeCompare(y.line) || x.from - y.from; });
  return out;
}
// estimated machines of one group on one day (cells made by withFill)
function estQtyOfMbl(mbl, g, d) { var n = 0; if (!mbl.est) return 0; Object.keys(mbl.est).forEach(function (l) { if (!mbl.est[l][d]) return; var e = mbl.lines[l][d]; if (e) Object.keys(e).forEach(function (s) { n += e[s][g] || 0; }); }); return n; }
// the same data with the estimated days added (est[line][day] marks them); the grids draw those cells differently
function withFill(mbl, info) {
  var lines = {}, est = {}, byGroup = {};
  Object.keys(mbl.lines).forEach(function (l) { lines[l] = Object.assign({}, mbl.lines[l]); });
  info.list.forEach(function (r) { if (r.src === 'none') return; var entry = mbl.lines[r.line][r.srcDay]; r.days.forEach(function (d) { lines[r.line][d] = entry; (est[r.line] = est[r.line] || {})[d] = true; }); });
  Object.keys(lines).forEach(function (l) { Object.keys(lines[l]).forEach(function (d) { var D = lines[l][d]; Object.keys(D).forEach(function (st) { Object.keys(D[st]).forEach(function (g) { var B = byGroup[g] = byGroup[g] || {}; B[d] = (B[d] || 0) + D[st][g]; }); }); }); });
  return Object.assign({}, mbl, { lines: lines, byGroup: byGroup, est: est, idleBy: info.by, idle: info });
}

// ---------- v7.50: IE Tech batch blocks ----------
// PENDING prep rows that are really the same situation are shown as one block, so IE Tech checks the block once:
//   'same' = the pair sits in one Match group made by the SAME layout file (simFn(x) is truthy) -> no changeover machines needed
//   'pair' = the same running style -> next style on two or more lines / loading dates (decision keys differ by line, the answer is usually the same)
// rows already decided (KEPT / ADJUSTED / REMOVED / AUTO_SKIP) never appear. Pure function: node tests/ie-bao-cao-may/tbatch.js
function prepBatchBlocks(rows, simFn) {
  var same = [], pairs = {}, byLine = function (a, b) { return String(a.line).localeCompare(String(b.line)) || String(a.load).localeCompare(String(b.load)); };
  (rows || []).forEach(function (x) {
    if (!x || x.status !== 'PENDING') return;
    var sm = simFn ? simFn(x) : null;
    if (sm) { same.push({ row: x, files: sm.files || [] }); return; }
    if (!x.from || !x.to) return;
    var k = x.from + ' \u2192 ' + x.to; (pairs[k] = pairs[k] || []).push(x);
  });
  var out = [];
  if (same.length) out.push({ id: 'same', rows: same.map(function (a) { return a.row; }).sort(byLine), files: same.reduce(function (a, c) { c.files.forEach(function (f) { if (a.indexOf(f) < 0) a.push(f); }); return a; }, []).slice(0, 4) });
  Object.keys(pairs).sort().forEach(function (k) { var r = pairs[k]; if (r.length >= 2) out.push({ id: 'pair', key: k, from: r[0].from, to: r[0].to, rows: r.slice().sort(byLine) }); });
  return out;
}
