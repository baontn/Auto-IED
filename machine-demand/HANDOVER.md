# Non C&M Calculation: project handover for another AI / developer

Read `/CLAUDE.md` (repo root) first for the repo-wide rules. This file covers only the tool **Non C&M Calculation** (folder `machine-demand/`) and what was built around it. Current tool version: **V1.10.4** (merged to `main`), plus a Power BI package in `machine-demand/PowerBI/` (branch `claude/powerbi-pkg-1797842088` when this file was written, not merged yet; check `git log origin/main`).

## 1. Purpose and user

- User: Max, Industrial Engineering (IE) team, garment factory in Vietnam. Not a professional developer. Replies in Vietnamese, plain and short; he gives short instructions, wants screenshots, and merges only when he says "merge now".
- Tool: one static offline HTML file that reads the **Data Conso** Excel workbook and computes **how many machines (or how much headcount) the production plan needs per day**, compares it with the **machines available**, and shows shortages.
- It replaced an old VBA macro (`GetDataConso`, see `VBA_to_Power_Query.md`, `MachinePlan_VBA_Context.md` if present in the repo or the user's uploads) that was slow and heavy.

### Hard rules (from CLAUDE.md, keep them)
- **No company data in the repo, no network calls in the tools.** Only local files chosen by the user. The only external URL allowed in the repo is the SheetJS CDN fallback in Layout Check, not used by this tool.
- Single HTML file + local libraries next to it: `xlsx.full.min.js` (SheetJS, reads xlsx/xlsm/csv) and `exceljs.min.js` (writes formatted xlsx; copy of `vendor/exceljs.min.js`). Do not remove them.
- UI texts in Vietnamese and English (own `I18N` dictionary inside the file, VI/EN switch), same theme tokens as Layout Check, light/dark.
- Every new feature: both languages, both manuals updated (`manual/machine-demand.html` and `manual/machine-demand.en.html`, keep in sync), `CHANGELOG.md`, `index.html` version tag, tests.
- Excel exports: professional formatting, **max 2 decimals**, **live formulas** (`{formula, result}`), never typed totals.
- Do not hand-write company data into tests. Tests use synthetic workbooks only.

## 2. Files

| Path | What |
|---|---|
| `machine-demand/MachineDemand.html` | The whole tool (HTML + CSS + JS, edited directly, no build). Version tag: `id="verTag"`. |
| `machine-demand/xlsx.full.min.js`, `exceljs.min.js` | Libraries, keep next to the HTML. |
| `machine-demand/PowerBI/` | Power BI package: `00_Parameters.pq`, `Setup.pq`, `Plan.pq`, `StyleMachine.pq`, `DailyDemand.pq`, `Calendar.pq`, `MissingStyles.pq`, `Measures.dax`, `HUONG_DAN.md` (VI + EN guide). Not tested in Power BI Desktop. |
| `data-conso/` | The workbook generator and Power Query (`pq/`, `pq_compact/`), `DataConso_Shell.xlsx`, `DataConsoSetup.bas`. See `data-conso/README.md`. The workbook is what the user opens in this tool. |
| `manual/machine-demand.html`, `.en.html`, `manual/img/md-*.png` | Manuals + screenshots (taken from synthetic data). |
| `tests/machine-demand/smoke.py` | Turnkey Playwright test (synthetic workbooks, LibreOffice recalculation of exported formulas). |
| `tests/machine-demand/shots.py OUTDIR` | Screenshots from synthetic data (after running: `cp manual/img/md-day-light.png manual/img/md-day.png`, delete `sd-check-*.png` and `md-day-dark.png`). |
| `CHANGELOG.md` | Section "Non C&M Calculation (folder machine-demand)", newest first. |
| `index.html` | Landing page; card "Non C&M Calculation" with a version tag. SQL Data and Plan Compare cards were removed from the home page on the user's request (tools stay in the repo). |

## 3. Input workbook (Data Conso)

The user keeps one workbook (e.g. `DataConso_PowerQuery.xlsm`), refreshed with Power Query from SQL Server (not done by this tool). Sheets / Excel tables used:

| Sheet | Table | Columns the tool needs |
|---|---|---|
| `Data Conso` | `DataConso` | StyleNo, OperationNo, OperationName, BaseSAM, MachineCode, CM, Machine (name), DataSource (DB1 / DB2 / DB3). **Operations only**, one row per style and operation. Machine codes may have trailing spaces. |
| `Plan` | `PlanDaily` | Unit, Line, cust_name_short, Plan_Date, Style_Code, Plan_Qty |
| `Machine Set up` | `Sheet2Table3` | MachineCode, MachineName (Chinese + English mixed), Vietnamese Name, **Operator/Machines**, **Working hours**, **Efficiency**, **Off-time**, Machine in-house, Broken Machines, Lend, Borrow, Testing, **Machine use for PDN** (= available machines, a formula in Excel) |
| `Missing Styles` | `MissingStyles` | StyleNo, Status, "add first loading date for styles" (empty, filled by hand) |
| others | | `Sheet2` (machine code to name lookup), `Sheet3` (floor distribution), `MEC detai` (asset list), `Read Me`. Not used by the tool. |

Reading rules in the tool:
- The sheets are picked automatically by column names (`readFile`, `pickSheet`, `avScore`, `pickAv`), the user can change them in the three selects (`#shOps`, `#shPlan`, `#shAv`) and confirms with the **Load** button (`#bLoad`, `loadData`). The loading card shows only at the start (like Layout Check), then a data bar with "Đổi dữ liệu".
- Ops column aliases and the available sheet columns are detected with alias lists (`AV_ALIAS`, `SU_ALIAS`); text is normalised by `nk()` (lower case, only a-z0-9).
- `Machine Set up` columns: **Efficiency and Off-time written 0 to 1 are percentages** (1 = 100 %, 0.2 = 20 %), text `100%` / `20%` also accepted. Priority per machine: value typed in the conditions table > value in the sheet > common field on the page. **Legacy fallback:** if `Operator/Machines` has no numbers and every `Working hours` value is <= 5, `Working hours` is read as operators per machine (older sheet layout had shifted headers); a note is shown. The user later corrected the sheet (Operator/Machines numeric, Working hours 20, Efficiency 100 %, Off-time 20 %), so the normal path applies.
- Large sheets: the real Data Conso sheet is ~12 MB of XML. Loading takes several seconds (about 15 s headless). Not optimised further.

## 4. Calculation rules (do not change without asking the user)

**Machine mode** (default):
```
demand(machine, day) = Qty x (SAM / operators) / (hours x 60) / ((efficiency% - off%) / 100)
SAM = sum of the operation SAMs of the style that use that machine code
DB2 (Costing) SAM is reduced by "ded" % first (default COST_DED = 20, field #iDed, adjustable)
```
- Conditions per machine type (`pFor(p, code)`): hours, efficiency, off-time, operators; page fields are defaults; each machine can be overridden in the table `#pm` ("Điều kiện theo từng loại máy"), or comes from the `Machine Set up` sheet (`SU`).
- Operations without a machine code are kept in the model (needed for HC) but excluded from machine mode. Rows with SAM <= 0 are ignored. Plan rows without ops are "skipped styles" (KPI) and form the Missing styles list.
- SAM source labels (`srcLabel`): DB1 = "MK023", DB3 = "MK026", DB2 = "Costing".
- Style key = trim + upper case (`skey`).

**HC mode** (switch at the right of the tab bar, `MODE='hc'`): no machine selection and no operators per machine: `HC = Qty x SAM / (hours x 60 x efficiency)`, off-time 0, operators 1, grouped by **operation type** (`o.tyh`). No availability in HC mode.

**Operation type** from the CM code (`opType(cm, op, hc)`, decided with the user):
B Bonding; C, C2, C4 Cutting; CP Printing; F Packing; F1 Ironing; H, H1 Heat Label; I Inspection; LC Laser Cut; M, M2 Moulding (in HC mode M2 = "Mou Trimming", the user may want "Mould Trimming"); PP Pad Print; PUR, PUR1 PUR; S2 Manual Operation; T Strap. Costing CM **N** (Non C&M): operation 1-29 Cutting, 98-104 Manual Operation, 105 Inspection, 110 Packing, others "Non C&M - other". Costing CM **Y** (C&M): 31-97 Sewing, 500-600 Strap, others "C&M - other". Unknown CM keeps its code. Needs the OperationNo column (the user has not confirmed that his costing data has it).

**Availability and shortage:** available = column "Machine use for PDN" of `Machine Set up` (sheet auto-detected; an optional `Unit` column gives per-PU availability). Typed value in the conditions table (5th column "Có sẵn") overrides. Remaining = available - demand. In the **Daily machine status** tab and exports, demand is **rounded up to whole machines per machine and day** (checkbox `#stRnd`, `RND`, default on, same as the Power BI table the user showed); the other tabs use fractional demand. Machines that are not in the available list are not shown anywhere (filters, status table, exports).

## 5. Features by version (see CHANGELOG.md for detail)

- V1.0 base tool + loading screen redone (ops sheet and plan sheet side by side), V1.1 unit filter chips, nicer stacked bar chart, per-style quantity by day with SAM breakdown tooltip, load card only at login.
- V1.2 chart data labels + fixed y-axis, Excel export with formulas, detail sheet charts and machines required by PU. V1.3 SAM source label. V1.4 ExcelJS formatted export, max 2 decimals. V1.5 per-machine conditions table, DB2 deduction (adjustable from V1.5.1). V1.6 combine machines ("Gộp máy", `COMBOS` in localStorage `md_combos`). V1.7 HC mode. V1.8 operation type filter.
- V1.9 availability vs demand (chart red line, rows "Có sẵn" / "Còn lại", KPI tiles, per-PU balance, Excel input cell `C9` per machine sheet + "Available"/"Remaining" rows).
- V1.9.1 tab **Tình trạng máy theo ngày / Daily machine status** (machine x day, remaining, red negatives, Total row, month band), Excel sheet `Machine Status`. V1.9.2 **Missing styles** with first loading date, ranked by nearest date (card + Excel sheet `Missing Styles`).
- V1.10.0 **CSV export for Power BI** (`MachineStatus.csv`, `MissingStyles.csv` overwritten each time + dated copies in sub-folder `history`; Chrome/Edge folder picker `showDirectoryPicker`, other browsers download the dated files; UTF-8 BOM; column `SnapshotAt`). V1.10.1 per-machine conditions read from `Machine Set up`; status tab and CSV cover **all** machines, not the selection. V1.10.2 machine name column (Chinese removed, Title Case, `cleanName`). V1.10.3 machine type filter shows names and only machines in the available list; click a status row opens that machine's detail plan. V1.10.4 status table header (month band, weekday, frozen left columns and header), "Available N" badge fixed at the right edge of the chart, sticky tab bar (`--hh` CSS variable = header height).
- Power BI package (see section 8).

## 6. Code map of `MachineDemand.html` (one script, ES5 style global functions)

- Parsing: `readFile`, `pickSheet`, `build(rows)` (ops, plan, codes, units, cms, custs, link), `skey`, `nk`, `num`, `dk`/`fixD` (Excel dates: SheetJS can return 23:59:30 of the previous day in UTC+7, always add 12 h before reading local fields; see the CLAUDE.md pitfall).
- Maths: `samOf`, `pFor`, `demand(model, code, p)` returns `{daily:{unit:{day}}, detail, skipped}`, `groupAvg` (week/month averages), `weekStart` (Monday), `opType`.
- Availability: `buildAv`, `avDetect`, `avScore`, `pickAv`, `availOf(codes)`, `buildSu` (conditions from the setup sheet, `SU`, `SU_NOTE`), `cleanName` / `mname` (machine names, `SNAME`).
- Status and missing: `statusModel`, `vStatus`, `missingModel`, `vMissing`, `jsonData` (flat records), `csvOf`, `exportCsv`.
- Views: `vMain` (tabs detail / day / week / month / status), `chart(keys, daily, av)` (SVG, sticky axis, availability badge), `tbl`, `renderPm` (conditions table), `draw` (re-render), `tipHtml` (SAM hover).
- Export: `exportXlsx` (ExcelJS; one sheet per selected machine + `CB - ...` sheets for combined groups + `Machine Status` + `Missing Styles`), `exportXlsxPlain` (SheetJS fallback when ExcelJS is missing). Per machine sheet layout: parameter rows 3 hours, 4 eff, 5 off, 6 operators, 7 DB2 deduction, 8 net minutes `=C3*60*(C4-C5)/100`, 9 Available; content from row 11; `INFO[code]` stores sheet name, day columns, unit rows for cross-sheet formulas.
- State: `ST` (workbook, sheets), `M` (model), `AV`, `SU`, `SEL` (filters), `PM` (per-machine overrides), `CUR` (current machine tab), `TAB`, `MODE`, `RND`, `COMBOS`. Settings in localStorage `md_combos`; UI language shared with the other tools.
- Test hook: `window.MD = {opType, samOf, setMode, pFor, build, demand, dk, weekStart, weekFinish, groupAvg, dates}`.
- i18n: two dictionaries in `I18N` (`vi`, `en`); **a key defined later overrides an earlier one in the same language block**, so new keys are inserted at the top of the block and must not reuse an existing name (grep first; a past bug: `sub`).

## 7. Tests and how to run

```bash
pip install playwright openpyxl
CHROMIUM=/opt/pw-browsers/chromium python3 tests/machine-demand/smoke.py   # prints PASS [] or FAIL [...]
python3 tests/machine-demand/shots.py /tmp/out                                # screenshots
```
`smoke.py` builds synthetic workbooks (two-sheet layout, available sheet, `Machine Set up` variants incl. `100%` text, Chinese names), hand-calculated expectations (for example machine A, 2 operators, 20 h, 100 %, 20 %: 3.95 -> 4 -> remaining 15), checks filters, combine, HC, operation types (33 cases), DB2 deduction, availability and status tab, Missing styles ranking, CSV (download and folder-picker mock with history copies), click-through, and recalculates exported Excel with LibreOffice (`soffice`). Always run it after any edit; also take a screenshot and look at it for UI changes.

The tool was also run against the **real** workbook (not in the repo, never commit it) to check loading (auto-picked sheets, 34 machine types) and a cross-check of 34 machines on one day against an independent Python replica of the formulas (no mismatch). To repeat, ask the user for the file and read it with `python3 -I` (untrusted input).

## 8. Power BI package (`machine-demand/PowerBI/`)

Requested by the user: a Power BI file that reads the Data Conso workbook directly and gives the "Daily Machine Status" dashboard. A `.pbix` cannot be produced here (binary, no Power BI available), so the package is Power Query queries + DAX measures + guide, **never opened in Power BI Desktop**: expect to fix syntax errors from the user's feedback. Same formulas as the tool; `Remaining` is computed per machine x day over `CROSSJOIN(VALUES(Setup[MachineCode]), VALUES('Calendar'[Date]))`. Relationships `Setup[MachineCode]` 1:* `DailyDemand[MachineCode]`, `Calendar[Date]` 1:* `DailyDemand[Date]`. Not done: operation-type (CM) filter, HC mode, combined machines. An option offered but not built: a PBIP / TMDL project. The user also considered pushing data online (Google Sheet) and an `.accdb`; both rejected: the browser cannot write `.accdb`, and the privacy rule forbids network calls, so the chosen route is CSV in a folder + Power BI folder connector (`history` copies give the version history).

## 9. Git and release routine

- Repo `baontn/Auto-IED`, GitHub access with `gh api` (REST only; `gh pr` / GraphQL are refused). The branch `claude/admiring-turing-agx541` cannot be pushed to any more (force push refused), so each piece of work uses a **new branch** `claude/<topic>-<timestamp>` created from `origin/main`.
- Create a pull request **only when the user asks**; merge only when he says "merge now" (squash via `gh api -X PUT repos/baontn/Auto-IED/pulls/<n>/merge -f merge_method=squash`). Squash merges make later branches conflict; branch from fresh `origin/main` (stash, checkout, stash pop) instead of merging old branches.
- Commit messages end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01HSftGQWgzL7h8UVMJhvGZA`; PR bodies end with `Generated with Claude Code` and the session URL (use the attribution lines of the current session).
- Release routine for the tool: edit `MachineDemand.html`; bump `id="verTag"`; `index.html` tag; header of both manuals; manual text (VI and EN); `CHANGELOG.md`; run `smoke.py`; retake screenshots when the UI changed; commit; push.
- The user views the tool through raw.githack (`https://raw.githack.com/baontn/Auto-IED/main/machine-demand/MachineDemand.html`, cache can be stale, Ctrl+F5) or opens the file locally. Do not confuse "merge to main on GitHub" with a githack link.

## 10. Open items and things to verify with the user

1. Real-data check of the status table with the corrected `Machine Set up` sheet (only the old layout was loaded; the corrected layout was verified on synthetic sheets). Also the user reported a row (CBKM) with an empty name in the status table: probably hidden under the sticky header while scrolling, cause not confirmed.
2. Only ~34 machine types have availability; the other 100+ codes (sewing machines) have none and are hidden, with a note giving the count. Ask whether availability for sewing machines will be added to `Machine Set up`.
3. Whether the costing data has an `OperationNo` column (the N / Y operation-type split needs it). "Mou Trimming" wording. Title Case rules for machine names (small words like "of", "and").
4. Demand is rounded up per machine and day only in the status tab / CSV / Power BI; other tabs are fractional. Confirm this is wanted everywhere.
5. Power BI package: first run in Power BI Desktop, fix errors, then consider adding CM filter and HC.
6. Backlog ideas not requested: alert when a machine is short for N consecutive days, month view of the status table, per-PU status.
7. Pitfalls: never append a `//` comment to a line that also holds code that follows; patch by exact string and assert match counts (`python3` replace with `assert s.count(a)==1`); `innerHTML` re-render resets scroll; headless Chromium has no PDF viewer; the Playwright download of a CSV needs `window.showDirectoryPicker=undefined` in tests.
