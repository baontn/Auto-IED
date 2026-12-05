// DataConso: operations of every planned style joined to the plan rows. Load: table on sheet "Data Conso".
// MachineCode empty = machine name not found in Sheet2Table (the VBA painted these cells red; use a
// conditional format: MachineCode is blank).
let
    Ops     = Table.AddColumn(Table.Combine({DB3_Results, DB1_Results, DB2_Results}), "K", each StyleKey([StyleNo]), type text),
    Plan    = Table.AddColumn(PlanDaily, "PK", each StyleKey([Style_Code]), type text),
    Join    = Table.NestedJoin(Ops, {"K"}, Plan, {"PK"}, "P", JoinKind.LeftOuter),
    Exp     = Table.ExpandTableColumn(Join, "P", {"Unit", "Line", "cust_name_short", "Plan_Date", "Plan_Qty"},
                                      {"Unit", "Line", "Customer", "Plan_Date", "Plan_Qty"}),
    OpSort  = Table.AddColumn(Exp, "OpSort", each try Number.FromText([OperationNo]) otherwise 0, type number),
    Sorted  = Table.Sort(OpSort, {{"Unit", Order.Ascending}, {"Line", Order.Ascending}, {"Plan_Date", Order.Ascending},
                                  {"StyleNo", Order.Ascending}, {"OpSort", Order.Ascending}}),
    Cols    = Table.SelectColumns(Sorted, {"Unit", "Line", "Customer", "Plan_Date", "Plan_Qty", "StyleNo", "OperationNo",
                                           "OperationName", "BaseSAM", "MachineCode", "CM", "Machine", "DataSource"}),
    Typed   = Table.TransformColumnTypes(Cols, {{"Unit", type text}, {"Line", type text}, {"Customer", type text},
                {"Plan_Date", type date}, {"Plan_Qty", type number}})
in
    Typed
