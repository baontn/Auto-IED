#!/usr/bin/env python3
"""IE Bao cao may v7.9: "Thiếu máy còn lại" (Consolidator tab + read-only Supervisor role): horizontal tables, machine-group / PU selectors, "short days only" with
gap-inclusive span, red cells, actions with a live preview of the real change (rent and delay), summary card by machine group and PU, Excel export. Numbers must equal IE Tech's grid.
Usage: python3 tests/ie-bao-cao-may/residual_shortage.py [WORKDIR]"""
import sys, os, re, pathlib, subprocess, tempfile, datetime as dt
HERE = pathlib.Path(__file__).resolve().parent; REPO = HERE.parents[1]
sys.path.insert(0, str(REPO / 'tests' / 'sim'))
import simlib; from simlib import *
S = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp()); S.mkdir(parents=True, exist_ok=True)
subprocess.run([sys.executable, str(REPO / 'tools/manual_shots/make_demo_data.py'), str(S / 'world')], check=True, stdout=subprocess.DEVNULL)
setup(S / 'world', S); SHARE = simlib.SHARE
CHROME = dict(executable_path=os.environ.get('CHROME', '/opt/pw-browsers/chromium'), args=['--no-sandbox'])
ok = []
def check(n, c, x=''): ok.append(bool(c)); print(('PASS ' if c else 'FAIL ') + n, x)
num = lambda c: int(c) if re.fullmatch(r'[+−-]?\d+', c.strip().replace('−', '-').replace('+', '')) else 0
def nums(cells): return [num(c) for c in cells]
def row(pg, root, group, r, id_=None):
    sel = f'{root} table[data-rs-block="{group}"] tr[data-rs-r="{r}"]' + (f'[data-id="{id_}"]' if id_ else '')
    return pg.evaluate("s=>{const tr=document.querySelector(s);return tr?[...tr.children].slice(3).map(c=>c.textContent.trim()):null}", sel)
def ncols(pg, root, group): return pg.evaluate("s=>{const t=document.querySelector(s);return t?t.rows[0].cells.length-3:0}", f'{root} table[data-rs-block="{group}"]')
def summary(pg, root):
    out = {}
    for tr in pg.query_selector_all(f'{root} tr[data-rs-g]'):
        c = [x.inner_text().strip() for x in tr.query_selector_all('td')]; out[c[0]] = c
    return out
