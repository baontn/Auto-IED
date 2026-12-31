/* ============================================================================
 * SAM Saving Core Engine (pure JS — runs in both browser and Node.js tests)
 * ============================================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SAMCore = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const IGNORE_STYLES = /^(FREE|HOLIDAY|EMPTY|CHANGE\s*OVER|TEST|OPEN|RESERVE|NO\s*PLAN|-|N\/A)$/i;

  function pad(n) { return String(n).padStart(2, '0'); }
  function K(s) { return String(s ?? '').trim().toUpperCase(); }
  function cleanGxCode(s) { return String(s ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase(); }

  function num(v) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    const s = String(v).trim().replace(/,/g, '');
    if (!s) return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  function round4(v) {
    return v === null || v === undefined ? null : Math.round(v * 10000) / 10000;
  }

  // Excel serial date (UTC day count since 1899-12-30)
  function toSerial(v) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number' && Number.isFinite(v)) {
      if (v > 20000 && v < 80000) return Math.floor(v);
      return null;
    }
    if (v instanceof Date && !isNaN(v.getTime())) {
      const utc = Date.UTC(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate());
      return Math.floor((utc - Date.UTC(1899, 11, 30)) / 86400000);
    }
    const s = String(v).trim();
    if (!s) return null;
    // dd/mm/yyyy or dd-mm-yyyy
    let m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (m) {
      const d = Number(m[1]), mo = Number(m[2]), y = Number(m[3]);
      if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
        return Math.floor((Date.UTC(y, mo - 1, d) - Date.UTC(1899, 11, 30)) / 86400000);
      }
    }
    // yyyy-mm-dd (with optional time)
    m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) {
      const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
      if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
        return Math.floor((Date.UTC(y, mo - 1, d) - Date.UTC(1899, 11, 30)) / 86400000);
      }
    }
    const parsed = Date.parse(s);
    if (!isNaN(parsed)) {
      const dt = new Date(parsed);
      return Math.floor((Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate()) - Date.UTC(1899, 11, 30)) / 86400000);
    }
    return null;
  }

  function dateOf(serial) {
    return new Date(Date.UTC(1899, 11, 30) + serial * 86400000);
  }

  function fmtDate(serial) {
    if (serial === null || serial === undefined) return '';
    const d = dateOf(serial);
    return pad(d.getUTCDate()) + '/' + pad(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
  }

  function fmtIsoDate(serial) {
    if (serial === null || serial === undefined) return '';
    const d = dateOf(serial);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }

  function todaySerial() {
    const now = new Date();
    return Math.floor((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(1899, 11, 30)) / 86400000);
  }

  function weekStart(serial) {
    const d = dateOf(serial);
    const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
    return serial - dow;
  }

  function isoWeekNum(serial) {
    const d = dateOf(serial);
    const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
    const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    return Math.ceil((((t - y0) / 86400000) + 1) / 7);
  }

  function weekText(wkS) {
    const a = dateOf(wkS), b = dateOf(wkS + 6);
    return 'W' + pad(isoWeekNum(wkS)) + ' (' + pad(a.getUTCDate()) + '/' + pad(a.getUTCMonth() + 1) + '–' + pad(b.getUTCDate()) + '/' + pad(b.getUTCMonth() + 1) + ')';
  }

  function mapDepartment(gxType) {
    switch (K(gxType)) {
      case 'S': case 'B': case 'PUR': case 'PUR2': case 'T': return 'C&M';
      case 'S2': return 'Manual';
      case 'C': case 'C1': case 'C2': case 'C3': case 'C4': case 'H': case 'H1': case 'PP': return 'Cutting';
      case 'M': case 'M1': case 'M2': return 'Moulding';
      case 'I': return 'Quality';
      case 'F': case 'F1': return 'Packing/Iron';
      default: return '';
    }
  }

  function normalizeDepartment(rawDept, gxType) {
    if (K(gxType) === 'S2') return 'Manual';
    const s = String(rawDept ?? '').trim();
    const u = K(s).replace(/\s+/g, ' ');
    if (u === 'MANUAL' || u === 'HANDWORK' || u === 'S2') return 'Manual';
    if (u === 'SEWING' || u === 'PUR' || u === 'PUR2' || u === 'BONDING' || u === 'BOND' || u === 'STRAP' || u === 'STRAPS' || u === 'C&M' || u === 'CM') {
      return 'C&M';
    }
    if (s) return s;
    return mapDepartment(gxType);
  }

  function findHeader(rows, requiredCols, maxScan) {
    const limit = Math.min(rows.length, maxScan || 15);
    for (let i = 0; i < limit; i++) {
      const r = rows[i] || [];
      const col = {};
      for (let c = 0; c < r.length; c++) {
        const k = K(r[c]).replace(/\s+/g, ' ');
        if (k && !(k in col)) col[k] = c;
      }
      if (requiredCols.every(req => req in col)) {
        return { row: i, col };
      }
    }
    return null;
  }

  // Parse "Data Conso" sheet from SAM Saving Template.xlsm
  // Expected layout from GetDataConso2:
  function normCmFlag(v) {
    if (v === true || v === 1) return 'Y';
    if (v === false || v === 0) return 'N';
    const s = K(v);
    if (!s) return '';
    if (s === 'Y' || s === 'YES' || s === 'TRUE' || s === '1') return 'Y';
    if (s === 'N' || s === 'NO' || s === 'FALSE' || s === '0') return 'N';
    return s;
  }

  function normIsSpecial(v) {
    if (v === null || v === undefined || v === '') return '';
    if (v === true || v === 1) return 1;
    if (v === false || v === 0) return 0;
    const s = K(v);
    if (!s) return '';
    if (s === 'TRUE' || s === '1' || s === 'Y' || s === 'YES') return 1;
    if (s === 'FALSE' || s === '0' || s === 'N' || s === 'NO') return 0;
    return v;
  }

  // Parse Data Conso sheet (supports both new 16-col Big/Small SAM + ETS metadata format and legacy 10-col format)
  //   New Row 1: H1:I1="MK023", J1:K1="MK026"
  //   New Row 2: StyleNo | OperationNo | GxCode | Opn Name | Machine | Type | Department | Big SAM | Small SAM | Big SAM | Small SAM | MK026 Eff date | GxLevel | CM | IsSpecial | Remark
  //   Legacy Row 1: H1="Version A", I1="MK026"
  //   Legacy Row 2: StyleNo | OperationNo | GxCode | Opn Name | Machine | Type | Department | BaseSAM | BaseSAM | MK026 Eff date
  function parseDataConso(rows) {
    if (!rows || !rows.length) {
      throw new Error('Data Conso sheet is empty.');
    }
    // Find header row containing STYLENO and GXCODE
    let hdrRow = -1;
    let col = {};
    let samCols = [];
    for (let i = 0; i < Math.min(rows.length, 10); i++) {
      const r = rows[i] || [];
      const map = {};
      const sams = [];
      for (let c = 0; c < r.length; c++) {
        const h = K(r[c]).replace(/\s+/g, ' ');
        if (!h) continue;
        if (h === 'BASESAM' || h === 'BASE SAM' || h === 'SAM' || h === 'VERSION A SAM' || h === 'MK026 SAM' ||
            h === 'BIG SAM' || h === 'SMALL SAM' || h === 'SAMVALUE' || h === 'SMALLSAM') {
          sams.push({ c, h });
        }
        if (!(h in map)) map[h] = c;
      }
      if (('STYLENO' in map || 'STYLE NO' in map) && ('GXCODE' in map || 'OPN CODE' in map || 'OPNCODE' in map || 'CODE' in map)) {
        hdrRow = i;
        col = map;
        samCols = sams;
        break;
      }
    }
    if (hdrRow < 0) {
      throw new Error('Cannot find header row (StyleNo / OPN Code) in Data Conso sheet.');
    }

    const cStyle = col['STYLENO'] ?? col['STYLE NO'];
    const cOpNo = col['OPERATIONNO'] ?? col['OPERATION NO'] ?? col['OPNO'] ?? 1;
    const cCode = col['GXCODE'] ?? col['OPN CODE'] ?? col['OPNCODE'] ?? col['CODE'];
    const cOpName = col['OPN NAME'] ?? col['OPERATIONNAME'] ?? col['OPERATION NAME'] ?? 3;
    const cMachine = col['MACHINE'] ?? col['VIEKIND'] ?? 4;
    const cType = col['TYPE'] ?? col['GXTYPE'] ?? 5;
    const cDept = col['DEPARTMENT'] ?? col['DEPT'] ?? 6;
    const cEff = col['MK026 EFF DATE'] ?? col['EFF DATE'] ?? col['EFFDATE'] ?? null;
    const cGxLevel = col['GXLEVEL'] ?? col['GX LEVEL'] ?? col['OP LEVEL'] ?? null;
    const cCM = col['CM'] ?? col['C&M'] ?? null;
    const cIsSpecial = col['ISSPECIAL'] ?? col['IS SPECIAL'] ?? col['SPECIAL'] ?? null;
    const cRemark = col['REMARK'] ?? col['REMARKS'] ?? null;
    const cCust = col['CUSTOMER'] ?? col['CUST'] ?? col['CUST_NAME_SHORT'] ?? col['CUSTOMER NAME'] ?? null;
    const cPu = col['PU'] ?? col['UNIT'] ?? col['PRODUCE UNIT'] ?? col['FACTORY'] ?? null;

    // Determine MK023 (Version A) Big/Small SAM and MK026 Big/Small SAM columns
    let cVerA = col['VERSION A SAM'] ?? col['ORIGINAL SAM'] ?? null;
    let cVerASmall = null;
    let cMK = col['MK026 SAM'] ?? null;
    let cMKSmall = null;

    const grp = hdrRow > 0 ? (rows[hdrRow - 1] || []) : [];
    const effGrp = {};
    let curGrp = '';
    for (let c = 0; c < Math.max(grp.length, (rows[hdrRow] || []).length); c++) {
      const g = K(grp[c]);
      if (g) curGrp = g;
      effGrp[c] = curGrp;
    }

    const bigCols = [];
    const smallCols = [];
    for (const s of samCols) {
      const isSmall = (s.h === 'SMALL SAM' || s.h === 'SMALLSAM');
      if (isSmall) smallCols.push(s);
      else bigCols.push(s);
      const g = effGrp[s.c] || '';
      const isMk23Grp = g.includes('MK023') || g.includes('VERSION A') || g.includes('ORIG');
      const isMk26Grp = g.includes('MK026');
      if (isSmall) {
        if (isMk23Grp && cVerASmall === null) cVerASmall = s.c;
        else if (isMk26Grp && cMKSmall === null) cMKSmall = s.c;
      } else {
        if (isMk23Grp && cVerA === null) cVerA = s.c;
        else if (isMk26Grp && cMK === null) cMK = s.c;
      }
    }
    if (cVerA === null && bigCols.length >= 1) cVerA = bigCols[0].c;
    if (cMK === null && bigCols.length >= 2) cMK = bigCols[1].c;
    if (cVerASmall === null && smallCols.length >= 1) cVerASmall = smallCols[0].c;
    if (cMKSmall === null && smallCols.length >= 2) cMKSmall = smallCols[1].c;
    if (cVerA === null) cVerA = 7;
    if (cMK === null) cMK = (cVerASmall !== null ? 9 : 8);
    const effCol = cEff !== null ? cEff : (cMKSmall !== null ? 11 : 9);

    const outRows = [];
    const byStyle = {};

    for (let i = hdrRow + 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r) continue;
      const styleRaw = String(r[cStyle] ?? '').trim();
      const codeRaw = String(r[cCode] ?? '').trim();
      if (!styleRaw && !codeRaw) continue;
      const codeKey = cleanGxCode(codeRaw);
      const styleKey = K(styleRaw);
      const opNoRaw = r[cOpNo];
      const opNo = (opNoRaw !== null && opNoRaw !== undefined && String(opNoRaw).trim() !== '') ? String(opNoRaw).trim() : '';
      const opName = String(r[cOpName] ?? '').trim();
      const machine = String(r[cMachine] ?? '').trim();
      const type = String(r[cType] ?? '').trim();
      const dept = normalizeDepartment(r[cDept], type);
      const verA = round4(num(r[cVerA]));
      const smallSam = cVerASmall !== null ? round4(num(r[cVerASmall])) : null;
      const mk = round4(num(r[cMK]));
      const mkSmall = cMKSmall !== null ? round4(num(r[cMKSmall])) : null;
      const effSerial = toSerial(r[effCol]);
      const effDate = effSerial !== null ? fmtIsoDate(effSerial) : '';
      const gxLevel = cGxLevel !== null ? String(r[cGxLevel] ?? '').trim() : '';
      const cm = cCM !== null ? normCmFlag(r[cCM]) : '';
      const isSpecial = cIsSpecial !== null ? normIsSpecial(r[cIsSpecial]) : '';
      const dbRemark = cRemark !== null ? String(r[cRemark] ?? '').trim() : '';
      const customer = cCust !== null ? String(r[cCust] ?? '').trim() : '';
      const pu = cPu !== null ? normalizePU(r[cPu]) : '';

      const rec = {
        style: styleRaw,
        styleKey,
        opNo,
        code: codeRaw || codeKey,
        codeKey,
        opName,
        machine,
        type,
        dept,
        verA,
        smallSam,
        mk,
        mkSmall,
        effSerial,
        effDate,
        gxLevel,
        cm,
        isSpecial,
        dbRemark,
        dataSource: mk !== null ? 'MK026' : 'MK023',
        customer,
        pu
      };
      outRows.push(rec);

      if (styleKey) {
        if (!byStyle[styleKey]) byStyle[styleKey] = { style: styleRaw, ops: [] };
        byStyle[styleKey].ops.push(rec);
      }
    }

    return {
      rows: outRows,
      byStyle,
      styleCount: Object.keys(byStyle).length
    };
  }

  function resolveStyleMeta(styleName, recCustomer, recPu, styleInfoMap) {
    const sk = K(styleName);
    const info = (sk && styleInfoMap && styleInfoMap[sk]) || null;
    const customer = String(recCustomer || (info && info.customer) || '').trim();
    const pusSet = new Set();
    if (recPu) {
      const np = normalizePU(recPu);
      if (np && np !== 'ALL') pusSet.add(np);
    }
    if (info) {
      if (info.pu) {
        const np = normalizePU(info.pu);
        if (np && np !== 'ALL') pusSet.add(np);
      }
      if (Array.isArray(info.pus)) {
        for (const p of info.pus) {
          const np = normalizePU(p);
          if (np && np !== 'ALL') pusSet.add(np);
        }
      }
    }
    const pus = [...pusSet];
    return { customer, pu: pus[0] || '', pus };
  }

  function mergeOptionIntoList(list, opt) {
    const k = String(opt.mk) + '|' + K(opt.customer) + '|' + K(opt.pu);
    const idx = list.findIndex(x => (String(x.mk) + '|' + K(x.customer) + '|' + K(x.pu)) === k);
    if (idx < 0) {
      list.push(Object.assign({ styleCount: 1 }, opt));
      return;
    }
    const prev = list[idx];
    const dNew = opt.effSerial !== null && opt.effSerial !== undefined ? opt.effSerial : -1;
    const dPrev = prev.effSerial !== null && prev.effSerial !== undefined ? prev.effSerial : -1;
    const sameStyle = K(prev.sourceStyle) === K(opt.sourceStyle);
    const nextCount = (prev.styleCount || 1) + (sameStyle ? 0 : 1);
    if (dNew > dPrev || (dNew === dPrev && opt.mk < prev.mk - 1e-9)) {
      list[idx] = Object.assign({}, opt, { styleCount: nextCount });
    } else {
      prev.styleCount = nextCount;
      if (Array.isArray(opt.pus) && opt.pus.length) {
        const mergedPus = new Set([...(prev.pus || []), ...opt.pus]);
        prev.pus = [...mergedPus];
        if (!prev.pu && prev.pus.length) prev.pu = prev.pus[0];
      }
    }
  }

  // Build Core Library from Data Conso + IE manual additions
  // Rules:
  //   1. Unique GxCode
  //   2. If 1 code has multiple SAM values, default picks the most recent based on MK026 Eff Date
  //      (tie-breaker on same date: lower MK026 SAM), while keeping all valid saving options
  //      (with Customer & PU metadata) so proposals can prioritize Same Customer -> Same PU -> Other.
  //   3. Filter ONLY where MK026 SAM < Original SAM (Version A)
  //   4. Merge manual IE additions (new codes or newer/improved savings)
  function buildCoreLibrary(parsedConso, additions, styleInfoMap) {
    const groups = new Map();
    const rows = (parsedConso && parsedConso.rows) ? parsedConso.rows : [];

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.codeKey) continue;
      let arr = groups.get(r.codeKey);
      if (!arr) { arr = []; groups.set(r.codeKey, arr); }
      arr.push(r);
    }

    const map = {};
    const latestDbEff = {};
    let dbCoreCount = 0;

    for (const [codeKey, arr] of groups.entries()) {
      const both = arr.filter(x => x.verA !== null && x.mk !== null);
      if (!both.length) continue;

      both.sort((a, b) => {
        const da = a.effSerial !== null ? a.effSerial : -1;
        const db = b.effSerial !== null ? b.effSerial : -1;
        if (db !== da) return db - da;
        return a.mk - b.mk;
      });

      const best = both[0];
      latestDbEff[codeKey] = best.effSerial !== null ? best.effSerial : -1;
      if (!(best.mk < best.verA - 1e-9)) continue;

      let opName = best.opName;
      let machine = best.machine;
      let type = best.type;
      let dept = best.dept;
      if (!opName || !machine) {
        for (const x of arr) {
          if (!opName && x.opName) opName = x.opName;
          if (!machine && x.machine) machine = x.machine;
          if (!type && x.type) type = x.type;
          if (!dept && x.dept) dept = x.dept;
        }
      }

      const options = [];
      for (const x of both) {
        if (!(x.mk < x.verA - 1e-9)) continue;
        const meta = resolveStyleMeta(x.style, x.customer, x.pu, styleInfoMap);
        mergeOptionIntoList(options, {
          code: x.code || codeKey,
          codeKey,
          opName: x.opName || opName,
          machine: x.machine || machine,
          type: x.type || type,
          dept: normalizeDepartment(x.dept || dept, x.type || type),
          verA: x.verA,
          mk: x.mk,
          saving: round4(x.verA - x.mk),
          savingPct: x.verA > 0 ? round4(((x.verA - x.mk) / x.verA) * 100) : 0,
          effSerial: x.effSerial,
          effDate: x.effDate,
          sourceStyle: x.style,
          customer: meta.customer,
          pu: meta.pu,
          pus: meta.pus,
          savedDate: x.effDate,
          savedBy: 'MK026 DB',
          source: 'Database',
          remark: ''
        });
      }
      options.sort((a, b) => {
        const da = a.effSerial !== null && a.effSerial !== undefined ? a.effSerial : -1;
        const db = b.effSerial !== null && b.effSerial !== undefined ? b.effSerial : -1;
        if (db !== da) return db - da;
        return a.mk - b.mk;
      });

      const bestMeta = resolveStyleMeta(best.style, best.customer, best.pu, styleInfoMap);
      map[codeKey] = {
        code: best.code || codeKey,
        codeKey,
        opName,
        machine,
        type,
        dept: normalizeDepartment(dept, type),
        verA: best.verA,
        mk: best.mk,
        saving: round4(best.verA - best.mk),
        savingPct: best.verA > 0 ? round4(((best.verA - best.mk) / best.verA) * 100) : 0,
        effSerial: best.effSerial,
        effDate: best.effDate,
        sourceStyle: best.style,
        customer: bestMeta.customer,
        pu: bestMeta.pu,
        pus: bestMeta.pus,
        savedDate: best.effDate,
        savedBy: 'MK026 DB',
        source: 'Database',
        remark: '',
        historyCount: both.length,
        options
      };
      dbCoreCount++;
    }

    // Merge manual IE additions (newer MK026 EffDate in DB always wins, even if raised >= Ver A)
    let manualNewCount = 0;
    let manualOverrideCount = 0;
    const adds = Array.isArray(additions) ? additions : [];
    for (const a of adds) {
      if (!a) continue;
      const codeKey = cleanGxCode(a.codeKey || a.code);
      if (!codeKey) continue;
      const verA = round4(num(a.verA));
      const mk = round4(num(a.mk));
      if (verA === null || mk === null || !(mk < verA - 1e-9)) continue;
      const effSerial = a.effSerial !== undefined && a.effSerial !== null ? a.effSerial : toSerial(a.savedDate || a.effDate);
      const newDate = effSerial !== null ? effSerial : -1;
      const effDate = effSerial !== null ? fmtIsoDate(effSerial) : (a.savedDate || a.effDate || '');

      // If official MK026 DB has a strictly newer EffDate than this manual saving, MK026 wins
      if (codeKey in latestDbEff && latestDbEff[codeKey] > newDate) continue;

      const srcStyle = String(a.sourceStyle || '').trim();
      const meta = resolveStyleMeta(srcStyle, a.customer || a.sourceCustomer, a.pu || a.sourcePu, styleInfoMap);
      const entry = {
        code: a.code || codeKey,
        codeKey,
        opName: String(a.opName || '').trim(),
        machine: String(a.machine || '').trim(),
        type: String(a.type || '').trim(),
        dept: normalizeDepartment(a.dept, a.type),
        verA,
        mk,
        saving: round4(verA - mk),
        savingPct: verA > 0 ? round4(((verA - mk) / verA) * 100) : 0,
        effSerial,
        effDate,
        sourceStyle: srcStyle,
        customer: meta.customer,
        pu: meta.pu,
        pus: meta.pus,
        savedDate: String(a.savedDate || effDate || '').trim(),
        savedBy: String(a.savedBy || '').trim(),
        source: 'IE Saving',
        remark: String(a.remark || '').trim(),
        historyCount: 1,
        options: []
      };

      const prev = map[codeKey];
      if (!prev) {
        mergeOptionIntoList(entry.options, entry);
        map[codeKey] = entry;
        manualNewCount++;
      } else {
        const mergedOptions = Array.isArray(prev.options) ? prev.options.slice() : [prev];
        mergeOptionIntoList(mergedOptions, entry);
        mergedOptions.sort((x, y) => {
          const dx = x.effSerial !== null && x.effSerial !== undefined ? x.effSerial : -1;
          const dy = y.effSerial !== null && y.effSerial !== undefined ? y.effSerial : -1;
          if (dy !== dx) return dy - dx;
          return x.mk - y.mk;
        });
        const prevDate = prev.effSerial !== null ? prev.effSerial : -1;
        if (newDate > prevDate || (newDate === prevDate && mk < prev.mk - 1e-9)) {
          entry.historyCount = (prev.historyCount || 1) + 1;
          entry.options = mergedOptions;
          map[codeKey] = entry;
          manualOverrideCount++;
        } else {
          prev.options = mergedOptions;
          prev.historyCount = (prev.historyCount || 1) + 1;
        }
      }
    }

    const list = Object.values(map).sort((a, b) => {
      if (a.dept !== b.dept) return a.dept.localeCompare(b.dept);
      return a.codeKey.localeCompare(b.codeKey);
    });

    return {
      map,
      list,
      stats: {
        totalRows: rows.length,
        uniqueCodesInDb: groups.size,
        dbCoreCount,
        manualNewCount,
        manualOverrideCount,
        totalCoreCount: list.length
      }
    };
  }

  // Rank all saving options for a code by priority:
  //   1. Same Customer
  //   2. Same PU
  //   3. Other (fallback to general library)
  // Within each tier: newest Eff Date first, then lowest MK026 SAM.
  function rankLibOptions(libEntry, verA, ctx) {
    if (!libEntry || verA === null || verA === undefined) return [];
    const rawList = (Array.isArray(libEntry.options) && libEntry.options.length) ? libEntry.options : [libEntry];
    const tCust = K(ctx && ctx.customer);
    const tPus = new Set();
    if (ctx && ctx.pu) {
      const np = normalizePU(ctx.pu);
      if (np && np !== 'ALL') tPus.add(np);
    }
    if (ctx && Array.isArray(ctx.pus)) {
      for (const p of ctx.pus) {
        const np = normalizePU(p);
        if (np && np !== 'ALL') tPus.add(np);
      }
    }

    const ranked = [];
    for (const opt of rawList) {
      if (!opt || opt.mk === null || opt.mk === undefined) continue;
      if (!(opt.mk < verA - 1e-9)) continue;
      const oCust = K(opt.customer);
      const oPus = (Array.isArray(opt.pus) && opt.pus.length ? opt.pus : (opt.pu ? [opt.pu] : []))
        .map(p => normalizePU(p))
        .filter(p => p && p !== 'ALL');

      let matchTier = 3;
      let matchCode = 'OTHER';
      let matchLabel = 'Other';
      if (tCust && oCust && tCust === oCust) {
        matchTier = 1;
        matchCode = 'SAME_CUST';
        matchLabel = 'Same Customer';
      } else if (tPus.size && oPus.some(p => tPus.has(p))) {
        matchTier = 2;
        matchCode = 'SAME_PU';
        matchLabel = 'Same PU';
      }

      ranked.push(Object.assign({}, opt, {
        matchTier,
        matchCode,
        matchLabel,
        saving: round4(verA - opt.mk),
        savingPct: verA > 0 ? round4(((verA - opt.mk) / verA) * 100) : 0
      }));
    }

    ranked.sort((a, b) => {
      if (a.matchTier !== b.matchTier) return a.matchTier - b.matchTier;
      const da = a.effSerial !== null && a.effSerial !== undefined ? a.effSerial : -1;
      const db = b.effSerial !== null && b.effSerial !== undefined ? b.effSerial : -1;
      if (db !== da) return db - da;
      return a.mk - b.mk;
    });
    return ranked;
  }

  // Parse Master Plan rows — supports 3 formats:
  //   Format A (Layout Check / MasterPlan-Full): Line | Style No | Date
  //   Format B (Master Plan Report): Unit | Line | Style No | Sewing Start Date (or Loading date)
  //   Format C (Plan sheet from V_PlanDaily / VBA): Unit | Line | cust_name_short | Plan_Date | Style_Code | Plan_Qty
  function parseMasterPlanRows(rows) {
    let h = findHeader(rows, ['LINE', 'STYLE NO', 'DATE']);
    let mode = 'full';
    let cDate = null, cStyle = null, cCust = null, cQty = null;

    if (h) {
      cDate = h.col['DATE'];
      cStyle = h.col['STYLE NO'];
    } else {
      h = findHeader(rows, ['LINE', 'STYLE_CODE', 'PLAN_DATE']);
      if (h) {
        mode = 'plan';
        cDate = h.col['PLAN_DATE'];
        cStyle = h.col['STYLE_CODE'];
        cCust = h.col['CUST_NAME_SHORT'] ?? null;
        cQty = h.col['PLAN_QTY'] ?? null;
      } else {
        h = findHeader(rows, ['LINE', 'STYLE NO', 'SEWING START DATE']) ||
            findHeader(rows, ['LINE', 'STYLE NO', 'LOADING DATE']);
        if (h) {
          mode = 'report';
          cDate = h.col['SEWING START DATE'] ?? h.col['LOADING DATE'];
          cStyle = h.col['STYLE NO'];
        }
      }
    }
    if (!h) {
      throw new Error('Cannot find Master Plan headers (Line / Style No / Date, Report, or Plan_Date / Style_Code).');
    }

    const cLine = h.col['LINE'];
    const cUnit = h.col['UNIT'] ?? h.col['PU'] ?? null;
    if (cCust === null) cCust = h.col['CUSTOMER'] ?? h.col['BU'] ?? null;
    if (cQty === null) cQty = h.col['PLAN ORDER QTY'] ?? h.col['ORDER QTY'] ?? null;
    const cSewSam = h.col['SEWING SAM'] ?? null;

    const styles = {};
    const disp = {};
    const lineUnit = {};
    const styleMeta = {};
    const daily = [];
    let start = null, end = null, n = 0;

    // For Report format, detect daily date columns (e.g. col 44+)
    const dateCols = [];
    if (mode === 'report') {
      const hdr = rows[h.row] || [];
      for (let c = 0; c < hdr.length; c++) {
        if (c === cDate) continue;
        const ds = toSerial(hdr[c]);
        if (ds !== null && ds > 40000 && ds < 60000) dateCols.push({ c, ds });
      }
    }

    for (let i = h.row + 1; i < rows.length; i++) {
      const r = rows[i] || [];
      const ln = K(r[cLine]);
      const stRaw = String(r[cStyle] ?? '').trim();
      const sk = K(stRaw);
      const d = toSerial(r[cDate]);
      if (!ln || !sk || d === null || IGNORE_STYLES.test(sk)) continue;

      if (!styles[sk]) { styles[sk] = {}; disp[sk] = stRaw; }
      if (!(ln in styles[sk]) || d < styles[sk][ln]) styles[sk][ln] = d;

      const u = cUnit !== null ? String(r[cUnit] ?? '').trim() : '';
      if (u) lineUnit[ln] = u;
      const cust = cCust !== null ? String(r[cCust] ?? '').trim() : '';

      if (!styleMeta[sk]) {
        styleMeta[sk] = {
          customer: cust,
          qty: 0,
          sewSam: cSewSam !== null ? num(r[cSewSam]) : null
        };
      }
      if (cust && !styleMeta[sk].customer) styleMeta[sk].customer = cust;

      if (mode === 'report' && dateCols.length) {
        let rowQtySum = 0;
        for (const dc of dateCols) {
          const dq = num(r[dc.c]);
          if (dq && dq > 0) {
            rowQtySum += dq;
            daily.push({ d: dc.ds, sk, style: stRaw, ln, pu: u, customer: cust, qty: dq });
          }
        }
        if (rowQtySum > 0) {
          styleMeta[sk].qty += rowQtySum;
        } else if (cQty !== null) {
          const q = num(r[cQty]);
          if (q && q > 0) {
            styleMeta[sk].qty += q;
            daily.push({ d, sk, style: stRaw, ln, pu: u, customer: cust, qty: q });
          }
        }
      } else if (cQty !== null) {
        const q = num(r[cQty]);
        if (q && q > 0) {
          styleMeta[sk].qty += q;
          daily.push({ d, sk, style: stRaw, ln, pu: u, customer: cust, qty: q });
        }
      }

      if (start === null || d < start) start = d;
      if (end === null || d > end) end = d;
      n++;
    }

    if (!n) throw new Error('No valid plan rows found (Line / Style No / Date).');
    return { mode, styles, disp, lineUnit, styleMeta, daily, start, end, rows: n };
  }

  // Freeze daily Plan quantities for past days (< todaySer) while updating today & future days (>= todaySer).
  // Example: loaded a plan on Dec 11 -> Dec 11..18 are preserved when loading a new plan on Dec 19!
  function mergeDailyPlanHistory(existingHist, dailyRows, todaySer, lineMap) {
    const cutoff = (todaySer !== null && todaySer !== undefined) ? todaySer : todaySerial();
    const prevDays = (existingHist && existingHist.days) ? existingHist.days : {};
    const nextDays = {};

    // 1. Keep all frozen past days (< cutoff) from existing history
    let frozenDays = 0;
    for (const [iso, bucket] of Object.entries(prevDays)) {
      const ds = toSerial(iso);
      if (ds !== null && ds < cutoff) {
        nextDays[iso] = bucket;
        frozenDays++;
      }
    }

    // 2. Group incoming dailyRows by ISO date
    const incoming = {};
    for (const row of (dailyRows || [])) {
      if (!row || !row.sk || !(row.qty > 0)) continue;
      const iso = fmtIsoDate(row.d);
      if (!iso) continue;
      // Do NOT overwrite an already-frozen past day
      if (row.d < cutoff && nextDays[iso]) continue;
      if (!incoming[iso]) incoming[iso] = {};
      const pu = normalizePU((lineMap && row.ln && lineMap[K(row.ln)]) || row.pu) || 'ALL';
      const key = row.sk + '|' + pu;
      if (!incoming[iso][key]) {
        incoming[iso][key] = { sk: row.sk, style: row.style || row.sk, pu, customer: row.customer || '', qty: 0 };
      }
      incoming[iso][key].qty = Math.round((incoming[iso][key].qty + row.qty) * 100) / 100;
      if (row.customer && !incoming[iso][key].customer) incoming[iso][key].customer = row.customer;
    }

    // 3. Merge incoming days into nextDays (replaces >= cutoff, fills missing < cutoff)
    for (const [iso, bucket] of Object.entries(incoming)) {
      nextDays[iso] = bucket;
    }

    return {
      days: nextDays,
      frozenDays,
      totalDays: Object.keys(nextDays).length,
      updatedAt: new Date().toISOString()
    };
  }

  // Parse "New Styles" sheet (styles from DB1/DB2 that need IE saving)
  function parseNewStylesSheet(rows) {
    if (!rows || !rows.length) return { set: new Set(), meta: {} };
    let startRow = 0;
    let cStyle = 0, cSrc = null, cOps = null, cDate = null, cLines = null, cQty = null;

    const h = findHeader(rows, ['STYLENO'], 5) || findHeader(rows, ['STYLE NO'], 5) || findHeader(rows, ['STYLE_CODE'], 5);
    if (h) {
      startRow = h.row + 1;
      cStyle = h.col['STYLENO'] ?? h.col['STYLE NO'] ?? h.col['STYLE_CODE'];
      cSrc = h.col['DATASOURCE'] ?? h.col['SOURCE'] ?? null;
      cOps = h.col['OPCOUNT'] ?? null;
      cDate = h.col['PLANFIRSTDATE'] ?? h.col['FIRST DATE'] ?? null;
      cLines = h.col['LINES'] ?? null;
      cQty = h.col['TOTALPLANQTY'] ?? h.col['PLAN QTY'] ?? null;
    }

    const set = new Set();
    const meta = {};
    for (let i = startRow; i < rows.length; i++) {
      const r = rows[i] || [];
      const st = String(r[cStyle] ?? '').trim();
      const sk = K(st);
      if (!sk || sk === 'STYLENO' || sk === 'STYLE NO') continue;
      set.add(sk);
      meta[sk] = {
        style: st,
        dataSource: cSrc !== null ? String(r[cSrc] ?? '').trim() : '',
        opCount: cOps !== null ? (num(r[cOps]) || 0) : 0,
        firstDate: cDate !== null ? toSerial(r[cDate]) : null,
        lines: cLines !== null ? String(r[cLines] ?? '').split(',').map(x => K(x)).filter(Boolean) : [],
        qty: cQty !== null ? (num(r[cQty]) || 0) : 0
      };
    }
    return { set, meta };
  }

  // Standard Factory SAM Saving Rules:
  //   1. Cutting:
  //      - Auto cut:      20%
  //      - Auto trải:     30%
  //      - Bundling 390:  10% (Remark: Follow number of cut part)
  //   2. QC:
  //      - OPN 104, 105:  15%
  //   3. Packing:
  //      - OPN 110:        2%
  //      - OPN 120:       17%
  //   4. Bra / Panty / Straps:
  //      - Bra Bundling (sewing bundle handling):    -0.0100 SAM deduction
  //      - Panty Bundling (sewing bundle handling):  -0.0050 SAM deduction
  //      - Straps Bundling (strap bundle handling):  -0.0050 SAM deduction
  //      - Bra + Panty Bartack & Zigzag OPN:         10%
  //   5. ICKM Fixed Applied SAM by Style Suffix:
  //      - Áo ngắn (11xx, 23xx, 38xx, 41xx) + ICKM:  0.2096 SAM
  //      - Áo dài  (40xx)                   + ICKM:  0.2833 SAM
  const STANDARD_SAVING_RULES = [
    { id: 'AUTO_CUT',         label: 'Cutting · Auto cut (-20%)',                  kind: 'pct',    value: 20 },
    { id: 'AUTO_SPREAD',      label: 'Cutting · Auto trải (-30%)',                 kind: 'pct',    value: 30 },
    { id: 'CUT_BUNDLING_390', label: 'Cutting · Bundling 390 (-10%)',              kind: 'pct',    value: 10, remark: 'Follow number of cut part' },
    { id: 'QC_104_105',       label: 'QC · OPN 104, 105 (-15%)',                   kind: 'pct',    value: 15 },
    { id: 'PACKING_110',      label: 'Packing · OPN 110 (-2%)',                    kind: 'pct',    value: 2 },
    { id: 'PACKING_120',      label: 'Packing · OPN 120 (-17%)',                   kind: 'pct',    value: 17 },
    { id: 'BRA_BUNDLING',     label: 'Bra · Bundling (-0.0100)',                   kind: 'sam',    value: 0.0100 },
    { id: 'PANTY_BUNDLING',   label: 'Panty · Bundling (-0.0050)',                 kind: 'sam',    value: 0.0050 },
    { id: 'STRAPS_BUNDLING',  label: 'Straps · Bundling (-0.0050)',                kind: 'sam',    value: 0.0050 },
    { id: 'BARTACK_ZIGZAG',   label: 'Bartack & Zigzag (-10%)',                    kind: 'pct',    value: 10 },
    { id: 'ICKM_SHORT_TOP',   label: 'Áo ngắn (11xx/23xx/38xx/41xx) · ICKM (0.2096)', kind: 'target', value: 0.2096 },
    { id: 'ICKM_LONG_TOP',    label: 'Áo dài (40xx) · ICKM (0.2833)',              kind: 'target', value: 0.2833 }
  ];

  const RULE_BY_ID = Object.fromEntries(STANDARD_SAVING_RULES.map(r => [r.id, r]));

  function applyPctDeduct(verA, pct) {
    const v = num(verA);
    const p = num(pct);
    if (v === null || p === null) return null;
    return round4(Math.max(0, v * (1 - p / 100)));
  }

  // Extract 2-digit prefix of trailing 4-digit garment code in style number
  // e.g. "HMM26-00080-3801(H1)" -> "38", "ANF26-00048-4003(H1)" -> "40", "11xx" -> "11"
  function extractStyleSuffix2(style) {
    const base = String(style ?? '').trim().replace(/\s*\([^)]*\)\s*$/, '').trim();
    if (!base) return '';
    const m = base.match(/(?:^|-)(\d{2})(?:\d{2}|xx)$/i);
    return m ? m[1] : '';
  }

  const BRA_SUFFIXES = new Set(['11', '13', '15', '20', '23', '27', '30', '33', '38', '40', '41']);
  const PANTY_SUFFIXES = new Set(['12', '14', '16', '19', '29', '39', '43', '44']);
  const RE_PANTY_CODE = /^(NK|CBKN|CTKN|IKNF|PAN)/i;
  const RE_BRA_CODE = /^(NB|CBBR|CTBR|INBR|NSSTBR)/i;
  const RE_PANTY_NAME = /\b(panty|panties|knicker|brief|thong|hipster|boyshort|gusset|crotch)\b|内裤|底裤|裤裆/i;
  const RE_BRA_NAME = /\b(bra|bralette|underwire|wire\s*casing|hook\s*&?\s*eye|cookies?|foam\s*pad|cup)\b|文胸|胸围|罩杯/i;

  // Detect whether a style / operation belongs to BRA or PANTY (returns 'BRA' | 'PANTY' | '')
  function detectGarmentGroup(style, styleOps, op) {
    if (op) {
      const explicit = String(op.garmentGroup || op.section || '').trim().toUpperCase();
      if (explicit === 'BRA') return 'BRA';
      if (explicit === 'PANTY' || explicit === 'KNICKER') return 'PANTY';
      const c = cleanGxCode(op.codeKey || op.code);
      if (RE_PANTY_CODE.test(c)) return 'PANTY';
      if (RE_BRA_CODE.test(c)) return 'BRA';
    }

    const suf = extractStyleSuffix2(style || (op && op.style));
    if (PANTY_SUFFIXES.has(suf)) return 'PANTY';
    if (BRA_SUFFIXES.has(suf)) return 'BRA';

    if (Array.isArray(styleOps) && styleOps.length) {
      let nBra = 0, nPanty = 0;
      for (const x of styleOps) {
        const c = cleanGxCode(x.codeKey || x.code);
        const nm = String(x.opName || '');
        if (RE_PANTY_CODE.test(c) || RE_PANTY_NAME.test(nm)) nPanty++;
        if (RE_BRA_CODE.test(c) || RE_BRA_NAME.test(nm)) nBra++;
      }
      if (nPanty > nBra) return 'PANTY';
      if (nBra > nPanty) return 'BRA';
    }

    if (op) {
      const nm = String(op.opName || '');
      const dp = String(op.dept || '');
      if (/^panty$/i.test(dp) || RE_PANTY_NAME.test(nm)) return 'PANTY';
      if (/^bra$/i.test(dp) || RE_BRA_NAME.test(nm)) return 'BRA';
    }
    return '';
  }

  function matchStandardSavingRule(op) {
    if (!op) return null;
    const verA = num(op.verA);
    if (verA === null || verA <= 0) return null;

    const opNo = String(op.opNo ?? '').trim();
    const name = String(op.opName ?? '').trim();
    const mach = K(op.machine);
    const typ = K(op.type);
    const rawDept = String(op.dept ?? '').trim();
    const dept = rawDept || mapDepartment(typ);
    const suf = extractStyleSuffix2(op.style);

    const isCutting = dept === 'Cutting' || ['C', 'C1', 'C2', 'C3', 'C4', 'H', 'H1', 'PP'].includes(typ);
    const isSewing = (dept === 'C&M' && typ !== 'T') || dept === 'Sewing' || ['S', 'S1', 'S2', 'S3', 'S4', 'A', 'B', 'M', 'O', 'O1', 'P', 'Y'].includes(typ);

    let rule = null;

    // 1. Packing 110 (-2%) & Packing 120 (-17%)
    if (opNo === '110' || /\bpacking\s*110\b/i.test(name)) {
      rule = RULE_BY_ID.PACKING_110;
    } else if (opNo === '120' || /\b(packing|carton\w*)\s*120\b/i.test(name)) {
      rule = RULE_BY_ID.PACKING_120;
    }
    // 2. QC 104, 105 (-15%)
    else if (
      opNo === '104' || opNo === '105' ||
      ((dept === 'Quality' || /^qc$/i.test(rawDept) || typ === 'I') && (!opNo || /inspect|endline|尾查|中查/i.test(name))) ||
      /\bendline\s*inspect/i.test(name)
    ) {
      rule = RULE_BY_ID.QC_104_105;
    }
    // 3. Straps Bundling (-0.0050 deduction)
    else if (dept === 'Strap' || /^straps?$/i.test(rawDept) || typ === 'T') {
      rule = RULE_BY_ID.STRAPS_BUNDLING;
    }
    // 4. Cutting: Auto trải (-30%), Auto cut (-20%), Bundling 390 (-10%)
    else if (mach === 'ASDM' || (isCutting && (/\b(spread|spead)\b/i.test(name) || /trải|trai|拉布/i.test(name)))) {
      rule = RULE_BY_ID.AUTO_SPREAD;
    } else if (mach === 'CACM' || (isCutting && ((/auto/i.test(name) && /\b(cut\w*|cắt|cat)\b/i.test(name)) || /自动裁/i.test(name)))) {
      rule = RULE_BY_ID.AUTO_CUT;
    } else if (
      opNo === '390' ||
      (isCutting && /\b(bundle\s*cut\s*panel|bundling)\b/i.test(name) && !/label|information\s*paper|sticker/i.test(name))
    ) {
      rule = RULE_BY_ID.CUT_BUNDLING_390;
    }
    // 5. ICKM Fixed Target SAM by Style Suffix:
    //    - Áo ngắn (11xx, 23xx, 38xx, 41xx) -> 0.2096
    //    - Áo dài  (40xx)                   -> 0.2833
    else if (mach === 'ICKM' && (['11', '23', '38', '41'].includes(suf) || /áo\s*ngắn|ao\s*ngan/i.test(name))) {
      rule = RULE_BY_ID.ICKM_SHORT_TOP;
    } else if (mach === 'ICKM' && (suf === '40' || /áo\s*dài|ao\s*dai/i.test(name))) {
      rule = RULE_BY_ID.ICKM_LONG_TOP;
    }
    // 6. Bra + Panty: Bartack & Zigzag OPN (-10%)
    else if (
      (isSewing || /^bra|panty/i.test(rawDept)) &&
      (/^(BT\d*[A-Z]*|BART\w*|\d*ZZ[A-Z]*)$/i.test(mach) ||
        (/\b(bartack|bar\s*tack|btk|zig\s*zag|[123]zz)\b|打.*枣|人字车|曲折缝/i.test(name) && !/button\s*sew|button\s*hole/i.test(name)))
    ) {
      rule = RULE_BY_ID.BARTACK_ZIGZAG;
    }
    // 7. Bra Bundling (-0.0100) & Panty Bundling (-0.0050)
    else if (isSewing || /^(bra|panty)$/i.test(rawDept)) {
      const grp = detectGarmentGroup(op.style, null, op);
      if (grp === 'BRA') rule = RULE_BY_ID.BRA_BUNDLING;
      else if (grp === 'PANTY') rule = RULE_BY_ID.PANTY_BUNDLING;
    }

    if (!rule) return null;
    const proposedSam = rule.kind === 'pct'
      ? applyPctDeduct(verA, rule.value)
      : (rule.kind === 'target' ? round4(rule.value) : round4(Math.max(0, verA - rule.value)));
    if (proposedSam === null || !(proposedSam < verA - 1e-9)) return null;

    return {
      id: rule.id,
      label: rule.label,
      kind: rule.kind,
      value: rule.value,
      remark: rule.remark || '',
      proposedSam,
      saving: round4(verA - proposedSam)
    };
  }

  function updateStylePlan(sp, plan, loadId, meta) {
    if (!sp || !sp.styles) sp = { styles: {}, loads: [], lineUnit: {} };
    if (!sp.lineUnit) sp.lineUnit = {};
    Object.assign(sp.lineUnit, plan.lineUnit || {});

    const isFirst = Object.keys(sp.styles).length === 0;
    let nNew = 0;
    for (const [sk, lines] of Object.entries(plan.styles)) {
      const arr = Object.entries(lines).sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
      const minD = arr[0][1];
      const firstLines = arr.filter(x => x[1] === minD).map(x => x[0]);
      const others = arr.filter(x => x[1] !== minD);
      const sm = (plan.styleMeta && plan.styleMeta[sk]) || {};
      const rec = sp.styles[sk];
      if (rec) {
        if (rec.firstDate < plan.start) {
          rec.otherLines = arr;
        } else {
          rec.firstDate = minD;
          rec.firstLines = firstLines;
          rec.otherLines = others;
        }
        if (sm.customer) rec.customer = sm.customer;
        if (sm.qty) rec.qty = sm.qty;
        if (sm.sewSam !== null && sm.sewSam !== undefined) rec.sewSam = sm.sewSam;
        rec.lastLoad = loadId;
      } else {
        sp.styles[sk] = {
          style: plan.disp[sk],
          firstDate: minD,
          firstLines,
          otherLines: others,
          baseline: isFirst && minD === plan.start,
          customer: sm.customer || '',
          qty: sm.qty || 0,
          sewSam: sm.sewSam ?? null,
          firstSeenLoad: loadId,
          lastLoad: loadId
        };
        nNew++;
      }
    }
    sp.loads.push(Object.assign({
      loadId,
      planStart: plan.start,
      planEnd: plan.end,
      planRows: plan.rows,
      styles: Object.keys(plan.styles).length,
      newStyles: nNew
    }, meta || {}));
    return { sp, newStyles: nNew };
  }

  // Parse imported single-style or multi-style Version A Excel sheet
  function parseStyleImportRows(rows, fallbackStyle) {
    let hdrRow = -1, col = {};
    for (let i = 0; i < Math.min(rows.length, 10); i++) {
      const r = rows[i] || [];
      const map = {};
      for (let c = 0; c < r.length; c++) {
        const h = K(r[c]).replace(/\s+/g, ' ');
        if (h && !(h in map)) map[h] = c;
      }
      if (('GXCODE' in map || 'CODE' in map || 'OPN CODE' in map) &&
          ('BASESAM' in map || 'BASE SAM' in map || 'BIG SAM' in map || 'SAM' in map || 'VERSION A' in map || 'ORIGINAL SAM' in map || 'SAMVALUE' in map)) {
        hdrRow = i;
        col = map;
        break;
      }
    }
    if (hdrRow < 0) {
      throw new Error('Cannot find headers (GxCode / BaseSAM) in imported file.');
    }
    const cStyle = col['STYLENO'] ?? col['STYLE NO'] ?? col['STYLE'] ?? null;
    const cOpNo = col['OPERATIONNO'] ?? col['OPERATION NO'] ?? col['GXNO'] ?? col['OPNO'] ?? col['OP#'] ?? null;
    const cCode = col['GXCODE'] ?? col['CODE'] ?? col['OPN CODE'];
    const cName = col['OPN NAME'] ?? col['OPERATIONNAME'] ?? col['OPERATION NAME'] ?? col['GXNAME'] ?? null;
    const cMach = col['MACHINE'] ?? col['VIEKIND'] ?? null;
    const cType = col['TYPE'] ?? col['GXTYPE'] ?? null;
    const cDept = col['DEPARTMENT'] ?? col['DEPT'] ?? null;
    const cSam = col['BIG SAM'] ?? col['VERSION A'] ?? col['ORIGINAL SAM'] ?? col['BASESAM'] ?? col['BASE SAM'] ?? col['SAMVALUE'] ?? col['SAM'];
    const cSmallSam = col['SMALL SAM'] ?? col['SMALLSAM'] ?? null;
    const cGxLevel = col['GXLEVEL'] ?? col['GX LEVEL'] ?? col['OP LEVEL'] ?? null;
    const cCM = col['CM'] ?? col['C&M'] ?? null;
    const cIsSpecial = col['ISSPECIAL'] ?? col['IS SPECIAL'] ?? col['SPECIAL'] ?? null;
    const cRemark = col['REMARK'] ?? col['REMARKS'] ?? null;
    const cDataSrc = col['DATASOURCE'] ?? col['DATA SOURCE'] ?? null;

    const byStyle = {};
    for (let i = hdrRow + 1; i < rows.length; i++) {
      const r = rows[i] || [];
      const codeRaw = String(r[cCode] ?? '').trim();
      const codeKey = cleanGxCode(codeRaw);
      if (!codeKey) continue;
      const stRaw = (cStyle !== null ? String(r[cStyle] ?? '').trim() : '') || String(fallbackStyle || '').trim();
      const sk = K(stRaw);
      if (!sk) continue;
      const type = cType !== null ? String(r[cType] ?? '').trim() : '';
      const dept = normalizeDepartment(cDept !== null ? r[cDept] : '', type);
      const verA = round4(num(r[cSam]));
      const smallSam = cSmallSam !== null ? round4(num(r[cSmallSam])) : null;
      const gxLevel = cGxLevel !== null ? String(r[cGxLevel] ?? '').trim() : '';
      const cm = cCM !== null ? normCmFlag(r[cCM]) : '';
      const isSpecial = cIsSpecial !== null ? normIsSpecial(r[cIsSpecial]) : '';
      const dbRemark = cRemark !== null ? String(r[cRemark] ?? '').trim() : '';
      const dataSource = cDataSrc !== null ? String(r[cDataSrc] ?? '').trim() : '';
      if (!byStyle[sk]) byStyle[sk] = { style: stRaw, ops: [] };
      byStyle[sk].ops.push({
        style: stRaw,
        styleKey: sk,
        opNo: cOpNo !== null ? String(r[cOpNo] ?? '').trim() : String(byStyle[sk].ops.length + 1),
        code: codeRaw || codeKey,
        codeKey,
        opName: cName !== null ? String(r[cName] ?? '').trim() : '',
        machine: cMach !== null ? String(r[cMach] ?? '').trim() : '',
        type,
        dept,
        verA,
        smallSam,
        mk: null,
        mkSmall: null,
        effSerial: null,
        effDate: '',
        gxLevel,
        cm,
        isSpecial,
        dbRemark,
        dataSource
      });
    }
    return byStyle;
  }

  // Compare a style's operations against the Core Library + Standard Saving Rules + saved IE decisions
  // ctx (optional): { customer, pu, pus } used to prioritize Same Customer -> Same PU -> Other
  function compareStyleWithLibrary(styleOps, coreLibMap, savedRec, ctx) {
    const savedByKey = {};
    if (savedRec && Array.isArray(savedRec.ops)) {
      for (const s of savedRec.ops) {
        const k = (s.opNo || '') + '|' + cleanGxCode(s.codeKey || s.code);
        savedByKey[k] = s;
      }
    }

    const targetCtx = {
      customer: (ctx && ctx.customer) || (savedRec && savedRec.customer) || '',
      pu: (ctx && ctx.pu) || (savedRec && savedRec.pu) || '',
      pus: (ctx && Array.isArray(ctx.pus) ? ctx.pus : ((savedRec && Array.isArray(savedRec.pus)) ? savedRec.pus : []))
    };

    const rows = [];
    let totalVerA = 0;
    let totalFinal = 0;
    let totalProposed = 0;
    let inLibCount = 0;
    let stdRuleCount = 0;
    let needSavingCount = 0;
    let appliedCount = 0;
    let manualSavedCount = 0;

    const firstStyleName = (savedRec && savedRec.style) || (styleOps[0] && styleOps[0].style) || '';
    const styleGarmentGroup = detectGarmentGroup(firstStyleName, styleOps, null);

    for (let i = 0; i < styleOps.length; i++) {
      const op = styleOps[i];
      const codeKey = cleanGxCode(op.codeKey || op.code);
      const verA = round4(num(op.verA));
      const baseLib = codeKey && coreLibMap ? coreLibMap[codeKey] : null;
      const libOptions = baseLib ? rankLibOptions(baseLib, verA, targetCtx) : [];
      const lib = libOptions.length ? libOptions[0] : baseLib;
      const rowKey = (op.opNo || '') + '|' + codeKey;
      const prev = savedByKey[rowKey] || null;

      const hasLibProposal = libOptions.length > 0;
      const proposedSam = hasLibProposal ? lib.mk : null;
      const proposedMatchCode = hasLibProposal ? (lib.matchCode || 'OTHER') : '';
      const proposedMatchLabel = hasLibProposal ? (lib.matchLabel || '') : '';
      const opStyle = op.style || firstStyleName;
      const opGroup = detectGarmentGroup(opStyle, null, op) || styleGarmentGroup;
      const stdRule = matchStandardSavingRule({
        style: opStyle,
        garmentGroup: opGroup,
        code: op.code || codeKey,
        codeKey,
        opNo: op.opNo,
        opName: op.opName || (lib ? lib.opName : ''),
        machine: op.machine || (lib ? lib.machine : ''),
        type: op.type || (lib ? lib.type : ''),
        dept: op.dept || (lib ? lib.dept : '') || mapDepartment(op.type),
        verA
      });

      if (hasLibProposal) inLibCount++;
      else {
        needSavingCount++;
        if (stdRule) stdRuleCount++;
      }

      let action = prev ? prev.action : (hasLibProposal ? 'PROPOSED' : 'PENDING');
      let newSam = prev && prev.newSam !== null && prev.newSam !== undefined ? round4(num(prev.newSam)) : null;
      let remark = prev ? String(prev.remark || '') : '';

      if (action === 'APPLY_LIB' && newSam === null && proposedSam !== null) {
        newSam = proposedSam;
      }

      if (action === 'APPLY_LIB') appliedCount++;
      if ((action === 'MANUAL_SAVING' || action === 'STD_RULE' || action === 'PCT_DEDUCT') && newSam !== null && verA !== null && newSam < verA - 1e-9) manualSavedCount++;

      const effectiveSam = (newSam !== null) ? newSam : (proposedSam !== null ? proposedSam : verA);
      const saving = (verA !== null && newSam !== null) ? round4(verA - newSam) : 0;
      const potentialSaving = (verA !== null && proposedSam !== null) ? round4(verA - proposedSam) : 0;

      if (verA !== null) totalVerA += verA;
      if (effectiveSam !== null) totalProposed += effectiveSam;
      if (newSam !== null) totalFinal += newSam;
      else if (verA !== null) totalFinal += verA;

      rows.push({
        idx: i,
        rowKey,
        opNo: op.opNo,
        code: op.code || codeKey,
        codeKey,
        opName: op.opName || (lib ? lib.opName : ''),
        machine: op.machine || (lib ? lib.machine : ''),
        type: op.type || (lib ? lib.type : ''),
        dept: normalizeDepartment(op.dept || (lib ? lib.dept : ''), op.type || (lib ? lib.type : '')),
        verA,
        smallSam: op.smallSam !== undefined ? op.smallSam : (prev && prev.smallSam !== undefined ? prev.smallSam : null),
        dbMk: op.mk ?? null,
        dbMkSmall: op.mkSmall ?? null,
        gxLevel: op.gxLevel || (prev && prev.gxLevel) || '',
        cm: op.cm || (prev && prev.cm) || '',
        isSpecial: (op.isSpecial !== undefined && op.isSpecial !== '') ? op.isSpecial : (prev && prev.isSpecial !== undefined ? prev.isSpecial : ''),
        dbRemark: op.dbRemark || (prev && prev.dbRemark) || '',
        dataSource: op.dataSource || (prev && prev.dataSource) || '',
        hasLibProposal,
        inLibrary: !!baseLib,
        lib,
        libOptions,
        proposedSam,
        proposedMatchCode,
        proposedMatchLabel,
        stdRule,
        potentialSaving,
        action,
        newSam,
        saving,
        remark
      });
    }

    totalVerA = round4(totalVerA);
    totalFinal = round4(totalFinal);
    totalProposed = round4(totalProposed);
    const totalSaving = round4(totalVerA - totalFinal);
    const savingPct = totalVerA > 0 ? round4((totalSaving / totalVerA) * 100) : 0;
    const potentialTotalSaving = round4(totalVerA - totalProposed);

    return {
      rows,
      summary: {
        totalOps: rows.length,
        inLibCount,
        stdRuleCount,
        needSavingCount,
        appliedCount,
        manualSavedCount,
        totalVerA,
        totalFinal,
        totalSaving,
        savingPct,
        potentialTotalSaving
      }
    };
  }

  // Extract new or improved codes from saved style decisions to add to the Core Library
  function extractNewLibraryAdditions(styleName, comparedRows, coreLibMap, userName, dateIso, styleMeta) {
    const out = [];
    const effSerial = toSerial(dateIso) ?? todaySerial();
    const savedDate = dateIso || fmtIsoDate(effSerial);
    const metaCust = String((styleMeta && styleMeta.customer) || '').trim();
    const metaPu = normalizePU((styleMeta && styleMeta.pu) || '');
    const metaPus = (styleMeta && Array.isArray(styleMeta.pus))
      ? styleMeta.pus.map(p => normalizePU(p)).filter(p => p && p !== 'ALL')
      : (metaPu && metaPu !== 'ALL' ? [metaPu] : []);

    for (const r of comparedRows) {
      if (!r.codeKey || r.verA === null || r.newSam === null) continue;
      if (!(r.newSam < r.verA - 1e-9)) continue;

      const existing = coreLibMap ? coreLibMap[r.codeKey] : null;
      const isNewCode = !existing;
      const isBetter = existing && (r.newSam < existing.mk - 1e-9);

      if (isNewCode || isBetter) {
        out.push({
          code: r.code || r.codeKey,
          codeKey: r.codeKey,
          opName: r.opName || '',
          machine: r.machine || '',
          type: r.type || '',
          dept: r.dept || '',
          verA: r.verA,
          mk: r.newSam,
          effSerial,
          effDate: savedDate,
          savedDate,
          savedBy: userName || '',
          sourceStyle: styleName || '',
          customer: metaCust,
          pu: metaPus[0] || '',
          pus: metaPus,
          remark: r.remark || '',
          source: 'IE Saving',
          reason: isNewCode ? 'NEW_CODE' : 'IMPROVED'
        });
      }
    }
    return out;
  }

  // Aggregate savings by PU x Department, by Month (using frozen dailyHistory), by Customer, and by PU
  // mode: 'ACTUAL_AND_PROPOSED' | 'ACTUAL_ONLY'
  // opts: { dailyHistory, deptFilter, puFilter, scope, wkS }
  function computeDashboardData(styleItems, getOpsFn, coreLibMap, savedStyles, mode, opts) {
    const useProp = mode !== 'ACTUAL_ONLY';
    const o = opts || {};
    const deptFilter = o.deptFilter || o.puChartDept || '';
    const dailyHistory = o.dailyHistory || null;

    const byDeptMap = {};
    const byPuMap = {};
    const byPuDeptMap = {};
    const byCustMap = {};
    const byMonthMap = {};
    const allDeptsSet = new Set();

    let styleCount = 0;
    let totalPlanStyles = styleItems.length;
    let stylesWithSaving = 0;
    let mk026Styles = 0;
    let ieSavedStyles = 0;
    let opsCount = 0;
    let totalQty = 0;
    let totalVerA = 0;
    let totalFinalSam = 0;
    let totalSavedSam = 0;
    let totalMinutesSaved = 0;
    let mk026Minutes = 0;
    let ieSavedMinutes = 0;
    let proposedMinutes = 0;

    function ensureBucket(dict, key, init) {
      if (!dict[key]) {
        dict[key] = Object.assign({
          stylesSet: new Set(), qty: 0, origSam: 0, finalSam: 0, savedSam: 0,
          origMins: 0, minutesSaved: 0, mk026Mins: 0, ieMins: 0, propMins: 0, ops: 0
        }, init);
      }
      return dict[key];
    }

    const allowedSet = new Set(styleItems.map(x => x.key));

    const histStyleQty = {};
    const histMonthly = [];
    if (dailyHistory && dailyHistory.days) {
      const wkS = o.wkS;
      const wkE = wkS !== undefined ? wkS + 6 : null;
      const monthAgg = {};
      for (const [iso, bucket] of Object.entries(dailyHistory.days)) {
        const ds = toSerial(iso);
        if (o.scope === 'WEEK' && wkE !== null && ds !== null && (ds < wkS || ds > wkE)) continue;
        const ym = iso.slice(0, 7);
        for (const rec of Object.values(bucket || {})) {
          if (!rec || !(rec.qty > 0)) continue;
          if (allowedSet.size && !allowedSet.has(rec.sk)) continue;
          if (o.puFilter && rec.pu !== o.puFilter) continue;
          histStyleQty[rec.sk] = (histStyleQty[rec.sk] || 0) + rec.qty;
          const mk = ym + '|' + rec.sk + '|' + (rec.pu || 'ALL');
          if (!monthAgg[mk]) monthAgg[mk] = { ym, sk: rec.sk, pu: rec.pu || 'ALL', customer: rec.customer || '', qty: 0 };
          monthAgg[mk].qty += rec.qty;
        }
      }
      for (const v of Object.values(monthAgg)) histMonthly.push(v);
    }

    const styleMetrics = {};

    for (const item of styleItems) {
      const ops = getOpsFn(item.key);
      if (!ops || !ops.length) continue;

      const savedRec = savedStyles ? savedStyles[item.key] : null;
      const pu = (item.pus && item.pus.length) ? item.pus[0] : 'ALL';
      const cust = item.customer || 'Other';
      const cmp = compareStyleWithLibrary(ops, coreLibMap, savedRec || { style: item.style }, { customer: item.customer || '', pu, pus: item.pus || [] });
      const qty = histStyleQty[item.key] !== undefined ? histStyleQty[item.key] : (Number(item.qty) || 0);

      const isFinalSaved = !!(savedRec && savedRec.savedAt && !savedRec.isDraft);
      const isDraftRec = !!(savedRec && savedRec.isDraft);
      let matchedOpsInStyle = 0;
      let styleHasSaving = false;
      let styleHasMk026 = false;
      let styleHasIe = isFinalSaved;
      const sm = {
        origSam: 0, finalSam: 0, savedSam: 0, mk026Sam: 0, ieSam: 0, propSam: 0,
        areaOrig: { cut: 0, sew: 0, qc: 0, pck: 0 },
        areaSaved: { cut: 0, sew: 0, qc: 0, pck: 0 }
      };

      const styleDeptSeen = new Set();
      const stylePuDeptSeen = new Set();
      const stylePuSeen = new Set();
      let custAdded = false;

      for (const r of cmp.rows) {
        if (r.verA === null) continue;
        const dept = r.dept || 'Other';
        allDeptsSet.add(dept);
        if (deptFilter && dept !== deptFilter) continue;

        matchedOpsInStyle++;
        let finalSam = r.verA;
        let srcKind = 'NONE';

        if (r.newSam !== null && isFinalSaved) {
          finalSam = r.newSam;
          srcKind = 'IE';
        } else if (r.dbMk !== null && r.dbMk !== undefined) {
          finalSam = r.dbMk;
          srcKind = 'MK026';
          styleHasMk026 = true;
        } else if (useProp) {
          if (r.newSam !== null && isDraftRec) { finalSam = r.newSam; srcKind = 'PROP'; }
          else if (r.proposedSam !== null) { finalSam = r.proposedSam; srcKind = 'PROP'; }
          else if (r.stdRule && r.stdRule.proposedSam !== null) { finalSam = r.stdRule.proposedSam; srcKind = 'PROP'; }
        }

        const netSaved = srcKind === 'MK026'
          ? round4(r.verA - finalSam)
          : (finalSam < r.verA - 1e-9 ? round4(r.verA - finalSam) : 0);
        if (netSaved > 1e-9) styleHasSaving = true;

        const origM = r.verA * qty;
        const mins = netSaved * qty;
        const mkM = srcKind === 'MK026' ? mins : 0;
        const ieM = srcKind === 'IE' ? mins : 0;
        const prM = srcKind === 'PROP' ? mins : 0;

        sm.origSam += r.verA;
        sm.finalSam += finalSam;
        sm.savedSam += netSaved;
        if (srcKind === 'MK026') sm.mk026Sam += netSaved;
        if (srcKind === 'IE') sm.ieSam += netSaved;
        if (srcKind === 'PROP') sm.propSam += netSaved;
        const dUp = K(dept);
        const areaKey = (dUp === 'CUTTING') ? 'cut'
          : (dUp === 'QUALITY' || dUp === 'QC') ? 'qc'
          : (dUp.includes('PACK') || dUp.includes('IRON')) ? 'pck'
          : 'sew';
        sm.areaOrig[areaKey] += r.verA;
        sm.areaSaved[areaKey] += netSaved;

        opsCount++;
        totalVerA += r.verA;
        totalFinalSam += finalSam;
        totalSavedSam += netSaved;
        totalMinutesSaved += mins;
        mk026Minutes += mkM;
        ieSavedMinutes += ieM;
        proposedMinutes += prM;

        // Customer bucket
        const custBucket = ensureBucket(byCustMap, cust, { customer: cust });
        if (!custAdded) {
          custAdded = true;
          custBucket.stylesSet.add(item.key);
          custBucket.qty += qty;
        }
        custBucket.origSam += r.verA;
        custBucket.finalSam += finalSam;
        custBucket.savedSam += netSaved;
        custBucket.origMins += origM;
        custBucket.minutesSaved += mins;
        custBucket.mk026Mins += mkM;
        custBucket.ieMins += ieM;
        custBucket.propMins += prM;
        custBucket.ops++;

        // PU bucket
        const puBucket = ensureBucket(byPuMap, pu, { pu });
        if (!stylePuSeen.has(pu)) {
          stylePuSeen.add(pu);
          puBucket.stylesSet.add(item.key);
          puBucket.qty += qty;
        }
        puBucket.origSam += r.verA;
        puBucket.finalSam += finalSam;
        puBucket.savedSam += netSaved;
        puBucket.origMins += origM;
        puBucket.minutesSaved += mins;
        puBucket.mk026Mins += mkM;
        puBucket.ieMins += ieM;
        puBucket.propMins += prM;
        puBucket.ops++;

        // Department bucket
        const dBucket = ensureBucket(byDeptMap, dept, { dept });
        if (!styleDeptSeen.has(dept)) {
          styleDeptSeen.add(dept);
          dBucket.stylesSet.add(item.key);
          dBucket.qty += qty;
        }
        dBucket.origSam += r.verA;
        dBucket.finalSam += finalSam;
        dBucket.savedSam += netSaved;
        dBucket.origMins += origM;
        dBucket.minutesSaved += mins;
        dBucket.mk026Mins += mkM;
        dBucket.ieMins += ieM;
        dBucket.propMins += prM;
        dBucket.ops++;

        // PU x Dept matrix bucket
        const pdKey = pu + '||' + dept;
        const pdBucket = ensureBucket(byPuDeptMap, pdKey, { pu, dept });
        if (!stylePuDeptSeen.has(pdKey)) {
          stylePuDeptSeen.add(pdKey);
          pdBucket.stylesSet.add(item.key);
          pdBucket.qty += qty;
        }
        pdBucket.origSam += r.verA;
        pdBucket.finalSam += finalSam;
        pdBucket.savedSam += netSaved;
        pdBucket.origMins += origM;
        pdBucket.minutesSaved += mins;
        pdBucket.mk026Mins += mkM;
        pdBucket.ieMins += ieM;
        pdBucket.propMins += prM;
        pdBucket.ops++;
      }

      if (matchedOpsInStyle > 0) {
        styleCount++;
        totalQty += qty;
        styleMetrics[item.key] = sm;
        if (styleHasSaving) stylesWithSaving++;
        if (styleHasMk026) mk026Styles++;
        if (styleHasIe) ieSavedStyles++;
      }
    }

    const byPuMonthArea = {};
    const ensurePuMonth = (puKey, mNum) => {
      const pk = normalizePU(puKey) || 'ALL';
      if (!byPuMonthArea[pk]) byPuMonthArea[pk] = {};
      if (!byPuMonthArea[pk][mNum]) {
        byPuMonthArea[pk][mNum] = { cutGain: 0, cutTotal: 0, sewGain: 0, sewTotal: 0, qcGain: 0, qcTotal: 0, pckGain: 0, pckTotal: 0 };
      }
      return byPuMonthArea[pk][mNum];
    };
    const addAreaSah = (puKey, mNum, sm, qty) => {
      if (!mNum || mNum < 1 || mNum > 12 || !qty) return;
      const targets = [ensurePuMonth('ALL', mNum)];
      const normP = normalizePU(puKey);
      if (normP && normP !== 'ALL') targets.push(ensurePuMonth(normP, mNum));
      for (const b of targets) {
        b.cutGain += (sm.areaSaved.cut * qty) / 60;
        b.cutTotal += (sm.areaOrig.cut * qty) / 60;
        b.sewGain += (sm.areaSaved.sew * qty) / 60;
        b.sewTotal += (sm.areaOrig.sew * qty) / 60;
        b.qcGain += (sm.areaSaved.qc * qty) / 60;
        b.qcTotal += (sm.areaOrig.qc * qty) / 60;
        b.pckGain += (sm.areaSaved.pck * qty) / 60;
        b.pckTotal += (sm.areaOrig.pck * qty) / 60;
      }
    };

    for (const m of histMonthly) {
      const sm = styleMetrics[m.sk];
      if (!sm) continue;
      const mb = ensureBucket(byMonthMap, m.ym, { month: m.ym });
      mb.stylesSet.add(m.sk);
      mb.qty += m.qty;
      mb.origSam += sm.origSam;
      mb.finalSam += sm.finalSam;
      mb.savedSam += sm.savedSam;
      mb.origMins += sm.origSam * m.qty;
      mb.minutesSaved += sm.savedSam * m.qty;
      mb.mk026Mins += sm.mk026Sam * m.qty;
      mb.ieMins += sm.ieSam * m.qty;
      mb.propMins += sm.propSam * m.qty;
      const mParts = String(m.ym || '').split('-');
      const mNum = mParts.length >= 2 ? parseInt(mParts[1], 10) : 0;
      addAreaSah(m.pu, mNum, sm, m.qty);
    }

    // Fallback if no dailyHistory was loaded: distribute current items into current month
    if (!histMonthly.length) {
      const curM = new Date().getMonth() + 1;
      for (const item of styleItems) {
        const sm = styleMetrics[item.key];
        if (!sm) continue;
        const pu = (item.pus && item.pus.length) ? item.pus[0] : 'ALL';
        const q = Number(item.qty) || 0;
        if (q > 0) addAreaSah(pu, curM, sm, q);
      }
    }

    function finalize(b) {
      const origSam = round4(b.origSam);
      const finalSam = round4(b.finalSam);
      const savedSam = round4(b.savedSam);
      const minutesSaved = Math.round(b.minutesSaved * 100) / 100;
      const sahSaved = Math.round((b.minutesSaved / 60) * 100) / 100;
      const mk026Sah = Math.round((b.mk026Mins / 60) * 100) / 100;
      const ieSah = Math.round((b.ieMins / 60) * 100) / 100;
      const propSah = Math.round((b.propMins / 60) * 100) / 100;
      const savingPct = b.origMins > 0
        ? round4((b.minutesSaved / b.origMins) * 100)
        : (origSam > 0 ? round4((savedSam / origSam) * 100) : 0);
      return {
        pu: b.pu,
        dept: b.dept,
        customer: b.customer,
        month: b.month,
        styles: b.stylesSet.size,
        ops: b.ops,
        qty: Math.round(b.qty),
        origSam,
        finalSam,
        savedSam,
        savingPct,
        minutesSaved,
        sahSaved,
        mk026Sah,
        ieSah,
        propSah
      };
    }

    const byMonth = Object.values(byMonthMap).map(finalize).sort((a, b) => String(a.month).localeCompare(String(b.month)));
    const byDept = Object.values(byDeptMap).map(finalize).sort((a, b) => b.sahSaved - a.sahSaved || b.savedSam - a.savedSam);
    const byPU = Object.values(byPuMap).map(finalize).sort((a, b) => b.sahSaved - a.sahSaved || b.savedSam - a.savedSam);
    const byCustomer = Object.values(byCustMap).map(finalize).sort((a, b) => b.sahSaved - a.sahSaved || b.savedSam - a.savedSam);
    const byPuDept = Object.values(byPuDeptMap).map(finalize).sort((a, b) => a.pu.localeCompare(b.pu) || b.sahSaved - a.sahSaved || b.savedSam - a.savedSam);
    const allDepts = [...allDeptsSet].sort();

    totalVerA = round4(totalVerA);
    totalFinalSam = round4(totalFinalSam);
    totalSavedSam = round4(totalSavedSam);
    const avgSavingPct = totalVerA > 0 ? round4((totalSavedSam / totalVerA) * 100) : 0;
    const coveragePct = totalPlanStyles > 0 ? round4((stylesWithSaving / totalPlanStyles) * 100) : 0;

    return {
      totals: {
        totalPlanStyles,
        styleCount,
        stylesWithSaving,
        mk026Styles,
        ieSavedStyles,
        coveragePct,
        opsCount,
        totalQty: Math.round(totalQty),
        totalVerA,
        totalFinalSam,
        totalSavedSam,
        avgSavingPct,
        totalMinutesSaved: Math.round(totalMinutesSaved * 100) / 100,
        totalSahSaved: Math.round((totalMinutesSaved / 60) * 100) / 100,
        mk026Sah: Math.round((mk026Minutes / 60) * 100) / 100,
        ieSavedSah: Math.round((ieSavedMinutes / 60) * 100) / 100,
        proposedSah: Math.round((proposedMinutes / 60) * 100) / 100
      },
      allDepts,
      byMonth,
      byDept,
      byPU,
      byCustomer,
      byPuDept,
      byPuMonthArea
    };
  }

  // Build flat operation-level detail rows across all styles for the "Style Detail" tab
  function buildStyleDetailRows(styleItems, getOpsFn, coreLibMap, savedStyles, histStyleQty) {
    const out = [];
    for (const item of styleItems) {
      const ops = getOpsFn(item.key);
      if (!ops || !ops.length) continue;
      const savedRec = savedStyles ? savedStyles[item.key] : null;
      const pu = (item.pus && item.pus.length) ? item.pus[0] : 'ALL';
      const cust = item.customer || '';
      const cmp = compareStyleWithLibrary(ops, coreLibMap, savedRec || { style: item.style }, { customer: cust, pu, pus: item.pus || [] });
      const qty = (histStyleQty && histStyleQty[item.key] !== undefined) ? histStyleQty[item.key] : (Number(item.qty) || 0);

      for (const r of cmp.rows) {
        let finalSam = r.verA;
        let status = 'No Saving';
        if (r.newSam !== null) {
          finalSam = r.newSam;
          status = 'IE Saved';
        } else if (r.dbMk !== null && r.dbMk !== undefined) {
          finalSam = r.dbMk;
          status = 'MK026';
        } else if (r.proposedSam !== null) {
          finalSam = r.proposedSam;
          status = 'Proposed';
        } else if (r.stdRule && r.stdRule.proposedSam !== null) {
          finalSam = r.stdRule.proposedSam;
          status = 'Std Rule';
        }
        const saved = (r.verA !== null && finalSam !== null) ? round4(r.verA - finalSam) : 0;
        const pct = (r.verA && r.verA > 0) ? round4((saved / r.verA) * 100) : 0;
        const sah = Math.round(((saved * qty) / 60) * 100) / 100;
        out.push({
          styleKey: item.key,
          style: item.style,
          pu,
          customer: cust,
          dept: r.dept || 'Other',
          opNo: r.opNo,
          code: r.code,
          opName: r.opName,
          machine: r.machine,
          verA: r.verA,
          finalSam,
          saved,
          pct,
          qty: Math.round(qty),
          sah,
          status
        });
      }
    }
    return out;
  }

  // Build ranked list of orders/styles still in Costing stage (DB2), ordered by days remaining until loading date.
  // <= 3 days remaining (including overdue < 0) is flagged URGENT (red highlight).
  // opts: { stage: 'COSTING_ONLY' | 'ALL_NEED', puFilter: '', maxDays: null, urgentDays: 3 }
  function buildCostingStatusRows(spStyles, newStylesMeta, savedStyles, getOpsFn, pusOfStyleFn, todaySer, opts) {
    const o = opts || {};
    const stage = o.stage || 'COSTING_ONLY';
    const puFilter = o.puFilter || '';
    const maxDays = (o.maxDays !== null && o.maxDays !== undefined && o.maxDays !== '') ? Number(o.maxDays) : null;
    const urgentDays = o.urgentDays !== undefined ? o.urgentDays : 3;
    const today = (todaySer !== null && todaySer !== undefined) ? todaySer : todaySerial();

    const rows = [];
    for (const [sk, rec] of Object.entries(spStyles || {})) {
      const ns = newStylesMeta ? newStylesMeta[sk] : null;
      const ds = ns ? String(ns.dataSource || '') : '';
      const isCosting = /DB2|COSTING/i.test(ds);
      const isMk023 = /DB1|MK023/i.test(ds);
      if (stage === 'COSTING_ONLY' && !isCosting) continue;
      if (stage === 'ALL_NEED' && !isCosting && !isMk023) continue;

      const pus = pusOfStyleFn ? pusOfStyleFn(rec) : ['ALL'];
      if (puFilter && !pus.includes(puFilter)) continue;

      const loadSer = rec.firstDate !== null && rec.firstDate !== undefined ? rec.firstDate : (ns ? ns.firstDate : null);
      if (loadSer === null || loadSer === undefined) continue;
      const daysRemain = loadSer - today;
      if (maxDays !== null && daysRemain > maxDays) continue;

      const ops = getOpsFn ? (getOpsFn(sk) || []) : [];
      const saved = savedStyles ? savedStyles[sk] : null;
      const isSaved = !!(saved && saved.savedAt && !saved.isDraft);
      const isDraft = !!(saved && saved.isDraft && !isSaved);

      let urgency = 'UPCOMING';
      if (daysRemain < 0) urgency = 'OVERDUE';
      else if (daysRemain <= urgentDays) urgency = 'URGENT';
      else if (daysRemain <= 7) urgency = 'SOON';

      rows.push({
        styleKey: sk,
        style: rec.style,
        pu: pus[0] || 'ALL',
        lines: (rec.firstLines || []).join(', '),
        customer: rec.customer || '',
        loadingDate: loadSer,
        loadingDateFmt: fmtDate(loadSer),
        daysRemain,
        urgency,
        qty: Math.round(Number(rec.qty || (ns ? ns.qty : 0)) || 0),
        dataSource: ds || 'DB2 (Costing)',
        opsCount: ops.length || (ns ? ns.opCount : 0),
        savingStatus: isSaved ? 'IE Saved' : (isDraft ? 'Draft' : 'Pending Saving'),
        savedBy: isSaved ? (saved.savedBy || '') : (isDraft ? (saved.draftBy || saved.savedBy || '') : '')
      });
    }

    rows.sort((a, b) => a.daysRemain - b.daysRemain || b.qty - a.qty || a.style.localeCompare(b.style));
    rows.forEach((r, idx) => { r.rank = idx + 1; });
    return rows;
  }

  // Normalize PU names so aliases like "PU2 INT"/"PU2 Intimate" and "PU2 NIK"/"PU2 Sport" merge cleanly
  function normalizePU(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    const u = s.toUpperCase().replace(/[\s_-]+/g, ' ').trim();
    if (/^PU\s*2\s*(INT|INTIMATE)$/.test(u)) return 'PU2 Intimate';
    if (/^PU\s*2\s*(SPT|SPORT|SPORTS|NIK|NIKE)$/.test(u)) return 'PU2 Sport';
    if (/^PU\s*1$/.test(u)) return 'PU1';
    if (/^PU\s*3$/.test(u)) return 'PU3';
    return s;
  }

  // Build progress summary by PU across planned styles:
  //   - complete: styles already in MK026 (not pending DB1/DB2) OR saved by IE in the app
  //   - waiting:  styles sent to Main PU and currently PENDING approval
  //   - mk023:    pending styles in DB1 (MK023)
  //   - costing:  pending styles in DB2 (Costing)
  //   - other:    planned styles not yet classified in DB1/DB2/MK026
  // opts: { wkStart: null | serialNumber, wkEnd: null | serialNumber, inclBase: false, reviews: {} }
  function computeStatusByPU(spStyles, consoByStyle, newStylesMeta, savedStyles, pusOfStyleFn, opts) {
    const o = opts || {};
    const wkStart = (o.wkStart !== null && o.wkStart !== undefined) ? o.wkStart : null;
    const wkEnd = (o.wkEnd !== null && o.wkEnd !== undefined) ? o.wkEnd : null;
    const inclBase = !!o.inclBase;
    const reviews = o.reviews || {};

    const byPu = {};
    const ensure = pu => {
      const k = normalizePU(pu) || 'ALL';
      if (!byPu[k]) byPu[k] = { pu: k, total: 0, complete: 0, mk026: 0, ieSaved: 0, waiting: 0, mk023: 0, costing: 0, other: 0, pct: 0 };
      return byPu[k];
    };

    const totals = { pu: 'ALL', total: 0, complete: 0, mk026: 0, ieSaved: 0, waiting: 0, mk023: 0, costing: 0, other: 0, pct: 0 };

    for (const [sk, rec] of Object.entries(spStyles || {})) {
      if (wkStart !== null && (rec.firstDate === null || rec.firstDate === undefined || rec.firstDate < wkStart)) continue;
      if (wkEnd !== null && (rec.firstDate === null || rec.firstDate === undefined || rec.firstDate > wkEnd)) continue;
      if (rec.baseline && !inclBase) continue;

      const ns = newStylesMeta ? newStylesMeta[sk] : null;
      const ds = ns ? String(ns.dataSource || '') : '';
      const isSaved = !!(savedStyles && savedStyles[sk] && savedStyles[sk].savedAt && !savedStyles[sk].isDraft);
      const isWaiting = !!(reviews[sk] && reviews[sk].status === 'PENDING');
      const isCosting = /DB2|COSTING/i.test(ds);
      const isMk023 = /DB1|MK023/i.test(ds);
      const consoEntry = consoByStyle ? consoByStyle[sk] : null;
      const hasMk026Ops = !!(consoEntry && consoEntry.ops && consoEntry.ops.some(op => op.mk !== null && op.mk !== undefined));

      let stage = 'other';
      if (isSaved) stage = 'ieSaved';
      else if (isWaiting) stage = 'waiting';
      else if (isCosting) stage = 'costing';
      else if (isMk023) stage = 'mk023';
      else if (hasMk026Ops || /DB3|MK026/i.test(ds)) stage = 'mk026';

      const pus = (pusOfStyleFn ? pusOfStyleFn(rec) : ['ALL']);
      const puList = [...new Set(((pus && pus.length) ? pus : ['ALL']).map(p => normalizePU(p) || 'ALL'))];

      const addTo = bucket => {
        bucket.total++;
        if (stage === 'mk026') { bucket.complete++; bucket.mk026++; }
        else if (stage === 'ieSaved') { bucket.complete++; bucket.ieSaved++; }
        else if (stage === 'waiting') bucket.waiting++;
        else if (stage === 'mk023') bucket.mk023++;
        else if (stage === 'costing') bucket.costing++;
        else bucket.other++;
      };

      addTo(totals);
      puList.forEach(p => addTo(ensure(p)));
    }

    const finalize = b => {
      b.pct = b.total > 0 ? Math.round((b.complete / b.total) * 100) : 0;
      return b;
    };
    finalize(totals);
    const list = Object.values(byPu).map(finalize).sort((a, b) => a.pu.localeCompare(b.pu));
    return { byPu: list, totals };
  }

  // Cross-PU Main PU Review & Approval rules:
  //   - Main PU for VSS, PNK, AEO  -> PU1
  //   - Main PU for UQO (Uniqlo)   -> PU3
  //   - Main PU for all remaining  -> PU2 Sport & Intimate
  // Whenever a PU runs a style belonging to another Main PU, Main PU approval is required
  // before the running PU can export Excel or save the proposal to the database/library.
  // Returns: { required, ownerGroup, reason, suggestedTargets, defaultTarget }
  function checkCrossPuRule(stylePu, customer, availablePus) {
    const puRaw = String(stylePu || '').trim();
    const puUp = puRaw.toUpperCase();
    const custRaw = String(customer || '').trim();
    const custUp = custRaw.toUpperCase();
    const allPus = (availablePus && availablePus.length)
      ? [...new Set(availablePus.filter(Boolean))]
      : ['PU1', 'PU2 Intimate', 'PU2 Sport', 'PU3'];

    const isPU1 = /\bPU\s*1\b|^PU1/i.test(puUp);
    const isPU2 = /\bPU\s*2\b|^PU2/i.test(puUp);
    const isPU3 = /\bPU\s*3\b|^PU3/i.test(puUp);

    const isPu1Cust = /\bVSS\b|\bVS\b|VICTORIA|\bPNK\b|PINK|\bAEO\b|AMERICAN\s*EAGLE/i.test(custUp);
    const isPu3Cust = /\bUQO\b|UNIQLO/i.test(custUp);

    const matchPus = re => allPus.filter(p => re.test(p) && p !== puRaw);
    const pu1List = matchPus(/PU\s*1/i);
    const pu2List = matchPus(/PU\s*2/i);
    const pu3List = matchPus(/PU\s*3/i);

    if (!puRaw || !custUp) {
      return { required: false, ownerGroup: '', reason: '', suggestedTargets: allPus.filter(p => p !== puRaw), defaultTarget: '' };
    }

    // 1. VSS / PNK / AEO -> Main PU is PU1
    if (isPu1Cust) {
      if (!isPU1) {
        const targets = pu1List.length ? pu1List : ['PU1'];
        return {
          required: true,
          ownerGroup: 'PU1',
          reason: `${puRaw} running ${custRaw} (Main PU: PU1 — VSS/PNK/AEO) requires PU1 approval before saving to database (Excel export is still allowed).`,
          suggestedTargets: targets,
          defaultTarget: targets[0]
        };
      }
      return { required: false, ownerGroup: 'PU1', reason: '', suggestedTargets: allPus.filter(p => p !== puRaw), defaultTarget: '' };
    }

    // 2. UQO (Uniqlo) -> Main PU is PU3
    if (isPu3Cust) {
      if (!isPU3) {
        const targets = pu3List.length ? pu3List : ['PU3'];
        return {
          required: true,
          ownerGroup: 'PU3',
          reason: `${puRaw} running ${custRaw} (Main PU: PU3 — UQO) requires PU3 approval before saving to database (Excel export is still allowed).`,
          suggestedTargets: targets,
          defaultTarget: targets[0]
        };
      }
      return { required: false, ownerGroup: 'PU3', reason: '', suggestedTargets: allPus.filter(p => p !== puRaw), defaultTarget: '' };
    }

    // 3. All remaining customers -> Main PU is PU2 Sport & Intimate
    if (!isPU2) {
      const targets = pu2List.length ? pu2List : ['PU2 Sport', 'PU2 Intimate'];
      return {
        required: true,
        ownerGroup: 'PU2',
        reason: `${puRaw} running ${custRaw} (Main PU: PU2 Sport & Intimate) requires PU2 approval before saving to database (Excel export is still allowed).`,
        suggestedTargets: targets,
        defaultTarget: targets[0]
      };
    }

    return { required: false, ownerGroup: 'PU2', reason: '', suggestedTargets: allPus.filter(p => p !== puRaw), defaultTarget: '' };
  }

  // Build ETS Operation Bulletin (款式工序表 / fm_styleGxset1) Excel export matching mk023-OSRS27TRW200.xlsx template
  // meta: { customer, userName, effDate, nowDate, version }
  function buildEtsExportSheetData(styleName, rows, meta) {
    const m = meta || {};
    const style = String(styleName || '').trim();
    const customer = String(m.customer || '').trim();
    const userName = String(m.userName || '').trim();
    const effDate = String(m.effDate || fmtIsoDate(todaySerial())).trim();
    const version = String(m.version || 'A').trim();
    const now = m.nowDate instanceof Date ? m.nowDate : new Date();
    const dtStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

    const aoa = [];
    const merges = [];
    const addMerge = (r1, c1, r2, c2) => merges.push({ s: { r: r1, c: c1 }, e: { r: r2, c: c2 } });

    // Rows 1-7: Title & style metadata header (0-indexed rows 0-6)
    aoa.push(['CRYSTAL MARTIN VIETNAM']);
    addMerge(0, 0, 0, 12); // A1:M1
    aoa.push(['ETS系统']);
    addMerge(1, 0, 1, 12); // A2:M2
    aoa.push([' 款式工序表']);
    addMerge(2, 0, 2, 12); // A3:M3

    const r4 = new Array(16).fill('');
    r4[9] = `用  户  ID: ${userName}`;
    aoa.push(r4);
    addMerge(3, 9, 3, 11); // J4:L4

    const r5 = new Array(16).fill('');
    r5[0] = `款号: ${style}`;
    r5[9] = `生效日期:${effDate}`;
    aoa.push(r5);
    addMerge(4, 9, 4, 11); // J5:L5

    const r6 = new Array(16).fill('');
    r6[0] = `款式描述: ${style}`;
    r6[9] = `版       本:${version}`;
    aoa.push(r6);
    addMerge(5, 0, 5, 2);  // A6:C6
    addMerge(5, 9, 5, 12); // J6:M6

    const r7 = new Array(16).fill('');
    r7[0] = `客户: ${customer}`;
    r7[8] = '日期时间';
    r7[10] = dtStr;
    aoa.push(r7);
    addMerge(6, 8, 6, 9);  // I7:J7
    addMerge(6, 10, 6, 12); // K7:M7

    // Rows 8-9: Two-row column headers (0-indexed rows 7-8)
    aoa.push([
      '工 序 号', '工序代码', '工序名称', '工序类别', '工序等级', 'C&M标志', '机器类型',
      '大码', '', '小码', '', '目标产量(8H)', '是否更改', '特殊', '备注', '工时分类'
    ]);
    aoa.push([
      '', '', '', '', '', '', '',
      'SAM', '单价', 'SAM', '单价', '', '', '', '', ''
    ]);
    [0, 1, 2, 3, 4, 5, 6, 11, 12, 13, 14, 15].forEach(c => addMerge(7, c, 8, c));
    addMerge(7, 7, 7, 8);  // H8:I8 大码
    addMerge(7, 9, 7, 10); // J8:K8 小码

    // Row 10: blank spacer row (0-indexed row 9)
    aoa.push([]);

    // Operation rows (starting at Row 11, 0-indexed row 10)
    const inferType = r => {
      const t = String(r.type || '').trim();
      if (t) return t;
      const d = K(r.dept);
      if (d === 'CUTTING') return 'C';
      if (d === 'QC') return 'I';
      if (d === 'PACKING') return 'F';
      if (d === 'STRAPS') return 'T';
      return 'S';
    };
    const deptBucketOf = (type, dept) => {
      const t = K(type);
      const d = K(dept);
      if (t === 'C' || d === 'CUTTING') return 'cutting';
      if (t === 'F' || t === 'F1' || d === 'PACKING') return 'packing';
      if (t === 'T' || d === 'STRAPS') return 'straps';
      if (t === 'S' || t === 'S2' || t === 'I' || d === 'SEWING' || d === 'QC') return 'sewing';
      if (d.includes('SEAMLESS')) return 'seamless';
      if (d.includes('HEAT') || d.includes('HOT')) return 'hotfix';
      return 'sewing';
    };

    const deptSumsBig = { seamless: 0, cutting: 0, packing: 0, hotfix: 0, sewing: 0, straps: 0 };
    const deptSumsSmall = { seamless: 0, cutting: 0, packing: 0, hotfix: 0, sewing: 0, straps: 0 };
    const machSumsBig = {};
    const machSumsSmall = {};
    let totalBigSam = 0;
    let totalSmallSam = 0;
    let totalBigCm = 0;
    let totalSmallCm = 0;

    const styleSrc = String(m.dataSource || '').trim();

    for (let i = 0; i < (rows || []).length; i++) {
      const r = rows[i];
      const rowSrc = String(r.dataSource || styleSrc || '').trim();
      const isCosting = /DB2|COSTING/i.test(rowSrc);

      const verAVal = (r.verA !== null && r.verA !== undefined) ? round4(r.verA) : null;
      const finalBigRaw = (r.newSam !== null && r.newSam !== undefined)
        ? round4(r.newSam)
        : (verAVal !== null ? verAVal : 0);
      const bigSam = finalBigRaw !== null ? finalBigRaw : 0;

      // Option C: scale Small SAM by the exact same % saving as Big SAM (for Costing, Small SAM = Big SAM)
      let smallSam = bigSam;
      if (!isCosting && r.smallSam !== null && r.smallSam !== undefined) {
        const origSmall = round4(r.smallSam);
        if (origSmall !== null) {
          if (verAVal !== null && verAVal > 0) {
            smallSam = round4(origSmall * (bigSam / verAVal));
          } else if (r.newSam === null || r.newSam === undefined) {
            smallSam = origSmall;
          }
        }
      }

      const type = inferType(r);
      const mach = String(r.machine || '').trim();
      const tUp = K(type);
      const grade = isCosting
        ? ''
        : (String(r.gxLevel || '').trim() || (tUp === 'S' ? 'C' : (tUp === 'I' ? 'G' : 'H')));
      const cmRaw = normCmFlag(r.cm);
      const cmFlag = cmRaw || ((tUp === 'S' || (tUp === 'C' && mach && !/^(MNHD|ARFM|CBDM)$/i.test(mach))) ? 'Y' : 'N');
      const isCm = cmFlag === 'Y';
      const target8h = bigSam > 0 ? Math.round(480 / bigSam) : 0;
      const isSpec = isCosting
        ? ''
        : ((r.isSpecial !== undefined && r.isSpecial !== null && r.isSpecial !== '') ? normIsSpecial(r.isSpecial) : 0);
      const remOut = String(r.remark || r.dbRemark || '').trim();
      const samCat = isCosting ? 'Costing' : 'ACE';
      const opNoNum = (r.opNo !== '' && r.opNo !== null && r.opNo !== undefined && !isNaN(Number(r.opNo)))
        ? Number(r.opNo)
        : (r.opNo || (i + 1));

      aoa.push([
        opNoNum,
        String(r.code || '').trim(),
        String(r.opName || '').trim(),
        type,
        grade,
        cmFlag,
        mach,
        bigSam,
        0,
        smallSam,
        0,
        target8h,
        'Y',
        isSpec,
        remOut,
        samCat
      ]);

      totalBigSam += bigSam;
      totalSmallSam += smallSam;
      if (isCm) {
        totalBigCm += bigSam;
        totalSmallCm += smallSam;
      }
      const bKey = deptBucketOf(type, r.dept);
      deptSumsBig[bKey] = (deptSumsBig[bKey] || 0) + bigSam;
      deptSumsSmall[bKey] = (deptSumsSmall[bKey] || 0) + smallSam;
      if (mach) {
        machSumsBig[mach] = (machSumsBig[mach] || 0) + bigSam;
        machSumsSmall[mach] = (machSumsSmall[mach] || 0) + smallSam;
      }
    }

    totalBigSam = round4(totalBigSam);
    totalSmallSam = round4(totalSmallSam);
    totalBigCm = round4(totalBigCm);
    totalSmallCm = round4(totalSmallCm);

    // Footer block matching template rows 56-102
    const rRem = aoa.length;
    aoa.push(['备注', style, '', '', '公仔图:']);
    addMerge(rRem, 1, rRem, 2); // B:C

    const rBig = aoa.length;
    aoa.push(['大码']);
    addMerge(rBig, 1, rBig, 4); // B:E

    const rSmall = aoa.length;
    aoa.push(['小码']);
    addMerge(rSmall, 1, rSmall, 4); // B:E

    const deptBlocks = [
      { key: 'seamless', title: '*部门: 无缝' },
      { key: 'cutting', title: '*部门: 裁床', sign4: { label: '制作:', value: userName } },
      { key: 'packing', title: '*部门: 包装', sign2: { label: '复审:' } },
      { key: 'hotfix', title: '*部门: 烫石', sign0: { label: '批核:' } },
      { key: 'sewing', title: '*部门: 车缝' },
      { key: 'straps', title: '*部门: 肩带' }
    ];

    deptBlocks.forEach((blk, idx) => {
      const subBig = round4(deptSumsBig[blk.key] || 0);
      const subSmall = round4(deptSumsSmall[blk.key] || 0);
      const row0 = [blk.title];
      if (blk.sign0) { row0[5] = blk.sign0.label; }
      aoa.push(row0);
      aoa.push(['大码 SAM小计:', '', subBig]);
      const row2 = ['小码 SAM小计:', '', subSmall];
      if (blk.sign2) { row2[5] = blk.sign2.label; }
      aoa.push(row2);
      aoa.push(['大码单价:', '', 0]);
      const r4Idx = aoa.length;
      const row4 = ['小码单价:', '', 0];
      if (blk.sign4) {
        row4[5] = blk.sign4.label;
        row4[7] = blk.sign4.value;
        addMerge(r4Idx, 7, r4Idx, 9); // H:J
      }
      aoa.push(row4);
      if (idx < deptBlocks.length) aoa.push([]);
    });

    // Grand totals block (总计)
    aoa.push(['总计']);
    aoa.push(['大码总 SAM:', '', totalBigSam]);
    aoa.push(['小码总 SAM:', '', totalSmallSam]);
    aoa.push(['大码总 C&M:', '', totalBigCm]);
    aoa.push(['小码总 C&M:', '', totalSmallCm]);
    aoa.push(['大码总单价:', '', 0]);
    aoa.push(['小码总单价:', '', 0]);

    // Machine SAM summary
    aoa.push(['机器\n类型', '大码SAM', '小码SAM']);
    Object.keys(machSumsBig).sort().forEach(mk => {
      aoa.push([mk, round4(machSumsBig[mk]), round4(machSumsSmall[mk] || 0)]);
    });

    // CJK-aware visual width calculator so Chinese headers, long op names, and SAM numbers are never clipped
    const visWidth = v => {
      const s = String(v ?? '').split('\n')[0];
      let w = 0;
      for (let i = 0; i < s.length; i++) w += s.charCodeAt(i) > 255 ? 2.1 : 1;
      return Math.ceil(w);
    };
    const minW = [14, 20, 48, 12, 12, 11, 13, 12, 10, 12, 10, 16, 12, 10, 30, 13];
    const maxW = [20, 34, 75, 16, 16, 14, 18, 15, 12, 15, 12, 18, 14, 12, 52, 16];
    const widths = minW.slice();
    const opEndRow = 10 + (rows || []).length;
    for (let rIdx = 7; rIdx < opEndRow; rIdx++) {
      const row = aoa[rIdx] || [];
      for (let cIdx = 0; cIdx < 16; cIdx++) {
        if (rIdx === 7 && (cIdx === 7 || cIdx === 9)) continue; // merged 大码/小码 header
        const w = visWidth(row[cIdx]) + 3;
        if (w > widths[cIdx]) widths[cIdx] = Math.min(maxW[cIdx], w);
      }
    }
    const cols = widths.map(wch => ({ wch }));
    const rowHeights = aoa.map((_, rIdx) => {
      if (rIdx <= 2) return { hpt: 22 };
      if (rIdx >= 3 && rIdx <= 6) return { hpt: 19 };
      if (rIdx === 7 || rIdx === 8) return { hpt: 22 };
      if (rIdx >= 10 && rIdx < opEndRow) return { hpt: 22 };
      return { hpt: 18 };
    });

    const safeStyle = style.replace(/[^A-Za-z0-9._-]+/g, '_') || 'style';
    return {
      sheetName: 'fm_styleGxset1',
      fileName: `mk026-${safeStyle}.xlsx`,
      aoa,
      merges,
      cols,
      rowHeights,
      summary: { totalSam: totalBigSam, totalSmallSam, totalCm: totalBigCm, totalSmallCm, opCount: (rows || []).length }
    };
  }

  return {
    IGNORE_STYLES,
    STANDARD_SAVING_RULES,
    pad, K, cleanGxCode, num, round4,
    toSerial, dateOf, fmtDate, fmtIsoDate, todaySerial, weekStart, isoWeekNum, weekText,
    mapDepartment, normalizeDepartment, normalizePU, findHeader,
    parseDataConso, buildCoreLibrary, rankLibOptions,
    parseMasterPlanRows, mergeDailyPlanHistory, parseNewStylesSheet, updateStylePlan,
    parseStyleImportRows, extractStyleSuffix2, detectGarmentGroup, matchStandardSavingRule, applyPctDeduct,
    compareStyleWithLibrary, extractNewLibraryAdditions, computeDashboardData, buildStyleDetailRows, buildCostingStatusRows, computeStatusByPU, checkCrossPuRule,
    buildEtsExportSheetData
  };
});
