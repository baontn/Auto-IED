/* ============================================================================
 * Kaizen Core Engine (pure JS — runs in both browser and Node.js tests)
 * ============================================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KZCore = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DEFAULT_CONFIG = {
    version: 1,
    tokenMinSah: 35,
    tokenMinProd: 0.10,
    quarterlyMinSah: 90,
    quarterlyMinProd: 0.35,
    vndRate: 26000,
    qtyMonths: 6,
    types: ['Technical', 'Non-technical'],
    kaizenTypes: [
      'Change method',
      'Modify/change machine',
      'Combine OPN',
      'Reduce motion',
      'Template',
      'Change process',
      'Others'
    ],
    departments: ['IED', 'PDN', 'CUT', 'TNC', 'PDC', 'MTN', 'MOULD', 'MEC', 'PRT', 'Tech', 'TSC', 'PRJ', 'GMT'],
    nonProdDepts: ['MTN', 'PRJ', 'IED', 'TSC', 'MEC', 'GMT', 'Tech', 'PDN Tech'],
    defaultPUs: ['PU0', 'PU1', 'PU2 Sport', 'PU2 Intimate', 'PU3', 'PU5', 'PT1'],
    defaultMachines: ['1SLM', '1SLC', '1SLA', '1SGM', '2SLM', '1ZZH', '1ZZM', '3ZZH', '3ZZM', 'TZZM', '2OLM', '3OLM', '4OLM', '1CSM', '2CSM', '3CSM', 'BT1M', 'BTSM', 'BTCM', 'AMS', 'USFM', 'USCM', 'CHPM', 'SFAM', 'SFHM', 'Manual']
  };

  /* ---- IEES / ACE Standard Motion Code Library (Default TMU + Distance Table) ---- */
  var ACE_CODE_LIB = [
    // 1. Obtain & Match part or parts
    { no: 1, group: 'Obtain & Match', code: 'OM2H', desc: 'Obtain 2 parts with 1 hand and Match them with 2 Hands', descVi: 'Lấy 2 mảnh BTP bằng 1 tay và sắp bằng 2 tay', tmu: 72, dist: { 5: 63, 15: 68, 30: 72, 45: 76, 80: 81 }, action: 'GPGPG' },
    { no: 1, group: 'Obtain & Match', code: 'OM2S', desc: 'Obtain and Match parts by Sequence (2 hands)', descVi: 'Lấy lần lượt từng mảnh BTP và sắp bằng 2 tay', tmu: 106, dist: { 5: 74, 15: 94, 30: 106, 45: 110, 80: 115 }, action: 'GPGPGG' },
    { no: 1, group: 'Obtain & Match', code: 'OM2T', desc: 'Obtain and Match parts by Together (2 hands)', descVi: 'Lấy và sắp 2 mảnh BTP cùng lúc bằng 2 tay', tmu: 77, dist: { 5: 68, 15: 73, 30: 77, 45: 81, 80: 86 }, action: 'GGPGG' },
    { no: 1, group: 'Obtain & Match', code: 'OMOT', desc: 'Position to presser-foot', descVi: 'Đặt vào chân vịt', tmu: 39, dist: { 5: 30, 15: 35, 30: 39, 45: 45, 80: 50 }, action: 'PF' },
    { no: 1, group: 'Obtain & Match', code: 'OMP1', desc: 'Obtain and match 1 part with 1 hand (difficult)', descVi: 'Lấy và sắp 1 mảnh BTP bằng 1 tay (khó)', tmu: 59, dist: { 5: 50, 15: 55, 30: 59, 45: 63, 80: 68 }, action: 'GPG' },
    { no: 1, group: 'Obtain & Match', code: 'OMP2', desc: 'Obtain and match 1 part with 2 hands', descVi: 'Lấy và sắp 1 mảnh BTP bằng 2 tay', tmu: 70, dist: { 5: 61, 15: 66, 30: 70, 45: 74, 80: 79 }, action: 'GPGPG' },
    { no: 1, group: 'Obtain & Match', code: 'OMPE', desc: 'Obtain and match 1 part with 1 hand (simple)', descVi: 'Lấy và sắp 1 mảnh BTP bằng 1 tay (dễ)', tmu: 50, dist: { 5: 43, 15: 46, 30: 50, 45: 54, 80: 59 }, action: 'GPG' },
    // 2. Aligning & Adjusting
    { no: 2, group: 'Aligning & Adjusting', code: 'AA2P', desc: 'Align and Adjust 2 parts together (2 hands)', descVi: 'Sắp và điều chỉnh mép 2 mảnh BTP cùng lúc (2 tay)', tmu: 60, dist: { 5: 51, 15: 56, 30: 60, 45: 64, 80: 69 }, action: 'GGPG' },
    { no: 2, group: 'Aligning & Adjusting', code: 'AAPT', desc: 'Align and Adjust top piece', descVi: 'Sắp và điều chỉnh mép của mảnh BTP ở trên', tmu: 44, dist: { 5: 35, 15: 40, 30: 44, 45: 48, 80: 53 }, action: 'GPG' },
    { no: 2, group: 'Aligning & Adjusting', code: 'AASH', desc: 'Adjust a part to change direction - without presser-foot control', descVi: 'Điều chỉnh hướng BTP - không điều chỉnh chân vịt', tmu: 24, dist: { 5: 18, 15: 21, 30: 24, 45: 28, 80: 32 }, action: 'GP' },
    { no: 2, group: 'Aligning & Adjusting', code: 'AASF', desc: 'Adjust a part to change direction - with presser-foot control', descVi: 'Điều chỉnh hướng BTP - có điều chỉnh chân vịt', tmu: 33, dist: { 5: 28, 15: 30, 30: 33, 45: 37, 80: 41 }, action: 'GPF' },
    // 3. Dispose (get + put)
    { no: 3, group: 'Dispose', code: 'DP1H', desc: 'Disposing part with 1 hand', descVi: 'Chuyển BTP bằng 1 tay', tmu: 24, dist: { 5: 18, 15: 21, 30: 24, 45: 28, 80: 32 }, action: 'GP' },
    { no: 3, group: 'Dispose', code: 'DP2H', desc: 'Asiding part with 2 hands', descVi: 'Chuyển BTP bằng 2 tay', tmu: 43, dist: { 5: 34, 15: 39, 30: 43, 45: 47, 80: 52 }, action: 'GGP' },
    { no: 3, group: 'Dispose', code: 'DPSH', desc: 'Disposing part sliding', descVi: 'Gạt BTP sang 1 bên', tmu: 24, dist: { 5: 18, 15: 21, 30: 24, 45: 28, 80: 32 }, action: 'GP' },
    // 4. Forming Shapes
    { no: 4, group: 'Forming Shapes', code: 'FSLD', desc: 'Forming shape by single folding', descVi: 'Gập đôi BTP', tmu: 44, dist: { 5: 35, 15: 40, 30: 44, 45: 48, 80: 53 }, action: 'GPG' },
    { no: 4, group: 'Forming Shapes', code: 'FSNF', desc: 'Unfold piece', descVi: 'Mở gập BTP', tmu: 25, dist: { 5: 18, 15: 21, 30: 25, 45: 29, 80: 33 }, action: 'GP' },
    { no: 4, group: 'Forming Shapes', code: 'FSRS', desc: 'Creasing shape by weight motions', descVi: 'Vuốt đường gập của BTP bằng lực nhấn nhẹ', tmu: 29, dist: { 5: 22, 15: 25, 30: 29, 45: 33, 80: 38 }, action: 'G,GW,P,PW' },
    { no: 4, group: 'Forming Shapes', code: 'FSUS', desc: 'Unfold seams', descVi: 'Banh đường sườn trước khi may', tmu: 28, dist: { 5: 21, 15: 24, 30: 28, 45: 32, 80: 37 }, action: 'GG' },
    // 5. Trimming & Tool Use
    { no: 5, group: 'Trimming & Tool Use', code: 'TTUT', desc: 'Trimming tool-scissors, obtain, position, cut & dispose', descVi: 'Sử dụng kéo: Lấy kéo, đặt vị trí, cắt và để lại chỗ cũ', tmu: 51, dist: { 5: 42, 15: 47, 30: 51, 45: 55, 80: 60 }, action: 'GPPP' },
    { no: 5, group: 'Trimming & Tool Use', code: 'TTAT', desc: 'Trimming - additional cut', descVi: 'Cắt thêm (kéo bấm đã cầm sẵn trong tay)', tmu: 25, dist: { 5: 16, 15: 21, 30: 25, 45: 30, 80: 36 }, action: 'PP' },
    { no: 5, group: 'Trimming & Tool Use', code: 'TTCH', desc: 'Trimming a piece using chain-part', descVi: 'Cắt từng mảnh từ một chuỗi BTP', tmu: 51, dist: { 5: 44, 15: 47, 30: 51, 45: 55, 80: 60 }, action: 'GPPP' },
    { no: 5, group: 'Trimming & Tool Use', code: 'TTLD', desc: 'Trimming with a blade from a fixed location', descVi: 'Cắt bằng dao tại 1 vị trí cố định', tmu: 33, dist: { 5: 24, 15: 29, 30: 33, 45: 39, 80: 44 }, action: 'GP' },
    // 6. Handling Machine
    { no: 6, group: 'Handling Machine', code: 'MH1A', desc: 'Sew to Hold - approximately 1 cm', descVi: 'May để giữ - khoảng 1cm', tmu: 18, action: 'FF' },
    { no: 6, group: 'Handling Machine', code: 'MHTB', desc: 'Machine handling - manual backtack to begin stitching', descVi: 'Thao tác máy - lại mũi bằng tay đầu đường may', tmu: 33, action: 'GPPPG' },
    { no: 6, group: 'Handling Machine', code: 'MHTE', desc: 'Machine handling - manual backtack to end stitching', descVi: 'Thao tác máy - lại mũi bằng tay cuối đường may', tmu: 37, action: 'G,P,PT,P,P,G' },
    { no: 6, group: 'Handling Machine', code: 'MHWW', desc: 'Machine handling - hand wheel for needle rotation', descVi: 'Thao tác máy - Quay tay nâng kim', tmu: 45, action: 'GPGPG' },
    { no: 6, group: 'Handling Machine', code: 'MHTK', desc: 'Machine backtack by knuckle', descVi: 'Lại mũi bằng cách ấn ngón tay', tmu: 15 },
    { no: 6, group: 'Handling Machine', code: 'MHFC', desc: 'Machine backtack/cutting by foot motion', descVi: 'Lại mũi / cắt chỉ bằng chân', tmu: 9 },
    { no: 6, group: 'Handling Machine', code: 'MHMC', desc: 'Machine cutting - automatic', descVi: 'Cắt tự động bằng thao tác chân', tmu: 3 },
    { no: 6, group: 'Handling Machine', code: 'MHSC', desc: 'Machine cutting - Suction (HAND PUSH)', descVi: 'Cắt (đưa BTP vòng vào máy để cắt - máy vắt sổ)', tmu: 11 },
    // 7. Get or Put Data (default TMU = 30cm)
    { no: 7, group: 'Get or Put Data', code: 'GA', desc: 'Get part contact (lay hand on surface)', descVi: 'Đặt tay lên mặt trên của BTP', tmu: 9, dist: { 5: 3, 15: 6, 30: 9, 45: 13, 80: 17 } },
    { no: 7, group: 'Get or Put Data', code: 'GB', desc: 'Get with 1 hand', descVi: 'Lấy bằng 1 tay', tmu: 14, dist: { 5: 7, 15: 10, 30: 14, 45: 18, 80: 23 } },
    { no: 7, group: 'Get or Put Data', code: 'GC', desc: 'Get part fingers movement', descVi: 'Lấy BTP bằng ngón tay', tmu: 23, dist: { 5: 14, 15: 19, 30: 23, 45: 27, 80: 32 } },
    { no: 7, group: 'Get or Put Data', code: 'PA', desc: 'Put part approximate', descVi: 'Đặt BTP (không cần vị trí chính xác hoàn toàn)', tmu: 11, dist: { 5: 3, 15: 6, 30: 11, 45: 15, 80: 20 } },
    { no: 7, group: 'Get or Put Data', code: 'PB', desc: 'Put part 1 correction', descVi: 'Đặt BTP điều chỉnh tại 1 điểm', tmu: 19, dist: { 5: 10, 15: 15, 30: 19, 45: 24, 80: 30 } },
    { no: 7, group: 'Get or Put Data', code: 'PC', desc: 'Put part 2 corrections', descVi: 'Đặt BTP điều chỉnh tại 2 điểm', tmu: 30, dist: { 5: 21, 15: 26, 30: 30, 45: 36, 80: 41 } },
    // 8. Additional MTM elements
    { no: 8, group: 'Additional MTM', code: 'A', desc: 'Apply pressure', descVi: 'Ấn lực', tmu: 14 },
    { no: 8, group: 'Additional MTM', code: 'AB', desc: 'Arise from bending', descVi: 'Đứng dậy sau khi cúi', tmu: 32 },
    { no: 8, group: 'Additional MTM', code: 'B', desc: 'Bend (and rise)', descVi: 'Cúi xuống và đứng dậy', tmu: 61 },
    { no: 8, group: 'Additional MTM', code: 'BD', desc: 'Bend down', descVi: 'Cúi xuống', tmu: 29 },
    { no: 8, group: 'Additional MTM', code: 'C', desc: 'Crank', descVi: 'Quay tay', tmu: 15 },
    { no: 8, group: 'Additional MTM', code: 'E', desc: 'Eye action (simple binary checks)', descVi: 'Kiểm tra bằng mắt', tmu: 7 },
    { no: 8, group: 'Additional MTM', code: 'F', desc: 'Foot or short leg motion', descVi: 'Thao tác chân / bàn đạp', tmu: 9 },
    { no: 8, group: 'Additional MTM', code: 'P', desc: 'Pace or step to move body', descVi: 'Bước di chuyển', tmu: 18 },
    { no: 8, group: 'Additional MTM', code: 'R', desc: 'Regrasp', descVi: 'Cầm nắm lại', tmu: 6 },
    { no: 8, group: 'Additional MTM', code: 'SIT', desc: 'Sit', descVi: 'Ngồi xuống', tmu: 35 },
    { no: 8, group: 'Additional MTM', code: 'STD', desc: 'Stand', descVi: 'Đứng lên', tmu: 44 },
    // 9. Clerical Data
    { no: 9, group: 'Clerical Data', code: 'WW', desc: 'Write a word', descVi: 'Viết 1 từ', tmu: 85 },
    { no: 9, group: 'Clerical Data', code: 'WL', desc: 'Write a letter', descVi: 'Viết 1 chữ cái', tmu: 25 },
    { no: 9, group: 'Clerical Data', code: 'WD', desc: 'Write data', descVi: 'Ghi dữ liệu', tmu: 17 },
    { no: 9, group: 'Clerical Data', code: 'WP', desc: 'Write punctuation (write a symbol)', descVi: 'Viết dấu câu / ký hiệu', tmu: 10 },
    { no: 9, group: 'Clerical Data', code: 'RW', desc: 'Read a word', descVi: 'Đọc 1 từ', tmu: 5 }
  ];

  var ACE_CODE_MAP = {};
  ACE_CODE_LIB.forEach(function (entry) { ACE_CODE_MAP[entry.code.toUpperCase()] = entry; });

  function lookupAceCode(rawCode) {
    var s = cleanStr(rawCode).toUpperCase();
    if (!s) return null;
    if (ACE_CODE_MAP[s]) return ACE_CODE_MAP[s];
    // Support distance-suffixed codes like GB15, AAPT15, OM2H45
    var m = s.match(/^([A-Z0-9]+?)(5|15|30|45|80)$/);
    if (m && ACE_CODE_MAP[m[1]]) {
      var base = ACE_CODE_MAP[m[1]];
      var dVal = base.dist && base.dist[Number(m[2])];
      if (dVal !== undefined) {
        return Object.assign({}, base, { code: s, tmu: dVal });
      }
    }
    return null;
  }

  /* ---- Machine Allowance Table (Book 1 standard multipliers) ---- */
  var MACHINE_ALLOWANCE = {
    '1ZZH': 1.18, '1ZZL': 1.18, '1ZZC': 1.18, '1ZZM': 1.18, '1ZZF': 1.18,
    'TZZM': 1.25, '3ZZH': 1.18, '3ZZM': 1.18,
    'BTSM': 1.15, 'BSTM': 1.15, 'BT2M': 1.18, 'BT1M': 1.18, 'BTCM': 1.18, 'AMS': 1.18,
    '1CSM': 1.17, '2CSM': 1.17, '2CSC': 1.17, '3CSM': 1.17,
    '2OLM': 1.15, '3OLM': 1.15, '3OLB': 1.15, '3OLE': 1.15, '4OLM': 1.15, '4OLB': 1.15,
    '2OL': 1.15, '3OL': 1.15, '4OL': 1.15,
    'SNLB': 1.18, 'AOCM': 1.17, '1SGM': 1.18, '1SLM': 1.18, '1SLC': 1.18, '1SLA': 1.18, '2SLM': 1.23,
    'CRKM': 1.15, 'CTCM': 1.15, 'SFAM': 1.15, 'SFHM': 1.15, 'RDRM': 1.15, 'RDHM': 1.15, 'SFSM': 1.15,
    'USCM': 1.17, 'PFMC': 1.15, 'USFM': 1.17, 'CHSG': 1.15, 'HMCM': 1.15, 'CHPM': 1.17,
    'SAIB': 1.15, 'SAIW': 1.15, 'SCTM': 1.15,
    'MANUAL': 1.17, 'MAN': 1.17, 'MNHD': 1.17,
    'BKMC': 1.17, 'COCT': 1.17, 'CSKM': 1.17, 'CFSM': 1.17, 'PPMC': 1.17, 'CLCM': 1.17,
    'BTPC': 1.15, 'DECT': 1.15, 'SDEC': 1.15, 'MKPT': 1.15, 'HSMC': 1.15, 'RLFM': 1.15,
    'SPMC': 1.15, 'SPMC-1': 1.15, 'TFLM': 1.15, 'WDMC': 1.15, 'EMBM': 1.15,
    'MMDM': 1.18, 'GFIR': 1.17, 'GHGM': 1.15
  };

  function getMachineAllowance(machineCode) {
    var k = cleanStr(machineCode).toUpperCase();
    if (!k) return { factor: 1, matched: false, code: '' };
    if (MACHINE_ALLOWANCE[k]) return { factor: MACHINE_ALLOWANCE[k], matched: true, code: k };
    // Try stripping spaces or matching prefix like "Manual ..."
    if (k.indexOf('MANUAL') === 0) return { factor: 1.17, matched: true, code: 'MANUAL' };
    var firstTok = k.split(/[\s\/(]+/)[0];
    if (MACHINE_ALLOWANCE[firstTok]) return { factor: MACHINE_ALLOWANCE[firstTok], matched: true, code: firstTok };
    return { factor: 1, matched: false, code: k };
  }

  function calcAceTotal(rows, bundlingMin, allowanceFactor) {
    var rawSam = sumGsdSam(rows);
    var bundling = num(bundlingMin);
    var allow = num(allowanceFactor);
    if (!allow || allow <= 0) allow = 1;
    var subtotal = roundN(rawSam + bundling, 4);
    var totalSam = roundN(subtotal * allow, 4);
    return { rawSam: rawSam, bundling: roundN(bundling, 4), subtotal: subtotal, allowance: allow, totalSam: totalSam };
  }

  var MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function pad(n, len) {
    var s = String(n);
    len = len || 2;
    while (s.length < len) s = '0' + s;
    return s;
  }

  function cleanStr(v) {
    return v === null || v === undefined ? '' : String(v).trim();
  }

  function num(v) {
    if (v === null || v === undefined || v === '') return 0;
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var s = String(v).trim().replace(/,/g, '').replace(/\$/g, '').replace(/%/g, '');
    if (!s) return 0;
    var n = Number(s);
    return isFinite(n) ? n : 0;
  }

  function roundN(v, d) {
    var p = Math.pow(10, d || 2);
    return Math.round((Number(v) || 0) * p) / p;
  }

  /* ---- Timezone-safe ISO date helpers (avoids UTC+7 Excel Date off-by-1) ---- */
  function toIsoDate(v) {
    if (!v) return '';
    if (v instanceof Date && !isNaN(v.getTime())) {
      var fixed = new Date(v.getTime() + 12 * 3600000);
      return fixed.getUTCFullYear() + '-' + pad(fixed.getUTCMonth() + 1) + '-' + pad(fixed.getUTCDate());
    }
    if (typeof v === 'number' && isFinite(v) && v > 20000 && v < 80000) {
      var dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000);
      return dt.getUTCFullYear() + '-' + pad(dt.getUTCMonth() + 1) + '-' + pad(dt.getUTCDate());
    }
    var s = cleanStr(v);
    if (!s) return '';
    var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return m[1] + '-' + pad(m[2]) + '-' + pad(m[3]);
    m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (m) {
      var a = Number(m[1]), b = Number(m[2]), y = Number(m[3]);
      // Excel US M/D/YYYY vs D/M/YYYY heuristic
      var mo = a <= 12 && b > 12 ? a : (b <= 12 && a > 12 ? b : a);
      var dy = a <= 12 && b > 12 ? b : (b <= 12 && a > 12 ? a : b);
      if (mo >= 1 && mo <= 12 && dy >= 1 && dy <= 31) return y + '-' + pad(mo) + '-' + pad(dy);
    }
    var p = Date.parse(s);
    if (!isNaN(p)) {
      var d2 = new Date(p + 12 * 3600000);
      return d2.getUTCFullYear() + '-' + pad(d2.getUTCMonth() + 1) + '-' + pad(d2.getUTCDate());
    }
    return '';
  }

  function todayIso() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function addMonthsIso(iso, months) {
    if (!iso) return '';
    var m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return '';
    var y = Number(m[1]), mo = Number(m[2]) - 1, dy = Number(m[3]);
    var targetMonth = mo + months;
    var ny = y + Math.floor(targetMonth / 12);
    var nmo = ((targetMonth % 12) + 12) % 12;
    var maxDay = new Date(Date.UTC(ny, nmo + 1, 0)).getUTCDate();
    var ndy = Math.min(dy, maxDay);
    return ny + '-' + pad(nmo + 1) + '-' + pad(ndy);
  }

  function fmtMmmYy(iso) {
    if (!iso) return '';
    var m = String(iso).match(/^(\d{4})-(\d{2})/);
    if (!m) return '';
    var mo = Number(m[2]) - 1;
    if (mo < 0 || mo > 11) return '';
    return MONTHS_EN[mo] + '-' + m[1].slice(2);
  }

  function fmtDisplayDate(iso) {
    if (!iso) return '';
    var m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? (m[3] + '/' + m[2] + '/' + m[1]) : iso;
  }

  function isoQuarter(iso) {
    if (!iso) return '';
    var m = String(iso).match(/^(\d{4})-(\d{2})/);
    if (!m) return '';
    var q = Math.floor((Number(m[2]) - 1) / 3) + 1;
    return m[1] + '-Q' + q;
  }

  /* ---- Canonical PU & Type normalization ---- */
  function normPU(raw, validList) {
    var s = cleanStr(raw);
    if (!s) return '';
    var up = s.toUpperCase().replace(/\s+/g, ' ');
    if (/^PU\s*2[\s_]*SP/i.test(up)) return 'PU2 Sport';
    if (/^PU\s*2[\s_]*INT/i.test(up)) return 'PU2 Intimate';
    var m = up.match(/^(PU|PT)\s*(\d+)$/);
    if (m) return m[1] + m[2];
    if (validList && validList.length) {
      for (var i = 0; i < validList.length; i++) {
        if (validList[i].toUpperCase() === up) return validList[i];
      }
    }
    return s;
  }

  function normType(raw) {
    var s = cleanStr(raw).toLowerCase();
    if (!s) return 'Technical';
    if (s.indexOf('non') >= 0) return 'Non-technical';
    if (s.indexOf('tech') >= 0) return 'Technical';
    return 'Technical';
  }

  function normKaizenType(raw) {
    var s = cleanStr(raw);
    if (!s) return 'Change method';
    var low = s.toLowerCase();
    for (var i = 0; i < DEFAULT_CONFIG.kaizenTypes.length; i++) {
      if (DEFAULT_CONFIG.kaizenTypes[i].toLowerCase() === low) return DEFAULT_CONFIG.kaizenTypes[i];
    }
    if (low.indexOf('combine') >= 0) return 'Combine OPN';
    if (low.indexOf('machine') >= 0 || low.indexOf('modify') >= 0) return 'Modify/change machine';
    if (low.indexOf('method') >= 0) return 'Change method';
    if (low.indexOf('process') >= 0) return 'Change process';
    if (low.indexOf('motion') >= 0) return 'Reduce motion';
    if (low.indexOf('template') >= 0 || low.indexOf('jig') >= 0) return 'Template';
    return 'Others';
  }

  function normOpCode(code) {
    return cleanStr(code).toUpperCase().replace(/\s+/g, '');
  }

  /* ---- Linemapping.xlsx parser (matches Layout Check / Supervisor Dashboard) ---- */
  function parseLineMap(aoa) {
    var pus = [];
    var seen = {};
    var lineToPu = {};
    if (!aoa || !aoa.length) return { pus: DEFAULT_CONFIG.defaultPUs.slice(), lineToPu: lineToPu };
    var hdrRow = -1, cLine = -1, cPu = -1;
    for (var r = 0; r < Math.min(aoa.length, 10); r++) {
      var row = aoa[r] || [];
      for (var c = 0; c < row.length; c++) {
        var h = cleanStr(row[c]).toLowerCase();
        if (h === 'line' || h === 'chuyền') cLine = c;
        if (h === 'pu' || h === 'production unit' || h === 'unit') cPu = c;
      }
      if (cPu >= 0) { hdrRow = r; break; }
    }
    if (hdrRow < 0) return { pus: DEFAULT_CONFIG.defaultPUs.slice(), lineToPu: lineToPu };
    for (var r2 = hdrRow + 1; r2 < aoa.length; r2++) {
      var row2 = aoa[r2] || [];
      var pu = normPU(row2[cPu]);
      var ln = cLine >= 0 ? cleanStr(row2[cLine]).toUpperCase() : '';
      if (pu && !seen[pu]) { seen[pu] = true; pus.push(pu); }
      if (ln && pu) lineToPu[ln] = pu;
    }
    if (!pus.length) pus = DEFAULT_CONFIG.defaultPUs.slice();
    pus.sort();
    return { pus: pus, lineToPu: lineToPu };
  }

  /* ---- GSD Motion Table Paste Parser ---- */
  function parseGsdPaste(text) {
    var lines = String(text || '').split(/\r?\n/);
    var rows = [];
    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i];
      if (!raw || !raw.trim()) continue;
      var cols = raw.split('\t');
      if (cols.length < 2) {
        rows.push({ code: '-', freq: 1, desc: raw.trim(), tmu: 0, sam: 0 });
        continue;
      }
      var code = cleanStr(cols[0]) || '-';
      var freq = num(cols[1]);
      var desc = '';
      var tmu = 0;
      var sam = 0;
      // Handle both 5-col (Code, Freq, Desc, TMU, SAM) and 7-col Excel sheet format
      if (cols.length >= 5) {
        // Find numeric TMU and SAM columns near the end
        var nums = [];
        for (var j = 2; j < cols.length; j++) {
          var v = cleanStr(cols[j]);
          if (v !== '' && !isNaN(Number(v.replace(/,/g, '')))) {
            nums.push({ idx: j, val: Number(v.replace(/,/g, '')) });
          } else if (v) {
            desc = desc ? (desc + ' ' + v) : v;
          }
        }
        if (nums.length >= 2) {
          tmu = nums[0].val;
          sam = nums[1].val;
        } else if (nums.length === 1) {
          if (nums[0].val > 5) { tmu = nums[0].val; sam = roundN(tmu * 0.0005, 4); }
          else { sam = nums[0].val; tmu = roundN(sam / 0.0005, 2); }
        }
      } else {
        desc = cleanStr(cols[2]);
        sam = num(cols[3]);
      }
      var fq = freq || 1;
      var uTmu = fq > 0 ? roundN(tmu / fq, 3) : roundN(tmu, 3);
      rows.push({ code: code, freq: fq, desc: desc, unitTmu: uTmu, tmu: roundN(tmu, 3), sam: roundN(sam, 4) });
    }
    return rows;
  }

  function sumGsdSam(rows) {
    var total = 0;
    if (!rows || !rows.length) return 0;
    for (var i = 0; i < rows.length; i++) total += num(rows[i].sam);
    return roundN(total, 4);
  }

  /* ---- Git-style LCS Diff for GSD Before vs After ---- */
  function diffGsdRows(beforeRows, afterRows) {
    var a = beforeRows || [];
    var b = afterRows || [];
    var m = a.length, n = b.length;

    function exactKey(r) {
      return cleanStr(r.code).toUpperCase() + '|' + num(r.freq) + '|' + cleanStr(r.desc).toLowerCase() + '|' + roundN(num(r.sam), 4);
    }
    function codeKey(r) {
      var c = cleanStr(r.code).toUpperCase();
      return (c && c !== '-') ? c : ('D:' + cleanStr(r.desc).toLowerCase().slice(0, 28));
    }

    // Build LCS DP table on exactKey
    var dp = [];
    for (var i = 0; i <= m; i++) {
      dp[i] = new Array(n + 1).fill(0);
    }
    for (var i2 = m - 1; i2 >= 0; i2--) {
      for (var j2 = n - 1; j2 >= 0; j2--) {
        if (exactKey(a[i2]) === exactKey(b[j2])) dp[i2][j2] = dp[i2 + 1][j2 + 1] + 1;
        else dp[i2][j2] = Math.max(dp[i2 + 1][j2], dp[i2][j2 + 1]);
      }
    }

    // Walk LCS to get raw ops
    var raw = [];
    var x = 0, y = 0;
    while (x < m && y < n) {
      if (exactKey(a[x]) === exactKey(b[y])) {
        raw.push({ kind: 'SAME', left: a[x], right: b[y] });
        x++; y++;
      } else if (dp[x + 1][y] >= dp[x][y + 1]) {
        raw.push({ kind: 'DEL', left: a[x], right: null });
        x++;
      } else {
        raw.push({ kind: 'ADD', left: null, right: b[y] });
        y++;
      }
    }
    while (x < m) { raw.push({ kind: 'DEL', left: a[x++], right: null }); }
    while (y < n) { raw.push({ kind: 'ADD', left: null, right: b[y++] }); }

    // Pair adjacent DEL + ADD blocks into side-by-side rows (marking same-code edits as MOD)
    var aligned = [];
    var stats = { same: 0, removed: 0, added: 0, modified: 0, samDelta: roundN(sumGsdSam(b) - sumGsdSam(a), 4) };
    var idx = 0;
    while (idx < raw.length) {
      if (raw[idx].kind === 'SAME') {
        aligned.push(raw[idx]);
        stats.same++;
        idx++;
        continue;
      }
      var dels = [], adds = [];
      while (idx < raw.length && raw[idx].kind !== 'SAME') {
        if (raw[idx].kind === 'DEL') dels.push(raw[idx].left);
        else adds.push(raw[idx].right);
        idx++;
      }
      var usedAdd = {};
      var pairedDels = {};
      // First pass: match DEL & ADD with identical GSD code -> MODIFIED
      for (var di = 0; di < dels.length; di++) {
        var dk = codeKey(dels[di]);
        for (var ai = 0; ai < adds.length; ai++) {
          if (usedAdd[ai]) continue;
          if (codeKey(adds[ai]) === dk) {
            usedAdd[ai] = true;
            pairedDels[di] = true;
            aligned.push({ kind: 'MOD', left: dels[di], right: adds[ai] });
            stats.modified++;
            break;
          }
        }
      }
      // Remaining pure removals & additions side-by-side
      var remDels = dels.filter(function (_, i) { return !pairedDels[i]; });
      var remAdds = adds.filter(function (_, i) { return !usedAdd[i]; });
      var maxRem = Math.max(remDels.length, remAdds.length);
      for (var k = 0; k < maxRem; k++) {
        var L = remDels[k] || null;
        var R = remAdds[k] || null;
        if (L && R) {
          aligned.push({ kind: 'DEL_ADD', left: L, right: R });
          stats.removed++; stats.added++;
        } else if (L) {
          aligned.push({ kind: 'DEL', left: L, right: null });
          stats.removed++;
        } else {
          aligned.push({ kind: 'ADD', left: null, right: R });
          stats.added++;
        }
      }
    }
    return { rows: aligned, stats: stats };
  }

  /* ---- 6-Month Impact & Policy Criteria Calculation ---- */
  function calcMetrics(item, cfg) {
    var c = Object.assign({}, DEFAULT_CONFIG, cfg || {});
    var ops = item.operations || [];
    var opsSmvSum = 0;
    for (var i = 0; i < ops.length; i++) opsSmvSum += num(ops[i].smv);

    var gsdBeforeSum = 0;
    var gsdAfterSum = 0;
    var blocks = getGsdBlocks(item);
    blocks.forEach(function (blk) {
      var allow = num(blk.allowance) || 1;
      gsdBeforeSum += calcAceTotal(blk.before, blk.bundlingBefore, allow).totalSam;
      gsdAfterSum += calcAceTotal(blk.after, blk.bundlingAfter, allow).totalSam;
    });
    gsdBeforeSum = roundN(gsdBeforeSum, 4);
    gsdAfterSum = roundN(gsdAfterSum, 4);

    var samBefore = item.samBefore !== null && item.samBefore !== undefined && item.samBefore !== ''
      ? num(item.samBefore)
      : (opsSmvSum > 0 ? roundN(opsSmvSum, 4) : gsdBeforeSum);

    var samAfter = item.samAfter !== null && item.samAfter !== undefined && item.samAfter !== ''
      ? num(item.samAfter)
      : gsdAfterSum;

    var samSaving = roundN(samBefore - samAfter, 4);
    var outputBefore = samBefore > 0 ? roundN(60 / samBefore, 2) : 0;
    var outputAfter = samAfter > 0 ? roundN(60 / samAfter, 2) : 0;
    var pctProd = samBefore > 0 ? roundN(samSaving / samBefore, 4) : 0;
    var qty6m = Math.max(0, Math.round(num(item.qty6m)));
    var sahSaving = samSaving > 0 && qty6m > 0 ? roundN((samSaving * qty6m) / 60, 2) : (num(item.sahSavingOverride) || 0);
    var costUsd = roundN(num(item.costUsd), 2);
    var costVnd = Math.round(costUsd * num(c.vndRate));

    // Counter check (matches Excel formula in Kaizen_List_2026)
    var remarks = cleanStr(item.remarks);
    var counterCheck = 'Star';
    if (/6s/i.test(remarks)) {
      counterCheck = '6S';
    } else if (pctProd >= num(c.quarterlyMinProd) && sahSaving >= num(c.quarterlyMinSah)) {
      counterCheck = 'Token/Quarterly';
    } else if (pctProd >= num(c.tokenMinProd) && sahSaving >= num(c.tokenMinSah)) {
      counterCheck = 'Token';
    }

    var kDate = toIsoDate(item.kaizenDate) || todayIso();
    var commPdnDate = addMonthsIso(kDate, 5);
    var convertSamDate = addMonthsIso(kDate, 6);
    var actualApplyDate = addMonthsIso(kDate, 12);

    return {
      samBefore: roundN(samBefore, 4),
      samAfter: roundN(samAfter, 4),
      samSaving: samSaving,
      outputBefore: outputBefore,
      outputAfter: outputAfter,
      pctProd: pctProd,
      qty6m: qty6m,
      sahSaving: sahSaving,
      costUsd: costUsd,
      costVnd: costVnd,
      counterCheck: counterCheck,
      kaizenDate: kDate,
      commPdnDate: commPdnDate,
      commPdnLabel: fmtMmmYy(commPdnDate),
      convertSamDate: convertSamDate,
      convertSamLabel: fmtMmmYy(convertSamDate),
      actualApplyDate: actualApplyDate
    };
  }

  /* ---- Levenshtein distance for fuzzy operation code matching ---- */
  function levenshtein(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    var v0 = [], v1 = [];
    for (var i = 0; i <= b.length; i++) v0[i] = i;
    for (var i2 = 0; i2 < a.length; i2++) {
      v1[0] = i2 + 1;
      for (var j = 0; j < b.length; j++) {
        var cost = a[i2] === b[j] ? 0 : 1;
        v1[j + 1] = Math.min(v1[j] + 1, v0[j + 1] + 1, v0[j] + cost);
      }
      var tmp = v0; v0 = v1; v1 = tmp;
    }
    return v0[b.length];
  }

  /* ---- Duplicate Operation Code Checker (History + Current Items) ---- */
  function checkDuplicateCodes(opCodes, currentId, allItems, historyCodes) {
    var codes = [];
    var seenIn = {};
    (opCodes || []).forEach(function (c) {
      var nc = normOpCode(c);
      if (nc && nc.length >= 4 && !seenIn[nc]) { seenIn[nc] = true; codes.push(nc); }
    });
    if (!codes.length) return [];

    var hits = [];
    var seenHit = {};

    function addHit(key, obj) {
      if (seenHit[key]) return;
      seenHit[key] = true;
      hits.push(obj);
    }

    // 1. Check current system items (excluding self, drafts & rejected)
    (allItems || []).forEach(function (it) {
      if (!it || it.id === currentId || it.status === 'REJECTED' || it.status === 'DRAFT') return;
      var itCodes = (it.operations || []).map(function (o) { return normOpCode(o.code); }).filter(Boolean);
      codes.forEach(function (c) {
        itCodes.forEach(function (ic) {
          if (ic === c) {
            addHit('C|' + it.id + '|' + c, {
              source: 'CURRENT',
              matchType: 'EXACT',
              queryCode: c,
              matchedCode: ic,
              kpNo: it.kpNo || '(Pending)',
              period: fmtMmmYy(it.kaizenDate) || it.kaizenDate || '',
              projectName: it.projectName || '',
              pu: it.pu || '',
              status: it.status
            });
          } else if (ic.length >= 6 && c.length >= 6 && (ic.indexOf(c) >= 0 || c.indexOf(ic) >= 0)) {
            addHit('C|' + it.id + '|' + c, {
              source: 'CURRENT',
              matchType: 'PARTIAL',
              queryCode: c,
              matchedCode: ic,
              kpNo: it.kpNo || '(Pending)',
              period: fmtMmmYy(it.kaizenDate) || it.kaizenDate || '',
              projectName: it.projectName || '',
              pu: it.pu || '',
              status: it.status
            });
          }
        });
      });
    });

    // 2. Check historical check-code registry (2022–2026)
    (historyCodes || []).forEach(function (h) {
      var hc = normOpCode(h.code);
      if (!hc || hc.length < 4) return;
      codes.forEach(function (c) {
        if (hc === c) {
          addHit('H|' + hc + '|' + (h.period || ''), {
            source: 'HISTORY',
            matchType: 'EXACT',
            queryCode: c,
            matchedCode: hc,
            kpNo: h.kpNo || '',
            period: h.period || '',
            projectName: h.note || '',
            pu: h.pu || ''
          });
        } else if (hc.length >= 6 && c.length >= 6 && (hc.indexOf(c) >= 0 || c.indexOf(hc) >= 0)) {
          addHit('H|' + hc + '|' + (h.period || ''), {
            source: 'HISTORY',
            matchType: 'PARTIAL',
            queryCode: c,
            matchedCode: hc,
            kpNo: h.kpNo || '',
            period: h.period || '',
            projectName: h.note || '',
            pu: h.pu || ''
          });
        } else if (hc.length >= 8 && c.length >= 8 && Math.abs(hc.length - c.length) <= 1 && hc.slice(0, 4) === c.slice(0, 4)) {
          var dist = levenshtein(hc, c);
          if (dist === 1) {
            addHit('H|' + hc + '|' + (h.period || ''), {
              source: 'HISTORY',
              matchType: 'SIMILAR',
              queryCode: c,
              matchedCode: hc,
              kpNo: h.kpNo || '',
              period: h.period || '',
              projectName: h.note || '',
              pu: h.pu || ''
            });
          }
        }
      });
    });

    return hits.slice(0, 30);
  }

  /* ---- Auto KP Project Number Generator (KP-XXXX.YYYY) ---- */
  function parseKpSeq(kpNo) {
    var m = cleanStr(kpNo).match(/^KP-(\d+)\.(\d{4})$/i);
    if (!m) return null;
    return { seq: Number(m[1]), year: Number(m[2]) };
  }

  function nextKpNumber(year, allItems, counterObj) {
    var y = Number(year) || new Date().getFullYear();
    var maxSeq = (counterObj && Number(counterObj[String(y)])) || 0;
    (allItems || []).forEach(function (it) {
      var p = parseKpSeq(it && it.kpNo);
      if (p && p.year === y && p.seq > maxSeq) maxSeq = p.seq;
    });
    var next = maxSeq + 1;
    return {
      kpNo: 'KP-' + pad(next, 4) + '.' + y,
      seq: next,
      year: y
    };
  }

  /* ---- KP number reservation on the shared folder (used by Kaizen and Supervisor Dashboard) ----
   * A shared folder has no lock. Each approver writes an own small claim file kaizen/kp/<year>-<seq>__<item id>.json, waits, then lists the claims again:
   * the lowest file name keeps the number, the others remove their claim and take the next one. A claim is also a permanent record that the number is used.
   * An approver whose list -> write step was slow (more than half of the wait) gives way to every rival, because the rival may already have finished checking. */
  var KP_WAIT = 800;
  function parseClaim(fn) {
    var m = /^(\d{4})-(\d+)__(.+)\.json$/.exec(fn);
    return m ? { year: Number(m[1]), seq: Number(m[2]), who: m[3], fn: fn } : null;
  }
  async function readDirJson(dir) {
    var hs = [], out = [], i = 0;
    for await (var en of dir.entries()) if (en[1].kind === 'file' && /\.json$/i.test(en[0])) hs.push(en[1]);
    async function worker() { while (i < hs.length) { var h = hs[i++]; try { out.push(JSON.parse(await (await h.getFile()).text())); } catch (e) { } } }
    await Promise.all([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(worker));
    return out;
  }
  async function reserveKpNumber(kzDir, year, itemId, by, floorItems, floorCounter, wait) {
    var y = Number(year) || new Date().getFullYear(), who = String(itemId).replace(/[^A-Za-z0-9_-]/g, '_'), W = wait == null ? KP_WAIT : wait;
    var dir = await kzDir.getDirectoryHandle('kp', { create: true }), itemsDir = await kzDir.getDirectoryHandle('items', { create: true });
    var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    async function claims() { var o = []; for await (var en of dir.entries()) { var c = parseClaim(en[0]); if (c && c.year === y) o.push(c); } return o; }
    for (var n = 0; n < 12; n++) {
      var items = await readDirJson(itemsDir), counter = {};
      try { counter = JSON.parse(await (await (await kzDir.getFileHandle('kp_counter.json')).getFile()).text()) || {}; } catch (e) { }
      var t0 = Date.now(), cl = await claims();
      var a = nextKpNumber(y, items, counter).seq, b = nextKpNumber(y, floorItems, floorCounter).seq, seq = Math.max(a, b);
      cl.forEach(function (c) { if (c.seq >= seq) seq = c.seq + 1; });
      var fn = y + '-' + pad(seq, 4) + '__' + who + '.json', h = await dir.getFileHandle(fn, { create: true }), w = await h.createWritable();
      await w.write(JSON.stringify({ kpNo: 'KP-' + pad(seq, 4) + '.' + y, id: itemId, by: by || '', at: new Date().toISOString() })); await w.close();
      var slow = Date.now() - t0 > W / 2;
      await sleep(W);
      var same = (await claims()).filter(function (c) { return c.seq === seq; }).map(function (c) { return c.fn; }).sort();
      if (same.length <= 1 || (!slow && same[0] === fn)) return { kpNo: 'KP-' + pad(seq, 4) + '.' + y, seq: seq, year: y };
      try { await dir.removeEntry(fn); } catch (e) { }
      await sleep(Math.random() * W);
    }
    throw new Error('KP number: too many people at the same moment, try again');
  }
  // records that carry the same KP number (numbers given twice by older versions)
  function kpDuplicates(items) {
    var by = {}, out = {};
    (items || []).forEach(function (it) { if (it && parseKpSeq(it.kpNo)) (by[cleanStr(it.kpNo).toUpperCase()] = by[cleanStr(it.kpNo).toUpperCase()] || []).push(it); });
    Object.keys(by).forEach(function (k) { if (by[k].length > 1) out[k] = by[k]; });
    return out;
  }

  /* ---- Parse SAM Saving Workbook (Data Conso / New Style Ops / IE Saved Library) ---- */
  function parseSamWorkbook(sheetsAoa) {
    var records = [];
    var targetNames = ['data conso', 'new style ops', 'ie saved library'];
    var sheetKeys = Object.keys(sheetsAoa || {});

    sheetKeys.forEach(function (sn) {
      var low = sn.toLowerCase().trim();
      var isTarget = targetNames.indexOf(low) >= 0 || sheetKeys.length === 1;
      if (!isTarget) return;
      var rows = sheetsAoa[sn];
      if (!rows || rows.length < 2) return;

      var hdrRow = -1, col = {};
      for (var i = 0; i < Math.min(rows.length, 10); i++) {
        var r = rows[i] || [];
        var map = {};
        for (var c = 0; c < r.length; c++) {
          var h = cleanStr(r[c]).toUpperCase().replace(/\s+/g, ' ');
          if (h && !(h in map)) map[h] = c;
        }
        if ('GXCODE' in map || 'CODE' in map || 'OPN CODE' in map) {
          hdrRow = i; col = map; break;
        }
      }
      if (hdrRow < 0) return;

      var cStyle = col['STYLENO'] !== undefined ? col['STYLENO'] : (col['STYLE NO'] !== undefined ? col['STYLE NO'] : (col['STYLE'] !== undefined ? col['STYLE'] : col['SOURCE STYLE']));
      var cOpNo = col['OPERATIONNO'] !== undefined ? col['OPERATIONNO'] : (col['OPERATION NO'] !== undefined ? col['OPERATION NO'] : (col['GXNO'] !== undefined ? col['GXNO'] : (col['OPNO'] !== undefined ? col['OPNO'] : col['OP#'])));
      var cCode = col['GXCODE'] !== undefined ? col['GXCODE'] : (col['CODE'] !== undefined ? col['CODE'] : col['OPN CODE']);
      var cName = col['OPN NAME'] !== undefined ? col['OPN NAME'] : (col['OPERATIONNAME'] !== undefined ? col['OPERATIONNAME'] : (col['OPERATION NAME'] !== undefined ? col['OPERATION NAME'] : col['GXNAME']));
      var cMach = col['MACHINE'] !== undefined ? col['MACHINE'] : (col['VIEKIND'] !== undefined ? col['VIEKIND'] : col['M/C']);
      var cSam = col['VERSION A SAM'] !== undefined ? col['VERSION A SAM']
        : (col['VERSION A'] !== undefined ? col['VERSION A']
        : (col['ORIGINAL SAM'] !== undefined ? col['ORIGINAL SAM']
        : (col['BASESAM'] !== undefined ? col['BASESAM']
        : (col['BASE SAM'] !== undefined ? col['BASE SAM']
        : (col['SAMVALUE'] !== undefined ? col['SAMVALUE']
        : (col['SAM'] !== undefined ? col['SAM'] : col['MK026 SAM']))))));

      for (var r2 = hdrRow + 1; r2 < rows.length; r2++) {
        var row = rows[r2] || [];
        var code = normOpCode(row[cCode]);
        if (!code) continue;
        records.push({
          style: cStyle !== undefined ? cleanStr(row[cStyle]) : '',
          opNo: cOpNo !== undefined ? cleanStr(row[cOpNo]) : '',
          code: code,
          desc: cName !== undefined ? cleanStr(row[cName]) : '',
          machine: cMach !== undefined ? cleanStr(row[cMach]) : '',
          smv: cSam !== undefined ? roundN(num(row[cSam]), 4) : 0
        });
      }
    });
    return records;
  }

  /* ---- SAM Saving Lookup Index Builder ---- */
  function buildSamLookup(stylePlan, savedStyles, additions, wbRecords) {
    var stylesMap = {};
    var opsMap = {};
    var opsByStyle = {};
    var machinesSet = {};
    DEFAULT_CONFIG.defaultMachines.forEach(function (m) { machinesSet[m] = true; });

    if (stylePlan && stylePlan.styles) {
      Object.keys(stylePlan.styles).forEach(function (k) {
        var st = stylePlan.styles[k];
        if (!st || !st.style) return;
        stylesMap[st.style.toUpperCase()] = {
          style: st.style,
          qty: Math.round(num(st.qty)),
          customer: st.customer || '',
          firstLines: st.firstLines || []
        };
      });
    }

    function addOp(opNo, code, desc, smv, style, machine) {
      var nc = normOpCode(code);
      if (!nc) return;
      var stClean = cleanStr(style);
      var dClean = cleanStr(desc);
      var smvN = roundN(num(smv), 4);
      var opNoClean = cleanStr(opNo);
      var mClean = cleanStr(machine);
      if (mClean) machinesSet[mClean] = true;

      if (!opsMap[nc]) {
        opsMap[nc] = { opNo: opNoClean, code: nc, desc: dClean, smv: smvN, style: stClean, machine: mClean };
      } else {
        if (!opsMap[nc].desc && dClean) opsMap[nc].desc = dClean;
        if (!opsMap[nc].smv && smvN > 0) opsMap[nc].smv = smvN;
        if (!opsMap[nc].opNo && opNoClean) opsMap[nc].opNo = opNoClean;
        if (!opsMap[nc].style && stClean) opsMap[nc].style = stClean;
        if (!opsMap[nc].machine && mClean) opsMap[nc].machine = mClean;
      }

      if (stClean) {
        var sk = stClean.toUpperCase();
        if (!stylesMap[sk]) stylesMap[sk] = { style: stClean, qty: 0, customer: '', firstLines: [] };
        if (!opsByStyle[sk]) opsByStyle[sk] = [];
        var exists = opsByStyle[sk].some(function (x) { return x.code === nc && x.opNo === opNoClean; });
        if (!exists) opsByStyle[sk].push({ opNo: opNoClean, code: nc, desc: dClean, smv: smvN, style: stClean, machine: mClean });
      }
    }

    (savedStyles || []).forEach(function (rec) {
      if (!rec) return;
      var stName = rec.style || rec.styleKey || '';
      var rows = rec.ops || rec.rows || rec.operations || [];
      rows.forEach(function (r) {
        addOp(r.opNo || r.opnNo, r.code || r.gxCode || r.opCode, r.opName || r.desc || r.description, r.verA || r.newSam || r.samBefore || r.smv || r.sam, stName, r.machine || '');
      });
    });

    (additions || []).forEach(function (a) {
      if (!a) return;
      addOp(a.opNo || '', a.code || a.gxCode || a.opCode, a.opName || a.desc || a.description, a.verA || a.sam || a.mk || a.mk026, a.sourceStyle || a.style, a.machine || '');
    });

    (wbRecords || []).forEach(function (w) {
      if (!w) return;
      addOp(w.opNo, w.code, w.desc, w.smv, w.style, w.machine || '');
    });

    return {
      styles: Object.keys(stylesMap).sort().map(function (k) { return stylesMap[k]; }),
      stylesByKey: stylesMap,
      ops: Object.keys(opsMap).sort().map(function (k) { return opsMap[k]; }),
      opsByCode: opsMap,
      opsByStyle: opsByStyle,
      machines: Object.keys(machinesSet).sort()
    };
  }

  /* ---- Multi-Style Qty Breakdown & Auto-Sum (Primary + Similar Styles) ---- */
  function collectStyleBreakdown(operations, savedStyleQtys, stylesByKey, similarStyles) {
    var seen = {};
    var list = [];
    function pushStyle(raw, isSimilar) {
      var st = cleanStr(raw);
      if (!st) return;
      var k = st.toUpperCase();
      if (seen[k]) return;
      seen[k] = true;
      var hit = stylesByKey && stylesByKey[k];
      var hasManual = savedStyleQtys && savedStyleQtys[k] !== undefined && savedStyleQtys[k] !== '';
      var qty = hasManual ? Math.max(0, Math.round(num(savedStyleQtys[k]))) : (hit && hit.qty > 0 ? Math.round(hit.qty) : 0);
      list.push({
        key: k,
        style: st,
        qty: qty,
        isSimilar: !!isSimilar,
        fromPlan: !!(hit && hit.qty > 0),
        planQty: hit && hit.qty > 0 ? Math.round(hit.qty) : 0
      });
    }
    (operations || []).forEach(function (o) {
      (o.styles || []).forEach(function (raw) { pushStyle(raw, false); });
    });
    (similarStyles || []).forEach(function (raw) { pushStyle(raw, true); });
    var totalQty = 0;
    list.forEach(function (x) { totalQty += x.qty; });
    return { styles: list, totalQty: totalQty };
  }

  /* ---- Suggest Similar Styles that can apply the same Kaizen (same Op Code or Style Family) ---- */
  function findSimilarStyles(operations, existingKeys, samLookup) {
    if (!samLookup) return [];
    var existing = {};
    (existingKeys || []).forEach(function (k) { if (k) existing[cleanStr(k).toUpperCase()] = true; });
    var opCodes = {};
    var prefixes = [];
    (operations || []).forEach(function (o) {
      var nc = normOpCode(o.code);
      if (nc) opCodes[nc] = true;
      (o.styles || []).forEach(function (st) {
        var s = cleanStr(st).toUpperCase();
        var m = s.match(/^([A-Z0-9]+-[A-Z0-9]{2,5})/);
        if (m && prefixes.indexOf(m[1]) < 0) prefixes.push(m[1]);
      });
    });
    var hasOpCodes = Object.keys(opCodes).length > 0;
    var hits = [];
    var seen = {};
    var stylesByKey = samLookup.stylesByKey || {};
    var opsByStyle = samLookup.opsByStyle || {};

    // 1. Styles sharing at least one exact Operation Code
    if (hasOpCodes) {
      Object.keys(opsByStyle).forEach(function (sk) {
        if (existing[sk] || seen[sk]) return;
        var ops = opsByStyle[sk] || [];
        var matched = '';
        for (var i = 0; i < ops.length; i++) {
          var nc = normOpCode(ops[i].code);
          if (nc && opCodes[nc]) { matched = ops[i].code; break; }
        }
        if (matched) {
          seen[sk] = true;
          var info = stylesByKey[sk];
          hits.push({
            style: (info && info.style) || sk,
            qty: (info && info.qty > 0) ? Math.round(info.qty) : 0,
            reason: 'sameOp',
            matchedCode: matched
          });
        }
      });
    }

    // 2. Styles in same style family prefix (from stylesByKey)
    if (prefixes.length) {
      Object.keys(stylesByKey).forEach(function (sk) {
        if (existing[sk] || seen[sk]) return;
        for (var p = 0; p < prefixes.length; p++) {
          if (sk.indexOf(prefixes[p]) === 0) {
            seen[sk] = true;
            var info = stylesByKey[sk];
            hits.push({
              style: (info && info.style) || sk,
              qty: (info && info.qty > 0) ? Math.round(info.qty) : 0,
              reason: 'family',
              matchedCode: prefixes[p]
            });
            break;
          }
        }
      });
    }

    hits.sort(function (a, b) {
      if (a.reason !== b.reason) return a.reason === 'sameOp' ? -1 : 1;
      return b.qty - a.qty;
    });
    return hits.slice(0, 15);
  }

  /* ---- Normalize Multi-Operation GSD Blocks (supports Combine-into-1-After & Separate modes) ---- */
  function getGsdBlocks(item) {
    var ops = (item && item.operations) || [];
    if (item && item.gsdMode === 'combine' && ops.length > 1) {
      var allBefore = [];
      var opLabels = [];
      var sumBundB = 0;
      ops.forEach(function (o, i) {
        var lbl = o.opnNo ? ('OPN ' + o.opnNo) : ('OPN ' + (i + 1));
        opLabels.push(lbl);
        sumBundB += num(o.bundlingBefore);
        (o.gsdBefore || []).forEach(function (r) { allBefore.push(r); });
      });
      var primaryAllow = getMachineAllowance(ops[0] && ops[0].machineBefore).factor;
      return [{
        id: 'combined',
        label: 'Combined ' + opLabels.join(' + '),
        before: allBefore,
        after: item.gsdAfterCombined || [],
        bundlingBefore: roundN(sumBundB, 4),
        bundlingAfter: num(item.bundlingAfterCombined),
        allowance: primaryAllow
      }];
    }
    var hasOpGsd = ops.some(function (o) { return (o.gsdBefore && o.gsdBefore.length) || (o.gsdAfter && o.gsdAfter.length) || num(o.bundlingBefore) > 0 || num(o.bundlingAfter) > 0; });
    if (hasOpGsd) {
      return ops.map(function (o, i) {
        var lbl = (o.opnNo ? ('OPN ' + o.opnNo) : ('OPN ' + (i + 1)))
          + (o.code ? (' · ' + o.code) : '')
          + (o.desc ? (' — ' + o.desc.slice(0, 42)) : '');
        var allow = getMachineAllowance(o.machineBefore).factor;
        return {
          id: 'op_' + i,
          label: lbl,
          opnNo: o.opnNo || '',
          code: o.code || '',
          desc: o.desc || '',
          machineBefore: o.machineBefore || '',
          smv: num(o.smv),
          allowance: allow,
          bundlingBefore: num(o.bundlingBefore),
          bundlingAfter: num(o.bundlingAfter),
          before: o.gsdBefore || [],
          after: o.gsdAfter || []
        };
      });
    }
    if (item && item.gsdBlocks && item.gsdBlocks.length) return item.gsdBlocks;
    var lbl0 = ops[0] && ops[0].opnNo ? ('OPN ' + ops[0].opnNo) : 'OPN 1';
    var allow0 = getMachineAllowance(ops[0] && ops[0].machineBefore).factor;
    return [{
      id: 'blk_0',
      label: lbl0,
      allowance: allow0,
      bundlingBefore: num(ops[0] && ops[0].bundlingBefore),
      bundlingAfter: num(ops[0] && ops[0].bundlingAfter),
      before: (item && item.gsdBefore) || [],
      after: (item && item.gsdAfter) || []
    }];
  }

  /* ---- Normalize Multi-Video Lists (backward compatible) ---- */
  function getVideos(item, side) {
    var arrKey = 'videos' + side;
    if (item && Array.isArray(item[arrKey])) return item[arrKey];
    var legacy = item && item['video' + side];
    return legacy ? [{ label: side + ' Video', opn: '', ref: legacy }] : [];
  }

  /* ---- Old PU .xlsm Officer Detail Sheet Detector & Parser ---- */
  function isDetailSheetName(name) {
    var s = cleanStr(name);
    if (!s) return false;
    var low = s.toLowerCase();
    if (/^(kaizen summary|kaizen rejects?|datavalid|temaplate|template|mẫu|mau|check code|policy criteria|summary by pu|sheet\d+)$/i.test(low)) {
      return false;
    }
    return true;
  }

  function parseDetailSheetAoa(aoa, sheetName) {
    if (!aoa || !aoa.length) return null;

    function findRightOf(regex, maxRow) {
      var lim = Math.min(aoa.length, maxRow || 26);
      for (var r = 0; r < lim; r++) {
        var row = aoa[r] || [];
        for (var c = 0; c < Math.min(row.length, 32); c++) {
          var v = cleanStr(row[c]);
          if (v && regex.test(v)) {
            for (var c2 = c + 1; c2 < Math.min(row.length, c + 5); c2++) {
              var val = cleanStr(row[c2]);
              if (val) return val;
            }
          }
        }
      }
      return '';
    }

    var projName = findRightOf(/^kaizen project name/i, 8);
    var kpNo = findRightOf(/^kaizen project number/i, 8);
    var empId = findRightOf(/^employee number/i, 8);
    var empName = findRightOf(/^employee name/i, 8);
    var pu = normPU(findRightOf(/^production unit/i, 8));
    var dept = findRightOf(/^department/i, 8);
    var kType = normKaizenType(findRightOf(/^kaizen type/i, 8));
    var type = normType(findRightOf(/^type$/i, 8));
    var vidB = findRightOf(/video.*before/i, 10);
    var vidA = findRightOf(/video.*after/i, 10);

    // Fallback employee from sheetName like "226387- Tạ Thị Thu Trang"
    if (!empId || !empName) {
      var sm = cleanStr(sheetName).match(/^(\d{4,8})\s*[-–_]\s*(.+)$/);
      if (sm) {
        if (!empId) empId = sm[1];
        if (!empName) empName = sm[2].trim();
      }
    }

    // Parse Operations rows (around rows 4-8)
    var operations = [];
    for (var r = 2; r < Math.min(aoa.length, 10); r++) {
      var row = aoa[r] || [];
      var opNo = '', opCode = '', opDesc = '', smv = 0, stStr = '';
      for (var c = 0; c < Math.min(row.length, 16); c++) {
        var lbl = cleanStr(row[c]).toLowerCase();
        if (lbl === 'operation number') opNo = cleanStr(row[c + 2] || row[c + 1]);
        else if (lbl === 'operation code') opCode = normOpCode(row[c + 1]);
        else if (lbl === 'operation description') opDesc = cleanStr(row[c + 1]);
        else if (lbl === 'operation smv') smv = roundN(num(row[c + 1]), 4);
        else if (lbl === 'style applies') stStr = cleanStr(row[c + 1]);
      }
      // Also handle stacked rows directly under row 4 without repeated labels
      if (!opCode && r > 3 && r < 8) {
        var candCode = normOpCode(row[5]);
        var candSmv = num(row[9]);
        if (candCode && candCode.length >= 6) {
          opNo = cleanStr(row[3]);
          opCode = candCode;
          opDesc = cleanStr(row[7]);
          smv = roundN(candSmv, 4);
          stStr = cleanStr(row[11]);
        }
      }
      if (opCode || opDesc || smv > 0) {
        operations.push({
          opnNo: opNo,
          code: opCode,
          desc: opDesc,
          machineBefore: '',
          machineAfter: '',
          machineAfterOther: '',
          smv: smv,
          styles: stStr ? stStr.split(/[\r\n,;]+/).map(cleanStr).filter(Boolean) : []
        });
      }
    }

    // Problem statement & Before/After text (rows 8-20)
    var problem = '', beforeDesc = '', afterDesc = '';
    for (var r2 = 7; r2 < Math.min(aoa.length, 22); r2++) {
      var row2 = aoa[r2] || [];
      var bTxt = cleanStr(row2[1]);
      if (/^problem statement/i.test(bTxt)) {
        problem = cleanStr(row2[2] || row2[3] || (aoa[r2 + 1] && aoa[r2 + 1][1]) || '');
      } else if (/^before kaizen/i.test(bTxt)) {
        var bLines = [], aLines = [];
        for (var r3 = r2 + 1; r3 < Math.min(aoa.length, r2 + 10); r3++) {
          var rr = aoa[r3] || [];
          if (/^sam before/i.test(cleanStr(rr[1]))) break;
          for (var cb = 1; cb <= 6; cb++) { var vb = cleanStr(rr[cb]); if (vb) bLines.push(vb); }
          for (var ca = 7; ca <= 14; ca++) { var va = cleanStr(rr[ca]); if (va) aLines.push(va); }
        }
        beforeDesc = bLines.join('\n');
        afterDesc = aLines.join('\n');
      }
    }

    // SAM Before / After & Qty
    var samBefore = 0, samAfter = 0, qty6m = 0;
    for (var r4 = 18; r4 < Math.min(aoa.length, 28); r4++) {
      var row4 = aoa[r4] || [];
      for (var c4 = 0; c4 < Math.min(row4.length, 16); c4++) {
        var lb4 = cleanStr(row4[c4]).toLowerCase();
        if (lb4 === 'sam before' && num(row4[c4 + 1]) > 0) samBefore = roundN(num(row4[c4 + 1]), 4);
        if (lb4 === 'sam after' && num(row4[c4 + 1]) > 0) samAfter = roundN(num(row4[c4 + 1]), 4);
        if (/qty 6|6 months/i.test(lb4) && num(row4[c4 + 1]) > 0) qty6m = Math.round(num(row4[c4 + 1]));
        else if (/qty 3/i.test(lb4) && !qty6m && num(row4[c4 + 1]) > 0) qty6m = Math.round(num(row4[c4 + 1]) * 2);
      }
    }

    // Side-by-side GSD Before (cols 1..7) & After (cols 9..16) starting after "Before" / "After" header row
    var gsdStart = -1, colB = 1, colA = 9;
    for (var r5 = 24; r5 < Math.min(aoa.length, 36); r5++) {
      var row5 = aoa[r5] || [];
      var fB = -1, fA = -1;
      for (var c5 = 0; c5 < Math.min(row5.length, 18); c5++) {
        var v5 = cleanStr(row5[c5]).toLowerCase();
        if (v5 === 'before' && fB < 0) fB = c5;
        else if (v5 === 'after' && fB >= 0 && fA < 0) fA = c5;
      }
      if (fB >= 0 && fA > fB) { gsdStart = r5 + 1; colB = fB; colA = fA; break; }
    }

    var gsdBefore = [], gsdAfter = [];
    if (gsdStart > 0) {
      function parseHalf(row, startCol) {
        var code = cleanStr(row[startCol]);
        var freq = num(row[startCol + 1]);
        var desc = cleanStr(row[startCol + 3]) || cleanStr(row[startCol + 6]) || cleanStr(row[startCol + 2]);
        var tmu = num(row[startCol + 4]);
        var sam = num(row[startCol + 5]);
        if (!code && !desc && !sam) return null;
        if (/^(opn\s*\d+|before|after|total)$/i.test(code)) return null;
        if (code === '-' && (!desc || (!sam && !tmu))) return null;
        if (!desc && sam > 5) return null;
        return { code: code || '-', freq: freq || 1, desc: desc, tmu: roundN(tmu, 3), sam: roundN(sam, 4) };
      }
      for (var r6 = gsdStart; r6 < aoa.length; r6++) {
        var row6 = aoa[r6] || [];
        var lb = parseHalf(row6, colB);
        var la = parseHalf(row6, colA);
        if (lb) gsdBefore.push(lb);
        if (la) gsdAfter.push(la);
      }
    }

    if (!samBefore && gsdBefore.length) samBefore = sumGsdSam(gsdBefore);
    if (!samAfter && gsdAfter.length) samAfter = sumGsdSam(gsdAfter);
    if (!projName && !operations.length && !gsdBefore.length) return null;

    var allStyles = [];
    operations.forEach(function (o) { (o.styles || []).forEach(function (s) { if (allStyles.indexOf(s) < 0) allStyles.push(s); }); });

    return {
      sheetName: sheetName,
      projectName: projName || sheetName,
      kpNo: kpNo && kpNo.indexOf('#') < 0 ? kpNo : '',
      pu: pu,
      department: dept || 'IED',
      type: type,
      kaizenType: kType,
      employees: [{ id: empId, name: empName || sheetName }],
      operations: operations,
      styles: allStyles,
      problemStatement: problem,
      beforeDesc: beforeDesc,
      afterDesc: afterDesc,
      videosBefore: vidB ? [{ label: 'Before Video', opn: '', ref: vidB }] : [],
      videosAfter: vidA ? [{ label: 'After Video', opn: '', ref: vidA }] : [],
      gsdBlocks: [{
        id: 'blk_0',
        label: (operations[0] && operations[0].opnNo) ? ('OPN ' + operations[0].opnNo) : 'OPN 1',
        before: gsdBefore,
        after: gsdAfter
      }],
      gsdBefore: gsdBefore,
      gsdAfter: gsdAfter,
      samBefore: samBefore,
      samAfter: samAfter,
      qty6m: qty6m
    };
  }

  function matchDetailSheetName(item, detailSheetNames) {
    if (!detailSheetNames || !detailSheetNames.length) return '';
    var empIds = (item.employees || []).map(function (e) { return cleanStr(e.id); }).filter(Boolean);
    var empNames = (item.employees || []).map(function (e) { return cleanStr(e.name).toLowerCase(); }).filter(Boolean);
    var kp = cleanStr(item.kpNo).toLowerCase();
    var best = '', bestScore = 0;
    detailSheetNames.forEach(function (sn) {
      var low = sn.toLowerCase();
      var score = 0;
      if (kp && low.indexOf(kp) >= 0) score += 100;
      empIds.forEach(function (id) { if (id.length >= 4 && low.indexOf(id.toLowerCase()) >= 0) score += 60; });
      empNames.forEach(function (nm) {
        var parts = nm.split(/\s+/).filter(function (w) { return w.length >= 2; });
        var last = parts[parts.length - 1];
        if (nm && low.indexOf(nm) >= 0) score += 50;
        else if (last && low.indexOf(last) >= 0) score += 20;
      });
      if (score > bestScore) { bestScore = score; best = sn; }
    });
    return bestScore > 0 ? best : detailSheetNames[0];
  }

  /* ---- Legacy Master Excel Importer (Kaizen_List_2026.xlsx) ---- */
  function parseLegacyMaster(sheetsAoa) {
    var items = [];
    var historyCodes = [];
    var maxKpByYear = {};
    var cfgPatch = {};

    // 1. Policy criteria
    var pol = sheetsAoa['Policy criteria'];
    if (pol && pol.length >= 2) {
      for (var r = 1; r < pol.length; r++) {
        var row = pol[r] || [];
        if (cleanStr(row[0]).toLowerCase() === 'token') {
          if (num(row[1]) > 0) cfgPatch.tokenMinSah = num(row[1]);
          if (num(row[2]) > 0) cfgPatch.tokenMinProd = num(row[2]) > 1 ? num(row[2]) / 100 : num(row[2]);
        }
      }
    }

    // 2. check code sheet
    var cc = sheetsAoa['check code'];
    if (cc && cc.length >= 2) {
      for (var r2 = 1; r2 < cc.length; r2++) {
        var row2 = cc[r2] || [];
        var rawCode = cleanStr(row2[0]);
        var period = cleanStr(row2[1]);
        if (rawCode) {
          rawCode.split(/[\r\n,;]+/).forEach(function (part) {
            var nc = normOpCode(part);
            if (nc && nc.length >= 4) {
              historyCodes.push({ code: nc, period: period });
            }
          });
        }
        // Scan columns for KP-XXXX.YYYY log to seed counter
        for (var c2 = 2; c2 < Math.min(row2.length, 15); c2++) {
          var p = parseKpSeq(row2[c2]);
          if (p) {
            var yk = String(p.year);
            if (!maxKpByYear[yk] || p.seq > maxKpByYear[yk]) maxKpByYear[yk] = p.seq;
          }
        }
      }
    }

    // 3. Kaizen Summary sheet
    var ks = sheetsAoa['Kaizen Summary'];
    if (ks && ks.length >= 5) {
      var hdrRow = 3; // Row 4 (0-indexed 3)
      for (var r0 = 0; r0 < Math.min(ks.length, 8); r0++) {
        var rr = ks[r0] || [];
        if (rr.some(function (v) { return /kaizen project name/i.test(cleanStr(v)); })) {
          hdrRow = r0; break;
        }
      }
      for (var r3 = hdrRow + 1; r3 < ks.length; r3++) {
        var row3 = ks[r3] || [];
        var projName = cleanStr(row3[9]);
        var empName = cleanStr(row3[4]);
        var kpNo = cleanStr(row3[5]);
        if (!projName && !empName && !kpNo) continue;

        var pKp = parseKpSeq(kpNo);
        if (pKp) {
          var yk2 = String(pKp.year);
          if (!maxKpByYear[yk2] || pKp.seq > maxKpByYear[yk2]) maxKpByYear[yk2] = pKp.seq;
        }

        // Parse multi-employee cells
        var empIds = cleanStr(row3[3]).split(/[\r\n&]+/).map(cleanStr).filter(Boolean);
        var empNames = empName.split(/[\r\n&]+/).map(cleanStr).filter(Boolean);
        var employees = [];
        var maxE = Math.max(empIds.length, empNames.length, 1);
        for (var e = 0; e < maxE; e++) {
          employees.push({ id: empIds[e] || '', name: empNames[e] || empNames[0] || '' });
        }

        // Parse multi-op codes & styles
        var opList = cleanStr(row3[6]).split(/[\r\n]+/).map(normOpCode).filter(Boolean);
        var styleList = cleanStr(row3[7]).split(/[\r\n]+/).map(cleanStr).filter(Boolean);
        var operations = opList.length
          ? opList.map(function (code, idx) {
              return { opnNo: '', code: code, desc: '', smv: idx === 0 ? num(row3[14]) : 0, styles: idx === 0 ? styleList : [] };
            })
          : [{ opnNo: '', code: '', desc: '', smv: num(row3[14]), styles: styleList }];

        var kDate = toIsoDate(row3[11]) || todayIso();
        var item = {
          id: 'KZ_IMP_' + r3 + '_' + (kpNo ? kpNo.replace(/[^A-Za-z0-9]/g, '') : r3),
          kpNo: kpNo && kpNo.indexOf('#') < 0 ? kpNo : '',
          status: 'APPROVED',
          type: normType(row3[1]),
          pu: normPU(row3[2]),
          department: cleanStr(row3[10]) || 'IED',
          employees: employees,
          kaizenType: normKaizenType(row3[8]),
          projectName: projName,
          kaizenDate: kDate,
          operations: operations,
          styles: styleList,
          samBefore: num(row3[14]),
          samAfter: num(row3[15]),
          qty6m: Math.round(num(row3[16])),
          sahSavingOverride: num(row3[21]),
          costUsd: num(row3[22]),
          benefits: {
            productivity: !!cleanStr(row3[17]),
            costSaving: !!cleanStr(row3[18]),
            others: !!cleanStr(row3[19])
          },
          remarks: cleanStr(row3[23]),
          dupCheckResult: cleanStr(row3[27]),
          pdnCommNote: cleanStr(row3[28]),
          problemStatement: '',
          beforeDesc: '',
          afterDesc: '',
          videoBefore: '',
          videoAfter: '',
          gsdBefore: [],
          gsdAfter: [],
          imagesBefore: [],
          imagesAfter: [],
          imported: true,
          createdAt: kDate + 'T00:00:00Z',
          updatedAt: new Date().toISOString()
        };
        items.push(item);
      }
    }

    return {
      items: items,
      historyCodes: historyCodes,
      maxKpByYear: maxKpByYear,
      cfgPatch: cfgPatch
    };
  }

  /* ---- Analytics & Dashboard Aggregator ---- */
  function buildAnalytics(items, cfg, opts) {
    opts = opts || {};
    var today = opts.today || todayIso();
    var approved = [];
    var pending = [];
    var rejected = [];
    var drafts = [];
    var byPu = {};
    var byDept = {};
    var byType = {};
    var byTier = { 'Token/Quarterly': 0, 'Token': 0, 'Star': 0, '6S': 0 };
    var byEmp = {};
    var totalSah = 0;
    var totalCostUsd = 0;
    var milestones = [];

    (items || []).forEach(function (it) {
      if (!it) return;
      if (it.status === 'DRAFT' || it.status === 'REVISION') { drafts.push(it); return; }
      if (it.status === 'SUBMITTED') { pending.push(it); return; }
      if (it.status === 'REJECTED') { rejected.push(it); return; }
      if (it.status !== 'APPROVED') return;

      var m = calcMetrics(it, cfg);
      var enriched = Object.assign({}, it, { _m: m });
      approved.push(enriched);
      totalSah += m.sahSaving;
      totalCostUsd += m.costUsd;

      var pu = it.pu || 'Other';
      if (!byPu[pu]) byPu[pu] = { pu: pu, count: 0, sah: 0, costUsd: 0, quarterly: 0, token: 0, star: 0 };
      byPu[pu].count++;
      byPu[pu].sah = roundN(byPu[pu].sah + m.sahSaving, 2);
      byPu[pu].costUsd = roundN(byPu[pu].costUsd + m.costUsd, 2);
      if (m.counterCheck === 'Token/Quarterly') byPu[pu].quarterly++;
      else if (m.counterCheck === 'Token') byPu[pu].token++;
      else byPu[pu].star++;

      var dept = it.department || 'IED';
      if (!byDept[dept]) byDept[dept] = { dept: dept, count: 0, sah: 0 };
      byDept[dept].count++;
      byDept[dept].sah = roundN(byDept[dept].sah + m.sahSaving, 2);

      var kt = it.kaizenType || 'Others';
      if (!byType[kt]) byType[kt] = { type: kt, count: 0, sah: 0 };
      byType[kt].count++;
      byType[kt].sah = roundN(byType[kt].sah + m.sahSaving, 2);

      byTier[m.counterCheck] = (byTier[m.counterCheck] || 0) + 1;

      var emps = (it.employees && it.employees.length) ? it.employees : [{ id: '', name: it.createdBy || 'Unknown' }];
      var share = 1 / emps.length;
      emps.forEach(function (e) {
        var ek = (e.id || e.name || 'Unknown').toUpperCase();
        if (!byEmp[ek]) byEmp[ek] = { id: e.id || '', name: e.name || ek, pu: pu, count: 0, sah: 0, quarterly: 0 };
        byEmp[ek].count = roundN(byEmp[ek].count + share, 2);
        byEmp[ek].sah = roundN(byEmp[ek].sah + m.sahSaving * share, 2);
        if (m.counterCheck === 'Token/Quarterly') byEmp[ek].quarterly++;
      });

      // Milestone tracking: 5-month PDN comm & 6-month SAM conversion
      if (m.convertSamDate && !it.samConverted) {
        var daysToSam = Math.round((Date.parse(m.convertSamDate) - Date.parse(today)) / 86400000);
        if (daysToSam <= 45) {
          milestones.push({
            id: it.id,
            kpNo: it.kpNo,
            pu: pu,
            projectName: it.projectName,
            commPdnDate: m.commPdnDate,
            convertSamDate: m.convertSamDate,
            daysToSam: daysToSam,
            overdue: daysToSam < 0,
            pdnCommunicated: !!it.pdnCommunicated
          });
        }
      }
    });

    var puList = Object.keys(byPu).map(function (k) { return byPu[k]; }).sort(function (a, b) { return b.sah - a.sah; });
    var deptList = Object.keys(byDept).map(function (k) { return byDept[k]; }).sort(function (a, b) { return b.sah - a.sah; });
    var typeList = Object.keys(byType).map(function (k) { return byType[k]; }).sort(function (a, b) { return b.count - a.count; });
    var leaderboard = Object.keys(byEmp).map(function (k) { return byEmp[k]; }).sort(function (a, b) { return b.sah - a.sah; }).slice(0, 20);
    var awardees = approved
      .filter(function (it) { return it._m.counterCheck === 'Token/Quarterly'; })
      .sort(function (a, b) { return b._m.sahSaving - a._m.sahSaving; });
    milestones.sort(function (a, b) { return a.daysToSam - b.daysToSam; });

    return {
      counts: {
        approved: approved.length,
        pending: pending.length,
        rejected: rejected.length,
        drafts: drafts.length
      },
      totalSah: roundN(totalSah, 2),
      totalCostUsd: roundN(totalCostUsd, 2),
      totalCostVnd: Math.round(totalCostUsd * num((cfg && cfg.vndRate) || DEFAULT_CONFIG.vndRate)),
      byPu: puList,
      byDept: deptList,
      byType: typeList,
      byTier: byTier,
      leaderboard: leaderboard,
      awardees: awardees,
      milestones: milestones
    };
  }

  return {
    DEFAULT_CONFIG: DEFAULT_CONFIG,
    ACE_CODE_LIB: ACE_CODE_LIB,
    MACHINE_ALLOWANCE: MACHINE_ALLOWANCE,
    lookupAceCode: lookupAceCode,
    getMachineAllowance: getMachineAllowance,
    calcAceTotal: calcAceTotal,
    pad: pad,
    cleanStr: cleanStr,
    num: num,
    roundN: roundN,
    toIsoDate: toIsoDate,
    todayIso: todayIso,
    addMonthsIso: addMonthsIso,
    fmtMmmYy: fmtMmmYy,
    fmtDisplayDate: fmtDisplayDate,
    isoQuarter: isoQuarter,
    normPU: normPU,
    normType: normType,
    normKaizenType: normKaizenType,
    normOpCode: normOpCode,
    parseLineMap: parseLineMap,
    parseGsdPaste: parseGsdPaste,
    sumGsdSam: sumGsdSam,
    diffGsdRows: diffGsdRows,
    calcMetrics: calcMetrics,
    checkDuplicateCodes: checkDuplicateCodes,
    parseKpSeq: parseKpSeq,
    nextKpNumber: nextKpNumber,
    reserveKpNumber: reserveKpNumber,
    kpDuplicates: kpDuplicates,
    parseSamWorkbook: parseSamWorkbook,
    buildSamLookup: buildSamLookup,
    collectStyleBreakdown: collectStyleBreakdown,
    findSimilarStyles: findSimilarStyles,
    getGsdBlocks: getGsdBlocks,
    getVideos: getVideos,
    isDetailSheetName: isDetailSheetName,
    parseDetailSheetAoa: parseDetailSheetAoa,
    matchDetailSheetName: matchDetailSheetName,
    parseLegacyMaster: parseLegacyMaster,
    buildAnalytics: buildAnalytics
  };
});
