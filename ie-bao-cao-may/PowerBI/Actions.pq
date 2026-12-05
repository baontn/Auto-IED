// Actions: paste into Home > New source > Blank query > Advanced editor. Needs the parameter DataFolder (see DataFolder.pq).
let
    Source = Csv.Document(File.Contents(DataFolder & "\powerbi\Actions.csv"), [Delimiter = ",", Encoding = 65001, QuoteStyle = QuoteStyle.Csv]),
    Headers = Table.PromoteHeaders(Source, [PromoteAllScalars = true]),
    // columns that exist in the CSV are typed; extra columns (open tables) stay text
    Wanted = {
        {"id", type text},
        {"group", type text},
        {"type", type text},
        {"qty", Int64.Type},
        {"from", type text},
        {"to", type text},
        {"pu", type text},
        {"line", type text},
        {"style", type text},
        {"n", Int64.Type},
        {"status", type text},
        {"note", type text},
        {"by", type text},
        {"at", type datetime}
    },
    Present = List.Select(Wanted, each List.Contains(Table.ColumnNames(Headers), _{0})),
    Typed = Table.TransformColumnTypes(Headers, Present, "en-US")
in
    Typed
