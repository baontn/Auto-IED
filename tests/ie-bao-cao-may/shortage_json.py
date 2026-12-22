#!/usr/bin/env python3
"""IE Bao cao may v7.50: sending the prep proposal also writes data\\prep\\shortage.json (machine status per open group for the Supervisor Dashboard).
Turnkey (synthetic demo data). Usage: python3 tests/ie-bao-cao-may/shortage_json.py [WORKDIR]"""
import sys, os, json, pathlib, subprocess, tempfile
HERE = pathlib.Path(__file__).resolve().parent; REPO = HERE.parents[1]
sys.path.insert(0, str(REPO / 'tests' / 'sim'))
import simlib; from simlib import *
S = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp()); S.mkdir(parents=True, exist_ok=True)
subprocess.run([sys.executable, str(REPO / 'tools/manual_shots/make_demo_data.py'), str(S / 'world')], check=True, stdout=subprocess.DEVNULL)
setup(S / 'world', S); SHARE = simlib.SHARE
CHROME = dict(executable_path=os.environ['CHROME'], args=['--no-sandbox']) if os.environ.get('CHROME') else (dict(channel='msedge') if os.name == 'nt' else dict(executable_path='/opt/pw-browsers/chromium', args=['--no-sandbox']))
ok = []
def check(n, c, x=''): ok.append(bool(c)); print(('PASS ' if c else 'FAIL ') + n, '' if c else x)
with sync_playwright() as p:
    br = p.chromium.launch(**CHROME)
    mai = IBM(br, 'Mai'); mai.open(at(1, 8, 30)); mai.load(); pg = mai.pg; errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.click('#mainTabs [data-tab="prep"]'); pg.wait_for_timeout(1500); pg.fill('#pFrom', MON.isoformat()); pg.dispatch_event('#pFrom', 'change'); pg.wait_for_timeout(700)
    for g in ('BT1M', 'ZZM'): pg.check(f'[data-pg="{g}"]'); pg.dispatch_event(f'[data-pg="{g}"]', 'change')
    pg.fill('[data-pr="ZZM"]', '100'); pg.dispatch_event('[data-pr="ZZM"]', 'input'); pg.click('#pOpen'); pg.wait_for_timeout(2500)
    mine = pg.evaluate("PS.open.map(g=>{const G=gridOf(g);return {group:g,peak:Math.max(...G.days.map(d=>G.total[d]||0)),avail:G.avail,short:G.days.filter(d=>G.bal[d]!=null&&G.bal[d]<0).length}})")
    pg.click('#pSend'); pg.wait_for_timeout(1500); mai.push()
    f = SHARE / 'data' / 'prep' / 'shortage.json'
    check('prep/shortage.json is written when the proposal is sent', f.exists())
    J = json.loads(f.read_text(encoding='utf-8')) if f.exists() else {}
    check('header: version 1, at, by = the sender', J.get('version') == 1 and J.get('by') == 'Mai' and J.get('at'), str(J)[:200])
    gs = {g['group']: g for g in J.get('groups', [])}
    check('one entry per open group', sorted(gs) == sorted(m['group'] for m in mine), str(list(gs)))
    for m in mine:
        g = gs.get(m['group'], {})
        check(f"{m['group']}: need = peak of production + prep, avail = machines available", g.get('need') == m['peak'] and g.get('avail') == m['avail'], f"{g.get('need')}/{g.get('avail')} vs {m}")
        check(f"{m['group']}: firstShort is an ISO day exactly when the group has a short day", (len(g.get('firstShort', '')) == 10) == (m['short'] > 0), f"{g.get('firstShort')} {m['short']}")
        pus = g.get('pus', {})
        check(f"{m['group']}: per PU inUse / prepped / idle are non-negative integers", pus and all(isinstance(v.get(k), int) and v[k] >= 0 for v in pus.values() for k in ('inUse', 'prepped', 'idle')), str(pus))
        check(f"{m['group']}: idle never exceeds inUse", all(v['idle'] <= v['inUse'] for v in pus.values()), str(pus))
    check('no JavaScript error', not errs, str(errs))
    br.close()
print(sum(ok), '/', len(ok), 'passed'); sys.exit(0 if all(ok) else 1)
