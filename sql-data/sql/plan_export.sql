-- Plan export for SqlData.html (READ-ONLY query).
-- Result columns: Line, StyleNo, PlanDate   (one row per line per working day)
-- Replace <PlanTable> and the column names with the plan table of your system.
-- Alternative: skip SQL and open TransformedMasterPlan.xlsx (sheet MasterPlan-Full) directly.
SELECT p.[Line] AS Line, p.[StyleNo] AS StyleNo, p.[PlanDate] AS PlanDate
FROM   [<Database>].dbo.[<PlanTable>] p
WHERE  p.[PlanDate] >= CAST(GETDATE() AS date)
ORDER  BY p.[Line], p.[PlanDate];
