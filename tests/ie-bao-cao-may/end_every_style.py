#!/usr/bin/env python3
"""IE Bao cao may v7.24: IE Tech can edit the end date of EVERY style row (not only the running one): the next style loads on the next working day after it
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
    btns = hp.evaluate("[...document.querySelectorAll('#tGrid [data-te2]')].map(b=>b.dataset.te2)")
    check('a button for the end date is on style rows that are not the running one', len(btns) >= 2, str(btns[:3]))
    check('the running style keeps its own end-date button (data-te)', hp.evaluate("document.querySelectorAll('#tGrid [data-te]').length") >= 1)
    line, A, B = btns[0].split('|')
    info = lambda: hp.evaluate("""([l,B])=>{const G=latestGrid('BT1M');const M=groupModel(G,TS.rows.filter(x=>x.group==='BT1M'),latestEnds(TS.ends));const f=s=>Object.keys((s[B]||{})).sort()[0];
      const pr=TS.rows.filter(x=>x.group==='BT1M'&&x.line===l&&x.to===B)[0];return {first:f(M.G.lines[l].styles),plan:f(G.lines[l].styles),status:pr&&pr.status,days:G.days}}""", [line, B])
    before = info(); days = before['days']; i0 = days.index(before['first']); newEnd = days[i0 + 1]               # end the style 2 working days later than planned (end = day before the load)
    hp.click(f'#tGrid [data-te2="{btns[0]}"]'); hp.wait_for_timeout(500)
    check('the dialog opens with the end date of the style (the day before the next style loads)', hp.is_visible('#eDlg') and hp.input_value('#eDate') == days[i0 - 1], hp.input_value('#eDate'))
    hp.fill('#eDate', newEnd); hp.click('#eSave'); hp.wait_for_timeout(1500)
    after = info(); exp = days[days.index(newEnd) + 1]
    check('the next style now loads on the next working day after the chosen end date', after['first'] == exp, f"{before['first']} -> {after['first']} (expected {exp})")
    check('the prep row of that changeover is still pending (a date is not a decision)', after['status'] in (None, 'PENDING') and before['status'] == after['status'], str(after['status']))
    recs = hp.evaluate("TS.reviews.filter(r=>r.key.indexOf('%s|%s|%s')===0).map(r=>({d:r.decision,l:r.loadDateActual}))" % (line, A, B)); check('a record with decision DATE and the loading date was written', recs and recs[-1]['d'] in ('DATE',) and recs[-1]['l'] == exp, str(recs))
    hoa.push(); mai.pull(); pg.click('#bRefresh'); pg.wait_for_timeout(3000); pg.click('#pOpen'); pg.wait_for_timeout(3000)
    rows = pg.evaluate("PS.rows.filter(x=>x.line==='%s'&&x.to==='%s').map(x=>({st:x.status,la:x.loadActual&&new Date(x.loadActual).toISOString().slice(0,10)}))" % (line, B))
    check('the Consolidator sees the moved loading date, and the row is still not reviewed', rows and rows[0]['la'] == exp and rows[0]['st'] == 'PENDING', str(rows))
    hp.click(f'#tGrid [data-te2="{btns[0]}"]'); hp.wait_for_timeout(500); hp.click('#ePlan'); hp.wait_for_timeout(1500)
    back = info(); check('"as in the plan" puts the next style back on its planned day', back['first'] == before['plan'], f"{back['first']} vs {before['plan']}")
    # v7.42: the LAST style of a line (nothing follows it) can have its end date edited too
    tes = hp.evaluate("[...document.querySelectorAll('#tGrid [data-tes]')].map(b=>b.dataset.te+'|'+b.dataset.tes)")
    check('the last style of a line (no changeover after it) has an end-date button (data-tes)', len(tes) >= 1, str(tes[:3]))
    tl, tS = tes[0].split('|')
    last = lambda: hp.evaluate("""([l,S])=>{const G=latestGrid('BT1M');const M=groupModel(G,TS.rows.filter(x=>x.group==='BT1M'),latestEnds(TS.ends));const q=M.G.lines[l].styles[S]||{};const d=Object.keys(q).sort();return {last:d[d.length-1]||null,plan:Object.keys(G.lines[l].styles[S]).sort().pop(),days:G.days,n:d.length}}""", [tl, tS])
    b0 = last(); di = b0['days'].index(b0['plan']); cut = b0['days'][di - 1]
    hp.click(f'#tGrid [data-tes="{tS}"][data-te="{tl}"]'); hp.wait_for_timeout(500)
    check('the dialog opens with the last production day of that style', hp.is_visible('#eDlg') and hp.input_value('#eDate') == b0['plan'], hp.input_value('#eDate'))
    hp.fill('#eDate', cut); hp.click('#eSave'); hp.wait_for_timeout(1500); b1 = last()
    check('the style now ends on the chosen day (the later production days are cut)', b1['last'] == cut and b1['n'] == b0['n'] - 1, f"{b0['last']} -> {b1['last']}")
    check('the record is a line-end record for that line and style', hp.evaluate("TS.ends.some(e=>e.line==='%s'&&e.style==='%s'&&e.endDate==='%s')" % (tl, tS, cut)))
    hp.click(f'#tGrid [data-tes="{tS}"][data-te="{tl}"]'); hp.wait_for_timeout(500); hp.click('#ePlan'); hp.wait_for_timeout(1500); b2 = last()
    check('"as in the plan" gives the planned last day back', b2['last'] == b0['last'], f"{b2['last']} vs {b0['last']}")
    # v7.43: the end date of the PREVIOUS style can be edited in the drawer of the next order's prep row
    hp.evaluate("([l,B])=>{const x=TS.rows.filter(r=>r.group==='BT1M'&&r.line===l&&r.to===B)[0]; if(x) openDrawer(x.key)}", [line, B]); hp.wait_for_timeout(500)
    check('the drawer shows the previous style and its end date + an edit button', hp.is_visible('#dPrevB') and A.split(' + ')[0] in hp.inner_text('#dPrevV'), hp.inner_text('#dPrevV'))
    hp.click('#dPrevB'); hp.wait_for_timeout(500)
    d0 = info(); dd = d0['days']; ne = dd[dd.index(d0['first']) ]
    check('the end-date dialog opens from the drawer', hp.is_visible('#eDlg'))
    hp.fill('#eDate', ne); hp.click('#eSave'); hp.wait_for_timeout(1500); d1 = info()
    check('the next style loads the day after the chosen end date (set from the drawer)', d1['first'] == dd[dd.index(ne) + 1], f"{d0['first']} -> {d1['first']}")
    check('the drawer is open again with the new date', hp.is_visible('#tDrawer') and hp.input_value('#dDate') == d1['first'], hp.input_value('#dDate'))
    check('no page errors', not errs, str(errs)); br.close()
print('RESULT', 'ALL PASS' if all(ok) else f'{ok.count(False)} FAILED'); sys.exit(0 if all(ok) else 1)
