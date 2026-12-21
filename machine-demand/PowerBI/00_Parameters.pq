// Tạo 4 PARAMETER trong Power Query (Home > Manage Parameters > New Parameter) / Create these 4 parameters.
// Tên phải đúng như dưới đây / names must match exactly.
//
// 1) WorkbookPath   Type Text     ví dụ / e.g.  D:\IE\DataConso_PowerQuery.xlsm   (file Data Conso đã Refresh All / the refreshed Data Conso file)
// 2) DB2Deduction   Type Decimal  20      (% SAM của Costing/DB2 bị trừ trước khi tính, giống công cụ Non C&M / same as the tool)
// 3) DefaultHours   Type Decimal  8       (giờ làm việc nếu sheet Machine Set up để trống / used when the setup sheet is blank)
// 4) DefaultEff     Type Decimal  85      (% hiệu suất mặc định)
// 5) DefaultOff     Type Decimal  0       (% nghỉ máy mặc định)
// 6) DefaultOpr     Type Decimal  1       (số người/máy mặc định)
//
// Mỗi dòng dưới đây là nội dung của một parameter (Advanced Editor):
"D:\IE\DataConso_PowerQuery.xlsm" meta [IsParameterQuery = true, Type = "Text", IsParameterQueryRequired = true]
// DB2Deduction:  20 meta [IsParameterQuery = true, Type = "Number", IsParameterQueryRequired = true]
// DefaultHours:  8  meta [IsParameterQuery = true, Type = "Number", IsParameterQueryRequired = true]
// DefaultEff:    85 meta [IsParameterQuery = true, Type = "Number", IsParameterQueryRequired = true]
// DefaultOff:    0  meta [IsParameterQuery = true, Type = "Number", IsParameterQueryRequired = true]
// DefaultOpr:    1  meta [IsParameterQuery = true, Type = "Number", IsParameterQueryRequired = true]
