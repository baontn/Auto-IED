// StyleList: distinct planned styles. Load: connection only.
let
    Col  = Table.SelectColumns(PlanDaily, {"Style_Code"}),
    Ren  = Table.RenameColumns(Col, {{"Style_Code", "StyleNo"}}),
    Trim = Table.TransformColumns(Ren, {{"StyleNo", each Text.Trim(Text.From(_)), type text}}),
    NoBl = Table.SelectRows(Trim, each [StyleNo] <> null and [StyleNo] <> ""),
    Uniq = Table.Distinct(NoBl, {"StyleNo"})
in
    Uniq
