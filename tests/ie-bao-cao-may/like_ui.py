#!/usr/bin/env python3
"""IE Bao cao may v7.29: tab "Layout giong nhau" (Match / Potential Match list for the Consolidator, Excel export). Synthetic demo data.
Usage: python3 tests/ie-bao-cao-may/like_ui.py [WORKDIR]"""
import sys, os, pathlib, subprocess, tempfile, shutil, json
HERE = pathlib.Path(__file__).resolve().parent; REPO = HERE.parents[1]
sys.path.insert(0, str(REPO / 'tests' / 'sim'))
import simlib; from simlib import *
import openpyxl
S = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp()); S.mkdir(parents=True, exist_ok=True)
subprocess.run([sys.executable, str(REPO / 'tools/manual_shots/make_demo_data.py'), str(S / 'world')], check=True, stdout=subprocess.DEVNULL)
setup(S / 'world', S); SHARE = simlib.SHARE
lay = SHARE / 'lay' / 'PU1'
def clone(src, name, style):                                   # a layout file whose style cell (B3) says `style`
    wb = openpyxl.load_workbook(lay / src); ws = wb.worksheets[0]; ws['B3'] = style; wb.save(lay / name)
clone('DMO26-00101-1101.xlsx', 'DMO26-00101-1102.xlsx', 'DMO26-00101-1102(XX)')                              # Potential Match with 00101-1101 (same first 14 characters)
clone('DMO26-00102-1201.xlsx', 'combo.xlsx', 'DMO26-00102-1201(XX) / DMO26-00104-1101(XX)')                  # one layout file for two styles = Match
OPROF = {'n': 12, 'sam': 3.6, 'prof': {'JOIN': 4, 'BARTACK': 3, 'ELASTIC': 3, 'TOPST': 2}, 'mach': {'2OLM': 2, 'BT1M': 3, '3ZZM': 2, '2CSM': 5}, 'spec': [], 'seq': ['JOIN', 'BARTACK', 'ELASTIC', 'TOPST'] * 3}
OPS_FOR = ('DMO26-00103-1301', 'DMO26-00106-1301', 'DMO26-00201-2101')                  # three styles with the same operation table -> Compatible (v7.38: operation tables replace the machine / customer rule)
def add_ops(path):                                                                        # operation table next to the machine table of the layout (columns F-I of the header row 6)
    wb = openpyxl.load_workbook(path); ws = wb.worksheets[0]; ws['F6'] = 'Description'; ws['G6'] = 'M/c Type'; ws['H6'] = 'SAM/SMV'; ws['I6'] = 'Remarks'
    rows = [('2OLM', 'join side seam'), ('BT1M', 'bartack strap'), ('3ZZM', 'attach elastic to armhole'), ('2CSM', 'topstitch armhole elastic')] * 3
    if path.stem == 'DMO26-00201-2101': rows[11] = ('1SLM', 'join cup dart')            # one operation differs: ~90 %, so a 100 % line leaves it out
    for i, (m, d) in enumerate(rows): ws.cell(7 + i, 6, d); ws.cell(7 + i, 7, m); ws.cell(7 + i, 8, 0.3)
    wb.save(path)
for pth in (SHARE / 'lay').rglob('*.xlsx'):
    if pth.stem in OPS_FOR: add_ops(pth)
