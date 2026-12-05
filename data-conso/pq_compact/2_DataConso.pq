// Query name: DataConso  (self-contained except PlanDaily). Load To: Table, existing worksheet "Data Conso" A1
let
    Settings =
    [
        PlanServer = "192.168.46.243",
        PlanDb     = "CAPS_CMVN",
        MainServer = "192.168.48.34",
        Db3        = "ETSDB_CAVLM",
        Db1        = "CrystalMartinReport",
        DaysBack   = 5,
        MonthsAhead = 4
    ],
    StyleKey =
    (s as nullable text) as text => if s = null then "" else Text.Upper(Text.Trim(s)),
    InList =
    (styles as list) as text =>
        Text.Combine(List.Transform(styles, each "'" & Text.Replace(Text.From(_), "'", "''") & "'"), ","),
    EmptyOps =
    #table(
        type table [StyleNo = text, OperationNo = text, OperationName = text, BaseSAM = number,
                    MachineCode = text, CM = text, Machine = text, DataSource = text],
        {}),
    ShapeOps =
    (t as table, src as text) as table =>
    let
        A = if Table.HasColumns(t, "Machine")     then t else Table.AddColumn(t, "Machine", each null, type text),
        B = if Table.HasColumns(A, "MachineCode") then A else Table.AddColumn(A, "MachineCode", each null, type text),
        C = Table.AddColumn(B, "DataSource", each src, type text),
        D = Table.SelectColumns(C, {"StyleNo", "OperationNo", "OperationName", "BaseSAM", "MachineCode", "CM", "Machine", "DataSource"}),
        E = Table.TransformColumnTypes(D, {{"StyleNo", type text}, {"OperationNo", type text}, {"OperationName", type text},
                {"BaseSAM", type number}, {"MachineCode", type text}, {"CM", type text}, {"Machine", type text}, {"DataSource", type text}})
    in
        E,
    StyleList =
    let
        Col  = Table.SelectColumns(PlanDaily, {"Style_Code"}),
        Ren  = Table.RenameColumns(Col, {{"Style_Code", "StyleNo"}}),
        Trim = Table.TransformColumns(Ren, {{"StyleNo", each Text.Trim(Text.From(_)), type text}}),
        NoBl = Table.SelectRows(Trim, each [StyleNo] <> null and [StyleNo] <> ""),
        Uniq = Table.Distinct(NoBl, {"StyleNo"})
    in
        Uniq,
    MachineCodeLookup =
    let
        Src  = Excel.CurrentWorkbook(){[Name = "Sheet2Table"]}[Content],
        Typ  = Table.TransformColumns(Src, {{"MachineCode", each if _ = null then "" else Text.Trim(Text.From(_)), type text},
                                            {"MachineName", each if _ = null then "" else Text.Trim(Text.From(_)), type text}}),
        NoBl = Table.SelectRows(Typ, each [MachineName] <> ""),
        // only printable ASCII is kept, everything else becomes "?" (same as ReplaceNonASCIICharacters of the VBA)
        Proc = Table.AddColumn(NoBl, "ProcessedMachineName", each
                  Text.Combine(List.Transform(Text.ToList([MachineName]),
                      (c) => let n = Character.ToNumber(c) in if n >= 32 and n <= 126 then c else "?")), type text),
        // the VBA takes the FIRST match, so keep the first row of each name
        Uniq = Table.Distinct(Proc, {"ProcessedMachineName"})
    in
        Uniq,
    DB3_Results =
    let
        Styles = StyleList[StyleNo],
        Result =
            if List.IsEmpty(Styles) then EmptyOps else
            let
                Raw = Sql.Database(Settings[MainServer], Settings[Db3], [
                    Query = "
                        SELECT t.StyleNo, e1.GxNO AS OperationNo, e1.GxCode AS OperationName,
                               e1.SamValue AS BaseSAM, e1.VieKind AS MachineCode, e1.GxType AS CM
                        FROM tbSczzdGxDetail e1
                        LEFT JOIN (SELECT e.StyleNo, e.EffDate, e.sid, e.zdcode,
                                          ROW_NUMBER() OVER (PARTITION BY e.StyleNo ORDER BY e.StyleNo, e.EffDate DESC) AS rs
                                   FROM tbSczzdGxMain e) t
                               ON e1.cnid = t.sid AND t.rs = 1
                        WHERE e1.GxType <> 'S' AND t.StyleNo IN (" & InList(Styles) & ")",
                    CreateNavigationProperties = false])
            in
                ShapeOps(Raw, "DB3")
    in
        Result,
    DB1_Results =
    let
        Found3 = List.Buffer(List.Transform(DB3_Results[StyleNo], StyleKey)),
        Styles = List.Select(StyleList[StyleNo], each not List.Contains(Found3, StyleKey(_))),
        Result =
            if List.IsEmpty(Styles) then EmptyOps else
            let
                Raw = Sql.Database(Settings[MainServer], Settings[Db1], [
                    Query = "
                        SELECT t.StyleNo, e1.GxNO AS OperationNo, e1.GxCode AS OperationName,
                               e1.SamValue AS BaseSAM, e1.VieKind AS MachineCode, e1.GxType AS CM
                        FROM tb_stylegxDetail e1
                        LEFT JOIN (SELECT e.StyleNo, e.EffDate, e.sid,
                                          ROW_NUMBER() OVER (PARTITION BY e.StyleNo ORDER BY e.StyleNo, e.EffDate DESC) AS rs
                                   FROM tb_stylegxMain e) t
                               ON e1.cnid = t.sid AND t.rs = 1
                        WHERE e1.GxType <> 'S' AND t.StyleNo IN (" & InList(Styles) & ")",
                    CreateNavigationProperties = false])
            in
                ShapeOps(Raw, "DB1")
    in
        Result,
    DB2_Results =
    let
        Found = List.Buffer(List.Transform(Table.Combine({DB3_Results, DB1_Results})[StyleNo], StyleKey)),
        Styles = List.Select(StyleList[StyleNo], each not List.Contains(Found, StyleKey(_))),
        Result =
            if List.IsEmpty(Styles) then EmptyOps else
            let
                Raw = Sql.Database(Settings[MainServer], Settings[Db1], [
                    Query = "
                        SELECT t2.StyleNo, t3.OperationNo, t3.OperationName, t3.BaseSAM, t4.CM, t3.Machine
                        FROM (SELECT StyleNo, MAX(IEDDate) AS maxieddate
                              FROM [192.168.36.79].[CMP].dbo.[STMS_Info] GROUP BY StyleNo) t1
                        LEFT JOIN [192.168.36.79].[CMP].dbo.STMS_Info t2 ON t1.StyleNo = t2.StyleNo AND t1.maxieddate = t2.IEDDate
                        LEFT JOIN [192.168.36.79].[CMP].dbo.STMS_Item t3 ON t2.id = t3.InfoID
                        LEFT JOIN [192.168.36.79].[MasterData].dbo.MD_OperationType t4 ON t3.OperationType = t4.gxtype
                        WHERE t4.CM <> 'S' AND t1.StyleNo IN (" & InList(Styles) & ")",
                    CreateNavigationProperties = false]),
                Proc = Table.AddColumn(Raw, "ProcessedMachine", each
                          if [Machine] = null then "" else
                          Text.Combine(List.Transform(Text.ToList(Text.Trim(Text.From([Machine]))),
                              (c) => let n = Character.ToNumber(c) in if n >= 32 and n <= 126 then c else "?")), type text),
                Join = Table.NestedJoin(Proc, {"ProcessedMachine"}, MachineCodeLookup, {"ProcessedMachineName"}, "Lk", JoinKind.LeftOuter),
                Exp  = Table.ExpandTableColumn(Join, "Lk", {"MachineCode"}, {"MachineCode"}),
                Clean = Table.RemoveColumns(Exp, {"ProcessedMachine"})
            in
                ShapeOps(Clean, "DB2")
    in
        Result,
    Result =
    let
        Ops     = Table.AddColumn(Table.Combine({DB3_Results, DB1_Results, DB2_Results}), "K", each StyleKey([StyleNo]), type text),
        Plan    = Table.AddColumn(PlanDaily, "PK", each StyleKey([Style_Code]), type text),
        Join    = Table.NestedJoin(Ops, {"K"}, Plan, {"PK"}, "P", JoinKind.LeftOuter),
        Exp     = Table.ExpandTableColumn(Join, "P", {"Unit", "Line", "cust_name_short", "Plan_Date", "Plan_Qty"},
                                          {"Unit", "Line", "Customer", "Plan_Date", "Plan_Qty"}),
        OpSort  = Table.AddColumn(Exp, "OpSort", each try Number.FromText([OperationNo]) otherwise 0, type number),
        Sorted  = Table.Sort(OpSort, {{"Unit", Order.Ascending}, {"Line", Order.Ascending}, {"Plan_Date", Order.Ascending},
                                      {"StyleNo", Order.Ascending}, {"OpSort", Order.Ascending}}),
        Cols    = Table.SelectColumns(Sorted, {"Unit", "Line", "Customer", "Plan_Date", "Plan_Qty", "StyleNo", "OperationNo",
                                               "OperationName", "BaseSAM", "MachineCode", "CM", "Machine", "DataSource"}),
        Typed   = Table.TransformColumnTypes(Cols, {{"Unit", type text}, {"Line", type text}, {"Customer", type text},
                    {"Plan_Date", type date}, {"Plan_Qty", type number}})
    in
        Typed
in
    Result
