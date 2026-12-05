// DB2_Results: STMS (linked server), latest IEDDate per style, only styles NOT found in DB3 or DB1.
// Machine code comes from MachineCodeLookup (name match). Load: connection only.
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
    Result
