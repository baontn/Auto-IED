// DB3_Results: ETSDB_CAVLM, latest EffDate per style (first database in the cascade). Load: connection only.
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
    Result
