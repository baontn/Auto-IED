# Power BI: Machine Status từ file Data Conso / Machine Status dashboard from the Data Conso file

> Tiếng Việt trước, English bên dưới. Đây là bộ **truy vấn Power Query (M) + công thức DAX**, không phải file `.pbix`:
> file `.pbix` là file nhị phân chỉ Power BI Desktop tạo được, và bộ này **chưa được mở thử trong Power BI Desktop** (môi trường làm việc không có Power BI). Công thức tính đã được đối chiếu với công cụ *Non C&M Calculation* (xem mục 6).

## 1. Dữ liệu nguồn
Một file Excel Data Conso đã **Refresh All** (`DataConso_PowerQuery.xlsm`). Power BI đọc các bảng Excel trong file:

| Bảng trong file | Sheet | Dùng cho |
|---|---|---|
| `PlanDaily` | Plan | kế hoạch theo chuyền, ngày, style |
| `DataConso` | Data Conso | SAM từng công đoạn theo style, mã máy, nguồn (DB1 / DB2 / DB3) |
| `Sheet2Table3` | Machine Set up | người/máy, giờ làm việc, hiệu suất, nghỉ máy, **số máy có sẵn** (cột Machine use for PDN) |

Công cụ **không cần SQL**: mọi dữ liệu đã nằm trong file Data Conso, Power BI chỉ đọc file đó. Khi cần số mới: Refresh All trong Excel, lưu file, rồi Refresh trong Power BI.

## 2. Cài đặt (làm một lần)
1. Mở Power BI Desktop > **Transform data** (Power Query).
2. Tạo các **Parameter** theo `00_Parameters.pq` (WorkbookPath, DB2Deduction, DefaultHours, DefaultEff, DefaultOff, DefaultOpr).
3. Với mỗi file `.pq` còn lại: **New Source > Blank Query > Advanced Editor**, dán nội dung, đặt tên query **đúng tên file** (không có đuôi `.pq`): `Setup`, `Plan`, `StyleMachine`, `DailyDemand`, `Calendar`, `MissingStyles`.
4. Với `Plan`, `StyleMachine`, `Setup`: nhấp phải > bỏ tick **Enable load** cho `StyleMachine` (chỉ là bảng trung gian). Các bảng khác để Load.
5. Nếu Power BI hỏi quyền (Privacy level): chọn **Ignore privacy levels** hoặc đặt file là *Organizational*.
6. **Close & Apply**.
7. Tab **Model**: tạo quan hệ `Setup[MachineCode]` → `DailyDemand[MachineCode]` và `Calendar[Date]` → `DailyDemand[Date]` (một-nhiều, một chiều).
8. Tạo các measure trong `Measures.dax` (bảng DailyDemand).

## 3. Trang báo cáo gợi ý
**Trang 1 - Daily Machine Status** (giống bảng Power BI bạn gửi)
- Visual **Matrix**: Rows = `Setup[MachineCode]`, `Setup[Machine Name]`; Columns = `Calendar[Month]`, `Calendar[Day]`; Values = `Remaining`.
- Format: tắt *Row subtotals* (cột Total theo hàng không có ý nghĩa), giữ *Column subtotals* = dòng **Total**; ô âm màu đỏ (Conditional formatting, quy tắc trong cuối `Measures.dax`); banded rows.
- Slicer: `Calendar[Date]` (Between), `Setup[MachineCode]`, `DailyDemand[Unit]`, `DailyDemand[Customer]`.

**Trang 2 - Tổng quan**: 4 thẻ KPI (`Machines Short`, `Short Machine-Days`, `Peak Demand (day)`, `Available`), biểu đồ cột chồng `Demand (fractional)` theo `Calendar[Date]` và `DailyDemand[Unit]`, đường `Available` (chọn 1 máy bằng slicer).

