// MissingStyles: planned styles found in none of the 3 databases. Load: table on sheet "Missing Styles".
let
    Found = List.Buffer(List.Transform(Table.Combine({DB3_Results, DB1_Results, DB2_Results})[StyleNo], StyleKey)),
    Miss  = Table.SelectRows(StyleList, each not List.Contains(Found, StyleKey([StyleNo]))),
    Add   = Table.AddColumn(Miss, "Status", each "Not found in any database (DB3, DB1, DB2)", type text),
    Result = if Table.IsEmpty(Add)
             then #table(type table [StyleNo = text, Status = text], {{"All styles found", ""}})
             else Add
in
    Result
