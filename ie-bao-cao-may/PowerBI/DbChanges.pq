// DbChanges: paste into Home > New source > Blank query > Advanced editor. Needs the parameter DataFolder (see DataFolder.pq).
let
    Source = Csv.Document(File.Contents(DataFolder & "\powerbi\DbChanges.csv"), [Delimiter = ",", Encoding = 65001, QuoteStyle = QuoteStyle.Csv]),
    Headers = Table.PromoteHeaders(Source, [PromoteAllScalars = true]),
    // columns that exist in the CSV are typed; extra columns (open tables) stay text
    Wanted = {
        {"week", type date},
        {"savedAt", type datetime},
        {"savedDate", type date},
        {"by", type text},
        {"style", type text},
        {"pu", type text},
        {"line", type text},
        {"kind", type text},
        {"source", type text},
        {"file", type text},
        {"before", Int64.Type},
        {"after", Int64.Type},
        {"codes", Int64.Type}
    },
    Present = List.Select(Wanted, each List.Contains(Table.ColumnNames(Headers), _{0})),
    Typed = Table.TransformColumnTypes(Headers, Present, "en-US")
in
    Typed