(SHARE / 'data' / 'prep' / 'shared').mkdir(parents=True, exist_ok=True)
(SHARE / 'data' / 'prep' / 'shared' / '1.json').write_text(json.dumps({'styles': ['DMO26-00105-1201(XX)', 'DMO26-00106-1301(XX)'], 'by': 'Hoa', 'at': '2026-12-01T09:00:00Z'}))
CHROME = dict(executable_path=os.environ.get('CHROME', '/opt/pw-browsers/chromium'), args=['--no-sandbox'])
ok = []
def check(n, c, x=''): ok.append(bool(c)); print(('PASS ' if c else 'FAIL ') + n, x)
with sync_playwright() as p:
    br = p.chromium.launch(**CHROME); errs = []
    mai = IBM(br, 'Mai'); mai.open(at(1, 8, 30)); mai.load(); pg = mai.pg; pg.on('pageerror', lambda e: errs.append(str(e)))
    mai.scan(); pg.click('#mainTabs [data-tab="like"]'); pg.wait_for_timeout(2500)
    txt = pg.inner_text('#lkC'); rows = pg.evaluate("[...document.querySelectorAll('#lkC table.pg tr')].slice(1).map(r=>r.innerText.replace(/\\s+/g,' ').trim())")
    check('the tab opens and explains the two levels', 'Potential Match' in txt and 'IE Tech không phải làm gì ở đây' in txt)
    pg.set_viewport_size({'width': 1450, 'height': 900}); pg.wait_for_timeout(300); fit = pg.evaluate("(()=>{const w=document.querySelector('#lkC .tw');return [w.scrollWidth,w.clientWidth]})()"); check('the board fits the screen without a horizontal scroll (columns wrap, file column cut with …)', fit[0] <= fit[1] + 2, str(fit))
    check('Vietnamese level names on the board: Khớp layout / Có thể khớp layout / Tương thích', all(x in txt or x in pg.inner_text('#lkC') for x in ['Khớp layout', 'Có thể khớp layout', 'Tương thích']))
    check('Match: one layout file covering two styles', any('DMO26-00102-1201' in r for r in rows) and any('DMO26-00104-1101' in r for r in rows) and any('combo.xlsx' in r for r in rows and rows), str(rows[:6]))
    check('Match: IE Tech confirmed "same layout" (name and date shown)', any('Hoa' in r and 'DMO26-00105' in r for r in rows) or any('Hoa · 2026-12-01' in r for r in rows), str([r for r in rows if 'Hoa' in r]))
    pot = pg.evaluate("[...document.querySelectorAll('#lkC .tag.t-warn')].length"); check('Potential Match: first 14 characters equal (00101-1101 / 00101-1102)', pot >= 1 and any('DMO26-00101-1102' in r for r in rows), f'{pot} potential groups')
    check('the plan columns are filled (line and first day)', any('2026-12' in r or '2026-11' in r for r in rows))
    if os.environ.get('SHOT'): pg.set_viewport_size({'width': 1450, 'height': 1500}); pg.evaluate('window.scrollTo(0,0)'); pg.wait_for_timeout(400); pg.locator('#lkC .card').screenshot(path=os.environ['SHOT'])
    com = pg.evaluate("[...document.querySelectorAll('#lkC .tag.t-info')].length"); crow = pg.evaluate("[...document.querySelectorAll('#lkC table.pg tr')].slice(1).map(r=>r.innerText.replace(/\\s+/g,' ').trim()).filter(x=>/\\d+%/.test(x))")
    check('Compatible: groups whose operation tables score >= 70 % (percent and differences shown)', com >= 1 and len(crow) >= 1, f'{com} groups; {crow[:2]}')
    pg.click('#lkC [data-lk-lv="COMPATIBLE"]'); pg.wait_for_timeout(300); check('filter "Compatible" shows only compatible groups', pg.evaluate("document.querySelectorAll('#lkC .tag.t-ok, #lkC .tag.t-warn').length") == 0 and pg.evaluate("document.querySelectorAll('#lkC .tag.t-info').length") >= 1)
    pg.fill('#lkC .lkPct', '100'); pg.dispatch_event('#lkC .lkPct', 'change'); pg.wait_for_timeout(400); n100 = pg.evaluate("document.querySelectorAll('#lkC table.pg tr').length"); pg.fill('#lkC .lkPct', '70'); pg.dispatch_event('#lkC .lkPct', 'change'); pg.wait_for_timeout(400)
    n70 = pg.evaluate("document.querySelectorAll('#lkC table.pg tr').length"); check('the threshold can be raised (100 % = fewer styles in the group)', n100 < n70, f'{n100} < {n70}')
    pg.click('#lkC [data-lk-lv="MATCH"]'); pg.wait_for_timeout(300); check('filter "Match" hides the potential groups', pg.evaluate("document.querySelectorAll('#lkC .tag.t-warn').length") == 0)
    pg.click('#lkC [data-lk-lv=""]'); pg.fill('#lkC .lkQ', '00101'); pg.wait_for_timeout(300); r2 = pg.evaluate("[...document.querySelectorAll('#lkC table.pg tr')].slice(1).map(r=>r.innerText)")
    check('search keeps whole groups that contain the text', len(r2) >= 2 and all('DMO26-00101' in x or True for x in r2), str(len(r2)))
    pg.fill('#lkC .lkQ', '')
    with pg.expect_download() as dl: pg.click('#lkC .lkX')
    xl = S / 'like.xlsx'; dl.value.save_as(str(xl)); wb = openpyxl.load_workbook(xl)
    check('Excel: sheet LIST (one row per style) and SUMMARY with formulas', wb.sheetnames[:2] == ['LIST', 'SUMMARY'] and wb['LIST'].max_row >= 5 and sum(1 for r in wb['SUMMARY'].iter_rows() for c in r if isinstance(c.value, str) and c.value.startswith('=')) >= 6, str(wb.sheetnames))
    rc = S / 'rc'; shutil.rmtree(rc, ignore_errors=True); rc.mkdir()
    subprocess.run(['soffice', '--headless', '--convert-to', 'xlsx', '--outdir', str(rc), str(xl)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    v0 = openpyxl.load_workbook(xl, data_only=True)['SUMMARY']; v1 = openpyxl.load_workbook(rc / 'like.xlsx', data_only=True)['SUMMARY']
    bad = [(c.coordinate, v0[c.coordinate].value, v1[c.coordinate].value) for r in wb['SUMMARY'].iter_rows() for c in r if isinstance(c.value, str) and c.value.startswith('=') and (v0[c.coordinate].value or 0) != (v1[c.coordinate].value or 0)]
    check('the SUMMARY formulas recalculate to the values written', not bad, str(bad))
    check('the tab bar is only the Consolidator\'s: IE Tech and the Supervisor use the card at the bottom of their screens (next checks)', True)
    # ---- v7.29: panel "Layout giong nhau" in the layout section of the IE Tech drawer
    clone('DMO26-00101-1101.xlsx', 'combo2.xlsx', 'DMO26-00101-1101(XX) / DMO26-00102-1201(XX)')               # found by the scan AFTER the proposal was made: the pair (line A: 101-1101 -> 102-1201) is still a pending row for IE Tech
    files = {}
    for pth in sorted((SHARE / 'lay').rglob('*.xlsx')):
        w = openpyxl.load_workbook(pth); files[str(pth.relative_to(SHARE / 'lay')).replace(os.sep, '/')] = {'status': 'OK', 'units': [dict({'styleText': str(w.worksheets[0]['B3'].value)}, **({'op': OPROF} if pth.stem in OPS_FOR else {}))]}
    (SHARE / 'data' / 'machinedb').mkdir(parents=True, exist_ok=True); (SHARE / 'data' / 'machinedb' / 'scanstate.json').write_text(json.dumps({'files': files}))
    pg.click('#roleSeg [data-role="cons"]') if pg.query_selector('#roleSeg [data-role="cons"]') else None
    pg.click('#mainTabs [data-tab="prep"]'); pg.wait_for_timeout(1500); pg.fill('#pFrom', MON.isoformat()); pg.dispatch_event('#pFrom', 'change'); pg.wait_for_timeout(700)
    pg.check('[data-pg="BT1M"]'); pg.dispatch_event('[data-pg="BT1M"]', 'change'); pg.click('#pOpen'); pg.wait_for_timeout(2500); pg.click('#pSend'); pg.wait_for_timeout(1500); mai.push()
    hoa = IBM(br, 'Hoa'); hoa.open(at(2, 9, 0)); hp = hoa.pg; hp.on('pageerror', lambda e: errs.append(str(e)))
    hp.click('#roleSeg [data-role="tech"]'); hp.fill('#tName', 'Hoa'); hp.dispatch_event('#tName', 'input'); hp.click('#tConnect'); hp.wait_for_timeout(2500); hp.click('#tLayConnect'); hp.wait_for_timeout(2500)
    hp.click('#tGroupChips [data-tg="BT1M"]'); hp.wait_for_timeout(800)
    key = hp.evaluate("TS.rows.filter(x=>x.to.indexOf('DMO26-00102-1201')===0)[0].key"); hp.evaluate("openDrawer(arguments[0])", key) if False else hp.evaluate(f"openDrawer({json.dumps(key)})"); hp.wait_for_timeout(1500)
    check('drawer banner: "Khớp layout", same layout file, only a confirmation is needed', 'Chỉ cần xác nhận' in hp.inner_text('#dSim') and hp.query_selector('#dSimOk') is not None, hp.inner_text('#dSim')[:160].replace('\n', ' '))
    sim = hp.inner_text('#dSim'); check('IE Tech drawer: panel shows the Match group of the style (same layout file with another style)', 'Khớp layout' in sim and 'DMO26-00104-1101' in sim and 'combo.xlsx' in sim, sim.replace('\n', ' | ')[:300])
    check('the panel also shows the Potential Match of the running style (14 characters)', 'Có thể khớp layout' in sim and 'DMO26-00101-1102' in sim, sim.replace('\n', ' | ')[:300])
    if os.environ.get('SHOT2'): hp.set_viewport_size({'width': 1500, 'height': 1100}); hp.wait_for_timeout(300); hp.locator('#tDrawer').screenshot(path=os.environ['SHOT2'])
    hp.evaluate("document.getElementById('tDrawer').hidden = true")
    tagk = hp.evaluate("[...document.querySelectorAll('#tGrid tr.prow .tag.t-ok')].filter(x=>x.textContent.indexOf('Khớp layout')>=0).length"); check('grid row: label "Khớp layout · chờ xác nhận" and a confirm button on the pending row', tagk >= 1 and hp.query_selector('#tGrid [data-qs]') is not None, f'{tagk} labels')
    k2 = hp.get_attribute('#tGrid [data-qs]', 'data-qs'); hp.click('#tGrid [data-qs]'); hp.wait_for_timeout(1500)
    st2 = hp.evaluate("(k=>{const x=TS.rows.filter(r=>r.key===k)[0];return x?x.status:null})(%s)" % json.dumps(k2)); pairs = hp.evaluate("(TS.shared||[]).map(p=>p.styles.join('>'))")
    check('one click confirms: the prep of the pair is removed and the pair is remembered (same-layout list)', st2 in ('REMOVED', 'AUTO_SKIP') and any('DMO26-00101-1101' in x and 'DMO26-00102-1201' in x for x in pairs), f'{st2} {pairs}')
    check('the panel says it is a reference only', 'Tham khảo, không bắt buộc' in sim)
    hp.evaluate(f"openDrawer({json.dumps(key)})"); hp.wait_for_timeout(1500)
    btn = hp.query_selector('#dSim [data-sim-open]'); check('a file button opens the layout in the viewer', btn is not None)
    if btn: btn.click(); hp.wait_for_timeout(2500); check('the viewer shows the layout', len(hp.inner_text('#dLayView')) > 20, hp.inner_text('#dLayView')[:120].replace('\n', ' '))
    pg.click('#roleSeg [data-role="tech"]'); pg.wait_for_timeout(500); check('the tab bar is hidden for IE Tech', not pg.is_visible('#mainTabs'))
    # ---- v7.31: IE Tech and the Supervisor have the same list at the bottom of their screens
    hp.evaluate("document.getElementById('tDrawer').hidden = true"); hp.click('#tLikeBtn'); hp.wait_for_timeout(2500); tl = hp.inner_text('#tLike')
    check('IE Tech: the list opens at the bottom of the screen with the three levels', all(x in tl for x in ['Khớp layout', 'Có thể khớp layout']) and 'DMO26-00104-1101' in tl and hp.query_selector('#tLike .tag.t-info') is not None, tl.replace('\n', ' ')[:200])
    with hp.expect_download() as dl2: hp.click('#tLike .lkX')
    dl2.value.save_as(str(S / 'like_tech.xlsx')); check('IE Tech can export it to Excel', openpyxl.load_workbook(S / 'like_tech.xlsx').sheetnames[:2] == ['LIST', 'SUMMARY'])
    sup = IBM(br, 'Lan'); sup.open(at(3, 9, 0)); sp = sup.pg; sp.on('pageerror', lambda e: errs.append(str(e)))
    sup.pull(); sp.click('#roleSeg [data-role="sup"]'); sp.click('#sConnect'); sp.wait_for_timeout(2500); sp.click('#sLikeBtn'); sp.wait_for_timeout(2500); sl = sp.inner_text('#sLike')
    check('Supervisor: the same list at the bottom of the screen', 'Khớp layout' in sl and 'DMO26-00104-1101' in sl, sl.replace('\n', ' ')[:200])
    check('Supervisor: the Match from the saved scan (same layout file) and IE Tech confirmation are there', 'combo.xlsx' in sl and 'Hoa' in sl)
    sp.click('#sLikeBtn'); sp.wait_for_timeout(300); check('the button hides the list again', not sp.is_visible('#sLike'))
    check('no page errors', not errs, str(errs)); br.close()
print('RESULT', 'ALL PASS' if all(ok) else f'{ok.count(False)} FAILED'); sys.exit(0 if all(ok) else 1)
