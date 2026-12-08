// Reviews: paste into Home > New source > Blank query > Advanced editor. Needs the parameter DataFolder (see DataFolder.pq).
let
    Source = Csv.Document(File.Contents(DataFolder & "\powerbi\Reviews.csv"), [Delimiter = ",", Encoding = 65001, QuoteStyle = QuoteStyle.Csv]),
    Headers = Table.PromoteHeaders(Source, [PromoteAllScalars = true]),
    // columns that exist in the CSV are typed; extra columns (open tables) stay text
    Wanted = {
        {"key", type text},
        {"line", type text},
        {"pu", type text},
        {"fromStyle", type text},
        {"toStyle", type text},
        {"group", type text},
        {"decision", type text},
        {"qty", Int64.Type},
        {"prepDays", Int64.Type},
        {"loadDate", type date},
        {"reason", type text},
        {"by", type text},
        {"at", type datetime}
    },
    Present = List.Select(Wanted, each List.Contains(Table.ColumnNames(Headers), _{0})),
    Typed = Table.TransformColumnTypes(Headers, Present, "en-US")
in
    Typed
