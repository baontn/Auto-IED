// Query name: MissingStyles   (style có trong kế hoạch nhưng chưa có dữ liệu máy, xếp theo ngày lên chuyền đầu tiên gần nhất)
let
    Have  = Table.Distinct(Table.SelectColumns(StyleMachine, {"StyleKey"})),
    J     = Table.NestedJoin(Plan, {"StyleKey"}, Have, {"StyleKey"}, "H", JoinKind.LeftAnti),
    G     = Table.Group(J, {"StyleKey"}, {
                {"Style", each List.First([Style]), type text},
                {"FirstLoadingDate", each List.Min([Date]), type date},
                {"Customer", each Text.Combine(List.Distinct(List.Transform([Customer], each _ ?? "")), ", "), type text},
                {"Unit", each Text.Combine(List.Distinct(List.Transform([Unit], each _ ?? "")), ", "), type text},
                {"Lines", each Text.Combine(List.Distinct(List.Transform([Line], each _ ?? "")), ", "), type text},
                {"PlanQty", each List.Sum([Qty]), type number}}),
    Reord = Table.ReorderColumns(G, {"StyleKey", "Style", "FirstLoadingDate", "Customer", "Unit", "Lines", "PlanQty"}),
    Sort  = Table.Sort(Reord, {{"FirstLoadingDate", Order.Ascending}, {"Style", Order.Ascending}}),
    Rank  = Table.AddIndexColumn(Sort, "Rank", 1, 1, Int64.Type),
    Days  = Table.AddColumn(Rank, "DaysToLoad", each Duration.Days([FirstLoadingDate] - Date.From(DateTime.LocalNow())), Int64.Type)
in
    Days
