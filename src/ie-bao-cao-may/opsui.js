// ===================== OPERATION MATCH tab (v7.38, requested by the user) =====================
// Compares the OPERATION TABLES of the scanned layouts (actions, machines, specs from the remarks, size, order; see opSim in prep.js). Pick a style: the nearest styles with the score and what differs.
// Without a style: every plan style with its nearest style. Weights and the threshold can be changed to fit the real data (localStorage mdb_opw / mdb_lkpct). The same score decides "Compatible" in the Similar layouts board and "Easy" in the Plan board.
var OPX = { q: '', sel: '', inPlan: true, gate: true, top: 25 };
function opxFmtDiff(a, b) { return machineDiff(a || {}, b || {}); }
function opxSpecDiff(A, B) { var a = {}, b = {}; A.spec.forEach(function (k) { a[k] = 1; }); B.spec.forEach(function (k) { b[k] = 1; }); return { onlyA: A.spec.filter(function (k) { return !b[k]; }), onlyB: B.spec.filter(function (k) { return !a[k]; }) }; }
function opxPct(v) { return v == null ? '–' : Math.round(v * 100); }
function opxSig() { return (window.DATA_VER || 0) + '|' + OPX.gate + '|' + OPX.inPlan + '|' + JSON.stringify(opWeights()); }
function opxData() {
  var sig = opxSig();
  if (OPX._d && OPX._d.sig === sig) return OPX._d.val;
  var files = lkFiles(), idx = opSimIndex(files, { gate: OPX.gate }), S = idx.styles, plan = lkPlan(), keys = Object.keys(S).filter(function (k) { return S[k].op.n >= OP_MIN; });
  var nFiles = files.filter(function (f) { return f.status === 'OK'; }).length;
  var val = { idx: idx, S: S, plan: plan, keys: keys, nFiles: nFiles };
  OPX._d = { sig: sig, val: val };
  return val;
}
function opxNeighbours(D, selKey) {
  var a = D.S[selKey], out = []; if (!a) return out;
  D.keys.forEach(function (k) { if (k === selKey) return; var r = D.idx(a.name, D.S[k].name); if (r) out.push({ key: k, r: r }); });
  return out.sort(function (x, y) { return y.r.score - x.r.score || x.key.localeCompare(y.key); });
}
function opxBest(D, k) {                                                       // nearest style of k (exact, pruned by the best score so far)
  var a = D.S[k], W = opWeights(), best = null, bs = 0;
  D.keys.forEach(function (o) {
    if (o === k) return; var g = OPX.gate ? opGate(a.name, D.S[o].name) : 1; if (g <= bs) return;
    var r = opSim(a.op, D.S[o].op, W, bs / g); if (r.cut) return; var sc = r.score * g; if (sc > bs) { bs = sc; best = { key: o, score: sc, raw: r.score, gate: g, parts: r.parts }; }
  });
  return best;
}
function opxOverview(D) {
  var sig = opxSig(), list;
  if (OPX._ov && OPX._ov.sig === sig) {
    list = OPX._ov.val;
  } else {
    var ks = D.keys.filter(function (k) { return !OPX.inPlan || D.plan[k]; });
    list = ks.map(function (k) { return { key: k, best: opxBest(D, k) }; }).sort(function (a, b) { return ((b.best ? b.best.score : -1) - (a.best ? a.best.score : -1)) || a.key.localeCompare(b.key); });
    OPX._ov = { sig: sig, val: list };
  }
  var q = (OPX.q || '').trim().toUpperCase();
  return q ? list.filter(function (x) { return D.S[x.key].name.toUpperCase().indexOf(q) >= 0; }) : list;
}
function opxRender() {
  var host = $('opxC'); if (!host) return; var D = opxData(), W = opWeights(), thr = LK.pct / 100;
  var nOps = D.keys.length, selKey = OPX.sel && D.S[OPX.sel] ? OPX.sel : '', puL = function (k) { var p = D.plan[k]; return p ? p.lines.map(function (l) { return puOf(REF.pu || {}, l); }).filter(function (x, i, a) { return a.indexOf(x) === i; }).join(', ') : ''; };
  var lbl = { action: t('opxAct'), machine: t('opxMach'), spec: t('opxSpec'), size: t('opxSize'), order: t('opxOrder') };
  var h = '<div class="card"><div class="row"><h3 style="margin:4px 0">' + esc(t('opxTitle')) + '</h3><span style="margin-left:auto"></span><button class="bt-xl opxX">' + esc(t('lkExport')) + '</button></div>' +
    '<div class="muted small" style="margin:4px 0 8px">' + esc(t('opxNote')) + '</div>' +
    (D.nFiles ? '' : '<div class="st-bad small" style="margin:4px 0">⚠ ' + esc(t('lkNoScan')) + '</div>') + (D.nFiles && !nOps ? '<div class="st-bad small" style="margin:4px 0">⚠ ' + esc(t('lkNoOps')) + '</div>' : '') +
    '<div class="muted small">' + esc(t('opxCount', [nOps, D.nFiles])) + '</div>' +
    '<div class="row" style="gap:8px;flex-wrap:wrap;margin:8px 0"><input type="text" class="opxQ" list="opxL" placeholder="' + esc(t('opxPick')) + '" value="' + esc(OPX.q) + '" style="min-width:260px"><datalist id="opxL">' + D.keys.sort(function (a, b) { return (!D.plan[a] - !D.plan[b]) || a.localeCompare(b); }).slice(0, 600).map(function (k) { return '<option value="' + esc(D.S[k].name) + '">'; }).join('') + '</datalist>' +
    (selKey ? '<button class="opxClr">✕ ' + esc(D.S[selKey].name) + '</button>' : '') +
    '<label class="small">' + esc(t('opxThr')) + ' <input type="number" class="opxThr" min="30" max="100" value="' + LK.pct + '" style="width:64px"> %</label>' +
    '<label class="small"><input type="checkbox" class="opxPlan"' + (OPX.inPlan ? ' checked' : '') + '> ' + esc(t('lkInPlan')) + '</label>' +
    '<label class="small"><input type="checkbox" class="opxGate"' + (OPX.gate ? ' checked' : '') + '> ' + esc(t('opxGate')) + '</label></div>' +
    '<div class="row small" style="gap:8px;flex-wrap:wrap;margin:4px 0">' + esc(t('opxW')) + ': ' + ['action', 'machine', 'spec', 'size', 'order'].map(function (k) { return '<label>' + esc(lbl[k]) + ' <input type="number" class="opxW" data-k="' + k + '" min="0" max="100" value="' + W[k] + '" style="width:54px"></label>'; }).join('') + ' <button class="opxWr">' + esc(t('opxWReset')) + '</button></div>';
  var tag = function (sc) { return '<span class="tag ' + (sc >= thr ? 't-ok' : sc >= thr - 0.15 ? 't-warn' : '') + '">' + Math.round(sc * 100) + '%</span>'; };
  if (selKey) {
    var A = D.S[selKey], nb = opxNeighbours(D, selKey), pa = styleProduct(A.name);
    h += '<div class="row" style="margin:6px 0"><b>' + esc(A.name) + '</b><span class="muted small">' + esc(t('opxOf', [A.op.n, A.op.sam, A.file])) + (pa ? ' · ' + esc(pa.code + ' ' + pa.en + ' (' + pa.group + ')') : '') + (puL(selKey) ? ' · ' + esc(puL(selKey)) : '') + '</span></div>' +
      '<div class="tw" style="max-height:60vh"><table class="pg lk"><tr><th class="l">' + esc(t('opxStyle')) + '</th><th class="l">' + esc(t('opxProduct')) + '</th><th>' + esc(t('opxScore')) + '</th><th>' + esc(t('opxRaw')) + '</th><th>' + esc(t('opxGateCol')) + '</th><th>' + esc(lbl.action) + '</th><th>' + esc(lbl.machine) + '</th><th>' + esc(lbl.spec) + '</th><th>' + esc(lbl.size) + '</th><th>' + esc(lbl.order) + '</th><th class="l">' + esc(t('opxDiffMach')) + '</th><th class="l">' + esc(t('opxDiffSpec')) + '</th></tr>';
    nb.slice(0, OPX.top).forEach(function (x) {
      var B = D.S[x.key], p = styleProduct(B.name), sd = opxSpecDiff(A.op, B.op), P = x.r.parts;
      h += '<tr><td class="l"><b>' + esc(B.name) + '</b>' + (D.plan[x.key] ? ' <span class="tag t-info">' + esc(t('opxInPlanTag')) + '</span>' : '') + '<div class="muted small">' + esc(B.file) + ' · ' + B.op.n + ' op</div></td><td class="l">' + esc(p ? p.code + ' ' + p.en : '') + '</td><td>' + tag(x.r.score) + '</td><td>' + opxPct(x.r.raw) + '</td><td>' + (x.r.gate < 1 ? x.r.gate : '') + '</td><td>' + opxPct(P.action) + '</td><td>' + opxPct(P.machine) + '</td><td>' + opxPct(P.spec) + '</td><td>' + opxPct(P.size) + '</td><td>' + opxPct(P.order) + '</td><td class="l">' + esc(opxFmtDiff(A.qty, B.qty)) + '</td><td class="l small">' + esc(sd.onlyA.slice(0, 5).map(function (k) { return '− ' + k; }).concat(sd.onlyB.slice(0, 5).map(function (k) { return '+ ' + k; })).join('  ')) + '</td></tr>';
    });
    if (!nb.length) h += '<tr><td class="l muted" colspan="12">' + esc(t('lkNone')) + '</td></tr>';
    h += '</table></div>';
  } else {
    var ov = opxOverview(D), nOk = ov.filter(function (x) { return x.best && x.best.score >= thr; }).length;
    h += '<div class="muted small" style="margin:6px 0">' + esc(t('opxOverview', [ov.length, nOk, Math.round(thr * 100)])) + '</div>' +
      '<div class="tw" style="max-height:60vh"><table class="pg lk"><tr><th class="l">' + esc(t('opxStyle')) + '</th><th class="l">PU</th><th class="l">' + esc(t('opxProduct')) + '</th><th class="l">' + esc(t('opxBest')) + '</th><th>' + esc(t('opxScore')) + '</th><th>' + esc(lbl.action) + '</th><th>' + esc(lbl.machine) + '</th><th>' + esc(lbl.spec) + '</th><th>' + esc(lbl.size) + '</th><th>' + esc(lbl.order) + '</th><th class="l">' + esc(t('opxDiffMach')) + '</th></tr>';
    ov.slice(0, 300).forEach(function (x) {
      var A = D.S[x.key], b = x.best, B = b ? D.S[b.key] : null, p = styleProduct(A.name), P = b ? b.parts : {};
      h += '<tr style="cursor:pointer" data-opx="' + esc(A.name) + '"><td class="l"><b>' + esc(A.name) + '</b><div class="muted small">' + A.op.n + ' op</div></td><td class="l">' + esc(puL(x.key)) + '</td><td class="l">' + esc(p ? p.code + ' ' + p.en : '') + '</td><td class="l">' + (B ? esc(B.name) : '–') + '</td><td>' + (b ? tag(b.score) : '–') + '</td><td>' + opxPct(P.action) + '</td><td>' + opxPct(P.machine) + '</td><td>' + opxPct(P.spec) + '</td><td>' + opxPct(P.size) + '</td><td>' + opxPct(P.order) + '</td><td class="l">' + (B ? esc(opxFmtDiff(A.qty, B.qty)) : '') + '</td></tr>';
    });
    if (!ov.length) h += '<tr><td class="l muted" colspan="11">' + esc(t('lkNone')) + '</td></tr>';
    h += '</table></div>';
  }
  host.innerHTML = h + '</div>';
  var g = function (c) { return host.querySelector(c); }, redraw = function () { setTimeout(opxRender, 0); };
  var q = g('.opxQ'); q.onchange = function () { var v = q.value.trim(); OPX.q = v; var k = baseKey(v); OPX.sel = D.S[k] ? k : ''; redraw(); };
  q.oninput = function () { if (D.S[baseKey(q.value.trim())]) return; OPX.q = q.value; if (OPX.sel) return; var pos = q.selectionStart; opxRender(); var q2 = host.querySelector('.opxQ'); q2.focus(); try { q2.setSelectionRange(pos, pos); } catch (e) { } };
  if (g('.opxClr')) g('.opxClr').onclick = function () { OPX.sel = ''; OPX.q = ''; redraw(); };
  g('.opxThr').onchange = function () { var v = Math.min(100, Math.max(30, +this.value || 70)); LK.pct = v; try { localStorage.setItem('mdb_lkpct', String(v)); } catch (e) { } redraw(); };
  g('.opxPlan').onchange = function () { OPX.inPlan = this.checked; redraw(); }; g('.opxGate').onchange = function () { OPX.gate = this.checked; redraw(); };
  [].forEach.call(host.querySelectorAll('.opxW'), function (i) { i.onchange = function () { var w = opWeights(); w[i.dataset.k] = Math.min(100, Math.max(0, +i.value || 0)); try { localStorage.setItem('mdb_opw', JSON.stringify(w)); } catch (e) { } redraw(); }; });
  g('.opxWr').onclick = function () { try { localStorage.removeItem('mdb_opw'); } catch (e) { } redraw(); };
  [].forEach.call(host.querySelectorAll('[data-opx]'), function (tr) { tr.onclick = function () { OPX.q = tr.dataset.opx; OPX.sel = baseKey(tr.dataset.opx); redraw(); }; });
  g('.opxX').onclick = function () { opxExport().catch(function (e) { alert(t('xlErr', [e.message])); }); };
}
// Excel: PAIRS (every plan style, or the picked one, with its partners at or above the threshold) + STYLES (profile of each style)
async function opxExport() {
  var D = opxData(), thr = LK.pct / 100, wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('PAIRS');
  ws.addRow(['Style', 'PU', 'Partner', 'Score %', 'Raw %', 'Product gate', 'Actions %', 'Machines %', 'Specs %', 'Size %', 'Order %', 'Machine difference (partner - style)', 'Specs only in style', 'Specs only in partner', 'Partner in plan']).font = { bold: true }; ws.views = [{ state: 'frozen', ySplit: 1 }];
  var puL = function (k) { var p = D.plan[k]; return p ? p.lines.map(function (l) { return puOf(REF.pu || {}, l); }).filter(function (x, i, a) { return a.indexOf(x) === i; }).join(', ') : ''; };
  var seeds = OPX.sel && D.S[OPX.sel] ? [OPX.sel] : D.keys.filter(function (k) { return !OPX.inPlan || D.plan[k]; });
  seeds.forEach(function (k) {
    var A = D.S[k]; opxNeighbours(D, k).filter(function (x) { return x.r.score >= thr; }).slice(0, 30).forEach(function (x) {
      var B = D.S[x.key], P = x.r.parts, sd = opxSpecDiff(A.op, B.op), n = function (v) { return v == null ? null : Math.round(v * 100); };
      ws.addRow([A.name, puL(k), B.name, n(x.r.score), n(x.r.raw), x.r.gate, n(P.action), n(P.machine), n(P.spec), n(P.size), n(P.order), opxFmtDiff(A.qty, B.qty), sd.onlyA.join(' '), sd.onlyB.join(' '), D.plan[x.key] ? 'Y' : '']);
    });
  });
  [30, 14, 30, 9, 8, 9, 9, 10, 8, 8, 8, 34, 30, 30, 10].forEach(function (w, i) { ws.getColumn(i + 1).width = w; });
  var st = wb.addWorksheet('STYLES'); st.addRow(['Style', 'PU', 'Product', 'Group', 'Layout file', 'Operations', 'SAM', 'Machine types', 'Spec tags']).font = { bold: true }; st.views = [{ state: 'frozen', ySplit: 1 }];
  D.keys.forEach(function (k) { var A = D.S[k], p = styleProduct(A.name); st.addRow([A.name, puL(k), p ? p.code + ' ' + p.en : '', p ? p.group : '', A.file, A.op.n, A.op.sam, Object.keys(A.op.mach).sort().join(' '), A.op.spec.join(' ')]); });
  [30, 14, 24, 10, 36, 11, 8, 40, 60].forEach(function (w, i) { st.getColumn(i + 1).width = w; });
  var buf = await wb.xlsx.writeBuffer(), a = document.createElement('a'), d0 = new Date(), p2 = function (x) { return String(x).padStart(2, '0'); };
  a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = 'OPERATION_MATCH_' + d0.getFullYear() + p2(d0.getMonth() + 1) + p2(d0.getDate()) + '.xlsx'; document.body.appendChild(a); a.click(); a.remove();
}
async function opxOpen() {
  if (window.ensurePrevLoaded) await ensurePrevLoaded();
  opxRender();
}
window.opxOpen = opxOpen;
