// Query name: DailyDemand   (bảng sự kiện: 1 dòng = ngày x chuyền x style x loại máy / fact table)
// Số máy cần = Qty x (SAM / số người) / (giờ x 60) / ((hiệu suất - nghỉ máy)), điều kiện lấy từ Setup.
// Machines needed = Qty x (SAM / operators) / (hours x 60) / (efficiency - off-time)
let
    J1    = Table.NestedJoin(Plan, {"StyleKey"}, StyleMachine, {"StyleKey"}, "SM", JoinKind.Inner),
    E1    = Table.ExpandTableColumn(J1, "SM", {"MachineCode", "SAM"}),
    J2    = Table.NestedJoin(E1, {"MachineCode"}, Setup, {"MachineCode"}, "SU", JoinKind.LeftOuter),
    E2    = Table.ExpandTableColumn(J2, "SU", {"Operators", "WorkHours", "Eff", "Off"}),
    // máy không có trong Setup: dùng giá trị mặc định (nhưng không có số máy có sẵn nên không hiện trên Machine Status)
    Fill  = Table.TransformColumns(E2, {{"Operators", each _ ?? DefaultOpr, type number}, {"WorkHours", each _ ?? DefaultHours, type number}, {"Eff", each _ ?? DefaultEff / 100, type number}, {"Off", each _ ?? DefaultOff / 100, type number}}),
    Dem   = Table.AddColumn(Fill, "Demand", each [Qty] * ([SAM] / [Operators]) / ([WorkHours] * 60) / ([Eff] - [Off]), type number),
    Out   = Table.SelectColumns(Dem, {"Date", "Unit", "Line", "Customer", "Style", "MachineCode", "Qty", "SAM", "Demand"})
in
    Out
