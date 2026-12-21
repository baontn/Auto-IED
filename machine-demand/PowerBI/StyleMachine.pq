// Query name: StyleMachine   (SAM của mỗi style trên mỗi loại máy / SAM per style and machine type)
// Nguồn: bảng DataConso (sheet "Data Conso"). SAM của DataSource DB2 (Costing) bị trừ DB2Deduction %.
// Dòng không có mã máy hoặc SAM <= 0 bị bỏ (giống công cụ Non C&M Calculation, chế độ Máy).
let
    Src   = Excel.Workbook(File.Contents(WorkbookPath), true, true),
    T     = Src{[Item = "DataConso", Kind = "Table"]}[Data],
    Sel   = Table.SelectColumns(T, {"StyleNo", "MachineCode", "BaseSAM", "DataSource"}, MissingField.UseNull),
    Key   = Table.AddColumn(Sel, "StyleKey", each Text.Upper(Text.Trim(Text.From([StyleNo]))), type text),
    Code  = Table.AddColumn(Key, "Code", each Text.Upper(Text.Trim(Text.From([MachineCode] ?? ""))), type text),
    Sam   = Table.AddColumn(Code, "SAM", each
                let b = try Number.From([BaseSAM]) otherwise 0,
                    isDb2 = Text.Upper(Text.Trim(Text.From([DataSource] ?? ""))) = "DB2"
                in if isDb2 then b * (1 - DB2Deduction / 100) else b, type number),
    Rows  = Table.SelectRows(Sam, each [StyleKey] <> "" and [Code] <> "" and [SAM] > 0),
    Grp   = Table.Group(Rows, {"StyleKey", "Code"}, {{"SAM", each List.Sum([SAM]), type number}}),
    Out   = Table.RenameColumns(Grp, {{"Code", "MachineCode"}})
in
    Out
