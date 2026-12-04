#!/usr/bin/env python3
"""IE Bao cao may v7.38: operation tables of the layouts -> Compatible (score >= 70 %), tab "So sánh công đoạn", Plan board labels (Repeat / Easy).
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
with sync_playwright() as p:
    br = p.chromium.launch(**CHROME)
    m = session(br, 1); pg = m.pg; m.scan()
    n = pg.evaluate("DONE.filter(f=>f.units.some(u=>u.op&&u.op.n>=3)).length"); check('the scan reads the operation table of the layouts that have one', n == 5, str(n))
    op = pg.evaluate("(()=>{const f=DONE.find(f=>f.name.indexOf('00301')>=0);return f.units[0].op})()")
    print('OP', op); check('profile: 12 operations, BT1M x2, elastic 10 / 12 mm and needle gap 4.8 from the remarks', op['n'] == 12 and op['mach']['BT1M'] == 2 and '3ZZM:elastic10' in op['spec'] and '2CSM:gauge4.8' in op['spec'], str(op['spec']))
    pg.click('#mainTabs [data-tab="ops"]'); pg.wait_for_timeout(700); txt = pg.inner_text('#opxC'); print(txt[:300].replace('\n', ' | '))
    check('tab "So sánh công đoạn" shows the count of styles with a table', '5 mã có bảng công đoạn' in txt)
    row = pg.locator('#opxC tr[data-opx^="DMO26-00301-3101"]')
    check('overview: DMO26-00301 has a nearest style with a score >= 70 %', row.count() == 1 and '00302' in row.inner_text() and any(int(x.strip('%')) >= 70 for x in row.inner_text().split() if x.endswith('%')), row.inner_text().replace('\n', ' ') if row.count() else '')
    pg.fill('#opxC .opxQ', 'DMO26-00301-3101(XX)'); pg.dispatch_event('#opxC .opxQ', 'change'); pg.wait_for_timeout(500)
    tb = pg.inner_text('#opxC table'); rows = [r.replace('\n', ' ') for r in pg.locator('#opxC table tr').all_inner_texts()]; print(rows[1:4])
    check('picked style: the nearest style first, with machine difference "1SLC +1, 1SLM −1"', '00302' in rows[1] and '1SLC +1' in rows[1] and '1SLM' in rows[1])
    far = [r for r in rows if '00303' in r]; check('the glue / heat-press layout scores clearly lower', far and int(far[0].split('%')[0].split()[-1]) < 40, far[0][:80] if far else '')
    pg.fill('#opxC .opxQ', 'DMO26-00104-1101(XX)'); pg.dispatch_event('#opxC .opxQ', 'change'); pg.wait_for_timeout(500)
    rows = [r.replace('\n', ' ') for r in pg.locator('#opxC table tr').all_inner_texts()]; g = [r for r in rows if '00105' in r]
    check('product gate: 00104 (bra 11) vs 00105 (brief 12): raw >= 70 %, factor 0.6, score below the threshold', g and '0.6' in g[0] and int(g[0].split('\t')[2].strip('%')) < 70 and int(g[0].split('\t')[3]) >= 70, g[0][:140].replace('\t', '|') if g else '')
    # weights and threshold are editable and stored
    pg.fill('#opxC .opxW[data-k="order"]', '0'); pg.dispatch_event('#opxC .opxW[data-k="order"]', 'change'); pg.wait_for_timeout(400)
    check('weights are saved (mdb_opw)', json.loads(pg.evaluate("localStorage.getItem('mdb_opw')"))['order'] == 0); pg.click('#opxC .opxWr'); pg.wait_for_timeout(300)
    check('weights reset', pg.evaluate("localStorage.getItem('mdb_opw')") is None)
    # Similar layouts board: Compatible comes from the operation tables
    pg.click('#mainTabs [data-tab="like"]'); pg.wait_for_timeout(800); pg.evaluate("LK.inPlan=false"); pg.click('#lkC [data-lk-lv="COMPATIBLE"]'); pg.wait_for_timeout(300)
    lk = pg.inner_text('#lkC table'); check('Similar layouts: a Compatible group with 00301 and 00302, not 00303', 'DMO26-00301' in lk and 'DMO26-00302' in lk and 'DMO26-00303' not in lk, lk[:160].replace('\n', ' '))
    # Plan board labels: Match / Potential -> Repeat / Compatible -> Easy / otherwise New
    cls = pg.evaluate("(()=>{const c=gtClassifier();return [c('DMO26-00105-1201(XX)','DMO26-00105-1202(XX)'),c('DMO26-00301-3101(XX)','DMO26-00302-3201(XX)'),c('DMO26-00302-3201(XX)','DMO26-00303-3301(XX)'),c('DMO26-00104-1101(XX)','DMO26-00105-1201(XX)'),c('DMO26-00301-3101(XX)','DMO26-00301-3101(XX)')]})()")
    check('classifier: Potential = REPEAT, Compatible = EASY, FAR = NEW, gated pair = NEW, same = NC', cls == ['REPEAT', 'EASY', 'NEW', 'NEW', 'NC'], str(cls))
    pg.evaluate("GT.from='2026-11-30'; GT.weeks=4"); pg.click('#mainTabs [data-tab="plan"]'); pg.wait_for_timeout(900); pg.evaluate("gtRender()"); pg.wait_for_timeout(300)
    d = pg.inner_text('#gtC'); check('Plan board: the labels "Lặp lại" and "Dễ đổi" exist; line D shows one Easy and one New bar', 'Lặp lại' in d and pg.locator('#gtC .gt-b.gt-EASY').count() >= 1 and pg.locator('#gtC .gt-b.gt-NEW').count() >= 1, '')
    pg.evaluate("LANG='en'; applyLang && applyLang()") if False else None
    # Save, then a new session: the saved scan state keeps the operation profiles and unchanged files are not read again
    pg.click('#mainTabs [data-tab="db"]'); mai_saved = m.approve_save(S); pg.wait_for_timeout(800); m.push()
    st = json.loads((SHARE / 'data/machinedb/scanstate.json').read_text()); has = [f for f in st['files'].values() if any(u.get('op', {}).get('n') for u in f['units'])]
    check('scanstate.json keeps the operation profiles of the units', len(has) == 5, str(len(has)))
    m2 = session(br, 2); pg2 = m2.pg; m2.scan()
    reused = pg2.evaluate("DONE.filter(f=>f.reused).length"); check('second scan: files with an unchanged hash are reused and keep their profiles', reused >= 5 and pg2.evaluate("DONE.filter(f=>f.units.some(u=>u.op&&u.op.n>=3)).length") == 5, str(reused))
    # an old scan state without profiles is read again once
    js = json.loads((SHARE / 'data/machinedb/scanstate.json').read_text())
    for f in js['files'].values():
        for u in f['units']: u.pop('op', None)
    (SHARE / 'data/machinedb/scanstate.json').write_text(json.dumps(js))
    m3 = session(br, 3); pg3 = m3.pg; m3.scan(); r3 = pg3.evaluate("DONE.filter(f=>f.reused).length"); n3 = pg3.evaluate("DONE.filter(f=>f.units.some(u=>u.op&&u.op.n>=3)).length")
    check('scan state saved before v7.38 (no profiles): the files are read again once, so the profiles appear', r3 == 0 and n3 == 5, f'reused {r3}, with ops {n3}')
print('%d/%d passed' % (sum(ok), len(ok))); sys.exit(0 if all(ok) else 1)
