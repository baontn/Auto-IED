// Checks: paste into Home > New source > Blank query > Advanced editor. Needs the parameter DataFolder (see DataFolder.pq).
let
    Source = Csv.Document(File.Contents(DataFolder & "\powerbi\Checks.csv"), [Delimiter = ",", Encoding = 65001, QuoteStyle = QuoteStyle.Csv]),
    Headers = Table.PromoteHeaders(Source, [PromoteAllScalars = true]),
    // columns that exist in the CSV are typed; extra columns (open tables) stay text
    Wanted = {
        {"valId", type text},
        {"style", type text},
        {"status", type text},
        {"pu", type text},
        {"user", type text},
        {"role", type text},
        {"savedAt", type datetime},
        {"savedDate", type date},
        {"layoutType", type text},
        {"layoutFiles", type text},
        {"selfCheck", type text},
        {"groupDiffCount", Int64.Type},
        {"comment", type text}
    },
    Present = List.Select(Wanted, each List.Contains(Table.ColumnNames(Headers), _{0})),
    Typed = Table.TransformColumnTypes(Headers, Present, "en-US")
in
    Typed
