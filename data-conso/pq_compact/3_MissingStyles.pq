// Query name: MissingStyles  (needs the queries PlanDaily and DataConso). Load To: Table, worksheet "Missing Styles" A1
let
    Found = List.Buffer(List.Transform(DataConso[StyleNo], each if _ = null then "" else Text.Upper(Text.Trim(_)))),
    Styles = Table.Distinct(Table.RenameColumns(Table.SelectColumns(PlanDaily, {"Style_Code"}), {{"Style_Code", "StyleNo"}})),
    Miss = Table.SelectRows(Styles, each not List.Contains(Found, Text.Upper(Text.Trim(_[StyleNo])))),
    Add = Table.AddColumn(Miss, "Status", each "Not found in any database (DB3, DB1, DB2)", type text),
    Result = if Table.IsEmpty(Add) then #table(type table [StyleNo = text, Status = text], {{"All styles found", ""}}) else Add
in
    Result
