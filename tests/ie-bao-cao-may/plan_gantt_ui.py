#!/usr/bin/env python3
"""IE Bao cao may v7.33: tab "Ke hoach" (Gantt-like plan board: style name only on its loading day, status Khong doi / De doi / Moi by layout, new styles per day) and the PU names of Linemapping.xlsx
(PU2 Sport / PU2 Intimate) in every role (synthetic demo data).  Usage: python3 tests/ie-bao-cao-may/plan_gantt_ui.py [WORKDIR]"""
import datetime, sys, os, pathlib, subprocess, tempfile, shutil, json
HERE = pathlib.Path(__file__).resolve().parent; REPO = HERE.parents[1]
sys.path.insert(0, str(REPO / 'tests' / 'sim'))
import simlib; from simlib import *
import openpyxl
S = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp()); S.mkdir(parents=True, exist_ok=True)
subprocess.run([sys.executable, str(REPO / 'tools/manual_shots/make_demo_data.py'), str(S / 'world')], check=True, stdout=subprocess.DEVNULL)
setup(S / 'world', S); SHARE = simlib.SHARE
# layouts: one file covering the styles 101-1101 and 102-1201 (line A changes from one to the other = Match); IE Tech confirmed 105-1201 / 106-1301 (line B)
lay = SHARE / 'lay' / 'PU1'; wb = openpyxl.load_workbook(lay / 'DMO26-00101-1101.xlsx'); wb.worksheets[0]['B3'] = 'DMO26-00101-1101(XX) / DMO26-00102-1201(XX)'; wb.save(lay / 'combo.xlsx')
(SHARE / 'data' / 'prep' / 'shared').mkdir(parents=True, exist_ok=True)
(SHARE / 'data' / 'prep' / 'shared' / '1.json').write_text(json.dumps({'styles': ['DMO26-00105-1201(XX)', 'DMO26-00106-1301(XX)'], 'by': 'Hoa', 'at': '2026-12-01T09:00:00Z'}))
# plan: line E second style becomes 304-3102 (same first 14 characters as 304-3101 = Potential)
pl = SHARE / 'TransformedMasterPlan.xlsx'; w = openpyxl.load_workbook(pl); ws = w['MasterPlan-Full']
for r in ws.iter_rows(min_row=2):
    if r[0].value == 'E' and str(r[2].value).startswith('DMO26-00305-3201'): r[2].value = 'DMO26-00304-3102(XX)'
# empty days: line K loses two days in the middle (gap), line J loses its last two days (tail)
rows = {}
for r in ws.iter_rows(min_row=2):
    if r[0].value: rows.setdefault(r[0].value, []).append(r[0].row)
for rr in sorted(rows['K'][8:10] + rows['J'][-2:], reverse=True): ws.delete_rows(rr)
w.save(pl)
# Linemapping.xlsx (the PU names of Layout Check): PU2 is split in Sport and Intimate
lm = SHARE / 'data' / 'Linemapping.xlsx'; w = openpyxl.load_workbook(lm); ws = w.worksheets[0]
for r in ws.iter_rows(min_row=2):
    if r[0].value == 'K': r[1].value = 'PU2 Sport'
    if r[0].value == 'J': r[1].value = 'PU2 Intimate'
