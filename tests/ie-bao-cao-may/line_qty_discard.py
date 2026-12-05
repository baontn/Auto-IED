#!/usr/bin/env python3
"""IE Bao cao may v7.44: IE Tech edits the machines of the RUNNING style and discards all changes of a line (RESET records).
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
    g0 = G(); line = [l for l, r in g0['ri'].items() if r.get('qty')][0]; run = g0['ri'][line]['style']; plan = g0['ri'][line]['qty']['plan']
    check('the running style shows its machines and a ✎ button (data-tq)', hp.evaluate("!!document.querySelector('#tGrid [data-tq=\"%s\"]')" % line), f'{line} {run} plan={plan}')
    check('no discard button on an unchanged line', hp.evaluate("!document.querySelector('#tGrid [data-ld=\"%s\"]')" % line))
    hp.click(f'#tGrid [data-tq="{line}"]'); hp.wait_for_timeout(400)
    check('the machines dialog opens with the planned number', hp.is_visible('#qDlg') and hp.input_value('#qNum') == str(plan), hp.input_value('#qNum'))
    new = plan + 3; hp.fill('#qNum', str(new)); hp.click('#qSave'); hp.wait_for_timeout(1500); g1 = G()
    days = [d for d in g1['days'] if g1['lines'][line][run].get(d)]
    check('every running day of the style now has the new number', days and all(g1['lines'][line][run][d] == new for d in days), f'{plan} -> {new}')
    check('the machine total of those days rose by 3', g1['prod'][days[0]] == g0['prod'][days[0]] + 3, f"{g0['prod'][days[0]]} -> {g1['prod'][days[0]]}")
    check('the discard button appears on the changed line', hp.evaluate("!!document.querySelector('#tGrid [data-ld=\"%s\"]')" % line))
    # also a date change on the line, then discard everything
    btns = hp.evaluate("[...document.querySelectorAll('#tGrid [data-te2]')].map(b=>b.dataset.te2).filter(k=>k.startsWith('%s|'))" % line)
    if btns:
        hp.click(f'#tGrid [data-te2="{btns[0]}"]'); hp.wait_for_timeout(400); cur = hp.input_value('#eDate'); dd = g1['days']; hp.fill('#eDate', dd[dd.index(cur) + 1]); hp.click('#eSave'); hp.wait_for_timeout(1500)
    hp.click(f'#tGrid [data-ld="{line}"]'); hp.wait_for_timeout(2500); g2 = G()
    check('after the discard the machines are as in the plan again', all(g2['lines'][line][run][d] == plan for d in days), str([g2['lines'][line][run][d] for d in days][:3]))
    check('the production totals equal the original plan', g2['prod'] == g0['prod'])
    check('the next style loads on the planned day again', {s: sorted(v)[0] for s, v in g2['lines'][line].items() if v} == {s: sorted(v)[0] for s, v in g0['lines'][line].items() if v})
    check('the discard button is gone', hp.evaluate("!document.querySelector('#tGrid [data-ld=\"%s\"]')" % line))
    check('RESET records were written (history kept)', hp.evaluate("TS.reviews.filter(r=>r.decision==='RESET').length") >= (1 if btns else 0) and hp.evaluate("TS.ends.some(e=>e.qty===null)"))
    hoa.push(); mai.pull(); pg.click('#bRefresh'); pg.wait_for_timeout(3000)
    check('the Consolidator reads the same result (no machines edit left)', pg.evaluate("latestEnds(TS.ends)['%s|%s|BT1M']" % (line, run)) is None or pg.evaluate("latestEnds(TS.ends)['%s|%s|BT1M'].qty" % (line, run)) is None)
    check('no page errors', not errs, str(errs)); br.close()
print('RESULT', 'ALL PASS' if all(ok) else f'{ok.count(False)} FAILED'); sys.exit(0 if all(ok) else 1)
