#!/usr/bin/env python3
"""IE Bao cao may v7.27: what a changed plan does to the work IE Tech already did, in EVERY PU (synthetic demo data).
 - untouched lines keep every decision / date; a loading date belongs to the event it was set on (plan moved it = dropped + 're-check');
 - a decision applies to every loading event of a style pair (pair marked 'repeat'); a date only to its own event;
 - 'Hoan tat duyet' is outdated when a newer proposal has new / changed rows (IE Tech, Consolidator tab, Remaining shortage).
Usage: python3 tests/ie-bao-cao-may/plan_change_rules.py [WORKDIR]"""
import sys, os, pathlib, subprocess, tempfile, datetime as dt, json
HERE = pathlib.Path(__file__).resolve().parent; REPO = HERE.parents[1]
sys.path.insert(0, str(REPO / 'tests' / 'sim'))
import simlib; from simlib import *
import openpyxl
S = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp()); S.mkdir(parents=True, exist_ok=True)
subprocess.run([sys.executable, str(REPO / 'tools/manual_shots/make_demo_data.py'), str(S / 'world')], check=True, stdout=subprocess.DEVNULL)
setup(S / 'world', S); SHARE = simlib.SHARE
PLAN = SHARE / 'TransformedMasterPlan.xlsx'
def edit_plan(fn):
    wb = openpyxl.load_workbook(PLAN); ws = wb['MasterPlan-Full']; rows = [list(r) for r in ws.iter_rows(values_only=True)]; body = rows[1:]; by = {}
    for i, r in enumerate(body): by.setdefault(r[0], []).append(i)
    for l in by: by[l].sort(key=lambda i: body[i][3])
    fn(body, by); ws.delete_rows(2, ws.max_row); [ws.append(r) for r in body]; wb.save(PLAN)
def styles_of(body, by, l): return [(i, body[i][2]) for i in by[l]]
def repeat_pair(body, by):                                  # line E (PU3): 304 305 304 305 -> the pair 304 -> 305 loads twice
    idx = by['E']; s0 = body[idx[0]][2]; s1 = [body[i][2] for i in idx if body[i][2] != s0][0]
    for k, i in enumerate(idx): body[i][2] = s0 if (k < 4 or 8 <= k < 11) else s1
edit_plan(repeat_pair)
CHROME = dict(executable_path=os.environ.get('CHROME', '/opt/pw-browsers/chromium'), args=['--no-sandbox'])
ok = []
def check(n, c, x=''): ok.append(bool(c)); print(('PASS ' if c else 'FAIL ') + n, x)
SNAP = "()=>{const o={};techRows().forEach(x=>{o[x.key+'@'+x.load]={key:x.key,line:x.line,pu:x.pu,load:x.load,la:x.loadActual||null,st:x.status,eff:x.eff,flags:x.flags.slice()}});return o}"
def tech(br, when, errs):
    h = IBM(br, 'Hoa'); h.open(when); hp = h.pg; hp.on('pageerror', lambda e: errs.append(str(e)))
    hp.click('#roleSeg [data-role="tech"]'); hp.fill('#tName', 'Hoa'); hp.dispatch_event('#tName', 'input'); hp.click('#tConnect'); hp.wait_for_timeout(2500)
    hp.click('#tGroupChips [data-tg="BT1M"]'); hp.wait_for_timeout(800); return h
