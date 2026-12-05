#!/usr/bin/env python3
"""IE Bao cao may v7.39: Export for Power BI (data\\powerbi\\*.csv).
Usage: python3 tests/ie-bao-cao-may/ops_match_ui.py [WORKDIR]   (synthetic demo data; needs the built IE_BaoCaoMay.html)"""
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
BASE = [('2OLM', 'join side seam *2', ''), ('BT1M', 'bartack strap to cup apex', ''), ('3ZZM', 'attach elastic to armhole', 'chun 10mm, chun 12mm'), ('2CSM', 'topstitch armhole elastic', 'Sông kim 4.8mm'), ('1SLM', 'join cup dart *2', ''),
        ('1SLM', 'topstitch cup dart *2', ''), ('3OLM', 'overlock raw edge of pad neckline', ''), ('BT1M', 'bartack front neckline lace', ''), ('4OLM', 'bagout front neckline with elastic', ''), ('1SLA', 'fix strap elastic to cup top', ''),
        ('2CSM', 'fold and topstitch bottom hem', ''), ('MNHD', 'relax elastic', '')]
NEAR = [o if i != 5 else ('1SLC', 'topstitch cup dart *2', '') for i, o in enumerate(BASE)]
FAR = [('SFAM', 'attach glue to inner armhole + bond front outer', 'nhiệt độ 125'), ('SFHM', 'fold glue + tear paper', ''), ('CHPM', 'heat press logo at back', 'áp lực 4 bar'), ('GFIR', 'fasten front panel', ''), ('SFAM', 'stick back panel top and liner', ''), ('MNHD', 'add powder on inner layer', ''), ('USFM', 'stick shoulder mesh', '')]
G2 = [('1SLM', 'join cup dart *2', ''), ('1SLM', 'topstitch cup dart *2', ''), ('HKEM', 'stitch h&e + attach label', ''), ('BT2M', 'bartack inner strappy to pad neckline', ''), ('3OLM', 'overlock cup edge to pad', ''), ('1SLM', 'attach cup at bottom with stabilizer', ''),
      ('2SLM', 'attach wire casing', ''), ('BSTM', 'spot tack cup lace', ''), ('GFIS', 'through metal detector', ''), ('TZZM', 'attach elastic at top back wing', ''), ('BT1M', 'bartack shoulder strap', ''), ('2OLM', 'overlock bottom raw edge', '')]
G2N = [o if i != 7 else ('BT2M', 'spot tack cup lace', '') for i, o in enumerate(G2)]
def write_layout(path, style, ops):
    wb = Workbook(); ws = wb.active; ws.title = 'Layout'; ws['A3'] = 'Style'; ws['B3'] = style; ws['A6'] = 'M/C'; ws['B6'] = '1 Line'; ws['C6'] = 'Remark'
    mc = {}
    for o in ops: mc[o[0]] = mc.get(o[0], 0) + 1
    r = 7
    for c, q in mc.items(): ws.cell(r, 1, c); ws.cell(r, 2, q); r += 1
    ws.cell(r, 1, 'TOTAL'); ws.cell(r, 2, sum(mc.values()))
    ws['F6'] = 'Description / Mô tả'; ws['G6'] = 'M/c Type'; ws['H6'] = 'SAM/SMV'; ws['I6'] = 'Remarks / Ghi chú'
    for i, o in enumerate(ops): ws.cell(7 + i, 6, '中文 ' + o[1]); ws.cell(7 + i, 7, o[0]); ws.cell(7 + i, 8, 0.3); ws.cell(7 + i, 9, o[2])
    pathlib.Path(path).parent.mkdir(parents=True, exist_ok=True); wb.save(path)
