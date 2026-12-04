#!/usr/bin/env python3
"""IE Bao cao may v7.37: weekly log of saved MACHINE DATABASE changes by PU (card at the bottom of the Cập nhật CSDL tab, Excel export).
Usage: python3 tests/ie-bao-cao-may/chg_log_ui.py [WORKDIR]   (synthetic demo data; needs the built IE_BaoCaoMay.html)"""
import sys, os, pathlib, subprocess, tempfile, json
HERE = pathlib.Path(__file__).resolve().parent; REPO = HERE.parents[1]
sys.path.insert(0, str(REPO / 'tests' / 'sim'))
import simlib; from simlib import *
S = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp()); S.mkdir(parents=True, exist_ok=True)
subprocess.run([sys.executable, str(REPO / 'tools/manual_shots/make_demo_data.py'), str(S / 'world')], check=True, stdout=subprocess.DEVNULL)
setup(S / 'world', S); SHARE = simlib.SHARE
CHROME = dict(executable_path=os.environ.get('CHROME', '/opt/pw-browsers/chromium'), args=['--no-sandbox'])
ok = []
def check(name, cond, extra=''): ok.append(bool(cond)); print(('PASS ' if cond else 'FAIL ') + name, extra)
def write_layout(path, style, mc):
    wb = Workbook(); ws = wb.active; ws.title = 'Layout'; ws['A3'] = 'Style'; ws['B3'] = style; ws['A6'] = 'M/C'; ws['B6'] = '1 Line'; ws['C6'] = 'Remark'
    r = 7
    for c, q in mc.items(): ws.cell(r, 1, c); ws.cell(r, 2, q); r += 1
    ws.cell(r, 1, 'TOTAL'); ws.cell(r, 2, sum(mc.values())); pathlib.Path(path).parent.mkdir(parents=True, exist_ok=True); wb.save(path)
write_layout(SHARE / 'lay/PU2 SPORT/DMO26-00202-2201.xlsx', 'DMO26-00202-2201(XX)', {'1NLS': 8, '1NLB': 4, '4OLS': 3, '4OLB': 3, '1SLM': 3, 'BT1M': 5, 'FLM': 4})
write_layout(SHARE / 'lay/PU3/DMO26-00306-3301.xlsx', 'DMO26-00306-3301(XX)', {'1NLS': 6, '1NLB': 3, '4OLS': 2, '4OLB': 2, '1SLM': 2, 'BT1M': 4, 'FLM': 5})
with sync_playwright() as p:
    br = p.chromium.launch(**CHROME)
    mai = IBM(br, 'Mai'); mai.open(at(1, 8, 30)); mai.load(); pg = mai.pg
    pg.click('#mainTabs [data-tab="db"]'); pg.wait_for_timeout(600)
    check('empty log shows the "no change" text before any save', 'Chưa có thay đổi' in pg.inner_text('#chgC'), pg.inner_text('#chgC')[:80])
    pg.on('pageerror', lambda e: print('PAGEERR', e))
    mai.scan(); mai.approve_save(S); pg.wait_for_timeout(1500)
    pg.click('#mainTabs [data-tab="db"]'); pg.wait_for_timeout(800)
    txt = pg.inner_text('#chgC'); print(txt[:400].replace('\n', ' | '))
    pg.wait_for_timeout(2500); pg.click('#mainTabs [data-tab="db"]'); pg.wait_for_timeout(800); mai.push(); print('CHG', pg.evaluate('CHG.saves.length'))
    files = list((SHARE / 'data/machinedb/changelog').glob('*.json')); check('one changelog json written to the data folder', len(files) == 1, str(files))
    doc = json.loads(files[0].read_text()) if files else {'items': []}; print('items', [(i['style'], i['pu'], i['kind']) for i in doc['items']])
    check('every item has a PU (from the plan / Linemapping)', doc['items'] and all(i['pu'] != '?' for i in doc['items']))
    check('table shows a total cell with the saved count', pg.locator('#chgC tr[data-dw]').count() >= 1)
    n = len(doc['items']); first = pg.locator('#chgC tr[data-dw]').first; tot = first.locator('td').last.inner_text()
    check('this week total = saved items', tot.split()[0] == str(n), tot.replace('\n', ' '))
    first.click(); pg.wait_for_timeout(300); check('click a week lists the styles', pg.locator('#chgC h4 + .tw tr').count() == n + 1)
    with pg.expect_download(timeout=20000) as dl: pg.evaluate("chgExport()")
    x = S / 'chg.xlsx'; dl.value.save_as(str(x)); import openpyxl
    wb = openpyxl.load_workbook(x); check('export has LOG + WEEKLY', wb.sheetnames == ['LOG', 'WEEKLY'], str(wb.sheetnames))
    check('LOG has one row per style', wb['LOG'].max_row == n + 1, str(wb['LOG'].max_row))
    check('WEEKLY holds COUNTIFS formulas', 'COUNTIFS' in str(wb['WEEKLY']['C2'].value), str(wb['WEEKLY']['C2'].value)[:60])
    lo = subprocess.run(['soffice', '--headless', '--convert-to', 'csv:Text - txt - csv (StarCalc):44,34,76,1,,0,false,true,false,false,false,2', '--outdir', str(S / 'csv'), str(x)], capture_output=True, text=True)
    cs = list((S / 'csv').glob('*WEEKLY*.csv'))
    if cs: rows = [l.split(',') for l in cs[0].read_text().splitlines()[1:]]; allr = [r for r in rows if r[1] == 'ALL']; check('LibreOffice recalculation: ALL row = saved count', allr and int(allr[0][2]) == n, str(allr[:1]))
    else: print('SKIP recalculation (no soffice)', lo.stderr[:80])
print('%d/%d passed' % (sum(ok), len(ok))); sys.exit(0 if all(ok) else 1)
