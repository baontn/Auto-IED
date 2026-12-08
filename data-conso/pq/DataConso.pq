// DataConso: operations of every planned style (one row per style and operation, NOT joined to the plan, so the sheet stays small).
// Load: table on sheet "Data Conso". The plan itself is loaded from PlanDaily to the sheet "Plan".
// MachineCode empty = machine name not found in Sheet2Table.
let
    Ops    = Table.Combine({DB3_Results, DB1_Results, DB2_Results}),
    OpSort = Table.AddColumn(Ops, "OpSort", each try Number.FromText([OperationNo]) otherwise 0, type number),
    Sorted = Table.Sort(OpSort, {{"StyleNo", Order.Ascending}, {"OpSort", Order.Ascending}}),
    Result = Table.RemoveColumns(Sorted, {"OpSort"})
in
    Result
