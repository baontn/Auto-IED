// MachineCodeLookup: machine name -> machine code, from the table Sheet2Table on sheet "Sheet2"
// (column MachineCode = A, MachineName = B, same as the VBA). Load: connection only.
let
    Src  = Excel.CurrentWorkbook(){[Name = "Sheet2Table"]}[Content],
    Typ  = Table.TransformColumns(Src, {{"MachineCode", each if _ = null then "" else Text.Trim(Text.From(_)), type text},
                                        {"MachineName", each if _ = null then "" else Text.Trim(Text.From(_)), type text}}),
    NoBl = Table.SelectRows(Typ, each [MachineName] <> ""),
    // only printable ASCII is kept, everything else becomes "?" (same as ReplaceNonASCIICharacters of the VBA)
    Proc = Table.AddColumn(NoBl, "ProcessedMachineName", each
              Text.Combine(List.Transform(Text.ToList([MachineName]),
                  (c) => let n = Character.ToNumber(c) in if n >= 32 and n <= 126 then c else "?")), type text),
    // the VBA takes the FIRST match, so keep the first row of each name
    Uniq = Table.Distinct(Proc, {"ProcessedMachineName"})
in
    Uniq
