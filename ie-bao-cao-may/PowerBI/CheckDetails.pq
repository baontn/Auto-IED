// CheckDetails: paste into Home > New source > Blank query > Advanced editor. Needs the parameter DataFolder (see DataFolder.pq).
let
    Source = Csv.Document(File.Contents(DataFolder & "\powerbi\CheckDetails.csv"), [Delimiter = ",", Encoding = 65001, QuoteStyle = QuoteStyle.Csv]),
    Headers = Table.PromoteHeaders(Source, [PromoteAllScalars = true]),
    // columns that exist in the CSV are typed; extra columns (open tables) stay text
    Wanted = {
        {"valId", type text},
        {"style", type text},
        {"status", type text},
        {"pu", type text},
        {"machine", type text},
        {"group", type text},
        {"db", Int64.Type},
        {"lay", Int64.Type},
        {"diff", Int64.Type},
        {"result", type text}
    },
    Present = List.Select(Wanted, each List.Contains(Table.ColumnNames(Headers), _{0})),
    Typed = Table.TransformColumnTypes(Headers, Present, "en-US")
in
    Typed
