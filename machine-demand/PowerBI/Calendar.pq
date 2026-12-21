// Query name: Calendar   (các ngày có kế hoạch / days that have a plan)
let
    D     = Table.Distinct(Table.SelectColumns(Plan, {"Date"})),
    Sort  = Table.Sort(D, {{"Date", Order.Ascending}}),
    Mon   = Table.AddColumn(Sort, "Month", each Date.ToText([Date], "MMM yyyy"), type text),
    MonN  = Table.AddColumn(Mon, "MonthStart", each Date.StartOfMonth([Date]), type date),
    Day   = Table.AddColumn(MonN, "Day", each Date.Day([Date]), Int64.Type),
    WD    = Table.AddColumn(Day, "Weekday", each Date.ToText([Date], "ddd"), type text),
    Wk    = Table.AddColumn(WD, "WeekStart", each Date.StartOfWeek([Date], Day.Monday), type date)
in
    Wk
