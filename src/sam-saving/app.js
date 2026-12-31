/* ============================================================================
 * SAM Saving Web Application (Layout Check UI style)
 * ============================================================================ */
(function () {
  'use strict';

  const C = window.SAMCore;
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const safe = s => String(s).replace(/[^\w\-]+/g, '_');
  const fmtN = (v, d = 4) => (v === null || v === undefined || v === '') ? '—' : Number(v).toFixed(d);
  const fmtPct = v => (v === null || v === undefined || isNaN(v)) ? '—' : Number(v).toFixed(1) + '%';
  const dtFmt = iso => {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return C.pad(d.getDate()) + '/' + C.pad(d.getMonth() + 1) + ' ' + C.pad(d.getHours()) + ':' + C.pad(d.getMinutes());
  };

  let LANG = localStorage.getItem('ssLang') || 'en';
  function t(k, ...args) {
    let s = (I18N[LANG] && I18N[LANG][k]) || (I18N.en && I18N.en[k]) || k;
    args.forEach((a, i) => { s = s.replace('{' + i + '}', a); });
    return s;
  }

  function applyLang() {
    document.documentElement.lang = LANG;
    document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
    document.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); });
    document.querySelectorAll('.lang button').forEach(b => b.classList.toggle('on', b.dataset.lang === LANG));
    updateSetupLabels();
    if (S.user) renderAll();
  }

  function toast(text, kind = '') {
    const d = document.createElement('div');
    d.className = 'msg ' + kind;
    d.textContent = text;
    $('log').prepend(d);
    setTimeout(() => d.remove(), kind === 'err' ? 12000 : 7000);
  }

  function setBusy(on) { $('busyBar').hidden = !on; }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return; } catch (e) {}
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
  }

  /* ================= INDEXEDDB HANDLE STORE ================= */
  const idb = {
    open() {
      return new Promise((res, rej) => {
        const r = indexedDB.open('ss_handles_v1', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
    },
    async get(k) {
      const db = await this.open();
      return new Promise((res, rej) => {
        const q = db.transaction('kv').objectStore('kv').get(k);
        q.onsuccess = () => res(q.result);
        q.onerror = () => rej(q.error);
      });
    },
    async set(k, v) {
      const db = await this.open();
      return new Promise((res, rej) => {
        const tx = db.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(v, k);
        tx.oncomplete = () => res();
        tx.onerror = () => rej(tx.error);
      });
    }
  };

  async function ensurePerm(h, mode) {
    if (!h) return false;
    const o = { mode };
    if (await h.queryPermission(o) === 'granted') return true;
    try { return (await h.requestPermission(o)) === 'granted'; }
    catch (e) { return false; }
  }

  async function readText(dir, name) {
    try {
      const fh = await dir.getFileHandle(name);
      return await (await fh.getFile()).text();
    } catch (e) {
      if (e.name === 'NotFoundError') return null;
      throw e;
    }
  }

  async function writeText(dir, name, text) {
    const fh = await dir.getFileHandle(name, { create: true });
    const w = await fh.createWritable();
    await w.write(text);
    await w.close();
  }

  async function appendLine(dir, name, line) {
    const fh = await dir.getFileHandle(name, { create: true });
    const size = (await fh.getFile()).size;
    const w = await fh.createWritable({ keepExistingData: true });
    await w.seek(size);
    await w.write(line + '\n');
    await w.close();
  }

  /* ================= APPLICATION STATE ================= */
  const S = {
    user: null,
    role: localStorage.getItem('ssRole') || 'IE',
    localMode: false,
    dataDir: null,
    dbHandle: null,
    dbFileObj: null,
    dbName: '',
    conso: { rows: [], byStyle: {}, styleCount: 0 },
    importedStyles: {},    // styleKey -> { style, ops: [...] }
    newStylesSet: null,    // Set of styleKeys from "New Styles" sheet (DB1/DB2)
    newStylesMeta: {},     // styleKey -> { style, dataSource, opCount, firstDate, lines, qty }
    onlyNewStyles: localStorage.getItem('ssOnlyNew') !== 'N',
    additions: [],         // manual IE library additions
    coreLib: { map: {}, list: [], stats: { totalRows: 0, uniqueCodesInDb: 0, dbCoreCount: 0, manualNewCount: 0, manualOverrideCount: 0, totalCoreCount: 0 } },
    sp: { styles: {}, loads: [], lineUnit: {} },
    dailyHistory: { days: {}, frozenDays: 0, totalDays: 0 },
    lineMap: {},           // line -> PU (from Linemapping.xlsx or Master Plan Unit)
    savedStyles: {},       // styleKey -> saved style record
    kaizenMap: {},         // cleanGxCode -> latest approved Kaizen { kpNo, pu, projectName, kaizenDate, convertSamDate, dueForSam, samBefore, samAfter, isCombined, opCodes }
    reviews: {},           // styleKey -> Main PU cross-check review request
    acts: [],              // activity log entries
    wkS: C.weekStart(C.todaySerial()),
    inclBase: localStorage.getItem('ssBase') !== 'N',
    tab: 'check',
    pu: '',
    myLines: null,
    sel: null,             // selected styleKey
    draft: null,           // { styleKey, rows: [...] }
    opsFilter: 'ALL',      // ALL | LIB | NEED | SAVED
    opsDept: '',
    opsSearch: '',
    bulkPct: 5,
    libLimit: 200,
    detLimit: 250
  };

  const VBA_SNIPPET = `' Import the full module file: sam-saving/SamSavingVBA.bas
' into SAM Saving Template.xlsm (Alt+F11 -> File -> Import File)
'
' Macros included in SamSavingVBA.bas:
'   1. Step1_GetPlan            -> Pulls V_PlanDaily (192.168.46.243 / CAPS_CMVN) into sheet "Plan"
'   2. Step2_CheckDB_NewStyles  -> Checks Plan styles in DB3 (MK026) -> DB1 (MK023) -> DB2 (Costing):
'                                  - DB3 = Already done saving
'                                  - DB1 & DB2 = Sent to "New Styles" + operations to "New Style Ops"
'                                  - None = Sent to "Missing Styles"
'   3. RunAll_PlanAndNewStyles  -> Runs Step 1 + Step 2 in one click!
'
' Note: Your existing GetDataConso2 macro & "Data Conso" sheet remain untouched
'       to power the Core Library (MK026 < Version A).`;

  /* ================= EXCEL & SHARED FOLDER IO ================= */
  async function readWbFromFile(file) {
    const buf = await file.arrayBuffer();
    return XLSX.read(buf, { type: 'array', cellDates: true });
  }

  function findSheetCI(wb, wanted) {
    const norm = s => C.K(s).replace(/\s+/g, ' ');
    return wb.SheetNames.find(n => norm(n) === norm(wanted)) || null;
  }

  async function loadCentralDb(file) {
    const wb = await readWbFromFile(file);
    const shName = findSheetCI(wb, 'Data Conso') || wb.SheetNames[0];
    const aoa = XLSX.utils.sheet_to_json(wb.Sheets[shName], { header: 1, raw: true, defval: null });
    S.conso = C.parseDataConso(aoa);
    S.dbName = file.name;

    // Auto-read "New Styles" sheet (DB1/DB2 styles needing saving)
    const nsName = findSheetCI(wb, 'New Styles');
    if (nsName) {
      const nsAoa = XLSX.utils.sheet_to_json(wb.Sheets[nsName], { header: 1, raw: true, defval: null });
      const parsedNs = C.parseNewStylesSheet(nsAoa);
      S.newStylesSet = parsedNs.set.size ? parsedNs.set : null;
      S.newStylesMeta = parsedNs.meta;
    } else {
      S.newStylesSet = null;
      S.newStylesMeta = {};
    }

    // Auto-read "New Style Ops" sheet (operations of DB1/DB2 styles pulled by VBA)
    const nsoName = findSheetCI(wb, 'New Style Ops');
    if (nsoName) {
      try {
        const nsoAoa = XLSX.utils.sheet_to_json(wb.Sheets[nsoName], { header: 1, raw: true, defval: null });
        const imp = C.parseStyleImportRows(nsoAoa, '');
        Object.assign(S.importedStyles, imp);
      } catch (e) { console.warn('New Style Ops parse skipped:', e.message); }
    }

    // Auto-read "Plan" sheet if present in SAM Saving Template.xlsm
    const planName = findSheetCI(wb, 'Plan');
    if (planName) {
      try {
        const planAoa = XLSX.utils.sheet_to_json(wb.Sheets[planName], { header: 1, raw: true, defval: null });
        const plan = C.parseMasterPlanRows(planAoa);
        const res = C.updateStylePlan(S.sp, plan, new Date().toISOString(), { file: file.name + ' (Plan)', by: S.user ? S.user.name : '' });
        S.sp = res.sp;
        await saveDailyHistory(plan.daily);
        if (plan.start && !getWeekStyles('').length) {
          S.wkS = C.weekStart(plan.start);
        }
      } catch (e) { console.warn('Plan sheet parse skipped:', e.message); }
    }

    // Ensure any New Styles with dates are in S.sp even if Plan sheet wasn't loaded
    if (S.newStylesSet && S.newStylesSet.size) {
      for (const [sk, m] of Object.entries(S.newStylesMeta)) {
        if (!S.sp.styles[sk]) {
          S.sp.styles[sk] = {
            style: m.style,
            firstDate: m.firstDate ?? C.todaySerial(),
            firstLines: m.lines && m.lines.length ? m.lines : ['—'],
            otherLines: [],
            baseline: false,
            customer: '',
            qty: m.qty || 0,
            sewSam: null
          };
        }
      }
    }

    // Auto-read "IE Saved Library" sheet (Option C archive inside SAM Saving Template.xlsm)
    // and merge cleanly with live shared-folder additions (newest Saved Date wins, no duplicates)
    const ieLibName = findSheetCI(wb, 'IE Saved Library');
    if (ieLibName) {
      try {
        const ieAoa = XLSX.utils.sheet_to_json(wb.Sheets[ieLibName], { header: 1, raw: true, defval: null });
        const h = C.findHeader(ieAoa, ['GXCODE', 'MK026 SAM'], 5) || C.findHeader(ieAoa, ['GXCODE'], 5);
        if (h) {
          const cDept = h.col['DEPARTMENT'] ?? 0;
          const cCode = h.col['GXCODE'];
          const cName = h.col['OPN NAME'] ?? 2;
          const cMach = h.col['MACHINE'] ?? 3;
          const cType = h.col['TYPE'] ?? 4;
          const cVerA = h.col['VERSION A SAM'] ?? 5;
          const cMk = h.col['MK026 SAM'] ?? 6;
          const cDate = h.col['SAVED DATE'] ?? 9;
          const cBy = h.col['SAVED BY'] ?? 10;
          const cStyle = h.col['SOURCE STYLE'] ?? 11;
          const cRem = h.col['REMARK'] ?? 12;
          const byKey = new Map(S.additions.map(a => [C.cleanGxCode(a.codeKey || a.code), a]));
          for (let i = h.row + 1; i < ieAoa.length; i++) {
            const r = ieAoa[i] || [];
            const codeRaw = String(r[cCode] ?? '').trim();
            const ck = C.cleanGxCode(codeRaw);
            const verA = C.round4(C.num(r[cVerA]));
            const mk = C.round4(C.num(r[cMk]));
            if (!ck || verA === null || mk === null || !(mk < verA - 1e-9)) continue;
            const effSerial = C.toSerial(r[cDate]);
            const savedDate = effSerial !== null ? C.fmtIsoDate(effSerial) : String(r[cDate] ?? '').trim();
            const rec = {
              code: codeRaw, codeKey: ck,
              dept: String(r[cDept] ?? '').trim(),
              opName: String(r[cName] ?? '').trim(),
              machine: String(r[cMach] ?? '').trim(),
              type: String(r[cType] ?? '').trim(),
              verA, mk, effSerial, effDate: savedDate, savedDate,
              savedBy: String(r[cBy] ?? '').trim(),
              sourceStyle: String(r[cStyle] ?? '').trim(),
              remark: String(r[cRem] ?? '').trim(),
              source: 'IE Saving'
            };
            const prev = byKey.get(ck);
            const dNew = effSerial ?? -1;
            const dPrev = prev ? (C.toSerial(prev.savedDate || prev.effDate) ?? -1) : -2;
            if (!prev || dNew > dPrev || (dNew === dPrev && mk < (C.num(prev.mk) ?? 999))) {
              byKey.set(ck, rec);
            }
          }
          S.additions = [...byKey.values()];
        }
      } catch (e) { console.warn('IE Saved Library parse skipped:', e.message); }
    }

    rebuildLibrary();
    const extra = S.newStylesSet ? `, ${S.newStylesSet.size} New Styles (DB1/DB2)` : '';
    toast(t('dbLoaded', S.conso.styleCount, S.coreLib.stats.totalCoreCount) + extra, 'ok');
  }

  function buildStyleInfoMap() {
    const info = {};
    const add = (skRaw, customer, puList) => {
      const sk = C.K(skRaw);
      if (!sk) return;
      if (!info[sk]) info[sk] = { customer: '', pu: '', pus: [] };
      const cust = String(customer || '').trim();
      if (cust && !info[sk].customer) info[sk].customer = cust;
      const set = new Set(info[sk].pus);
      for (const p of (puList || [])) {
        const np = C.normalizePU(p);
        if (np && np !== 'ALL') set.add(np);
      }
      info[sk].pus = [...set];
      info[sk].pu = info[sk].pus[0] || '';
    };
    for (const [sk, r] of Object.entries((S.sp && S.sp.styles) || {})) {
      add(sk, r.customer, pusOfStyle(r));
    }
    for (const dayMap of Object.values((S.dailyHistory && S.dailyHistory.days) || {})) {
      for (const rec of Object.values(dayMap || {})) {
        add(rec.sk || rec.style, rec.customer, rec.pu ? [rec.pu] : []);
      }
    }
    for (const [sk, rec] of Object.entries(S.savedStyles || {})) {
      add(sk, rec.customer, rec.pus || (rec.pu ? [rec.pu] : []));
    }
    for (const [sk, rev] of Object.entries(S.reviews || {})) {
      add(sk, rev.customer, rev.fromPu ? [rev.fromPu] : []);
    }
    return info;
  }

  function rebuildLibrary() {
    S.coreLib = C.buildCoreLibrary(S.conso, S.additions, buildStyleInfoMap());
    $('libBadge').textContent = S.coreLib.stats.totalCoreCount;
  }

  async function getSubDir(name) {
    const root = await S.dataDir.getDirectoryHandle('sam_saving', { create: true });
    return name ? await root.getDirectoryHandle(name, { create: true }) : root;
  }

  async function saveDailyHistory(dailyRows) {
    if (!dailyRows || !dailyRows.length) return;
    S.dailyHistory = C.mergeDailyPlanHistory(S.dailyHistory, dailyRows, C.todaySerial(), S.lineMap);
    if (S.localMode || !S.dataDir) {
      try { localStorage.setItem('ss_local_daily_hist', JSON.stringify(S.dailyHistory)); } catch (e) {}
      return;
    }
    try {
      const ssDir = await getSubDir('');
      await writeText(ssDir, 'plan_daily_history.json', JSON.stringify(S.dailyHistory));
    } catch (e) { console.warn('plan_daily_history write failed', e); }
  }

  function indexKaizenItems(items) {
    const map = {};
    const todayIso = C.fmtIsoDate(C.todaySerial());
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    function add6MonthsIso(iso) {
      const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (!m) return '';
      const y = Number(m[1]), mo = Number(m[2]) - 1 + 6, dy = Number(m[3]);
      const ny = y + Math.floor(mo / 12), nmo = mo % 12;
      const maxD = new Date(Date.UTC(ny, nmo + 1, 0)).getUTCDate();
      return ny + '-' + String(nmo + 1).padStart(2, '0') + '-' + String(Math.min(dy, maxD)).padStart(2, '0');
    }
    function fmtMmmYy(iso) {
      const m = String(iso || '').match(/^(\d{4})-(\d{2})/);
      return m ? (MONTHS[Number(m[2]) - 1] + '-' + m[1].slice(2)) : '';
    }
    (items || []).forEach(it => {
      if (!it || it.status !== 'APPROVED') return;
      let samA = C.num(it.samAfter);
      if ((samA === null || samA <= 0) && Array.isArray(it.gsdBlocks)) {
        let sumA = 0;
        it.gsdBlocks.forEach(b => (b.after || []).forEach(r => { sumA += C.num(r.sam) || 0; }));
        if (sumA > 0) samA = C.round4(sumA);
      }
      if (samA === null || samA <= 0) return;
      const rawCodes = (it.operations || []).map(o => C.cleanGxCode(o.code)).filter(Boolean);
      const opCodes = [...new Set(rawCodes)];
      if (!opCodes.length) return;
      const kDate = String(it.kaizenDate || '').slice(0, 10);
      const convDate = add6MonthsIso(kDate);
      const entry = {
        id: it.id,
        kpNo: it.kpNo || it.id,
        pu: it.pu || '',
        projectName: it.projectName || '',
        kaizenDate: kDate,
        convertSamDate: convDate,
        convertSamLabel: fmtMmmYy(convDate),
        dueForSam: !!(convDate && convDate <= todayIso),
        samBefore: C.round4(C.num(it.samBefore)),
        samAfter: C.round4(samA),
        isCombined: opCodes.length > 1 || /combine/i.test(it.kaizenType || '') || /combine/i.test(it.projectName || ''),
        opCodes
      };
      opCodes.forEach(ck => {
        const prev = map[ck];
        if (!prev || entry.kaizenDate > prev.kaizenDate || (entry.kaizenDate === prev.kaizenDate && entry.samAfter < prev.samAfter)) {
          map[ck] = entry;
        }
      });
    });
    S.kaizenMap = map;
  }

  async function loadSharedData() {
    if (S.localMode || !S.dataDir) {
      try {
        S.additions = JSON.parse(localStorage.getItem('ss_local_additions') || '[]');
        S.savedStyles = JSON.parse(localStorage.getItem('ss_local_saved') || '{}');
        S.reviews = JSON.parse(localStorage.getItem('ss_local_reviews') || '{}');
        S.acts = JSON.parse(localStorage.getItem('ss_local_acts') || '[]');
        S.dailyHistory = JSON.parse(localStorage.getItem('ss_local_daily_hist') || '{"days":{},"frozenDays":0,"totalDays":0}');
        indexKaizenItems(JSON.parse(localStorage.getItem('kz_items_v1') || '[]'));
      } catch (e) {}
      rebuildLibrary();
      return;
    }

    const ssDir = await getSubDir('');

    // 0. Frozen + current daily plan history (for Monthly Dashboard)
    const dhTxt = await readText(ssDir, 'plan_daily_history.json');
    if (dhTxt) {
      try {
        S.dailyHistory = JSON.parse(dhTxt);
        if (!S.dailyHistory.days) S.dailyHistory.days = {};
      } catch (e) { S.dailyHistory = { days: {}, frozenDays: 0, totalDays: 0 }; }
    }

    // 1. Style plan: prefer sam_saving/style_plan.json, fallback to Layout Check's data/style_plan.json
    let spTxt = await readText(ssDir, 'style_plan.json');
    if (!spTxt) spTxt = await readText(S.dataDir, 'style_plan.json');
    if (spTxt) {
      try {
        S.sp = JSON.parse(spTxt);
        if (!S.sp.styles) S.sp.styles = {};
        if (!S.sp.loads) S.sp.loads = [];
        if (!S.sp.lineUnit) S.sp.lineUnit = {};
      } catch (e) { console.warn('bad style_plan.json', e); }
    }

    // 2. Linemapping.xlsx (if present in shared data folder)
    try {
      const lmFh = await S.dataDir.getFileHandle('Linemapping.xlsx');
      const lmWb = await readWbFromFile(await lmFh.getFile());
      const rows = XLSX.utils.sheet_to_json(lmWb.Sheets[lmWb.SheetNames[0]], { header: 1, raw: true, defval: null });
      const h = C.findHeader(rows, ['LINE', 'PU']) || C.findHeader(rows, ['LINE', 'UNIT']);
      if (h) {
        const cL = h.col['LINE'], cP = h.col['PU'] ?? h.col['UNIT'];
        for (let i = h.row + 1; i < rows.length; i++) {
          const ln = C.K(rows[i][cL]), pu = String(rows[i][cP] ?? '').trim();
          if (ln && pu) S.lineMap[ln] = pu;
        }
      }
    } catch (e) { /* optional */ }

    // Helper: 16x parallel + persistent IndexedDB folder cache (verified by lastModified + size, deleted files pruned)
    const readDirCached = async (dir, cacheKey, ext, parseFn) => {
      if (!dir) return [];
      const handles = [], CONC = 16;
      for await (const [fn, h] of dir.entries()) {
        if (h.kind === 'file' && fn.toLowerCase().endsWith(ext)) handles.push(h);
      }
      const ck = (ext === '.jsonl' ? 'jlc1|' : 'jc1|') + (S.dataDir ? S.dataDir.name : '') + '|' + cacheKey;
      if (!handles.length) { idb.set(ck, {}).catch(() => {}); return []; }
      let cache = null;
      try { cache = await idb.get(ck); } catch (e) { cache = null; }
      if (!cache || typeof cache !== 'object') cache = {};
      const out = [], next = {};
      let idx = 0, dirty = false;
      const worker = async () => {
        while (idx < handles.length) {
          const fh = handles[idx++], fn = fh.name;
          try {
            const f = await fh.getFile(), c = cache[fn];
            if (c && c.lm === f.lastModified && c.sz === f.size) {
              next[fn] = c;
              if (c.o !== null) out.push(c.o);
            } else {
              const obj = parseFn(await f.text(), fn);
              next[fn] = { lm: f.lastModified, sz: f.size, o: obj }; dirty = true;
              if (obj !== null) out.push(obj);
            }
          } catch (e) {
            console.warn('bad file', cacheKey, fn);
            next[fn] = { lm: 0, sz: -1, o: null }; dirty = true;
          }
        }
      };
      const ws = []; for (let k = 0; k < Math.min(CONC, handles.length); k++) ws.push(worker());
      await Promise.all(ws);
      if (dirty || Object.keys(next).length !== Object.keys(cache).length) {
        idb.set(ck, next).catch(() => {});
      }
      return out;
    };
    const parseJsonSafe = txt => JSON.parse(txt);
    const parseJsonlSafe = txt => {
      const arr = [];
      txt.split(/\r?\n/).forEach(line => {
        if (line.trim()) { try { arr.push(JSON.parse(line)); } catch (e) {} }
      });
      return arr;
    };

    // 3-7. Read additions, styles, reviews, activity, and kaizen/items in parallel (with IndexedDB cache)
    const [legacyAddTxt, addDir, stDir, revDir, actDir, kzItemsDir] = await Promise.all([
      readText(ssDir, 'library_additions.json'),
      getSubDir('additions'),
      getSubDir('styles'),
      getSubDir('reviews'),
      getSubDir('activity'),
      S.dataDir.getDirectoryHandle('kaizen').then(d => d.getDirectoryHandle('items')).catch(() => null)
    ]);
    const [addFiles, stFiles, revFiles, actChunks, kzItems] = await Promise.all([
      readDirCached(addDir, 'sam_saving/additions', '.json', parseJsonSafe),
      readDirCached(stDir, 'sam_saving/styles', '.json', parseJsonSafe),
      readDirCached(revDir, 'sam_saving/reviews', '.json', parseJsonSafe),
      readDirCached(actDir, 'sam_saving/activity', '.jsonl', parseJsonlSafe),
      readDirCached(kzItemsDir, 'kaizen/items', '.json', parseJsonSafe)
    ]);

    // 3. Manual library additions (per-style files in additions/ for zero-overwrite multi-user safety + legacy fallback)
    const addMap = new Map();
    const mergeAdds = arr => {
      if (!Array.isArray(arr)) return;
      for (const a of arr) {
        if (!a) continue;
        const ck = C.cleanGxCode(a.codeKey || a.code);
        if (!ck) continue;
        const prev = addMap.get(ck);
        const dNew = C.toSerial(a.savedDate || a.effDate) ?? -1;
        const dPrev = prev ? (C.toSerial(prev.savedDate || prev.effDate) ?? -1) : -2;
        if (!prev || dNew > dPrev || (dNew === dPrev && (C.num(a.mk) ?? 999) < (C.num(prev.mk) ?? 999))) {
          addMap.set(ck, a);
        }
      }
    };
    if (legacyAddTxt) { try { mergeAdds(JSON.parse(legacyAddTxt)); } catch (e) {} }
    for (const arr of addFiles) mergeAdds(arr);
    S.additions = [...addMap.values()];

    // 4. Saved style records
    S.savedStyles = {};
    for (const obj of stFiles) {
      if (obj && obj.styleKey) {
        S.savedStyles[obj.styleKey] = obj;
        if (obj.importedOps && obj.importedOps.length) {
          S.importedStyles[obj.styleKey] = { style: obj.style, ops: obj.importedOps };
        }
      }
    }

    // 5. Main PU Cross-Check Reviews
    S.reviews = {};
    for (const obj of revFiles) {
      if (obj && obj.styleKey) S.reviews[obj.styleKey] = obj;
    }

    // 6. Activity logs
    S.acts = [];
    for (const chunk of actChunks) {
      if (Array.isArray(chunk)) for (const item of chunk) S.acts.push(item);
    }
    S.acts.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));

    // 7. Approved Kaizens from shared data/kaizen/items/*.json (read-only lookup)
    if (kzItemsDir) indexKaizenItems(kzItems);
    else S.kaizenMap = {};

    rebuildLibrary();
  }

  const revSig = r => r ? [r.status, r.sentAt, r.reviewedAt].join('|') : '';
  // false = the proposal was changed by somebody else after this screen was loaded: nothing is written, the newest version is shown
  async function writeReview(styleKey, revObj) {
    if (S.localMode || !S.dataDir) {
      S.reviews[styleKey] = revObj;
      try { localStorage.setItem('ss_local_reviews', JSON.stringify(S.reviews)); } catch (e) {}
      return true;
    }
    const revDir = await getSubDir('reviews');
    const safeFn = styleKey.replace(/[^A-Za-z0-9._-]/g, '_') + '.json';
    const txt = await readText(revDir, safeFn), disk = txt ? JSON.parse(txt) : null;
    if (disk && revSig(disk) !== revSig(S.reviews[styleKey])) {
      S.reviews[styleKey] = disk;
      toast(t('revChanged', disk.style, disk.status, disk.status === 'PENDING' ? disk.sentBy : disk.reviewedBy), 'warn');
      updateReviewBadge(); renderReviews(); if (S.sel === styleKey) renderWork();
      return false;
    }
    await writeText(revDir, safeFn, JSON.stringify(revObj, null, 2));
    S.reviews[styleKey] = revObj;
    return true;
  }

  function isUserMainPuFor(targetPu, ownerGroup) {
    if (!S.user) return false;
    const uPu = String(S.user.pu || '').trim().toUpperCase();
    if (!uPu || uPu === 'ALL') return true;
    const tPu = String(targetPu || '').trim().toUpperCase();
    if (tPu && uPu === tPu) return true;
    // Group match: PU1 / PU2 (Sport & Intimate) / PU3
    const grp = String(ownerGroup || '').trim().toUpperCase() ||
      (/\bPU\s*1\b|^PU1/.test(tPu) ? 'PU1' : /\bPU\s*2\b|^PU2/.test(tPu) ? 'PU2' : /\bPU\s*3\b|^PU3/.test(tPu) ? 'PU3' : '');
    if (grp === 'PU1' && /\bPU\s*1\b|^PU1/.test(uPu)) return true;
    if (grp === 'PU2' && /\bPU\s*2\b|^PU2/.test(uPu)) return true;
    if (grp === 'PU3' && /\bPU\s*3\b|^PU3/.test(uPu)) return true;
    return false;
  }

  function isStyleLockedByReview(sk) {
    const rec = getStyleRec(sk);
    if (!rec) return { locked: false, isMainPuUser: false, rule: { required: false, suggestedTargets: [], defaultTarget: '' }, rev: null, stylePu: '' };
    const pus = pusOfStyle(rec);
    const stylePu = pus[0] || '';
    const rule = C.checkCrossPuRule(stylePu, rec.customer || '', allPUs());
    const rev = S.reviews[sk] || null;
    const isApproved = !!(rev && rev.status === 'APPROVED');
    const isPending = !!(rev && rev.status === 'PENDING');
    const targetForCheck = (rev && rev.targetPu) || rule.defaultTarget || '';
    const isMainPuUser = (rule.required || isPending) ? isUserMainPuFor(targetForCheck, rule.ownerGroup) : false;
    const locked = !isMainPuUser && ((rule.required && !isApproved) || isPending);
    return { locked, isMainPuUser, rule, rev, stylePu };
  }

  async function logActivity(action, style, detail) {
    const entry = {
      at: new Date().toISOString(),
      user: S.user ? S.user.name : '',
      role: S.user ? S.user.role : '',
      action,
      style: style || '',
      detail: detail || ''
    };
    S.acts.unshift(entry);
    if (S.localMode || !S.dataDir) {
      try { localStorage.setItem('ss_local_acts', JSON.stringify(S.acts.slice(0, 500))); } catch (e) {}
      return;
    }
    const actDir = await getSubDir('activity');
    const ym = entry.at.slice(0, 7);
    await appendLine(actDir, ym + '.jsonl', JSON.stringify(entry));
  }

  /* ================= HELPERS FOR PU, LINES, STYLE LIST ================= */
  function puOfLine(ln) {
    const k = C.K(ln);
    const raw = S.lineMap[k] || (S.sp.lineUnit && S.sp.lineUnit[k]) || 'ALL';
    return C.normalizePU(raw) || 'ALL';
  }

  function pusOfStyle(rec) {
    if (!rec) return ['ALL'];
    const set = new Set();
    (rec.firstLines || []).forEach(l => set.add(puOfLine(l)));
    if (!set.size && Array.isArray(rec.pus) && rec.pus.length) {
      rec.pus.forEach(p => { const n = C.normalizePU(p); if (n) set.add(n); });
    }
    return set.size ? [...set] : ['ALL'];
  }

  function getStyleRec(sk) {
    if (!sk) return null;
    if (S.sp && S.sp.styles && S.sp.styles[sk]) return S.sp.styles[sk];
    const saved = S.savedStyles && S.savedStyles[sk];
    const conso = S.conso && S.conso.byStyle && S.conso.byStyle[sk];
    const imp = S.importedStyles && S.importedStyles[sk];
    const rev = S.reviews && S.reviews[sk];
    const ns = S.newStylesMeta && S.newStylesMeta[sk];
    if (!saved && !conso && !imp && !rev && !ns) return null;
    const style = (saved && saved.style) || (conso && conso.style) || (imp && imp.style) || (rev && rev.style) || (ns && ns.style) || sk;
    const customer = (saved && saved.customer) || (rev && rev.customer) || C.inferCustomerFromStyle(style) || '';
    const pu = (saved && saved.pu) || (rev && rev.fromPu) || '';
    const pus = (saved && Array.isArray(saved.pus) && saved.pus.length) ? saved.pus : (pu ? [pu] : []);
    const firstDate = (rev && rev.firstDate) || null;
    const firstLines = (rev && rev.lines) ? String(rev.lines).split(',').map(x => x.trim()).filter(Boolean) : [];
    return {
      style,
      firstDate,
      firstLines,
      customer,
      qty: (rev && rev.qty) || 0,
      pus,
      fromConsoOnly: true
    };
  }

  function allPUs() {
    const set = new Set();
    Object.values(S.sp.styles || {}).forEach(r => pusOfStyle(r).forEach(p => set.add(p)));
    return [...set].sort();
  }

  function allLinesInPU(pu) {
    const set = new Set();
    Object.values(S.sp.styles || {}).forEach(r => {
      (r.firstLines || []).forEach(l => {
        if (!pu || puOfLine(l) === pu) set.add(l);
      });
    });
    return [...set].sort();
  }

  function getStyleOps(styleKey) {
    if (S.conso.byStyle[styleKey] && S.conso.byStyle[styleKey].ops.length) {
      return { source: 'Data Conso', ops: S.conso.byStyle[styleKey].ops };
    }
    if (S.importedStyles[styleKey] && S.importedStyles[styleKey].ops.length) {
      return { source: 'Imported', ops: S.importedStyles[styleKey].ops };
    }
    return { source: 'NONE', ops: [] };
  }

  function getStyleStatus(styleKey) {
    const rec = S.savedStyles[styleKey];
    if (rec && rec.savedAt && !rec.isDraft) return 'SAVED';
    if (rec && rec.isDraft) return 'DRAFT';
    const src = getStyleOps(styleKey);
    if (src.ops.length > 0 && src.ops.some(o => o.mk !== null && o.mk !== undefined)) return 'MK026';
    return src.ops.length > 0 ? 'READY' : 'NEED_LOAD';
  }

  function getWeekStyles(puFilter) {
    const wkE = S.wkS + 6;
    const out = [];
    const useNewFilter = S.onlyNewStyles && S.newStylesSet && S.newStylesSet.size > 0;
    for (const [sk, r] of Object.entries(S.sp.styles || {})) {
      if (useNewFilter && !S.newStylesSet.has(sk)) continue;
      const pus = pusOfStyle(r);
      if (puFilter && !pus.includes(puFilter)) continue;
      if (r.firstDate > wkE) continue;
      if (r.baseline && !S.inclBase) continue;
      const status = getStyleStatus(sk);
      const src = getStyleOps(sk);
      const nsMeta = S.newStylesMeta[sk] || null;
      let cmp = null;
      if (src.ops.length) {
        cmp = C.compareStyleWithLibrary(src.ops, S.coreLib.map, S.savedStyles[sk] || { style: r.style }, { customer: r.customer || '', pu: pus[0] || '', pus });
      }
      out.push({
        key: sk,
        style: r.style,
        firstDate: r.firstDate,
        firstLines: r.firstLines || [],
        pus,
        customer: r.customer || '',
        qty: r.qty || 0,
        dataSource: nsMeta ? nsMeta.dataSource : '',
        status,
        opsCount: src.ops.length,
        inLibCount: cmp ? cmp.summary.inLibCount : 0,
        stdRuleCount: cmp ? cmp.summary.stdRuleCount : 0,
        needSavingCount: cmp ? cmp.summary.needSavingCount : 0,
        totalVerA: cmp ? cmp.summary.totalVerA : null,
        totalFinal: cmp ? cmp.summary.totalFinal : null,
        totalSaving: cmp ? cmp.summary.totalSaving : 0,
        potentialSaving: cmp ? cmp.summary.potentialTotalSaving : 0,
        savingPct: cmp ? cmp.summary.savingPct : 0,
        savedBy: S.savedStyles[sk] ? S.savedStyles[sk].savedBy : '',
        savedAt: S.savedStyles[sk] ? S.savedStyles[sk].savedAt : ''
      });
    }
    return out.sort((a, b) => a.firstDate - b.firstDate || a.style.localeCompare(b.style));
  }

  /* ================= RENDERING ================= */
  function updateCostingBadge() {
    const rows = C.buildCostingStatusRows(S.sp.styles, S.newStylesMeta, S.savedStyles, sk => getStyleOps(sk).ops, pusOfStyle, C.todaySerial(), { stage: 'COSTING_ONLY' });
    const urg = rows.filter(r => r.daysRemain <= 3).length;
    const b = $('costBadge');
    if (b) {
      b.textContent = urg;
      b.hidden = urg === 0;
    }
  }

  function updateReviewBadge() {
    const pending = Object.values(S.reviews || {}).filter(r => r && r.status === 'PENDING').length;
    const b = $('revBadge');
    if (b) {
      b.textContent = pending;
      b.hidden = pending === 0;
    }
  }

  function renderAll() {
    $('wkText').textContent = C.weekText(S.wkS);
    const puBadge = S.user && S.user.pu && S.user.pu !== 'ALL' ? (' · ' + S.user.pu) : '';
    $('userChip').textContent = S.user ? (S.user.name + ' · ' + (S.user.role === 'Supervisor' ? t('roleSup') : t('roleIE')) + puBadge) : '';
    $('libBadge').textContent = S.coreLib.stats.totalCoreCount;
    updateCostingBadge();
    updateReviewBadge();
    populatePUSelectors();
    if (S.tab === 'check') { renderSidebar(); renderWork(); }
    else if (S.tab === 'library') renderLibrary();
    else if (S.tab === 'dashboard') renderDashboard();
    else if (S.tab === 'costing') renderCostingStatus();
    else if (S.tab === 'reviews') renderReviews();
    else if (S.tab === 'detail') renderStyleDetail();
    else if (S.tab === 'status') renderStatus();
    else if (S.tab === 'activity') renderActivity();
  }

  function populatePUSelectors() {
    const pus = allPUs();
    const fill = (sel, current, allowAll) => {
      if (!sel) return;
      const opts = (allowAll ? [`<option value="">${esc(t('allPU'))}</option>`] : [])
        .concat(pus.map(p => `<option value="${esc(p)}">${esc(p)}</option>`));
      sel.innerHTML = opts.join('');
      if (current && pus.includes(current)) sel.value = current;
      else if (!allowAll && pus.length) sel.value = pus[0];
      else sel.value = '';
    };
    fill($('pu'), S.pu, true);
    S.pu = $('pu').value;
    fill($('fPU'), $('fPU').value, true);
    fill($('dPU'), $('dPU').value, true);
    fill($('cPU'), $('cPU').value, true);
    fill($('rTargetPu'), $('rTargetPu') ? $('rTargetPu').value : '', true);
    fill($('detPU'), $('detPU').value, true);

    // Also sync Login & Settings PU selectors with real PUs from Plan/Linemapping
    const userPuList = [...new Set([...(pus || []), 'PU1', 'PU2 Intimate', 'PU2 Sport', 'PU3'].map(p => C.normalizePU(p)).filter(Boolean))];
    const curUserPu = C.normalizePU((S.user && S.user.pu) || localStorage.getItem('ssUserPu') || '') || userPuList[0] || 'PU1';
    [$('lgPu'), $('stPu')].forEach(sel => {
      if (!sel) return;
      sel.innerHTML = userPuList.map(p => `<option value="${esc(p)}">${esc(p)}</option>`).join('') +
        `<option value="ALL">${esc(t('allPU'))}</option>`;
      sel.value = (curUserPu === 'ALL' || userPuList.includes(curUserPu)) ? curUserPu : userPuList[0];
    });
  }

  function buildSidebarItem(sk, scopeLabel) {
    const r = getStyleRec(sk);
    if (!r) return null;
    const status = getStyleStatus(sk);
    const src = getStyleOps(sk);
    const nsMeta = S.newStylesMeta[sk] || null;
    const pus = pusOfStyle(r);
    const saved = S.savedStyles[sk];
    let totalSaving = (saved && saved.summary) ? (saved.summary.totalSaving || 0) : 0;
    if (!saved && status === 'MK026' && src.ops.length) {
      let va = 0, mk = 0;
      for (const o of src.ops) {
        if (o.verA !== null && o.verA !== undefined) {
          va += o.verA;
          mk += (o.mk !== null && o.mk !== undefined) ? o.mk : o.verA;
        }
      }
      totalSaving = C.round4(va - mk);
    }
    return {
      key: sk,
      style: r.style,
      firstDate: r.firstDate,
      firstLines: r.firstLines || [],
      pus,
      customer: r.customer || '',
      qty: r.qty || 0,
      dataSource: (nsMeta && nsMeta.dataSource) || (r.fromConsoOnly ? 'Data Conso' : ''),
      status,
      opsCount: src.ops.length,
      inLibCount: 0,
      totalSaving,
      potentialSaving: 0,
      scopeLabel: scopeLabel || (r.fromConsoOnly ? 'Data Conso' : 'Other week')
    };
  }

  function renderSidebar() {
    const list = getWeekStyles(S.pu);
    const lines = allLinesInPU(S.pu);
    const activeLines = S.myLines ? lines.filter(l => S.myLines.has(l)) : lines;
    $('btnLines').textContent = (!S.myLines || activeLines.length === lines.length) ? t('allLines') : activeLines.join(', ');

    const q = C.K($('stSearch').value);
    const sf = $('stFilter').value;
    const filtered = list.filter(it => {
      if (S.myLines && S.myLines.size && !it.firstLines.some(l => S.myLines.has(l))) return false;
      if (sf && it.status !== sf && !(sf === 'SAVED' && it.status === 'MK026')) return false;
      if (q && !C.K(it.style).includes(q) && !it.firstLines.some(l => C.K(l).includes(q))) return false;
      return true;
    });

    const seenKeys = new Set(filtered.map(it => it.key));
    const extras = [];

    // Pin currently opened style if it came from Style Detail / Status / another week / Data Conso
    if (S.sel && !seenKeys.has(S.sel)) {
      const pinned = buildSidebarItem(S.sel);
      if (pinned && (!q || C.K(pinned.style).includes(q))) {
        extras.push(pinned);
        seenKeys.add(S.sel);
      }
    }

    // Global style search: when user types >= 2 chars, also search all planned styles, savedStyles, and Data Conso
    if (q.length >= 2) {
      const MAX_EXTRA = 50;
      const addIfMatch = (sk, scopeLabel) => {
        if (extras.length >= MAX_EXTRA || seenKeys.has(sk)) return;
        const r = getStyleRec(sk);
        if (!r || !C.K(r.style).includes(q)) return;
        const it = buildSidebarItem(sk, scopeLabel);
        if (!it) return;
        if (sf && it.status !== sf && !(sf === 'SAVED' && it.status === 'MK026')) return;
        extras.push(it);
        seenKeys.add(sk);
      };
      for (const sk of Object.keys(S.sp.styles || {})) addIfMatch(sk, 'Other week');
      for (const sk of Object.keys(S.savedStyles || {})) addIfMatch(sk, 'Saved');
      for (const sk of Object.keys(S.conso.byStyle || {})) addIfMatch(sk, 'Data Conso');
      for (const sk of Object.keys(S.importedStyles || {})) addIfMatch(sk, 'Imported');
    }

    const nsTag = (S.onlyNewStyles && S.newStylesSet && S.newStylesSet.size) ? ` <span class="tag t-warn">${esc(t('newStylesBadge'))}</span>` : '';
    const totalShown = filtered.length + extras.length;
    $('listTitle').innerHTML = `${esc(t('styles'))} (${totalShown})${nsTag}`;
    if (!totalShown) {
      $('list').innerHTML = `<div class="muted small" style="padding:14px">${esc(t('noStyles'))}</div>`;
      return;
    }

    const renderItemHtml = (it) => {
      const srcOps = getStyleOps(it.key).ops || [];
      const kzCount = srcOps.filter(o => S.kaizenMap[C.cleanGxCode(o.code || o.gxCode)]).length;
      const kzPill = kzCount ? ` <span class="tag t-ok">🌱 ${kzCount} KZ</span>` : '';
      const badge = it.status === 'SAVED'
        ? `<span class="tag t-ok">${esc(t('stSaved'))}</span>`
        : it.status === 'DRAFT'
          ? `<span class="tag t-warn">📝 ${esc(t('stDraft'))}</span>`
          : it.status === 'MK026'
            ? `<span class="tag t-info">MK026</span>`
            : it.status === 'READY'
              ? `<span class="tag t-info">${it.inLibCount ? (it.inLibCount + '/' + it.opsCount + ' Lib') : (it.opsCount + ' ops')}</span>`
              : `<span class="tag t-warn">${esc(t('stNeedLoad'))}</span>`;
      const scopeTag = it.scopeLabel ? ` <span class="tag" style="font-size:10px">${esc(it.scopeLabel)}</span>` : '';
      const srcTag = it.dataSource && it.dataSource !== it.scopeLabel ? `<span class="small muted"> · ${esc(it.dataSource)}</span>` : '';
      const savTxt = (it.status === 'SAVED' || it.status === 'DRAFT' || it.status === 'MK026') && it.totalSaving > 0
        ? `<span class="tag ${it.status === 'DRAFT' ? 't-warn' : 't-ok'}">-${fmtN(it.totalSaving, 3)}</span>`
        : (it.potentialSaving > 0 ? `<span class="muted small">pot. -${fmtN(it.potentialSaving, 3)}</span>` : '');
      const dateStr = it.firstDate ? C.fmtDate(it.firstDate) : (it.customer || '—');
      const lineStr = it.firstLines && it.firstLines.length ? ' · ' + it.firstLines.join(', ') : '';
      return `<div class="item${S.sel === it.key ? ' on' : ''}" data-sk="${esc(it.key)}">
        <div class="row" style="justify-content:space-between"><span class="st">${esc(it.style)}</span><span>${badge}${scopeTag}${kzPill}</span></div>
        <div class="row small muted" style="justify-content:space-between;margin-top:3px">
          <span>${esc(dateStr)}${esc(lineStr)}${srcTag}</span>
          ${savTxt}
        </div>
      </div>`;
    };

    let html = filtered.map(renderItemHtml).join('');
    if (extras.length) {
      if (filtered.length) {
        html += `<div class="small muted" style="padding:6px 10px;background:var(--bg);border-top:1px solid var(--line);border-bottom:1px solid var(--line);font-weight:600">All Styles / Data Conso (${extras.length})</div>`;
      }
      html += extras.map(renderItemHtml).join('');
    }
    $('list').innerHTML = html;

    $('list').querySelectorAll('.item').forEach(el => {
      el.onclick = () => selectStyle(el.dataset.sk);
    });
  }

  function selectStyle(sk) {
    S.sel = sk;
    const src = getStyleOps(sk);
    if (src.ops.length) {
      const rev = S.reviews[sk];
      const recObj = getStyleRec(sk);
      const saved = S.savedStyles[sk] || null;
      const pus = recObj ? pusOfStyle(recObj) : [];
      const styleCtx = { customer: (recObj && recObj.customer) || (rev && rev.customer) || '', pu: pus[0] || '', pus };
      const seedSaved = saved || (rev && rev.rows ? { style: recObj ? recObj.style : '', ops: rev.rows } : (recObj ? { style: recObj.style } : null));
      const cmp = C.compareStyleWithLibrary(src.ops, S.coreLib.map, seedSaved, styleCtx);
      const srcRowsForPct = (saved && saved.ops) || (rev && rev.rows) || null;
      if (srcRowsForPct) {
        const pctByKey = new Map(srcRowsForPct.map(x => [(x.opNo || '') + '|' + C.cleanGxCode(x.codeKey || x.code), x]));
        cmp.rows.forEach(r => {
          const hit = pctByKey.get((r.opNo || '') + '|' + C.cleanGxCode(r.codeKey || r.code));
          if (hit && hit.presetPct) r.presetPct = hit.presetPct;
        });
      } else if (src.ops.some(o => o.mk !== null && o.mk !== undefined)) {
        // Style already has MK026 saved SAM in Data Conso — prefill Actual Saved so user can inspect the exact saving
        cmp.rows.forEach(r => {
          if (r.dbMk !== null && r.dbMk !== undefined) {
            r.newSam = r.dbMk;
            r.action = 'MK026';
          }
        });
      }
      S.draft = { styleKey: sk, rows: cmp.rows, dirty: false, loadedStamp: (saved && (saved.savedAt || saved.draftAt)) || '' };
    } else {
      S.draft = null;
    }
    renderSidebar();
    renderWork();
  }

  function openStyleInCheck(sk) {
    if (!sk) return;
    switchTab('check');
    selectStyle(sk);
    const work = $('work');
    if (work) work.scrollTop = 0;
  }

  function calcSmallFinal(r) {
    const bigOrig = r.verA;
    const smallOrig = (r.smallSam !== null && r.smallSam !== undefined) ? r.smallSam : null;
    if (smallOrig === null) return r.newSam !== null ? r.newSam : bigOrig;
    if (r.newSam === null || r.newSam === undefined) return smallOrig;
    if (bigOrig !== null && bigOrig > 0) return C.round4(smallOrig * (r.newSam / bigOrig));
    return r.newSam;
  }

  function hasSmallDiffRow(r) {
    return r && r.smallSam !== null && r.smallSam !== undefined && r.verA !== null && r.verA !== undefined && Math.abs(r.smallSam - r.verA) > 1e-6;
  }

  function computeDraftSummary(rows) {
    let totalVerA = 0, totalFinal = 0, totalSmallVerA = 0, totalSmallFinal = 0, smallDiffOps = 0;
    let inLib = 0, stdRule = 0, kaizen = 0, need = 0, applied = 0, manual = 0;
    for (const r of rows) {
      if (S.kaizenMap[C.cleanGxCode(r.code)]) kaizen++;
      if (r.hasLibProposal) inLib++;
      else {
        need++;
        if (r.stdRule) stdRule++;
      }
      if (r.verA !== null) totalVerA += r.verA;
      const eff = r.newSam !== null ? r.newSam : r.verA;
      if (eff !== null) totalFinal += eff;
      const sOrig = (r.smallSam !== null && r.smallSam !== undefined) ? r.smallSam : r.verA;
      if (sOrig !== null) totalSmallVerA += sOrig;
      const sEff = calcSmallFinal(r);
      if (sEff !== null) totalSmallFinal += sEff;
      if (hasSmallDiffRow(r)) smallDiffOps++;
      if (r.action === 'APPLY_LIB') applied++;
      if ((r.action === 'MANUAL_SAVING' || r.action === 'STD_RULE' || r.action === 'PCT_DEDUCT' || r.action === 'KAIZEN' || r.action === 'MK026') && r.newSam !== null && r.verA !== null && r.newSam < r.verA - 1e-9) manual++;
    }
    totalVerA = C.round4(totalVerA);
    totalFinal = C.round4(totalFinal);
    totalSmallVerA = C.round4(totalSmallVerA);
    totalSmallFinal = C.round4(totalSmallFinal);
    const totalSaving = C.round4(totalVerA - totalFinal);
    const totalSmallSaving = C.round4(totalSmallVerA - totalSmallFinal);
    const savingPct = totalVerA > 0 ? C.round4((totalSaving / totalVerA) * 100) : 0;
    const hasSmallDiff = smallDiffOps > 0 || Math.abs(totalSmallVerA - totalVerA) > 1e-6;
    return {
      totalOps: rows.length, totalVerA, totalFinal, totalSaving, savingPct,
      totalSmallVerA, totalSmallFinal, totalSmallSaving, smallDiffOps, hasSmallDiff,
      inLib, stdRule, kaizen, need, applied, manual
    };
  }

  function renderKpisHtml(sum) {
    const sOrigSub = sum.hasSmallDiff ? `<div class="small" style="color:var(--info);margin-top:2px">Small: <b>${fmtN(sum.totalSmallVerA, 3)}</b> (${sum.smallDiffOps} op diff)</div>` : '';
    const sFinSub = sum.hasSmallDiff ? `<div class="small" style="color:var(--info);margin-top:2px">Small: <b>${fmtN(sum.totalSmallFinal, 3)}</b></div>` : '';
    const sSavSub = sum.hasSmallDiff ? `<div class="small" style="color:var(--ok);margin-top:2px">Small: <b>${sum.totalSmallSaving > 0 ? '-' : ''}${fmtN(sum.totalSmallSaving, 3)}</b></div>` : '';
    return `
      <div class="kpi"><div class="muted small">${esc(t('kpiVerA'))}${sum.hasSmallDiff ? ' (Big)' : ''}</div><div class="big">${fmtN(sum.totalVerA, 3)}</div>${sOrigSub}</div>
      <div class="kpi"><div class="muted small">${esc(t('kpiFinal'))}${sum.hasSmallDiff ? ' (Big)' : ''}</div><div class="big">${fmtN(sum.totalFinal, 3)}</div>${sFinSub}</div>
      <div class="kpi"><div class="muted small">${esc(t('kpiSaved'))}</div><div class="big" style="color:var(--ok)">${sum.totalSaving > 0 ? '-' : ''}${fmtN(sum.totalSaving, 3)} <span class="small">(${fmtPct(sum.savingPct)})</span></div>${sSavSub}</div>
      <div class="kpi"><div class="muted small">${esc(t('kpiInLib'))}</div><div class="big" style="color:var(--info)">${sum.inLib} / ${sum.totalOps}</div></div>
      <div class="kpi"><div class="muted small">${esc(t('kpiNeed'))}</div><div class="big" style="color:var(--warn)">${sum.need}</div></div>`;
  }

  function renderWork() {
    const work = $('work');
    const rec = getStyleRec(S.sel);
    if (!S.sel || !rec) {
      work.innerHTML = `<div class="card"><div class="muted">${esc(t('pickStyle'))}</div></div>`;
      return;
    }
    const saved = S.savedStyles[S.sel];
    const nsMeta = S.newStylesMeta[S.sel] || null;
    const src = getStyleOps(S.sel);
    const hasMk026 = !!(src.ops && src.ops.some(o => o.mk !== null && o.mk !== undefined));
    const statusPill = saved && saved.savedAt && !saved.isDraft
      ? `<span class="tag t-ok">${esc(t('stSaved'))} · ${esc(saved.savedBy)} (${esc(dtFmt(saved.savedAt))})</span>`
      : (saved && saved.isDraft
        ? `<span class="tag t-warn">📝 ${esc(t('stDraft'))} · ${esc(saved.draftBy || saved.savedBy)} (${esc(dtFmt(saved.draftAt || saved.savedAt))})</span>`
        : (hasMk026 ? `<span class="tag t-info">MK026 (Data Conso)</span>` : ''));

    let html = `<div class="card">
      <div class="row" style="justify-content:space-between">
        <div>
          <div class="title">${esc(rec.style)} ${nsMeta && nsMeta.dataSource ? `<span class="tag t-warn">${esc(nsMeta.dataSource)}</span>` : (rec.fromConsoOnly ? `<span class="tag">Data Conso</span>` : '')}</div>
          <div class="muted small">${esc(t('firstDateCol'))}: <b>${esc(rec.firstDate ? C.fmtDate(rec.firstDate) : '—')}</b> · ${esc(t('linesCol'))}: <b>${esc((rec.firstLines || []).join(', ') || '—')}</b>${rec.customer ? ' · ' + esc(rec.customer) : ''}${rec.qty ? ' · Qty ' + rec.qty.toLocaleString() : ''}</div>
        </div>
        <div class="row">
          ${statusPill}
          <button class="sm" id="btnCopyOneVba">${esc(t('copyStyleVba'))}</button>
          <button class="sm" id="btnShowVba">${esc(t('showVba'))}</button>
          <button class="sm" id="btnImpStyle">${esc(t('importStyle'))}</button>
        </div>
      </div>
    </div>`;

    if (!src.ops.length || !S.draft) {
      html += `<div class="card">
        <h3><span class="num">1</span>${esc(t('notInDbTitle'))}</h3>
        <div class="banner warn">${esc(t('notInDbDesc'))}</div>
        <div class="row">
          <button class="primary" id="btnCopyOneVba2">${esc(t('copyStyleVba'))}</button>
          <button id="btnShowVba2">${esc(t('showVba'))}</button>
          <button id="btnImpStyle2">${esc(t('importStyle'))}</button>
        </div>
      </div>`;
      work.innerHTML = html;
      bindWorkMissingButtons(rec.style);
      return;
    }

    const sum = computeDraftSummary(S.draft.rows);
    const depts = [...new Set(S.draft.rows.map(r => r.dept).filter(Boolean))].sort();

    html += `<div class="kpis" id="styleKpis">${renderKpisHtml(sum)}</div>`;

    html += `<div class="card">
      <h3><span class="num">2</span>${esc(t('tabCheck'))} <span class="muted small">(${esc(src.source)} · ${sum.totalOps} ops)</span></h3>
      <div class="row" style="margin-bottom:8px">
        <button class="primary sm" id="btnApplyAll">${esc(t('applyAll'))} (${sum.inLib})</button>
        <button class="sm" id="btnApplyStd" style="border-color:var(--warn);color:var(--warn)">${esc(t('applyStdRules'))} (${sum.stdRule})</button>
        ${sum.kaizen ? `<button class="sm" id="btnApplyKz" style="border-color:var(--ok);color:var(--ok);font-weight:600">${esc(t('applyKaizen'))} (${sum.kaizen})</button>` : ''}
        <span class="row" style="gap:4px">
          <select id="bulkPctSel" class="sm" style="padding:4px 6px">
            <option value="2"${S.bulkPct === 2 ? ' selected' : ''}>-2%</option>
            <option value="5"${S.bulkPct === 5 ? ' selected' : ''}>-5%</option>
            <option value="10"${S.bulkPct === 10 ? ' selected' : ''}>-10%</option>
            <option value="15"${S.bulkPct === 15 ? ' selected' : ''}>-15%</option>
            <option value="17"${S.bulkPct === 17 ? ' selected' : ''}>-17%</option>
            <option value="20"${S.bulkPct === 20 ? ' selected' : ''}>-20%</option>
            <option value="30"${S.bulkPct === 30 ? ' selected' : ''}>-30%</option>
          </select>
          <button class="sm" id="btnApplyPct">${esc(t('applyPctBtn'))}</button>
        </span>
        <button class="sm" id="btnResetDraft">${esc(t('clearDraft'))}</button>
      </div>
      <div class="row" style="margin-bottom:10px">
        <div class="pills">
          <button class="${S.opsFilter === 'ALL' ? 'on' : ''}" data-of="ALL">${esc(t('fOpsAll'))} (${sum.totalOps})</button>
          <button class="${S.opsFilter === 'LIB' ? 'on' : ''}" data-of="LIB">${esc(t('fOpsLib'))} (${sum.inLib})</button>
          ${sum.kaizen ? `<button class="${S.opsFilter === 'KZ' ? 'on' : ''}" data-of="KZ">${esc(t('fOpsKaizen'))} (${sum.kaizen})</button>` : ''}
          <button class="${S.opsFilter === 'NEED' ? 'on' : ''}" data-of="NEED">${esc(t('fOpsNeed'))} (${sum.need})</button>
          <button class="${S.opsFilter === 'SAVED' ? 'on' : ''}" data-of="SAVED">${esc(t('fOpsSaved'))}</button>
        </div>
        <select id="opsDeptSel" style="margin-left:auto">
          <option value="">${esc(t('allDepts'))}</option>
          ${depts.map(d => `<option value="${esc(d)}"${S.opsDept === d ? ' selected' : ''}>${esc(d)}</option>`).join('')}
        </select>
        <input id="opsSearchIn" value="${esc(S.opsSearch)}" placeholder="OPN Code / Opn / Machine…" size="18">
      </div>
      <div class="tablewrap" style="max-height:52vh">
        <table>
          <thead><tr>
            <th>${esc(t('opNo'))}</th>
            <th>${esc(t('gxCode'))}</th>
            <th>${esc(t('opName'))}</th>
            <th>${esc(t('machine'))}</th>
            <th>${esc(t('dept'))}</th>
            <th class="n">${esc(t('verA'))}</th>
            <th>${esc(t('proposed'))}</th>
            <th class="n">${esc(t('newSam'))}</th>
            <th class="n">${esc(t('savingPct'))}</th>
            <th class="n">${esc(t('saving'))}</th>
            <th>${esc(t('remark'))}</th>
          </tr></thead>
          <tbody id="opsTbody">${renderOpsRows(S.draft.rows)}</tbody>
        </table>
      </div>`;

    // Main PU cross-check review banner & action bar
    const lockInfo = isStyleLockedByReview(S.sel);
    const { locked, isMainPuUser, rule, rev, stylePu } = lockInfo;
    const puPool = [...new Set([...(allPUs() || []), 'PU1', 'PU2 Intimate', 'PU2 Sport', 'PU3'].map(p => C.normalizePU(p)))].filter(p => p && p !== stylePu);
    const curTarget = C.normalizePU((rev && rev.targetPu) || rule.defaultTarget || '') || puPool[0] || 'PU2 Sport';

    let revBanner = '';
    if (rev && rev.status === 'APPROVED') {
      revBanner = `<div class="banner ok" style="margin-top:10px;margin-bottom:0">
        <b>✅ Approved by ${esc(rev.reviewedBy)} (${esc(rev.targetPu)})</b> on ${esc(dtFmt(rev.reviewedAt))}${rev.reviewNote ? ' — ' + esc(rev.reviewNote) : ''}. You can now export Excel and save to database.
      </div>`;
    } else if (rev && rev.status === 'PENDING' && isMainPuUser) {
      revBanner = `<div class="banner info" style="margin-top:10px;margin-bottom:0">
        <b>📋 Pending Your Main PU Approval (${esc(rev.targetPu)})</b> — Sent by <b>${esc(rev.sentBy)}</b> (${esc(rev.fromPu || stylePu)}) on ${esc(dtFmt(rev.sentAt))}. Review or adjust SAM above, then click <b>Approve Saving</b> directly here.
      </div>`;
    } else if (rev && rev.status === 'PENDING') {
      revBanner = `<div class="banner warn" style="margin-top:10px;margin-bottom:0">
        <b>⏳ Pending Main PU Approval (${esc(rev.targetPu)})</b> — Sent by ${esc(rev.sentBy)} on ${esc(dtFmt(rev.sentAt))}. ${esc(t('revLockedMsg'))}
      </div>`;
    } else if (rev && rev.status === 'REJECTED') {
      revBanner = `<div class="banner bad" style="margin-top:10px;margin-bottom:0">
        <b>❌ Rejected by ${esc(rev.reviewedBy)} (${esc(rev.targetPu)})</b> on ${esc(dtFmt(rev.reviewedAt))}${rev.reviewNote ? ': "' + esc(rev.reviewNote) + '"' : ''}. Please revise and resend.
      </div>`;
    } else if (rule.required && isMainPuUser) {
      const mainPuDisp = (S.user && S.user.pu && S.user.pu !== 'ALL') ? S.user.pu : curTarget;
      revBanner = `<div class="banner ok" style="margin-top:10px;margin-bottom:0">
        <b>✅ Main PU (${esc(mainPuDisp)}):</b> You belong to the Main PU for ${esc(rec.customer || 'this customer')} — you can approve, export Excel, and save directly without sending back.
      </div>`;
    } else if (rule.required) {
      revBanner = `<div class="banner warn" style="margin-top:10px;margin-bottom:0">
        <b>🔒 Main PU Approval Required:</b> ${esc(rule.reason)}
      </div>`;
    }

    const sendLabel = (rev && (rev.status === 'PENDING' || rev.status === 'REJECTED')) ? t('resendReview') : t('sendReview');
    const lockAttr = locked ? ` disabled title="${esc(t('revLockedMsg'))}"` : '';
    const lockIcon = locked ? '🔒 ' : '';

    let leftActionHtml = '';
    if (isMainPuUser && ((rev && rev.status === 'PENDING') || (rule.required && (!rev || rev.status !== 'APPROVED')))) {
      leftActionHtml = `
        <input id="inDirectRevNote" value="${esc(rev ? rev.reviewNote : '')}" placeholder="Main PU remark (optional for approve, required for reject)…" style="flex:1;min-width:180px">
        <button id="btnDirectApprove" class="okbtn">${esc(t('btnApproveRev'))}</button>
        ${(rev && rev.status === 'PENDING') ? `<button class="bt-bad" id="btnDirectReject">${esc(t('btnRejectRev'))}</button>` : ''}`;
    } else {
      leftActionHtml = `
        <span class="small muted">${esc(t('targetMainPu'))}</span>
        <select id="selTargetPu">
          ${puPool.map(p => `<option value="${esc(p)}"${p === curTarget ? ' selected' : ''}>${esc(p)}</option>`).join('')}
        </select>
        <button id="btnSendReview" class="${locked ? 'primary' : ''}">${esc(sendLabel)}</button>`;
    }

    html += `${revBanner}
      <div class="row" style="margin-top:12px;align-items:center">
        ${leftActionHtml}
        <button class="bt-xl" id="btnExpStyle" style="margin-left:auto"${lockAttr}>${lockIcon}${esc(t('exportStyle'))}</button>
        <button id="btnSaveDraft">${esc(t('saveDraft'))}</button>
        <button class="primary" id="btnSaveStyle"${lockAttr}>${lockIcon}${esc(t('saveStyle'))}</button>
      </div>
    </div>`;

    work.innerHTML = html;
    bindWorkMissingButtons(rec.style);
    bindWorkTableEvents();
  }

  function renderOpsRows(rows) {
    const q = C.K(S.opsSearch);
    const vis = rows.filter(r => {
      if (S.opsFilter === 'LIB' && !r.hasLibProposal) return false;
      if (S.opsFilter === 'KZ' && !S.kaizenMap[C.cleanGxCode(r.code)]) return false;
      if (S.opsFilter === 'NEED' && r.hasLibProposal) return false;
      if (S.opsFilter === 'SAVED' && !(r.newSam !== null && r.verA !== null && r.newSam < r.verA - 1e-9)) return false;
      if (S.opsDept && r.dept !== S.opsDept) return false;
      if (q && !C.K(r.code).includes(q) && !C.K(r.opName).includes(q) && !C.K(r.machine).includes(q)) return false;
      return true;
    });

    if (!vis.length) {
      return `<tr><td colspan="11" class="muted" style="text-align:center;padding:18px">No operations match the current filter.</td></tr>`;
    }

    const PRESETS = [2, 5, 10, 15, 17, 20, 30];
    return vis.map(r => {
      const hasSav = r.newSam !== null && r.verA !== null && r.newSam < r.verA - 1e-9;
      const isBad = r.newSam !== null && r.verA !== null && r.newSam > r.verA + 1e-9;
      const savBal = (r.newSam !== null && r.verA !== null) ? C.round4(r.verA - r.newSam) : null;
      const savPct = (savBal !== null && r.verA !== null && r.verA > 0) ? (savBal / r.verA) * 100 : null;
      const rowCls = hasSav ? 'row-saved' : (r.hasLibProposal ? 'row-prop' : (r.stdRule ? 'row-rule' : ''));

      const kz = S.kaizenMap[C.cleanGxCode(r.code)] || null;
      let propHtml = '';
      if (r.hasLibProposal && r.lib) {
        const tierPill = r.proposedMatchCode === 'SAME_CUST'
          ? `<span class="tag t-cust" title="Matched Same Customer">${esc(r.lib.customer || 'Same Cust')}</span>`
          : (r.proposedMatchCode === 'SAME_PU'
            ? `<span class="tag t-pu" title="Matched Same PU">${esc(r.lib.pu || 'Same PU')}</span>`
            : '');
        const optCount = Array.isArray(r.libOptions) ? r.libOptions.length : 1;
        const multiBtn = optCount > 1
          ? `<span class="prop-opt-btn" data-idx="${r.idx}" title="Hover or click to choose from ${optCount} saving options (Same Customer → Same PU → Other)">+${optCount - 1} opt ▾</span>`
          : '';
        const srcBits = [r.lib.effDate || r.lib.savedDate, r.lib.sourceStyle || r.lib.savedBy, r.lib.customer, r.lib.pu].filter(Boolean);
        propHtml = `<div class="prop-multi" data-idx="${r.idx}"${optCount > 1 ? ' data-multi="1"' : ''}>
          <span class="tag t-info"><b>${fmtN(r.proposedSam, 4)}</b></span>
          <button class="sm btn-apply-one" data-idx="${r.idx}" title="Use Proposed Saving as Actual Saved">✓</button>
          ${tierPill}${multiBtn}
        </div>
        <div class="small muted">${esc(srcBits.join(' · '))}</div>`;
      } else if (r.stdRule) {
        const ruleSub = r.stdRule.remark ? `${r.stdRule.label} · ${r.stdRule.remark}` : r.stdRule.label;
        propHtml = `<div class="row" style="gap:4px">
          <span class="tag t-warn"><b>${fmtN(r.stdRule.proposedSam, 4)}</b></span>
          <button class="sm btn-apply-rule" data-idx="${r.idx}" title="Apply ${esc(ruleSub)}">✓</button>
        </div>
        <div class="small muted">${esc(ruleSub)}</div>`;
      } else if (r.inLibrary && r.lib) {
        propHtml = `<span class="tag">${esc(t('lowerTag'))} (${fmtN(r.lib.mk, 4)})</span>`;
      } else if (!kz) {
        propHtml = `<span class="tag t-warn">${esc(t('needTag'))}</span>`;
      }

      if (kz) {
        const kzHigher = r.verA !== null && kz.samAfter >= r.verA - 1e-9;
        const dueTag = kz.dueForSam
          ? `<span class="tag t-ok" style="font-size:10px">${esc(t('kaizenDue'))}</span>`
          : (kz.convertSamLabel ? `<span class="tag" style="font-size:10px">${esc(t('kaizenBefore6m', kz.convertSamLabel))}</span>` : '');
        const stylePartners = kz.isCombined
          ? rows.filter(x => x.idx !== r.idx && kz.opCodes.includes(C.cleanGxCode(x.code)))
          : [];
        const combTag = kz.isCombined
          ? `<div class="small" style="color:var(--warn);font-weight:600">⚠ ${esc(t('kaizenCombinedWarn', kz.opCodes.length))}</div>`
            + (stylePartners.length ? `<button class="sm btn-apply-kz-comb" data-idx="${r.idx}" style="margin-top:3px;border-color:var(--ok);color:var(--ok)">✓ Apply Combined (${fmtN(kz.samAfter, 2)} + 0)</button>` : '')
          : '';
        const sepStyle = propHtml ? 'margin-top:4px;padding-top:4px;border-top:1px dashed var(--line)' : '';
        propHtml += `<div style="${sepStyle}" title="${esc(kz.projectName)} (${esc(kz.pu)} · ${esc(kz.kaizenDate)})">
          <div class="row" style="gap:4px">
            <span class="tag t-ok">🌱 <b>${fmtN(kz.samAfter, 4)}</b></span>
            <button class="sm btn-apply-kz" data-idx="${r.idx}" title="Pull Kaizen ${esc(kz.kpNo)} SAM After for review">✓</button>
            ${dueTag}
            ${kzHigher && !kz.isCombined ? '<span class="tag t-bad" style="font-size:10px">≥ Ver A</span>' : ''}
          </div>
          <div class="small muted">${esc(kz.kpNo)} · ${esc(kz.projectName.slice(0, 34))}</div>
          ${combTag}
        </div>`;
      }

      const ph = r.proposedSam !== null ? r.proposedSam : (r.stdRule ? r.stdRule.proposedSam : '');
      const pctText = r.presetPct ? `${r.presetPct}%` : (savPct !== null ? fmtPct(savPct) : '—');
      const pctStyle = hasSav ? 'color:var(--ok);font-weight:600' : (isBad ? 'color:var(--bad)' : 'color:var(--muted)');
      const balText = savBal !== null ? (savBal < 0 ? '-' : '') + fmtN(Math.abs(savBal), 4) : '—';
      const balStyle = hasSav ? 'color:var(--ok);font-weight:600' : (isBad ? 'color:var(--bad)' : '');
      const diffSmall = hasSmallDiffRow(r);
      const smallOrigHtml = diffSmall
        ? `<div class="small" style="color:var(--info);font-weight:600" title="Small Size SAM (MK023)">S: ${fmtN(r.smallSam, 4)}</div>`
        : '';
      const smallSavedVal = diffSmall ? calcSmallFinal(r) : null;
      const smallSavedHtml = diffSmall
        ? `<div class="small small-sam-live" style="color:${r.newSam !== null ? 'var(--ok)' : 'var(--muted)'};font-weight:${r.newSam !== null ? '600' : '400'};margin-top:2px" title="Small Size SAM after saving (proportional)">S: ${fmtN(smallSavedVal, 4)}</div>`
        : '';
      return `<tr class="${rowCls}" data-idx="${r.idx}">
        <td>${esc(r.opNo)}</td>
        <td><b>${esc(r.code)}</b></td>
        <td>${esc(r.opName)}</td>
        <td class="small">${esc(r.machine)}</td>
        <td class="small">${esc(r.dept)}</td>
        <td class="n">${fmtN(r.verA, 4)}${smallOrigHtml}</td>
        <td>${propHtml}</td>
        <td class="n"><input class="sam-in${hasSav ? ' saved' : ''}${isBad ? ' bad' : ''}" type="number" step="0.0001" min="0" data-idx="${r.idx}" value="${r.newSam !== null ? r.newSam : ''}" placeholder="${ph}">${smallSavedHtml}</td>
        <td class="n"><span class="pct-wrap">
          <span class="pct-val" style="${pctStyle}">${pctText}</span>
          <select class="pct-sel" data-idx="${r.idx}" title="Pre-set % saving">
            <option value="">%</option>
            ${PRESETS.map(p => `<option value="${p}"${r.presetPct === p ? ' selected' : ''}>${p}%</option>`).join('')}
          </select>
        </span></td>
        <td class="n sav-cell" style="${balStyle}">${balText}</td>
        <td><input class="note-in" data-idx="${r.idx}" value="${esc(r.remark)}" placeholder="Kaizen / note…"></td>
      </tr>`;
    }).join('');
  }

  function bindWorkMissingButtons(styleName) {
    const copyOne = async () => { await copyText(styleName); toast(t('copied') + ' (' + styleName + ')', 'ok'); };
    const showVba = () => { $('vbaCodeBox').textContent = VBA_SNIPPET; $('vbaModal').hidden = false; };
    const impStyle = () => { $('hiddenImportInput').value = ''; $('hiddenImportInput').click(); };
    if ($('btnCopyOneVba')) $('btnCopyOneVba').onclick = copyOne;
    if ($('btnCopyOneVba2')) $('btnCopyOneVba2').onclick = copyOne;
    if ($('btnShowVba')) $('btnShowVba').onclick = showVba;
    if ($('btnShowVba2')) $('btnShowVba2').onclick = showVba;
    if ($('btnImpStyle')) $('btnImpStyle').onclick = impStyle;
    if ($('btnImpStyle2')) $('btnImpStyle2').onclick = impStyle;
  }

  function updateStyleKpisLive() {
    if (!S.draft) return;
    const sum = computeDraftSummary(S.draft.rows);
    const k = $('styleKpis');
    if (!k) return;
    k.innerHTML = renderKpisHtml(sum);
  }

  function bindWorkTableEvents() {
    const PRESETS = [2, 5, 10, 15, 17, 20, 30];
    $('btnApplyAll').onclick = () => {
      S.draft.rows.forEach(r => {
        if (r.hasLibProposal && r.proposedSam !== null) {
          r.newSam = r.proposedSam;
          r.presetPct = null;
          r.action = 'APPLY_LIB';
        }
      });
      S.draft.dirty = true;
      renderWork();
    };
    $('btnApplyStd').onclick = () => {
      let n = 0;
      S.draft.rows.forEach(r => {
        if (!r.hasLibProposal && r.stdRule && r.newSam === null) {
          r.newSam = r.stdRule.proposedSam;
          r.presetPct = (r.stdRule.kind === 'pct' && PRESETS.includes(r.stdRule.value)) ? r.stdRule.value : null;
          r.action = 'STD_RULE';
          if (!r.remark) r.remark = r.stdRule.remark ? `${r.stdRule.label} · ${r.stdRule.remark}` : r.stdRule.label;
          n++;
        }
      });
      S.draft.dirty = true;
      toast(t('stdApplied', n), 'ok');
      renderWork();
    };
    if ($('btnApplyKz')) {
      $('btnApplyKz').onclick = () => {
        let applied = 0, skipped = 0;
        S.draft.rows.forEach(r => {
          const kz = S.kaizenMap[C.cleanGxCode(r.code)];
          if (!kz) return;
          if (kz.isCombined || (r.verA !== null && kz.samAfter >= r.verA - 1e-9)) {
            skipped++;
            return;
          }
          r.newSam = kz.samAfter;
          r.presetPct = null;
          r.action = 'KAIZEN';
          r.remark = `Kaizen ${kz.kpNo}` + (kz.projectName ? ` (${kz.projectName.slice(0, 30)})` : '');
          applied++;
        });
        S.draft.dirty = true;
        toast(skipped ? t('kaizenAppliedSkip', applied, skipped) : t('kaizenApplied', applied), applied ? 'ok' : 'warn');
        renderWork();
      };
    }
    $('bulkPctSel').onchange = e => { S.bulkPct = Number(e.target.value) || 5; };
    $('btnApplyPct').onclick = () => {
      const pct = Number($('bulkPctSel').value) || 5;
      S.bulkPct = pct;
      let n = 0;
      S.draft.rows.forEach(r => {
        if (r.newSam === null && r.verA !== null && r.verA > 0) {
          r.newSam = C.applyPctDeduct(r.verA, pct);
          r.presetPct = PRESETS.includes(pct) ? pct : null;
          r.action = 'PCT_DEDUCT';
          if (!r.remark) r.remark = `-${pct}%`;
          n++;
        }
      });
      S.draft.dirty = true;
      toast(t('pctApplied', pct, n), 'ok');
      renderWork();
    };
    $('btnResetDraft').onclick = () => selectStyle(S.sel);
    $('work').querySelectorAll('[data-of]').forEach(b => {
      b.onclick = () => { S.opsFilter = b.dataset.of; renderWork(); };
    });
    $('opsDeptSel').onchange = e => { S.opsDept = e.target.value; renderWork(); };
    $('opsSearchIn').oninput = e => {
      S.opsSearch = e.target.value;
      $('opsTbody').innerHTML = renderOpsRows(S.draft.rows);
      bindTbodyInputs();
    };
    if ($('btnSendReview')) $('btnSendReview').onclick = sendStyleForReview;
    if ($('btnDirectApprove')) $('btnDirectApprove').onclick = () => decideCurrentStyleDirect('APPROVED');
    if ($('btnDirectReject')) $('btnDirectReject').onclick = () => decideCurrentStyleDirect('REJECTED');
    if ($('btnSaveDraft')) $('btnSaveDraft').onclick = saveDraftStyle;
    $('btnSaveStyle').onclick = saveCurrentStyle;
    $('btnExpStyle').onclick = exportCurrentStyle;
    bindTbodyInputs();
  }

  let _popHideTimer = null;
  function ensurePropOptPop() {
    let el = document.getElementById('propOptPop');
    if (!el) {
      el = document.createElement('div');
      el.id = 'propOptPop';
      document.body.appendChild(el);
      el.addEventListener('mouseenter', () => {
        if (_popHideTimer) { clearTimeout(_popHideTimer); _popHideTimer = null; }
      });
      el.addEventListener('mouseleave', () => hidePropOptPopSoon());
    }
    return el;
  }
  function hidePropOptPopSoon() {
    if (_popHideTimer) clearTimeout(_popHideTimer);
    _popHideTimer = setTimeout(() => {
      const el = document.getElementById('propOptPop');
      if (el) el.classList.remove('open');
    }, 150);
  }
  function showPropOptPop(anchorEl, rowIdx) {
    if (!S.draft) return;
    const r = S.draft.rows[rowIdx];
    if (!r || !Array.isArray(r.libOptions) || r.libOptions.length <= 1) return;
    if (_popHideTimer) { clearTimeout(_popHideTimer); _popHideTimer = null; }
    const pop = ensurePropOptPop();
    const curMk = r.proposedSam;
    const curStyle = r.lib ? r.lib.sourceStyle : '';
    pop.innerHTML = `<div class="pop-hdr">
      <span>${esc(r.code)} — ${r.libOptions.length} saving options</span>
      <span style="font-weight:400">Customer → PU → Other</span>
    </div>` + r.libOptions.map((opt, oi) => {
      const isCur = curMk !== null && Math.abs(opt.mk - curMk) < 1e-6 && (!curStyle || opt.sourceStyle === curStyle);
      const tierTag = opt.matchCode === 'SAME_CUST'
        ? `<span class="tag t-cust">1. Same Customer</span>`
        : (opt.matchCode === 'SAME_PU'
          ? `<span class="tag t-pu">2. Same PU</span>`
          : `<span class="tag" style="font-size:10px;padding:1px 5px">3. Other</span>`);
      const metaParts = [
        opt.customer ? `Cust: ${opt.customer}` : '',
        opt.pu ? `PU: ${opt.pu}` : '',
        opt.sourceStyle || opt.savedBy || '',
        opt.effDate || opt.savedDate || '',
        (opt.styleCount && opt.styleCount > 1) ? `(+${opt.styleCount - 1} styles)` : ''
      ].filter(Boolean);
      return `<button type="button" class="pop-opt${isCur ? ' sel' : ''}" data-ridx="${rowIdx}" data-oidx="${oi}">
        <div class="pop-top">
          <span class="pop-sam">${isCur ? '✓ ' : ''}${fmtN(opt.mk, 4)} <span class="small" style="color:var(--ok);font-weight:600">(-${fmtPct(opt.savingPct)})</span></span>
          ${tierTag}
        </div>
        <div class="pop-meta">${esc(metaParts.join(' · '))}</div>
      </button>`;
    }).join('');

    pop.classList.add('open');
    const rect = anchorEl.getBoundingClientRect();
    const pw = Math.min(440, Math.max(320, pop.offsetWidth || 340));
    const ph = pop.offsetHeight || 220;
    let left = rect.left;
    if (left + pw > window.innerWidth - 12) left = Math.max(12, window.innerWidth - pw - 12);
    let top = rect.bottom + 4;
    if (top + ph > window.innerHeight - 12 && rect.top - ph - 4 > 12) top = rect.top - ph - 4;
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';

    pop.querySelectorAll('.pop-opt').forEach(btn => {
      btn.onclick = () => {
        const ri = Number(btn.dataset.ridx);
        const oi = Number(btn.dataset.oidx);
        const row = S.draft && S.draft.rows[ri];
        const opt = row && row.libOptions && row.libOptions[oi];
        if (!row || !opt) return;
        row.lib = opt;
        row.proposedSam = opt.mk;
        row.proposedMatchCode = opt.matchCode || 'OTHER';
        row.proposedMatchLabel = opt.matchLabel || '';
        row.newSam = opt.mk;
        row.presetPct = null;
        row.action = 'APPLY_LIB';
        S.draft.dirty = true;
        pop.classList.remove('open');
        $('opsTbody').innerHTML = renderOpsRows(S.draft.rows);
        bindTbodyInputs();
        updateStyleKpisLive();
      };
    });
  }

  function bindTbodyInputs() {
    const PRESETS = [2, 5, 10, 15, 17, 20, 30];
    $('opsTbody').querySelectorAll('.prop-multi[data-multi="1"]').forEach(el => {
      const idx = Number(el.dataset.idx);
      el.addEventListener('mouseenter', () => showPropOptPop(el, idx));
      el.addEventListener('mouseleave', () => hidePropOptPopSoon());
      const optBtn = el.querySelector('.prop-opt-btn');
      if (optBtn) {
        optBtn.onclick = e => { e.stopPropagation(); showPropOptPop(el, idx); };
      }
    });
    $('opsTbody').querySelectorAll('.btn-apply-one').forEach(b => {
      b.onclick = () => {
        const r = S.draft.rows[Number(b.dataset.idx)];
        if (r && r.proposedSam !== null) {
          r.newSam = r.proposedSam;
          r.presetPct = null;
          r.action = 'APPLY_LIB';
          S.draft.dirty = true;
          $('opsTbody').innerHTML = renderOpsRows(S.draft.rows);
          bindTbodyInputs();
          updateStyleKpisLive();
        }
      };
    });
    $('opsTbody').querySelectorAll('.btn-apply-kz-comb').forEach(b => {
      b.onclick = () => {
        const r = S.draft.rows[Number(b.dataset.idx)];
        const kz = r && S.kaizenMap[C.cleanGxCode(r.code)];
        if (!r || !kz) return;
        r.newSam = kz.samAfter;
        r.presetPct = null;
        r.action = 'KAIZEN';
        r.remark = `Kaizen ${kz.kpNo} [Combined OPN]`;
        S.draft.rows.forEach(p => {
          if (p.idx !== r.idx && kz.opCodes.includes(C.cleanGxCode(p.code))) {
            p.newSam = 0;
            p.presetPct = null;
            p.action = 'KAIZEN';
            p.remark = `Merged into OPN ${r.opNo || r.code} (${kz.kpNo})`;
          }
        });
        S.draft.dirty = true;
        toast(`Applied combined Kaizen ${kz.kpNo}: OPN ${r.opNo} = ${fmtN(kz.samAfter, 4)}, merged op(s) = 0.`, 'ok');
        $('opsTbody').innerHTML = renderOpsRows(S.draft.rows);
        bindTbodyInputs();
        updateStyleKpisLive();
      };
    });
    $('opsTbody').querySelectorAll('.btn-apply-kz').forEach(b => {
      b.onclick = () => {
        const r = S.draft.rows[Number(b.dataset.idx)];
        const kz = r && S.kaizenMap[C.cleanGxCode(r.code)];
        if (r && kz) {
          r.newSam = kz.samAfter;
          r.presetPct = null;
          r.action = 'KAIZEN';
          r.remark = `Kaizen ${kz.kpNo}` + (kz.isCombined ? ' [Combined OPN - check merged row]' : '');
          S.draft.dirty = true;
          if (kz.isCombined) toast(t('kaizenCombinedWarn', kz.opCodes.length), 'warn');
          $('opsTbody').innerHTML = renderOpsRows(S.draft.rows);
          bindTbodyInputs();
          updateStyleKpisLive();
        }
      };
    });
    $('opsTbody').querySelectorAll('.btn-apply-rule').forEach(b => {
      b.onclick = () => {
        const r = S.draft.rows[Number(b.dataset.idx)];
        if (r && r.stdRule) {
          r.newSam = r.stdRule.proposedSam;
          r.presetPct = (r.stdRule.kind === 'pct' && PRESETS.includes(r.stdRule.value)) ? r.stdRule.value : null;
          r.action = 'STD_RULE';
          if (!r.remark) r.remark = r.stdRule.remark ? `${r.stdRule.label} · ${r.stdRule.remark}` : r.stdRule.label;
          S.draft.dirty = true;
          $('opsTbody').innerHTML = renderOpsRows(S.draft.rows);
          bindTbodyInputs();
          updateStyleKpisLive();
        }
      };
    });
    $('opsTbody').querySelectorAll('.pct-sel').forEach(sel => {
      sel.onchange = () => {
        const pct = Number(sel.value);
        if (!pct) return;
        const r = S.draft.rows[Number(sel.dataset.idx)];
        if (r && r.verA !== null && r.verA > 0) {
          r.newSam = C.applyPctDeduct(r.verA, pct);
          r.presetPct = pct;
          r.action = 'PCT_DEDUCT';
          if (!r.remark) r.remark = `-${pct}%`;
          S.draft.dirty = true;
          $('opsTbody').innerHTML = renderOpsRows(S.draft.rows);
          bindTbodyInputs();
          updateStyleKpisLive();
        }
      };
    });
    $('opsTbody').querySelectorAll('.sam-in').forEach(inp => {
      inp.oninput = () => {
        const r = S.draft.rows[Number(inp.dataset.idx)];
        const v = C.num(inp.value);
        r.newSam = v !== null ? C.round4(v) : null;
        r.presetPct = null;
        if (r.newSam === null) r.action = r.hasLibProposal ? 'PROPOSED' : 'PENDING';
        else if (r.proposedSam !== null && Math.abs(r.newSam - r.proposedSam) < 1e-6) r.action = 'APPLY_LIB';
        else r.action = 'MANUAL_SAVING';
        S.draft.dirty = true;

        const tr = inp.closest('tr');
        const hasSav = r.newSam !== null && r.verA !== null && r.newSam < r.verA - 1e-9;
        const isBad = r.newSam !== null && r.verA !== null && r.newSam > r.verA + 1e-9;
        inp.classList.toggle('saved', hasSav);
        inp.classList.toggle('bad', isBad);
        tr.classList.toggle('row-saved', hasSav);
        const d = (r.newSam !== null && r.verA !== null) ? C.round4(r.verA - r.newSam) : null;
        const pct = (d !== null && r.verA !== null && r.verA > 0) ? (d / r.verA) * 100 : null;
        const pctSel = tr.querySelector('.pct-sel');
        if (pctSel) pctSel.value = '';
        const pctVal = tr.querySelector('.pct-val');
        if (pctVal) {
          pctVal.textContent = pct !== null ? fmtPct(pct) : '—';
          pctVal.style.color = hasSav ? 'var(--ok)' : (isBad ? 'var(--bad)' : 'var(--muted)');
          pctVal.style.fontWeight = hasSav ? '600' : '';
        }
        const savCell = tr.querySelector('.sav-cell');
        savCell.textContent = d !== null ? (d < 0 ? '-' : '') + fmtN(Math.abs(d), 4) : '—';
        savCell.style.color = hasSav ? 'var(--ok)' : (isBad ? 'var(--bad)' : '');
        savCell.style.fontWeight = hasSav ? '600' : '';
        const smLive = tr.querySelector('.small-sam-live');
        if (smLive) {
          smLive.textContent = 'S: ' + fmtN(calcSmallFinal(r), 4);
          smLive.style.color = r.newSam !== null ? 'var(--ok)' : 'var(--muted)';
          smLive.style.fontWeight = r.newSam !== null ? '600' : '400';
        }
        updateStyleKpisLive();
      };
    });
    $('opsTbody').querySelectorAll('.note-in').forEach(inp => {
      inp.oninput = () => {
        const r = S.draft.rows[Number(inp.dataset.idx)];
        r.remark = inp.value;
        S.draft.dirty = true;
      };
    });
  }

  /* ================= MAIN PU CROSS-CHECK REVIEW WORKFLOW ================= */
  async function sendStyleForReview() {
    if (!S.sel || !S.draft) return;
    const rec = getStyleRec(S.sel);
    if (!rec) return;
    const targetPu = ($('selTargetPu') && $('selTargetPu').value) || '';
    if (!targetPu) { toast('Please select a Target Main PU.', 'warn'); return; }
    const sum = computeDraftSummary(S.draft.rows);
    const hasAnySaved = S.draft.rows.some(r => r.newSam !== null && r.newSam !== undefined);
    if (!hasAnySaved) {
      toast('Please apply or enter at least one Actual Saved SAM before sending to Main PU.', 'warn');
      return;
    }
    setBusy(true);
    try {
      const stylePu = (pusOfStyle(rec) || [])[0] || '';
      const revObj = {
        styleKey: S.sel,
        style: rec.style,
        customer: rec.customer || '',
        fromPu: stylePu,
        targetPu,
        lines: (rec.firstLines || []).join(', '),
        firstDate: rec.firstDate,
        qty: rec.qty || 0,
        sentBy: S.user ? S.user.name : '',
        sentAt: new Date().toISOString(),
        status: 'PENDING',
        reviewedBy: '',
        reviewedAt: '',
        reviewNote: '',
        summary: sum,
        rows: S.draft.rows.map(r => ({
          opNo: r.opNo, code: r.code, codeKey: r.codeKey, opName: r.opName,
          machine: r.machine, type: r.type, dept: r.dept,
          verA: r.verA, proposedSam: r.proposedSam ?? (r.stdRule ? r.stdRule.proposedSam : null),
          newSam: r.newSam, presetPct: r.presetPct || null, action: r.action, remark: r.remark
        }))
      };
      if (!(await writeReview(S.sel, revObj))) return;
      await logActivity('SEND_REVIEW', rec.style, `${stylePu} → ${targetPu} · MK023 ${sum.totalVerA} → ${sum.totalFinal} (-${sum.savingPct.toFixed(1)}%)`);
      S.draft.dirty = false;
      toast(t('revSentOk', rec.style, targetPu), 'ok');
      updateReviewBadge();
      renderWork();
    } catch (e) {
      toast('Send review failed: ' + e.message, 'err');
    } finally {
      setBusy(false);
    }
  }

  async function decideCurrentStyleDirect(decision) {
    if (!S.sel || !S.draft) return;
    const note = ($('inDirectRevNote') && $('inDirectRevNote').value) || '';
    if (decision === 'REJECTED' && !String(note).trim()) {
      toast('Please enter a reason before rejecting.', 'warn');
      return;
    }
    const rec = getStyleRec(S.sel);
    if (!rec) return;
    const existing = S.reviews[S.sel];
    const sum = computeDraftSummary(S.draft.rows);
    const stylePu = (pusOfStyle(rec) || [])[0] || '';
    const targetPu = (existing && existing.targetPu) || (S.user && S.user.pu) || 'Main PU';
    setBusy(true);
    try {
      const updated = {
        styleKey: S.sel,
        style: rec.style,
        customer: rec.customer || '',
        fromPu: (existing && existing.fromPu) || stylePu,
        targetPu,
        lines: (rec.firstLines || []).join(', '),
        firstDate: rec.firstDate,
        qty: rec.qty || 0,
        sentBy: (existing && existing.sentBy) || (S.user ? S.user.name : ''),
        sentAt: (existing && existing.sentAt) || new Date().toISOString(),
        status: decision,
        reviewedBy: S.user ? S.user.name : '',
        reviewedAt: new Date().toISOString(),
        reviewNote: String(note).trim(),
        summary: sum,
        rows: S.draft.rows.map(r => ({
          opNo: r.opNo, code: r.code, codeKey: r.codeKey, opName: r.opName,
          machine: r.machine, type: r.type, dept: r.dept,
          verA: r.verA, proposedSam: r.proposedSam ?? (r.stdRule ? r.stdRule.proposedSam : null),
          newSam: r.newSam, presetPct: r.presetPct || null, action: r.action, remark: r.remark
        }))
      };
      if (!(await writeReview(S.sel, updated))) return;
      await logActivity(decision === 'APPROVED' ? 'APPROVE_REVIEW' : 'REJECT_REVIEW', rec.style,
        `${updated.fromPu} → ${updated.targetPu} (direct)${updated.reviewNote ? ' · ' + updated.reviewNote : ''}`);
      S.draft.dirty = false;
      toast(decision === 'APPROVED' ? t('revApprovedOk', rec.style) : t('revRejectedOk', rec.style), decision === 'APPROVED' ? 'ok' : 'warn');
      updateReviewBadge();
      renderWork();
    } catch (e) {
      toast('Review update failed: ' + e.message, 'err');
    } finally {
      setBusy(false);
    }
  }

  async function decideReview(sk, decision, note) {
    const rev = S.reviews[sk];
    if (!rev) return;
    if (decision === 'REJECTED' && !String(note || '').trim()) {
      toast('Please enter a reason before rejecting.', 'warn');
      return;
    }
    setBusy(true);
    try {
      const updated = Object.assign({}, rev, {
        status: decision,
        reviewedBy: S.user ? S.user.name : '',
        reviewedAt: new Date().toISOString(),
        reviewNote: String(note || '').trim()
      });
      if (!(await writeReview(sk, updated))) return;
      await logActivity(decision === 'APPROVED' ? 'APPROVE_REVIEW' : 'REJECT_REVIEW', rev.style,
        `${rev.fromPu} → ${rev.targetPu}${updated.reviewNote ? ' · ' + updated.reviewNote : ''}`);
      toast(decision === 'APPROVED' ? t('revApprovedOk', rev.style) : t('revRejectedOk', rev.style), decision === 'APPROVED' ? 'ok' : 'warn');
      updateReviewBadge();
      renderReviews();
    } catch (e) {
      toast('Review update failed: ' + e.message, 'err');
    } finally {
      setBusy(false);
    }
  }

  function renderReviews() {
    const all = Object.values(S.reviews || {}).sort((a, b) => String(b.sentAt || '').localeCompare(String(a.sentAt || '')));
    const nPend = all.filter(x => x.status === 'PENDING').length;
    const nApp = all.filter(x => x.status === 'APPROVED').length;
    const nRej = all.filter(x => x.status === 'REJECTED').length;

    $('revKpis').innerHTML = `
      <div class="kpi" style="${nPend > 0 ? 'border-color:var(--warn)' : ''}"><div class="muted small">⏳ Pending Approval</div><div class="big" style="color:var(--warn)">${nPend}</div></div>
      <div class="kpi"><div class="muted small">✅ Approved</div><div class="big" style="color:var(--ok)">${nApp}</div></div>
      <div class="kpi"><div class="muted small">❌ Rejected</div><div class="big" style="color:var(--bad)">${nRej}</div></div>
      <div class="kpi"><div class="muted small">Total Requests</div><div class="big">${all.length}</div></div>`;

    const tp = ($('rTargetPu') && $('rTargetPu').value) || '';
    const st = ($('rStatus') && $('rStatus').value) || '';
    const q = C.K(($('rSearch') && $('rSearch').value) || '');

    const list = all.filter(r => {
      if (tp && r.targetPu !== tp) return false;
      if (st && r.status !== st) return false;
      if (q && !C.K(r.style).includes(q) && !C.K(r.customer).includes(q) && !C.K(r.sentBy).includes(q) && !C.K(r.fromPu).includes(q)) return false;
      return true;
    });

    $('revCount').textContent = `${list.length} / ${all.length} request(s)`;
    if (!list.length) {
      $('revList').innerHTML = `<div class="card muted" style="text-align:center;padding:24px">No Main PU review requests match the current filter.</div>`;
      return;
    }

    $('revList').innerHTML = list.map(r => {
      const s = r.summary || {};
      const stTag = r.status === 'APPROVED' ? '<span class="tag t-ok">✅ Approved</span>'
        : r.status === 'REJECTED' ? '<span class="tag t-bad">❌ Rejected</span>'
        : '<span class="tag t-warn">⏳ Pending Approval</span>';
      const rowsHtml = (r.rows || []).map(op => {
        const bal = (op.verA !== null && op.newSam !== null) ? C.round4(op.verA - op.newSam) : null;
        const pct = op.presetPct ? `${op.presetPct}%` : ((bal !== null && op.verA > 0) ? fmtPct((bal / op.verA) * 100) : '—');
        const hasSav = bal !== null && bal > 1e-9;
        return `<tr class="${hasSav ? 'row-saved' : ''}">
          <td>${esc(op.opNo)}</td>
          <td><b>${esc(op.code)}</b></td>
          <td>${esc(op.opName)}</td>
          <td class="small">${esc(op.dept)}</td>
          <td class="n">${fmtN(op.verA, 4)}</td>
          <td class="n">${op.proposedSam !== null && op.proposedSam !== undefined ? fmtN(op.proposedSam, 4) : '—'}</td>
          <td class="n" style="${hasSav ? 'color:var(--ok);font-weight:600' : ''}">${op.newSam !== null && op.newSam !== undefined ? fmtN(op.newSam, 4) : '—'}</td>
          <td class="n" style="${hasSav ? 'color:var(--ok);font-weight:600' : ''}">${pct}</td>
          <td class="n" style="${hasSav ? 'color:var(--ok);font-weight:600' : ''}">${bal !== null ? fmtN(bal, 4) : '—'}</td>
          <td class="small muted">${esc(op.remark || '')}</td>
        </tr>`;
      }).join('');

      return `<div class="card" data-rsk="${esc(r.styleKey)}">
        <div class="row" style="align-items:flex-start">
          <div>
            <div class="row" style="gap:8px">
              <b style="font-size:17px">${esc(r.style)}</b>
              ${stTag}
              <span class="tag t-info">${esc(r.fromPu || '?')} → <b>${esc(r.targetPu)}</b></span>
              ${r.customer ? `<span class="tag">${esc(r.customer)}</span>` : ''}
            </div>
            <div class="small muted" style="margin-top:4px">
              Sent by <b>${esc(r.sentBy)}</b> · ${esc(dtFmt(r.sentAt))} · Lines: ${esc(r.lines || '—')} · MK023: <b>${fmtN(s.totalVerA, 3)}</b> → Actual Saved: <b>${fmtN(s.totalFinal, 3)}</b> (<span style="color:var(--ok)"><b>-${fmtN(s.totalSaving, 3)} / ${fmtPct(s.savingPct)}</b></span>)
            </div>
            ${r.reviewedAt ? `<div class="small muted" style="margin-top:2px">Reviewed by <b>${esc(r.reviewedBy)}</b> on ${esc(dtFmt(r.reviewedAt))}${r.reviewNote ? ' · "' + esc(r.reviewNote) + '"' : ''}</div>` : ''}
          </div>
          <button class="sm btn-open-rev" data-sk="${esc(r.styleKey)}" style="margin-left:auto">Open Style →</button>
        </div>
        <details ${r.status === 'PENDING' ? 'open' : ''} style="margin-top:10px">
          <summary class="small" style="cursor:pointer;color:var(--accent);font-weight:600">View Operations (${(r.rows || []).length} ops)</summary>
          <div class="tablewrap" style="max-height:280px;margin-top:6px">
            <table><thead><tr>
              <th>${esc(t('opNo'))}</th><th>${esc(t('gxCode'))}</th><th>${esc(t('opName'))}</th><th>${esc(t('dept'))}</th>
              <th class="n">${esc(t('verA'))}</th><th class="n">${esc(t('proposed'))}</th><th class="n">${esc(t('newSam'))}</th>
              <th class="n">${esc(t('savingPct'))}</th><th class="n">${esc(t('saving'))}</th><th>${esc(t('remark'))}</th>
            </tr></thead><tbody>${rowsHtml}</tbody></table>
          </div>
        </details>
        <div class="row" style="margin-top:10px">
          ${isUserMainPuFor(r.targetPu, '') ? `
            <input class="rev-note-in" data-sk="${esc(r.styleKey)}" value="${esc(r.reviewNote || '')}" placeholder="Main PU review remark (required when rejecting)…" style="flex:1;min-width:220px">
            <button class="okbtn btn-rev-approve" data-sk="${esc(r.styleKey)}">${esc(t('btnApproveRev'))}</button>
            <button class="bt-bad btn-rev-reject" data-sk="${esc(r.styleKey)}">${esc(t('btnRejectRev'))}</button>
          ` : `<span class="small muted">🔒 Only Main PU (<b>${esc(r.targetPu)}</b>) can approve/reject this request.</span>`}
        </div>
      </div>`;
    }).join('');

    $('revList').querySelectorAll('.btn-open-rev').forEach(b => {
      b.onclick = () => openStyleInCheck(b.dataset.sk);
    });
    $('revList').querySelectorAll('.btn-rev-approve').forEach(b => {
      b.onclick = () => {
        const sk = b.dataset.sk;
        const note = $('revList').querySelector(`.rev-note-in[data-sk="${CSS.escape(sk)}"]`)?.value || '';
        decideReview(sk, 'APPROVED', note);
      };
    });
    $('revList').querySelectorAll('.btn-rev-reject').forEach(b => {
      b.onclick = () => {
        const sk = b.dataset.sk;
        const note = $('revList').querySelector(`.rev-note-in[data-sk="${CSS.escape(sk)}"]`)?.value || '';
        decideReview(sk, 'REJECTED', note);
      };
    });
  }

  /* ================= SAVE STYLE & UPDATE CORE LIBRARY ================= */
  async function checkStyleConcurrentEdit(sk) {
    if (S.localMode || !S.dataDir || !S.draft) return true;
    try {
      const stDir = await getSubDir('styles');
      const raw = await readText(stDir, safe(sk) + '.json');
      if (!raw) return true;
      const disk = JSON.parse(raw);
      const diskStamp = (disk && (disk.savedAt || disk.draftAt)) || '';
      if (diskStamp && diskStamp !== (S.draft.loadedStamp || '')) {
        const who = disk.isDraft ? (disk.draftBy || disk.savedBy || 'someone') : (disk.savedBy || 'someone');
        const kind = disk.isDraft ? 'a draft' : 'a completed save';
        return confirm(`${who} saved ${kind} for this style at ${dtFmt(diskStamp)} after you opened it.\n\nClick OK to overwrite with your changes, or Cancel to refresh first.`);
      }
    } catch (e) {}
    return true;
  }

  async function saveDraftStyle() {
    if (!S.sel || !S.draft) return;
    setBusy(true);
    try {
      if (!(await checkStyleConcurrentEdit(S.sel))) {
        setBusy(false);
        return;
      }
      const recObj = getStyleRec(S.sel) || {};
      const styleName = recObj.style || S.sel;
      const stylePus = pusOfStyle(recObj);
      const styleMeta = { customer: recObj.customer || '', pu: stylePus[0] || '', pus: stylePus };
      const todayIso = C.fmtIsoDate(C.todaySerial());
      const nowIso = new Date().toISOString();
      const sum = computeDraftSummary(S.draft.rows);
      const draftRec = {
        styleKey: S.sel,
        style: styleName,
        customer: styleMeta.customer,
        pu: styleMeta.pu,
        pus: styleMeta.pus,
        isDraft: true,
        draftAt: nowIso,
        draftDate: todayIso,
        draftBy: S.user.name,
        savedAt: '',
        savedDate: '',
        savedBy: '',
        summary: sum,
        importedOps: S.importedStyles[S.sel] ? S.importedStyles[S.sel].ops : null,
        ops: S.draft.rows.map(r => ({
          opNo: r.opNo,
          code: r.code,
          codeKey: r.codeKey,
          opName: r.opName,
          machine: r.machine,
          type: r.type,
          dept: r.dept,
          verA: r.verA,
          smallSam: r.smallSam ?? null,
          gxLevel: r.gxLevel || '',
          cm: r.cm || '',
          isSpecial: r.isSpecial !== undefined ? r.isSpecial : '',
          dbRemark: r.dbRemark || '',
          dataSource: r.dataSource || '',
          proposedSam: r.proposedSam,
          newSam: r.newSam,
          presetPct: r.presetPct || null,
          action: r.action,
          remark: r.remark
        }))
      };
      S.savedStyles[S.sel] = draftRec;

      if (S.localMode || !S.dataDir) {
        try {
          localStorage.setItem('ss_local_saved', JSON.stringify(S.savedStyles));
        } catch (e) {}
      } else {
        const stDir = await getSubDir('styles');
        await writeText(stDir, safe(S.sel) + '.json', JSON.stringify(draftRec, null, 2));
      }

      const savedOpsCount = S.draft.rows.filter(r => r.newSam !== null).length;
      await logActivity('SAVE_DRAFT', styleName, `${savedOpsCount}/${sum.totalOps} ops saved as draft, -${fmtN(sum.totalSaving, 3)} SAM (${fmtPct(sum.savingPct)})`);
      S.draft.dirty = false;
      S.draft.loadedStamp = nowIso;
      toast(t('draftSavedOk', savedOpsCount), 'ok');
      renderSidebar();
      renderWork();
    } catch (e) {
      toast('Save Draft failed: ' + e.message, 'err');
    } finally {
      setBusy(false);
    }
  }

  async function saveCurrentStyle() {
    if (!S.sel || !S.draft) return;
    const lockInfo = isStyleLockedByReview(S.sel);
    if (lockInfo.locked) {
      toast(t('revLockedMsg'), 'warn');
      return;
    }
    setBusy(true);
    try {
      if (!(await checkStyleConcurrentEdit(S.sel))) {
        setBusy(false);
        return;
      }
      const recObj = getStyleRec(S.sel) || {};
      const styleName = recObj.style || S.sel;
      const stylePus = pusOfStyle(recObj);
      const styleMeta = { customer: recObj.customer || '', pu: stylePus[0] || '', pus: stylePus };
      const todayIso = C.fmtIsoDate(C.todaySerial());
      const nowIso = new Date().toISOString();

      // 1. Extract new / improved codes for Core Library
      const newAdds = C.extractNewLibraryAdditions(styleName, S.draft.rows, S.coreLib.map, S.user.name, todayIso, styleMeta);

      // 2. Merge into S.additions (replace same codeKey if already in additions)
      if (newAdds.length) {
        const byKey = new Map(S.additions.map(a => [C.cleanGxCode(a.codeKey || a.code), a]));
        newAdds.forEach(a => byKey.set(a.codeKey, a));
        S.additions = [...byKey.values()];
      }

      // 3. Build saved style record
      const sum = computeDraftSummary(S.draft.rows);
      const savedRec = {
        styleKey: S.sel,
        style: styleName,
        customer: styleMeta.customer,
        pu: styleMeta.pu,
        pus: styleMeta.pus,
        isDraft: false,
        savedAt: nowIso,
        savedDate: todayIso,
        savedBy: S.user.name,
        summary: sum,
        importedOps: S.importedStyles[S.sel] ? S.importedStyles[S.sel].ops : null,
        ops: S.draft.rows.map(r => ({
          opNo: r.opNo,
          code: r.code,
          codeKey: r.codeKey,
          opName: r.opName,
          machine: r.machine,
          type: r.type,
          dept: r.dept,
          verA: r.verA,
          smallSam: r.smallSam ?? null,
          gxLevel: r.gxLevel || '',
          cm: r.cm || '',
          isSpecial: r.isSpecial !== undefined ? r.isSpecial : '',
          dbRemark: r.dbRemark || '',
          dataSource: r.dataSource || '',
          proposedSam: r.proposedSam,
          newSam: r.newSam,
          presetPct: r.presetPct || null,
          action: r.action,
          remark: r.remark
        }))
      };
      S.savedStyles[S.sel] = savedRec;

      // 4. Persist to shared folder (per-style JSON + TSV for Option A+C zero-overwrite safety) or localStorage
      if (S.localMode || !S.dataDir) {
        try {
          localStorage.setItem('ss_local_additions', JSON.stringify(S.additions));
          localStorage.setItem('ss_local_saved', JSON.stringify(S.savedStyles));
        } catch (e) {}
      } else {
        const stDir = await getSubDir('styles');
        await writeText(stDir, safe(S.sel) + '.json', JSON.stringify(savedRec, null, 2));
        if (newAdds.length) {
          const addDir = await getSubDir('additions');
          // Merge with any previously saved additions for this style so earlier codes are never lost
          let mergedStyleAdds = newAdds.slice();
          try {
            const prevRaw = await readText(addDir, safe(S.sel) + '.json');
            if (prevRaw) {
              const prevArr = JSON.parse(prevRaw);
              if (Array.isArray(prevArr) && prevArr.length) {
                const mapStyle = new Map(prevArr.map(a => [C.cleanGxCode(a.codeKey || a.code), a]));
                newAdds.forEach(a => mapStyle.set(a.codeKey, a));
                mergedStyleAdds = [...mapStyle.values()];
              }
            }
          } catch (e) {}
          await writeText(addDir, safe(S.sel) + '.json', JSON.stringify(mergedStyleAdds, null, 2));
          const cleanTsv = v => String(v ?? '').replace(/[\t\r\n]+/g, ' ').trim();
          const tsvLines = [
            ['Department', 'GxCode', 'Opn Name', 'Machine', 'Type', 'Version A SAM', 'MK026 SAM', 'Saving Delta', 'Saving %', 'Saved Date', 'Saved By', 'Source Style', 'Remark'].join('\t')
          ];
          mergedStyleAdds.forEach(a => {
            const sav = C.round4(a.verA - a.mk);
            const pct = a.verA > 0 ? C.round4((sav / a.verA) * 100) : 0;
            tsvLines.push([
              a.dept, a.code, a.opName, a.machine, a.type,
              a.verA, a.mk, sav, pct,
              a.savedDate, a.savedBy, a.sourceStyle, a.remark
            ].map(cleanTsv).join('\t'));
          });
          await writeText(addDir, safe(S.sel) + '.tsv', tsvLines.join('\r\n') + '\r\n');
        }
      }

      // 5. Rebuild Core Library & log activity
      rebuildLibrary();
      S.draft.loadedStamp = nowIso;
      await logActivity('SAVE_STYLE', styleName, `VerA ${fmtN(sum.totalVerA, 3)} → ${fmtN(sum.totalFinal, 3)} (Saved -${fmtN(sum.totalSaving, 3)} / ${fmtPct(sum.savingPct)}), +${newAdds.length} code(s) to Library`);
      if (newAdds.length) {
        await logActivity('LIB_ADD', styleName, `Added/updated ${newAdds.length} code(s): ${newAdds.slice(0, 8).map(a => a.code).join(', ')}${newAdds.length > 8 ? '…' : ''}`);
      }

      toast(t('savedOk', S.draft.rows.filter(r => r.newSam !== null).length, newAdds.length), 'ok');
      selectStyle(S.sel);
    } catch (e) {
      toast('Save error: ' + e.message, 'err');
    } finally {
      setBusy(false);
    }
  }

  /* ================= TAB 2: CODE LIBRARY ================= */
  function renderLibrary() {
    const st = S.coreLib.stats;
    const list = S.coreLib.list;

    const depts = [...new Set(list.map(x => x.dept).filter(Boolean))].sort();
    const curD = $('libDept').value;
    $('libDept').innerHTML = `<option value="">${esc(t('allDepts'))}</option>` + depts.map(d => `<option value="${esc(d)}">${esc(d)}</option>`).join('');
    if (depts.includes(curD)) $('libDept').value = curD;

    const deptF = $('libDept').value;
    const srcF = $('libSrc').value;
    const q = C.K($('libSearch').value);
    const filtered = list.filter(x => {
      if (deptF && x.dept !== deptF) return false;
      if (srcF && x.source !== srcF) return false;
      if (q && !C.K(x.dept).includes(q) && !C.K(x.code).includes(q) && !C.K(x.opName).includes(q) && !C.K(x.machine).includes(q) && !C.K(x.sourceStyle).includes(q) && !C.K(x.savedBy).includes(q)) return false;
      return true;
    });

    // Dynamic KPIs reflecting current Dept / Source / Search filter
    const isFiltered = !!(deptF || srcF || q);
    const fDb = filtered.filter(x => x.source === 'Database').length;
    const fIE = filtered.filter(x => x.source === 'IE Saving').length;
    const avgPct = filtered.length ? filtered.reduce((a, b) => a + (b.savingPct || 0), 0) / filtered.length : 0;

    $('libKpis').innerHTML = `
      <div class="kpi"><div class="muted small">${esc(t('kpiLibTotal'))}</div><div class="big">${filtered.length.toLocaleString()}</div><div class="muted small">${isFiltered ? `of ${st.totalCoreCount.toLocaleString()} core codes` : `of ${st.uniqueCodesInDb.toLocaleString()} unique DB codes`}</div></div>
      <div class="kpi"><div class="muted small">${esc(t('kpiLibDb'))}</div><div class="big" style="color:var(--info)">${fDb.toLocaleString()}</div></div>
      <div class="kpi"><div class="muted small">${esc(t('kpiLibIE'))}</div><div class="big" style="color:var(--ok)">${fIE.toLocaleString()}</div></div>
      <div class="kpi"><div class="muted small">${esc(t('kpiLibAvg'))}</div><div class="big">${fmtPct(avgPct)}</div></div>`;

    $('libCount').textContent = `${filtered.length.toLocaleString()} codes`;
    const slice = filtered.slice(0, S.libLimit);

    let html = `<table><thead><tr>
      <th>${esc(t('dept'))}</th><th>${esc(t('gxCode'))}</th><th>${esc(t('opName'))}</th><th>${esc(t('machine'))}</th><th>${esc(t('type'))}</th>
      <th class="n">${esc(t('verA'))}</th><th class="n">${esc(t('mkSam'))}</th><th class="n">${esc(t('saving'))}</th><th class="n">${esc(t('savingPct'))}</th>
      <th>${esc(t('effDate'))}</th><th>${esc(t('source'))}</th><th>${esc(t('savedBy'))}</th><th>${esc(t('sourceStyle'))}</th><th>${esc(t('remark'))}</th>
    </tr></thead><tbody>`;

    html += slice.map(x => `<tr>
      <td><b>${esc(x.dept || '—')}</b></td>
      <td><b>${esc(x.code)}</b></td>
      <td>${esc(x.opName)}</td>
      <td class="small">${esc(x.machine)}</td>
      <td class="small">${esc(x.type)}</td>
      <td class="n">${fmtN(x.verA, 4)}</td>
      <td class="n" style="color:var(--ok);font-weight:600">${fmtN(x.mk, 4)}</td>
      <td class="n" style="color:var(--ok)">-${fmtN(x.saving, 4)}</td>
      <td class="n">${fmtPct(x.savingPct)}</td>
      <td class="small">${esc(x.effDate || x.savedDate)}</td>
      <td><span class="tag ${x.source === 'IE Saving' ? 't-ok' : 't-info'}">${esc(x.source)}</span></td>
      <td class="small">${esc(x.savedBy)}</td>
      <td class="small">${esc(x.sourceStyle)}</td>
      <td class="small">${esc(x.remark)}</td>
    </tr>`).join('');

    html += `</tbody></table>`;
    if (filtered.length > S.libLimit) {
      html += `<div style="padding:10px;text-align:center"><button id="btnLibMore">${esc(t('loadMore'))} (${slice.length} / ${filtered.length})</button></div>`;
    }
    $('libTable').innerHTML = html;
    if ($('btnLibMore')) $('btnLibMore').onclick = () => { S.libLimit += 300; renderLibrary(); };
  }

  /* ================= TAB 3: DASHBOARD (GAUGES + COMBO CHARTS WITH % LINE, MK026 + NEW STYLES) ================= */
  function getDashboardStyles(puFilter, scope, group) {
    const wkE = S.wkS + 6;
    const out = [];
    const seen = new Set();

    for (const [sk, r] of Object.entries(S.sp.styles || {})) {
      if (scope === 'WEEK' && r.firstDate > wkE) continue;
      if (scope === 'WEEK' && r.baseline && !S.inclBase) continue;
      const isNew = !!(S.newStylesSet && S.newStylesSet.has(sk));
      const hasMk = !!(S.conso.byStyle[sk] && S.conso.byStyle[sk].ops.some(o => o.mk !== null));
      if (group === 'MK026' && !hasMk) continue;
      if (group === 'NEW' && !isNew) continue;
      const pus = pusOfStyle(r);
      if (puFilter && !pus.includes(puFilter)) continue;
      seen.add(sk);
      out.push({ key: sk, style: r.style, pus, customer: r.customer || 'Other', qty: r.qty || 0 });
    }

    if (!seen.size && scope === 'ALL' && group !== 'NEW') {
      for (const [sk, obj] of Object.entries(S.conso.byStyle || {})) {
        out.push({ key: sk, style: obj.style, pus: ['Data Conso'], customer: 'Other', qty: 0 });
      }
    }
    return out;
  }

  function svgGauge(title, pct, maxScale, centerBig, centerUnit, color, subHtml) {
    const ratio = Math.max(0, Math.min(1, pct / (maxScale || 100)));
    const r = 74, cx = 105, cy = 96;
    const arcLen = Math.PI * r;
    const dashOffset = arcLen * (1 - ratio);
    return `<div class="gauge-card">
      <h4>${esc(title)}</h4>
      <svg class="gauge-svg" viewBox="0 0 210 120" aria-label="${esc(title)}">
        <path d="M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}" fill="none" stroke="var(--line)" stroke-width="16" stroke-linecap="round"/>
        <path d="M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}" fill="none" stroke="${color}" stroke-width="16" stroke-linecap="round"
              stroke-dasharray="${arcLen.toFixed(1)}" stroke-dashoffset="${dashOffset.toFixed(1)}"/>
        <text x="${cx}" y="${cy - 18}" text-anchor="middle" font-size="24" font-weight="700" fill="var(--text)">${esc(centerBig)}</text>
        <text x="${cx}" y="${cy - 1}" text-anchor="middle" font-size="11" fill="var(--muted)">${esc(centerUnit)}</text>
        <text x="${cx - r}" y="${cy + 16}" text-anchor="middle" font-size="10" fill="var(--muted)">0%</text>
        <text x="${cx + r}" y="${cy + 16}" text-anchor="middle" font-size="10" fill="var(--muted)">${maxScale}%</text>
      </svg>
      <div class="gauge-sub">${subHtml}</div>
    </div>`;
  }

  // Dual-axis SVG Combo Chart:
  //   - Left Y-axis: Stacked Bars (SAH Saved: MK026 / IE Saved / Proposed)
  //   - Right Y-axis (Secondary): % Saved smooth line (#e11d48) with markers & % labels
  function svgComboChart(rows, labelKey) {
    if (!rows.length) return `<div class="muted small" style="padding:12px">No data yet. Load Plan & Central DB to see savings.</div>`;
    const useSah = rows.some(r => Math.abs(r.sahSaved) > 0.001);
    const data = rows.slice(0, 12);
    const vals = data.map(r => useSah ? Math.max(0, r.sahSaved) : Math.max(0, r.savedSam));
    const pcts = data.map(r => Math.max(0, Number(r.savingPct) || 0));
    const maxV = Math.max(...vals, 0.01);
    const maxP = Math.max(10, Math.ceil(Math.max(...pcts, 1) / 5) * 5);

    const W = 560, H = 260, padL = 50, padR = 44, padT = 28, padB = 46;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const step = plotW / data.length;
    const barW = Math.min(40, Math.max(12, step * 0.56));

    let grid = '';
    for (let i = 0; i <= 4; i++) {
      const y = padT + (plotH * i) / 4;
      const v = maxV * (1 - i / 4);
      const p = maxP * (1 - i / 4);
      const vLbl = v >= 100 ? Math.round(v).toLocaleString() : v.toFixed(v >= 10 ? 0 : 1);
      grid += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--line)" stroke-dasharray="${i === 4 ? '' : '3,3'}"/>`;
      grid += `<text x="${padL - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="var(--muted)">${vLbl}</text>`;
      grid += `<text x="${W - padR + 6}" y="${y + 4}" text-anchor="start" font-size="10" fill="#e11d48">${p.toFixed(0)}%</text>`;
    }

    let bars = '';
    const linePts = [];

    data.forEach((r, idx) => {
      const cx = padL + step * idx + step / 2;
      const x = cx - barW / 2;
      const totalVal = useSah ? Math.max(0, r.sahSaved) : Math.max(0, r.savedSam);

      if (useSah) {
        const mk = Math.max(0, r.mk026Sah || 0);
        const ie = Math.max(0, r.ieSah || 0);
        const pr = Math.max(0, r.propSah || 0);
        const sumPos = mk + ie + pr;
        const scale = sumPos > 0 ? (totalVal / sumPos) : 0;
        const hMk = ((mk * scale) / maxV) * plotH;
        const hIe = ((ie * scale) / maxV) * plotH;
        const hPr = ((pr * scale) / maxV) * plotH;
        let curY = padT + plotH;
        if (hMk > 0.5) {
          curY -= hMk;
          bars += `<rect x="${x}" y="${curY}" width="${barW}" height="${hMk}" rx="2" fill="#1f6feb"><title>${esc(r[labelKey])} · MK026: ${mk.toFixed(1)} SAH</title></rect>`;
        }
        if (hIe > 0.5) {
          curY -= hIe;
          bars += `<rect x="${x}" y="${curY}" width="${barW}" height="${hIe}" rx="2" fill="#15803d"><title>${esc(r[labelKey])} · IE Saved: ${ie.toFixed(1)} SAH</title></rect>`;
        }
        if (hPr > 0.5) {
          curY -= hPr;
          bars += `<rect x="${x}" y="${curY}" width="${barW}" height="${hPr}" rx="2" fill="#d97706"><title>${esc(r[labelKey])} · Proposed: ${pr.toFixed(1)} SAH</title></rect>`;
        }
        const topY = Math.max(13, curY - 5);
        const valTxt = totalVal >= 100 ? Math.round(totalVal).toLocaleString() : totalVal.toFixed(1);
        bars += `<text x="${cx}" y="${topY}" text-anchor="middle" font-size="9.5" font-weight="700" fill="var(--text)">${valTxt}</text>`;
      } else {
        const h = (totalVal / maxV) * plotH;
        const y = padT + plotH - h;
        bars += `<rect x="${x}" y="${y}" width="${barW}" height="${Math.max(1, h)}" rx="3" fill="#1f6feb"><title>${esc(r[labelKey])} · -${fmtN(r.savedSam, 2)} SAM (${fmtPct(r.savingPct)})</title></rect>`;
        bars += `<text x="${cx}" y="${Math.max(13, y - 5)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="var(--text)">${totalVal.toFixed(1)}</text>`;
      }

      const pctVal = Math.max(0, Number(r.savingPct) || 0);
      const py = padT + plotH - (pctVal / maxP) * plotH;
      linePts.push({ cx, py, pctVal, label: r[labelKey] });

      const lbl = String(r[labelKey] || '').slice(0, 11);
      bars += `<text x="${cx}" y="${padT + plotH + 16}" text-anchor="middle" font-size="10" fill="var(--text)">${esc(lbl)}</text>`;
    });

    // Secondary-axis % Saved line + dots + labels
    let lineSvg = '';
    if (linePts.length >= 2) {
      const dStr = linePts.map((pt, i) => (i === 0 ? 'M' : 'L') + pt.cx.toFixed(1) + ',' + pt.py.toFixed(1)).join(' ');
      lineSvg += `<path d="${dStr}" fill="none" stroke="#e11d48" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
    }
    linePts.forEach(pt => {
      lineSvg += `<circle cx="${pt.cx.toFixed(1)}" cy="${pt.py.toFixed(1)}" r="4" fill="#e11d48" stroke="var(--panel)" stroke-width="1.5"><title>${esc(pt.label)} · % Saved: ${pt.pctVal.toFixed(1)}%</title></circle>`;
      const lblY = pt.py > padT + 14 ? pt.py - 8 : pt.py + 15;
      lineSvg += `<text x="${pt.cx.toFixed(1)}" y="${lblY.toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700" fill="#e11d48" style="paint-order:stroke;stroke:var(--panel);stroke-width:3px;stroke-linejoin:round">${pt.pctVal.toFixed(1)}%</text>`;
    });

    const leg = useSah
      ? `<div class="legend"><span><i style="background:#1f6feb"></i>MK026 (SAH)</span><span><i style="background:#15803d"></i>IE Saved (SAH)</span><span><i style="background:#d97706"></i>Proposed (SAH)</span><span><i style="background:#e11d48;border-radius:50%"></i>% Saved (Right axis)</span></div>`
      : `<div class="legend"><span><i style="background:#1f6feb"></i>SAM Saved</span><span><i style="background:#e11d48;border-radius:50%"></i>% Saved (Right axis)</span></div>`;

    return leg + `<svg class="chart-svg" viewBox="0 0 ${W} ${H}">${grid}${bars}${lineSvg}</svg>`;
  }

  function renderDashboard() {
    const puF = $('dPU').value;
    const deptF = $('dDept').value || '';
    const group = $('dGroup').value || 'ALL';
    const scope = $('dScope').value || 'ALL';
    const mode = $('dMode').value || 'ACTUAL_AND_PROPOSED';

    const items = getDashboardStyles(puF, scope, group);
    const dash = C.computeDashboardData(items, sk => getStyleOps(sk).ops, S.coreLib.map, S.savedStyles, mode, {
      dailyHistory: S.dailyHistory,
      deptFilter: deptF,
      puFilter: puF,
      scope,
      wkS: S.wkS
    });
    S._lastDash = dash;
    const tot = dash.totals;

    // Populate GLOBAL Department dropdown on Dashboard toolbar
    const allDepts = dash.allDepts || dash.byDept.map(d => d.dept).filter(Boolean).sort();
    $('dDept').innerHTML = `<option value="">${esc(t('allDepts'))}</option>` + allDepts.map(d => `<option value="${esc(d)}">${esc(d)}</option>`).join('');
    if (allDepts.includes(deptF)) $('dDept').value = deptF;

    // Show frozen daily plan history badge
    const dh = S.dailyHistory || {};
    if (dh.totalDays > 0) {
      $('dashHistBadge').hidden = false;
      $('dashHistBadge').textContent = `Plan History: ${dh.frozenDays || 0} past day(s) frozen · ${dh.totalDays} total days`;
    } else {
      $('dashHistBadge').hidden = true;
    }

    const confirmedSah = C.round4(tot.mk026Sah + tot.ieSavedSah);
    const confirmedPct = tot.totalSahSaved > 0 ? C.round4((confirmedSah / tot.totalSahSaved) * 100) : (tot.mk026Styles > 0 ? 100 : 0);

    $('dashGauges').innerHTML =
      svgGauge(
        'Overall SAM Saving % (Target 20%)',
        Math.max(0, tot.avgSavingPct), 20,
        fmtPct(tot.avgSavingPct),
        `-${fmtN(tot.totalSavedSam, 2)} SAM`,
        '#15803d',
        `Original Ver A: <b>${fmtN(tot.totalVerA, 2)}</b> → Final: <b>${fmtN(tot.totalFinalSam, 2)}</b>`
      ) +
      svgGauge(
        'Plan Styles Saving Coverage',
        tot.coveragePct, 100,
        fmtPct(tot.coveragePct),
        `${tot.stylesWithSaving} / ${tot.totalPlanStyles} styles`,
        '#1f6feb',
        `MK026 Done: <b>${tot.mk026Styles}</b> · IE Saved: <b>${tot.ieSavedStyles}</b> · Plan Qty: <b>${tot.totalQty.toLocaleString()}</b>`
      ) +
      svgGauge(
        'Total SAH Saved (Confirmed vs Proposed)',
        Math.max(0, confirmedPct), 100,
        tot.totalSahSaved.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
        'Total SAH Saved (hrs)',
        '#0b5cad',
        `MK026: <b>${tot.mk026Sah.toLocaleString(undefined, { maximumFractionDigits: 1 })}</b> · IE: <b>${tot.ieSavedSah.toLocaleString(undefined, { maximumFractionDigits: 1 })}</b> · Prop: <b>${tot.proposedSah.toLocaleString(undefined, { maximumFractionDigits: 1 })}</b>`
      );

    $('dashMonthBars').innerHTML = svgComboChart(dash.byMonth, 'month');
    $('dashDeptBars').innerHTML = svgComboChart(dash.byDept, 'dept');
    $('dashPuBars').innerHTML = svgComboChart(dash.byPU, 'pu');
    $('dashCustBars').innerHTML = svgComboChart(dash.byCustomer, 'customer');

    if (!dash.byPuDept.length) {
      $('dashTable').innerHTML = `<div class="muted small" style="padding:14px">No data to display.</div>`;
      return;
    }

    $('dashTable').innerHTML = `<table><thead><tr>
      <th>PU</th><th>${esc(t('dept'))}</th><th class="n">${esc(t('styles'))}</th><th class="n">${esc(t('kpiQty'))}</th>
      <th class="n">Original SAM (Ver A)</th><th class="n">Final SAM (MK026/Saved)</th><th class="n">${esc(t('saving'))}</th><th class="n">${esc(t('savingPct'))}</th>
      <th class="n">MK026 SAH</th><th class="n">IE / Prop SAH</th><th class="n">${esc(t('kpiSah'))}</th>
    </tr></thead><tbody>` + dash.byPuDept.map(r => `<tr>
      <td><b>${esc(r.pu)}</b></td>
      <td><b>${esc(r.dept)}</b></td>
      <td class="n">${r.styles}</td>
      <td class="n">${r.qty.toLocaleString()}</td>
      <td class="n">${fmtN(r.origSam, 2)}</td>
      <td class="n">${fmtN(r.finalSam, 2)}</td>
      <td class="n" style="color:${r.savedSam >= 0 ? 'var(--ok)' : 'var(--bad)'};font-weight:600">${r.savedSam >= 0 ? '-' : '+'}${fmtN(Math.abs(r.savedSam), 2)}</td>
      <td class="n">${fmtPct(r.savingPct)}</td>
      <td class="n" style="color:var(--info)">${r.mk026Sah.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</td>
      <td class="n" style="color:var(--warn)">${(r.ieSah + r.propSah).toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</td>
      <td class="n" style="color:var(--ok);font-weight:700">${r.sahSaved.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</td>
    </tr>`).join('') + `<tr class="tot">
      <td colspan="2">TOTAL</td>
      <td class="n">${tot.styleCount}</td>
      <td class="n">${tot.totalQty.toLocaleString()}</td>
      <td class="n">${fmtN(tot.totalVerA, 2)}</td>
      <td class="n">${fmtN(tot.totalFinalSam, 2)}</td>
      <td class="n">-${fmtN(tot.totalSavedSam, 2)}</td>
      <td class="n">${fmtPct(tot.avgSavingPct)}</td>
      <td class="n">${tot.mk026Sah.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</td>
      <td class="n">${(tot.ieSavedSah + tot.proposedSah).toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</td>
      <td class="n">${tot.totalSahSaved.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</td>
    </tr></tbody></table>`;
  }

  function downloadExcelBlob(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1200);
  }

  async function exportDashboard() {
    const dash = S._lastDash;
    if (!dash) return;
    if (typeof ExcelJS === 'undefined') {
      toast('ExcelJS not loaded.', 'err');
      return;
    }
    const wb = new ExcelJS.Workbook();
    const todayIso = C.fmtIsoDate(C.todaySerial());
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'July', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    const FILL_GRAY = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9D9D9' } };
    const FILL_CUT  = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF2CC' } };
    const FILL_SEW  = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDDEBF7' } };
    const FILL_QC   = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFCE4D6' } };
    const FILL_PCK  = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2EFDA' } };
    const FILL_TTL  = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFC000' } };
    const THIN = { style: 'thin', color: { argb: 'FF7F7F7F' } };
    const MED  = { style: 'medium', color: { argb: 'FF333333' } };
    const DBL  = { style: 'double', color: { argb: 'FF333333' } };

    const colFillOf = c => {
      if (c === 1) return FILL_GRAY;
      if (c <= 4) return FILL_CUT;
      if (c <= 7) return FILL_SEW;
      if (c <= 10) return FILL_QC;
      if (c <= 13) return FILL_PCK;
      return FILL_TTL;
    };
    const colBorderOf = (c, isTop, isBot, isTotRow) => ({
      top: isTotRow ? MED : (isTop ? MED : THIN),
      bottom: isTotRow ? DBL : (isBot ? MED : THIN),
      left: [1, 2, 5, 8, 11, 14].includes(c) ? MED : THIN,
      right: [1, 4, 7, 10, 13, 16].includes(c) ? MED : THIN
    });

    const addPuAreaSheet = (sheetTitle, puLabel, monthMap) => {
      const safeTitle = String(sheetTitle).replace(/[\\/*?:[\]]/g, '_').slice(0, 31);
      const ws = wb.addWorksheet(safeTitle);
      ws.views = [{ showGridLines: true }];

      // Row 1: Group headers
      ws.getRow(1).height = 24;
      ws.getCell('A1').value = `SAM SAVING _ ${puLabel}`;
      ws.mergeCells('B1:D1'); ws.getCell('B1').value = 'CUT';
      ws.mergeCells('E1:G1'); ws.getCell('E1').value = 'SEW';
      ws.mergeCells('H1:J1'); ws.getCell('H1').value = 'QC';
      ws.mergeCells('K1:M1'); ws.getCell('K1').value = 'PCK';
      ws.mergeCells('N1:P1'); ws.getCell('N1').value = 'TTL';
      for (let c = 1; c <= 16; c++) {
        const cell = ws.getCell(1, c);
        cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF000000' } };
        cell.fill = colFillOf(c);
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = colBorderOf(c, true, false, false);
      }

      // Row 2: Column sub-headers
      ws.getRow(2).height = 30;
      const subH = [
        'Month',
        'CUT gain', 'Total SAH cutting /month', '%Saving CUT AREA',
        'SEW gain', 'Total SAH SEW/month', '%Saving SEW AREA',
        'QC gain', 'Total SAH QC/month', '%Saving QC AREA',
        'PCK gain', 'Total SAH PCK/month', '%Saving PCK AREA',
        'Total SAH gain', 'Total SAH /month', '%Saving whole PU'
      ];
      subH.forEach((h, i) => {
        const c = i + 1;
        const cell = ws.getCell(2, c);
        cell.value = h;
        cell.font = { name: 'Arial', size: 9.5, bold: true, color: { argb: 'FF000000' } };
        cell.fill = colFillOf(c);
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        cell.border = colBorderOf(c, false, true, false);
      });

      // Rows 3..14: Jan..Dec with live Excel formulas
      let sumCG = 0, sumCT = 0, sumSG = 0, sumST = 0, sumQG = 0, sumQT = 0, sumPG = 0, sumPT = 0;
      for (let m = 1; m <= 12; m++) {
        const r = m + 2;
        ws.getRow(r).height = 20;
        const d = (monthMap && monthMap[m]) || { cutGain: 0, cutTotal: 0, sewGain: 0, sewTotal: 0, qcGain: 0, qcTotal: 0, pckGain: 0, pckTotal: 0 };
        const cg = Math.round(d.cutGain || 0), ct = Math.round(d.cutTotal || 0);
        const sg = Math.round(d.sewGain || 0), st = Math.round(d.sewTotal || 0);
        const qg = Math.round(d.qcGain || 0),  qt = Math.round(d.qcTotal || 0);
        const pg = Math.round(d.pckGain || 0), pt = Math.round(d.pckTotal || 0);
        const tg = cg + sg + qg + pg, tt = ct + st + qt + pt;
        sumCG += cg; sumCT += ct; sumSG += sg; sumST += st; sumQG += qg; sumQT += qt; sumPG += pg; sumPT += pt;

        ws.getCell(r, 1).value = MONTHS[m - 1];
        ws.getCell(r, 2).value = cg;
        ws.getCell(r, 3).value = ct;
        ws.getCell(r, 4).value = { formula: `IFERROR(B${r}/C${r},0)`, result: ct > 0 ? cg / ct : 0 };
        ws.getCell(r, 5).value = sg;
        ws.getCell(r, 6).value = st;
        ws.getCell(r, 7).value = { formula: `IFERROR(E${r}/F${r},0)`, result: st > 0 ? sg / st : 0 };
        ws.getCell(r, 8).value = qg;
        ws.getCell(r, 9).value = qt;
        ws.getCell(r, 10).value = { formula: `IFERROR(H${r}/I${r},0)`, result: qt > 0 ? qg / qt : 0 };
        ws.getCell(r, 11).value = pg;
        ws.getCell(r, 12).value = pt;
        ws.getCell(r, 13).value = { formula: `IFERROR(K${r}/L${r},0)`, result: pt > 0 ? pg / pt : 0 };
        ws.getCell(r, 14).value = { formula: `B${r}+E${r}+H${r}+K${r}`, result: tg };
        ws.getCell(r, 15).value = { formula: `C${r}+F${r}+I${r}+L${r}`, result: tt };
        ws.getCell(r, 16).value = { formula: `IFERROR(N${r}/O${r},0)`, result: tt > 0 ? tg / tt : 0 };

        for (let c = 1; c <= 16; c++) {
          const cell = ws.getCell(r, c);
          const isBold = [1, 2, 5, 8, 11, 14, 15, 16].includes(c);
          const isPct = [4, 7, 10, 13, 16].includes(c);
          cell.font = { name: 'Arial', size: 10, bold: isBold, color: { argb: 'FF000000' } };
          cell.fill = colFillOf(c);
          cell.alignment = { horizontal: c === 1 || isPct ? 'center' : 'right', vertical: 'middle' };
          if (c > 1) cell.numFmt = isPct ? '0.00%' : '#,##0';
          cell.border = colBorderOf(c, false, false, false);
        }
      }

      // Row 15: TTL (Year Total)
      const tr = 15;
      const sumTG = sumCG + sumSG + sumQG + sumPG;
      const sumTT = sumCT + sumST + sumQT + sumPT;
      ws.getRow(tr).height = 22;
      ws.getCell(tr, 1).value = 'TTL';
      ws.getCell(tr, 2).value = { formula: 'SUM(B3:B14)', result: sumCG };
      ws.getCell(tr, 3).value = { formula: 'SUM(C3:C14)', result: sumCT };
      ws.getCell(tr, 4).value = { formula: 'IFERROR(B15/C15,0)', result: sumCT > 0 ? sumCG / sumCT : 0 };
      ws.getCell(tr, 5).value = { formula: 'SUM(E3:E14)', result: sumSG };
      ws.getCell(tr, 6).value = { formula: 'SUM(F3:F14)', result: sumST };
      ws.getCell(tr, 7).value = { formula: 'IFERROR(E15/F15,0)', result: sumST > 0 ? sumSG / sumST : 0 };
      ws.getCell(tr, 8).value = { formula: 'SUM(H3:H14)', result: sumQG };
      ws.getCell(tr, 9).value = { formula: 'SUM(I3:I14)', result: sumQT };
      ws.getCell(tr, 10).value = { formula: 'IFERROR(H15/I15,0)', result: sumQT > 0 ? sumQG / sumQT : 0 };
      ws.getCell(tr, 11).value = { formula: 'SUM(K3:K14)', result: sumPG };
      ws.getCell(tr, 12).value = { formula: 'SUM(L3:L14)', result: sumPT };
      ws.getCell(tr, 13).value = { formula: 'IFERROR(K15/L15,0)', result: sumPT > 0 ? sumPG / sumPT : 0 };
      ws.getCell(tr, 14).value = { formula: 'B15+E15+H15+K15', result: sumTG };
      ws.getCell(tr, 15).value = { formula: 'C15+F15+I15+L15', result: sumTT };
      ws.getCell(tr, 16).value = { formula: 'IFERROR(N15/O15,0)', result: sumTT > 0 ? sumTG / sumTT : 0 };
      for (let c = 1; c <= 16; c++) {
        const cell = ws.getCell(tr, c);
        const isPct = [4, 7, 10, 13, 16].includes(c);
        cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF000000' } };
        cell.fill = colFillOf(c);
        cell.alignment = { horizontal: c === 1 || isPct ? 'center' : 'right', vertical: 'middle' };
        if (c > 1) cell.numFmt = isPct ? '0.00%' : '#,##0';
        cell.border = colBorderOf(c, false, false, true);
      }

      const widths = [18, 12, 16, 14, 12, 16, 14, 12, 15, 14, 12, 16, 14, 14, 15, 14];
      widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
    };

    const areaMap = dash.byPuMonthArea || {};
    const puKeys = Object.keys(areaMap).filter(k => k !== 'ALL').sort();
    const topLabel = S.dashPU ? S.dashPU : 'ALL PU';
    addPuAreaSheet(S.dashPU ? S.dashPU : 'ALL PU', topLabel, areaMap[S.dashPU || 'ALL'] || areaMap.ALL || {});
    if (!S.dashPU) {
      puKeys.forEach(pk => addPuAreaSheet(pk, pk, areaMap[pk]));
    }

    const buf = await wb.xlsx.writeBuffer();
    downloadExcelBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `SAM_Saving_Report_${todayIso}.xlsx`);
  }

  /* ================= TAB 4: COSTING STATUS (CLOSE TO LOADING, <= 3 DAYS URGENT) ================= */
  function renderCostingStatus() {
    const puF = $('cPU').value;
    const stage = $('cStage').value || 'COSTING_ONLY';
    const maxDays = $('cMaxDays').value;
    const q = C.K($('cSearch').value);

    const baseRows = C.buildCostingStatusRows(
      S.sp.styles, S.newStylesMeta, S.savedStyles,
      sk => getStyleOps(sk).ops, pusOfStyle, C.todaySerial(),
      { stage, puFilter: puF, maxDays: maxDays === '' ? null : Number(maxDays) }
    );

    const rows = baseRows.filter(r => {
      if (q && !C.K(r.style).includes(q) && !C.K(r.lines).includes(q) && !C.K(r.customer).includes(q)) return false;
      return true;
    });
    S._lastCosting = rows;

    const nUrgent = rows.filter(r => r.daysRemain <= 3).length;
    const nSoon = rows.filter(r => r.daysRemain > 3 && r.daysRemain <= 7).length;
    const urgQty = rows.filter(r => r.daysRemain <= 3).reduce((a, b) => a + b.qty, 0);
    const totQty = rows.reduce((a, b) => a + b.qty, 0);

    $('costKpis').innerHTML = `
      <div class="kpi" style="${nUrgent > 0 ? 'border-color:var(--bad)' : ''}"><div class="muted small">🔴 Urgent (≤ 3 days)</div><div class="big" style="color:var(--bad)">${nUrgent}</div><div class="muted small">Qty: ${urgQty.toLocaleString()} pcs</div></div>
      <div class="kpi"><div class="muted small">🟠 Soon (4–7 days)</div><div class="big" style="color:var(--warn)">${nSoon}</div></div>
      <div class="kpi"><div class="muted small">Total Costing Orders</div><div class="big">${rows.length}</div></div>
      <div class="kpi"><div class="muted small">Total Plan Qty</div><div class="big">${totQty.toLocaleString()}</div></div>`;

    $('costCount').textContent = `${rows.length} style(s)`;

    if (!rows.length) {
      $('costTable').innerHTML = `<div class="muted small" style="padding:16px">No orders currently in Costing stage matching this filter.</div>`;
      return;
    }

    $('costTable').innerHTML = `<table><thead><tr>
      <th class="n">#</th><th>Urgency</th><th class="n">Days Left</th><th>Loading Date</th>
      <th>Style No</th><th>PU</th><th>Lines</th><th>Customer</th>
      <th class="n">Plan Qty</th><th>Stage / Source</th><th class="n">Ops</th><th>Saving Status</th>
    </tr></thead><tbody>` + rows.map(r => {
      const isUrg = r.daysRemain <= 3;
      const isSoon = r.daysRemain > 3 && r.daysRemain <= 7;
      const trCls = isUrg ? 'row-urgent' : (isSoon ? 'row-soon' : '');
      const urgTag = r.daysRemain < 0
        ? `<span class="tag t-bad">🔴 OVERDUE (${r.daysRemain}d)</span>`
        : isUrg
          ? `<span class="tag t-bad">🔴 URGENT (${r.daysRemain}d)</span>`
          : isSoon
            ? `<span class="tag t-warn">🟠 SOON (${r.daysRemain}d)</span>`
            : `<span class="tag t-info">Upcoming (${r.daysRemain}d)</span>`;
      const daysTxt = r.daysRemain < 0 ? `${r.daysRemain}d` : (r.daysRemain === 0 ? 'TODAY' : `${r.daysRemain}d`);
      const savTag = r.savingStatus === 'IE Saved'
        ? `<span class="tag t-ok">IE Saved (${esc(r.savedBy)})</span>`
        : `<span class="tag t-warn">Pending Saving</span>`;
      return `<tr class="${trCls}" style="cursor:pointer" data-sk="${esc(r.styleKey)}">
        <td class="n"><b>${r.rank}</b></td>
        <td>${urgTag}</td>
        <td class="n" style="${isUrg ? 'color:var(--bad);font-weight:700;font-size:15px' : (isSoon ? 'color:var(--warn);font-weight:700' : '')}">${daysTxt}</td>
        <td><b>${esc(r.loadingDateFmt)}</b></td>
        <td><b>${esc(r.style)}</b></td>
        <td class="small">${esc(r.pu)}</td>
        <td class="small">${esc(r.lines)}</td>
        <td class="small">${esc(r.customer)}</td>
        <td class="n">${r.qty ? r.qty.toLocaleString() : '—'}</td>
        <td><span class="tag t-warn">${esc(r.dataSource)}</span></td>
        <td class="n">${r.opsCount || '—'}</td>
        <td>${savTag}</td>
      </tr>`;
    }).join('') + `</tbody></table>`;

    $('costTable').querySelectorAll('tbody tr').forEach(tr => {
      tr.onclick = () => openStyleInCheck(tr.dataset.sk);
    });
  }

  function exportCostingStatus() {
    const rows = S._lastCosting || [];
    if (!rows.length) { toast('No Costing Status rows to export.', 'warn'); return; }
    const aoa = [['Rank', 'Urgency', 'Days Remaining', 'Loading Date', 'Style No', 'PU', 'Lines', 'Customer', 'Plan Qty', 'Stage / Source', 'Ops', 'Saving Status', 'Saved By']];
    rows.forEach(r => aoa.push([r.rank, r.urgency, r.daysRemain, r.loadingDateFmt, r.style, r.pu, r.lines, r.customer, r.qty, r.dataSource, r.opsCount, r.savingStatus, r.savedBy]));
    exportAoa('Costing Status', `Costing_Status_${C.fmtIsoDate(C.todaySerial())}.xlsx`, aoa);
  }

  /* ================= TAB 5: STYLE DETAIL (SEARCH BY STYLE, OP CODE/NAME, DEPT) ================= */
  function getHistQtyMap() {
    const m = {};
    if (S.dailyHistory && S.dailyHistory.days) {
      for (const bucket of Object.values(S.dailyHistory.days)) {
        for (const rec of Object.values(bucket || {})) {
          if (rec && rec.sk && rec.qty > 0) m[rec.sk] = (m[rec.sk] || 0) + rec.qty;
        }
      }
    }
    return m;
  }

  function renderStyleDetail() {
    const items = getDashboardStyles('', 'ALL', 'ALL');
    const allRows = C.buildStyleDetailRows(items, sk => getStyleOps(sk).ops, S.coreLib.map, S.savedStyles, getHistQtyMap());

    const depts = [...new Set(allRows.map(r => r.dept).filter(Boolean))].sort();
    const curD = $('detDept').value;
    $('detDept').innerHTML = `<option value="">${esc(t('allDepts'))}</option>` + depts.map(d => `<option value="${esc(d)}">${esc(d)}</option>`).join('');
    if (depts.includes(curD)) $('detDept').value = curD;

    const qStyle = C.K($('detStyle').value);
    const qOp = C.K($('detOp').value);
    const dF = $('detDept').value;
    const pF = $('detPU').value;
    const stF = $('detStatus').value;

    const filtered = allRows.filter(r => {
      if (qStyle && !C.K(r.style).includes(qStyle)) return false;
      if (qOp && !C.K(r.code).includes(qOp) && !C.K(r.opName).includes(qOp) && !C.K(r.machine).includes(qOp)) return false;
      if (dF && r.dept !== dF) return false;
      if (pF && r.pu !== pF) return false;
      if (stF && r.status !== stF) return false;
      return true;
    });
    S._lastDetail = filtered;

    const uniqStyles = new Set(filtered.map(r => r.styleKey)).size;
    const sumOrig = C.round4(filtered.reduce((a, b) => a + (b.verA || 0), 0));
    const sumSaved = C.round4(filtered.reduce((a, b) => a + (b.saved || 0), 0));
    const sumSah = Math.round(filtered.reduce((a, b) => a + (b.sah || 0), 0) * 100) / 100;
    const avgPct = sumOrig > 0 ? C.round4((sumSaved / sumOrig) * 100) : 0;

    $('detKpis').innerHTML = `
      <div class="kpi"><div class="muted small">Matching Styles</div><div class="big">${uniqStyles.toLocaleString()}</div></div>
      <div class="kpi"><div class="muted small">Operations</div><div class="big">${filtered.length.toLocaleString()}</div></div>
      <div class="kpi"><div class="muted small">Original SAM (sum)</div><div class="big">${fmtN(sumOrig, 2)}</div></div>
      <div class="kpi"><div class="muted small">Saved SAM (sum)</div><div class="big" style="color:var(--ok)">-${fmtN(sumSaved, 2)} <span class="small">(${fmtPct(avgPct)})</span></div></div>
      <div class="kpi"><div class="muted small">SAH Saved (hrs)</div><div class="big" style="color:var(--ok)">${sumSah.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</div></div>`;

    $('detCount').textContent = `${filtered.length.toLocaleString()} rows`;
    const slice = filtered.slice(0, S.detLimit);

    let html = `<table><thead><tr>
      <th>Style No</th><th>PU</th><th>Customer</th><th>${esc(t('dept'))}</th><th>${esc(t('opNo'))}</th>
      <th>${esc(t('gxCode'))}</th><th>${esc(t('opName'))}</th><th>${esc(t('machine'))}</th>
      <th class="n">${esc(t('verA'))}</th><th class="n">Final SAM</th><th class="n">${esc(t('saving'))}</th><th class="n">${esc(t('savingPct'))}</th>
      <th class="n">Plan Qty</th><th class="n">SAH Saved</th><th>Source</th>
    </tr></thead><tbody>`;

    html += slice.map(r => {
      const tagCls = r.status === 'MK026' ? 't-info' : (r.status === 'IE Saved' ? 't-ok' : (r.status === 'Proposed' || r.status === 'Std Rule' ? 't-warn' : ''));
      return `<tr style="cursor:pointer" data-sk="${esc(r.styleKey)}" title="Click to open ${esc(r.style)} in Style Saving">
        <td><b style="color:var(--pri)">${esc(r.style)} ↗</b></td>
        <td class="small">${esc(r.pu)}</td>
        <td class="small">${esc(r.customer)}</td>
        <td class="small"><b>${esc(r.dept)}</b></td>
        <td>${esc(r.opNo)}</td>
        <td><b>${esc(r.code)}</b></td>
        <td>${esc(r.opName)}</td>
        <td class="small">${esc(r.machine)}</td>
        <td class="n">${fmtN(r.verA, 4)}</td>
        <td class="n">${fmtN(r.finalSam, 4)}</td>
        <td class="n" style="color:${r.saved > 0 ? 'var(--ok)' : (r.saved < 0 ? 'var(--bad)' : '')};font-weight:600">${r.saved !== 0 ? (r.saved > 0 ? '-' : '+') + fmtN(Math.abs(r.saved), 4) : '—'}</td>
        <td class="n">${r.saved !== 0 ? fmtPct(r.pct) : '—'}</td>
        <td class="n">${r.qty ? r.qty.toLocaleString() : '—'}</td>
        <td class="n" style="color:var(--ok)">${r.sah ? r.sah.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '—'}</td>
        <td><span class="tag ${tagCls}">${esc(r.status)}</span></td>
      </tr>`;
    }).join('') + `</tbody></table>`;

    if (filtered.length > S.detLimit) {
      html += `<div style="padding:10px;text-align:center"><button id="btnDetMore">${esc(t('loadMore'))} (${slice.length} / ${filtered.length.toLocaleString()})</button></div>`;
    }
    $('detTable').innerHTML = html;
    $('detTable').querySelectorAll('tbody tr').forEach(tr => {
      tr.onclick = () => openStyleInCheck(tr.dataset.sk);
    });
    if ($('btnDetMore')) $('btnDetMore').onclick = () => { S.detLimit += 400; renderStyleDetail(); };
  }

  function exportStyleDetail() {
    const rows = S._lastDetail || [];
    if (!rows.length) { toast('No detail rows to export.', 'warn'); return; }
    const aoa = [['Style No', 'PU', 'Customer', 'Department', 'Op#', 'GxCode', 'Opn Name', 'Machine', 'Original SAM (Ver A)', 'Final SAM', 'Saving Delta', 'Saving %', 'Plan Qty', 'SAH Saved', 'Source']];
    rows.forEach(r => aoa.push([r.style, r.pu, r.customer, r.dept, r.opNo, r.code, r.opName, r.machine, r.verA, r.finalSam, r.saved, r.pct, r.qty, r.sah, r.status]));
    exportAoa('Style Detail', `SAM_Saving_Style_Detail_${C.fmtIsoDate(C.todaySerial())}.xlsx`, aoa);
  }

  /* ================= TAB 6: STATUS ================= */
  function getStatusRows(puFilter, scope) {
    const wkStart = scope === 'WEEK' ? S.wkS : null;
    const wkEnd = scope === 'WEEK' ? (S.wkS + 6) : null;
    const out = [];
    for (const [sk, r] of Object.entries(S.sp.styles || {})) {
      if (wkStart !== null && (r.firstDate === null || r.firstDate === undefined || r.firstDate < wkStart)) continue;
      if (wkEnd !== null && (r.firstDate === null || r.firstDate === undefined || r.firstDate > wkEnd)) continue;
      if (r.baseline && !S.inclBase) continue;
      const pus = pusOfStyle(r);
      if (puFilter && !pus.includes(puFilter)) continue;

      const ns = S.newStylesMeta[sk] || null;
      const ds = ns ? String(ns.dataSource || '') : '';
      const isSaved = !!(S.savedStyles[sk] && S.savedStyles[sk].savedAt && !S.savedStyles[sk].isDraft);
      const isWaiting = !!(S.reviews[sk] && S.reviews[sk].status === 'PENDING');
      const isCosting = /DB2|COSTING/i.test(ds);
      const isMk023 = /DB1|MK023/i.test(ds);
      const consoEntry = S.conso.byStyle[sk] || null;
      const hasMk026Ops = !!(consoEntry && consoEntry.ops && consoEntry.ops.some(op => op.mk !== null && op.mk !== undefined));

      let stage = 'OTHER';
      let stageLabel = t('stOther');
      if (isSaved) { stage = 'COMPLETE'; stageLabel = 'IE Saved'; }
      else if (isWaiting) { stage = 'WAITING'; stageLabel = t('stWaiting') + (S.reviews[sk].targetPu ? ` (${S.reviews[sk].targetPu})` : ''); }
      else if (isCosting) { stage = 'COSTING'; stageLabel = t('stCosting'); }
      else if (isMk023) { stage = 'MK023'; stageLabel = t('stMk023'); }
      else if (hasMk026Ops || /DB3|MK026/i.test(ds)) { stage = 'COMPLETE'; stageLabel = 'MK026'; }

      const src = getStyleOps(sk);
      let totalVerA = null, totalFinal = null, totalSaving = 0, savingPct = 0;
      let inLibCount = 0, needSavingCount = 0;
      if (src.ops.length) {
        if (stage === 'COMPLETE' && !isSaved && hasMk026Ops) {
          let vSum = 0, fSum = 0;
          src.ops.forEach(op => {
            const v = op.verA ?? op.mk ?? 0;
            const f = op.mk ?? op.verA ?? 0;
            vSum += v; fSum += f;
          });
          totalVerA = C.round4(vSum);
          totalFinal = C.round4(fSum);
          totalSaving = C.round4(Math.max(0, vSum - fSum));
          savingPct = vSum > 0 ? (totalSaving / vSum) * 100 : 0;
          inLibCount = src.ops.length;
        } else {
          const cmp = C.compareStyleWithLibrary(src.ops, S.coreLib.map, S.savedStyles[sk] || { style: r.style }, { customer: r.customer || '', pu: pus[0] || '', pus });
          inLibCount = cmp.summary.inLibCount;
          needSavingCount = cmp.summary.needSavingCount;
          totalVerA = cmp.summary.totalVerA;
          totalFinal = cmp.summary.totalFinal;
          totalSaving = cmp.summary.totalSaving;
          savingPct = cmp.summary.savingPct;
        }
      }

      out.push({
        key: sk,
        style: r.style,
        pu: pus[0] || 'ALL',
        pus,
        firstDate: r.firstDate,
        firstLines: r.firstLines || [],
        stage,
        stageLabel,
        opsCount: src.ops.length,
        inLibCount,
        needSavingCount,
        totalVerA,
        totalFinal,
        totalSaving,
        savingPct,
        savedBy: isSaved ? (S.savedStyles[sk].savedBy || '') : (isWaiting ? (S.reviews[sk].sentBy || '') : (stageLabel === 'MK026' ? 'MK026 DB' : ''))
      });
    }
    return out.sort((a, b) => (a.firstDate || 0) - (b.firstDate || 0) || a.style.localeCompare(b.style));
  }

  function renderStatus() {
    const scope = ($('fScope') && $('fScope').value) || 'WEEK';
    const wkStart = scope === 'WEEK' ? S.wkS : null;
    const wkEnd = scope === 'WEEK' ? (S.wkS + 6) : null;
    const puF = $('fPU').value;
    const stF = $('fSt').value;
    const q = C.K($('fSearch').value);

    const puProg = C.computeStatusByPU(
      S.sp.styles, S.conso.byStyle, S.newStylesMeta, S.savedStyles, pusOfStyle,
      { wkStart, wkEnd, inclBase: S.inclBase, reviews: S.reviews }
    );
    S._lastStatusProg = puProg;

    const renderPuCard = (s, isTotal) => {
      const tagCls = s.pct >= 100 ? 't-ok' : s.pct >= 50 ? 't-warn' : 't-bad';
      const wOk = s.total > 0 ? (s.complete / s.total * 100).toFixed(1) : '0';
      const wWt = s.total > 0 ? (s.waiting / s.total * 100).toFixed(1) : '0';
      const wMk = s.total > 0 ? (s.mk023 / s.total * 100).toFixed(1) : '0';
      const wCs = s.total > 0 ? (s.costing / s.total * 100).toFixed(1) : '0';
      const isSelected = isTotal ? !puF : (puF === s.pu);
      const title = isTotal ? t('stAllPuTitle') : s.pu;
      return `<div class="kpi pu-card${isSelected ? ' on' : ''}" data-pu="${isTotal ? '' : esc(s.pu)}">
        <div class="row"><b style="font-size:15px">${esc(title)}</b><span class="tag ${tagCls}" style="margin-left:auto">${esc(t('stPctDone', s.pct))}</span></div>
        <div class="big">${s.complete} / ${s.total}</div>
        <div class="muted small">${esc(t('stComplete'))}</div>
        <div class="bar">
          <i class="b-ok" style="width:${wOk}%" title="${esc(t('stComplete'))}: ${s.complete} (MK026: ${s.mk026}, IE: ${s.ieSaved})"></i>
          <i class="b-wait" style="width:${wWt}%" title="${esc(t('stWaiting'))}: ${s.waiting}"></i>
          <i class="b-mk" style="width:${wMk}%" title="${esc(t('stMk023'))}: ${s.mk023}"></i>
          <i class="b-cs" style="width:${wCs}%" title="${esc(t('stCosting'))}: ${s.costing}"></i>
        </div>
        <div class="pu-counts">
          <span style="color:var(--ok)">● ${esc(t('stComplete'))}: <b>${s.complete}</b></span>
          <span style="color:#7c3aed">● ${esc(t('stWaiting'))}: <b>${s.waiting}</b></span>
          <span style="color:var(--info)">● MK023: <b>${s.mk023}</b></span>
          <span style="color:var(--warn)">● Costing: <b>${s.costing}</b></span>
          ${s.other ? `<span class="muted">● ${esc(t('stOther'))}: <b>${s.other}</b></span>` : ''}
        </div>
      </div>`;
    };

    const cards = [];
    if (puProg.byPu.length > 1) cards.push(renderPuCard(puProg.totals, true));
    puProg.byPu.forEach(s => cards.push(renderPuCard(s, false)));
    $('stKpis').innerHTML = cards.length ? cards.join('') : `<div class="muted">${esc(t('noStyles'))}</div>`;

    $('stKpis').querySelectorAll('.pu-card').forEach(card => {
      card.onclick = () => {
        const targetPu = card.dataset.pu || '';
        $('fPU').value = ($('fPU').value === targetPu && targetPu !== '') ? '' : targetPu;
        renderStatus();
      };
    });

    const all = getStatusRows(puF, scope);
    const rows = all.filter(it => {
      if (stF && it.stage !== stF) return false;
      if (q && !C.K(it.style).includes(q)) return false;
      return true;
    });
    S._lastStatusRows = rows;

    $('stCount').textContent = `${rows.length} / ${all.length}`;
    $('stTable').innerHTML = `<table><thead><tr>
      <th>PU</th><th>Style No</th><th>${esc(t('firstDateCol'))}</th><th>${esc(t('linesCol'))}</th><th>${esc(t('statusCol'))}</th>
      <th class="n">${esc(t('opsCol'))}</th><th class="n">${esc(t('matchedCol'))}</th><th class="n">${esc(t('needCol'))}</th>
      <th class="n">${esc(t('verA'))}</th><th class="n">${esc(t('kpiFinal'))}</th><th class="n">${esc(t('saving'))}</th><th class="n">${esc(t('savingPct'))}</th><th>${esc(t('savedBy'))}</th>
    </tr></thead><tbody>` + rows.map(r => {
      const tag = r.stage === 'COMPLETE' ? `<span class="tag t-ok">${esc(r.stageLabel)}</span>`
        : r.stage === 'WAITING' ? `<span class="tag t-wait">⏳ ${esc(r.stageLabel)}</span>`
        : r.stage === 'MK023' ? `<span class="tag t-info">${esc(r.stageLabel)}</span>`
        : r.stage === 'COSTING' ? `<span class="tag t-warn">${esc(r.stageLabel)}</span>`
        : `<span class="tag">${esc(r.stageLabel)}</span>`;
      return `<tr style="cursor:pointer" data-sk="${esc(r.key)}">
        <td class="small">${esc(r.pu)}</td>
        <td><b>${esc(r.style)}</b></td>
        <td>${esc(C.fmtDate(r.firstDate))}</td>
        <td class="small">${esc(r.firstLines.join(', '))}</td>
        <td>${tag}</td>
        <td class="n">${r.opsCount || '—'}</td>
        <td class="n">${r.opsCount ? r.inLibCount : '—'}</td>
        <td class="n">${r.opsCount ? r.needSavingCount : '—'}</td>
        <td class="n">${fmtN(r.totalVerA, 3)}</td>
        <td class="n">${fmtN(r.totalFinal, 3)}</td>
        <td class="n" style="color:var(--ok)">${r.totalSaving > 0 ? '-' + fmtN(r.totalSaving, 3) : '—'}</td>
        <td class="n">${r.totalSaving > 0 ? fmtPct(r.savingPct) : '—'}</td>
        <td class="small">${esc(r.savedBy)}</td>
      </tr>`;
    }).join('') + `</tbody></table>`;

    $('stTable').querySelectorAll('tbody tr').forEach(tr => {
      tr.onclick = () => openStyleInCheck(tr.dataset.sk);
    });
  }

  /* ================= TAB 4: ACTIVITY ================= */
  function renderActivity() {
    const users = [...new Set(S.acts.map(a => a.user).filter(Boolean))].sort();
    const acts = [...new Set(S.acts.map(a => a.action).filter(Boolean))].sort();
    const curU = $('aUser').value, curA = $('aAct').value;
    $('aUser').innerHTML = `<option value="">${esc(t('allUsers'))}</option>` + users.map(u => `<option value="${esc(u)}">${esc(u)}</option>`).join('');
    $('aAct').innerHTML = `<option value="">${esc(t('allActs'))}</option>` + acts.map(a => `<option value="${esc(a)}">${esc(a)}</option>`).join('');
    if (users.includes(curU)) $('aUser').value = curU;
    if (acts.includes(curA)) $('aAct').value = curA;

    const uF = $('aUser').value, aF = $('aAct').value, q = C.K($('aSearch').value);
    const filtered = S.acts.filter(x => {
      if (uF && x.user !== uF) return false;
      if (aF && x.action !== aF) return false;
      if (q && !C.K(x.style).includes(q) && !C.K(x.detail).includes(q)) return false;
      return true;
    });

    $('aCount').textContent = `${filtered.length} entries`;
    $('aTable').innerHTML = `<table><thead><tr>
      <th>Time</th><th>User</th><th>Role</th><th>Action</th><th>Style</th><th>Details</th>
    </tr></thead><tbody>` + filtered.slice(0, 300).map(x => `<tr>
      <td class="small">${esc(dtFmt(x.at))}</td>
      <td><b>${esc(x.user)}</b></td>
      <td class="small">${esc(x.role)}</td>
      <td><span class="tag t-info">${esc(x.action)}</span></td>
      <td>${esc(x.style)}</td>
      <td class="small">${esc(x.detail)}</td>
    </tr>`).join('') + `</tbody></table>`;
  }

  /* ================= EXPORTS ================= */
  function exportAoa(sheetName, fileName, aoa) {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const colW = [];
    for (let r = 0; r < Math.min(aoa.length, 500); r++) {
      const row = aoa[r] || [];
      for (let c = 0; c < row.length; c++) {
        const s = String(row[c] ?? '');
        let w = 0;
        for (let i = 0; i < s.length; i++) w += s.charCodeAt(i) > 255 ? 2.1 : 1;
        colW[c] = Math.min(60, Math.max(colW[c] || 10, Math.ceil(w) + 3));
      }
    }
    if (colW.length) ws['!cols'] = colW.map(wch => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
    XLSX.writeFile(wb, fileName);
  }

  async function exportCurrentStyle() {
    if (!S.sel || !S.draft) return;
    const lockInfo = isStyleLockedByReview(S.sel);
    if (lockInfo.locked) {
      toast(t('revLockedMsg'), 'warn');
      return;
    }
    const rec = getStyleRec(S.sel) || {};
    const nsMeta = S.newStylesMeta[S.sel] || null;
    const styleName = rec.style || S.sel;
    const todayIso = C.fmtIsoDate(C.todaySerial());
    const ets = C.buildEtsExportSheetData(styleName, S.draft.rows, {
      customer: rec.customer || '',
      userName: S.user ? S.user.name : '',
      effDate: todayIso,
      version: 'A',
      dataSource: nsMeta ? (nsMeta.dataSource || '') : ''
    });

    if (typeof ExcelJS === 'undefined') {
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet(ets.aoa);
      ws['!merges'] = ets.merges;
      ws['!cols'] = ets.cols;
      if (ets.rowHeights) ws['!rows'] = ets.rowHeights;
      XLSX.utils.book_append_sheet(wb, ws, ets.sheetName);
      XLSX.writeFile(wb, ets.fileName);
      return;
    }

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(ets.sheetName);
    const THIN = { style: 'thin', color: { argb: 'FF000000' } };
    const ALL_THIN = { top: THIN, bottom: THIN, left: THIN, right: THIN };
    const opStart = 11;
    const opEnd = 10 + (ets.summary ? ets.summary.opCount : 0);

    ets.aoa.forEach((rowArr, rIdx) => {
      const rNum = rIdx + 1;
      const row = ws.getRow(rNum);
      if (ets.rowHeights && ets.rowHeights[rIdx]) row.height = ets.rowHeights[rIdx].hpt;
      (rowArr || []).forEach((val, cIdx) => {
        if (val !== undefined && val !== '') row.getCell(cIdx + 1).value = val;
      });
    });

    // Apply exact ETS template merges
    (ets.merges || []).forEach(m => {
      try {
        ws.mergeCells(m.s.r + 1, m.s.c + 1, m.e.r + 1, m.e.c + 1);
      } catch (e) {}
    });

    // Style Rows 1-3 (Title block: 宋体 12/10 bold centered)
    ws.getCell('A1').font = { name: '宋体', size: 12, bold: true };
    ws.getCell('A1').alignment = { horizontal: 'center', vertical: 'center' };
    ws.getCell('A2').font = { name: '宋体', size: 10, bold: true };
    ws.getCell('A2').alignment = { horizontal: 'center', vertical: 'center' };
    ws.getCell('A3').font = { name: '宋体', size: 10, bold: true };
    ws.getCell('A3').alignment = { horizontal: 'center', vertical: 'center' };

    // Style Rows 4-7 (Metadata header: 宋体 9)
    for (let r = 4; r <= 7; r++) {
      for (let c = 1; c <= 16; c++) {
        const cell = ws.getCell(r, c);
        cell.font = { name: '宋体', size: 9, bold: r === 4 && c === 10 };
        cell.alignment = { horizontal: 'left', vertical: 'center' };
      }
    }

    // Style Rows 8-9 (Table header: 宋体 9 centered, wrapText, thin black borders)
    for (let r = 8; r <= 9; r++) {
      for (let c = 1; c <= 16; c++) {
        const cell = ws.getCell(r, c);
        cell.font = { name: '宋体', size: 9, bold: true };
        cell.alignment = { horizontal: 'center', vertical: 'center', wrapText: true };
        cell.border = ALL_THIN;
      }
    }

    // Style Operation Rows (R11..opEnd: 宋体 9, thin borders, proper alignments & number formats)
    const centerCols = new Set([1, 4, 5, 6, 7, 13, 14, 16]);
    const samCols = new Set([8, 10]);
    const intCols = new Set([9, 11, 12]);
    for (let r = opStart; r <= opEnd; r++) {
      for (let c = 1; c <= 16; c++) {
        const cell = ws.getCell(r, c);
        cell.font = { name: '宋体', size: 9 };
        cell.border = ALL_THIN;
        if (samCols.has(c)) {
          cell.alignment = { horizontal: 'right', vertical: 'top' };
          cell.numFmt = '0.0000';
        } else if (intCols.has(c)) {
          cell.alignment = { horizontal: 'right', vertical: 'top' };
          cell.numFmt = '0';
        } else if (centerCols.has(c)) {
          cell.alignment = { horizontal: 'center', vertical: 'top', wrapText: true };
        } else {
          cell.alignment = { horizontal: 'left', vertical: 'top', wrapText: true };
        }
      }
    }

    // Style Footer rows (department subtotals, grand totals with live Excel formulas, machine summary)
    for (let r = opEnd + 1; r <= ets.aoa.length; r++) {
      const aVal = String(ws.getCell(r, 1).value || '');
      const isHdr = aVal.startsWith('*部门:') || aVal === '总计' || aVal.startsWith('机器');
      for (let c = 1; c <= 16; c++) {
        const cell = ws.getCell(r, c);
        if (cell.value !== null && cell.value !== undefined && cell.value !== '') {
          cell.font = { name: '宋体', size: 9, bold: isHdr };
          cell.alignment = { horizontal: c === 1 ? 'left' : (typeof cell.value === 'number' ? 'right' : 'left'), vertical: 'center', wrapText: true };
          if (typeof cell.value === 'number') cell.numFmt = '0.0000';
        }
      }
      if (opEnd >= opStart) {
        if (aVal === '大码总 SAM:') {
          ws.getCell(r, 3).value = { formula: `SUM(H${opStart}:H${opEnd})`, result: ets.summary.totalSam };
          ws.getCell(r, 3).numFmt = '0.0000';
        } else if (aVal === '小码总 SAM:') {
          ws.getCell(r, 3).value = { formula: `SUM(J${opStart}:J${opEnd})`, result: ets.summary.totalSmallSam };
          ws.getCell(r, 3).numFmt = '0.0000';
        } else if (aVal === '大码总 C&M:') {
          ws.getCell(r, 3).value = { formula: `SUMIF(F${opStart}:F${opEnd},"Y",H${opStart}:H${opEnd})`, result: ets.summary.totalCm };
          ws.getCell(r, 3).numFmt = '0.0000';
        } else if (aVal === '小码总 C&M:') {
          ws.getCell(r, 3).value = { formula: `SUMIF(F${opStart}:F${opEnd},"Y",J${opStart}:J${opEnd})`, result: ets.summary.totalSmallCm };
          ws.getCell(r, 3).numFmt = '0.0000';
        }
      }
    }

    (ets.cols || []).forEach((col, i) => { ws.getColumn(i + 1).width = col.wch; });
    const buf = await wb.xlsx.writeBuffer();
    downloadExcelBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), ets.fileName);
  }

  function exportLibrary() {
    const aoa = [['Department', 'OPN Code', 'Opn Name', 'Machine', 'Type', 'MK023', 'MK026 SAM', 'Saving Balance', '% Saving', 'MK026 Eff Date', 'Source', 'Saved By', 'Saved Date', 'Source Style', 'Remark']];
    S.coreLib.list.forEach(x => {
      aoa.push([x.dept, x.code, x.opName, x.machine, x.type, x.verA, x.mk, x.saving, x.savingPct, x.effDate, x.source, x.savedBy, x.savedDate, x.sourceStyle, x.remark]);
    });
    exportAoa('Core Library', `SAM_Core_Library_${C.fmtIsoDate(C.todaySerial())}.xlsx`, aoa);
  }

  function exportIeAdditions() {
    const ieOnly = S.coreLib.list.filter(x => x.source === 'IE Saving');
    if (!ieOnly.length) { toast('No IE Saving additions yet.', 'warn'); return; }
    const aoa = [['Department', 'GxCode', 'Opn Name', 'Machine', 'Type', 'Version A SAM', 'MK026 SAM', 'Saving Delta', 'Saving %', 'Saved Date', 'Saved By', 'Source Style', 'Remark']];
    ieOnly.forEach(x => {
      aoa.push([x.dept, x.code, x.opName, x.machine, x.type, x.verA, x.mk, x.saving, x.savingPct, x.savedDate, x.savedBy, x.sourceStyle, x.remark]);
    });
    exportAoa('IE Saved Library', `IE_Saved_Library_${C.fmtIsoDate(C.todaySerial())}.xlsx`, aoa);
  }

  function exportStatus() {
    const wb = XLSX.utils.book_new();
    const prog = S._lastStatusProg;
    if (prog && prog.byPu.length) {
      const s1 = [['PU', 'Total Styles', 'Complete Saving', 'MK026', 'IE Saved', 'Waiting Approval', 'MK023 (DB1)', 'Costing (DB2)', 'Other', '% Done']];
      prog.byPu.forEach(p => s1.push([p.pu, p.total, p.complete, p.mk026, p.ieSaved, p.waiting || 0, p.mk023, p.costing, p.other, p.pct]));
      const t0 = prog.totals;
      s1.push(['TOTAL', t0.total, t0.complete, t0.mk026, t0.ieSaved, t0.waiting || 0, t0.mk023, t0.costing, t0.other, t0.pct]);
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s1), 'Progress by PU');
    }
    const rows = S._lastStatusRows || getStatusRows($('fPU').value, ($('fScope') && $('fScope').value) || 'WEEK');
    const aoa = [['PU', 'StyleNo', 'First Date', 'Lines', 'Stage', 'Total Ops', 'In Library', 'Need Saving', 'Version A SAM', 'Final SAM', 'Total Saving', 'Saving %', 'Saved By']];
    rows.forEach(r => {
      aoa.push([r.pu, r.style, C.fmtDate(r.firstDate), r.firstLines.join(', '), r.stageLabel, r.opsCount, r.inLibCount, r.needSavingCount, r.totalVerA ?? '', r.totalFinal ?? '', r.totalSaving, r.savingPct, r.savedBy]);
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Styles Status');
    XLSX.writeFile(wb, `SAM_Saving_Status_${C.fmtIsoDate(C.todaySerial())}.xlsx`);
  }

  function exportActivity() {
    const aoa = [['Time', 'User', 'Role', 'Action', 'Style', 'Details']];
    S.acts.forEach(x => aoa.push([x.at, x.user, x.role, x.action, x.style, x.detail]));
    exportAoa('Activity', `SAM_Saving_Activity_${C.fmtIsoDate(C.todaySerial())}.xlsx`, aoa);
  }

  /* ================= PLAN LOADING & STYLE IMPORT ================= */
  async function handlePlanFile(file) {
    setBusy(true);
    try {
      const wb = await readWbFromFile(file);
      const preferred = findSheetCI(wb, 'Plan') || findSheetCI(wb, 'MasterPlan-Full') || findSheetCI(wb, 'Report') || wb.SheetNames[0];
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[preferred], { header: 1, raw: true, defval: null });
      const plan = C.parseMasterPlanRows(aoa);
      const loadId = new Date().toISOString();
      const res = C.updateStylePlan(S.sp, plan, loadId, { file: file.name, by: S.user ? S.user.name : '' });
      S.sp = res.sp;
      await saveDailyHistory(plan.daily);
      rebuildLibrary();

      // Jump week selector to plan start if current week has no styles
      if (plan.start && !getWeekStyles('').length) {
        S.wkS = C.weekStart(plan.start);
      }

      if (!S.localMode && S.dataDir) {
        const ssDir = await getSubDir('');
        await writeText(ssDir, 'style_plan.json', JSON.stringify(S.sp));
      }
      await logActivity('LOAD_PLAN', '', `${file.name} (${Object.keys(plan.styles).length} styles, ${res.newStyles} new)`);
      toast(t('planLoaded', Object.keys(plan.styles).length, res.newStyles), 'ok');
      renderAll();
    } catch (e) {
      toast('Master Plan error: ' + e.message, 'err');
    } finally {
      setBusy(false);
    }
  }

  async function handleStyleImportFile(file) {
    setBusy(true);
    try {
      const wb = await readWbFromFile(file);
      const sh = findSheetCI(wb, 'New Style Ops') || findSheetCI(wb, 'Data Conso') || wb.SheetNames[0];
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[sh], { header: 1, raw: true, defval: null });
      const curRec = S.sel ? getStyleRec(S.sel) : null;
      const fallback = curRec ? curRec.style : '';
      const imported = C.parseStyleImportRows(aoa, fallback);
      let totalOps = 0, stCount = 0;
      for (const [sk, obj] of Object.entries(imported)) {
        S.importedStyles[sk] = obj;
        totalOps += obj.ops.length;
        stCount++;
      }
      await logActivity('IMPORT_OPS', fallback, `${file.name}: ${totalOps} ops for ${stCount} style(s)`);
      toast(t('importOk', totalOps, stCount), 'ok');
      if (S.sel) selectStyle(S.sel);
      renderSidebar();
    } catch (e) {
      toast('Import error: ' + e.message, 'err');
    } finally {
      setBusy(false);
    }
  }

  /* ================= SETUP & LOGIN FLOW ================= */
  function updateSetupLabels() {
    const dirTxt = S.dataDir ? (t('dirSet') + S.dataDir.name) : t('dirNotSet');
    const dbTxt = S.dbHandle ? (t('dbSet') + S.dbHandle.name) : (S.dbFileObj ? (t('dbSet') + S.dbFileObj.name) : t('dbNotSet'));
    $('lgDir').textContent = dirTxt;
    $('stDir').textContent = dirTxt;
    $('lgDirBtn').textContent = S.dataDir ? t('change') : t('choose');
    $('lgDb').textContent = dbTxt;
    $('stDb').textContent = dbTxt;
    $('lgDbBtn').textContent = (S.dbHandle || S.dbFileObj) ? t('change') : t('choose');
  }

  async function pickDataDir() {
    if (!window.showDirectoryPicker) { toast('Please use Chrome or Edge for shared folder access.', 'err'); return; }
    try {
      const h = await window.showDirectoryPicker({ id: 'ssData', mode: 'readwrite' });
      S.dataDir = h;
      await idb.set('dataDir', h);
      updateSetupLabels();
    } catch (e) { if (e.name !== 'AbortError') toast(e.message, 'err'); }
  }

  async function pickCentralDb() {
    if (window.showOpenFilePicker) {
      try {
        const [h] = await window.showOpenFilePicker({ id: 'ssDb', types: [{ description: 'Excel', accept: { 'application/vnd.ms-excel': ['.xlsm', '.xlsx', '.xlsb'] } }] });
        S.dbHandle = h;
        S.dbFileObj = null;
        await idb.set('dbHandle', h);
        updateSetupLabels();
        if (S.user) { setBusy(true); await loadCentralDb(await h.getFile()); renderAll(); setBusy(false); }
      } catch (e) { if (e.name !== 'AbortError') toast(e.message, 'err'); }
    } else {
      $('hiddenDbInput').value = '';
      $('hiddenDbInput').click();
    }
  }

  async function startSession(localQuick) {
    const name = $('lgName').value.trim();
    if (!name) { toast(t('enterName'), 'warn'); return; }
    S.localMode = !!localQuick;

    if (!S.localMode) {
      if (!S.dataDir) { toast(t('pickDirOrLocal'), 'warn'); return; }
      if (!S.dbHandle && !S.dbFileObj) { toast(t('pickDbFirst'), 'warn'); return; }
      if (!(await ensurePerm(S.dataDir, 'readwrite'))) { toast('Permission denied for shared folder.', 'err'); return; }
      if (S.dbHandle && !(await ensurePerm(S.dbHandle, 'read'))) { toast('Permission denied for SAM Saving Template.', 'err'); return; }
    }

    const userPu = ($('lgPu') && $('lgPu').value) || 'PU1';
    localStorage.setItem('ssName', name);
    localStorage.setItem('ssRole', S.role);
    localStorage.setItem('ssUserPu', userPu);
    S.user = { name, role: S.role, pu: userPu };
    $('login').hidden = true;

    setBusy(true);
    try {
      await loadSharedData();
      if (S.dbHandle) await loadCentralDb(await S.dbHandle.getFile());
      else if (S.dbFileObj) await loadCentralDb(S.dbFileObj);
      else if (S.localMode) toast('Quick Test ready! Click ⚙ to pick SAM Saving Template.xlsm and "📥 Load plan" to load Master Plan.', 'info');
      renderAll();
    } catch (e) {
      toast('Load error: ' + e.message, 'err');
    } finally {
      setBusy(false);
    }
  }

  function switchTab(tab) {
    S.tab = tab;
    document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    ['check', 'library', 'dashboard', 'costing', 'reviews', 'detail', 'status', 'activity'].forEach(id => { $('tab-' + id).hidden = (id !== tab); });
    renderAll();
  }

  /* ================= LINE FILTER PANEL ================= */
  function renderLinePanel() {
    const lines = allLinesInPU(S.pu);
    const q = C.K($('lineSearch').value);
    const vis = lines.filter(l => !q || C.K(l).includes(q));
    $('lineGrid').innerHTML = vis.map(l => {
      const checked = !S.myLines || S.myLines.has(l);
      return `<label><input type="checkbox" value="${esc(l)}"${checked ? ' checked' : ''}>${esc(l)}</label>`;
    }).join('');
    $('lineGrid').querySelectorAll('input').forEach(cb => {
      cb.onchange = () => {
        if (!S.myLines) S.myLines = new Set(lines);
        if (cb.checked) S.myLines.add(cb.value); else S.myLines.delete(cb.value);
        renderSidebar();
      };
    });
  }

  /* ================= BOOTSTRAP ================= */
  async function init() {
    $('lgName').value = localStorage.getItem('ssName') || '';
    const savedUserPu = localStorage.getItem('ssUserPu');
    if (savedUserPu && $('lgPu')) {
      if (![...$('lgPu').options].some(o => o.value === savedUserPu)) {
        const opt = document.createElement('option');
        opt.value = savedUserPu; opt.textContent = savedUserPu;
        $('lgPu').insertBefore(opt, $('lgPu').firstChild);
      }
      $('lgPu').value = savedUserPu;
    }
    document.querySelectorAll('[data-role]').forEach(b => {
      b.classList.toggle('on', b.dataset.role === S.role);
      b.onclick = () => {
        S.role = b.dataset.role;
        document.querySelectorAll('[data-role]').forEach(x => x.classList.toggle('on', x.dataset.role === S.role));
      };
    });

    document.querySelectorAll('.lang button').forEach(b => {
      b.onclick = () => { LANG = b.dataset.lang; localStorage.setItem('ssLang', LANG); applyLang(); };
    });

    // Restore saved handles from IndexedDB
    try {
      S.dataDir = await idb.get('dataDir') || null;
      S.dbHandle = await idb.get('dbHandle') || null;
    } catch (e) {}

    $('lgDirBtn').onclick = pickDataDir;
    $('stDirBtn').onclick = pickDataDir;
    $('lgDbBtn').onclick = pickCentralDb;
    $('stDbBtn').onclick = pickCentralDb;
    $('lgStart').onclick = () => startSession(false);
    $('lgQuick').onclick = () => startSession(true);

    $('btnSettings').onclick = () => {
      if ($('stPu') && S.user && S.user.pu) $('stPu').value = S.user.pu;
      $('stBase').checked = S.inclBase; $('stOnlyNew').checked = S.onlyNewStyles; updateSetupLabels(); $('settings').hidden = false;
    };
    if ($('stPu')) $('stPu').onchange = e => {
      if (S.user) S.user.pu = e.target.value;
      localStorage.setItem('ssUserPu', e.target.value);
      renderAll();
    };
    $('stClose').onclick = () => { $('settings').hidden = true; };
    $('stBase').onchange = e => { S.inclBase = e.target.checked; localStorage.setItem('ssBase', S.inclBase ? 'Y' : 'N'); renderAll(); };
    $('stOnlyNew').onchange = e => { S.onlyNewStyles = e.target.checked; localStorage.setItem('ssOnlyNew', S.onlyNewStyles ? 'Y' : 'N'); renderAll(); };
    $('btnLogout').onclick = () => { S.user = null; $('login').hidden = false; };

    $('vbaClose').onclick = () => { $('vbaModal').hidden = true; };
    $('vbaCopy').onclick = async () => { await copyText(VBA_SNIPPET); toast(t('copied'), 'ok'); };

    document.querySelectorAll('.tabs button').forEach(b => { b.onclick = () => switchTab(b.dataset.tab); });

    $('wkPrev').onclick = () => { S.wkS -= 7; renderAll(); };
    $('wkNext').onclick = () => { S.wkS += 7; renderAll(); };
    $('wkToday').onclick = () => { S.wkS = C.weekStart(C.todaySerial()); renderAll(); };

    $('btnReload').onclick = async () => {
      setBusy(true);
      try {
        await loadSharedData();
        if (S.dbHandle && await ensurePerm(S.dbHandle, 'read')) await loadCentralDb(await S.dbHandle.getFile());
        else if (S.dbFileObj) await loadCentralDb(S.dbFileObj);
        if (S.sel) selectStyle(S.sel);
        renderAll();
      } catch (e) { toast('Refresh error: ' + e.message, 'err'); }
      finally { setBusy(false); }
    };

    $('btnPlan').onclick = () => { $('hiddenPlanInput').value = ''; $('hiddenPlanInput').click(); };
    $('hiddenPlanInput').onchange = e => { if (e.target.files[0]) handlePlanFile(e.target.files[0]); };
    $('hiddenDbInput').onchange = async e => {
      const f = e.target.files[0];
      if (!f) return;
      S.dbFileObj = f; S.dbHandle = null;
      updateSetupLabels();
      if (S.user) { setBusy(true); await loadCentralDb(f); renderAll(); setBusy(false); }
    };
    $('hiddenImportInput').onchange = e => { if (e.target.files[0]) handleStyleImportFile(e.target.files[0]); };

    $('pu').onchange = e => { S.pu = e.target.value; S.myLines = null; renderSidebar(); };
    $('stSearch').oninput = renderSidebar;
    $('stFilter').onchange = renderSidebar;
    $('btnLines').onclick = () => { $('linePanel').hidden = !$('linePanel').hidden; if (!$('linePanel').hidden) renderLinePanel(); };
    $('lineSearch').oninput = renderLinePanel;
    $('lnAll').onclick = () => { S.myLines = null; renderLinePanel(); renderSidebar(); };
    $('lnNone').onclick = () => { S.myLines = new Set(); renderLinePanel(); renderSidebar(); };
    $('lnDone').onclick = () => { $('linePanel').hidden = true; };

    $('libDept').onchange = () => { S.libLimit = 200; renderLibrary(); };
    $('libSrc').onchange = () => { S.libLimit = 200; renderLibrary(); };
    $('libSearch').oninput = () => { S.libLimit = 200; renderLibrary(); };
    $('btnExpLib').onclick = exportLibrary;
    $('btnExpIeAdds').onclick = exportIeAdditions;

    $('dPU').onchange = renderDashboard;
    $('dDept').onchange = renderDashboard;
    $('dGroup').onchange = renderDashboard;
    $('dScope').onchange = renderDashboard;
    $('dMode').onchange = renderDashboard;
    $('btnExpDash').onclick = exportDashboard;

    $('cPU').onchange = renderCostingStatus;
    $('cStage').onchange = renderCostingStatus;
    $('cMaxDays').onchange = renderCostingStatus;
    $('cSearch').oninput = renderCostingStatus;
    $('btnExpCost').onclick = exportCostingStatus;

    if ($('rTargetPu')) $('rTargetPu').onchange = renderReviews;
    if ($('rStatus')) $('rStatus').onchange = renderReviews;
    if ($('rSearch')) $('rSearch').oninput = renderReviews;

    $('detStyle').oninput = () => { S.detLimit = 250; renderStyleDetail(); };
    $('detOp').oninput = () => { S.detLimit = 250; renderStyleDetail(); };
    $('detDept').onchange = () => { S.detLimit = 250; renderStyleDetail(); };
    $('detPU').onchange = () => { S.detLimit = 250; renderStyleDetail(); };
    $('detStatus').onchange = () => { S.detLimit = 250; renderStyleDetail(); };
    $('btnExpDet').onclick = exportStyleDetail;

    if ($('fScope')) $('fScope').onchange = renderStatus;
    $('fPU').onchange = renderStatus;
    $('fSt').onchange = renderStatus;
    $('fSearch').oninput = renderStatus;
    $('btnExpStatus').onclick = exportStatus;
    $('btnCopyMissAll').onclick = async () => {
      const miss = getWeekStyles($('fPU').value).filter(x => x.status === 'NEED_LOAD').map(x => x.style);
      if (!miss.length) { toast('No missing styles for this week!', 'ok'); return; }
      await copyText(miss.join('\n'));
      toast(t('copied') + ` (${miss.length} missing styles)`, 'ok');
    };

    $('aUser').onchange = renderActivity;
    $('aAct').onchange = renderActivity;
    $('aSearch').oninput = renderActivity;
    $('btnExpAct').onclick = exportActivity;

    applyLang();
  }

  init();
})();
