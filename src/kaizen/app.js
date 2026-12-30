/* ============================================================================
 * Kaizen Management Application UI (IED Tool Box)
 * ============================================================================ */
(function () {
  'use strict';
  var C = window.KZCore;
  var EX = window.KZExport;

  /* ---- State ---- */
  var S = {
    lang: (function () {
      try { var l = localStorage.getItem('ie_site_lang') || localStorage.getItem('kz_lang'); return l === 'en' ? 'en' : 'vi'; } catch (e) { return 'vi'; }
    })(),
    user: { id: '', name: '', role: 'officer', pu: 'PU1', dept: 'IED' },
    dataDir: null,
    pus: C.DEFAULT_CONFIG.defaultPUs.slice(),
    cfg: Object.assign({}, C.DEFAULT_CONFIG),
    items: [],
    historyCodes: [],
    kpCounter: {},
    samWbRecords: [],
    samWbName: '',
    samFileHandle: null,
    prevKzDir: null,
    prevKzStats: null,
    prevFiles: {},
    prevDetailCache: {},
    videoDir: null,
    samLookup: { styles: [], stylesByKey: {}, ops: [], opsByCode: {}, opsByStyle: {}, machines: C.DEFAULT_CONFIG.defaultMachines.slice() },
    pickStyleVal: '',
    gsdTab: 'all',
    tab: 'form',
    qFilter: 'pending',
    sumSub: 'approved',
    sumPu: '',
    sumMonth: '',
    sumTier: '',
    sumSearch: '',
    form: null,
    drawerId: null,
    mediaUrls: {}
  };

  /* ---- Helpers ---- */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function t(k, vars) {
    var dict = window.KZ_I18N[S.lang] || window.KZ_I18N.vi;
    var s = dict[k] !== undefined ? dict[k] : (window.KZ_I18N.vi[k] || k);
    if (vars) Object.keys(vars).forEach(function (vk) { s = s.replace('{' + vk + '}', vars[vk]); });
    return s;
  }
  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.style.display = 'block';
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.style.display = 'none'; }, 3200);
  }
  var busyCount = 0, busyTimer = null, busyShownAt = 0;
  function busyOn(label) {
    busyCount++;
    $('busyTxt').textContent = label || t('busyLoading');
    if (busyCount === 1) {
      clearTimeout(busyTimer);
      busyTimer = setTimeout(function () {
        if (busyCount > 0) {
          busyShownAt = Date.now();
          $('busyBar').style.display = 'block';
          $('busyPill').style.display = 'flex';
        }
      }, 250);
    }
  }
  function busyOff() {
    busyCount = Math.max(0, busyCount - 1);
    if (busyCount === 0) {
      clearTimeout(busyTimer);
      var elapsed = Date.now() - busyShownAt;
      var wait = $('busyPill').style.display === 'flex' ? Math.max(0, 500 - elapsed) : 0;
      setTimeout(function () {
        if (busyCount === 0) {
          $('busyBar').style.display = 'none';
          $('busyPill').style.display = 'none';
        }
      }, wait);
    }
  }

  /* ---- IndexedDB (remember data folder handle) ---- */
  var idb = {
    open: function () {
      return new Promise(function (res, rej) {
        var req = indexedDB.open('kaizen_ietools', 1);
        req.onupgradeneeded = function () { req.result.createObjectStore('kv'); };
        req.onsuccess = function () { res(req.result); };
        req.onerror = function () { rej(req.error); };
      });
    },
    get: async function (k) {
      try {
        var db = await idb.open();
        return await new Promise(function (res) {
          var tx = db.transaction('kv', 'readonly');
          var r = tx.objectStore('kv').get(k);
          r.onsuccess = function () { res(r.result); };
          r.onerror = function () { res(null); };
        });
      } catch (e) { return null; }
    },
    set: async function (k, v) {
      try {
        var db = await idb.open();
        await new Promise(function (res) {
          var tx = db.transaction('kv', 'readwrite');
          tx.objectStore('kv').put(v, k);
          tx.oncomplete = res; tx.onerror = res;
        });
      } catch (e) {}
    }
  };

  /* ---- File System Access API helpers ---- */
  async function getSubDir(parent, name, create) {
    try { return await parent.getDirectoryHandle(name, { create: !!create }); } catch (e) { return null; }
  }
  async function readText(dir, name) {
    try {
      var fh = await dir.getFileHandle(name);
      var f = await fh.getFile();
      return await f.text();
    } catch (e) { return null; }
  }
  async function writeText(dir, name, text) {
    var fh = await dir.getFileHandle(name, { create: true });
    var w = await fh.createWritable();
    await w.write(text);
    await w.close();
  }
  async function appendLine(dir, name, line) {
    var prev = (await readText(dir, name)) || '';
    await writeText(dir, name, prev + line + '\n');
  }
  async function readJson(dir, name, fallback) {
    var txt = await readText(dir, name);
    if (!txt) return fallback;
    try { return JSON.parse(txt); } catch (e) { return fallback; }
  }

  /* ---- LocalStorage fallback (when no data folder picked) ---- */
  function saveLocalState() {
    try {
      localStorage.setItem('kz_items_v1', JSON.stringify(S.items));
      localStorage.setItem('kz_hist_v1', JSON.stringify(S.historyCodes));
      localStorage.setItem('kz_cfg_v1', JSON.stringify(S.cfg));
      localStorage.setItem('kz_cnt_v1', JSON.stringify(S.kpCounter));
    } catch (e) {}
  }
  function loadLocalState() {
    try {
      var it = localStorage.getItem('kz_items_v1');
      if (it) S.items = JSON.parse(it);
      var hs = localStorage.getItem('kz_hist_v1');
      if (hs) S.historyCodes = JSON.parse(hs);
      var cf = localStorage.getItem('kz_cfg_v1');
      if (cf) S.cfg = Object.assign({}, C.DEFAULT_CONFIG, JSON.parse(cf));
      var cn = localStorage.getItem('kz_cnt_v1');
      if (cn) S.kpCounter = JSON.parse(cn);
    } catch (e) {}
  }

  /* ---- Data Folder Load & Save ---- */
  async function loadAllData() {
    busyOn(t('busyLoading'));
    try {
      if (!S.dataDir) {
        loadLocalState();
        updateStatusBar();
        return;
      }
      // 1. Canonical PUs from data/Linemapping.xlsx
      try {
        var lmFh = await S.dataDir.getFileHandle('Linemapping.xlsx');
        var lmBuf = await (await lmFh.getFile()).arrayBuffer();
        var lmWb = XLSX.read(lmBuf, { type: 'array' });
        var lmWs = lmWb.Sheets[lmWb.SheetNames[0]];
        var parsed = C.parseLineMap(XLSX.utils.sheet_to_json(lmWs, { header: 1 }));
        if (parsed.pus.length) S.pus = parsed.pus;
      } catch (e) {}

      // 2. SAM Saving lookup from data/sam_saving/
      try {
        var ssDir = await getSubDir(S.dataDir, 'sam_saving', false);
        var stylePlan = ssDir ? await readJson(ssDir, 'style_plan.json', null) : null;
        if (!stylePlan) stylePlan = await readJson(S.dataDir, 'style_plan.json', null);
        var savedStyles = [];
        var additions = [];
        if (ssDir) {
          var stDir = await getSubDir(ssDir, 'styles', false);
          if (stDir) {
            for await (var [fn, h] of stDir.entries()) {
              if (h.kind === 'file' && fn.endsWith('.json')) {
                var rec = await readJson(stDir, fn, null);
                if (rec) savedStyles.push(rec);
              }
            }
          }
          var addDir = await getSubDir(ssDir, 'additions', false);
          if (addDir) {
            for await (var [fn2, h2] of addDir.entries()) {
              if (h2.kind === 'file' && fn2.endsWith('.json')) {
                var aRec = await readJson(addDir, fn2, null);
                if (Array.isArray(aRec)) additions = additions.concat(aRec);
                else if (aRec) additions.push(aRec);
              }
            }
          }
          var legAdd = await readJson(ssDir, 'library_additions.json', null);
          if (Array.isArray(legAdd)) additions = additions.concat(legAdd);
        }
        S.samLookup = C.buildSamLookup(stylePlan, savedStyles, additions, S.samWbRecords);
        populateDatalists();
      } catch (e) {}

      // 3. Kaizen data from data/kaizen/
      var kzDir = await getSubDir(S.dataDir, 'kaizen', true);
      S.cfg = Object.assign({}, C.DEFAULT_CONFIG, await readJson(kzDir, 'config.json', {}));
      S.kpCounter = await readJson(kzDir, 'kp_counter.json', {});
      S.historyCodes = await readJson(kzDir, 'history_codes.json', []);

      var itemsDir = await getSubDir(kzDir, 'items', true);
      var loaded = [];
      for await (var [fn3, h3] of itemsDir.entries()) {
        if (h3.kind === 'file' && fn3.endsWith('.json')) {
          var item = await readJson(itemsDir, fn3, null);
          if (item && item.id) loaded.push(item);
        }
      }
      loaded.sort(function (a, b) { return String(b.updatedAt || b.kaizenDate || '').localeCompare(String(a.updatedAt || a.kaizenDate || '')); });
      S.items = loaded;
      updateStatusBar();
    } finally {
      busyOff();
    }
  }

  async function saveItem(item, actionName) {
    busyOn(t('busySaving'));
    try {
      item.updatedAt = new Date().toISOString();
      var idx = S.items.findIndex(function (x) { return x.id === item.id; });
      if (idx >= 0) S.items[idx] = item; else S.items.unshift(item);

      if (S.dataDir) {
        var kzDir = await getSubDir(S.dataDir, 'kaizen', true);
        var itemsDir = await getSubDir(kzDir, 'items', true);
        await writeText(itemsDir, item.id + '.json', JSON.stringify(item, null, 2));
        var actDir = await getSubDir(kzDir, 'activity', true);
        await appendLine(actDir, C.todayIso() + '.jsonl', JSON.stringify({
          at: item.updatedAt, by: S.user.name, role: S.user.role, pu: item.pu,
          action: actionName || 'SAVE', id: item.id, kpNo: item.kpNo || '', status: item.status
        }));
      } else {
        saveLocalState();
      }
      updateStatusBar();
    } finally {
      busyOff();
    }
  }

  async function saveMetaFiles(saveCfg, saveHist, saveCnt) {
    if (S.dataDir) {
      var kzDir = await getSubDir(S.dataDir, 'kaizen', true);
      if (saveCfg) await writeText(kzDir, 'config.json', JSON.stringify(S.cfg, null, 2));
      if (saveHist) await writeText(kzDir, 'history_codes.json', JSON.stringify(S.historyCodes));
      if (saveCnt) await writeText(kzDir, 'kp_counter.json', JSON.stringify(S.kpCounter, null, 2));
    } else {
      saveLocalState();
    }
  }

  async function deleteDraftItem(id) {
    S.items = S.items.filter(function (x) { return x.id !== id; });
    if (S.dataDir) {
      try {
        var kzDir = await getSubDir(S.dataDir, 'kaizen', false);
        var itemsDir = kzDir ? await getSubDir(kzDir, 'items', false) : null;
        if (itemsDir && itemsDir.removeEntry) await itemsDir.removeEntry(id + '.json');
      } catch (e) {}
    } else {
      saveLocalState();
    }
    updateStatusBar();
  }

  function openLightbox(src) {
    if (!src) return;
    $('lbImg').src = src;
    $('lightbox').hidden = false;
  }

  /* ---- Zero-Copy Video Linker & Shared Video Folder Resolver ---- */
  async function findFileInDir(rootDir, targetName, maxDepth) {
    if (!rootDir || !targetName) return null;
    var wanted = targetName.toLowerCase();
    async function walk(d, depth) {
      for await (var [fn, h] of d.entries()) {
        if (h.kind === 'file' && fn.toLowerCase() === wanted) return h;
        if (h.kind === 'directory' && depth < maxDepth) {
          var sub = await walk(h, depth + 1);
          if (sub) return sub;
        }
      }
      return null;
    }
    try { return await walk(rootDir, 0); } catch (e) { return null; }
  }

  async function resolveVideoByRelPath(rootDir, relPath) {
    if (!rootDir || !relPath) return null;
    var parts = relPath.split('/').filter(Boolean);
    var cur = rootDir;
    try {
      for (var i = 0; i < parts.length - 1; i++) {
        cur = await cur.getDirectoryHandle(parts[i]);
      }
      return await cur.getFileHandle(parts[parts.length - 1]);
    } catch (e) {
      // Fallback: search by basename in case video was moved to a subfolder
      return await findFileInDir(rootDir, parts[parts.length - 1], 4);
    }
  }

  function createVideoBlobUrl(fileObj, nameHint) {
    if (!fileObj) return '';
    var nm = String((fileObj && fileObj.name) || nameHint || '').toLowerCase();
    var tp = String((fileObj && fileObj.type) || '').toLowerCase();
    // Chrome/Edge reject video/quicktime (.mov) even when H.264/AAC — re-wrap as video/mp4 so HTML5 <video> plays it natively
    if (/\.mov$|\.qt$/.test(nm) || tp === 'video/quicktime' || !tp) {
      return URL.createObjectURL(new Blob([fileObj], { type: 'video/mp4' }));
    }
    return URL.createObjectURL(fileObj);
  }

  async function linkVideoHandleOrFile(fileHandle, fileObj) {
    // NEVER copy video bytes into data/kaizen/media/ — only store lightweight path/filename reference!
    var name = (fileObj && fileObj.name) || (fileHandle && fileHandle.name) || 'video.mp4';
    var blobUrl = fileObj ? createVideoBlobUrl(fileObj, name) : '';
    if (S.videoDir && fileHandle && S.videoDir.resolve) {
      try {
        var relParts = await S.videoDir.resolve(fileHandle);
        if (relParts && relParts.length) {
          var rel = relParts.join('/');
          if (blobUrl) S.mediaUrls['vdir:' + rel] = blobUrl;
          return { label: name.replace(/\.[^.]+$/, ''), ref: 'vdir:' + rel };
        }
      } catch (e) {}
    }
    if (blobUrl) S.mediaUrls['vfile:' + name] = blobUrl;
    return { label: name.replace(/\.[^.]+$/, ''), ref: 'vfile:' + name };
  }

  async function resolveVideoUrl(ref) {
    var v = C.cleanStr(ref);
    if (!v) return '';
    if (S.mediaUrls[v]) return S.mediaUrls[v];

    // 1. Legacy media: files (check data/kaizen/media first, then fallback to videoDir by basename)
    if (v.indexOf('media:') === 0) {
      var leg = await resolveMediaSrc(v);
      if (leg) return leg;
      v = 'vfile:' + v.slice(6);
    }

    // 2. Ensure videoDir is connected (prompt once if needed)
    if (v.indexOf('vdir:') === 0 || v.indexOf('vfile:') === 0) {
      var target = v.slice(v.indexOf(':') + 1);
      var baseName = target.split('/').pop();
      if (S.videoDir && S.videoDir.queryPermission) {
        try {
          if ((await S.videoDir.queryPermission({ mode: 'read' })) !== 'granted') {
            await S.videoDir.requestPermission({ mode: 'read' });
          }
        } catch (e) {}
      }
      if (!S.videoDir && window.showDirectoryPicker) {
        toast(t('vidNeedDir', { f: baseName }));
        try {
          var pickedDir = await window.showDirectoryPicker({ mode: 'read' });
          S.videoDir = pickedDir;
          await idb.set('videoDir', pickedDir);
          updateStatusBar();
        } catch (e) { return ''; }
      }
      if (S.videoDir) {
        var fh = v.indexOf('vdir:') === 0
          ? await resolveVideoByRelPath(S.videoDir, target)
          : await findFileInDir(S.videoDir, baseName, 4);
        if (fh) {
          var fObj = await fh.getFile();
          var url = createVideoBlobUrl(fObj, baseName);
          S.mediaUrls[v] = url;
          return url;
        }
      }
    }
    return '';
  }

  async function openVideoWindow(ref, title) {
    var v = C.cleanStr(ref);
    if (!v) return;
    if (/^https?:\/\//i.test(v)) {
      window.open(v, '_blank', 'noopener');
      return;
    }
    busyOn(t('busyLoading'));
    var src = '';
    try { src = await resolveVideoUrl(v); } finally { busyOff(); }
    if (!src) {
      if (/^file:|^\\\\|^\//i.test(v)) { window.open(v, '_blank', 'noopener'); return; }
      toast(t('vidNotFound', { f: v.replace(/^(vdir:|vfile:|media:)/, '') }));
      return;
    }
    var fileName = v.replace(/^(vdir:|vfile:|media:)/, '').split('/').pop() || 'kaizen-video.mp4';
    var isMov = /\.mov$|\.qt$/i.test(fileName);
    var win = window.open('', '_blank', 'width=980,height=660');
    if (!win) { toast('Popup blocked — please allow popups to open video.'); return; }
    win.document.write('<!doctype html><html><head><meta charset="utf-8"><title>' + esc(title || fileName)
      + '</title><style>body{margin:0;background:#09111e;color:#fff;font:14px Segoe UI,Arial;display:flex;flex-direction:column;height:100vh}'
      + 'header{padding:10px 16px;background:#0d2140;border-bottom:2px solid #0058a0;font-weight:600;display:flex;align-items:center;gap:10px}'
      + 'header a{margin-left:auto;background:#0058a0;color:#fff;text-decoration:none;padding:5px 12px;border-radius:6px;font-size:13px}'
      + '#warn{display:none;padding:10px 16px;background:#5c3d00;color:#ffe69c;font-size:13px;border-bottom:1px solid #997404}'
      + 'video{flex:1;width:100%;max-height:calc(100vh - 50px);background:#000}</style></head>'
      + '<body><header><span>' + esc(title || fileName) + '</span><a href="' + esc(src) + '" download="' + esc(fileName) + '">⬇ Open / Download (' + esc(fileName) + ')</a></header>'
      + '<div id="warn">⚠️ This <b>' + esc(fileName) + '</b> uses a codec (e.g. iPhone HEVC/H.265) not supported by this browser. Click <b>Open / Download</b> above to play it in Windows Media Player or VLC.</div>'
      + '<video id="vp" controls autoplay playsinline><source src="' + esc(src) + '" type="video/mp4"><source src="' + esc(src) + '"' + (isMov ? ' type="video/quicktime"' : '') + '></video>'
      + '<script>var vp=document.getElementById("vp"),w=document.getElementById("warn");'
      + 'vp.addEventListener("error",function(){w.style.display="block";});'
      + 'vp.addEventListener("loadedmetadata",function(){if(!vp.videoWidth)w.style.display="block";});'
      + '<' + '/script></body></html>');
    win.document.close();
  }

  function renderGsdBlocksDiffHtml(blocks) {
    var list = (blocks || []).filter(function (b) { return (b.before && b.before.length) || (b.after && b.after.length); });
    if (!list.length) return '';
    var totB = 0, totA = 0, totRem = 0, totAdd = 0, totMod = 0;
    var bodyParts = [];

    list.forEach(function (blk) {
      var bRows = blk.before || [];
      var aRows = blk.after || [];
      var sb = C.sumGsdSam(bRows), sa = C.sumGsdSam(aRows);
      totB += sb; totA += sa;
      var d = C.diffGsdRows(bRows, aRows);
      totRem += d.stats.removed; totAdd += d.stats.added; totMod += d.stats.modified;
      var isRemovedOp = bRows.length > 0 && aRows.length === 0;
      if (list.length > 1) {
        var deltaB = C.roundN(sa - sb, 4);
        bodyParts.push('<tr class="diff-grp' + (isRemovedOp ? ' rem' : '') + '">'
          + '<td colspan="5">' + esc(blk.label || 'OPN') + ' — ' + sb.toFixed(4) + '</td>'
          + '<td colspan="5" style="border-left:2px solid var(--line)">' + esc(blk.label || 'OPN')
          + (isRemovedOp ? (' · ' + esc(t('gsdRemovedOp'))) : '')
          + ' — ' + sa.toFixed(4) + ' (Δ ' + (deltaB > 0 ? '+' : '') + deltaB.toFixed(4) + ')</td></tr>');
      }
      d.rows.forEach(function (row) {
        var L = row.left, R = row.right;
        var lCls = row.kind === 'DEL' || row.kind === 'DEL_ADD' ? 'diff-del' : (row.kind === 'MOD' ? 'diff-mod' : (L ? '' : 'diff-empty'));
        var rCls = row.kind === 'ADD' || row.kind === 'DEL_ADD' ? 'diff-add' : (row.kind === 'MOD' ? 'diff-mod' : (R ? '' : 'diff-empty'));
        var lSign = row.kind === 'DEL' || row.kind === 'DEL_ADD' ? '-' : (row.kind === 'MOD' ? '~' : '');
        var rSign = row.kind === 'ADD' || row.kind === 'DEL_ADD' ? '+' : (row.kind === 'MOD' ? '~' : '');
        bodyParts.push('<tr>'
          + '<td class="diff-sign ' + lCls + '">' + lSign + '</td>'
          + '<td class="' + lCls + '">' + (L ? ('<b>' + esc(L.code) + '</b>') : '') + '</td>'
          + '<td class="n ' + lCls + '">' + (L ? L.freq : '') + '</td>'
          + '<td class="' + lCls + '">' + (L ? esc(L.desc) : '') + '</td>'
          + '<td class="n ' + lCls + '">' + (L ? L.sam : '') + '</td>'
          + '<td class="diff-sign ' + rCls + '" style="border-left:2px solid var(--line)">' + rSign + '</td>'
          + '<td class="' + rCls + '">' + (R ? ('<b>' + esc(R.code) + '</b>') : '') + '</td>'
          + '<td class="n ' + rCls + '">' + (R ? R.freq : '') + '</td>'
          + '<td class="' + rCls + '">' + (R ? esc(R.desc) : '') + '</td>'
          + '<td class="n ' + rCls + '">' + (R ? R.sam : '') + '</td>'
          + '</tr>');
      });
    });

    var grandDelta = C.roundN(totA - totB, 4);
    var deltaStr = (grandDelta > 0 ? '+' : '') + grandDelta.toFixed(4) + ' min';
    var badge = '<div class="row small" style="margin:8px 0 6px;gap:6px">'
      + '<b>' + esc(t('gsdDiffTitle')) + '</b>'
      + '<span class="tag t-bad">-' + totRem + ' ' + esc(t('gsdRemoved')) + '</span>'
      + '<span class="tag t-ok">+' + totAdd + ' ' + esc(t('gsdAdded')) + '</span>'
      + (totMod ? '<span class="tag t-warn">~' + totMod + ' ' + esc(t('gsdModified')) + '</span>' : '')
      + '<span class="tag ' + (grandDelta <= 0 ? 't-ok' : 't-bad') + '">Δ ' + esc(deltaStr) + '</span>'
      + '</div>';

    return badge + '<div class="scroll" style="max-height:320px"><table class="diff-tbl"><thead><tr>'
      + '<th colspan="5">BEFORE (' + C.roundN(totB, 4).toFixed(4) + ')</th>'
      + '<th colspan="5" style="border-left:2px solid var(--line)">AFTER (' + C.roundN(totA, 4).toFixed(4) + ')</th>'
      + '</tr><tr><th></th><th>Code</th><th class="n">F</th><th>Desc</th><th class="n">SAM</th>'
      + '<th style="border-left:2px solid var(--line)"></th><th>Code</th><th class="n">F</th><th>Desc</th><th class="n">SAM</th></tr></thead>'
      + '<tbody>' + bodyParts.join('') + '</tbody></table></div>';
  }

  /* ---- Image compression & storage ---- */
  function compressImageFile(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          var maxW = 1000, scale = Math.min(1, maxW / img.width);
          var cv = document.createElement('canvas');
          cv.width = Math.round(img.width * scale);
          cv.height = Math.round(img.height * scale);
          cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
          resolve(cv.toDataURL('image/jpeg', 0.78));
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function storeMediaImage(dataUrl, itemId, side) {
    if (!S.dataDir) return dataUrl; // Local mode stores dataUrl directly
    try {
      var kzDir = await getSubDir(S.dataDir, 'kaizen', true);
      var mDir = await getSubDir(kzDir, 'media', true);
      var fname = itemId + '_' + side + '_' + Date.now() + '.jpg';
      var bin = atob(dataUrl.split(',')[1]);
      var arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      var fh = await mDir.getFileHandle(fname, { create: true });
      var w = await fh.createWritable();
      await w.write(new Blob([arr], { type: 'image/jpeg' }));
      await w.close();
      S.mediaUrls[fname] = dataUrl;
      return 'media:' + fname;
    } catch (e) {
      return dataUrl;
    }
  }

  async function resolveMediaSrc(ref) {
    if (!ref) return '';
    if (ref.indexOf('data:') === 0) return ref;
    if (ref.indexOf('media:') === 0) {
      var fname = ref.slice(6);
      if (S.mediaUrls[fname]) return S.mediaUrls[fname];
      if (S.dataDir) {
        try {
          var kzDir = await getSubDir(S.dataDir, 'kaizen', false);
          var mDir = kzDir ? await getSubDir(kzDir, 'media', false) : null;
          if (mDir) {
            var fh = await mDir.getFileHandle(fname);
            var url = URL.createObjectURL(await fh.getFile());
            S.mediaUrls[fname] = url;
            return url;
          }
        } catch (e) {}
      }
    }
    return '';
  }

  /* ---- Extract Embedded Before/After Photos from an .xlsx/.xlsm Sheet via CFB/ZIP ---- */
  function extractXlsmSheetImages(arrayBuf, sheetName) {
    var out = { before: [], after: [] };
    try {
      if (!window.XLSX || !XLSX.CFB) return out;
      var cfb = XLSX.CFB.read(new Uint8Array(arrayBuf), { type: 'array' });
      var dec = new TextDecoder('utf-8');
      function findEntry(pathSuffix) {
        var low = pathSuffix.replace(/^\/+/, '').toLowerCase();
        for (var i = 0; i < cfb.FullPaths.length; i++) {
          var fp = cfb.FullPaths[i].replace(/^\/+/, '').toLowerCase();
          if (fp === low || fp.endsWith('/' + low)) return cfb.FileIndex[i];
        }
        return null;
      }
      function readXml(p) {
        var e = findEntry(p);
        return e && e.content ? dec.decode(new Uint8Array(e.content)) : '';
      }
      function parseRels(xml) {
        var map = {};
        var re = /Relationship\b[^>]*>/gi, m;
        while ((m = re.exec(xml))) {
          var tag = m[0];
          var idM = tag.match(/Id="([^"]+)"/i);
          var tgM = tag.match(/Target="([^"]+)"/i);
          if (idM && tgM) map[idM[1]] = tgM[1];
        }
        return map;
      }
      // 1. Map sheetName -> worksheet path
      var wbXml = readXml('xl/workbook.xml');
      var wbRels = parseRels(readXml('xl/_rels/workbook.xml.rels'));
      var sheetRid = '';
      var sRe = /<sheet\b[^>]*>/gi, sm;
      while ((sm = sRe.exec(wbXml))) {
        var st = sm[0];
        var nmM = st.match(/name="([^"]+)"/i);
        var idM = st.match(/r:id="([^"]+)"/i);
        if (nmM && idM && nmM[1].replace(/&amp;/g, '&') === sheetName) { sheetRid = idM[1]; break; }
      }
      if (!sheetRid || !wbRels[sheetRid]) return out;
      var sheetTarget = wbRels[sheetRid].replace(/^\/+/, '');
      if (sheetTarget.indexOf('xl/') !== 0) sheetTarget = 'xl/' + sheetTarget;
      var sheetBase = sheetTarget.split('/').pop();
      var sRels = parseRels(readXml('xl/worksheets/_rels/' + sheetBase + '.rels'));

      // 2. Find drawing XML referenced by this sheet
      var drawPath = '';
      Object.keys(sRels).forEach(function (k) {
        if (/drawing/i.test(sRels[k])) drawPath = sRels[k];
      });
      if (!drawPath) return out;
      drawPath = drawPath.replace(/^\.\.\//, 'xl/').replace(/^\/+/, '');
      if (drawPath.indexOf('xl/') !== 0) drawPath = 'xl/' + drawPath;
      var drawBase = drawPath.split('/').pop();
      var drawXml = readXml(drawPath);
      var drawRels = parseRels(readXml('xl/drawings/_rels/' + drawBase + '.rels'));

      // 3. Parse anchors: column < 7 => Before, column >= 7 => After
      var ancRe = /<xdr:(?:twoCellAnchor|oneCellAnchor)[\s\S]*?<\/xdr:(?:twoCellAnchor|oneCellAnchor)>/gi, am;
      while ((am = ancRe.exec(drawXml))) {
        var blk = am[0];
        var colM = blk.match(/<xdr:from>[\s\S]*?<xdr:col>(\d+)<\/xdr:col>/i);
        var embM = blk.match(/r:embed="([^"]+)"/i);
        if (!embM || !drawRels[embM[1]]) continue;
        var mediaPath = drawRels[embM[1]].replace(/^\.\.\//, 'xl/').replace(/^\/+/, '');
        if (mediaPath.indexOf('xl/') !== 0) mediaPath = 'xl/' + mediaPath;
        var ent = findEntry(mediaPath);
        if (!ent || !ent.content) continue;
        var ext = (mediaPath.split('.').pop() || 'png').toLowerCase();
        var mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : (ext === 'gif' ? 'image/gif' : (ext === 'webp' ? 'image/webp' : 'image/png'));
        var url = URL.createObjectURL(new Blob([new Uint8Array(ent.content)], { type: mime }));
        var colIdx = colM ? Number(colM[1]) : 0;
        if (colIdx < 7) out.before.push(url);
        else out.after.push(url);
      }
    } catch (e) {
      console.warn('Image extract skipped:', e);
    }
    return out;
  }

  /* ---- Lazy-load a Detail Sheet + Embedded Photos from an old .xlsm/.xlsx ---- */
  async function loadArchiveDetail(fileName, sheetName) {
    var pf = S.prevFiles[fileName];
    if (!pf || !pf.handle) return null;
    var cacheKey = fileName + '||' + sheetName;
    if (S.prevDetailCache[cacheKey]) return S.prevDetailCache[cacheKey];
    var f = await pf.handle.getFile();
    var buf = await f.arrayBuffer();
    var wb = XLSX.read(buf, { type: 'array', cellDates: true });
    var ws = wb.Sheets[sheetName];
    if (!ws) return null;
    var aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true });
    var parsed = C.parseDetailSheetAoa(aoa, sheetName);
    var imgs = extractXlsmSheetImages(buf, sheetName);
    var res = { parsed: parsed, imagesBefore: imgs.before, imagesAfter: imgs.after };
    S.prevDetailCache[cacheKey] = res;
    return res;
  }

  /* ---- Load Previous Kaizen Folder (scans .xlsx / .xlsm for history, summaries & detail sheets) ---- */
  async function loadPrevKaizenFolder(dir) {
    if (!dir) return;
    busyOn(t('busyLoading'));
    try {
      var files = [];
      async function scan(d, depth) {
        for await (var [fn, h] of d.entries()) {
          if (h.kind === 'file' && /\.(xlsx|xlsm)$/i.test(fn) && fn.indexOf('~$') !== 0) {
            files.push({ name: fn, handle: h });
          } else if (h.kind === 'directory' && depth < 1) {
            await scan(h, depth + 1);
          }
        }
      }
      await scan(dir, 0);

      var seenH = {};
      S.historyCodes.forEach(function (h) { seenH[h.code + '|' + h.period] = true; });
      var seenKp = {};
      var seenId = {};
      S.items.forEach(function (x) {
        if (x.kpNo) seenKp[x.kpNo.toUpperCase()] = true;
        if (x.id) seenId[x.id] = true;
      });

      var addedItems = 0, addedCodes = 0;
      for (var i = 0; i < files.length; i++) {
        try {
          var f = await files[i].handle.getFile();
          var buf = await f.arrayBuffer();
          var wb = XLSX.read(buf, { type: 'array', cellDates: true });
          var visMeta = (wb.Workbook && wb.Workbook.Sheets) || [];
          var detailSheets = wb.SheetNames.filter(function (sn, si) {
            var hidden = visMeta[si] && visMeta[si].Hidden;
            return !hidden && C.isDetailSheetName(sn);
          });
          S.prevFiles[files[i].name] = { name: files[i].name, handle: files[i].handle, detailSheets: detailSheets };

          var aoaMap = {};
          wb.SheetNames.forEach(function (sn) {
            if (/^(kaizen summary|check code|policy criteria)$/i.test(sn.trim())) {
              aoaMap[sn] = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true });
            }
          });
          var parsed = C.parseLegacyMaster(aoaMap);
          parsed.historyCodes.forEach(function (h) {
            var k = h.code + '|' + h.period;
            if (!seenH[k]) { seenH[k] = true; S.historyCodes.push(h); addedCodes++; }
          });
          Object.keys(parsed.maxKpByYear).forEach(function (y) {
            var v = parsed.maxKpByYear[y];
            if (!S.kpCounter[y] || v > S.kpCounter[y]) S.kpCounter[y] = v;
          });
          var matchedSheets = {};
          parsed.items.forEach(function (it) {
            it.id = 'KZ_PREV_' + files[i].name.replace(/[^A-Za-z0-9]/g, '').slice(0, 14) + '_' + it.id;
            it.sourceFile = files[i].name;
            if (detailSheets.length) {
              var ms = C.matchDetailSheetName(it, detailSheets);
              it.detailSheet = ms;
              if (ms) matchedSheets[ms] = true;
            }
            if (it.kpNo && seenKp[it.kpNo.toUpperCase()]) return;
            if (seenId[it.id]) return;
            if (it.kpNo) seenKp[it.kpNo.toUpperCase()] = true;
            seenId[it.id] = true;
            S.items.push(it);
            addedItems++;
          });

          // Also index any Officer Detail Sheets that weren't in Kaizen Summary (e.g. monthly PU .xlsm work-in-progress)
          detailSheets.forEach(function (sn) {
            if (matchedSheets[sn]) return;
            var det = C.parseDetailSheetAoa(XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true }), sn);
            if (!det) return;
            var did = 'KZ_DET_' + files[i].name.replace(/[^A-Za-z0-9]/g, '').slice(0, 12) + '_' + sn.replace(/[^A-Za-z0-9]/g, '').slice(0, 18);
            if (seenId[did]) return;
            seenId[did] = true;
            S.items.push(Object.assign(det, {
              id: did,
              status: 'APPROVED',
              kaizenDate: C.todayIso(),
              benefits: { productivity: true, costSaving: true, others: false },
              sourceFile: files[i].name,
              detailSheet: sn,
              imported: true,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString()
            }));
            addedItems++;
          });
        } catch (err) {
          console.warn('Skip prev kaizen file:', files[i].name, err);
        }
      }
      S.prevKzStats = { files: files.length, items: addedItems, codes: addedCodes };
      updateStatusBar();
      toast(t('prevDirLoaded', { f: files.length, i: addedItems, c: addedCodes }));
    } finally {
      busyOff();
    }
  }

  /* ---- Load SAM Saving Workbook (.xlsm / Data Conso / New Style Ops) ---- */
  async function loadSamWorkbookFile(file) {
    busyOn(t('busyLoading'));
    try {
      var buf = await file.arrayBuffer();
      var wb = XLSX.read(buf, { type: 'array' });
      var aoaMap = {};
      wb.SheetNames.forEach(function (sn) {
        var low = sn.toLowerCase().trim();
        if (low === 'data conso' || low === 'new style ops' || low === 'ie saved library' || wb.SheetNames.length === 1) {
          aoaMap[sn] = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true });
        }
      });
      S.samWbRecords = C.parseSamWorkbook(aoaMap);
      S.samWbName = file.name;
      // Rebuild lookup combining data/sam_saving + workbook
      var merged = C.buildSamLookup(
        { styles: S.samLookup.stylesByKey },
        [],
        S.samLookup.ops.map(function (o) { return { opNo: o.opNo, code: o.code, opName: o.desc, verA: o.smv, sourceStyle: o.style }; }),
        S.samWbRecords
      );
      S.samLookup = merged;
      populateDatalists();
      updateStatusBar();
      toast(t('samWbLoaded', { n: S.samWbRecords.length, f: file.name }));
      if (!S._entered && S.tab === 'form') renderFormTab();
    } finally {
      busyOff();
    }
  }

  /* ---- Datalists for SAM Saving Lookup ---- */
  function populateDatalists() {
    $('dlStyles').innerHTML = S.samLookup.styles.slice(0, 600).map(function (s) {
      return '<option value="' + esc(s.style) + '">' + esc((s.customer ? s.customer + ' · ' : '') + (s.qty ? 'Qty ' + s.qty : '')) + '</option>';
    }).join('');
    $('dlOps').innerHTML = S.samLookup.ops.slice(0, 800).map(function (o) {
      return '<option value="' + esc(o.code) + '">' + esc(o.desc + (o.smv ? ' (' + o.smv + 'm)' : '')) + '</option>';
    }).join('');
  }

  /* ---- Auto-save & Restore In-Progress Work Draft (protects against tab reload / Edge Sleeping Tabs) ---- */
  var _draftTimer = null;
  function hasFormData(f) {
    if (!f) return false;
    if (C.cleanStr(f.projectName) || C.cleanStr(f.problemStatement) || C.cleanStr(f.beforeDesc) || C.cleanStr(f.afterDesc)) return true;
    if ((f.videosBefore && f.videosBefore.length) || (f.videosAfter && f.videosAfter.length)) return true;
    if ((f.imagesBefore && f.imagesBefore.length) || (f.imagesAfter && f.imagesAfter.length)) return true;
    if (f.gsdAfterCombined && f.gsdAfterCombined.length) return true;
    if (f.operations && f.operations.some(function (o) {
      return C.cleanStr(o.opnNo) || C.cleanStr(o.code) || C.cleanStr(o.desc)
        || (o.gsdBefore && o.gsdBefore.length) || (o.gsdAfter && o.gsdAfter.length);
    })) return true;
    return false;
  }
  function saveWorkDraft(immediate) {
    if (_draftTimer) { clearTimeout(_draftTimer); _draftTimer = null; }
    var doSave = function () {
      try {
        if (S.form && hasFormData(S.form)) {
          localStorage.setItem('kz_work_draft_v1', JSON.stringify(S.form));
          S._formDirty = true;
        }
      } catch (e) {}
    };
    if (immediate) doSave();
    else _draftTimer = setTimeout(doSave, 350);
  }
  function clearWorkDraft() {
    if (_draftTimer) { clearTimeout(_draftTimer); _draftTimer = null; }
    S._formDirty = false;
    try { localStorage.removeItem('kz_work_draft_v1'); } catch (e) {}
  }
  function loadWorkDraft() {
    try {
      var raw = localStorage.getItem('kz_work_draft_v1');
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return hasFormData(parsed) ? parsed : null;
    } catch (e) { return null; }
  }

  /* ---- Empty / Blank Form Factory ---- */
  function newBlankForm() {
    return {
      id: 'KZ_' + Date.now() + '_' + (S.user.id || 'IE').replace(/[^A-Za-z0-9]/g, ''),
      kpNo: '',
      status: 'DRAFT',
      type: 'Technical',
      pu: S.user.pu || S.pus[0] || 'PU1',
      department: S.user.dept || 'IED',
      kaizenType: 'Change method',
      projectName: '',
      kaizenDate: C.todayIso(),
      employees: [{ id: S.user.id || '', name: S.user.name || '' }],
      benefits: { productivity: true, costSaving: true, others: false },
      operations: [{ opnNo: '', code: '', desc: '', machineBefore: '', machineAfter: '', machineAfterOther: '', smv: '', styles: [], gsdBefore: [], gsdAfter: [], bundlingBefore: '', bundlingAfter: '' }],
      styles: [],
      similarStyles: [],
      styleQtys: {},
      problemStatement: '',
      beforeDesc: '',
      afterDesc: '',
      videosBefore: [],
      videosAfter: [],
      imagesBefore: [],
      imagesAfter: [],
      gsdMode: 'separate',
      gsdAfterCombined: [],
      bundlingAfterCombined: '',
      gsdBefore: [],
      gsdAfter: [],
      samBefore: '',
      samAfter: '',
      qty6m: '',
      costUsd: '',
      remarks: '',
      dupOverrideReason: '',
      createdBy: S.user.name,
      createdById: S.user.id
    };
  }

  function fillAceDatalist() {
    var dl = $('dlAceCodes');
    if (!dl) return;
    dl.innerHTML = C.ACE_CODE_LIB.map(function (c) {
      var lbl = c.code + ' (' + c.tmu + ' TMU) — ' + c.desc + (c.descVi ? (' / ' + c.descVi) : '');
      return '<option value="' + esc(c.code) + '">' + esc(lbl) + '</option>';
    }).join('');
  }

  /* ---- Language & Header Sync ---- */
  function applyLang() {
    document.documentElement.lang = S.lang;
    [].forEach.call(document.querySelectorAll('[data-t]'), function (el) {
      el.textContent = t(el.getAttribute('data-t'));
    });
    [].forEach.call(document.querySelectorAll('.lang button'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-lang') === S.lang);
    });
    fillAceDatalist();
    renderRoleBar();
    renderTabs();
    updateStatusBar();
    if ($('loginModal').hidden) renderMain();
  }

  function updateStatusBar() {
    var dotCls = S.dataDir ? 'dot' : 'dot local';
    var txt = S.dataDir
      ? t('statusConnected', { n: S.items.length, h: S.historyCodes.length })
      : t('statusLocal');
    var samBadge = (S.samLookup.styles.length || S.samLookup.ops.length)
      ? ' <span class="tag t-info">' + esc(t('samLoaded', { s: S.samLookup.styles.length, o: S.samLookup.ops.length })) + '</span>'
      : '';
    var prevBadge = S.prevKzStats
      ? ' <span class="tag t-ok">' + esc(t('prevDirLoaded', { f: S.prevKzStats.files, i: S.prevKzStats.items, c: S.prevKzStats.codes })) + '</span>'
      : '';
    var vidBadge = S.videoDir
      ? ' <span class="tag t-info">🎬 ' + esc(S.videoDir.name) + '</span>'
      : '';
    $('statusBar').innerHTML = '<span class="' + dotCls + '"></span><span>' + esc(txt) + '</span>' + samBadge + prevBadge + vidBadge;
  }

  function renderRoleBar() {
    var rb = $('roleBar');
    if ($('loginModal').hidden === false) { rb.hidden = true; return; }
    rb.hidden = false;
    var roles = [
      ['officer', t('roleOfficer')],
      ['sup', t('roleSup')],
      ['pucoord', t('rolePuCoord')],
      ['master', t('roleMaster')]
    ];
    rb.innerHTML = roles.map(function (r) {
      return '<button data-role="' + r[0] + '" class="' + (S.user.role === r[0] ? 'on' : '') + '">' + esc(r[1]) + '</button>';
    }).join('');
    [].forEach.call(rb.querySelectorAll('button'), function (b) {
      b.onclick = function () {
        S.user.role = b.getAttribute('data-role');
        saveUserProfile();
        if (S.user.role === 'master') S.sumPu = '';
        else if (S.user.role === 'pucoord' || S.user.role === 'sup') S.sumPu = S.user.pu;
        S.qFilter = S.user.role === 'officer' ? 'mine' : 'pending';
        if (S.user.role === 'sup' && S.tab === 'form') S.tab = 'queue';
        if ((S.user.role === 'pucoord' || S.user.role === 'master') && S.tab === 'form') S.tab = 'summary';
        renderRoleBar();
        renderTabs();
        renderMain();
      };
    });
    $('userChip').textContent = (S.user.id ? S.user.id + ' · ' : '') + S.user.name + ' (' + S.user.pu + ')';
  }

  function renderTabs() {
    var nav = $('navTabs');
    if (!$('loginModal').hidden) { nav.hidden = true; return; }
    nav.hidden = false;
    var pendingCnt = S.items.filter(function (it) {
      return it.status === 'SUBMITTED' && (S.user.role === 'master' || it.pu === S.user.pu);
    }).length;
    var tabs = [
      ['form', t('tabForm')],
      ['queue', t('tabQueue') + (pendingCnt ? ' <span class="badge">' + pendingCnt + '</span>' : '')],
      ['summary', t('tabSummary')],
      ['dash', t('tabDash')],
      ['setup', t('tabSetup')]
    ];
    nav.innerHTML = tabs.map(function (tb) {
      return '<button data-tab="' + tb[0] + '" class="' + (S.tab === tb[0] ? 'on' : '') + '">' + tb[1] + '</button>';
    }).join('');
    [].forEach.call(nav.querySelectorAll('button'), function (b) {
      b.onclick = function () {
        S.tab = b.getAttribute('data-tab');
        renderTabs();
        renderMain();
      };
    });
  }

  /* ---- Main Router ---- */
  function renderMain() {
    if (S.tab === 'form') renderFormTab();
    else if (S.tab === 'queue') renderQueueTab();
    else if (S.tab === 'summary') renderSummaryTab();
    else if (S.tab === 'dash') renderDashTab();
    else if (S.tab === 'setup') renderSetupTab();
  }

  /* ============================================================================
   * TAB 1: IED OFFICER DETAIL FORM
   * ============================================================================ */
  function renderFormTab() {
    if (!S.form) S.form = newBlankForm();
    var f = S.form;
    // Normalize v1.4.2 fields on legacy drafts (migrate gsdBlocks -> operations[i].gsdBefore/After)
    if (!Array.isArray(f.videosBefore)) f.videosBefore = C.getVideos(f, 'Before');
    if (!Array.isArray(f.videosAfter)) f.videosAfter = C.getVideos(f, 'After');
    if (!f.operations || !f.operations.length) f.operations = [{ opnNo: '', code: '', desc: '', machineBefore: '', machineAfter: '', machineAfterOther: '', smv: '', styles: [], gsdBefore: [], gsdAfter: [] }];
    f.operations.forEach(function (o, oi) {
      if (!Array.isArray(o.gsdBefore)) o.gsdBefore = (f.gsdBlocks && f.gsdBlocks[oi] && f.gsdBlocks[oi].before) || (oi === 0 && f.gsdBefore) || [];
      if (!Array.isArray(o.gsdAfter)) o.gsdAfter = (f.gsdBlocks && f.gsdBlocks[oi] && f.gsdBlocks[oi].after) || (oi === 0 && f.gsdAfter) || [];
    });
    if (!f.styleQtys) f.styleQtys = {};
    if (!Array.isArray(f.similarStyles)) f.similarStyles = [];
    var machList = (S.samLookup.machines && S.samLookup.machines.length) ? S.samLookup.machines : C.DEFAULT_CONFIG.defaultMachines;
    var sb = C.collectStyleBreakdown(f.operations, f.styleQtys, S.samLookup.stylesByKey, f.similarStyles);
    if (sb.styles.length && sb.totalQty > 0 && !f.qtyManualOverride) f.qty6m = sb.totalQty;
    var simSuggestions = C.findSimilarStyles(f.operations, sb.styles.map(function (x) { return x.key; }), S.samLookup);
    var m = C.calcMetrics(f, S.cfg);
    var opCodes = (f.operations || []).map(function (o) { return o.code; }).filter(Boolean);
    var dups = C.checkDuplicateCodes(opCodes, f.id, S.items, S.historyCodes);

    var html = [];
    html.push('<div class="row" style="margin-bottom:10px">');
    html.push('<button class="primary" id="fNewBtn">' + esc(t('newKaizen')) + '</button>');
    html.push('<span class="muted small">' + esc(t('editingKaizen')) + '<b>' + esc(f.kpNo || f.id) + '</b> <span class="tag t-info">' + esc(t('st' + (f.status || 'DRAFT'))) + '</span></span>');
    if (f.reviewComment) {
      html.push('<span class="tag t-warn">' + esc(t('reviewNoteLabel') + ': ' + f.reviewComment) + '</span>');
    }
    html.push('</div>');

    // Section 1: Header Info
    html.push('<div class="card"><h2>' + esc(t('secHeader')) + '</h2>');
    html.push('<div class="grid3">');
    html.push('<div class="fld" style="grid-column:span 2"><label>' + esc(t('fProjectName')) + '</label><input id="fProj" value="' + esc(f.projectName) + '" placeholder="Combine OPN 34/35..."></div>');
    html.push('<div class="fld"><label>' + esc(t('fKpNo')) + '</label><input value="' + esc(f.kpNo || t('fKpAuto')) + '" disabled></div>');
    html.push('</div>');

    var puOpts = S.pus.slice();
    if (S.user.pu && puOpts.indexOf(S.user.pu) < 0) puOpts.unshift(S.user.pu);
    if (f.pu && puOpts.indexOf(f.pu) < 0) puOpts.unshift(f.pu);
    html.push('<div class="grid4" style="margin-top:10px">');
    html.push('<div class="fld"><label>' + esc(t('fPu')) + '</label><select id="fPu">' + puOpts.map(function (p) { return '<option' + (p === f.pu ? ' selected' : '') + '>' + esc(p) + '</option>'; }).join('') + '</select></div>');
    html.push('<div class="fld"><label>' + esc(t('fDept')) + '</label><input id="fDept" value="' + esc(f.department) + '" list="dlDepts"><datalist id="dlDepts">' + S.cfg.departments.map(function (d) { return '<option value="' + esc(d) + '">'; }).join('') + '</datalist></div>');
    html.push('<div class="fld"><label>' + esc(t('fType')) + '</label><select id="fType">' + S.cfg.types.map(function (tp) { return '<option' + (tp === f.type ? ' selected' : '') + '>' + esc(tp) + '</option>'; }).join('') + '</select></div>');
    html.push('<div class="fld"><label>' + esc(t('fKaizenType')) + '</label><select id="fKType">' + S.cfg.kaizenTypes.map(function (kt) { return '<option' + (kt === f.kaizenType ? ' selected' : '') + '>' + esc(kt) + '</option>'; }).join('') + '</select></div>');
    html.push('</div>');

    html.push('<div class="grid2" style="margin-top:10px">');
    html.push('<div class="fld"><label>' + esc(t('fDate')) + '</label><input type="date" id="fDate" value="' + esc(f.kaizenDate) + '"></div>');
    html.push('<div class="fld"><label>' + esc(t('fBenefits')) + '</label><div class="chkrow">'
      + '<label><input type="checkbox" id="bProd"' + (f.benefits.productivity ? ' checked' : '') + '> ' + esc(t('bProd')) + '</label>'
      + '<label><input type="checkbox" id="bCost"' + (f.benefits.costSaving ? ' checked' : '') + '> ' + esc(t('bCost')) + '</label>'
      + '<label><input type="checkbox" id="bOther"' + (f.benefits.others ? ' checked' : '') + '> ' + esc(t('bOther')) + '</label>'
      + '</div></div>');
    html.push('</div>');

    // Multi-employee list
    html.push('<div style="margin-top:10px"><div class="row" style="margin-bottom:6px"><label class="small muted" style="font-weight:600">' + esc(t('fEmployees')) + '</label><button type="button" class="sm" id="addEmpBtn">' + esc(t('addEmp')) + '</button></div>');
    html.push('<div id="empRows">' + (f.employees || []).map(function (e, idx) {
      return '<div class="row" style="margin-bottom:6px">'
        + '<input data-ei="' + idx + '" data-ek="id" value="' + esc(e.id) + '" placeholder="' + esc(t('fEmpId')) + '" style="width:140px">'
        + '<input data-ei="' + idx + '" data-ek="name" value="' + esc(e.name) + '" placeholder="' + esc(t('fEmpName')) + '" style="flex:1">'
        + (f.employees.length > 1 ? '<button type="button" class="sm bad" data-rm-emp="' + idx + '">✕</button>' : '')
        + '</div>';
    }).join('') + '</div></div></div>');

    // Section 2: Operations & Styles + Duplicate Check
    html.push('<div class="card"><h2>' + esc(t('secOps'))
      + ' <button type="button" class="sm" id="addOpBtn" style="margin-left:auto">' + esc(t('addOp')) + '</button></h2>');
    html.push('<div class="muted small" style="margin-bottom:8px">' + esc(t('samLookupHint'))
      + (S.samWbName ? ' <span class="tag t-ok">' + esc(S.samWbName) + '</span>' : '') + '</div>');

    // Quick Style -> Operation picker (when SAM Saving styles with ops are loaded)
    var styleOpsList = S.pickStyleVal ? (S.samLookup.opsByStyle[S.pickStyleVal.toUpperCase()] || []) : [];
    if (S.samLookup.styles.length || S.samLookup.ops.length) {
      html.push('<div class="row" style="margin-bottom:8px;background:var(--bg);padding:8px 10px;border-radius:8px">'
        + '<span class="small muted" style="font-weight:600">' + esc(t('pickStyleOp')) + '</span>'
        + '<input id="pickStyleIn" list="dlStyles" value="' + esc(S.pickStyleVal) + '" placeholder="' + esc(t('pickStyleOpPh')) + '" style="width:230px">'
        + '<select id="pickOpSel" style="flex:1;min-width:220px"><option value="">-- ' + styleOpsList.length + ' ops --</option>'
        + styleOpsList.map(function (o, i) {
          return '<option value="' + i + '">' + esc((o.opNo ? '#' + o.opNo + ' · ' : '') + o.code + ' · ' + o.desc + ' (' + o.smv + 'm)') + '</option>';
        }).join('') + '</select>'
        + '<button type="button" class="sm primary" id="btnAddStyleOp">' + esc(t('addFromStyle')) + '</button>'
        + '</div>');
    }
    html.push('<div class="scroll"><table><thead><tr>'
      + '<th style="width:68px">' + esc(t('colOpnNo')) + '</th>'
      + '<th style="width:155px">' + esc(t('colOpCode')) + '</th>'
      + '<th>' + esc(t('colOpDesc')) + '</th>'
      + '<th style="width:105px">' + esc(t('colMachBefore')) + '</th>'
      + '<th style="width:135px">' + esc(t('colMachAfter')) + '</th>'
      + '<th style="width:82px">' + esc(t('colSmv')) + '</th>'
      + '<th style="width:210px">' + esc(t('colStyles')) + '</th>'
      + '<th style="width:36px"></th></tr></thead><tbody>');
    (f.operations || []).forEach(function (o, idx) {
      if (!o.machineAfterManual && o.machineBefore && !o.machineAfter) {
        o.machineAfter = o.machineBefore;
      }
      var mAfter = o.machineAfter || '';
      var isOther = mAfter === '__OTHER__';
      var rowMachList = machList.slice();
      if (mAfter && !isOther && rowMachList.indexOf(mAfter) < 0) rowMachList.unshift(mAfter);
      var machOpts = '<option value="">—</option>'
        + rowMachList.map(function (mc) { return '<option value="' + esc(mc) + '"' + (mAfter === mc ? ' selected' : '') + '>' + esc(mc) + '</option>'; }).join('')
        + '<option value="__OTHER__"' + (isOther ? ' selected' : '') + '>' + esc(t('machOther')) + '</option>';
      html.push('<tr>'
        + '<td><input data-oi="' + idx + '" data-ok="opnNo" value="' + esc(o.opnNo) + '" placeholder="34"></td>'
        + '<td><input data-oi="' + idx + '" data-ok="code" list="dlOps" value="' + esc(o.code) + '" placeholder="NBPFSNAT0141"></td>'
        + '<td><input data-oi="' + idx + '" data-ok="desc" value="' + esc(o.desc) + '"></td>'
        + '<td><input data-oi="' + idx + '" data-ok="machineBefore" value="' + esc(o.machineBefore || '') + '" placeholder="1SLM"></td>'
        + '<td><select data-oi="' + idx + '" data-ok="machineAfter">' + machOpts + '</select>'
        + (isOther ? '<input data-oi="' + idx + '" data-ok="machineAfterOther" value="' + esc(o.machineAfterOther || '') + '" placeholder="' + esc(t('machOtherPh')) + '" style="margin-top:4px">' : '') + '</td>'
        + '<td><input type="number" step="0.0001" data-oi="' + idx + '" data-ok="smv" value="' + esc(o.smv) + '"></td>'
        + '<td><input data-oi="' + idx + '" data-ok="styles" list="dlStyles" value="' + esc((o.styles || []).join(', ')) + '" placeholder="HMM26-00149-3906(XX)"></td>'
        + '<td>' + (f.operations.length > 1 ? '<button type="button" class="sm bad" data-rm-op="' + idx + '">✕</button>' : '') + '</td>'
        + '</tr>');
    });
    html.push('</tbody></table></div>');

    // Duplicate check box
    html.push('<div id="dupBox" style="margin-top:10px">' + renderDupBoxHtml(dups, f.dupOverrideReason) + '</div>');
    html.push('</div>');

    // Section 3: Problem, Photos & Multi-Video
    function videoListEditorHtml(side, vids) {
      var k = side[0];
      var rows = (vids || []).map(function (v, vi) {
        return '<div class="vid-item">'
          + '<button type="button" class="sm primary" data-vplay="' + side + ':' + vi + '">' + esc(t('viewVideo')) + '</button>'
          + '<input data-vi="' + side + ':' + vi + ':label" value="' + esc(v.label || '') + '" placeholder="' + esc(t('vidLabelPh')) + '" style="width:135px">'
          + '<input data-vi="' + side + ':' + vi + ':ref" value="' + esc(v.ref || '') + '" placeholder="' + esc(t('vidUrlPh')) + '" style="flex:1;min-width:140px">'
          + '<button type="button" class="sm bad" data-vrm="' + side + ':' + vi + '">✕</button>'
          + '</div>';
      }).join('');
      return '<div style="margin-top:8px"><div class="row">'
        + '<label class="small muted" style="font-weight:600">' + esc(t('fVideo' + side)) + ' (' + (vids || []).length + ')</label>'
        + '<span class="grow"></span>'
        + '<button type="button" class="sm" id="btnVid' + k + '">' + esc(t('pickVideo')) + '</button>'
        + '<button type="button" class="sm" id="btnVidUrl' + k + '">' + esc(t('addVideoUrl')) + '</button>'
        + '<input type="file" id="inVid' + k + '" accept="video/*" multiple hidden>'
        + '</div>' + rows + '</div>';
    }

    html.push('<div class="card"><h2>' + esc(t('secEvidence')) + '</h2>');
    html.push('<div class="fld"><label>' + esc(t('fProblem')) + '</label><textarea id="fProb">' + esc(f.problemStatement) + '</textarea></div>');
    html.push('<div class="grid2" style="margin-top:10px">');
    html.push('<div class="fld"><label>' + esc(t('fBeforeDesc')) + '</label><textarea id="fBefDesc">' + esc(f.beforeDesc) + '</textarea>'
      + videoListEditorHtml('Before', f.videosBefore)
      + '<div class="dropzone" id="dzBefore" tabindex="0" style="margin-top:8px"><div class="row"><button type="button" class="sm" id="btnImgB">' + esc(t('addImgBefore')) + '</button><span class="small muted">' + esc(t('pasteImgHint')) + '</span><input type="file" id="inImgB" accept="image/*" multiple hidden></div><div class="thumbs" id="thBefore"></div></div></div>');
    html.push('<div class="fld"><label>' + esc(t('fAfterDesc')) + '</label><textarea id="fAftDesc">' + esc(f.afterDesc) + '</textarea>'
      + videoListEditorHtml('After', f.videosAfter)
      + '<div class="dropzone" id="dzAfter" tabindex="0" style="margin-top:8px"><div class="row"><button type="button" class="sm" id="btnImgA">' + esc(t('addImgAfter')) + '</button><span class="small muted">' + esc(t('pasteImgHint')) + '</span><input type="file" id="inImgA" accept="image/*" multiple hidden></div><div class="thumbs" id="thAfter"></div></div></div>');
    html.push('</div></div>');

    // Section 4: Clear Visual ACE Analysis (Library + Populate to After + Bundling + Machine Allowance + SMV Mismatch Warning)
    var opsLen = f.operations.length;
    if (!f.gsdMode) f.gsdMode = (opsLen > 1 && f.kaizenType === 'Combine OPN') ? 'combine' : 'separate';
    if (!Array.isArray(f.gsdAfterCombined)) f.gsdAfterCombined = [];
    if (f.bundlingAfterCombined === undefined) f.bundlingAfterCombined = '';
    var isComb = opsLen > 1 && f.gsdMode === 'combine';

    function opBannerHtml(o, i) {
      var maLbl = o.machineAfter === '__OTHER__' ? (o.machineAfterOther || 'Other') : (o.machineAfter || '');
      var allowInfo = C.getMachineAllowance(o.machineBefore);
      var mcBadge = (o.machineBefore || maLbl) ? ('<span class="tag t-mute">' + esc((o.machineBefore || '—') + ' → ' + (maLbl || '—')) + '</span>') : '';
      var allowBadge = allowInfo.matched
        ? ('<span class="tag t-info">' + esc(t('aceAllowance')) + ': ×' + allowInfo.factor.toFixed(2) + ' (' + esc(allowInfo.code) + ')</span>')
        : ('<span class="tag t-mute">' + esc(t('aceNoMachAllow')) + '</span>');
      return '<div class="row" style="margin-bottom:6px;padding:6px 10px;border-radius:8px;background:var(--sel);border:1px solid var(--line)">'
        + '<span class="tag t-info"><b>' + esc(o.opnNo ? ('OPN ' + o.opnNo) : ('OPN ' + (i + 1))) + '</b></span>'
        + (o.code ? ('<b>' + esc(o.code) + '</b>') : '<span class="muted small">(no code)</span>')
        + '<span class="small" style="flex:1">' + esc(o.desc || '') + '</span>'
        + mcBadge
        + allowBadge
        + '<span class="tag t-ok">SMV: <b>' + C.num(o.smv).toFixed(4) + '</b></span>'
        + '</div>';
    }

    function smvWarnHtml(aceBeforeTotal, opSmv, hasRows) {
      if (!hasRows || !(opSmv > 0)) return '';
      var diff = C.roundN(aceBeforeTotal - opSmv, 4);
      if (Math.abs(diff) > 0.0005) {
        var sign = diff > 0 ? '+' : '';
        return '<div class="alert warn" style="margin-bottom:8px">⚠️ '
          + esc(t('aceWarnMismatch', { ace: aceBeforeTotal.toFixed(4), smv: opSmv.toFixed(4), diff: sign + diff.toFixed(4) }))
          + '</div>';
      }
      return '<div class="small" style="color:var(--ok);margin-bottom:6px;font-weight:600">'
        + esc(t('aceMatchOk', { smv: opSmv.toFixed(4) }))
        + '</div>';
    }

    function gsdBoxHtml(boxId, title, rows, bundlingVal, allowInfo, opts) {
      opts = opts || {};
      var tot = C.calcAceTotal(rows, bundlingVal, allowInfo.factor);
      var breakdown = (tot.bundling > 0 || allowInfo.factor !== 1)
        ? (' <span class="small muted">'
          + (tot.bundling > 0
            ? ('(' + tot.rawSam.toFixed(4) + ' + ' + tot.bundling.toFixed(4) + ') × ' + allowInfo.factor.toFixed(2))
            : (tot.rawSam.toFixed(4) + ' × ' + allowInfo.factor.toFixed(2)))
          + '</span>')
        : '';
      var tbl = rows && rows.length
        ? '<div class="scroll" style="max-height:210px;margin-top:6px"><table><thead><tr><th>Code</th><th class="n" style="width:60px">Freq</th><th>Description</th><th class="n">TMU</th><th class="n">SAM</th><th style="width:30px"></th></tr></thead><tbody>'
          + rows.map(function (r, ri) {
            return '<tr><td><b>' + esc(r.code) + '</b></td>'
              + '<td class="n"><input type="number" step="1" min="0" data-gfreq="' + boxId + ':' + ri + '" value="' + C.num(r.freq) + '" style="width:52px;padding:2px 4px;text-align:right"></td>'
              + '<td class="small">' + esc(r.desc) + '</td>'
              + '<td class="n">' + r.tmu + '</td>'
              + '<td class="n">' + r.sam + '</td>'
              + '<td><button type="button" class="sm bad" data-grm="' + boxId + ':' + ri + '" style="padding:1px 6px" title="Remove">✕</button></td></tr>';
          }).join('') + '</tbody></table></div>'
        : '';
      var addBar = '<div class="row" style="margin-top:6px;gap:6px">'
        + '<input data-gadd-code="' + boxId + '" list="dlAceCodes" placeholder="' + esc(t('aceAddCodePh')) + '" style="flex:1;min-width:140px">'
        + '<input type="number" step="1" min="1" data-gadd-freq="' + boxId + '" value="1" title="Freq" style="width:58px;text-align:right">'
        + '<button type="button" class="sm primary" data-gadd-btn="' + boxId + '">' + esc(t('aceAddBtn')) + '</button>'
        + '</div>';
      return '<div style="margin-bottom:10px">'
        + '<div class="row" style="margin-bottom:4px;flex-wrap:wrap">'
        + '<b class="small" style="color:var(--accent)">' + esc(title) + '</b> '
        + '<span class="tag ' + (opts.isAfter ? 't-ok' : 't-info') + '">' + esc(t('gsdTotal')) + ' <b>' + tot.totalSam.toFixed(4) + '</b></span>'
        + breakdown
        + '</div>'
        + '<textarea data-gp="' + boxId + '" rows="2" placeholder="' + esc(t('gsdPastePh')) + '"></textarea>'
        + '<div class="row" style="margin-top:5px;flex-wrap:wrap;gap:6px">'
        + '<button type="button" class="sm" data-gapp="' + boxId + '">' + esc(t('gsdApply')) + '</button>'
        + '<button type="button" class="sm" data-gclr="' + boxId + '">' + esc(t('gsdClear')) + '</button>'
        + (opts.popTarget ? ('<button type="button" class="sm primary" data-gpop="' + boxId + '">' + esc(t('acePopulateAfter')) + '</button>') : '')
        + '<label class="small muted" style="display:inline-flex;align-items:center;gap:4px;margin-left:auto;font-weight:600">'
        + esc(t('aceBundling')) + ':'
        + '<input type="number" step="0.001" min="0" data-gbund="' + boxId + '" value="' + esc(bundlingVal === '' || bundlingVal === undefined ? '' : bundlingVal) + '" placeholder="0.000" style="width:78px;padding:3px 6px;text-align:right">'
        + '</label>'
        + '</div>'
        + tbl + addBar + '</div>';
    }

    html.push('<div class="card"><h2>' + esc(t('secGsd'))
      + (opsLen > 1
        ? ('<span class="grow"></span><div class="pill-tabs" style="margin:0">'
          + '<button type="button" class="pill-tab' + (isComb ? ' on' : '') + '" data-gmode="combine">' + esc(t('gsdModeCombine')) + '</button>'
          + '<button type="button" class="pill-tab' + (!isComb ? ' on' : '') + '" data-gmode="separate">' + esc(t('gsdModeSeparate')) + '</button>'
          + '</div>')
        : '')
      + '</h2>');

    if (isComb) {
      var opNames = f.operations.map(function (o, i) { return o.opnNo ? ('OPN ' + o.opnNo) : ('OPN ' + (i + 1)); }).join(' + ');
      var sumBeforeAll = 0, sumOpSmvAll = 0, hasAnyBefore = false;
      f.operations.forEach(function (o) {
        var ai = C.getMachineAllowance(o.machineBefore);
        sumBeforeAll += C.calcAceTotal(o.gsdBefore, o.bundlingBefore, ai.factor).totalSam;
        sumOpSmvAll += C.num(o.smv);
        if (o.gsdBefore && o.gsdBefore.length) hasAnyBefore = true;
      });
      var primaryAllow = C.getMachineAllowance(f.operations[0] && f.operations[0].machineBefore);
      var combAfterTot = C.calcAceTotal(f.gsdAfterCombined, f.bundlingAfterCombined, primaryAllow.factor);
      html.push('<div class="muted small" style="margin-bottom:8px">' + esc(t('gsdCombinedHint')) + '</div>');
      html.push(smvWarnHtml(C.roundN(sumBeforeAll, 4), C.roundN(sumOpSmvAll, 4), hasAnyBefore));
      html.push('<div class="grid2">');
      // Left column: ALL Before operations stacked visibly
      html.push('<div class="mbox"><div class="row" style="margin-bottom:8px"><b>BEFORE (' + esc(opNames) + ')</b><span class="grow"></span>'
        + '<button type="button" class="sm primary" data-gpop="COMB_ALL">' + esc(t('acePopulateAfter')) + '</button> '
        + '<span class="tag t-info">' + esc(t('gsdTotal')) + ' ' + C.roundN(sumBeforeAll, 4).toFixed(4) + '</span></div>'
        + f.operations.map(function (o, i) {
          var ai = C.getMachineAllowance(o.machineBefore);
          return opBannerHtml(o, i) + gsdBoxHtml('B:' + i, t('gsdBefore') + ' (' + (o.opnNo ? ('OPN ' + o.opnNo) : ('OPN ' + (i + 1))) + ')', o.gsdBefore, o.bundlingBefore, ai, {});
        }).join('') + '</div>');
      // Right column: ONE single Combined After box (same allowance as primary Before op)
      html.push('<div class="mbox"><div class="row" style="margin-bottom:8px"><b>AFTER (' + esc(opNames) + ')</b><span class="grow"></span><span class="tag t-ok">' + esc(t('gsdTotal')) + ' ' + combAfterTot.totalSam.toFixed(4) + '</span></div>'
        + gsdBoxHtml('COMB_A', t('gsdCombinedAfterTitle', { ops: opNames }), f.gsdAfterCombined, f.bundlingAfterCombined, primaryAllow, { isAfter: true })
        + '</div>');
      html.push('</div>');
    } else {
      // Separate mode: show every operation cleanly stacked (Before | After side-by-side, After takes same allowance as Before)
      f.operations.forEach(function (o, i) {
        var allowInfo = C.getMachineAllowance(o.machineBefore);
        var totB = C.calcAceTotal(o.gsdBefore, o.bundlingBefore, allowInfo.factor);
        html.push('<div class="mbox" style="margin-bottom:10px">' + opBannerHtml(o, i)
          + smvWarnHtml(totB.totalSam, C.num(o.smv), !!(o.gsdBefore && o.gsdBefore.length))
          + '<div class="grid2">'
          + gsdBoxHtml('B:' + i, t('gsdBefore'), o.gsdBefore, o.bundlingBefore, allowInfo, { popTarget: true })
          + gsdBoxHtml('A:' + i, t('gsdAfter'), o.gsdAfter, o.bundlingAfter, allowInfo, { isAfter: true })
          + '</div></div>');
      });
    }
    html.push(renderGsdBlocksDiffHtml(C.getGsdBlocks(f)) + '</div>');

    // Section 5: Similar Styles + Multi-Style Qty Breakdown + 6-Month Impact & Actions
    html.push('<div class="card"><h2>' + esc(t('secImpact')) + '</h2>');

    // Similar Styles panel (add styles that can apply the same Kaizen -> auto-sums 6M Qty)
    var sameOpSugg = simSuggestions.filter(function (s) { return s.reason === 'sameOp'; });
    html.push('<div class="mbox" style="margin-bottom:12px">');
    html.push('<div class="row" style="margin-bottom:6px;flex-wrap:wrap">'
      + '<b class="small" style="color:var(--accent)">' + esc(t('simStylesTitle')) + '</b>'
      + '<span class="grow"></span>'
      + (sameOpSugg.length > 1 ? ('<button type="button" class="sm primary" id="btnAddAllSimOp">' + esc(t('simStylesAddAll', { n: sameOpSugg.length })) + '</button>') : '')
      + '</div>');
    html.push('<div class="row" style="gap:6px">'
      + '<input id="inSimStyle" list="dlStyles" placeholder="' + esc(t('simStylesPh')) + '" style="flex:1;min-width:200px">'
      + '<button type="button" class="sm primary" id="btnAddSimStyle">' + esc(t('simStylesAdd')) + '</button>'
      + '</div>');
    if (simSuggestions.length) {
      html.push('<div class="small muted" style="margin-top:8px;margin-bottom:4px">' + esc(t('simStylesSuggest')) + '</div>');
      html.push('<div class="row" style="flex-wrap:wrap;gap:6px">'
        + simSuggestions.map(function (s) {
          var qLbl = s.qty > 0 ? (' · ' + s.qty.toLocaleString()) : '';
          var rLbl = s.reason === 'sameOp' ? t('simReasonOp') : t('simReasonFam');
          return '<button type="button" class="sm" data-add-sim="' + esc(s.style) + '" title="' + esc(s.matchedCode) + '">+ ' + esc(s.style) + esc(qLbl) + ' <span class="muted">(' + esc(rLbl) + ')</span></button>';
        }).join('') + '</div>');
    }
    if (sb.styles.length > 1 || (f.similarStyles && f.similarStyles.length)) {
      html.push('<div style="margin-top:10px"><div class="small muted" style="font-weight:600;margin-bottom:4px">' + esc(t('styleQtyTitle')) + '</div>'
        + '<table><thead><tr><th>' + esc(t('colStyle')) + '</th><th style="width:92px">Type</th><th>Source</th><th class="n" style="width:150px">' + esc(t('fQty6m')) + '</th><th style="width:34px"></th></tr></thead><tbody>'
        + sb.styles.map(function (st) {
          return '<tr><td><b>' + esc(st.style) + '</b></td>'
            + '<td><span class="tag ' + (st.isSimilar ? 't-info' : 't-mute') + '">' + esc(st.isSimilar ? t('simTagSimilar') : t('simTagPrimary')) + '</span></td>'
            + '<td><span class="tag ' + (st.fromPlan ? 't-ok' : 't-warn') + '">' + esc(st.fromPlan ? t('styleQtyFromPlan') : t('styleQtyManual')) + '</span></td>'
            + '<td class="n"><input type="number" step="1" data-sq="' + esc(st.key) + '" value="' + st.qty + '" style="width:130px;text-align:right"></td>'
            + '<td>' + (st.isSimilar ? '<button type="button" class="sm bad" data-rm-sim="' + esc(st.key) + '" style="padding:1px 6px">✕</button>' : '') + '</td></tr>';
        }).join('') + '</tbody></table>'
        + '<div class="sum-bar"><span><b>' + sb.styles.length + '</b> styles</span><span class="grow"></span><span>' + esc(t('styleQtyTotal')) + ' <b id="simTotalQtyTxt" style="font-size:16px;color:var(--accent)">' + sb.totalQty.toLocaleString() + '</b></span></div></div>');
    }
    html.push('</div>');
    html.push('<div class="grid4">');
    html.push('<div class="fld"><label>' + esc(t('fSamBefore')) + '</label><input type="number" step="0.0001" id="fSamB" value="' + esc(f.samBefore) + '" placeholder="' + m.samBefore + '"></div>');
    html.push('<div class="fld"><label>' + esc(t('fSamAfter')) + '</label><input type="number" step="0.0001" id="fSamA" value="' + esc(f.samAfter) + '" placeholder="' + m.samAfter + '"></div>');
    html.push('<div class="fld"><label>' + esc(t('fQty6m')) + '</label><input type="number" step="1" id="fQty" value="' + esc(f.qty6m) + '" placeholder="50000"></div>');
    html.push('<div class="fld"><label>' + esc(t('fCostUsd')) + '</label><input type="number" step="0.01" id="fUsd" value="' + esc(f.costUsd) + '" placeholder="0"></div>');
    html.push('</div>');
    html.push('<div class="fld" style="margin-top:10px"><label>' + esc(t('fRemarks')) + '</label><input id="fRem" value="' + esc(f.remarks) + '"></div>');
    html.push('<div class="metrics-strip" id="metricsStrip">' + renderMetricsStripHtml(m) + '</div>');

    html.push('<div class="row" style="margin-top:14px">');
    html.push('<button type="button" id="btnDraft">' + esc(t('btnDraft')) + '</button>');
    html.push('<button type="button" class="primary" id="btnSubmit">' + esc(t('btnSubmit')) + '</button>');
    html.push('<button type="button" class="sm" id="btnExpDet">' + esc(t('btnExportDetail')) + '</button>');
    html.push('</div></div>');

    $('main').innerHTML = html.join('');
    bindFormEvents();
    renderThumbs('Before', f.imagesBefore);
    renderThumbs('After', f.imagesAfter);
    saveWorkDraft(true);
  }

  function renderDupBoxHtml(dups, reason) {
    if (!dups.length) return '<div class="alert ok">✓ ' + esc(t('dupNone')) + '</div>';
    var rows = dups.slice(0, 8).map(function (d) {
      return '<tr><td><span class="tag ' + (d.matchType === 'EXACT' ? 't-bad' : 't-warn') + '">' + esc(d.matchType) + '</span></td>'
        + '<td><b>' + esc(d.matchedCode) + '</b></td>'
        + '<td>' + esc(d.kpNo || d.source) + '</td>'
        + '<td>' + esc(d.period) + '</td>'
        + '<td>' + esc(d.pu + (d.projectName ? ' · ' + d.projectName : '')) + '</td></tr>';
    }).join('');
    return '<div class="alert warn"><b>⚠ ' + esc(t('dupFound', { n: dups.length })) + '</b>'
      + '<table style="margin-top:6px;background:var(--panel)"><tbody>' + rows + '</tbody></table>'
      + '<div class="fld" style="margin-top:8px"><label>' + esc(t('dupOverrideLabel')) + '</label>'
      + '<input id="fDupReason" value="' + esc(reason || '') + '" placeholder="' + esc(t('dupOverridePh')) + '"></div></div>';
  }

  function renderGsdEditorHtml(side, rows) {
    var total = C.sumGsdSam(rows);
    var tableHtml = rows && rows.length
      ? '<div class="scroll" style="max-height:200px;margin-top:6px"><table><thead><tr><th>Code</th><th class="n">Freq</th><th>Description</th><th class="n">TMU</th><th class="n">SAM</th></tr></thead><tbody>'
        + rows.map(function (r) {
          return '<tr><td>' + esc(r.code) + '</td><td class="n">' + r.freq + '</td><td>' + esc(r.desc) + '</td><td class="n">' + r.tmu + '</td><td class="n">' + r.sam + '</td></tr>';
        }).join('') + '</tbody></table></div>'
      : '';
    return '<div><h3>' + esc(t('gsd' + side)) + ' <span class="tag t-info">' + esc(t('gsdTotal')) + ' ' + total.toFixed(4) + '</span></h3>'
      + '<textarea id="gsdPaste' + side + '" rows="2" placeholder="' + esc(t('gsdPastePh')) + '"></textarea>'
      + '<div class="row" style="margin-top:4px"><button type="button" class="sm" id="gsdApply' + side + '">' + esc(t('gsdApply')) + '</button>'
      + '<button type="button" class="sm" id="gsdClear' + side + '">' + esc(t('gsdClear')) + '</button></div>'
      + tableHtml + '</div>';
  }

  function renderMetricsStripHtml(m) {
    var tierCls = m.counterCheck === 'Token/Quarterly' ? 't-ok' : (m.counterCheck === 'Token' ? 't-info' : (m.counterCheck === '6S' ? 't-warn' : 't-mute'));
    return '<div class="mbox"><div class="ml">' + esc(t('mOutBefore')) + ' / ' + esc(t('mOutAfter')) + '</div><div class="mv">' + m.outputBefore + ' → ' + m.outputAfter + '</div></div>'
      + '<div class="mbox"><div class="ml">' + esc(t('mSamSave')) + '</div><div class="mv">' + m.samSaving.toFixed(4) + '</div></div>'
      + '<div class="mbox"><div class="ml">' + esc(t('mPctProd')) + '</div><div class="mv">' + (m.pctProd * 100).toFixed(1) + '%</div></div>'
      + '<div class="mbox"><div class="ml">' + esc(t('mSah6m')) + '</div><div class="mv" style="color:var(--ok)">' + m.sahSaving.toLocaleString() + '</div></div>'
      + (m.costUsd > 0 ? '<div class="mbox"><div class="ml">' + esc(t('mCostVnd')) + '</div><div class="mv">' + m.costVnd.toLocaleString() + '</div></div>' : '')
      + '<div class="mbox"><div class="ml">' + esc(t('mTier')) + '</div><div class="mv"><span class="tag ' + tierCls + '">' + esc(m.counterCheck) + '</span></div></div>'
      + '<div class="mbox"><div class="ml">' + esc(t('mPdnDate')) + '</div><div class="mv">' + esc(m.commPdnLabel) + '</div></div>'
      + '<div class="mbox"><div class="ml">' + esc(t('mSamDate')) + '</div><div class="mv">' + esc(m.convertSamLabel) + '</div></div>';
  }

  async function renderThumbs(side, refs) {
    var box = $('th' + side);
    if (!box) return;
    var arr = refs || [];
    var parts = [];
    for (var i = 0; i < arr.length; i++) {
      var src = await resolveMediaSrc(arr[i]);
      if (src) {
        parts.push('<div class="thumb"><img src="' + esc(src) + '" data-zoom="' + esc(src) + '"><button type="button" data-rm-img="' + side + ':' + i + '">✕</button></div>');
      }
    }
    box.innerHTML = parts.join('');
    [].forEach.call(box.querySelectorAll('[data-rm-img]'), function (b) {
      b.onclick = function () {
        var p = b.getAttribute('data-rm-img').split(':');
        S.form['images' + p[0]].splice(Number(p[1]), 1);
        renderThumbs(p[0], S.form['images' + p[0]]);
      };
    });
    [].forEach.call(box.querySelectorAll('img[data-zoom]'), function (im) {
      im.onclick = function () { openLightbox(im.getAttribute('data-zoom')); };
    });
  }

  function refreshFormLiveCalcs() {
    saveWorkDraft();
    var f = S.form;
    var m = C.calcMetrics(f, S.cfg);
    var strip = $('metricsStrip');
    if (strip) strip.innerHTML = renderMetricsStripHtml(m);
    var opCodes = (f.operations || []).map(function (o) { return o.code; }).filter(Boolean);
    var dups = C.checkDuplicateCodes(opCodes, f.id, S.items, S.historyCodes);
    var db = $('dupBox');
    if (db) {
      db.innerHTML = renderDupBoxHtml(dups, f.dupOverrideReason);
      var dr = $('fDupReason');
      if (dr) dr.oninput = function () { S.form.dupOverrideReason = dr.value; };
    }
    var gban = $('gsdOpBanner');
    if (gban && f.operations.length) {
      var ai = S.gsdTab === 'all' ? 0 : Math.min(Number(S.gsdTab) || 0, f.operations.length - 1);
      var ao = f.operations[ai] || f.operations[0];
      var maL = ao.machineAfter === '__OTHER__' ? (ao.machineAfterOther || 'Other') : (ao.machineAfter || '');
      var mcB = (ao.machineBefore || maL) ? ('<span class="tag t-mute">' + esc((ao.machineBefore || '—') + ' → ' + (maL || '—')) + '</span>') : '';
      gban.innerHTML = '<span class="tag t-info"><b>' + esc(ao.opnNo ? ('OPN ' + ao.opnNo) : ('OPN ' + (ai + 1))) + '</b></span>'
        + (ao.code ? ('<b>' + esc(ao.code) + '</b>') : '<span class="muted small">(no code)</span>')
        + '<span class="small" style="flex:1">' + esc(ao.desc || '') + '</span>'
        + mcB
        + '<span class="tag t-ok">SMV: <b>' + C.num(ao.smv).toFixed(4) + '</b></span>';
    }
  }

  function bindFormEvents() {
    var f = S.form;
    $('fNewBtn').onclick = function () {
      if (hasFormData(f) && !window.confirm(t('confirmNewForm'))) return;
      clearWorkDraft();
      S.form = newBlankForm();
      renderFormTab();
    };
    $('fProj').oninput = function (e) { f.projectName = e.target.value; saveWorkDraft(); };
    $('fPu').onchange = function (e) { f.pu = e.target.value; saveWorkDraft(); };
    $('fDept').oninput = function (e) { f.department = e.target.value; saveWorkDraft(); };
    $('fType').onchange = function (e) { f.type = e.target.value; saveWorkDraft(); };
    $('fKType').onchange = function (e) {
      f.kaizenType = e.target.value;
      saveWorkDraft();
      if (f.kaizenType === 'Combine OPN' && f.operations.length > 1) { f.gsdMode = 'combine'; renderFormTab(); }
    };
    $('fDate').onchange = function (e) { f.kaizenDate = e.target.value; refreshFormLiveCalcs(); };
    $('bProd').onchange = function (e) { f.benefits.productivity = e.target.checked; saveWorkDraft(); };
    $('bCost').onchange = function (e) { f.benefits.costSaving = e.target.checked; saveWorkDraft(); };
    $('bOther').onchange = function (e) { f.benefits.others = e.target.checked; saveWorkDraft(); };
    $('fProb').oninput = function (e) { f.problemStatement = e.target.value; saveWorkDraft(); };
    $('fBefDesc').oninput = function (e) { f.beforeDesc = e.target.value; saveWorkDraft(); };
    $('fAftDesc').oninput = function (e) { f.afterDesc = e.target.value; saveWorkDraft(); };
    ['Before', 'After'].forEach(function (side) {
      var k = side[0];
      $('btnVid' + k).onclick = async function () {
        if (window.showOpenFilePicker) {
          try {
            var pickerOpts = {
              multiple: true,
              types: [{ description: 'Videos', accept: { 'video/*': ['.mp4', '.mov', '.webm', '.mkv', '.avi', '.m4v'] } }]
            };
            if (S.videoDir) pickerOpts.startIn = S.videoDir;
            var handles = await window.showOpenFilePicker(pickerOpts);
            for (var hi = 0; hi < handles.length; hi++) {
              var fObj = await handles[hi].getFile();
              var linked = await linkVideoHandleOrFile(handles[hi], fObj);
              f['videos' + side].push({ label: linked.label, opn: '', ref: linked.ref });
            }
            renderFormTab();
            return;
          } catch (e) { if (e && e.name === 'AbortError') return; }
        }
        $('inVid' + k).click();
      };
      $('inVid' + k).onchange = async function (e) {
        if (!e.target.files.length) return;
        for (var vi = 0; vi < e.target.files.length; vi++) {
          var file = e.target.files[vi];
          var linked = await linkVideoHandleOrFile(null, file);
          f['videos' + side].push({ label: linked.label, opn: '', ref: linked.ref });
        }
        renderFormTab();
        e.target.value = '';
      };
      $('btnVidUrl' + k).onclick = function () {
        f['videos' + side].push({ label: side + ' #' + (f['videos' + side].length + 1), opn: '', ref: '' });
        renderFormTab();
      };
    });
    [].forEach.call(document.querySelectorAll('[data-vi]'), function (inp) {
      inp.oninput = function () {
        var p = inp.getAttribute('data-vi').split(':');
        f['videos' + p[0]][Number(p[1])][p[2]] = inp.value;
      };
    });
    [].forEach.call(document.querySelectorAll('[data-vrm]'), function (b) {
      b.onclick = function () {
        var p = b.getAttribute('data-vrm').split(':');
        f['videos' + p[0]].splice(Number(p[1]), 1);
        renderFormTab();
      };
    });
    [].forEach.call(document.querySelectorAll('[data-vplay]'), function (b) {
      b.onclick = function () {
        var p = b.getAttribute('data-vplay').split(':');
        var v = f['videos' + p[0]][Number(p[1])];
        if (v && v.ref) openVideoWindow(v.ref, v.label || t('viewVideo' + p[0]));
      };
    });
    $('fSamB').oninput = function (e) { f.samBefore = e.target.value; refreshFormLiveCalcs(); };
    $('fSamA').oninput = function (e) { f.samAfter = e.target.value; refreshFormLiveCalcs(); };
    $('fQty').oninput = function (e) { f.qty6m = e.target.value; f.qtyManualOverride = true; refreshFormLiveCalcs(); };
    function addSimilarStyleName(rawSt) {
      var st = C.cleanStr(rawSt);
      if (!st) return;
      if (!Array.isArray(f.similarStyles)) f.similarStyles = [];
      var k = st.toUpperCase();
      var already = false;
      (f.operations || []).forEach(function (o) {
        (o.styles || []).forEach(function (x) { if (C.cleanStr(x).toUpperCase() === k) already = true; });
      });
      f.similarStyles.forEach(function (x) { if (C.cleanStr(x).toUpperCase() === k) already = true; });
      if (!already) f.similarStyles.push(st);
      f.qtyManualOverride = false;
      var sbNow = C.collectStyleBreakdown(f.operations, f.styleQtys, S.samLookup.stylesByKey, f.similarStyles);
      f.qty6m = sbNow.totalQty;
      renderFormTab();
    }
    if ($('btnAddSimStyle')) {
      $('btnAddSimStyle').onclick = function () {
        var inp = $('inSimStyle');
        if (!inp || !inp.value.trim()) return;
        inp.value.split(/[,;\n]+/).map(C.cleanStr).filter(Boolean).forEach(function (st) {
          addSimilarStyleName(st);
        });
      };
    }
    if ($('inSimStyle')) {
      $('inSimStyle').onkeydown = function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); $('btnAddSimStyle').click(); }
      };
    }
    [].forEach.call(document.querySelectorAll('[data-add-sim]'), function (b) {
      b.onclick = function () { addSimilarStyleName(b.getAttribute('data-add-sim')); };
    });
    if ($('btnAddAllSimOp')) {
      $('btnAddAllSimOp').onclick = function () {
        var curSb = C.collectStyleBreakdown(f.operations, f.styleQtys, S.samLookup.stylesByKey, f.similarStyles);
        var suggs = C.findSimilarStyles(f.operations, curSb.styles.map(function (x) { return x.key; }), S.samLookup)
          .filter(function (s) { return s.reason === 'sameOp'; });
        suggs.forEach(function (s) { f.similarStyles.push(s.style); });
        f.qtyManualOverride = false;
        var sbNow = C.collectStyleBreakdown(f.operations, f.styleQtys, S.samLookup.stylesByKey, f.similarStyles);
        f.qty6m = sbNow.totalQty;
        renderFormTab();
      };
    }
    [].forEach.call(document.querySelectorAll('[data-rm-sim]'), function (b) {
      b.onclick = function () {
        var rk = b.getAttribute('data-rm-sim');
        f.similarStyles = (f.similarStyles || []).filter(function (x) { return C.cleanStr(x).toUpperCase() !== rk; });
        f.qtyManualOverride = false;
        var sbNow = C.collectStyleBreakdown(f.operations, f.styleQtys, S.samLookup.stylesByKey, f.similarStyles);
        f.qty6m = sbNow.totalQty;
        renderFormTab();
      };
    });
    [].forEach.call(document.querySelectorAll('[data-sq]'), function (inp) {
      inp.oninput = function () {
        var k = inp.getAttribute('data-sq');
        f.styleQtys[k] = C.num(inp.value);
        f.qtyManualOverride = false;
        var sb2 = C.collectStyleBreakdown(f.operations, f.styleQtys, S.samLookup.stylesByKey, f.similarStyles);
        f.qty6m = sb2.totalQty;
        $('fQty').value = sb2.totalQty;
        if ($('simTotalQtyTxt')) $('simTotalQtyTxt').textContent = sb2.totalQty.toLocaleString();
        refreshFormLiveCalcs();
      };
    });
    $('fUsd').oninput = function (e) { f.costUsd = e.target.value; refreshFormLiveCalcs(); };
    $('fRem').oninput = function (e) { f.remarks = e.target.value; refreshFormLiveCalcs(); };
    if ($('fDupReason')) $('fDupReason').oninput = function (e) { f.dupOverrideReason = e.target.value; };

    $('addEmpBtn').onclick = function () { f.employees.push({ id: '', name: '' }); renderFormTab(); };
    [].forEach.call(document.querySelectorAll('[data-ei]'), function (inp) {
      inp.oninput = function () { f.employees[Number(inp.getAttribute('data-ei'))][inp.getAttribute('data-ek')] = inp.value; };
    });
    [].forEach.call(document.querySelectorAll('[data-rm-emp]'), function (b) {
      b.onclick = function () { f.employees.splice(Number(b.getAttribute('data-rm-emp')), 1); renderFormTab(); };
    });

    if ($('pickStyleIn')) {
      $('pickStyleIn').onchange = function (e) { S.pickStyleVal = e.target.value.trim(); renderFormTab(); };
      $('btnAddStyleOp').onclick = function () {
        var idxSel = $('pickOpSel').value;
        var list = S.samLookup.opsByStyle[S.pickStyleVal.toUpperCase()] || [];
        if (idxSel === '' || !list[Number(idxSel)]) return;
        var o = list[Number(idxSel)];
        var target = (f.operations.length === 1 && !f.operations[0].code) ? f.operations[0] : null;
        var newRow = { opnNo: o.opNo || '', code: o.code, desc: o.desc || '', machineBefore: o.machine || '', machineAfter: o.machine || '', machineAfterOther: '', smv: o.smv || '', styles: [o.style || S.pickStyleVal], gsdBefore: [], gsdAfter: [] };
        if (target) f.operations[0] = newRow; else f.operations.push(newRow);
        S.gsdTab = String(f.operations.length - 1);
        var stHit = S.samLookup.stylesByKey[(o.style || S.pickStyleVal).toUpperCase()];
        if (stHit && stHit.qty > 0) f.qtyManualOverride = false;
        renderFormTab();
      };
    }

    $('addOpBtn').onclick = function () {
      var prevStyles = (f.operations[f.operations.length - 1] && f.operations[f.operations.length - 1].styles) || [];
      f.operations.push({ opnNo: '', code: '', desc: '', machineBefore: '', machineAfter: '', machineAfterOther: '', smv: '', styles: prevStyles.slice(), gsdBefore: [], gsdAfter: [] });
      S.gsdTab = String(f.operations.length - 1);
      renderFormTab();
    };

    function autoFillOpByNumber(idx) {
      var opRow = f.operations[idx];
      if (!opRow) return false;
      var opn = C.cleanStr(opRow.opnNo);
      if (!opn) return false;
      // Find active style: this row's style -> picker style -> first row's style
      var candStyles = [];
      if (opRow.styles && opRow.styles.length) candStyles = candStyles.concat(opRow.styles);
      if (S.pickStyleVal) candStyles.push(S.pickStyleVal);
      if (f.operations[0] && f.operations[0].styles && f.operations[0].styles.length) candStyles = candStyles.concat(f.operations[0].styles);
      var hit = null, matchedStyle = '';
      for (var si = 0; si < candStyles.length; si++) {
        var sk = C.cleanStr(candStyles[si]).toUpperCase();
        var ops = S.samLookup.opsByStyle[sk];
        if (!ops || !ops.length) continue;
        var found = ops.find(function (x) { return C.cleanStr(x.opNo).toUpperCase() === opn.toUpperCase(); });
        if (found) { hit = found; matchedStyle = candStyles[si]; break; }
      }
      if (!hit) return false;
      opRow.code = hit.code || opRow.code;
      opRow.desc = hit.desc || opRow.desc;
      opRow.machineBefore = hit.machine || opRow.machineBefore;
      if (!opRow.machineAfterManual && opRow.machineBefore) opRow.machineAfter = opRow.machineBefore;
      opRow.smv = hit.smv || opRow.smv;
      if (!(opRow.styles || []).length && matchedStyle) opRow.styles = [matchedStyle];

      // Sync DOM inputs without losing focus on opnNo
      var setVal = function (k, v) {
        var el = document.querySelector('[data-oi="' + idx + '"][data-ok="' + k + '"]');
        if (!el) return;
        if (el.tagName === 'SELECT' && v && ![].some.call(el.options, function (opt) { return opt.value === v; })) {
          var newOpt = document.createElement('option');
          newOpt.value = v; newOpt.textContent = v;
          el.insertBefore(newOpt, el.options[1] || null);
        }
        el.value = v;
      };
      setVal('code', opRow.code);
      setVal('desc', opRow.desc);
      setVal('machineBefore', opRow.machineBefore);
      setVal('machineAfter', opRow.machineAfter);
      setVal('smv', opRow.smv);
      setVal('styles', (opRow.styles || []).join(', '));
      return true;
    }

    [].forEach.call(document.querySelectorAll('[data-oi]'), function (inp) {
      var idx = Number(inp.getAttribute('data-oi'));
      var key = inp.getAttribute('data-ok');
      var evName = inp.tagName === 'SELECT' ? 'onchange' : 'oninput';
      inp[evName] = function () {
        if (key === 'styles') {
          f.operations[idx].styles = inp.value.split(/[,;\n]+/).map(C.cleanStr).filter(Boolean);
          if (f.operations[idx].opnNo && !f.operations[idx].code) autoFillOpByNumber(idx);
          f.qtyManualOverride = false;
          var sbNow = C.collectStyleBreakdown(f.operations, f.styleQtys, S.samLookup.stylesByKey, f.similarStyles);
          if (sbNow.totalQty > 0) { f.qty6m = sbNow.totalQty; $('fQty').value = sbNow.totalQty; }
          if (sbNow.styles.length > 1) { renderFormTab(); return; }
        } else if (key === 'machineAfter') {
          f.operations[idx].machineAfter = inp.value;
          f.operations[idx].machineAfterManual = true;
          renderFormTab();
          return;
        } else {
          f.operations[idx][key] = inp.value;
          if (key === 'machineBefore' && !f.operations[idx].machineAfterManual) {
            f.operations[idx].machineAfter = inp.value;
            var maSel = document.querySelector('[data-oi="' + idx + '"][data-ok="machineAfter"]');
            if (maSel) {
              if (inp.value && ![].some.call(maSel.options, function (opt) { return opt.value === inp.value; })) {
                var oEl = document.createElement('option');
                oEl.value = inp.value; oEl.textContent = inp.value;
                maSel.insertBefore(oEl, maSel.options[1] || null);
              }
              maSel.value = inp.value;
            }
          }
          if (key === 'opnNo') {
            autoFillOpByNumber(idx);
          }
          // Auto-fill Opn No, description, Machine Before, SMV & style from SAM Saving library
          if (key === 'code') {
            var hit = S.samLookup.opsByCode[C.normOpCode(inp.value)];
            if (hit) {
              if (!f.operations[idx].opnNo && hit.opNo) {
                f.operations[idx].opnNo = hit.opNo;
                var nEl = document.querySelector('[data-oi="' + idx + '"][data-ok="opnNo"]');
                if (nEl) nEl.value = hit.opNo;
              }
              if (!f.operations[idx].desc && hit.desc) {
                f.operations[idx].desc = hit.desc;
                var dEl = document.querySelector('[data-oi="' + idx + '"][data-ok="desc"]');
                if (dEl) dEl.value = hit.desc;
              }
              if (!f.operations[idx].machineBefore && hit.machine) {
                f.operations[idx].machineBefore = hit.machine;
                var mEl = document.querySelector('[data-oi="' + idx + '"][data-ok="machineBefore"]');
                if (mEl) mEl.value = hit.machine;
                if (!f.operations[idx].machineAfterManual) {
                  f.operations[idx].machineAfter = hit.machine;
                  var maSel2 = document.querySelector('[data-oi="' + idx + '"][data-ok="machineAfter"]');
                  if (maSel2) {
                    if (![].some.call(maSel2.options, function (opt) { return opt.value === hit.machine; })) {
                      var oEl2 = document.createElement('option');
                      oEl2.value = hit.machine; oEl2.textContent = hit.machine;
                      maSel2.insertBefore(oEl2, maSel2.options[1] || null);
                    }
                    maSel2.value = hit.machine;
                  }
                }
              }
              if (!f.operations[idx].smv && hit.smv) {
                f.operations[idx].smv = hit.smv;
                var sEl = document.querySelector('[data-oi="' + idx + '"][data-ok="smv"]');
                if (sEl) sEl.value = hit.smv;
              }
              if (!(f.operations[idx].styles || []).length && hit.style) {
                f.operations[idx].styles = [hit.style];
                var stEl = document.querySelector('[data-oi="' + idx + '"][data-ok="styles"]');
                if (stEl) stEl.value = hit.style;
              }
            }
          }
        }
        refreshFormLiveCalcs();
      };
      if (key === 'machineBefore' || key === 'smv') {
        inp.onchange = function () {
          var hasAce = f.operations.some(function (o) { return (o.gsdBefore && o.gsdBefore.length) || (o.gsdAfter && o.gsdAfter.length); }) || (f.gsdAfterCombined && f.gsdAfterCombined.length);
          if (hasAce) {
            syncGsdTotalsToSam();
            renderFormTab();
          } else {
            refreshFormLiveCalcs();
          }
        };
      }
    });
    [].forEach.call(document.querySelectorAll('[data-rm-op]'), function (b) {
      b.onclick = function () {
        var rIdx = Number(b.getAttribute('data-rm-op'));
        f.operations.splice(rIdx, 1);
        if (S.gsdTab !== 'all' && Number(S.gsdTab) >= f.operations.length) {
          S.gsdTab = String(Math.max(0, f.operations.length - 1));
        }
        syncGsdTotalsToSam();
        renderFormTab();
      };
    });

    // Image upload & Ctrl+V paste
    ['Before', 'After'].forEach(function (side) {
      var btn = $('btnImg' + side[0]);
      var inp = $('inImg' + side[0]);
      var dz = $('dz' + side);
      btn.onclick = function () { inp.click(); };
      inp.onchange = async function () {
        for (var i = 0; i < inp.files.length; i++) {
          var dUrl = await compressImageFile(inp.files[i]);
          var ref = await storeMediaImage(dUrl, f.id, side.toLowerCase());
          f['images' + side].push(ref);
        }
        inp.value = '';
        renderThumbs(side, f['images' + side]);
      };
      dz.onpaste = async function (ev) {
        var items = (ev.clipboardData || {}).items || [];
        for (var i = 0; i < items.length; i++) {
          if (items[i].type.indexOf('image/') === 0) {
            ev.preventDefault();
            var dUrl = await compressImageFile(items[i].getAsFile());
            var ref = await storeMediaImage(dUrl, f.id, side.toLowerCase());
            f['images' + side].push(ref);
            renderThumbs(side, f['images' + side]);
          }
        }
      };
    });

    // ACE mode switch (Combine into 1 After vs Separate), paste, populate, bundling, freq edit, remove & add from library
    function getAceRowsByBox(boxId) {
      if (boxId === 'COMB_A') return f.gsdAfterCombined;
      var p = boxId.split(':');
      var op = f.operations[Number(p[1])];
      if (!op) return null;
      var key = p[0] === 'B' ? 'gsdBefore' : 'gsdAfter';
      if (!Array.isArray(op[key])) op[key] = [];
      return op[key];
    }
    function setAceRowsByBox(boxId, rows) {
      if (boxId === 'COMB_A') f.gsdAfterCombined = rows;
      else {
        var p = boxId.split(':');
        var op = f.operations[Number(p[1])];
        if (op) op[p[0] === 'B' ? 'gsdBefore' : 'gsdAfter'] = rows;
      }
    }
    function syncGsdTotalsToSam() {
      var tb = 0, ta = 0;
      if (f.gsdMode === 'combine' && f.operations.length > 1) {
        f.operations.forEach(function (o) {
          var ai = C.getMachineAllowance(o.machineBefore);
          tb += C.calcAceTotal(o.gsdBefore, o.bundlingBefore, ai.factor).totalSam;
        });
        var pAi = C.getMachineAllowance(f.operations[0] && f.operations[0].machineBefore);
        ta = C.calcAceTotal(f.gsdAfterCombined, f.bundlingAfterCombined, pAi.factor).totalSam;
      } else {
        f.operations.forEach(function (o) {
          var ai = C.getMachineAllowance(o.machineBefore);
          tb += C.calcAceTotal(o.gsdBefore, o.bundlingBefore, ai.factor).totalSam;
          ta += C.calcAceTotal(o.gsdAfter, o.bundlingAfter, ai.factor).totalSam;
        });
      }
      if (tb > 0) f.samBefore = C.roundN(tb, 4);
      var hasAfter = (f.gsdAfterCombined && f.gsdAfterCombined.length)
        || C.num(f.bundlingAfterCombined) > 0
        || f.operations.some(function (o) { return (o.gsdAfter && o.gsdAfter.length) || C.num(o.bundlingAfter) > 0; });
      if (ta > 0 || hasAfter) {
        f.samAfter = C.roundN(ta, 4);
      }
    }
    [].forEach.call(document.querySelectorAll('[data-gmode]'), function (b) {
      b.onclick = function () {
        f.gsdMode = b.getAttribute('data-gmode');
        syncGsdTotalsToSam();
        renderFormTab();
      };
    });
    [].forEach.call(document.querySelectorAll('[data-gapp]'), function (b) {
      b.onclick = function () {
        var boxId = b.getAttribute('data-gapp');
        var taEl = document.querySelector('[data-gp="' + boxId + '"]');
        var parsed = C.parseGsdPaste(taEl ? taEl.value : '');
        if (!parsed.length) return;
        setAceRowsByBox(boxId, parsed);
        // Auto-populate After when pasting Before if After is still empty
        if (boxId.indexOf('B:') === 0) {
          var idxB = Number(boxId.split(':')[1]);
          if (f.gsdMode === 'combine' && f.operations.length > 1) {
            if (!f.gsdAfterCombined || !f.gsdAfterCombined.length) {
              var allB = [];
              f.operations.forEach(function (o) { (o.gsdBefore || []).forEach(function (r) { allB.push(Object.assign({}, r)); }); });
              f.gsdAfterCombined = allB;
            }
          } else {
            var opB = f.operations[idxB];
            if (opB && (!opB.gsdAfter || !opB.gsdAfter.length)) {
              opB.gsdAfter = parsed.map(function (r) { return Object.assign({}, r); });
              if ((opB.bundlingAfter === '' || opB.bundlingAfter === undefined) && opB.bundlingBefore) {
                opB.bundlingAfter = opB.bundlingBefore;
              }
            }
          }
        }
        syncGsdTotalsToSam();
        renderFormTab();
      };
    });
    [].forEach.call(document.querySelectorAll('[data-gpop]'), function (b) {
      b.onclick = function () {
        var src = b.getAttribute('data-gpop');
        if (src === 'COMB_ALL') {
          var allB = [];
          var sumBund = 0;
          f.operations.forEach(function (o) {
            (o.gsdBefore || []).forEach(function (r) { allB.push(Object.assign({}, r)); });
            sumBund += C.num(o.bundlingBefore);
          });
          f.gsdAfterCombined = allB;
          if (sumBund > 0) f.bundlingAfterCombined = C.roundN(sumBund, 4);
        } else if (src.indexOf('B:') === 0) {
          var idxP = Number(src.split(':')[1]);
          var opP = f.operations[idxP];
          if (opP) {
            opP.gsdAfter = (opP.gsdBefore || []).map(function (r) { return Object.assign({}, r); });
            opP.bundlingAfter = opP.bundlingBefore || '';
          }
        }
        syncGsdTotalsToSam();
        renderFormTab();
      };
    });
    [].forEach.call(document.querySelectorAll('[data-gclr]'), function (b) {
      b.onclick = function () {
        setAceRowsByBox(b.getAttribute('data-gclr'), []);
        syncGsdTotalsToSam();
        renderFormTab();
      };
    });
    [].forEach.call(document.querySelectorAll('[data-gbund]'), function (inp) {
      inp.onchange = function () {
        var boxId = inp.getAttribute('data-gbund');
        var val = inp.value === '' ? '' : C.num(inp.value);
        if (boxId === 'COMB_A') f.bundlingAfterCombined = val;
        else {
          var p = boxId.split(':');
          var op = f.operations[Number(p[1])];
          if (op) op[p[0] === 'B' ? 'bundlingBefore' : 'bundlingAfter'] = val;
        }
        syncGsdTotalsToSam();
        renderFormTab();
      };
    });
    [].forEach.call(document.querySelectorAll('[data-gfreq]'), function (inp) {
      inp.onchange = function () {
        var parts = inp.getAttribute('data-gfreq').split(':');
        var boxId = parts.length === 3 ? (parts[0] + ':' + parts[1]) : parts[0];
        var ri = Number(parts[parts.length - 1]);
        var rows = getAceRowsByBox(boxId);
        if (!rows || !rows[ri]) return;
        var r = rows[ri];
        var oldFreq = C.num(r.freq) || 1;
        var uTmu = r.unitTmu !== undefined ? C.num(r.unitTmu) : (oldFreq > 0 ? C.roundN(C.num(r.tmu) / oldFreq, 3) : C.num(r.tmu));
        if (!uTmu && r.code) {
          var libHit = C.lookupAceCode(r.code);
          if (libHit) uTmu = libHit.tmu;
        }
        var newFreq = Math.max(0, C.num(inp.value));
        r.unitTmu = uTmu;
        r.freq = newFreq;
        r.tmu = C.roundN(uTmu * newFreq, 3);
        r.sam = C.roundN(r.tmu * 0.0005, 4);
        syncGsdTotalsToSam();
        renderFormTab();
      };
    });
    [].forEach.call(document.querySelectorAll('[data-grm]'), function (b) {
      b.onclick = function () {
        var parts = b.getAttribute('data-grm').split(':');
        var boxId = parts.length === 3 ? (parts[0] + ':' + parts[1]) : parts[0];
        var ri = Number(parts[parts.length - 1]);
        var rows = getAceRowsByBox(boxId);
        if (!rows) return;
        rows.splice(ri, 1);
        syncGsdTotalsToSam();
        renderFormTab();
      };
    });
    function addAceCodeToBox(boxId) {
      var codeEl = document.querySelector('[data-gadd-code="' + boxId + '"]');
      var freqEl = document.querySelector('[data-gadd-freq="' + boxId + '"]');
      var rawCode = C.cleanStr(codeEl ? codeEl.value : '');
      if (!rawCode) return;
      var freq = Math.max(1, C.num(freqEl ? freqEl.value : 1) || 1);
      var hit = C.lookupAceCode(rawCode);
      var unitTmu = hit ? hit.tmu : 0;
      var tmu = C.roundN(unitTmu * freq, 3);
      var sam = C.roundN(tmu * 0.0005, 4);
      var desc = hit ? (S.lang === 'vi' && hit.descVi ? (hit.desc + ' — ' + hit.descVi) : hit.desc) : rawCode;
      var rows = getAceRowsByBox(boxId);
      if (!rows) return;
      rows.push({
        code: hit ? hit.code : rawCode.toUpperCase(),
        freq: freq,
        desc: desc,
        unitTmu: unitTmu,
        tmu: tmu,
        sam: sam
      });
      syncGsdTotalsToSam();
      renderFormTab();
    }
    [].forEach.call(document.querySelectorAll('[data-gadd-btn]'), function (b) {
      b.onclick = function () { addAceCodeToBox(b.getAttribute('data-gadd-btn')); };
    });
    [].forEach.call(document.querySelectorAll('[data-gadd-code]'), function (inp) {
      inp.onkeydown = function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); addAceCodeToBox(inp.getAttribute('data-gadd-code')); }
      };
    });

    function syncAllStylesToForm() {
      var sbAll = C.collectStyleBreakdown(f.operations, f.styleQtys, S.samLookup.stylesByKey, f.similarStyles);
      f.styles = sbAll.styles.map(function (x) { return x.style; });
    }
    $('btnDraft').onclick = async function () {
      if (!C.cleanStr(f.projectName)) { toast(t('errProjectName')); return; }
      syncAllStylesToForm();
      f.status = 'DRAFT';
      await saveItem(Object.assign({}, f), 'DRAFT');
      clearWorkDraft();
      toast(t('savedDraft'));
      renderTabs();
    };

    $('btnSubmit').onclick = async function () {
      if (!C.cleanStr(f.projectName)) { toast(t('errProjectName')); return; }
      var opCodes = (f.operations || []).map(function (o) { return o.code; }).filter(Boolean);
      var dups = C.checkDuplicateCodes(opCodes, f.id, S.items, S.historyCodes);
      if (dups.length && !C.cleanStr(f.dupOverrideReason)) {
        toast(t('errDupReason'));
        if ($('fDupReason')) $('fDupReason').focus();
        return;
      }
      syncAllStylesToForm();
      f.status = 'SUBMITTED';
      f.submittedAt = new Date().toISOString();
      f.submittedBy = S.user.name;
      f.dupCheckResult = dups.length ? ('Match: ' + dups[0].matchedCode + ' (' + (dups[0].period || dups[0].kpNo) + ')') : 'OK';
      await saveItem(Object.assign({}, f), 'SUBMIT');
      clearWorkDraft();
      toast(t('submittedOk'));
      S.form = newBlankForm();
      S.tab = 'queue';
      renderTabs();
      renderMain();
    };

    $('btnExpDet').onclick = async function () {
      busyOn(t('busyExport'));
      try { await EX.exportDetailExcel(f, S.cfg); } finally { busyOff(); }
    };
  }

  /* ============================================================================
   * TAB 2: APPROVAL QUEUE & MY SUBMISSIONS
   * ============================================================================ */
  function renderQueueTab() {
    var filters = [
      ['pending', t('qPending')],
      ['mine', t('qMine')],
      ['revision', t('qRevision')],
      ['rejected', t('qRejected')],
      ['all', t('qAll')]
    ];
    var list = S.items.filter(function (it) {
      if (S.qFilter === 'pending') return it.status === 'SUBMITTED' && (S.user.role === 'master' || it.pu === S.user.pu);
      if (S.qFilter === 'mine') return (it.createdBy === S.user.name) || (it.employees || []).some(function (e) { return e.id && e.id === S.user.id; });
      if (S.qFilter === 'revision') return it.status === 'REVISION' || it.status === 'DRAFT';
      if (S.qFilter === 'rejected') return it.status === 'REJECTED';
      return true;
    });

    var html = [];
    html.push('<div class="card"><div class="row" style="margin-bottom:10px">');
    filters.forEach(function (fl) {
      html.push('<button class="sm ' + (S.qFilter === fl[0] ? 'primary' : '') + '" data-qf="' + fl[0] + '">' + esc(fl[1]) + '</button>');
    });
    html.push('</div>');

    if (!list.length) {
      html.push('<div class="muted" style="padding:16px 0">' + esc(t('noRows')) + '</div></div>');
      $('main').innerHTML = html.join('');
    } else {
      html.push('<div class="scroll"><table><thead><tr>'
        + '<th>' + esc(t('colKp')) + '</th><th>' + esc(t('colStatus')) + '</th><th>' + esc(t('colPu')) + '</th><th>' + esc(t('colEmp')) + '</th>'
        + '<th>' + esc(t('colOp')) + '</th><th>' + esc(t('colProj')) + '</th><th class="n">' + esc(t('colProd')) + '</th>'
        + '<th class="n">' + esc(t('colSah')) + '</th><th>' + esc(t('colTier')) + '</th><th>' + esc(t('colAction')) + '</th></tr></thead><tbody>');
      list.forEach(function (it) {
        var m = C.calcMetrics(it, S.cfg);
        var stCls = it.status === 'APPROVED' ? 't-ok' : (it.status === 'SUBMITTED' ? 't-info' : (it.status === 'REJECTED' ? 't-bad' : 't-warn'));
        var empStr = (it.employees || []).map(function (e) { return e.name || e.id; }).join(', ');
        var opStr = (it.operations || []).map(function (o) { return o.code; }).filter(Boolean).join(', ');
        html.push('<tr>'
          + '<td style="white-space:nowrap"><b>' + esc(it.kpNo || '—') + '</b></td>'
          + '<td><span class="tag ' + stCls + '">' + esc(t('st' + it.status)) + '</span></td>'
          + '<td>' + esc(it.pu) + '</td>'
          + '<td>' + esc(empStr) + '</td>'
          + '<td class="small">' + esc(opStr) + (it.dupOverrideReason ? ' <span class="tag t-warn">Override</span>' : '') + '</td>'
          + '<td>' + esc(it.projectName) + (it.reviewComment ? '<div class="small muted">💬 ' + esc(it.reviewComment) + '</div>' : '') + '</td>'
          + '<td class="n">' + (m.pctProd * 100).toFixed(0) + '%</td>'
          + '<td class="n"><b>' + m.sahSaving.toLocaleString() + '</b></td>'
          + '<td><span class="tag t-info">' + esc(m.counterCheck) + '</span></td>'
          + '<td style="white-space:nowrap">'
          + '<button class="sm primary" data-rev="' + esc(it.id) + '">' + esc(t('btnReview')) + '</button> '
          + (it.status !== 'APPROVED' ? '<button class="sm" data-edit="' + esc(it.id) + '">' + esc(t('btnEdit')) + '</button> ' : '')
          + (it.status === 'DRAFT' ? '<button class="sm bad" data-del="' + esc(it.id) + '">' + esc(t('btnDelDraft')) + '</button>' : '')
          + '</td></tr>');
      });
      html.push('</tbody></table></div></div>');
      $('main').innerHTML = html.join('');
    }

    [].forEach.call(document.querySelectorAll('[data-qf]'), function (b) {
      b.onclick = function () { S.qFilter = b.getAttribute('data-qf'); renderQueueTab(); };
    });
    [].forEach.call(document.querySelectorAll('[data-rev]'), function (b) {
      b.onclick = function () { openDrawer(b.getAttribute('data-rev')); };
    });
    [].forEach.call(document.querySelectorAll('[data-edit]'), function (b) {
      b.onclick = function () {
        var it = S.items.find(function (x) { return x.id === b.getAttribute('data-edit'); });
        if (it) { S.form = JSON.parse(JSON.stringify(it)); S.tab = 'form'; renderTabs(); renderMain(); }
      };
    });
    [].forEach.call(document.querySelectorAll('[data-del]'), function (b) {
      b.onclick = async function () {
        await deleteDraftItem(b.getAttribute('data-del'));
        toast(t('deletedMsg'));
        renderTabs();
        renderQueueTab();
      };
    });
  }

  /* ============================================================================
   * REVIEW & APPROVAL DRAWER
   * ============================================================================ */
  async function openDrawer(id, overrideSheetName) {
    var baseIt = S.items.find(function (x) { return x.id === id; });
    if (!baseIt) return;
    S.drawerId = id;
    var it = baseIt;
    var archImagesB = [], archImagesA = [];
    var pf = baseIt.sourceFile ? S.prevFiles[baseIt.sourceFile] : null;
    var activeSheet = overrideSheetName || baseIt.detailSheet || (pf && pf.detailSheets[0]) || '';

    // Lazy-load full Officer Detail Sheet + embedded photos from old .xlsm if available
    if (pf && activeSheet) {
      busyOn(t('archLoading'));
      try {
        var arch = await loadArchiveDetail(baseIt.sourceFile, activeSheet);
        if (arch) {
          archImagesB = arch.imagesBefore || [];
          archImagesA = arch.imagesAfter || [];
          if (arch.parsed) {
            var p = arch.parsed;
            it = Object.assign({}, baseIt, {
              problemStatement: baseIt.problemStatement || p.problemStatement,
              beforeDesc: baseIt.beforeDesc || p.beforeDesc,
              afterDesc: baseIt.afterDesc || p.afterDesc,
              videosBefore: C.getVideos(baseIt, 'Before').length ? C.getVideos(baseIt, 'Before') : p.videosBefore,
              videosAfter: C.getVideos(baseIt, 'After').length ? C.getVideos(baseIt, 'After') : p.videosAfter,
              gsdBlocks: (baseIt.gsdBlocks && baseIt.gsdBlocks.some(function (b) { return b.before.length || b.after.length; })) ? baseIt.gsdBlocks : p.gsdBlocks,
              operations: (overrideSheetName && p.operations.length) ? p.operations : (baseIt.operations && baseIt.operations.length && baseIt.operations[0].desc ? baseIt.operations : (p.operations.length ? p.operations : baseIt.operations))
            });
          }
        }
      } finally { busyOff(); }
    }

    var m = C.calcMetrics(it, S.cfg);
    var opCodes = (it.operations || []).map(function (o) { return o.code; }).filter(Boolean);
    var dups = C.checkDuplicateCodes(opCodes, it.id, S.items, S.historyCodes);
    var canApprove = (S.user.role === 'sup' || S.user.role === 'pucoord' || S.user.role === 'master') && it.status !== 'APPROVED';

    $('dTitle').textContent = (it.kpNo ? it.kpNo + ' · ' : '') + it.projectName;
    var parts = [];
    parts.push('<div class="row" style="margin-bottom:10px">'
      + '<span class="tag t-info">' + esc(t('st' + it.status)) + '</span>'
      + '<span class="tag t-mute">' + esc(it.pu + ' · ' + it.department) + '</span>'
      + '<span class="tag t-mute">' + esc(it.type + ' · ' + it.kaizenType) + '</span>'
      + '<span class="tag t-ok">' + esc(m.counterCheck) + '</span>'
      + '<span class="grow"></span>'
      + '<button class="sm" id="dClone">' + esc(t('btnCloneNew')) + '</button>'
      + '<button class="sm" id="dExpXl">' + esc(t('btnExportDetail')) + '</button>'
      + '<button class="sm" id="dPrint">' + esc(t('btnPrintDetail')) + '</button>'
      + '</div>');

    if (baseIt.sourceFile) {
      parts.push('<div class="alert" style="background:var(--sel);border-color:var(--accent);display:flex;gap:8px;align-items:center;flex-wrap:wrap">'
        + '<span>📁 <b>' + esc(t('archSource')) + '</b> ' + esc(baseIt.sourceFile) + '</span>'
        + (pf && pf.detailSheets.length
          ? ('<span class="grow"></span><label class="small muted">' + esc(t('archSheetPick')) + '</label>'
            + '<select id="dArchSheet" style="width:auto;max-width:240px">'
            + pf.detailSheets.map(function (sn) { return '<option' + (sn === activeSheet ? ' selected' : '') + '>' + esc(sn) + '</option>'; }).join('')
            + '</select>')
          : '')
        + '</div>');
    }

    parts.push('<div class="metrics-strip">' + renderMetricsStripHtml(m) + '</div>');

    if (dups.length) {
      var dupRows = dups.slice(0, 6).map(function (d) {
        return '<tr><td><span class="tag ' + (d.matchType === 'EXACT' ? 't-bad' : 't-warn') + '">' + esc(d.matchType) + '</span></td>'
          + '<td><b>' + esc(d.matchedCode) + '</b></td><td>' + esc(d.kpNo || d.source) + '</td><td>' + esc(d.period) + '</td>'
          + '<td>' + esc(d.pu + (d.projectName ? ' · ' + d.projectName : '')) + '</td></tr>';
      }).join('');
      parts.push('<div class="alert warn" style="margin-top:10px"><b>⚠ ' + esc(t('dupFound', { n: dups.length })) + '</b>'
        + '<table style="margin-top:6px;background:var(--panel)"><tbody>' + dupRows + '</tbody></table>'
        + (it.dupOverrideReason ? '<div style="margin-top:6px"><b>' + esc(t('dupOverrideLabel')) + ':</b> ' + esc(it.dupOverrideReason) + '</div>' : '')
        + '</div>');
    }

    parts.push('<h3>' + esc(t('secHeader')) + '</h3>');
    parts.push('<div class="small"><b>' + esc(t('fEmployees')) + ':</b> ' + esc((it.employees || []).map(function (e) { return (e.id ? e.id + ' - ' : '') + e.name; }).join(' | ')) + '</div>');
    parts.push('<div class="small"><b>' + esc(t('fDate')) + ':</b> ' + esc(C.fmtDisplayDate(m.kaizenDate)) + (it.reviewedBy ? ' · <b>Reviewed:</b> ' + esc(it.reviewedBy) : '') + '</div>');
    if (it.reviewComment) {
      parts.push('<div class="alert ' + (it.status === 'REJECTED' ? 'bad' : 'warn') + '" style="margin-top:6px"><b>💬 ' + esc(t('reviewNoteLabel')) + ':</b> ' + esc(it.reviewComment) + '</div>');
    }

    parts.push('<h3>' + esc(t('secOps')) + '</h3><table><thead><tr><th>' + esc(t('colOpnNo')) + '</th><th>' + esc(t('colOp')) + '</th><th>' + esc(t('colOpDesc')) + '</th><th>' + esc(t('colMachBefore')) + ' → ' + esc(t('colMachAfter')) + '</th><th class="n">SMV</th><th>' + esc(t('colStyle')) + '</th></tr></thead><tbody>'
      + (it.operations || []).map(function (o) {
        var ma = o.machineAfter === '__OTHER__' ? (o.machineAfterOther || 'Other') : (o.machineAfter || '');
        var machStr = (o.machineBefore || ma) ? ((o.machineBefore || '—') + ' → ' + (ma || '—')) : '—';
        return '<tr><td>' + esc(o.opnNo) + '</td><td><b>' + esc(o.code) + '</b></td><td>' + esc(o.desc) + '</td><td class="small">' + esc(machStr) + '</td><td class="n">' + esc(o.smv) + '</td><td>' + esc((o.styles || []).join(', ')) + '</td></tr>';
      }).join('') + '</tbody></table>');
    if (it.similarStyles && it.similarStyles.length) {
      var dSb = C.collectStyleBreakdown(it.operations, it.styleQtys, S.samLookup.stylesByKey, it.similarStyles);
      parts.push('<div class="small" style="margin-top:6px"><b>' + esc(t('simStylesTitle')) + ':</b> '
        + it.similarStyles.map(function (st) {
          var hit = dSb.styles.find(function (x) { return x.key === C.cleanStr(st).toUpperCase(); });
          return '<span class="tag t-info">' + esc(st) + (hit && hit.qty > 0 ? (' · ' + hit.qty.toLocaleString()) : '') + '</span>';
        }).join(' ') + '</div>');
    }

    var vidsB = C.getVideos(it, 'Before');
    var vidsA = C.getVideos(it, 'After');
    function vidListHtml(vids, side) {
      if (!vids.length) return '';
      return vids.map(function (v, vi) {
        return '<div style="margin-top:6px"><button type="button" class="sm primary" data-vid-open="' + side + ':' + vi + '">🎬 ' + esc(v.label || t('viewVideo' + side)) + '</button>'
          + ' <span class="small muted">' + esc((v.ref || '').replace(/^(media:|vdir:|vfile:)/, '')) + '</span></div>';
      }).join('');
    }
    if (it.problemStatement || it.beforeDesc || it.afterDesc || vidsB.length || vidsA.length || (it.imagesBefore && it.imagesBefore.length) || (it.imagesAfter && it.imagesAfter.length) || archImagesB.length || archImagesA.length) {
      parts.push('<h3>' + esc(t('secEvidence')) + '</h3>');
      if (it.problemStatement) parts.push('<div class="small"><b>' + esc(t('fProblem')) + ':</b> ' + esc(it.problemStatement) + '</div>');
      parts.push('<div class="grid2" style="margin-top:6px"><div class="mbox"><div class="ml">BEFORE</div><div>' + esc(it.beforeDesc || '—') + '</div>' + vidListHtml(vidsB, 'Before') + '<div class="thumbs" id="dImgB"></div></div>'
        + '<div class="mbox"><div class="ml">AFTER</div><div>' + esc(it.afterDesc || '—') + '</div>' + vidListHtml(vidsA, 'After') + '<div class="thumbs" id="dImgA"></div></div></div>');
    }

    var blocksD = C.getGsdBlocks(it);
    var hasGsd = blocksD.some(function (b) { return (b.before && b.before.length) || (b.after && b.after.length); });
    if (hasGsd) {
      parts.push('<h3>' + esc(t('secGsd')) + '</h3>' + renderGsdBlocksDiffHtml(blocksD));
    }

    $('dBody').innerHTML = parts.join('');
    var foot = $('dFoot');
    if (canApprove) {
      foot.hidden = false;
      foot.innerHTML = '<div class="fld" style="margin-bottom:8px"><label>' + esc(t('reviewNoteLabel')) + '</label>'
        + '<textarea id="dRevNote" rows="2" style="min-height:46px" placeholder="' + esc(t('reviewNotePh')) + '">' + esc(it.reviewComment || '') + '</textarea></div>'
        + '<div class="row">'
        + '<button class="ok" id="dBtnApp">' + esc(t('btnApprove')) + '</button>'
        + '<button class="warn" id="dBtnRev">' + esc(t('btnRevision')) + '</button>'
        + '<button class="bad" id="dBtnRej">' + esc(t('btnReject')) + '</button>'
        + '</div>';
    } else if ((S.user.role === 'sup' || S.user.role === 'pucoord' || S.user.role === 'master') && it.status === 'REJECTED') {
      foot.hidden = false;
      foot.innerHTML = '<div class="row"><button class="warn" id="dBtnReopen">' + esc(t('btnReopen')) + '</button></div>';
    } else {
      foot.hidden = true;
      foot.innerHTML = '';
    }
    $('scrim').classList.add('on');
    $('drawer').classList.add('on');

    // Load images async (both system media & extracted .xlsm embedded photos) + bind lightbox zoom
    ['Before', 'After'].forEach(async function (side) {
      var box = $('dImg' + side[0]);
      if (!box) return;
      var imgs = it['images' + side] || [];
      var extra = side === 'Before' ? archImagesB : archImagesA;
      var out = [];
      for (var i = 0; i < imgs.length; i++) {
        var src = await resolveMediaSrc(imgs[i]);
        if (src) out.push('<div class="thumb"><img src="' + esc(src) + '" data-zoom="' + esc(src) + '"></div>');
      }
      extra.forEach(function (u) {
        out.push('<div class="thumb"><img src="' + esc(u) + '" data-zoom="' + esc(u) + '"></div>');
      });
      box.innerHTML = out.join('');
      [].forEach.call(box.querySelectorAll('img[data-zoom]'), function (im) {
        im.onclick = function () { openLightbox(im.getAttribute('data-zoom')); };
      });
    });

    if ($('dArchSheet')) {
      $('dArchSheet').onchange = function (e) { openDrawer(id, e.target.value); };
    }
    $('dClone').onclick = function () {
      var blank = newBlankForm();
      var cloned = JSON.parse(JSON.stringify(it));
      S.form = Object.assign(blank, {
        projectName: cloned.projectName || '',
        type: cloned.type || 'Technical',
        kaizenType: cloned.kaizenType || 'Change method',
        operations: (cloned.operations && cloned.operations.length) ? cloned.operations : blank.operations,
        problemStatement: cloned.problemStatement || '',
        beforeDesc: cloned.beforeDesc || '',
        afterDesc: cloned.afterDesc || '',
        gsdBlocks: C.getGsdBlocks(cloned),
        samBefore: cloned.samBefore || '',
        samAfter: cloned.samAfter || ''
      });
      closeDrawer();
      S.tab = 'form';
      renderTabs();
      renderMain();
      toast(t('clonedMsg'));
    };

    if ($('dBtnReopen')) {
      $('dBtnReopen').onclick = async function () {
        it.status = 'REVISION';
        await saveItem(it, 'REOPEN');
        toast(t('reopenedMsg'));
        closeDrawer();
        renderTabs();
        renderMain();
      };
    }

    $('dExpXl').onclick = async function () {
      busyOn(t('busyExport'));
      try { await EX.exportDetailExcel(it, S.cfg); } finally { busyOff(); }
    };
    $('dPrint').onclick = function () { window.print(); };
    [].forEach.call($('dBody').querySelectorAll('[data-vid-open]'), function (b) {
      b.onclick = function () {
        var p = b.getAttribute('data-vid-open').split(':');
        var vids = C.getVideos(it, p[0]);
        var v = vids[Number(p[1])];
        if (v && v.ref) openVideoWindow(v.ref, (it.kpNo || it.projectName) + ' — ' + (v.label || t('viewVideo' + p[0])));
      };
    });

    if (canApprove) {
      $('dBtnApp').onclick = async function () {
        var yr = Number((it.kaizenDate || C.todayIso()).slice(0, 4)) || new Date().getFullYear();
        if (!it.kpNo) {
          var gen = C.nextKpNumber(yr, S.items, S.kpCounter);
          it.kpNo = gen.kpNo;
          S.kpCounter[String(gen.year)] = gen.seq;
          await saveMetaFiles(false, false, true);
        }
        it.status = 'APPROVED';
        it.reviewComment = $('dRevNote').value.trim();
        it.reviewedBy = S.user.name;
        it.reviewedAt = new Date().toISOString();
        await saveItem(it, 'APPROVE');
        toast(t('approvedMsg', { kp: it.kpNo }));
        closeDrawer();
        renderTabs();
        renderMain();
      };
      $('dBtnRev').onclick = async function () {
        var note = $('dRevNote').value.trim();
        if (!note) { toast(t('needReviewNote')); return; }
        it.status = 'REVISION';
        it.reviewComment = note;
        it.reviewedBy = S.user.name;
        it.reviewedAt = new Date().toISOString();
        await saveItem(it, 'REVISION');
        toast(t('revisionMsg'));
        closeDrawer();
        renderTabs();
        renderMain();
      };
      $('dBtnRej').onclick = async function () {
        var note = $('dRevNote').value.trim();
        if (!note) { toast(t('needReviewNote')); return; }
        it.status = 'REJECTED';
        it.reviewComment = note;
        it.reviewedBy = S.user.name;
        it.reviewedAt = new Date().toISOString();
        await saveItem(it, 'REJECT');
        toast(t('rejectedMsg'));
        closeDrawer();
        renderTabs();
        renderMain();
      };
    }
  }

  function closeDrawer() {
    $('scrim').classList.remove('on');
    $('drawer').classList.remove('on');
    S.drawerId = null;
  }

  /* ============================================================================
   * TAB 3: PU KAIZEN SUMMARY & ALL-PU MASTER SUMMARY
   * ============================================================================ */
  function renderSummaryTab() {
    var monthsSet = {};
    S.items.forEach(function (it) { if (it.kaizenDate) monthsSet[it.kaizenDate.slice(0, 7)] = true; });
    var months = Object.keys(monthsSet).sort().reverse();

    var q = S.sumSearch.trim().toLowerCase();
    var filtered = S.items.filter(function (it) {
      if (S.sumSub === 'approved' && it.status !== 'APPROVED') return false;
      if (S.sumSub === 'rejected' && it.status !== 'REJECTED') return false;
      if (S.sumPu && it.pu !== S.sumPu) return false;
      if (S.sumMonth && (it.kaizenDate || '').slice(0, 7) !== S.sumMonth) return false;
      var m = C.calcMetrics(it, S.cfg);
      if (S.sumTier && m.counterCheck !== S.sumTier) return false;
      if (q) {
        var hay = [it.kpNo, it.projectName, it.pu, it.department, it.kaizenType,
          (it.employees || []).map(function (e) { return e.id + ' ' + e.name; }).join(' '),
          (it.operations || []).map(function (o) { return o.code + ' ' + (o.styles || []).join(' '); }).join(' ')
        ].join(' ').toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });

    var totSah = 0, totUsd = 0;
    filtered.forEach(function (it) {
      var m = C.calcMetrics(it, S.cfg);
      totSah += m.sahSaving; totUsd += m.costUsd;
    });

    var html = [];
    html.push('<div class="card">');
    html.push('<div class="row" style="margin-bottom:10px">'
      + '<button class="sm ' + (S.sumSub === 'approved' ? 'primary' : '') + '" id="subApp">' + esc(t('sumTabApproved')) + '</button>'
      + '<button class="sm ' + (S.sumSub === 'rejected' ? 'primary' : '') + '" id="subRej">' + esc(t('sumTabRejected')) + '</button>'
      + '<span class="grow"></span>'
      + '<button class="sm primary" id="btnExpSum">' + esc(t('btnExportExcel')) + '</button>'
      + '<button class="sm" id="btnExpPack">' + esc(t('btnExportPack')) + '</button>'
      + '<button class="sm" id="btnImpPack">' + esc(t('btnImportPack')) + '</button>'
      + '<input type="file" id="inPackFile" accept=".json" hidden>'
      + '</div>');

    html.push('<div class="grid4" style="margin-bottom:10px">'
      + '<select id="fltPu"><option value="">' + esc(t('sumAllPu')) + '</option>' + S.pus.map(function (p) { return '<option' + (p === S.sumPu ? ' selected' : '') + '>' + esc(p) + '</option>'; }).join('') + '</select>'
      + '<select id="fltMo"><option value="">' + esc(t('sumAllMonth')) + '</option>' + months.map(function (mo) { return '<option' + (mo === S.sumMonth ? ' selected' : '') + '>' + esc(mo) + '</option>'; }).join('') + '</select>'
      + '<select id="fltTier"><option value="">' + esc(t('sumAllTier')) + '</option>' + ['Token/Quarterly', 'Token', 'Star', '6S'].map(function (tr) { return '<option' + (tr === S.sumTier ? ' selected' : '') + '>' + esc(tr) + '</option>'; }).join('') + '</select>'
      + '<input id="fltQ" value="' + esc(S.sumSearch) + '" placeholder="' + esc(t('sumSearch')) + '">'
      + '</div>');

    html.push('<div class="row small muted" style="margin-bottom:8px">'
      + '<span><b>' + filtered.length + '</b> ' + esc(t('lblRecords')) + '</span>'
      + '<span>· SAH (6M): <b style="color:var(--ok)">' + C.roundN(totSah, 2).toLocaleString() + '</b></span>'
      + '<span>· USD: <b>' + C.roundN(totUsd, 2).toLocaleString() + '</b></span>'
      + '</div>');

    if (!filtered.length) {
      html.push('<div class="muted" style="padding:16px 0">' + esc(t('noRows')) + '</div></div>');
    } else {
      html.push('<div class="scroll"><table><thead><tr>'
        + '<th>' + esc(t('colNo')) + '</th><th>' + esc(t('colKp')) + '</th><th>' + esc(t('colPu')) + '</th>'
        + '<th>' + esc(t('colEmp')) + '</th><th>' + esc(t('colOp')) + '</th><th>' + esc(t('colProj')) + '</th>'
        + '<th>' + esc(t('colDate')) + '</th><th class="n">' + esc(t('colSamBA')) + '</th><th class="n">' + esc(t('colQty')) + '</th>'
        + '<th class="n">' + esc(t('colProd')) + '</th><th class="n">' + esc(t('colSah')) + '</th><th>' + esc(t('colTier')) + '</th>'
        + '<th>' + esc(S.sumSub === 'approved' ? t('colMilestone') : t('colRejReason')) + '</th><th>' + esc(t('colAction')) + '</th></tr></thead><tbody>');

      filtered.slice(0, 300).forEach(function (it, idx) {
        var m = C.calcMetrics(it, S.cfg);
        var empStr = (it.employees || []).map(function (e) { return e.name || e.id; }).join(', ');
        var opStr = (it.operations || []).map(function (o) { return o.code; }).filter(Boolean).join('\n');
        var tierCls = m.counterCheck === 'Token/Quarterly' ? 't-ok' : (m.counterCheck === 'Token' ? 't-info' : (m.counterCheck === '6S' ? 't-warn' : 't-mute'));
        html.push('<tr>'
          + '<td>' + (idx + 1) + '</td>'
          + '<td style="white-space:nowrap"><b>' + esc(it.kpNo || '—') + '</b></td>'
          + '<td>' + esc(it.pu) + '</td>'
          + '<td class="small">' + esc(empStr) + '</td>'
          + '<td class="small" style="white-space:pre-line">' + esc(opStr) + '</td>'
          + '<td>' + esc(it.projectName) + '</td>'
          + '<td class="small" style="white-space:nowrap">' + esc(C.fmtDisplayDate(m.kaizenDate)) + '</td>'
          + '<td class="n small">' + m.samBefore.toFixed(2) + ' → ' + m.samAfter.toFixed(2) + '</td>'
          + '<td class="n">' + m.qty6m.toLocaleString() + '</td>'
          + '<td class="n">' + (m.pctProd * 100).toFixed(0) + '%</td>'
          + '<td class="n"><b>' + m.sahSaving.toLocaleString() + '</b></td>'
          + '<td><span class="tag ' + tierCls + '">' + esc(m.counterCheck) + '</span></td>'
          + '<td class="small" style="white-space:nowrap">'
          + (S.sumSub === 'approved'
            ? ('<button class="sm ' + (it.pdnCommunicated ? 'ok' : '') + '" data-pdn="' + esc(it.id) + '" title="PDN ' + esc(m.commPdnLabel) + '">PDN ' + esc(m.commPdnLabel) + '</button> '
              + '<button class="sm ' + (it.samConverted ? 'ok' : '') + '" data-sam="' + esc(it.id) + '" title="SAM ' + esc(m.convertSamLabel) + '">SAM ' + esc(m.convertSamLabel) + '</button>')
            : esc(it.reviewComment || ''))
          + '</td>'
          + '<td><button class="sm" data-open="' + esc(it.id) + '">👁</button></td>'
          + '</tr>');
      });
      html.push('</tbody></table></div></div>');
    }

    $('main').innerHTML = html.join('');
    $('subApp').onclick = function () { S.sumSub = 'approved'; renderSummaryTab(); };
    $('subRej').onclick = function () { S.sumSub = 'rejected'; renderSummaryTab(); };
    $('fltPu').onchange = function (e) { S.sumPu = e.target.value; renderSummaryTab(); };
    $('fltMo').onchange = function (e) { S.sumMonth = e.target.value; renderSummaryTab(); };
    $('fltTier').onchange = function (e) { S.sumTier = e.target.value; renderSummaryTab(); };
    $('fltQ').oninput = function (e) { S.sumSearch = e.target.value; renderSummaryTab(); };

    $('btnExpSum').onclick = async function () {
      busyOn(t('busyExport'));
      try {
        var appList = S.items.filter(function (it) { return it.status === 'APPROVED' && (!S.sumPu || it.pu === S.sumPu) && (!S.sumMonth || (it.kaizenDate || '').slice(0, 7) === S.sumMonth); });
        var rejList = S.items.filter(function (it) { return it.status === 'REJECTED' && (!S.sumPu || it.pu === S.sumPu); });
        await EX.exportSummaryExcel(appList, rejList, S.cfg, {
          title: 'Kaizen Summary ' + (S.sumPu || 'All PUs'),
          puLabel: S.sumPu || 'All PUs',
          filename: 'Kaizen_Summary_' + (S.sumPu || 'Master').replace(/\s+/g, '_') + '_' + C.todayIso()
        });
      } finally { busyOff(); }
    };

    $('btnExpPack').onclick = function () {
      var list = S.items.filter(function (it) { return !S.sumPu || it.pu === S.sumPu; });
      EX.exportPackJson(list, S.sumPu || 'ALL');
    };
    $('btnImpPack').onclick = function () { $('inPackFile').click(); };
    $('inPackFile').onchange = async function (e) {
      var file = e.target.files[0];
      if (!file) return;
      try {
        var pack = JSON.parse(await file.text());
        var added = 0;
        (pack.items || []).forEach(async function (it) {
          if (!it || !it.id) return;
          var idx = S.items.findIndex(function (x) { return x.id === it.id; });
          if (idx < 0 || String(it.updatedAt || '') > String(S.items[idx].updatedAt || '')) {
            await saveItem(it, 'MERGE_PACK');
            added++;
          }
        });
        toast('Merged ' + (pack.items || []).length + ' records from pack.');
        renderSummaryTab();
      } catch (err) { toast('Invalid JSON pack: ' + err.message); }
      e.target.value = '';
    };

    [].forEach.call(document.querySelectorAll('[data-open]'), function (b) {
      b.onclick = function () { openDrawer(b.getAttribute('data-open')); };
    });
    [].forEach.call(document.querySelectorAll('[data-pdn]'), function (b) {
      b.onclick = async function () {
        var it = S.items.find(function (x) { return x.id === b.getAttribute('data-pdn'); });
        if (it) {
          it.pdnCommunicated = !it.pdnCommunicated;
          it.pdnCommunicatedAt = it.pdnCommunicated ? new Date().toISOString() : '';
          await saveItem(it, 'TOGGLE_PDN');
          renderSummaryTab();
        }
      };
    });
    [].forEach.call(document.querySelectorAll('[data-sam]'), function (b) {
      b.onclick = async function () {
        var it = S.items.find(function (x) { return x.id === b.getAttribute('data-sam'); });
        if (it) {
          it.samConverted = !it.samConverted;
          it.samConvertedAt = it.samConverted ? new Date().toISOString() : '';
          await saveItem(it, 'TOGGLE_SAM');
          renderSummaryTab();
        }
      };
    });
  }

  /* ============================================================================
   * TAB 4: DASHBOARD & QUARTERY AWARDEES
   * ============================================================================ */
  function renderDashTab() {
    var scopeItems = S.sumPu ? S.items.filter(function (it) { return it.pu === S.sumPu; }) : S.items;
    var a = C.buildAnalytics(scopeItems, S.cfg);
    var maxPuSah = Math.max(1, (a.byPu[0] && a.byPu[0].sah) || 1);

    var html = [];
    html.push('<div class="kpis">'
      + '<div class="kpi"><div class="lbl">' + esc(t('kpiApproved')) + '</div><div class="val">' + a.counts.approved + '</div><div class="sub">' + esc(t('lblRejDraft', { r: a.counts.rejected, d: a.counts.drafts })) + '</div></div>'
      + '<div class="kpi"><div class="lbl">' + esc(t('kpiSah')) + '</div><div class="val" style="color:var(--ok)">' + a.totalSah.toLocaleString() + '</div><div class="sub">' + esc(t('lblSahBasis')) + '</div></div>'
      + '<div class="kpi"><div class="lbl">' + esc(t('kpiCost')) + '</div><div class="val">$' + a.totalCostUsd.toLocaleString() + '</div><div class="sub">' + a.totalCostVnd.toLocaleString() + ' VND</div></div>'
      + '<div class="kpi"><div class="lbl">' + esc(t('kpiPending')) + '</div><div class="val" style="color:var(--warn)">' + a.counts.pending + '</div><div class="sub">Token/Quarterly: ' + (a.byTier['Token/Quarterly'] || 0) + '</div></div>'
      + '</div>');

    html.push('<div class="grid2">');
    // By PU card
    html.push('<div class="card"><h2>' + esc(t('cardByPu')) + '</h2>');
    if (!a.byPu.length) html.push('<div class="muted">' + esc(t('noRows')) + '</div>');
    else {
      a.byPu.forEach(function (p) {
        var pct = Math.round((p.sah / maxPuSah) * 100);
        html.push('<div style="margin-bottom:8px"><div class="row small"><b>' + esc(p.pu) + '</b><span class="grow"></span><span>' + p.count + ' KZ · <b>' + p.sah.toLocaleString() + ' SAH</b></span></div>'
          + '<div class="pbar"><i style="width:' + pct + '%"></i></div></div>');
      });
    }
    html.push('</div>');

    // Reward Tiers + Milestones
    html.push('<div class="card"><h2>' + esc(t('cardTier')) + '</h2><div class="grid2" style="margin-bottom:12px">'
      + '<div class="mbox"><div class="ml">Token/Quarterly</div><div class="mv" style="color:var(--ok)">' + (a.byTier['Token/Quarterly'] || 0) + '</div></div>'
      + '<div class="mbox"><div class="ml">Token</div><div class="mv" style="color:var(--info)">' + (a.byTier['Token'] || 0) + '</div></div>'
      + '<div class="mbox"><div class="ml">Star</div><div class="mv">' + (a.byTier['Star'] || 0) + '</div></div>'
      + '<div class="mbox"><div class="ml">6S</div><div class="mv" style="color:var(--warn)">' + (a.byTier['6S'] || 0) + '</div></div>'
      + '</div>');
    html.push('<h3>' + esc(t('cardMilestones')) + ' (' + a.milestones.length + ')</h3>');
    if (!a.milestones.length) html.push('<div class="muted small">' + esc(t('noRows')) + '</div>');
    else {
      html.push('<div class="scroll" style="max-height:180px"><table><tbody>'
        + a.milestones.slice(0, 20).map(function (ms) {
          return '<tr><td><b>' + esc(ms.kpNo || ms.pu) + '</b></td><td class="small">' + esc(ms.projectName) + '</td>'
            + '<td><span class="tag ' + (ms.overdue ? 't-bad' : 't-warn') + '">' + esc(ms.overdue ? t('overdue') : t('dueSoon')) + ' ' + esc(C.fmtMmmYy(ms.convertSamDate)) + '</span></td></tr>';
        }).join('') + '</tbody></table></div>');
    }
    html.push('</div></div>');

    // Quarterly Awardees & Leaderboard
    html.push('<div class="grid2">');
    html.push('<div class="card"><h2>' + esc(t('cardAwardees')) + ' (' + a.awardees.length + ')</h2><div class="scroll" style="max-height:300px"><table><thead><tr><th>' + esc(t('colKp')) + '</th><th>' + esc(t('colPu')) + '</th><th>' + esc(t('colEmp')) + '</th><th class="n">' + esc(t('colProd')) + '</th><th class="n">' + esc(t('colSah')) + '</th></tr></thead><tbody>'
      + a.awardees.slice(0, 30).map(function (it) {
        var emp = (it.employees || []).map(function (e) { return e.name; }).join(', ');
        return '<tr><td style="white-space:nowrap"><b>' + esc(it.kpNo) + '</b></td><td>' + esc(it.pu) + '</td><td class="small">' + esc(emp) + '</td><td class="n">' + (it._m.pctProd * 100).toFixed(0) + '%</td><td class="n"><b>' + it._m.sahSaving.toLocaleString() + '</b></td></tr>';
      }).join('') + '</tbody></table></div></div>');

    html.push('<div class="card"><h2>' + esc(t('cardLeader')) + '</h2><div class="scroll" style="max-height:300px"><table><thead><tr><th>#</th><th>' + esc(t('colEmp')) + '</th><th>' + esc(t('colPu')) + '</th><th class="n">KZ</th><th class="n">' + esc(t('colSah')) + '</th></tr></thead><tbody>'
      + a.leaderboard.map(function (e, i) {
        return '<tr><td>' + (i + 1) + '</td><td>' + esc(e.name) + ' <span class="muted small">' + esc(e.id) + '</span></td><td>' + esc(e.pu) + '</td><td class="n">' + e.count + '</td><td class="n"><b>' + e.sah.toLocaleString() + '</b></td></tr>';
      }).join('') + '</tbody></table></div></div>');
    html.push('</div>');

    $('main').innerHTML = html.join('');
  }

  /* ============================================================================
   * TAB 5: LEGACY IMPORT, POLICY CRITERIA & CHECK CODE SEARCH
   * ============================================================================ */
  function renderSetupTab() {
    var html = [];
    html.push('<div class="grid2">');

    // Legacy Master Excel Importer
    html.push('<div class="card"><h2>' + esc(t('impTitle')) + '</h2>'
      + '<p class="muted small">' + esc(t('impDesc')) + '</p>'
      + '<div class="chkrow"><label><input type="checkbox" id="impRowsChk" checked> ' + esc(t('impIncludeRows')) + '</label></div>'
      + '<button class="primary" id="btnImpXl">' + esc(t('impBtn')) + '</button>'
      + '<input type="file" id="inImpXl" accept=".xlsx,.xlsm" hidden>'
      + '<div id="impOut" class="small" style="margin-top:8px"></div>'
      + '<hr style="border:0;border-top:1px solid var(--line);margin:14px 0">'
      + '<h3>' + esc(t('pbiTitle')) + '</h3>'
      + '<button class="sm" id="btnPbi">' + esc(t('pbiBtn')) + '</button>'
      + '</div>');

    // Policy criteria editor
    html.push('<div class="card"><h2>' + esc(t('cfgTitle')) + '</h2><div class="grid2">'
      + '<div class="fld"><label>' + esc(t('cfgTokenSah')) + '</label><input type="number" id="cTSah" value="' + S.cfg.tokenMinSah + '"></div>'
      + '<div class="fld"><label>' + esc(t('cfgTokenProd')) + '</label><input type="number" id="cTProd" value="' + Math.round(S.cfg.tokenMinProd * 100) + '"></div>'
      + '<div class="fld"><label>' + esc(t('cfgQtrSah')) + '</label><input type="number" id="cQSah" value="' + S.cfg.quarterlyMinSah + '"></div>'
      + '<div class="fld"><label>' + esc(t('cfgQtrProd')) + '</label><input type="number" id="cQProd" value="' + Math.round(S.cfg.quarterlyMinProd * 100) + '"></div>'
      + '<div class="fld"><label>' + esc(t('cfgVnd')) + '</label><input type="number" id="cVnd" value="' + S.cfg.vndRate + '"></div>'
      + '</div><div style="margin-top:10px"><button class="primary" id="btnSaveCfg">' + esc(t('cfgSave')) + '</button></div></div>');
    html.push('</div>');

    // Check code history search
    html.push('<div class="card"><h2>' + esc(t('histTitle')) + ' <span class="tag t-info">' + esc(t('histCount', { n: S.historyCodes.length })) + '</span></h2>'
      + '<input id="histQ" placeholder="' + esc(t('histSearchPh')) + '">'
      + '<div id="histRes" style="margin-top:8px"></div></div>');

    $('main').innerHTML = html.join('');

    $('btnImpXl').onclick = function () { $('inImpXl').click(); };
    $('inImpXl').onchange = async function (e) {
      var file = e.target.files[0];
      if (!file) return;
      busyOn(t('busyLoading'));
      try {
        var buf = await file.arrayBuffer();
        var wb = XLSX.read(buf, { type: 'array', cellDates: true });
        var aoaMap = {};
        wb.SheetNames.forEach(function (sn) { aoaMap[sn] = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true }); });
        var parsed = C.parseLegacyMaster(aoaMap);

        // Merge history codes
        var seenH = {};
        S.historyCodes.forEach(function (h) { seenH[h.code + '|' + h.period] = true; });
        parsed.historyCodes.forEach(function (h) {
          var k = h.code + '|' + h.period;
          if (!seenH[k]) { seenH[k] = true; S.historyCodes.push(h); }
        });

        // Update KP counter
        var highestKp = '—';
        Object.keys(parsed.maxKpByYear).forEach(function (y) {
          var v = parsed.maxKpByYear[y];
          if (!S.kpCounter[y] || v > S.kpCounter[y]) S.kpCounter[y] = v;
          highestKp = 'KP-' + C.pad(S.kpCounter[y], 4) + '.' + y;
        });

        if (parsed.cfgPatch.tokenMinSah) S.cfg.tokenMinSah = parsed.cfgPatch.tokenMinSah;
        if (parsed.cfgPatch.tokenMinProd) S.cfg.tokenMinProd = parsed.cfgPatch.tokenMinProd;
        await saveMetaFiles(true, true, true);

        var impCount = 0;
        if ($('impRowsChk').checked && parsed.items.length) {
          var existingKp = {};
          S.items.forEach(function (x) { if (x.kpNo) existingKp[x.kpNo] = true; });
          for (var i = 0; i < parsed.items.length; i++) {
            var it = parsed.items[i];
            if (it.kpNo && existingKp[it.kpNo]) continue;
            S.items.push(it);
            if (S.dataDir) {
              var kzDir = await getSubDir(S.dataDir, 'kaizen', true);
              var itemsDir = await getSubDir(kzDir, 'items', true);
              await writeText(itemsDir, it.id + '.json', JSON.stringify(it));
            }
            impCount++;
          }
          if (!S.dataDir) saveLocalState();
        }
        var msg = t('impDone', { c: parsed.historyCodes.length, i: impCount, k: highestKp });
        $('impOut').innerHTML = '<div class="alert ok">' + esc(msg) + '</div>';
        toast(msg);
        updateStatusBar();
      } catch (err) {
        $('impOut').innerHTML = '<div class="alert bad">' + esc(err.message) + '</div>';
      } finally {
        e.target.value = '';
        busyOff();
      }
    };

    $('btnSaveCfg').onclick = async function () {
      S.cfg.tokenMinSah = C.num($('cTSah').value);
      S.cfg.tokenMinProd = C.num($('cTProd').value) / 100;
      S.cfg.quarterlyMinSah = C.num($('cQSah').value);
      S.cfg.quarterlyMinProd = C.num($('cQProd').value) / 100;
      S.cfg.vndRate = C.num($('cVnd').value) || 26000;
      await saveMetaFiles(true, false, false);
      toast(t('cfgSaved'));
    };

    $('btnPbi').onclick = async function () {
      var csv = EX.buildPowerBiCsv(S.items, S.cfg);
      if (S.dataDir) {
        var pbiDir = await getSubDir(S.dataDir, 'powerbi', true);
        await writeText(pbiDir, 'Kaizen.csv', csv);
      } else {
        EX.downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'Kaizen.csv');
      }
      toast(t('pbiDone', { n: S.items.length }));
    };

    $('histQ').oninput = function (e) {
      var v = C.normOpCode(e.target.value);
      if (v.length < 3) { $('histRes').innerHTML = ''; return; }
      var hits = C.checkDuplicateCodes([v], '', S.items, S.historyCodes);
      $('histRes').innerHTML = hits.length
        ? '<table><tbody>' + hits.map(function (h) {
          return '<tr><td><span class="tag ' + (h.matchType === 'EXACT' ? 't-bad' : 't-warn') + '">' + esc(h.matchType) + '</span></td>'
            + '<td><b>' + esc(h.matchedCode) + '</b></td><td>' + esc(h.kpNo || h.source) + '</td><td>' + esc(h.period) + '</td><td>' + esc(h.projectName) + '</td></tr>';
        }).join('') + '</tbody></table>'
        : '<div class="muted small">' + esc(t('dupNone')) + '</div>';
    };
  }

  /* ============================================================================
   * LOGIN & INIT
   * ============================================================================ */
  function saveUserProfile() {
    try { localStorage.setItem('kz_user_v1', JSON.stringify(S.user)); } catch (e) {}
  }

  function fillPuDropdowns() {
    var sel = $('lgPu');
    sel.innerHTML = S.pus.map(function (p) { return '<option' + (p === S.user.pu ? ' selected' : '') + '>' + esc(p) + '</option>'; }).join('');
  }

  async function enterApp() {
    S._entered = true;
    $('loginModal').hidden = true;
    $('userChip').hidden = false;
    $('bRef').hidden = false;
    $('bLogout').hidden = false;
    if (S.user.role === 'master') S.sumPu = '';
    else S.sumPu = S.user.pu;
    S.qFilter = S.user.role === 'officer' ? 'mine' : 'pending';
    if (!S.tab || S.tab === 'form') {
      S.tab = S.user.role === 'officer' ? 'form' : (S.user.role === 'sup' ? 'queue' : 'summary');
    }
    await loadAllData();
    if (S.prevKzDir && !S.prevKzStats && S.prevKzDir.queryPermission) {
      try {
        if ((await S.prevKzDir.queryPermission({ mode: 'read' })) === 'granted') {
          await loadPrevKaizenFolder(S.prevKzDir);
        }
      } catch (e) {}
    } else if (S.prevKzDir && S.prevKzStats) {
      // Reload prev folder after loadAllData refreshed S.items
      await loadPrevKaizenFolder(S.prevKzDir);
    }
    if (!S.form || !hasFormData(S.form)) {
      var restored = loadWorkDraft();
      if (restored) {
        S.form = restored;
        S._formDirty = true;
        toast(t('draftRestored'));
      } else {
        S.form = newBlankForm();
      }
    }
    if (S.user.pu && S.form && S.form.status === 'DRAFT' && (!hasFormData(S.form) || S._loginPuChosen)) {
      S.form.pu = S.user.pu;
      S._loginPuChosen = false;
    }
    renderRoleBar();
    renderTabs();
    renderMain();
  }

  async function init() {
    // 1. Load remembered profile & render UI IMMEDIATELY (never block Login UI on async IDB/file loads)
    try {
      var u = JSON.parse(localStorage.getItem('kz_user_v1') || 'null');
      if (u && u.name) S.user = Object.assign(S.user, u);
    } catch (e) {}

    [].forEach.call(document.querySelectorAll('.lang button'), function (b) {
      b.onclick = function () {
        S.lang = b.getAttribute('data-lang');
        try { localStorage.setItem('ie_site_lang', S.lang); localStorage.setItem('kz_lang', S.lang); } catch (e) {}
        applyLang();
        updateSamLoginLabel();
        updatePrevLoginLabel();
        updateVidLoginLabel();
        $('lgDirTxt').textContent = S.dataDir ? (t('dirPicked') + S.dataDir.name) : t('dirNone');
      };
    });

    function updateSamLoginLabel() {
      var el = $('lgSamTxt');
      if (!el) return;
      if (S.samWbName) el.textContent = t('samFilePicked') + S.samWbName;
      else if (S.samFileHandle) el.textContent = t('samFileReconnect') + S.samFileHandle.name;
      else el.textContent = t('samFileNone');
    }

    function updatePrevLoginLabel() {
      var el = $('lgPrevTxt');
      if (!el) return;
      if (S.prevKzStats && S.prevKzDir) el.textContent = t('prevDirPicked') + S.prevKzDir.name + ' (' + S.prevKzStats.files + ' files)';
      else if (S.prevKzDir) el.textContent = t('prevDirReconnect') + S.prevKzDir.name;
      else el.textContent = t('prevDirNone');
    }

    function updateVidLoginLabel() {
      var el = $('lgVidDirTxt');
      if (!el) return;
      if (S.videoDir) el.textContent = t('vidDirPicked') + S.videoDir.name;
      else el.textContent = t('vidDirNone');
    }

    fillPuDropdowns();
    $('lgId').value = S.user.id || '';
    $('lgName').value = S.user.name || '';
    $('lgRole').value = S.user.role || 'officer';
    $('lgDept').value = S.user.dept || 'IED';
    $('lgDirTxt').textContent = t('dirNone');
    updateSamLoginLabel();
    updatePrevLoginLabel();
    updateVidLoginLabel();
    applyLang();

    $('lgDirBtn').onclick = async function () {
      if (!window.showDirectoryPicker) { toast('Chrome/Edge required for folder access.'); return; }
      try {
        var dir = await window.showDirectoryPicker({ mode: 'readwrite' });
        S.dataDir = dir;
        await idb.set('dataDir', dir);
        $('lgDirTxt').textContent = t('dirPicked') + dir.name;
        await loadAllData();
        fillPuDropdowns();
      } catch (e) {}
    };

    $('lgSamBtn').onclick = async function () {
      if (window.showOpenFilePicker) {
        try {
          var handles = await window.showOpenFilePicker({ types: [{ description: 'Excel', accept: { 'application/vnd.ms-excel': ['.xlsx', '.xlsm', '.xlsb'] } }] });
          if (handles && handles[0]) {
            S.samFileHandle = handles[0];
            await idb.set('samFile', handles[0]);
            await loadSamWorkbookFile(await handles[0].getFile());
            updateSamLoginLabel();
            return;
          }
        } catch (e) { if (e && e.name === 'AbortError') return; }
      }
      $('lgSamIn').click();
    };
    $('lgSamIn').onchange = async function (e) {
      if (e.target.files[0]) {
        await loadSamWorkbookFile(e.target.files[0]);
        updateSamLoginLabel();
      }
      e.target.value = '';
    };

    $('lgPrevBtn').onclick = async function () {
      if (!window.showDirectoryPicker) { toast('Chrome/Edge required for folder access.'); return; }
      try {
        var dir = await window.showDirectoryPicker({ mode: 'read' });
        S.prevKzDir = dir;
        await idb.set('prevKzDir', dir);
        await loadPrevKaizenFolder(dir);
        updatePrevLoginLabel();
      } catch (e) {}
    };

    $('lgVidDirBtn').onclick = async function () {
      if (!window.showDirectoryPicker) { toast('Chrome/Edge required for folder access.'); return; }
      try {
        var dir = await window.showDirectoryPicker({ mode: 'read' });
        S.videoDir = dir;
        await idb.set('videoDir', dir);
        updateVidLoginLabel();
      } catch (e) {}
    };

    $('lgStart').onclick = async function () {
      var nm = $('lgName').value.trim();
      if (!nm) { $('lgErr').textContent = t('needName'); $('lgErr').hidden = false; return; }
      $('lgErr').hidden = true;
      try {
        if (S.dataDir && S.dataDir.queryPermission && (await S.dataDir.queryPermission({ mode: 'readwrite' })) !== 'granted') {
          if ((await S.dataDir.requestPermission({ mode: 'readwrite' })) !== 'granted') S.dataDir = null;
        }
        if (S.samFileHandle && !S.samWbName && S.samFileHandle.requestPermission) {
          if ((await S.samFileHandle.requestPermission({ mode: 'read' })) === 'granted') {
            await loadSamWorkbookFile(await S.samFileHandle.getFile());
            updateSamLoginLabel();
          }
        }
        if (S.prevKzDir && !S.prevKzStats && S.prevKzDir.requestPermission) {
          if ((await S.prevKzDir.requestPermission({ mode: 'read' })) === 'granted') {
            await loadPrevKaizenFolder(S.prevKzDir);
            updatePrevLoginLabel();
          }
        }
        if (S.videoDir && S.videoDir.requestPermission) {
          if ((await S.videoDir.queryPermission({ mode: 'read' })) !== 'granted') {
            await S.videoDir.requestPermission({ mode: 'read' });
          }
        }
      } catch (e) {}
      S.user = {
        id: $('lgId').value.trim(),
        name: nm,
        role: $('lgRole').value,
        pu: $('lgPu').value || S.pus[0],
        dept: $('lgDept').value.trim() || 'IED'
      };
      S._loginPuChosen = true;
      saveUserProfile();
      await enterApp();
    };

    window.addEventListener('beforeunload', function (e) {
      if (S._formDirty && hasFormData(S.form)) {
        saveWorkDraft(true);
        e.preventDefault();
        e.returnValue = '';
      }
    });

    $('bRef').onclick = async function () {
      saveWorkDraft(true);
      await loadAllData();
      renderTabs();
      renderMain();
      toast('Refreshed');
    };
    $('bLogout').onclick = function () { saveWorkDraft(true); $('loginModal').hidden = false; renderTabs(); };
    $('dClose').onclick = closeDrawer;
    $('scrim').onclick = closeDrawer;
    $('lightbox').onclick = function () { $('lightbox').hidden = true; };

    // 2. Now asynchronously check remembered handles in IndexedDB (never blocks Login render)
    try {
      var savedDir = await idb.get('dataDir');
      if (savedDir) {
        S.dataDir = savedDir;
        var dirGranted = savedDir.queryPermission ? ((await savedDir.queryPermission({ mode: 'readwrite' })) === 'granted') : false;
        $('lgDirTxt').textContent = t('dirPicked') + savedDir.name;
        var savedSamFh = await idb.get('samFile');
        if (savedSamFh) { S.samFileHandle = savedSamFh; updateSamLoginLabel(); }
        var savedPrevDir = await idb.get('prevKzDir');
        if (savedPrevDir) { S.prevKzDir = savedPrevDir; updatePrevLoginLabel(); }
        var savedVidDir = await idb.get('videoDir');
        if (savedVidDir) { S.videoDir = savedVidDir; updateVidLoginLabel(); }

        if (S.user.name && dirGranted && !S._entered) {
          if (savedSamFh && !S.samWbName && savedSamFh.queryPermission && (await savedSamFh.queryPermission({ mode: 'read' })) === 'granted') {
            await loadSamWorkbookFile(await savedSamFh.getFile());
          }
          if (!S._entered) await enterApp();
        }
      } else {
        var savedSamFh2 = await idb.get('samFile');
        if (savedSamFh2) { S.samFileHandle = savedSamFh2; updateSamLoginLabel(); }
        var savedPrevDir2 = await idb.get('prevKzDir');
        if (savedPrevDir2) { S.prevKzDir = savedPrevDir2; updatePrevLoginLabel(); }
        var savedVidDir2 = await idb.get('videoDir');
        if (savedVidDir2) { S.videoDir = savedVidDir2; updateVidLoginLabel(); }
      }
    } catch (err) {
      console.warn('IDB reconnect skipped:', err);
    }
  }

  init();
})();
