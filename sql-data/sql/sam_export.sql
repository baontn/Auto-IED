-- SAM export for SqlData.html  (READ-ONLY query, run in SSMS or Excel > Data > From SQL Server).
-- Result columns: StyleNo, IEDDate, OperationNo, OperationName, BaseSAM, Machine
-- Keeps ALL IED dates of a style; SqlData.html uses the latest date per style.
-- Save the result as CSV (UTF-8) or Excel, then open it in SqlData.html.
-- Edit: <LinkedServer>, <Database>. No passwords or company data are stored in this repo.
SELECT t2.StyleNo, t2.IEDDate, t3.OperationNo, t3.OperationName, t3.BaseSAM, t3.Machine
FROM   [<LinkedServer>].[<Database>].dbo.STMS_Info t2
JOIN   [<LinkedServer>].[<Database>].dbo.STMS_Item t3 ON t3.InfoID = t2.id
WHERE  t2.IEDDate >= DATEADD(YEAR, -2, GETDATE())      -- optional: limit the size
ORDER  BY t2.StyleNo, t2.IEDDate, t3.OperationNo;
-- If the column OperationName does not exist in your STMS_Item, delete it here
-- and leave the "Operation name" box of SqlData.html on (none).
