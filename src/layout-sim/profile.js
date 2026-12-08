/* profile.js: IE login with saved line parameters. Each IE sets up his / her lines ONCE (line set-up dialog + ergonomics);
   afterwards "Đăng nhập" + "Dự án mới" builds the line at once, without the dialog.
   Kept in localStorage ls_profiles / ls_user and, when a project folder is chosen, in its file layoutsim-profiles.json
   (so a shared folder carries the profiles to every PC; per profile the newer one wins). */
var PRF = { all: {}, user: '', mode: '' };
var PRF_FILE = 'layoutsim-profiles.json';

function prfLoad() {
  try { PRF.all = JSON.parse(localStorage.getItem('ls_profiles') || '{}') || {}; PRF.user = localStorage.getItem('ls_user') || ''; } catch (e) { PRF.all = {}; PRF.user = ''; }
  if (!PRF.all[PRF.user]) PRF.user = '';
}
function prfStore(toDir) {
  try { localStorage.setItem('ls_profiles', JSON.stringify(PRF.all)); localStorage.setItem('ls_user', PRF.user); } catch (e) {}
  if (toDir !== false) prfWriteDir();
}
function prfCur() { return PRF.user ? PRF.all[PRF.user] || null : null; }
function prfLineKey(name) { return (name || '').trim() || t('prfDefLine'); }
function prfPreset() { var p = prfCur(); if (!p) return null; var k = p.lastLine; return k && p.lines[k] ? p.lines[k] : null; }
/* merge another set of profiles (shared folder file): per profile and per line the newer record wins */
function prfMerge(other) {
  var ch = false;
  Object.keys(other || {}).forEach(function (n) {
    var o = other[n], m = PRF.all[n];
    if (!o || typeof o !== 'object') return;
    if (!m) { PRF.all[n] = o; ch = true; return; }
    Object.keys(o.lines || {}).forEach(function (k) { var a = o.lines[k], b = m.lines[k]; if (!b || (a.at || '') > (b.at || '')) { m.lines[k] = a; ch = true; } });
    if ((o.at || '') > (m.at || '')) { m.lastLine = o.lastLine; m.at = o.at; ch = true; }
  });
  return ch;
}
function prfReadDir() {
  if (!PROJ.dir || !PROJ.dir.getFileHandle) return Promise.resolve();
  return PROJ.dir.getFileHandle(PRF_FILE).then(function (h) { return h.getFile(); }).then(function (f) { return f.text(); })
    .then(function (txt) { var o = JSON.parse(txt); if (prfMerge(o.profiles || {})) { prfStore(false); prfRender(); } }).catch(function () {});
}
function prfWriteDir() {
  if (!PROJ.dir || !PROJ.dir.getFileHandle) return;
  var dir = PROJ.dir;
  // read first (another PC may have written meanwhile), merge, then write
  dir.getFileHandle(PRF_FILE).then(function (h) { return h.getFile().then(function (f) { return f.text(); }); }).then(function (txt) { try { prfMerge(JSON.parse(txt).profiles || {}); } catch (e) {} }, function () {})
    .then(function () { return dirPerm(true); }).then(function () { return dir.getFileHandle(PRF_FILE, { create: true }); }).then(function (h) { return h.createWritable(); })
    .then(function (w) { return w.write(JSON.stringify({ app: 'LayoutSim', kind: 'profiles', at: new Date().toISOString(), profiles: PRF.all }, null, 1)).then(function () { return w.close(); }); })
    .then(function () { try { localStorage.setItem('ls_profiles', JSON.stringify(PRF.all)); } catch (e) {} })
    .catch(function (e) { console.warn('profiles file', e); });
}

