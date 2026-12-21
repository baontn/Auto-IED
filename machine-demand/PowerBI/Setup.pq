// Query name: Setup   (1 dòng = 1 loại máy / one row per machine type)
// Nguồn: bảng Sheet2Table3 trong sheet "Machine Set up" của file Data Conso.
// Source: table Sheet2Table3 (sheet "Machine Set up") of the Data Conso file.
let
    Src   = Excel.Workbook(File.Contents(WorkbookPath), true, true),
    T     = Src{[Item = "Sheet2Table3", Kind = "Table"]}[Data],
    Need  = {"MachineCode", "MachineName", "Operator/Machines", "Working hours", "Efficiency", "Off-time", "Machine use for PDN"},
    Sel   = Table.SelectColumns(T, Need, MissingField.UseNull),
    Ren   = Table.RenameColumns(Sel, {{"Operator/Machines", "Opr"}, {"Working hours", "Hours"}, {"Efficiency", "EffRaw"}, {"Off-time", "OffRaw"}, {"Machine use for PDN", "Available"}}),
    Code  = Table.TransformColumns(Ren, {{"MachineCode", each Text.Upper(Text.Trim(Text.From(_))), type text}}),
    Rows  = Table.SelectRows(Code, each [MachineCode] <> null and [MachineCode] <> ""),
    // % ghi dạng 1 / 0.2 hoặc 100 / 20 đều được: <= 1 coi là phần trăm dạng thập phân
    Frac  = (v as any, def as number) as number =>
                let n = try Number.From(v) otherwise null
                in if n = null then def / 100 else if n <= 1 then n else n / 100,
    Num   = (v as any, def as number) as number =>
                let n = try Number.From(v) otherwise null in if n = null or n <= 0 then def else n,
    // Tên máy: bỏ ký tự Trung Quốc, viết hoa chữ đầu / remove Chinese characters, proper case
    Clean = (s as any) as text =>
                let t = if s = null then "" else Text.From(s),
                    a = Text.Select(t, {"A".."Z", "a".."z", "0".."9", " ", "/", "-", "&", "(", ")", ",", ".", "_"}),
                    b = Text.Trim(Text.Replace(Text.Replace(a, "( )", ""), "()", ""))
                in Text.Proper(b),
    Calc  = Table.AddColumn(Rows, "Machine Name", each Clean([MachineName]), type text),
    A1    = Table.AddColumn(Calc, "Operators", each Num([Opr], DefaultOpr), type number),
    A2    = Table.AddColumn(A1, "WorkHours", each Num([Hours], DefaultHours), type number),
    A3    = Table.AddColumn(A2, "Eff", each Frac([EffRaw], DefaultEff), type number),
    A4    = Table.AddColumn(A3, "Off", each Frac([OffRaw], DefaultOff), type number),
    A5    = Table.AddColumn(A4, "AvailableMC", each let n = try Number.From([Available]) otherwise null in if n = null then 0 else n, type number),
    Out   = Table.SelectColumns(A5, {"MachineCode", "Machine Name", "Operators", "WorkHours", "Eff", "Off", "AvailableMC"}),
    Dedup = Table.Distinct(Out, {"MachineCode"})
in
    Dedup
