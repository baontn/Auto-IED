#!/usr/bin/env python3
"""IE Bao cao may v7.51: resizable columns (resize.js) must never collapse the day columns of the IE Tech grid.
(header of v7.24 test: IE Tech can edit the end date of EVERY style row (not only the running one): the next style loads on the next working day after it
(= loading date of the changeover, production of the line moves with it, date-only record 'DATE' is not a decision on the prep).
Usage: python3 tests/ie-bao-cao-may/end_every_style.py [WORKDIR]   (synthetic demo data)"""
import sys, os, pathlib, subprocess, tempfile, datetime as dt, json
HERE = pathlib.Path(__file__).resolve().parent; REPO = HERE.parents[1]
sys.path.insert(0, str(REPO / 'tests' / 'sim'))
import simlib; from simlib import *
S = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp()); S.mkdir(parents=True, exist_ok=True)
subprocess.run([sys.executable, str(REPO / 'tools/manual_shots/make_demo_data.py'), str(S / 'world')], check=True, stdout=subprocess.DEVNULL)
setup(S / 'world', S); SHARE = simlib.SHARE
CHROME = dict(executable_path=os.environ.get('CHROME', '/opt/pw-browsers/chromium'), args=['--no-sandbox'])
ok = []
def check(n, c, x=''): ok.append(bool(c)); print(('PASS ' if c else 'FAIL ') + n, x)
with sync_playwright() as p:
    br = p.chromium.launch(**CHROME); errs = []
    mai = IBM(br, 'Mai'); mai.open(at(1, 8, 30)); mai.load(); pg = mai.pg; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.click('#mainTabs [data-tab="prep"]'); pg.wait_for_timeout(1500); pg.fill('#pFrom', MON.isoformat()); pg.dispatch_event('#pFrom', 'change'); pg.wait_for_timeout(700)
    pg.check('[data-pg="BT1M"]'); pg.dispatch_event('[data-pg="BT1M"]', 'change'); pg.click('#pOpen'); pg.wait_for_timeout(2500)
    pg.click('#pSend'); pg.wait_for_timeout(1500); mai.push()
    hoa = IBM(br, 'Hoa'); hoa.open(at(2, 9, 0)); hp = hoa.pg; hp.on('pageerror', lambda e: errs.append(str(e)))
    hp.click('#roleSeg [data-role="tech"]'); hp.fill('#tName', 'Hoa'); hp.dispatch_event('#tName', 'input'); hp.click('#tConnect'); hp.wait_for_timeout(2500)
    hp.click('#tGroupChips [data-tg="BT1M"]'); hp.wait_for_timeout(800)
    G = lambda: hp.evaluate("""()=>{const G0=latestGrid('BT1M');const M=groupModel(G0,TS.rows.filter(x=>x.group==='BT1M'),latestEnds(TS.ends));return {ri:M.runInfo,prod:M.prod,days:G0.days,lines:Object.fromEntries(Object.keys(M.G.lines).map(l=>[l,M.G.lines[l].styles]))}}""")
    hp.evaluate("tSimMatch=function(x){return null;}")
    W = lambda: hp.evaluate("""()=>{const th=[...document.querySelectorAll('#tGrid .tw > table.pg tr:first-child th')];return {n:th.length,w:th.map(x=>Math.round(x.getBoundingClientRect().width)),cls:document.querySelector('#tGrid .tw > table.pg').className}}""")
    w0 = W(); check('before any resize the day columns have a normal width (>= 28 px)', min(w0['w'][3:]) >= 28, str(w0['w'][:8]))
    # 1) stored widths of ANOTHER (smaller) table land on the grid: the batch card shifts the table number
    hp.evaluate("RZ.w['tGrid#0']={0:60,1:380,2:60,3:60,4:30}"); hp.evaluate("techRender()"); hp.wait_for_timeout(500); w1 = W()
    check('widths stored for a 5-column table must not squeeze the day columns', min(w1['w'][3:]) >= 28 and w1['n'] == w0['n'], str(w1['w'][:10]))
    # 2) the user drags a column edge in the grid, then the grid gets MORE columns than when it was frozen
    hp.evaluate("delete RZ.w['tGrid#0']"); hp.evaluate("techRender()"); hp.wait_for_timeout(300)
    box = hp.locator('#tGrid .tw > table.pg tr:first-child th').nth(3).bounding_box(); hp.mouse.move(box['x'] + box['width'] - 2, box['y'] + 5); hp.mouse.down(); hp.mouse.move(box['x'] + box['width'] + 30, box['y'] + 5); hp.mouse.up(); hp.wait_for_timeout(200)
    w2 = W(); check('after dragging one edge the other day columns keep a readable width', min(w2['w'][3:]) >= 28, str(w2['w'][:10]))
    hp.evaluate("(()=>{const k=Object.keys(RZ.w)[0]; const o=RZ.w[k]; const n=Object.keys(o).length; for(let i=Math.floor(n/2);i<n;i++) delete o[i]; })()"); hp.evaluate("techRender()"); hp.wait_for_timeout(400)
    w3 = W(); check('a table with more columns than the stored widths does not collapse the extra ones', min(w3['w'][3:]) >= 28, str(w3['w'][:12]))
    hp.evaluate("RZ.w={'tGrid#0':{0:60,1:380,2:60}}; RZ.n={'tGrid#0':3}"); hp.evaluate("techRender()"); hp.wait_for_timeout(400); w4 = W()
    check('stored widths of a table with another column count are ignored (grid keeps its automatic widths)', 'rzw' not in w4['cls'] and w4['w'][1] < 200, str(w4['w'][:6]) + ' ' + w4['cls'])
    hp.evaluate("RZ.w={}; RZ.n={}"); hp.evaluate("techRender()"); hp.wait_for_timeout(300)
    check('no page errors', not errs, str(errs)); br.close()
print('RESULT', 'ALL PASS' if all(ok) else f'{ok.count(False)} FAILED'); sys.exit(0 if all(ok) else 1)