function prfLogin(name) {
  name = (name || '').trim();
  if (!name) { toast(t('prfNoName'), true); return; }
  if (!PRF.all[name]) PRF.all[name] = { name: name, lines: {}, lastLine: '', at: new Date().toISOString() };
  PRF.user = name; prfStore(); prfRender();
  if (!Object.keys(PRF.all[name].lines).length) { toast(t('prfFirst', [name])); prfEditLine(true); }
  else toast(t('prfHello', [name]));
}
function prfLogout() { PRF.user = ''; prfStore(false); prfRender(); }
/* line set-up dialog in profile mode: edits the saved parameters of a line (newLine = an empty new line) */
function prfEditLine(newLine) {
  var pr = prfPreset();
  PRF.mode = 'profile';
  if (pr && !newLine) openLineSetup(Object.assign({ v: 2, mainWidth: pr.params.width }, pr.params));
  else openLineSetup(Object.assign({ v: 2 }, LINE_DEF, { name: '', units: LINE_DEF.units }));
  $('lsSaveP').checked = true;
}
/* called by applyLineSetup: save the parameters of the dialog as the line of the logged-in IE */
function prfSaveLine(vals) {
  var p = prfCur(); if (!p) return;
  var k = prfLineKey(vals.name), par = JSON.parse(JSON.stringify(vals));
  p.lines[k] = { params: par, erg: Object.assign({}, ST.erg), at: new Date().toISOString() };
  p.lastLine = k; p.at = new Date().toISOString(); prfStore(); prfRender();
  toast(t('prfSaved', [k, p.name]));
}
function prfDelLine() {
  var p = prfCur(); if (!p || !p.lastLine || !p.lines[p.lastLine]) return;
  if (!confirm(t('prfDelConfirm', [p.lastLine]))) return;
  delete p.lines[p.lastLine]; p.lastLine = Object.keys(p.lines)[0] || ''; p.at = new Date().toISOString(); prfStore(); prfRender();
}
/* new project: build the line from the saved parameters (no dialog). Returns false when there is nothing saved. */
function prfApplyNew() {
  var pr = prfPreset(); if (!pr) return false;
  ST.erg = Object.assign({}, ERG_DEF, pr.erg || {});
  setupLine(JSON.parse(JSON.stringify(pr.params)));
  ST.info = Object.assign({}, ST.info, { ie: PRF.user });
  toast(t('prfApplied', [prfCur().lastLine, PRF.user]));
  return true;
}
function prfSummary(par) {
  if (!par) return '';
  return t('prfSum', [par.units, par.unit, Math.round(par.units * par.unit + (par.end || 0)), par.tableW, par.start, par.gap]) +
    (par.finish !== false ? ' · ' + t('prfSumFin') : '') + (par.branch ? ' · ' + t('prfSumBr', [par.branch.units]) : '') + (par.hc ? ' · HC ' + par.hc : '');
}
function prfRender() {
  if (!$('prfBox')) return;
  var p = prfCur();
  $('prfNames').innerHTML = Object.keys(PRF.all).sort().map(function (n) { return '<option value="' + esc(n) + '">'; }).join('');
  $('prfOut').style.display = p ? 'none' : '';
  $('prfIn').style.display = p ? '' : 'none';
  $('prfChip').textContent = p ? '👤 ' + p.name : '👤 ' + t('prfLoginShort');
  $('prfChip').className = 'chipbtn' + (p ? '' : ' warn');
  if (!p) return;
  $('prfWho').textContent = p.name;
  var keys = Object.keys(p.lines).sort();
  $('prfLine').innerHTML = keys.length ? keys.map(function (k) { return '<option value="' + esc(k) + '"' + (k === p.lastLine ? ' selected' : '') + '>' + esc(k) + '</option>'; }).join('') : '<option value="">' + esc(t('prfNoLine')) + '</option>';
  var pr = prfPreset();
  $('prfLineInfo').innerHTML = pr ? esc(prfSummary(pr.params)) + ' <span class="muted">(' + esc(fmtDate(pr.at)) + ')</span>' : '<span class="t-warn">' + esc(t('prfNoLineHelp')) + '</span>';
  $('prfDel').style.display = pr ? '' : 'none';
}
function initProfile() {
  prfLoad();
  $('prfLogin').onclick = function () { prfLogin($('prfName').value); };
  $('prfName').onkeydown = function (e) { if (e.key === 'Enter') prfLogin(this.value); };
  $('prfLogout').onclick = prfLogout;
  $('prfLine').onchange = function () { var p = prfCur(); if (!p) return; p.lastLine = this.value; p.at = new Date().toISOString(); prfStore(); prfRender(); };
  $('prfEdit').onclick = function () { prfEditLine(false); };
  $('prfAdd').onclick = function () { prfEditLine(true); };
  $('prfDel').onclick = prfDelLine;
  $('prfChip').onclick = function () { showStart(); if (!prfCur()) $('prfName').focus(); };
  prfRender();
}
