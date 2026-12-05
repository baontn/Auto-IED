// Query name: PlanDaily  (needs Settings values inline). Load To: Table, existing worksheet "Plan" A1
let
    S = [ PlanServer = "192.168.46.243", PlanDb = "CAPS_CMVN", MainServer = "192.168.48.34", Db3 = "ETSDB_CAVLM", Db1 = "CrystalMartinReport", DaysBack = 5, MonthsAhead = 4 ],
    Src = Sql.Database(S[PlanServer], S[PlanDb], [
        Query = "
            SELECT Unit, Line, cust_name_short, Plan_Date, Style_Code, SUM(Plan_Qty) AS Plan_Qty
            FROM V_PlanDaily
            WHERE Plan_date >= DATEADD(DAY, -" & Number.ToText(S[DaysBack]) & ", CAST(GETDATE() AS DATE))
              AND Plan_date <  DATEADD(MONTH, " & Number.ToText(S[MonthsAhead]) & ", CAST(GETDATE() AS DATE))
              AND Style_Code IS NOT NULL
              AND LTRIM(RTRIM(Style_Code)) <> ''
            GROUP BY Unit, cust_name_short, Line, Style_Code, Plan_Date
            ORDER BY Unit, Line, Plan_Date",
        CreateNavigationProperties = false]),
    Typed = Table.TransformColumnTypes(Src, {{"Unit", type text}, {"Line", type text}, {"cust_name_short", type text},
            {"Plan_Date", type date}, {"Style_Code", type text}, {"Plan_Qty", type number}})
in
    Typed