def gap_of(cell): m = re.search(r'[−-](\d+)', cell); return int(m.group(1)) if m else 0
def style_of(pg, sel): return pg.evaluate("s=>{const e=document.querySelector(s);if(!e)return null;const c=getComputedStyle(e);return {bg:c.backgroundColor,fg:c.color}}", sel)
def is_light_red(bg): m = re.findall(r'\d+', bg or ''); return len(m) >= 3 and int(m[0]) > 200 and int(m[0]) > int(m[1]) + 15 and int(m[0]) > int(m[2]) + 15
def is_red(fg): m = re.findall(r'\d+', fg or ''); return len(m) >= 3 and int(m[0]) > 150 and int(m[1]) < 110 and int(m[2]) < 110
with sync_playwright() as p:
    br = p.chromium.launch(**CHROME)
    print('--- Mai sends the proposal; Hoa (IE Tech) decides')
    mai = IBM(br, 'Mai'); mai.open(at(1, 8, 30)); mai.load(); pg = mai.pg
    pg.click('#mainTabs [data-tab="prep"]'); pg.wait_for_timeout(1500); pg.fill('#pFrom', MON.isoformat()); pg.dispatch_event('#pFrom', 'change'); pg.wait_for_timeout(700)
    for g in ('BT1M', 'ZZM'): pg.check(f'[data-pg="{g}"]'); pg.dispatch_event(f'[data-pg="{g}"]', 'change')
    pg.fill('[data-pr="ZZM"]', '100'); pg.dispatch_event('[data-pr="ZZM"]', 'input'); pg.click('#pOpen'); pg.wait_for_timeout(2500); pg.click('#pSend'); pg.wait_for_timeout(1500); mai.push()
    hoa = IBM(br, 'Hoa'); hoa.open(at(2, 9, 0)); hp = hoa.pg
    hp.click('#roleSeg [data-role="tech"]'); hp.fill('#tName', 'Hoa'); hp.dispatch_event('#tName', 'input'); hp.select_option('#tPU', ''); hp.click('#tConnect'); hp.wait_for_timeout(1800)
    foot = {}
    for g in ['BT1M', 'ZZM']:
        hp.click(f'#tGroupChips [data-tg="{g}"]'); hp.wait_for_timeout(600)
        keys = hp.evaluate("[...document.querySelectorAll('#tGrid [data-qk]')].map(b=>b.dataset.qk)")
        for i, k in enumerate(keys):
            if g == 'BT1M' and i == 2:
                hp.click(f'[data-qe="{k}"]'); hp.wait_for_timeout(500); cur = hp.input_value('#dDate'); hp.fill('#dDate', (dt.date.fromisoformat(cur) + dt.timedelta(days=3)).isoformat()); hp.dispatch_event('#dDate', 'change'); hp.click('#dKeep'); hp.wait_for_timeout(700); continue
            hp.click(f'[data-qr="{k}"]' if (g == 'ZZM' and i < 2) else f'[data-qk="{k}"]'); hp.wait_for_timeout(200)
        rows = hp.evaluate("[...document.querySelectorAll('#tGrid tr')].map(tr=>[...tr.children].map(c=>c.textContent.trim()))")
        foot[g] = nums([c for r in rows if r[:3].count('Còn lại') == 1 for c in r[3:]])
        print(f'  IE Tech footer {g}:', foot[g][:14])
    neg_tot = style_of(hp, '#tGrid tr.tot td.neg'); check('IE Tech grid: negative "Còn lại" cells are light red with red text now', neg_tot and is_light_red(neg_tot['bg']) and is_red(neg_tot['fg']), str(neg_tot))
    hp.click('#tComplete'); hp.wait_for_timeout(800); hoa.push()
    print('--- Supervisor (read-only), horizontal tables')
    sup = IBM(br, 'Giam sat'); sup.open(at(2, 11, 0)); sp = sup.pg; sp.click('#roleSeg [data-role="sup"]'); sp.click('#sConnect'); sp.wait_for_timeout(2000)
    sm = summary(sp, '#rsS')
    for g in foot:
        neg = [i for i, v in enumerate(foot[g]) if v < 0]; lo, hi = neg[0], neg[-1]
        check(f'{g}: default view "short days only" = first..last short day, gap days included ({hi - lo + 1} columns)', ncols(sp, '#rsS', g) == hi - lo + 1, f'{ncols(sp, "#rsS", g)}')
        check(f'{g}: "Còn lại" row = IE Tech footer for those days', nums(row(sp, '#rsS', g, 'bal')) == foot[g][lo:hi + 1], f'{nums(row(sp, "#rsS", g, "bal"))} vs {foot[g][lo:hi + 1]}')
        check(f'{g}: Machine Status columns = group, shortage type, 3 months, after confirmed actions', len(sm[g]) == 6, str(sm[g]))
        check(f'{g}: the worst monthly gap of the summary = the worst gap of the IE Tech footer', max(gap_of(c) for c in sm[g][2:5]) == -min(foot[g]), str(sm[g][2:5]))
    zi = [i for i, v in enumerate(foot['ZZM']) if v < 0]; inner = [foot['ZZM'][i] for i in range(zi[0], zi[-1] + 1) if foot['ZZM'][i] >= 0]
    check('ZZM: a not-lacking day between two lacking periods is shown', len(inner) >= 1 and all(v >= 0 for v in inner), str(inner))
    c0 = style_of(sp, '#rsS table[data-rs-block="BT1M"] tr[data-rs-r="bal"] td.neg'); check('negative cells: light red background and red text', c0 and is_light_red(c0['bg']) and is_red(c0['fg']), str(c0))
    sp.click('#rsS [data-rs-view="all"]'); sp.wait_for_timeout(300)
    check('"Whole plan": all days, still equal to IE Tech', nums(row(sp, '#rsS', 'BT1M', 'bal')) == foot['BT1M'], f'{ncols(sp, "#rsS", "BT1M")} cols')
    sp.click('#rsS [data-rs-view="short"]'); sp.click('#rsS [data-rs-cg="BT1M"]'); sp.wait_for_timeout(300)
    check('machine group chips: choosing BT1M shows only the BT1M table', sp.query_selector('#rsS table[data-rs-block="BT1M"]') and not sp.query_selector('#rsS table[data-rs-block="ZZM"]'))
    sp.click('#rsS [data-rs-cg="ZZM"]'); sp.wait_for_timeout(300)
    check('a second click adds the group (both tables)', sp.query_selector('#rsS table[data-rs-block="ZZM"]') is not None)
    sp.click('#rsS [data-rs-cgall]'); sp.wait_for_timeout(200)
    pus = sp.evaluate("[...document.querySelectorAll('#rsS [data-rs-cpu]')].map(b=>b.dataset.rsCpu)"); print('  PUs:', pus)
    sp.click(f'#rsS [data-rs-cpu="{pus[0]}"]'); sp.wait_for_timeout(300)
    shown = sp.evaluate("[...document.querySelectorAll('#rsS table[data-rs-block=BT1M] tr[data-rs-pu]')].map(r=>r.dataset.rsPu)")
    check('PU chips: only the chosen PU rows are shown (totals stay for the group)', shown == [pus[0]] and row(sp, '#rsS', 'BT1M', 'bal') is not None, str(shown))
    sp.click('#rsS [data-rs-cpuall]')
    check('Supervisor: no save / confirm buttons, but a "try" panel under every lacking group', not sp.query_selector('#rsS [data-rs-save]') and not sp.query_selector('#rsS [data-rs-conf]') and sp.query_selector('#rsS [data-rs-panel="BT1M"] [data-f="type"]') is not None)
    n_before = len(list((SHARE / 'data/prep').glob('actions/*.json'))) if (SHARE / 'data/prep/actions').exists() else 0
    sp.fill('#rsS [data-rs-panel="BT1M"] [data-f="qty"]', '2'); sp.dispatch_event('#rsS [data-rs-panel="BT1M"] [data-f="qty"]', 'input'); sp.wait_for_timeout(300)
    check('Supervisor can try an action: preview rows appear at once, nothing is saved', row(sp, '#rsS', 'BT1M', 'pvAfter') is not None and n_before == (len(list((SHARE / 'data/prep').glob('actions/*.json'))) if (SHARE / 'data/prep/actions').exists() else 0))
    print('--- Mai (Consolidator): a panel under every lacking group, instant results')
    m2 = IBM(br, 'Mai'); m2.open(at(2, 10, 0)); m2.load(); mp = m2.pg
    mp.click('#mainTabs [data-tab="resid"]'); mp.wait_for_timeout(1800)
    panels = mp.evaluate("[...document.querySelectorAll('#rsC [data-rs-panel]')].map(e=>e.dataset.rsPanel)"); check('each lacking machine group has its own action panel under its table', panels == ['BT1M', 'ZZM'], str(panels))
    P = '#rsC [data-rs-panel="BT1M"] '
    bal0 = nums(row(mp, '#rsC', 'BT1M', 'bal')); check('no preview rows before the panel is used (only a hint)', row(mp, '#rsC', 'BT1M', 'pvAfter') is None and row(mp, '#rsC', 'ZZM', 'pvAfter') is None and 'Nhập hoặc chọn' in mp.inner_text('#rsC [data-rs-res="BT1M"]'))
    mp.fill(P + '[data-f="qty"]', '3'); mp.dispatch_event(P + '[data-f="qty"]', 'input'); mp.wait_for_timeout(300)
    pvD = nums(row(mp, '#rsC', 'BT1M', 'pvDelta')); pvA = nums(row(mp, '#rsC', 'BT1M', 'pvAfter'))
    check('instant preview: "change" = +3 on every day of the range', set(pvD) == {3}, str(pvD[:6]))
    check('instant preview: "left if confirmed" = left now + change', pvA == [a + b for a, b in zip(bal0, pvD)], f'{pvA[:6]} vs {bal0[:6]}')
    check('the BT1M preview does not touch the ZZM table', row(mp, '#rsC', 'ZZM', 'pvDelta') is None)
    check('result line says the worst gap before -> after', 'Kết quả ngay' in mp.inner_text('#rsC [data-rs-res="BT1M"]'), mp.inner_text('#rsC [data-rs-res="BT1M"]')[:90])
    mp.fill(P + '[data-f="note"]', 'rent from vendor X'); mp.click(P + '[data-rs-save]'); mp.wait_for_timeout(1200)
    act = row(mp, '#rsC', 'BT1M', 'act'); check('PLANNED rent is a row of the table with +3 on its days', act and any(c == '+3' for c in act), str(act)[:120])
    balA = nums(row(mp, '#rsC', 'BT1M', 'balA')); balC = nums(row(mp, '#rsC', 'BT1M', 'balC')); bal_now = nums(row(mp, '#rsC', 'BT1M', 'bal'))
    check('confirmed row unchanged while only planned; "incl. planned" +3', balC == bal_now and balA == [a + 3 for a in bal_now], f'{balC[:5]} {balA[:5]}')
    mp.click('#rsC tr[data-rs-r="act"] [data-rs-conf]'); mp.wait_for_timeout(1000)
    check('after confirming, the confirmed row equals the former planned row', nums(row(mp, '#rsC', 'BT1M', 'balC')) == balA)
    print('--- moving the loading date is in the same panel')
    mp.select_option(P + '[data-f="type"]', 'DELAY'); mp.wait_for_timeout(300); mp.select_option(P + '[data-f="line"]', 'K'); mp.wait_for_timeout(300)
    sty = mp.evaluate("[...document.querySelectorAll('#rsC [data-rs-panel=BT1M] [data-f=style] option')].map(o=>o.value)"); mp.select_option(P + '[data-f="style"]', sty[1] if len(sty) > 1 else sty[0]); mp.wait_for_timeout(300)
    d0 = mp.input_value(P + '[data-f="date"]'); d1 = (dt.date.fromisoformat(d0) + dt.timedelta(days=3)).isoformat(); mp.fill(P + '[data-f="date"]', d1); mp.dispatch_event(P + '[data-f="date"]', 'input'); mp.wait_for_timeout(400)
    info = mp.inner_text(P).replace('\n', ' '); m_ = re.search(r'Vào chuyền \d+/\d+ → \d+/\d+ \(\+(\d+) ngày làm việc\)', info)
    days_all = mp.evaluate("RS.cache.filter(x=>x.g==='BT1M')[0].M.days"); cur = mp.evaluate("(()=>{const X=RS.cache.filter(x=>x.g==='BT1M')[0];return Object.keys(X.M.G.lines['K'].styles[document.querySelector('#rsC [data-rs-panel=BT1M] [data-f=style]').value.split(' (')[0]]).sort()[0]})()")
    snap = next(d for d in days_all if d >= d1); n_exp = days_all.index(snap) - days_all.index(cur)
    check(f'the panel shows how many working days the chosen date means (+{n_exp}, Sundays skipped)', m_ and int(m_.group(1)) == n_exp, f'{m_.group(1) if m_ else None} vs {n_exp} ({d1}->{snap}, from {cur})')
    pd = nums(row(mp, '#rsC', 'BT1M', 'pvDelta')); pa = nums(row(mp, '#rsC', 'BT1M', 'pvAfter'))
    check('the date move shows its instant result in the same table', pd and pa)
    mp.select_option(P + '[data-f="status"]', 'CONFIRMED'); mp.fill(P + '[data-f="note"]', 'PPC delays K'); mp.click(P + '[data-rs-save]'); mp.wait_for_timeout(1200)
    ids = mp.evaluate("[...document.querySelectorAll('#rsC table[data-rs-block=BT1M] tr[data-rs-r=act]')].map(r=>[r.dataset.id,r.innerText])"); did = [i for i, tx in ids if 'Dời' in tx][0]
    eff = nums(row(mp, '#rsC', 'BT1M', 'act', did)); balC3 = nums(row(mp, '#rsC', 'BT1M', 'balC'))
    check('after confirming: the action row shows the same change as the preview', eff == pd, f'{eff[:8]} vs {pd[:8]}')
    check('confirmed balance = the preview "left if confirmed"', balC3 == pa, f'{balC3[:8]} vs {pa[:8]}')
    print('--- summary card')
    check('card appears once no PLANNED action is left', not mp.query_selector('#rsC [data-rs-conf]') and mp.query_selector('#rsCS .sc-kpis') is not None)
    kp = mp.evaluate("[...document.querySelectorAll('#rsCS .sc-kpi')].map(k=>k.innerText.replace(/\\n/g,' | '))"); print('  KPIs:', kp)
    check('card has 4 KPI tiles incl. confirmed actions = 2', len(kp) == 4 and any('2' in k.split('|')[0] and 'Hành động đã chốt' in k for k in kp), str(kp))
    cards = mp.evaluate("[...document.querySelectorAll('#rsCS .sc-grid[data-rs-card=g] .sc-card')].map(c=>({g:c.querySelector('.sc-top b').textContent,cls:c.className,acts:c.querySelectorAll('.sc-acts li').length,txt:c.innerText.replace(/\\n/g,' | ')}))")
    print('  group cards:', [(c['g'], c['cls'], c['acts']) for c in cards])
    bt = [c for c in cards if c['g'] == 'BT1M'][0]; zz = [c for c in cards if c['g'] == 'ZZM'][0]
    check('BT1M card lists its two confirmed actions with before / after numbers', bt['acts'] == 2 and 'Ban đầu' in bt['txt'] and 'Sau hành động' in bt['txt'], bt['txt'][:140])
    check('ZZM card: still short (only the shared date move) -> red card with "IE kiểm tra thêm"', 'more' in zz['cls'] and 'IE kiểm tra thêm' in zz['txt'] and 'Còn thiếu' in zz['txt'], zz['cls'] + ' ' + str(zz['acts']) + ' ' + zz['txt'][100:])
    check('no separate "by PU" section any more', mp.query_selector('#rsCS .sc-grid[data-rs-card=pu]') is None)
    pur = mp.evaluate("[...document.querySelectorAll('#rsCS .sc-card[data-rs-g2=BT1M] tr.sc-pu')].map(r=>r.innerText.replace(/\\s+/g,' ').trim())"); print('  BT1M PU rows:', pur)
    check('the BT1M card lists its PUs (usage on the worst day, % and status)', len(pur) >= 2 and all('%' in x for x in pur), str(pur))
    check('a PU with an action of its own is marked, others that are still short say "IE kiểm tra thêm"', any('Đã có hành động' in x for x in pur) or any('IE kiểm tra thêm' in x for x in pur), str(pur))
    mp.click('#rsCS .sc-card[data-rs-g2=BT1M] tr.sc-pu >> nth=0'); mp.wait_for_timeout(300)
    det = mp.inner_text('#rsCS .sc-card[data-rs-g2=BT1M] tr.sc-pud'); check('clicking a PU opens its details (lines, styles, per-day usage)', 'Chuyền' in det and 'Mã hàng' in det and 'Máy PU dùng theo từng ngày thiếu' in det, det[:120].replace('\n', ' '))
    if os.environ.get('SHOT'): mp.locator('#rsCS').screenshot(path=os.environ['SHOT'])
    mp.click('#rsCS .sc-card[data-rs-g2=BT1M] tr.sc-pu >> nth=0'); mp.wait_for_timeout(200); check('clicking again closes it', mp.query_selector('#rsCS .sc-card[data-rs-g2=BT1M] tr.sc-pud') is None)
    with mp.expect_download(timeout=20000) as dl_: mp.click('#rsCS [data-rs-export]')
    x = S / 'actions.xlsx'; dl_.value.save_as(str(x)); wbx = openpyxl.load_workbook(x); check('Excel export has the ACTIONS sheet with both tables', 'ACTIONS' in wbx.sheetnames and any('IE kiểm tra thêm' in str(c.value) for r_ in wbx['ACTIONS'].iter_rows() for c in r_))
    m2.push(); files = list((SHARE / 'data/prep/actions').glob('*.json')); check('actions saved in data/prep/actions (one file per change)', len(files) == 3, str(len(files)))
    sup.pull(); sp.click('#rsS [data-rs-refresh]'); sp.wait_for_timeout(1500)
    check('Supervisor sees the actions and the same card', 'Thuê' in sp.inner_text('#rsSS') and 'IE kiểm tra thêm' in sp.inner_text('#rsSS'))
    check('Supervisor: confirmed row equals Mai\'s', nums(row(sp, '#rsS', 'BT1M', 'balC')) == balC3)
    print('--- styles under each PU (like the IE Tech panel) and Excel of one table')
    T = '#rsC table[data-rs-block="BT1M"] '
    check('styles are hidden until asked', mp.locator(T + 'tr[data-rs-r=style]').count() == 0)
    mp.click(T + 'tr[data-rs-pux] >> nth=0'); mp.wait_for_timeout(300)
    n1 = mp.locator(T + 'tr[data-rs-r=style]').count(); check('clicking a PU row shows its lines and styles', n1 >= 1, str(n1))
    mp.click('#rsC [data-rs-ex="BT1M"]'); mp.wait_for_timeout(500); n2 = mp.locator(T + 'tr[data-rs-r=style]').count(); check('"Hiện tất cả mã hàng" shows the styles of every PU', n2 >= n1 and n2 > 0, f'{n1} -> {n2}')
    prod = mp.evaluate("s=>{const out={};document.querySelectorAll(s+'tr[data-rs-pu]').forEach(r=>{out[r.dataset.rsPu]=[...r.children].slice(3).map(c=>+c.textContent||0)});return out}", T)
    sums = mp.evaluate("s=>{const out={};let cur=null;document.querySelectorAll(s+'tr').forEach(r=>{if(r.dataset.rsPu)cur=r.dataset.rsPu;else if(r.dataset.rsR==='style'&&cur){const v=[...r.children].slice(3).map(c=>+c.textContent||0);out[cur]=(out[cur]||v.map(()=>0)).map((x,i)=>x+v[i]);}});return out}", T)
    check('the style rows add up to the PU production row, day by day', all(sums.get(k) is None or sums[k] == prod[k] for k in prod) and len(sums) >= 1, str({k: (prod[k][:4], sums.get(k, [])[:4]) for k in prod}))
    check('prepare rows are listed too', mp.locator(T + 'tr[data-rs-r=prepline]').count() >= 1)
    with mp.expect_download(timeout=20000) as dl2: mp.click('#rsC [data-rs-xt="BT1M"]')
    xp = S / 'bt1m.xlsx'; dl2.value.save_as(str(xp)); wb2 = openpyxl.load_workbook(xp); ws2 = wb2.active; col3 = [str(r[2]) for r in ws2.iter_rows(values_only=True)]
    check('Excel of the table: all PUs, styles, totals, areas', any('DMO26' in c for c in col3) and any('Tổng sử dụng' in c for c in col3) and any('BROKEN' in c for c in col3) and ws2.max_column >= 10, f'{ws2.max_row}x{ws2.max_column}')
    wf = openpyxl.load_workbook(xp); wf2 = wf.active; wv = openpyxl.load_workbook(xp, data_only=True).active
    rowsx = {str(r[2].value): r[0].row for r in wf2.iter_rows(min_col=1, max_col=3) if r[2].value}
    rl = rowsx.get('Còn lại (hiện tại)'); ru = rowsx.get('Tổng sử dụng'); ra = rowsx.get('Máy có sẵn')
    check('Excel: "Còn lại" is a formula (Available - Total used)', rl and str(wf2.cell(rl, 4).value).startswith('=') and f'D{ra}' in str(wf2.cell(rl, 4).value) and f'D{ru}' in str(wf2.cell(rl, 4).value), str(wf2.cell(rl, 4).value) if rl else '')
    check('Excel: "Tổng sử dụng" adds the PU total rows by formula', ru and str(wf2.cell(ru, 4).value).startswith('=') and '+' in str(wf2.cell(ru, 4).value), str(wf2.cell(ru, 4).value) if ru else '')
    nform = sum(1 for r in wf2.iter_rows() for c in r if isinstance(c.value, str) and c.value.startswith('=')); check('Excel has live formulas', nform > 30, str(nform))
    allbal = mp.evaluate("(()=>{const X=RS.cache.filter(x=>x.g==='BT1M')[0];return X.M.days.map(d=>X.M.bal[d])})()"); cached = [wv.cell(rl, 4 + i).value for i in range(len(allbal))] if rl else []
    check('Excel: stored results of "Còn lại" equal the screen model for every day', cached == allbal, f'{cached[:5]} vs {allbal[:5]}')
    import subprocess as sp_, shutil as sh_
    if sh_.which('soffice'):
        od = S / 'lo'; od.mkdir(exist_ok=True); sp_.run(['soffice', '--headless', '--convert-to', 'xlsx', '--outdir', str(od), str(xp)], capture_output=True, timeout=120)
        lo = openpyxl.load_workbook(od / xp.name, data_only=True).active; bad = [(c.coordinate, c.value, lo[c.coordinate].value) for r in wf2.iter_rows() for c in r if isinstance(c.value, str) and c.value.startswith('=') and lo[c.coordinate].value != wv[c.coordinate].value]
        check('Excel: LibreOffice recalculation of every formula gives the stored result', not bad, str(bad[:4]))
    hdr = wf2.cell(3, 1); check('Excel: header row is formatted and the panes are frozen', hdr.font.bold and hdr.fill.fgColor.rgb in ('FF1F3A5F', '001F3A5F') and wf2.freeze_panes == 'D4', f'{hdr.fill.fgColor.rgb} {wf2.freeze_panes}')
    check('Excel: negative balances get a conditional red format', len(wf2.conditional_formatting) >= 1)
    import zipfile, re as re_
    xml = zipfile.ZipFile(xp).read('xl/worksheets/sheet1.xml').decode('utf-8')
    prios = re_.findall(r'<cfRule[^>]*priority="(\d+)"', xml)
    check('Excel XML is plain: no row outline / collapsed flags and no merged cells (they can make Excel repair the file)', not re_.search(r'<row [^>]*(outlineLevel|collapsed)', xml) and '<mergeCell' not in xml, '')
    check('conditional formats have unique priorities', len(prios) == len(set(prios)) and len(prios) >= 1, str(prios))
    mp.click('#rsC [data-rs-ex="BT1M"]'); mp.wait_for_timeout(300)
    print('--- areas holding machines (MC STATUS columns): listed under the table, take back with an instant result')
    areas = mp.evaluate("[...document.querySelectorAll('#rsC table[data-rs-block=BT1M] tr[data-rs-r=area]')].map(r=>[r.dataset.area,[...r.children].slice(3).map(c=>c.textContent.trim())])"); print('  areas:', [(a_[0], a_[1][:3]) for a_ in areas])
    check('the BT1M table lists the areas that hold machines (lending, broken...)', len(areas) >= 1 and all(a_[1] and a_[1][0].isdigit() for a_ in areas), str([a_[0] for a_ in areas]))
    nm = areas[0][0]; q0 = int(areas[0][1][0]); balC4 = nums(row(mp, '#rsC', 'BT1M', 'balC'))
    mp.click(f'#rsC tr[data-rs-r=area][data-area="{nm}"] [data-rs-area]'); mp.wait_for_timeout(400)
    check('"Thu hồi" opens the panel on the take-back type with that area', mp.input_value(P + '[data-f="type"]') == 'AREA' and mp.input_value(P + '[data-f="area"]') == nm)
    mp.fill(P + '[data-f="qty"]', str(q0 + 5)); mp.dispatch_event(P + '[data-f="qty"]', 'input'); mp.click(P + '[data-rs-save]'); mp.wait_for_timeout(500)
    check('more than the area holds is refused', 'không vượt quá' in mp.inner_text(P + '[data-rs-err]'), mp.inner_text(P + '[data-rs-err]'))
    mp.fill(P + '[data-f="qty"]', str(q0)); mp.dispatch_event(P + '[data-f="qty"]', 'input'); mp.wait_for_timeout(300)
    pvA2 = nums(row(mp, '#rsC', 'BT1M', 'pvDelta')); check('instant preview of the take-back: +%d machines on the days of the range' % q0, pvA2 and set(pvA2) == {q0}, str(pvA2[:6]))
    mp.select_option(P + '[data-f="status"]', 'CONFIRMED'); mp.fill(P + '[data-f="note"]', 'back from ' + nm); mp.click(P + '[data-rs-save]'); mp.wait_for_timeout(1200)
    area2 = nums(row(mp, '#rsC', 'BT1M', 'area')) if False else mp.evaluate("s=>[...document.querySelector(s).children].slice(3).map(c=>c.textContent.trim())", f'#rsC table[data-rs-block=BT1M] tr[data-rs-r=area][data-area="{nm}"]')
    check('the area row shows 0 on the days machines were taken back', area2[0] == '0' or '0' in area2, str(area2[:6]))
    balC5 = nums(row(mp, '#rsC', 'BT1M', 'balC')); check('confirmed balance rises by the machines taken back', balC5 != balC4 and all(b >= a for a, b in zip(balC4, balC5)) and balC5[0] - balC4[0] == q0, f'{balC4[:4]} -> {balC5[:4]}')
    check('the action text names the area', nm in mp.inner_text('#rsC table[data-rs-block=BT1M]'))
    ids2 = mp.evaluate("[...document.querySelectorAll('#rsC table[data-rs-block=BT1M] tr[data-rs-r=act]')].filter(r=>r.innerText.includes('Thu hồi')).map(r=>r.dataset.id)")
    mp.click(f'#rsC tr[data-rs-r="act"][data-id="{ids2[0]}"] [data-rs-cancel]'); mp.wait_for_timeout(900)
    check('cancelling the take-back gives the machines back to the area', nums(row(mp, '#rsC', 'BT1M', 'balC')) == balC4)
    print('--- cancel puts the gap back; activity log')
    mp.click('#rsC tr[data-rs-r="act"] [data-rs-cancel] >> nth=0'); mp.wait_for_timeout(1000)
    mp.click('#mainTabs [data-tab="activity"]'); mp.wait_for_timeout(1800); act_t = mp.inner_text('#actCard'); check('Nhật ký lists "Hành động thiếu máy" entries incl. the date move', act_t.count('Hành động thiếu máy') >= 4 and 'Dời' in act_t, str(act_t.count('Hành động thiếu máy')))
    errs = [mai.errs, hoa.errs, sup.errs, m2.errs]; check('no page errors', not any(errs), str(errs)); br.close()
print('RESULT', 'ALL PASS' if all(ok) else f'{ok.count(False)} FAILED'); sys.exit(0 if all(ok) else 1)
