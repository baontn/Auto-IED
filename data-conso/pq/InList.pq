// Function: 'A','B','C' text for a SQL IN (...) list (single quotes doubled)
(styles as list) as text =>
    Text.Combine(List.Transform(styles, each "'" & Text.Replace(Text.From(_), "'", "''") & "'"), ",")