w.save(lm)
CHROME = dict(executable_path=os.environ.get('CHROME', '/opt/pw-browsers/chromium'), args=['--no-sandbox'])
ok = []
def check(n, c, x=''): ok.append(bool(c)); print(('PASS ' if c else 'FAIL ') + n, x)
with sync_playwright() as p:
    br = p.chromium.launch(**CHROME); errs = []
    mai = IBM(br, 'Mai'); mai.open(at(1, 8, 30)); mai.load(); pg = mai.pg; pg.on('pageerror', lambda e: errs.append(str(e)))
    mai.scan(); pg.click('#mainTabs [data-tab="plan"]'); pg.wait_for_timeout(2500)
    check('PU names come from Linemapping.xlsx: PU2 Sport and PU2 Intimate (the MC Report PU LIST says PU2 SPORT)', pg.evaluate("[puOf(REF.pu,'K'),puOf(REF.pu,'J')]") == ['PU2 Sport', 'PU2 Intimate'], pg.evaluate("[puOf(REF.pu,'K'),puOf(REF.pu,'J')]"))
    heads = pg.evaluate("[...document.querySelectorAll('#gtC .gt-pu')].map(x=>x.textContent.trim())"); check('the plan board groups the lines by those PU names', 'PU2 Sport' in heads and 'PU2 Intimate' in heads and 'PU1' in heads, str(heads))
    pg.fill('#gtC .gtFrom', MON.isoformat()); pg.dispatch_event('#gtC .gtFrom', 'change'); pg.wait_for_timeout(600)
    bars = pg.evaluate("[...document.querySelectorAll('#gtC .gt-t .gt-b')].map(b=>({n:(b.querySelector('.nm')||{}).textContent||'',s:(b.querySelector('.st')||{}).textContent||'',c:b.className,w:b.offsetWidth}))")
    named = [b for b in bars if b['n']]; check('a style name is only written once per bar (its loading day), the next days of the bar are empty', len(named) >= 6 and all(b['w'] > 0 for b in bars), f'{len(named)} names on {len(bars)} bars')
    st = lambda part: [b['s'] for b in named if part in b['n']]
    check('Match layout (same layout file) = "Không đổi" with the green class', st('DMO26-00102-1201') == ['Không đổi'] and any('gt-NC' in b['c'] and 'DMO26-00102-1201' in b['n'] for b in named), str(st('DMO26-00102-1201')))
    check('Match by IE Tech confirmation = "Không đổi"', st('DMO26-00106-1301') == ['Không đổi'], str(st('DMO26-00106-1301')))
    check('Potential (first 14 characters equal) = "Lặp lại" (Repeat) with the blue class', st('DMO26-00304-3102') == ['Lặp lại'] and any('gt-REPEAT' in b['c'] for b in named if 'DMO26-00304-3102' in b['n']), str(st('DMO26-00304-3102')))
    check('nothing in common = "Mới" with the pink class', st('DMO26-00103-1301') == ['Mới'] and any('gt-NEW' in b['c'] for b in named if 'DMO26-00103-1301' in b['n']), str(st('DMO26-00103-1301')))
    check('the style already running on the first plan day has no status (it says "đang chạy")', any(b['s'] == 'đang chạy' for b in named))
    sums = pg.evaluate("[...document.querySelectorAll('#gtC .gt-s.tot')].map(r=>[...r.querySelectorAll('.gt-c')].reduce((a,c)=>a+(+c.textContent||0),0))"); tot = sums[0]; nnew = len([b for b in named if b['s'] in ('Không đổi', 'Lặp lại', 'Dễ đổi', 'Mới')])
    check('the summary under the board counts the new styles per day (total = the bars with a status)', tot == nnew and tot >= 5, f'{tot} vs {nnew}')
    check('every PU has its own summary block (sum of the PU totals = all PUs)', len(sums) >= 4 and sum(sums[1:]) == tot, str(sums))
    blk = pg.evaluate("[...document.querySelectorAll('#gtC .gt-pu')].map(x=>x.textContent.trim()).filter(x=>x.indexOf(' · ')>0)"); check('blocks are named by PU', any(b.endswith('PU2 Sport') for b in blk) and any(b.endswith('PU1') for b in blk), str(blk))
    tags = pg.evaluate("[...document.querySelectorAll('#gtC .gt-pu')].length"); lab = pg.evaluate("[...document.querySelectorAll('#gtC .gt-s:not(.tot) .gt-tag')].map(x=>x.textContent)"); check('each block has Không đổi / Lặp lại / Dễ đổi / Mới / Trống rows', lab[:5] == ['Không đổi', 'Lặp lại', 'Dễ đổi', 'Mới', 'Trống'], str(lab[:5]))
    emp = pg.evaluate("[...document.querySelectorAll('#gtC .gt-b.gt-EMPTY')].map(b=>b.querySelector('.st').textContent)"); er = pg.evaluate("[...document.querySelectorAll('#gtC .gt-s:not(.tot)')].filter(r=>r.querySelector('.gt-tag.gt-EMPTY'))[0] ? [...[...document.querySelectorAll('#gtC .gt-s:not(.tot)')].filter(r=>r.querySelector('.gt-tag.gt-EMPTY'))[0].querySelectorAll('.gt-c')].reduce((a,c)=>a+(+c.textContent||0),0) : -1")
    nd = sum(int(x.split()[0]) for x in emp); check('empty working days are red bars and the Trống row counts the same days', len(emp) >= 1 and nd == er, f'{len(emp)} bars {nd} days vs {er}')
    bg = pg.evaluate("getComputedStyle(document.querySelector('#gtC .gt-b.gt-EMPTY')).backgroundColor"); check('empty bar uses the red background', bg != 'rgba(0, 0, 0, 0)', bg)
    fit = pg.evaluate("(()=>{const w=document.querySelector('#gtC .gt-wrap');return [w.scrollWidth,w.clientWidth]})()"); check('4 weeks fit the screen without a sideways scroll', fit[0] <= fit[1] + 2, str(fit))
    pg.click('#gtC [data-gt-st="REPEAT"]'); pg.wait_for_timeout(300); check('status filter dims the other bars', pg.evaluate("document.querySelectorAll('#gtC .gt-b.dim').length") >= 3); pg.click('#gtC [data-gt-st=""]')
    with pg.expect_download() as dl: pg.click('#gtC .gtX')
    xl = S / 'plan.xlsx'; dl.value.save_as(str(xl)); wbx = openpyxl.load_workbook(xl)
    check('Excel: PLAN (coloured board), EVENTS and BY DAY (formulas)', wbx.sheetnames[:3] == ['PLAN', 'EVENTS', 'BY DAY'] and sum(1 for r in wbx['BY DAY'].iter_rows() for c in r if isinstance(c.value, str) and c.value.startswith('=')) >= 8)
    # v7.40: colours kept in the export, names of the running styles shown
    P = wbx['PLAN']; fills = {}
    for row in P.iter_rows(min_row=2):
        for c in row[2:]:
            if c.value and c.fill and c.fill.fgColor and c.fill.fgColor.rgb: fills.setdefault(str(c.value).split('\n')[-1], set()).add(c.fill.fgColor.rgb)
    exp = {'đang chạy': 'FFF3F4F6', 'Không đổi': 'FFE7F6EC', 'Lặp lại': 'FFE6F0FF', 'Mới': 'FFFDE1EF', 'Trống': 'FFFDE8E8'}
    check('Excel PLAN: every status bar has the board colour', all(fills.get(k) == {v} for k, v in exp.items() if k in fills) and {'đang chạy', 'Mới', 'Không đổi'} <= set(fills), str(fills))
    ev = wbx['EVENTS']; evc = {str(r[5].value): r[5].fill.fgColor.rgb for r in ev.iter_rows(min_row=2) if r[5].value}
    check('Excel EVENTS: the Status column is coloured too', evc.get('Mới') == 'FFFDE1EF' and evc.get('Không đổi') == 'FFE7F6EC', str(evc))
    pl_names = [str(c.value).split('\n')[0] for row in P.iter_rows(min_row=2) for c in row[2:] if c.value and '\n' in str(c.value) and str(c.value).endswith('đang chạy')]
    check('Excel PLAN: the running styles are named', len(pl_names) >= 4, str(pl_names))
    pg.fill('#gtC .gtFrom', (MON + datetime.timedelta(days=14)).isoformat()); pg.dispatch_event('#gtC .gtFrom', 'change'); pg.wait_for_timeout(600)
    run = pg.evaluate("[...document.querySelectorAll('#gtC .gt-b.gt-RUN')].map(b=>(b.querySelector('.nm')||{}).textContent||'')")
    check('the running style is named even when its loading day is before the first day shown', len(run) >= 4 and all(run), str(run))
    pg.fill('#gtC .gtFrom', MON.isoformat()); pg.dispatch_event('#gtC .gtFrom', 'change'); pg.wait_for_timeout(500)
    rc = S / 'rc'; shutil.rmtree(rc, ignore_errors=True); rc.mkdir(); subprocess.run(['soffice', '--headless', '--convert-to', 'xlsx', '--outdir', str(rc), str(xl)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    v0 = openpyxl.load_workbook(xl, data_only=True)['BY DAY']; v1 = openpyxl.load_workbook(rc / 'plan.xlsx', data_only=True)['BY DAY']
    bad = [c.coordinate for r in wbx['BY DAY'].iter_rows() for c in r if isinstance(c.value, str) and c.value.startswith('=') and (v0[c.coordinate].value or 0) != (v1[c.coordinate].value or 0)]; check('the formulas recalculate to the values written', not bad, str(bad))
    # IE Tech / Supervisor: the PU names of Linemapping too
    pg.click('#mainTabs [data-tab="prep"]'); pg.wait_for_timeout(1500); pg.fill('#pFrom', MON.isoformat()); pg.dispatch_event('#pFrom', 'change'); pg.wait_for_timeout(700)
    pg.check('[data-pg="BT1M"]'); pg.dispatch_event('[data-pg="BT1M"]', 'change'); pg.click('#pOpen'); pg.wait_for_timeout(2500); pg.click('#pSend'); pg.wait_for_timeout(1500); mai.push()
    hoa = IBM(br, 'Hoa'); hoa.open(at(2, 9, 0)); hp = hoa.pg; hp.on('pageerror', lambda e: errs.append(str(e)))
    hp.click('#roleSeg [data-role="tech"]'); hp.fill('#tName', 'Hoa'); hp.dispatch_event('#tName', 'input'); hp.click('#tConnect'); hp.wait_for_timeout(2500)
    opts = hp.evaluate("[...document.querySelectorAll('#tPU option')].map(o=>o.value)"); check('IE Tech: the PU list has PU2 Sport and PU2 Intimate', 'PU2 Sport' in opts and 'PU2 Intimate' in opts, str(opts))
    check('no page errors', not errs, str(errs)); br.close()
print('RESULT', 'ALL PASS' if all(ok) else f'{ok.count(False)} FAILED'); sys.exit(0 if all(ok) else 1)
