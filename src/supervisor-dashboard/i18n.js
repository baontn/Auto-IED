// ===================== TEXTS (VI / EN) =====================
var LANG = 'vi'; try { LANG = localStorage.getItem('ie_site_lang') === 'en' ? 'en' : 'vi'; } catch (e) { }
var I18N = {
  vi: {
    title: 'Bảng điều khiển Giám sát', sub: 'Tiến độ Layout Check, IE Báo cáo máy và SAM Saving. Chỉ đọc thư mục data, không ghi gì.', home: 'Trang chủ', connect: 'Chọn thư mục data', refresh: '⟳ Làm mới', pu: 'PU', allPu: 'Tất cả PU', period: 'Thời gian', d7: '7 ngày', d30: '30 ngày', d90: '90 ngày', all: 'Tất cả',
    needDir: 'Chọn thư mục data dùng chung (cùng thư mục của Layout Check, IE Báo cáo máy và SAM Saving).', loading: 'Đang đọc…', loaded: 'Đã đọc {0} file lúc {1}', noPerm: 'Cần cấp quyền đọc thư mục: bấm "Chọn thư mục data".', err: 'Lỗi: {0}', empty: 'Chưa có dữ liệu',
    ovTitle: 'Tổng quan', ovSam: 'SAM đã tiết kiệm (IE lưu)', ovFail: 'Layout Check: Không đạt', ovPend: 'Prep chờ IE Tech', ovOver: 'Prep quá hạn', ovAct: 'Hành động thiếu máy chưa chốt', ovCost: 'Mã sắp lên chuyền chưa Saving',
    samTitle: 'SAM Saving', samNote: 'Chỉ gồm mã do IE lưu trong công cụ SAM Saving. Mã đã có MK026 nằm trong file Excel trung tâm (xlsm), không có trong thư mục data, nên xem ở tab Dashboard của SAM Saving.',
    kStyles: 'Mã hàng đã Saving', kSaving: 'SAM tiết kiệm', kPct: 'Tỷ lệ Saving', kSah: 'SAH tiết kiệm', kSahNote: '(Số lượng × ΔSAM / 60, chỉ mã có số lượng trên kế hoạch)', kCover: 'Phủ kế hoạch', kLast: 'Lần lưu gần nhất',
    person: 'Người làm', styles: 'Mã hàng', saving: 'SAM tiết kiệm', pct: '%', sah: 'SAH', last: 'Gần nhất', week: 'Tuần', puCol: 'PU', planned: 'Trên kế hoạch', saved: 'Đã Saving',
    pendTitle: 'Mã sắp lên chuyền chưa có Saving của IE (trong {0} ngày tới)', style: 'Mã hàng', customer: 'Khách hàng', first: 'Ngày lên chuyền', left: 'Còn lại', qty: 'Số lượng', overdue: 'quá hạn', d: ' ngày',
    lcTitle: 'Layout Check', lcNote: 'Kết quả kiểm tra mới nhất của mỗi mã hàng (không tính ghi chú "Đã duyệt").', lcTotal: 'Mã đã kiểm tra', lcPass: 'Đạt', lcAcc: 'Chấp nhận', lcFail: 'Không đạt', lcRecent: 'Kiểm tra trong kỳ', failTitle: 'Mã Không đạt, lâu nhất trước', age: 'Số ngày', rounds: 'Lần kiểm', flag: 'Báo Giám sát (từ 2 lần)', by: 'Người', at: 'Lúc',
    lcActs: 'Hành động mới nhất theo mã', lcOpen: 'Còn mở', 
    prepTitle: 'IE Báo cáo máy: chuẩn bị máy', prepNote: 'Theo đề xuất mới nhất của từng nhóm máy và quyết định mới nhất của IE Tech.', pRows: 'Dòng chuẩn bị', pPend: 'Chờ IE Tech', pKept: 'Giữ', pAdj: 'Điều chỉnh', pRem: 'Bỏ', pOver: 'Quá hạn', group: 'Nhóm máy', pComplete: 'Hoàn tất duyệt', pLastProp: 'Đề xuất gần nhất', none: 'chưa có',
    actTitle: 'Hành động thiếu máy', aType: 'Loại', aQty: 'SL', aNote: 'Ghi chú', aNone: 'Không có hành động đang dự kiến.', aPlanned: 'Dự kiến', aConf: 'Đã chốt',
    feedTitle: 'Hoạt động gần đây', tool: 'Công cụ', what: 'Việc', detail: 'Chi tiết', exportCsv: '⬇ Xuất CSV', openTool: 'Mở công cụ',
    foot: 'Chỉ xem. Không có kết nối mạng; dữ liệu nằm trong thư mục data. Số liệu phụ thuộc vào việc các công cụ đã ghi bản ghi vào thư mục này.'
  },
  en: {
    title: 'Supervisor Dashboard', sub: 'Progress of Layout Check, IE Báo cáo máy and SAM Saving. Reads the data folder only, writes nothing.', home: 'Home', connect: 'Choose data folder', refresh: '⟳ Refresh', pu: 'PU', allPu: 'All PUs', period: 'Period', d7: '7 days', d30: '30 days', d90: '90 days', all: 'All',
    needDir: 'Choose the shared data folder (the same folder used by Layout Check, IE Báo cáo máy and SAM Saving).', loading: 'Reading…', loaded: 'Read {0} files at {1}', noPerm: 'Read permission is needed: press "Choose data folder".', err: 'Error: {0}', empty: 'No data yet',
    ovTitle: 'Overview', ovSam: 'SAM saved (by IE)', ovFail: 'Layout Check: Fail', ovPend: 'Prep waiting for IE Tech', ovOver: 'Prep overdue', ovAct: 'Shortage actions not confirmed', ovCost: 'Styles loading soon without Saving',
    samTitle: 'SAM Saving', samNote: 'Only styles saved by an IE in the SAM Saving tool. Styles already on MK026 live in the central Excel file (xlsm), not in the data folder, so see the Dashboard tab of SAM Saving for them.',
    kStyles: 'Styles with Saving', kSaving: 'SAM saved', kPct: 'Saving rate', kSah: 'SAH saved', kSahNote: '(Qty × ΔSAM / 60, only styles with a quantity on the plan)', kCover: 'Plan coverage', kLast: 'Last save',
    person: 'Person', styles: 'Styles', saving: 'SAM saved', pct: '%', sah: 'SAH', last: 'Last', week: 'Week', puCol: 'PU', planned: 'On plan', saved: 'Saved',
    pendTitle: 'Styles loading soon without an IE Saving (next {0} days)', style: 'Style', customer: 'Customer', first: 'Loading date', left: 'Left', qty: 'Qty', overdue: 'overdue', d: ' d',
    lcTitle: 'Layout Check', lcNote: 'Latest check result of every style ("Approved" notes are not counted).', lcTotal: 'Styles checked', lcPass: 'Pass', lcAcc: 'Accepted', lcFail: 'Fail', lcRecent: 'Checks in the period', failTitle: 'Failed styles, oldest first', age: 'Days', rounds: 'Checks', flag: 'Flag to Supervisor (2+)', by: 'By', at: 'At',
    lcActs: 'Latest action per style', lcOpen: 'Still open',
    prepTitle: 'IE Báo cáo máy: prep machines', prepNote: 'By the latest proposal of each machine group and the latest IE Tech decision.', pRows: 'Prep rows', pPend: 'Waiting for IE Tech', pKept: 'Kept', pAdj: 'Adjusted', pRem: 'Removed', pOver: 'Overdue', group: 'Machine group', pComplete: 'Review completed', pLastProp: 'Last proposal', none: 'none',
    actTitle: 'Shortage actions', aType: 'Type', aQty: 'Qty', aNote: 'Note', aNone: 'No planned action.', aPlanned: 'Planned', aConf: 'Confirmed',
    feedTitle: 'Recent activity', tool: 'Tool', what: 'What', detail: 'Detail', exportCsv: '⬇ Export CSV', openTool: 'Open tool',
    foot: 'View only. No network calls; the data comes from the data folder. Numbers depend on what the tools have written there.'
  }
};
function t(k, a) { var s = (I18N[LANG] || I18N.vi)[k]; if (s == null) s = I18N.en[k] != null ? I18N.en[k] : k; (a || []).forEach(function (x, i) { s = s.split('{' + i + '}').join(x); }); return s; }
