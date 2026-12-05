# Data Conso (VBA GetDataConso -> Power Query)

Replaces the VBA macro: for every style in the plan (`V_PlanDaily`) it finds the operations (SAM, machine, CM) in 3 databases in order DB3 (ETSDB_CAVLM) -> DB1 (CrystalMartinReport) -> DB2 (STMS via linked server), one set-based query per database instead of one query per style.

- `pq/*.pq` = the 13 queries (source of truth, paste into Advanced Editor if needed).
- `python3 tools/build_data_conso_xlsx.py` builds `DataConso_PowerQuery.xlsx` (not committed: `*.xlsx` is in .gitignore). Test: `python3 tests/data-conso/check_build.py`.
- The workbook has "Ignore the Privacy Levels" set (no Formula.Firewall), sheets `Read Me`, `Sheet2` (table `Sheet2Table`: MachineCode, MachineName; paste the lookup), `Data Conso`, `Missing Styles`.
- No passwords anywhere: Excel asks for each server's SQL login once. Do not commit the VBA's `UID/PWD`.
- Not tested in Excel or against SQL Server from the build environment.
