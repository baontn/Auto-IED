# Power BI cho IE Báo cáo máy (v7.39) / Power BI for IE Báo cáo máy

## Tiếng Việt

**Ý tưởng:** công cụ ghi 7 bảng phẳng (CSV) vào `data\powerbi\`. Power BI Desktop đọc các file này. Không có dữ liệu nào rời khỏi máy; file `.pbix` do bạn tự tạo một lần, sau đó chỉ bấm **Refresh** mỗi tuần.

### Làm một lần
1. Trong IE Báo cáo máy: tab **Nhật ký** (Activity) > thẻ **Xuất dữ liệu cho Power BI** > **Xuất cho Power BI**. (Cần đã chọn thư mục `data`.)
2. Mở Power BI Desktop > **Transform data** (Power Query).
3. Tạo tham số: *Manage parameters > New parameter*, tên `DataFolder`, kiểu Text, giá trị là đường dẫn thư mục `data` (ví dụ `\\server\share\data`). Xem `DataFolder.pq`.
4. Với mỗi file `.pq` trong thư mục này: *New source > Blank query > Advanced editor*, dán nội dung, đặt tên query đúng tên file (Checks, CheckDetails, DbChanges, PlanEvents, Reviews, Actions, Variations).
5. **Close & Apply**. Trong *Model* nối: `Checks[valId]` 1 → nhiều `CheckDetails[valId]`.
6. Dán các measure bên dưới (New measure) rồi kéo thả biểu đồ.

### Làm mỗi tuần
Bấm **Xuất cho Power BI** trong công cụ, rồi **Refresh** trong Power BI.

### Các bảng
| Bảng | Nội dung | Khóa / ghi chú |
|---|---|---|
| Checks | mỗi lần kiểm layout (Đạt / Chấp nhận / Không đạt) | `valId`, `savedDate` |
| CheckDetails | từng dòng máy của lần kiểm | `valId` |
| DbChanges | thay đổi MACHINE DATABASE đã lưu (theo tuần, PU) | `week` = thứ Hai |
| PlanEvents | các lần đổi mã trên line, kèm nhãn Không đổi / Lặp lại / Dễ đổi / Mới | `date`, `line`, `statusName` |
| Reviews | quyết định của IE Tech | `key` = line\|mã cũ\|mã mới\|nhóm |
| Actions | hành động thiếu máy (bản mới nhất của mỗi `id`) | `status` |
| Variations | nhật ký biến động của Layout Check | |

### Measure gợi ý (DAX)
```
Styles changed = DISTINCTCOUNT ( DbChanges[style] )
Styles changed NEW = CALCULATE ( DISTINCTCOUNT ( DbChanges[style] ), DbChanges[kind] = "NEW" )
Pass rate = DIVIDE ( CALCULATE ( COUNTROWS ( Checks ), Checks[status] IN { "PASS", "ACCEPTED" } ), COUNTROWS ( Checks ) )
Easy changeovers = CALCULATE ( COUNTROWS ( PlanEvents ), PlanEvents[status] = "EASY" )
New changeovers = CALCULATE ( COUNTROWS ( PlanEvents ), PlanEvents[status] = "NEW" )
```
Biểu đồ gợi ý: cột chồng `DbChanges[week]` x `pu`; cột chồng `PlanEvents[date]` x `statusName`; thẻ Pass rate theo PU.

### Lưu ý
- Tên cột cố định; bảng Reviews / Actions / Variations có thể có thêm cột khi công cụ thêm trường mới (chúng được giữ là text).
- Làm mới tự động trên Power BI Service từ thư mục mạng cần *on-premises data gateway* và đưa dữ liệu lên đám mây: hỏi IT trước.
- Kế hoạch (PlanEvents) lấy từ kế hoạch đang mở trong công cụ lúc xuất; Compatible (Dễ đổi) cần đã quét layout.

## English

**Idea:** the tool writes 7 flat tables (CSV) into `data\powerbi\`; Power BI Desktop reads them. Nothing leaves the PC. You build the `.pbix` once, then press **Refresh** every week.

**Once:** (1) IE Báo cáo máy > **Activity** tab > card **Export data for Power BI** > **Export for Power BI** (the `data` folder must be selected). (2) Power BI Desktop > Transform data. (3) New parameter `DataFolder` (Text) = path of the `data` folder. (4) For each `.pq` file: New source > Blank query > Advanced editor, paste, name the query like the file. (5) Close & Apply, relate `Checks[valId]` (1) to `CheckDetails[valId]` (many). (6) Add the measures above and build the visuals.

**Weekly:** Export for Power BI in the tool, then Refresh in Power BI.

Notes: column names are fixed (open tables keep extra columns as text); scheduled refresh in Power BI Service from a network folder needs an on-premises data gateway and puts company data in the cloud (ask IT first); PlanEvents comes from the plan open in the tool at export time, and Easy needs a layout scan.