**Trang 3 - Chi tiết**: bảng `Date, Unit, Line, Style, MachineCode, Qty, SAM, Demand` từ `DailyDemand` (drill-through từ Trang 1: kéo `Setup[MachineCode]` vào vùng Drill through).

**Trang 4 - Missing styles**: bảng `MissingStyles` (Rank, Style, FirstLoadingDate, DaysToLoad, Customer, Unit, Lines, PlanQty), đã sắp theo ngày lên chuyền gần nhất.

## 4. Quy tắc tính (giống công cụ Non C&M Calculation)
- Số máy cần (từng style, từng ngày, từng máy) = `Qty × (SAM ÷ số người) ÷ (giờ × 60) ÷ (hiệu suất − nghỉ máy)`.
- SAM của style trên một máy = tổng SAM các công đoạn dùng máy đó; nguồn DB2 (Costing) bị trừ `DB2Deduction` %.
- Số người, giờ, hiệu suất, nghỉ máy lấy từ `Machine Set up`; để trống thì dùng giá trị mặc định (parameter). Hiệu suất / nghỉ máy ghi 0–1 hoặc 0–100 đều được.
- Còn lại = số máy có sẵn − nhu cầu **làm tròn lên số máy nguyên** (theo từng máy, từng ngày). Máy không có số có sẵn trong `Machine Set up` không hiện.
- Tên máy: bỏ ký tự tiếng Trung, viết hoa chữ đầu mỗi từ (`Text.Proper`, nên chữ viết tắt như MC thành Mc; công cụ HTML giữ nguyên chữ viết tắt).

## 5. Hạn chế
- Chưa thử trong Power BI Desktop: nếu một truy vấn báo lỗi, gửi lại thông báo lỗi để sửa.
- Chưa có bộ lọc Loại thao tác (CM) và chế độ HC; chỉ phần Máy.
- Gộp nhiều máy thành một nhóm (tính năng "Gộp máy" của công cụ) chưa có.
- Tên cột trong file Data Conso phải đúng như bảng ở mục 1.

## 6. Kiểm tra
Đã tính lại công thức này bằng Python trên file Data Conso thật và so với công cụ Non C&M: 34 loại máy ngày 19/12/2026, **không lệch máy nào**. Phần kiểm tra chỉ chứng minh công thức; cú pháp M / DAX chưa chạy thử trong Power BI Desktop.

Ví dụ tính tay:
Máy A: 2 người/máy, 20 giờ, hiệu suất 100 %, nghỉ máy 20 %, có sẵn 19. Ngày 07/12 có style S1 480 đôi (SAM A = 15) và S2 96 đôi (SAM A = 4):
`480 × (15 ÷ 2) ÷ (20 × 60 × 0,8) + 96 × (4 ÷ 2) ÷ 960 = 3,75 + 0,2 = 3,95` → làm tròn 4 → Remaining = `19 − 4 = 15` (công cụ Non C&M hiện cùng số 15).

---

# English summary
A set of **Power Query (M) queries + DAX measures**, not a `.pbix` (a binary only Power BI Desktop can write; this package has **not been opened in Power BI Desktop**, which is not available here). Same rules as the *Non C&M Calculation* tool.
1. Create the parameters of `00_Parameters.pq`; 2. one blank query per `.pq` file named exactly as the file (`Setup`, `Plan`, `StyleMachine` (disable load), `DailyDemand`, `Calendar`, `MissingStyles`); 3. Close & Apply; 4. relationships `Setup[MachineCode]` → `DailyDemand[MachineCode]`, `Calendar[Date]` → `DailyDemand[Date]`; 5. measures of `Measures.dax`.
The matrix page (rows machine code + name, columns month + day, values `Remaining`, red negatives, Total row) copies your Power BI "Daily Machine Status" table. Remaining = available − demand rounded up to whole machines, per machine and day. Missing styles page lists plan styles with no machine data, ranked by first loading date. Data refresh: Refresh All in Excel, save, then Refresh in Power BI.
