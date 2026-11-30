#!/usr/bin/env python3
"""IE Bao cao may v7.28: a proposal without the available machines of a group (older version) -> red note in IE Tech and Remaining shortage (synthetic demo data)."""
import sys, os, pathlib, subprocess, tempfile, json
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
    pg.check('[data-pg="BT1M"]'); pg.dispatch_event('[data-pg="BT1M"]', 'change'); pg.click('#pOpen'); pg.wait_for_timeout(2500); pg.click('#pSend'); pg.wait_for_timeout(1500); mai.push()
    f = sorted((SHARE / 'data/prep/proposals').glob('*.json'))[-1]; d = json.loads(f.read_text()); d['grid']['BT1M']['avail'] = None; f.write_text(json.dumps(d))          # a proposal of an older version
    hoa = IBM(br, 'Hoa'); hoa.open(at(2, 9, 0)); hp = hoa.pg; hp.on('pageerror', lambda e: errs.append(str(e)))
    hp.click('#roleSeg [data-role="tech"]'); hp.fill('#tName', 'Hoa'); hp.dispatch_event('#tName', 'input'); hp.click('#tConnect'); hp.wait_for_timeout(2500); hp.click('#tGroupChips [data-tg="BT1M"]'); hp.wait_for_timeout(800)
    check('IE Tech shows the red note for a group without available machines', 'chưa có số máy sẵn có của nhóm BT1M' in hp.inner_text('#tGrid'))
    sup = IBM(br, 'Lan'); sup.open(at(2, 11, 0)); sp = sup.pg; sp.click('#roleSeg [data-role="sup"]'); sp.click('#sConnect'); sp.wait_for_timeout(2500)
    check('Remaining shortage shows the note too', 'Chưa có số máy sẵn có trong đề xuất của: BT1M' in sp.inner_text('#rsS'))
    check('no page errors', not errs, str(errs)); br.close()
print('RESULT', 'ALL PASS' if all(ok) else f'{ok.count(False)} FAILED'); sys.exit(0 if all(ok) else 1)
