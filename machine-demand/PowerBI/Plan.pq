// Query name: Plan   (1 dòng = 1 chuyền + 1 ngày + 1 style / one row per line, day and style)
// Nguồn: bảng PlanDaily (sheet "Plan") của file Data Conso.
let
    Src   = Excel.Workbook(File.Contents(WorkbookPath), true, true),
    T     = Src{[Item = "PlanDaily", Kind = "Table"]}[Data],
    Sel   = Table.SelectColumns(T, {"Unit", "Line", "cust_name_short", "Plan_Date", "Style_Code", "Plan_Qty"}, MissingField.UseNull),
    Typed = Table.TransformColumnTypes(Sel, {{"Unit", type text}, {"Line", type text}, {"cust_name_short", type text}, {"Plan_Date", type date}, {"Style_Code", type text}, {"Plan_Qty", type number}}),
    Ren   = Table.RenameColumns(Typed, {{"cust_name_short", "Customer"}, {"Plan_Date", "Date"}, {"Style_Code", "Style"}, {"Plan_Qty", "Qty"}}),
    Key   = Table.AddColumn(Ren, "StyleKey", each Text.Upper(Text.Trim([Style])), type text),
    Keep  = Table.SelectRows(Key, each [Date] <> null and [Qty] <> null and [Qty] > 0 and [StyleKey] <> "")
in
    Keep