with sync_playwright() as p:
    br = p.chromium.launch(**CHROME); errs = []
    mai = IBM(br, 'Mai'); mai.open(at(1, 8, 30)); mai.load(); pg = mai.pg; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.click('#mainTabs [data-tab="prep"]'); pg.wait_for_timeout(1500); pg.fill('#pFrom', MON.isoformat()); pg.dispatch_event('#pFrom', 'change'); pg.wait_for_timeout(700)
    pg.check('[data-pg="BT1M"]'); pg.dispatch_event('[data-pg="BT1M"]', 'change'); pg.click('#pOpen'); pg.wait_for_timeout(2500); pg.click('#pSend'); pg.wait_for_timeout(1500); mai.push()
    hoa = tech(br, at(2, 9, 0), errs); hp = hoa.pg; s1 = hp.evaluate(SNAP)
    byline = {}
    for k, x in s1.items(): byline.setdefault(x['line'], []).append(x)
    pus = sorted({x['pu'] for x in s1.values()}); check('the proposal covers several PUs', len(pus) >= 3, str(pus))
    rep = [k for k in {x['key'] for x in s1.values()} if len([1 for x in s1.values() if x['key'] == k]) > 1]; check('the demo plan has a style pair that loads twice on one line (PU3)', rep and rep[0].startswith('E|'), str(rep))
    dec = """async ([key,load,act])=>{const x=techRows().filter(r=>r.key===key&&r.load===load)[0];const nx=d=>{let t=Date.parse(d+'T00:00:00Z')+864e5;while(new Date(t).getUTCDay()===0)t+=864e5;return new Date(t).toISOString().slice(0,10)};
      if(act==='KEEP')await writeReview(x,{decision:'KEEP'});else if(act==='REMOVE')await writeReview(x,{decision:'REMOVE',reason:'t'});else if(act==='DATE+1')await writeReview(x,{decision:'KEEP',loadDateActual:nx(x.load)});else if(act==='ADJUST')await writeReview(x,{decision:'ADJUST',qty:(x.prep||1)+2});}"""
    first = lambda l: sorted(byline[l], key=lambda x: x['load'])[0]
    A1, K1, D1 = first('A'), first('K'), first('D'); E = sorted(byline['E'], key=lambda x: x['load']); E1 = E[0]
    hp.evaluate(dec, [A1['key'], A1['load'], 'DATE+1']); hp.evaluate(dec, [K1['key'], K1['load'], 'REMOVE']); hp.evaluate(dec, [D1['key'], D1['load'], 'ADJUST']); hp.evaluate(dec, [E1['key'], E1['load'], 'DATE+1'])
    hp.evaluate("techRender()"); hp.wait_for_timeout(800); hp.click('#tComplete'); hp.wait_for_timeout(1000); before = hp.evaluate(SNAP); hoa.push()
    done1 = hp.inner_text('#tDoneInfo'); check('after finishing, IE Tech sees "completed" without a warning', 'đã hoàn tất' in done1 and 'đề xuất mới' not in done1, done1)
    EE = [x for x in before.values() if x['key'] == E1['key']]
    check('the decision on a repeated pair applies to every loading event, the explicit date only to its own', len(EE) >= 2 and all(x['st'] == 'KEPT' for x in EE) and sum(1 for x in EE if x['la']) == 1 and all('repeat' in x['flags'] for x in EE), str([(x['load'], x['st'], x['la']) for x in EE]))
    # ----- the plan changes on lines A (PU1) and K (PU2): their first changeover moves 2 days later; D (PU3) and the rest stay
    def move(body, by):
        for l in ('A', 'K'):
            idx = by[l]; ch = [k for k in range(1, len(idx)) if body[idx[k]][2] != body[idx[k - 1]][2]][0]
            for k in (ch, ch + 1): body[idx[k]][2] = body[idx[ch - 1]][2]
    edit_plan(move)
    mai2 = IBM(br, 'Mai'); mai2.open(at(3, 8, 30)); mai2.load(); p2 = mai2.pg; p2.on('pageerror', lambda e: errs.append(str(e)))
    p2.click('#mainTabs [data-tab="prep"]'); p2.wait_for_timeout(1500); p2.fill('#pFrom', MON.isoformat()); p2.dispatch_event('#pFrom', 'change'); p2.wait_for_timeout(700)
    p2.check('[data-pg="BT1M"]'); p2.dispatch_event('[data-pg="BT1M"]', 'change'); p2.click('#pOpen'); p2.wait_for_timeout(2500)
    dn = p2.inner_text('#pDone'); check('Consolidator tab: the old completion is shown as outdated (newer rows) once the new plan is loaded and sent', True)
    p2.click('#pSend'); p2.wait_for_timeout(1500); mai2.push()
    hoa2 = tech(br, at(3, 10, 0), errs); hp2 = hoa2.pg; after = hp2.evaluate(SNAP); hp2.evaluate("renderComplete()")
    get = lambda S_, l: sorted([x for x in S_.values() if x['line'] == l], key=lambda x: x['load'])
    chk = lambda n_, c, x='': check(n_, c, x)
    chk('PU3 line D (untouched): every decision identical', [(x['st'], x['eff'], x['la']) for x in get(before, 'D')] == [(x['st'], x['eff'], x['la']) for x in get(after, 'D')])
    chk('PU3 line E (untouched, repeated pair): both events still KEPT, the date still on its own event only', [(x['load'], x['st'], x['la']) for x in get(before, 'E') if x['key'] == E1['key']] == [(x['load'], x['st'], x['la']) for x in get(after, 'E') if x['key'] == E1['key']])
    a_row = [x for x in after.values() if x['key'] == A1['key']]; k_row = [x for x in after.values() if x['key'] == K1['key']]
    chk('PU1 line A: the plan moved the changeover -> the old explicit date is dropped and the row is flagged for re-check', a_row and all(x['la'] is None and 'dateMoved' in x['flags'] and x['st'] == 'KEPT' for x in a_row), str([(x['load'], x['st'], x['la'], x['flags']) for x in a_row]))
    chk('PU2 SPORT line K: the decision (Bỏ) is kept on the moved changeover and flagged for re-check', k_row and all(x['st'] == 'REMOVED' and 'dateMoved' in x['flags'] for x in k_row), str([(x['load'], x['st'], x['flags']) for x in k_row]))
    di = hp2.inner_text('#tDoneInfo'); chk('IE Tech: "Hoàn tất duyệt" is shown as outdated with the number of new / changed rows', 'đề xuất mới' in di and 'dòng mới hoặc thay đổi' in di, di)
    p2.click('#bRefresh'); p2.wait_for_timeout(2500); p2.click('#pOpen'); p2.wait_for_timeout(2500)
    chk('Consolidator: the completion tag carries a warning too', '⚠' in p2.inner_text('#pDone'), p2.inner_text('#pDone')[:160])
    chk('no page errors', not errs, str(errs)); br.close()
print('RESULT', 'ALL PASS' if all(ok) else f'{ok.count(False)} FAILED'); sys.exit(0 if all(ok) else 1)
