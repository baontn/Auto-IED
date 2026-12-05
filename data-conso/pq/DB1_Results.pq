// DB1_Results: CrystalMartinReport tb_stylegx*, only styles NOT found in DB3. Load: connection only.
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
    Result
