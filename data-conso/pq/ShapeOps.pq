// Function: bring a database result to the common layout (adds Machine / MachineCode when missing)
(t as table, src as text) as table =>
let
    A = if Table.HasColumns(t, "Machine")     then t else Table.AddColumn(t, "Machine", each null, type text),
    B = if Table.HasColumns(A, "MachineCode") then A else Table.AddColumn(A, "MachineCode", each null, type text),
    C = Table.AddColumn(B, "DataSource", each src, type text),
    D = Table.SelectColumns(C, {"StyleNo", "OperationNo", "OperationName", "BaseSAM", "MachineCode", "CM", "Machine", "DataSource"}),
    E = Table.TransformColumnTypes(D, {{"StyleNo", type text}, {"OperationNo", type text}, {"OperationName", type text},
            {"BaseSAM", type number}, {"MachineCode", type text}, {"CM", type text}, {"Machine", type text}, {"DataSource", type text}})
in
    E