L = SHARE / 'lay'
write_layout(L / 'PU3/DMO26-00301-3101.xlsx', 'DMO26-00301-3101(XX)', BASE); write_layout(L / 'PU3/DMO26-00302-3201.xlsx', 'DMO26-00302-3201(XX)', NEAR); write_layout(L / 'PU3/DMO26-00303-3301.xlsx', 'DMO26-00303-3301(XX)', FAR)
write_layout(L / 'PU1/DMO26-00104-1101.xlsx', 'DMO26-00104-1101(XX)', G2); write_layout(L / 'PU1/DMO26-00105-1201.xlsx', 'DMO26-00105-1201(XX)', G2N)
def session(br, day, name='Mai'):
    m = IBM(br, name); m.pg.clock.set_system_time(at(day, 8, 30)); m.pg.goto('file://' + str(ROOT / 'ie-bao-cao-may/IE_BaoCaoMay.html')); m.pg.evaluate("localStorage.clear()"); m.pg.reload(); m.pg.wait_for_timeout(500)
    pg = m.pg; pg.on('pageerror', lambda e: print('PAGEERR', e))
    pg.set_input_files('#fFiles', [str(SHARE / 'MC_report.xlsx'), str(SHARE / 'TransformedMasterPlan.xlsx')]); pg.fill('#uName', name); pg.click('#bDir'); pg.click('#bLc')
    pg.wait_for_function("!document.getElementById('go').disabled", timeout=120000); pg.wait_for_timeout(600); return m

import csv, io
with sync_playwright() as p:
    br = p.chromium.launch(**CHROME)
    m = session(br, 1); pg = m.pg; m.scan()
    pg.click('#mainTabs [data-tab="db"]'); m.approve_save(S); pg.wait_for_timeout(800); m.push()
    vd = SHARE / 'data/validations'; vd.mkdir(parents=True, exist_ok=True)
    (vd / 'v1.json').write_text(json.dumps({'valId': 'V1', 'style': 'DMO26-00301-3101(XX)', 'status': 'PASS', 'pu': 'PU3', 'user': 'An', 'role': 'IE', 'savedAt': '2026-12-02T03:00:00Z', 'comment': 'ok, "quoted"', 'details': [{'machine': '1SLM', 'group': 'SNLS', 'db': 4, 'lay': 4, 'diff': 0, 'result': 'OK'}]}))
    m.pull(); pg.click('#mainTabs [data-tab="activity"]'); pg.wait_for_timeout(800); pg.click('#pbiGo'); pg.wait_for_timeout(2500); m.push()
    D = SHARE / 'data/powerbi'; names = sorted(f.name for f in D.glob('*.csv')) if D.exists() else []
    check('seven CSV files are written to data/powerbi', names == ['Actions.csv', 'CheckDetails.csv', 'Checks.csv', 'DbChanges.csv', 'PlanEvents.csv', 'Reviews.csv', 'Variations.csv'], str(names))
    def rd(n):
        t = (D / n).read_bytes(); assert t[:3] == b'\xef\xbb\xbf', n; return list(csv.DictReader(io.StringIO(t.decode('utf-8-sig'))))
    c = rd('Checks.csv'); check('Checks: the validation with its comma and quotes, date column', len(c) == 1 and c[0]['status'] == 'PASS' and c[0]['comment'] == 'ok, "quoted"' and c[0]['savedDate'], str(c))
    d = rd('CheckDetails.csv'); check('CheckDetails: one row per detail line, linked by valId', len(d) == 1 and d[0]['valId'] == 'V1' and d[0]['group'] == 'SNLS')
    ch = rd('DbChanges.csv'); check('DbChanges: the saved styles with week (Monday) and PU', len(ch) >= 1 and all(r['week'] and r['pu'] for r in ch), str(ch[:1]))
    ev = rd('PlanEvents.csv'); check('PlanEvents: changeovers with status names', len(ev) >= 5 and {'Easy', 'New'} <= {r['statusName'] for r in ev}, str(sorted({r['statusName'] for r in ev})))
    check('empty tables still have the header row (Actions)', (D / 'Actions.csv').read_text(encoding='utf-8-sig').startswith('id,group,type'))
    pg.click('#pbiGo'); pg.wait_for_timeout(2000); m.push(); check('second export overwrites (same rows)', len(rd('DbChanges.csv')) == len(ch))
    br.close()
print(sum(ok), '/', len(ok), 'passed'); sys.exit(0 if all(ok) else 1)
