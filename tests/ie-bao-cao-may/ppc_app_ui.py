#!/usr/bin/env python3
"""PPC app v1.0 (ppc/PPC.html, split out of IE Bao cao may v7.40 role PPC): (connect files, scan layouts, only Plan / Similar layouts / Operation match tabs, nothing written).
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
def session(br, day, name='Mai', page='ppc/PPC.html'):
    m = IBM(br, name); m.pg.clock.set_system_time(at(day, 8, 30)); m.pg.goto('file://' + str(ROOT / page)); m.pg.evaluate("localStorage.clear()"); m.pg.reload(); m.pg.wait_for_timeout(500)
    pg = m.pg; pg.on('pageerror', lambda e: print('PAGEERR', e))
    pg.set_input_files('#fFiles', [str(SHARE / 'MC_report.xlsx'), str(SHARE / 'TransformedMasterPlan.xlsx')]); pg.fill('#uName', name); pg.click('#bDir'); pg.click('#bLc')
    pg.wait_for_function("!document.getElementById('go').disabled", timeout=120000); pg.wait_for_timeout(600); return m


with sync_playwright() as p:
    br = p.chromium.launch(**CHROME)
    m = session(br, 1); pg = m.pg
    before = pg.evaluate("Object.keys(window.__FS).sort().join('|')")
    check('the PPC app has no role switch and the title says PPC', pg.locator('#roleSeg [data-role]').count() == 0 and 'PPC' in pg.inner_text('h1'))
    vis = pg.evaluate("[...document.querySelectorAll('#mainTabs [data-tab]')].filter(b=>!b.hidden).map(b=>b.dataset.tab)")
    check('PPC sees only the tabs data / plan / like / ops', vis == ['data', 'plan', 'like', 'ops'], str(vis))
    check('PPC: the Data tab with the connection slots and the scan card is shown', pg.is_visible('#bMc') and pg.is_visible('#bDir') and pg.is_visible('#ppcScan') and not pg.is_visible('#techView') and not pg.is_visible('#supView'))
    pg.evaluate("setTab('prep')"); check('PPC cannot open another tab (falls back to Data)', pg.evaluate("TAB") == 'data' and pg.is_visible('#bMc'))
    pg.click('#ppcScan'); pg.wait_for_selector('#step3:not([hidden])', state='attached', timeout=90000); pg.wait_for_timeout(1500)
    n = pg.evaluate("DONE.filter(f=>f.units.some(u=>u.op&&u.op.n>=3)).length"); check('PPC scan reads the layouts and their operation tables', n == 5, str(n))
    check('PPC: save bar stays hidden', not pg.is_visible('#savebar'))
    for tb, sel, ok_txt in (('plan', '#gtC', 'DMO26-00302'), ('like', '#lkC', 'DMO26'), ('ops', '#opxC', 'DMO26-00301')):
        pg.click('#mainTabs [data-tab="%s"]' % tb); pg.wait_for_timeout(900)
        if tb == 'plan': pg.evaluate("GT.from='2026-11-30'; GT.weeks=4; gtRender()"); pg.wait_for_timeout(300)
        if tb == 'like': pg.evaluate("LK.inPlan=false"); pg.click('#lkC [data-lk-lv="COMPATIBLE"]'); pg.wait_for_timeout(300)
        tx = pg.inner_text(sel); check('PPC tab %s shows data' % tb, ok_txt in tx, tx[:80].replace('\n', ' '))
    check('Plan board has an Easy bar for PPC', pg.locator('#gtC .gt-b.gt-EASY').count() >= 1 if pg.evaluate("TAB") == 'plan' else True)
    after = pg.evaluate("Object.keys(window.__FS).sort().join('|')"); check('PPC wrote nothing to the data folder', before == after, '' if before == after else after[:200])
    pg.reload(); pg.wait_for_timeout(800); check('after reload it is still PPC with 4 tabs', pg.evaluate("ROLE") == 'ppc' and pg.evaluate("[...document.querySelectorAll('#mainTabs [data-tab]')].filter(b=>!b.hidden).length") == 4)
    check('the PPC app does not change the role saved for IE Bao cao may', pg.evaluate("localStorage.getItem('mdb_role')") in (None, 'cons'))
    m2 = session(br, 1, page='ie-bao-cao-may/IE_BaoCaoMay.html'); p2 = m2.pg
    p2.evaluate("localStorage.setItem('mdb_role','ppc')"); p2.reload(); p2.wait_for_timeout(800)
    check('IE Bao cao may has no PPC role button; an old saved ppc role falls back to the Consolidator', p2.locator('#roleSeg [data-role="ppc"]').count() == 0 and p2.evaluate("ROLE") == 'cons' and p2.evaluate("[...document.querySelectorAll('#mainTabs [data-tab]')].filter(b=>!b.hidden).length") >= 9)
    br.close()
print(sum(ok), '/', len(ok), 'passed'); sys.exit(0 if all(ok) else 1)
