/* ============================================================================
 * Kaizen ExcelJS Exporter (with live Excel formulas), Detail Sheet, Pack & CSV
 * ============================================================================ */
window.KZExport = (function () {
  'use strict';

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
  }

  function isoToExcelDate(iso) {
    if (!iso) return null;
    var m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  }

  function empIdsStr(it) {
    return (it.employees || []).map(function (e) { return e.id; }).filter(Boolean).join('\n');
  }
  function empNamesStr(it) {
    return (it.employees || []).map(function (e) { return e.name; }).filter(Boolean).join('\n');
  }
  function opCodesStr(it) {
    return (it.operations || []).map(function (o) { return o.code; }).filter(Boolean).join('\n');
  }
  function stylesStr(it) {
    var arr = [];
    var seen = {};
    (it.styles || []).forEach(function (s) { if (s && !seen[s.toUpperCase()]) { seen[s.toUpperCase()] = true; arr.push(s); } });
    (it.operations || []).forEach(function (o) {
      (o.styles || []).forEach(function (s) { if (s && !seen[s.toUpperCase()]) { seen[s.toUpperCase()] = true; arr.push(s); } });
    });
    (it.similarStyles || []).forEach(function (s) { if (s && !seen[s.toUpperCase()]) { seen[s.toUpperCase()] = true; arr.push(s); } });
    return arr.join('\n');
  }

  var HEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0058A0' } };
  var HEADER_FONT = { name: 'Segoe UI', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
  var SUB_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE3EEF8' } };
  var TIER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8CBAD' } };
  var THIN_BORDER = {
    top: { style: 'thin', color: { argb: 'FFD0D7DE' } },
    left: { style: 'thin', color: { argb: 'FFD0D7DE' } },
    bottom: { style: 'thin', color: { argb: 'FFD0D7DE' } },
    right: { style: 'thin', color: { argb: 'FFD0D7DE' } }
  };

  /* ---- Export PU or All-PU Master Summary Excel with LIVE FORMULAS ---- */
  async function exportSummaryExcel(approvedItems, rejectedItems, cfg, opts) {
    opts = opts || {};
    var C = window.KZCore;
    var wb = new ExcelJS.Workbook();
    wb.creator = 'IED Tool Box · Kaizen';
    wb.created = new Date();

    /* 1. Policy criteria sheet (referenced by Kaizen Summary Counter check formulas) */
    var wsPol = wb.addWorksheet('Policy criteria');
    wsPol.addRow(['Reward Tier', 'Min SAH Saving (6M)', 'Min % Productivity', 'Notes']);
    wsPol.addRow(['Token', C.num(cfg.tokenMinSah), C.num(cfg.tokenMinProd), 'SAH >= B2 AND %Prod >= C2']);
    wsPol.addRow(['Token/Quarterly', C.num(cfg.quarterlyMinSah), C.num(cfg.quarterlyMinProd), 'SAH >= B3 AND %Prod >= C3']);
    wsPol.addRow(['6S', 0, 0, 'Remarks contains "6S"']);
    wsPol.addRow(['Star', 0, 0, 'Default approved Kaizen']);
    wsPol.addRow([]);
    wsPol.addRow(['USD -> VND Rate', C.num(cfg.vndRate)]);
    wsPol.getRow(1).eachCell(function (c) { c.fill = HEADER_FILL; c.font = HEADER_FONT; });
    wsPol.getCell('C2').numFmt = '0%';
    wsPol.getCell('C3').numFmt = '0%';
    wsPol.columns = [{ width: 20 }, { width: 20 }, { width: 20 }, { width: 32 }];

    /* 2. Kaizen Summary sheet (29 corporate columns matching Kaizen_List_2026) */
    var ws = wb.addWorksheet('Kaizen Summary', { views: [{ state: 'frozen', xSplit: 4, ySplit: 4 }] });
    var lastRow = Math.max(5, approvedItems.length + 4);

    // Row 1: live totals
    var sumSahVal = 0, sumUsdVal = 0;
    approvedItems.forEach(function (it) {
      var m = C.calcMetrics(it, cfg);
      sumSahVal += m.sahSaving;
      sumUsdVal += m.costUsd;
    });
    ws.getCell('A1').value = opts.title || 'Kaizen Project Summary Sheet';
    ws.getCell('A1').font = { name: 'Segoe UI', size: 13, bold: true, color: { argb: 'FF0058A0' } };
    ws.getCell('V1').value = { formula: 'SUBTOTAL(9,V5:V' + lastRow + ')', result: C.roundN(sumSahVal, 2) };
    ws.getCell('V1').numFmt = '#,##0.00';
    ws.getCell('V1').font = { bold: true };
    ws.getCell('W1').value = { formula: 'SUBTOTAL(9,W5:W' + lastRow + ')', result: C.roundN(sumUsdVal, 2) };
    ws.getCell('W1').numFmt = '#,##0.00';
    ws.getCell('W1').font = { bold: true };
    ws.getCell('X1').value = { formula: "W1*'Policy criteria'!B7", result: Math.round(sumUsdVal * C.num(cfg.vndRate)) };
    ws.getCell('X1').numFmt = '#,##0';

    ws.getCell('A2').value = 'Generated: ' + C.todayIso() + (opts.puLabel ? (' | Scope: ' + opts.puLabel) : '');
    ws.getCell('R3').value = 'Benefit to Business';
    ws.mergeCells('R3:T3');
    ws.getCell('R3').alignment = { horizontal: 'center' };
    ws.getCell('R3').fill = SUB_FILL;
    ws.getCell('R3').font = { bold: true };

    var headers = [
      'NO\nSTT', 'Type', 'Production unit', 'Employee Number', 'Employee Name',
      'Kaizen Project Number', 'Operation Code', 'Style Applies', 'Kaizen Type',
      'Kaizen Project Name', 'Department', 'Kaizen Date', 'Method Improvement',
      'Actual apply date', 'SAM Before', 'SAM After', 'Qty 6 Months',
      'Productivity', 'Cost Saving/SAH', 'Others', '% Productivity',
      'SAH Saving', 'Total Cost Savings/ 3 Months(USD)', 'Remarks (Explaination)',
      'Counter check', 'Day to convert to new SAM', 'Actual apply date2',
      'Check code', 'Day to communicate to PDN'
    ];
    var hRow = ws.getRow(4);
    headers.forEach(function (h, i) {
      var cell = hRow.getCell(i + 1);
      cell.value = h;
      cell.fill = HEADER_FILL;
      cell.font = HEADER_FONT;
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = THIN_BORDER;
    });
    hRow.height = 30;

    approvedItems.forEach(function (it, idx) {
      var r = idx + 5;
      var m = C.calcMetrics(it, cfg);
      var row = ws.getRow(r);
      var b = it.benefits || {};
      row.getCell(1).value = { formula: 'ROW()-4', result: idx + 1 };
      row.getCell(2).value = it.type || 'Technical';
      row.getCell(3).value = it.pu || '';
      row.getCell(4).value = empIdsStr(it);
      row.getCell(5).value = empNamesStr(it);
      row.getCell(6).value = it.kpNo || '';
      row.getCell(7).value = opCodesStr(it);
      row.getCell(8).value = stylesStr(it);
      row.getCell(9).value = it.kaizenType || '';
      row.getCell(10).value = it.projectName || '';
      row.getCell(11).value = it.department || '';
      row.getCell(12).value = isoToExcelDate(m.kaizenDate);
      row.getCell(13).value = { formula: 'EDATE(L' + r + ',6)', result: isoToExcelDate(m.convertSamDate) };
      row.getCell(14).value = { formula: 'EDATE(M' + r + ',6)', result: isoToExcelDate(m.actualApplyDate) };
      row.getCell(15).value = m.samBefore;
      row.getCell(16).value = m.samAfter;
      row.getCell(17).value = m.qty6m;
      row.getCell(18).value = b.productivity ? 'X' : '';
      row.getCell(19).value = b.costSaving ? 'X' : '';
      row.getCell(20).value = b.others ? 'X' : '';
      row.getCell(21).value = { formula: 'IF(O' + r + '>0,(O' + r + '-P' + r + ')/O' + r + ',0)', result: m.pctProd };
      row.getCell(22).value = m.samSaving > 0 && m.qty6m > 0
        ? { formula: '((O' + r + '-P' + r + ')*Q' + r + ')/60', result: m.sahSaving }
        : m.sahSaving;
      row.getCell(23).value = m.costUsd || null;
      row.getCell(24).value = it.remarks || '';
      row.getCell(25).value = {
        formula: 'IF(ISNUMBER(SEARCH("6S",X' + r + ')),"6S",IF(AND(U' + r + ">='Policy criteria'!$C$3,V" + r + ">='Policy criteria'!$B$3),\"Token/Quarterly\",IF(AND(U" + r + ">='Policy criteria'!$C$2,V" + r + ">='Policy criteria'!$B$2),\"Token\",\"Star\")))",
        result: m.counterCheck
      };
      row.getCell(26).value = { formula: 'EDATE(L' + r + ',6)', result: isoToExcelDate(m.convertSamDate) };
      row.getCell(27).value = { formula: 'EDATE(L' + r + ',5)', result: isoToExcelDate(m.commPdnDate) };
      row.getCell(28).value = it.dupOverrideReason ? ('Override: ' + it.dupOverrideReason) : (it.dupCheckResult || 'OK');
      row.getCell(29).value = it.pdnCommunicated ? ('Done ' + (it.pdnCommunicatedAt || '').slice(0, 10)) : (it.pdnCommNote || '');

      row.getCell(12).numFmt = 'yyyy-mm-dd';
      row.getCell(13).numFmt = 'yyyy-mm-dd';
      row.getCell(14).numFmt = 'yyyy-mm-dd';
      row.getCell(15).numFmt = '0.00';
      row.getCell(16).numFmt = '0.00';
      row.getCell(17).numFmt = '#,##0';
      row.getCell(21).numFmt = '0%';
      row.getCell(22).numFmt = '#,##0.00';
      row.getCell(23).numFmt = '#,##0.00';
      row.getCell(25).fill = TIER_FILL;
      row.getCell(26).numFmt = 'mmm-yy';
      row.getCell(27).numFmt = 'mmm-yy';
      row.eachCell({ includeEmpty: true }, function (cell) {
        cell.border = THIN_BORDER;
        cell.alignment = Object.assign({ vertical: 'top', wrapText: true }, cell.alignment || {});
      });
    });

    ws.autoFilter = 'A4:AC' + lastRow;
    ws.columns = [
      { width: 6 }, { width: 13 }, { width: 13 }, { width: 14 }, { width: 22 },
      { width: 15 }, { width: 18 }, { width: 26 }, { width: 20 }, { width: 38 },
      { width: 10 }, { width: 12 }, { width: 12 }, { width: 12 }, { width: 10 },
      { width: 10 }, { width: 12 }, { width: 10 }, { width: 11 }, { width: 9 },
      { width: 11 }, { width: 12 }, { width: 14 }, { width: 24 }, { width: 16 },
      { width: 12 }, { width: 12 }, { width: 18 }, { width: 16 }
    ];

    /* 3. Summary by PU sheet (live COUNTIFS / SUMIFS formulas) */
    var wsPu = wb.addWorksheet('Summary by PU');
    wsPu.addRow(['Production Unit', 'Approved Count', 'Total SAH Saving (6M)', 'Cost Saving (USD)', 'Token/Quarterly', 'Token', 'Star']);
    wsPu.getRow(1).eachCell(function (c) { c.fill = HEADER_FILL; c.font = HEADER_FONT; c.border = THIN_BORDER; });
    var puSet = {};
    approvedItems.forEach(function (it) { if (it.pu) puSet[it.pu] = true; });
    var puNames = Object.keys(puSet).sort();
    puNames.forEach(function (pu, idx) {
      var r = idx + 2;
      var sub = approvedItems.filter(function (it) { return it.pu === pu; });
      var sahS = 0, usdS = 0, qCnt = 0, tCnt = 0, sCnt = 0;
      sub.forEach(function (it) {
        var m = C.calcMetrics(it, cfg);
        sahS += m.sahSaving; usdS += m.costUsd;
        if (m.counterCheck === 'Token/Quarterly') qCnt++;
        else if (m.counterCheck === 'Token') tCnt++;
        else sCnt++;
      });
      var row = wsPu.getRow(r);
      row.getCell(1).value = pu;
      row.getCell(2).value = { formula: "COUNTIF('Kaizen Summary'!$C$5:$C$" + lastRow + ',A' + r + ')', result: sub.length };
      row.getCell(3).value = { formula: "SUMIF('Kaizen Summary'!$C$5:$C$" + lastRow + ',A' + r + ",'Kaizen Summary'!$V$5:$V$" + lastRow + ')', result: C.roundN(sahS, 2) };
      row.getCell(4).value = { formula: "SUMIF('Kaizen Summary'!$C$5:$C$" + lastRow + ',A' + r + ",'Kaizen Summary'!$W$5:$W$" + lastRow + ')', result: C.roundN(usdS, 2) };
      row.getCell(5).value = { formula: "COUNTIFS('Kaizen Summary'!$C$5:$C$" + lastRow + ',A' + r + ",'Kaizen Summary'!$Y$5:$Y$" + lastRow + ',"Token/Quarterly")', result: qCnt };
      row.getCell(6).value = { formula: "COUNTIFS('Kaizen Summary'!$C$5:$C$" + lastRow + ',A' + r + ",'Kaizen Summary'!$Y$5:$Y$" + lastRow + ',"Token")', result: tCnt };
      row.getCell(7).value = { formula: "COUNTIFS('Kaizen Summary'!$C$5:$C$" + lastRow + ',A' + r + ",'Kaizen Summary'!$Y$5:$Y$" + lastRow + ',"Star")', result: sCnt };
      row.getCell(3).numFmt = '#,##0.00';
      row.getCell(4).numFmt = '#,##0.00';
      row.eachCell(function (c) { c.border = THIN_BORDER; });
    });
    if (puNames.length) {
      var tr = puNames.length + 2;
      var totRow = wsPu.getRow(tr);
      totRow.getCell(1).value = 'TOTAL';
      for (var col = 2; col <= 7; col++) {
        var colL = String.fromCharCode(64 + col);
        totRow.getCell(col).value = { formula: 'SUM(' + colL + '2:' + colL + (tr - 1) + ')', result: col === 2 ? approvedItems.length : undefined };
      }
      totRow.getCell(3).numFmt = '#,##0.00';
      totRow.getCell(4).numFmt = '#,##0.00';
      totRow.eachCell(function (c) { c.fill = SUB_FILL; c.font = { bold: true }; c.border = THIN_BORDER; });
    }
    wsPu.columns = [{ width: 18 }, { width: 16 }, { width: 22 }, { width: 18 }, { width: 16 }, { width: 12 }, { width: 12 }];

    /* 4. Kaizen Rejects sheet */
    var wsRej = wb.addWorksheet('Kaizen Rejects');
    wsRej.addRow(['No', 'PU', 'Employee ID', 'Employee Name', 'Operation Code', 'Style Applies', 'Kaizen Project Name', 'Department', 'Date', 'Rejection Reason', 'Rejected By']);
    wsRej.getRow(1).eachCell(function (c) { c.fill = HEADER_FILL; c.font = HEADER_FONT; c.border = THIN_BORDER; });
    (rejectedItems || []).forEach(function (it, idx) {
      var row = wsRej.addRow([
        idx + 1, it.pu || '', empIdsStr(it), empNamesStr(it), opCodesStr(it),
        stylesStr(it), it.projectName || '', it.department || '', it.kaizenDate || '',
        it.reviewComment || '', it.reviewedBy || ''
      ]);
      row.eachCell(function (c) { c.border = THIN_BORDER; c.alignment = { vertical: 'top', wrapText: true }; });
    });
    wsRej.columns = [{ width: 6 }, { width: 12 }, { width: 14 }, { width: 22 }, { width: 18 }, { width: 24 }, { width: 34 }, { width: 10 }, { width: 12 }, { width: 32 }, { width: 18 }];

    var buf = await wb.xlsx.writeBuffer();
    var fn = (opts.filename || ('Kaizen_Summary_' + C.todayIso())) + '.xlsx';
    downloadBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fn);
  }

  /* ---- Export Single Officer Detail Sheet (.xlsx) ---- */
  async function exportDetailExcel(it, cfg) {
    var C = window.KZCore;
    var m = C.calcMetrics(it, cfg);
    var wb = new ExcelJS.Workbook();
    var ws = wb.addWorksheet('Kaizen Detail');

    ws.getCell('A1').value = 'KAIZEN DETAIL SHEET';
    ws.getCell('A1').font = { name: 'Segoe UI', size: 14, bold: true, color: { argb: 'FF0058A0' } };
    ws.addRow(['Kaizen Project Name', it.projectName || '', 'KP Number', it.kpNo || '(Pending)', 'Production Unit', it.pu || '']);
    ws.addRow(['Employee ID', empIdsStr(it), 'Employee Name', empNamesStr(it), 'Department', it.department || '']);
    ws.addRow(['Type', it.type || '', 'Kaizen Type', it.kaizenType || '', 'Kaizen Date', m.kaizenDate]);
    var vidsB = C.getVideos(it, 'Before').map(function (v) { return v.ref; }).filter(Boolean).join('; ');
    var vidsA = C.getVideos(it, 'After').map(function (v) { return v.ref; }).filter(Boolean).join('; ');
    ws.addRow(['Video Before', vidsB, 'Video After', vidsA, 'Status', it.status || '']);
    ws.addRow([]);

    ws.addRow(['Opn No', 'Operation Code', 'Operation Description', 'Machine Before', 'Machine After', 'SMV', 'Style Applies']);
    ws.lastRow.eachCell(function (c) { c.fill = HEADER_FILL; c.font = HEADER_FONT; });
    (it.operations || []).forEach(function (o) {
      var ma = o.machineAfter === '__OTHER__' ? (o.machineAfterOther || 'Other') : (o.machineAfter || '');
      ws.addRow([o.opnNo || '', o.code || '', o.desc || '', o.machineBefore || '', ma, C.num(o.smv), (o.styles || []).join(', ')]);
    });
    ws.addRow([]);

    ws.addRow(['Problem Statement', it.problemStatement || '']);
    ws.addRow(['Before Kaizen', it.beforeDesc || '']);
    ws.addRow(['After Kaizen', it.afterDesc || '']);
    ws.addRow([]);

    var rImpactStart = ws.rowCount + 1;
    ws.addRow(['Metric', 'Before', 'After', 'Saving / Result']);
    ws.lastRow.eachCell(function (c) { c.fill = HEADER_FILL; c.font = HEADER_FONT; });
    var rSam = rImpactStart + 1;
    ws.addRow(['SAM (min)', m.samBefore, m.samAfter, { formula: 'B' + rSam + '-C' + rSam, result: m.samSaving }]);
    var rOut = rImpactStart + 2;
    ws.addRow(['Output / hr', { formula: 'IF(B' + rSam + '>0,60/B' + rSam + ',0)', result: m.outputBefore }, { formula: 'IF(C' + rSam + '>0,60/C' + rSam + ',0)', result: m.outputAfter }, { formula: 'IF(B' + rSam + '>0,D' + rSam + '/B' + rSam + ',0)', result: m.pctProd }]);
    ws.getCell('D' + rOut).numFmt = '0.0%';
    var rQty = rImpactStart + 3;
    ws.addRow(['Qty 6 Months', m.qty6m, 'SAH Saving (6M)', { formula: '(D' + rSam + '*B' + rQty + ')/60', result: m.sahSaving }]);
    ws.addRow(['Cost Saving 3M (USD)', m.costUsd, 'Counter Check Tier', m.counterCheck]);
    ws.addRow(['Communicate PDN (+5M)', m.commPdnLabel, 'Convert New SAM (+6M)', m.convertSamLabel]);

    var blocks = C.getGsdBlocks(it);
    var hasAce = blocks.some(function (b) { return (b.before && b.before.length) || (b.after && b.after.length); });
    if (hasAce) {
      blocks.forEach(function (blk) {
        if (!(blk.before && blk.before.length) && !(blk.after && blk.after.length)) return;
        var allow = C.num(blk.allowance) || 1;
        var totB = C.calcAceTotal(blk.before, blk.bundlingBefore, allow);
        var totA = C.calcAceTotal(blk.after, blk.bundlingAfter, allow);
        ws.addRow([]);
        ws.addRow(['ACE BEFORE (' + blk.label + ')', '', '', '', 'ACE AFTER (' + blk.label + ')', '', '', '']);
        ws.lastRow.eachCell(function (c) { c.fill = SUB_FILL; c.font = { bold: true }; });
        ws.addRow(['Code', 'Freq', 'Description', 'SAM', 'Code', 'Freq', 'Description', 'SAM']);
        ws.lastRow.eachCell(function (c) { c.fill = HEADER_FILL; c.font = HEADER_FONT; });
        var maxG = Math.max((blk.before || []).length, (blk.after || []).length);
        for (var i = 0; i < maxG; i++) {
          var gb = (blk.before || [])[i] || {};
          var ga = (blk.after || [])[i] || {};
          ws.addRow([gb.code || '', gb.freq || '', gb.desc || '', gb.sam || '', ga.code || '', ga.freq || '', ga.desc || '', ga.sam || '']);
        }
        ws.addRow(['Bundling', '', '', totB.bundling, 'Bundling', '', '', totA.bundling]);
        ws.addRow(['Allowance (×' + allow.toFixed(2) + ')', '', 'Total ACE SAM', totB.totalSam, 'Allowance (×' + allow.toFixed(2) + ')', '', 'Total ACE SAM', totA.totalSam]);
        ws.lastRow.font = { bold: true };
      });
    }

    ws.columns = [{ width: 22 }, { width: 24 }, { width: 32 }, { width: 16 }, { width: 22 }, { width: 16 }, { width: 32 }, { width: 12 }];
    var buf = await wb.xlsx.writeBuffer();
    var fn = (it.kpNo || it.id || 'Kaizen_Detail').replace(/[^A-Za-z0-9._-]/g, '_') + '.xlsx';
    downloadBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fn);
  }

  /* ---- Export PU Pack JSON (for PU Coordinator -> Master handoff) ---- */
  function exportPackJson(items, puLabel) {
    var payload = {
      format: 'ie-tools-kaizen-pack',
      version: 1,
      exportedAt: new Date().toISOString(),
      pu: puLabel || 'ALL',
      items: items
    };
    var fn = 'Kaizen_Pack_' + (puLabel || 'ALL').replace(/\s+/g, '_') + '_' + window.KZCore.todayIso() + '.json';
    downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), fn);
  }

  /* ---- Power BI CSV generator (UTF-8 BOM) ---- */
  function buildPowerBiCsv(items, cfg) {
    var C = window.KZCore;
    var cols = [
      'ID', 'KP_No', 'Status', 'Type', 'PU', 'Department', 'Employee_IDs', 'Employee_Names',
      'Operation_Codes', 'Styles', 'Kaizen_Type', 'Project_Name', 'Kaizen_Date',
      'SAM_Before', 'SAM_After', 'SAM_Saving', 'Qty_6M', 'Pct_Productivity',
      'SAH_Saving_6M', 'Cost_USD', 'Counter_Check', 'Comm_PDN_Date', 'Convert_SAM_Date',
      'PDN_Notified', 'SAM_Converted', 'Approved_By', 'Approved_At'
    ];
    function esc(v) {
      var s = v === null || v === undefined ? '' : String(v);
      return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }
    var lines = [cols.join(',')];
    (items || []).forEach(function (it) {
      var m = C.calcMetrics(it, cfg);
      lines.push([
        it.id, it.kpNo || '', it.status || '', it.type || '', it.pu || '', it.department || '',
        empIdsStr(it).replace(/\n/g, '; '), empNamesStr(it).replace(/\n/g, '; '),
        opCodesStr(it).replace(/\n/g, '; '), stylesStr(it).replace(/\n/g, '; '),
        it.kaizenType || '', it.projectName || '', m.kaizenDate,
        m.samBefore, m.samAfter, m.samSaving, m.qty6m, m.pctProd,
        m.sahSaving, m.costUsd, m.counterCheck, m.commPdnDate, m.convertSamDate,
        it.pdnCommunicated ? 'Y' : 'N', it.samConverted ? 'Y' : 'N',
        it.reviewedBy || '', it.reviewedAt || ''
      ].map(esc).join(','));
    });
    return '\uFEFF' + lines.join('\r\n');
  }

  return {
    exportSummaryExcel: exportSummaryExcel,
    exportDetailExcel: exportDetailExcel,
    exportPackJson: exportPackJson,
    buildPowerBiCsv: buildPowerBiCsv,
    downloadBlob: downloadBlob
  };
})();
