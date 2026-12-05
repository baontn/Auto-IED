// Variations: paste into Home > New source > Blank query > Advanced editor. Needs the parameter DataFolder (see DataFolder.pq).
let
    Source = Csv.Document(File.Contents(DataFolder & "\powerbi\Variations.csv"), [Delimiter = ",", Encoding = 65001, QuoteStyle = QuoteStyle.Csv]),
    Headers = Table.PromoteHeaders(Source, [PromoteAllScalars = true]),
    // columns that exist in the CSV are typed; extra columns (open tables) stay text
    Wanted = {
        {"style", type text},
        {"action", type text},
        {"pu", type text},
        {"by", type text},
        {"at", type datetime},
        {"savedDate", type date}
    },
    Present = List.Select(Wanted, each List.Contains(Table.ColumnNames(Headers), _{0})),
    Typed = Table.TransformColumnTypes(Headers, Present, "en-US")
in
    Typed
