#!/usr/bin/env python3
"""Supervisor Dashboard: opens the built page, connects a mocked data folder (synthetic records of Layout Check, SAM Saving and the prep shortage snapshot),
checks the PU choice, week picker, tiles, attention list, work-flow bars, the drawers (styles of the week by status, saved styles with saving % and operations, machine status), language, no JS error.
Usage: python tests/supervisor-dashboard/ui.py   (needs dashboard/SupervisorDashboard.html built, playwright, openpyxl; CHROME=<path> or CHANNEL=msedge on Windows)"""
import sys, os, pathlib, json, datetime, io, base64, re
import openpyxl
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parents[2]
CHROME = dict(executable_path=os.environ['CHROME'], args=['--no-sandbox']) if os.environ.get('CHROME') else (dict(channel=os.environ['CHANNEL']) if os.environ.get('CHANNEL') else dict(channel='msedge') if os.name == 'nt' else dict(executable_path='/opt/pw-browsers/chromium', args=['--no-sandbox']))
ok = []
def check(n, c, x=''): ok.append(bool(c)); print(('PASS ' if c else 'FAIL ') + n, x if not c else '')
now = datetime.datetime.now(); today = now.replace(hour=12, minute=0, second=0, microsecond=0)
mon = today - datetime.timedelta(days=today.weekday())
iso = lambda d: (now - datetime.timedelta(days=d)).isoformat()
at_wk = lambda k, h=10: (mon + datetime.timedelta(days=k)).replace(hour=h).isoformat()          # a moment of the current week (Monday + k)
serial = lambda k: int((mon + datetime.timedelta(days=k)).timestamp() // 86400 + 25569)          # Excel serial of Monday + k
day = lambda d: (today + datetime.timedelta(days=d)).strftime('%Y-%m-%d')
wb = openpyxl.Workbook(); ws = wb.active; ws.append(['Line mapping']); ws.append(['Line', 'PU'])
for l, u in (('A1', 'PU1'), ('G1', 'PU1'), ('B1', 'PU2'), ('G2', 'PU2')): ws.append([l, u])
buf = io.BytesIO(); wb.save(buf); LM = {'__b64': base64.b64encode(buf.getvalue()).decode()}
PLAN = {'lineUnit': {}, 'styles': {
    'LC-P': {'style': 'LC-P', 'firstDate': serial(0), 'firstLines': ['A1'], 'qty': 100}, 'LC-F': {'style': 'LC-F', 'firstDate': serial(1), 'firstLines': ['A1-C'], 'qty': 200},
    'LC-N': {'style': 'LC-N', 'firstDate': serial(2), 'firstLines': ['A1'], 'qty': 300}, 'LC-B': {'style': 'LC-B', 'firstDate': serial(3), 'firstLines': ['B1'], 'qty': 50},
    'LC-NEXT': {'style': 'LC-NEXT', 'firstDate': serial(7), 'firstLines': ['A1']}, 'LC-RUN': {'style': 'LC-RUN', 'firstDate': serial(1), 'firstLines': ['A1'], 'baseline': True}, 'LC-OLD': {'style': 'LC-OLD', 'firstDate': serial(-20), 'firstLines': ['A1'], 'baseline': True}}}
OPS = [{'opNo': 1, 'verA': 2, 'newSam': 1.5}, {'opNo': 2, 'verA': 3, 'newSam': 3}, {'opNo': 3, 'verA': 4, 'newSam': 3}, {'opNo': 4, 'verA': 1, 'newSam': 0.5}]
SHORT = {'version': 1, 'at': iso(0), 'by': 'Cons', 'groups': [
    {'group': 'BT1M', 'need': 22, 'avail': 18, 'firstShort': day(1), 'pus': {'PU1': {'inUse': 9, 'prepped': 3, 'idle': 0}, 'PU2': {'inUse': 5, 'prepped': 0, 'idle': 2}}},
    {'group': 'SN2M', 'need': 40, 'avail': 43, 'pus': {'PU1': {'inUse': 24, 'prepped': 5, 'idle': 2}}}, {'group': 'OL5T', 'need': 15, 'avail': 20, 'pus': {'PU1': {'inUse': 8, 'prepped': 0, 'idle': 3}}}]}
def kz_item(i, st, pu, kp, name, by, age, samB=0, samA=0, qty=0, sub=None, pdn=False, kd=None):
    d = (now - datetime.timedelta(days=kd if kd is not None else age)).strftime('%Y-%m-%d')
    o = {'id': i, 'status': st, 'pu': pu, 'kpNo': kp, 'projectName': name, 'createdBy': by, 'employees': [{'id': 'E' + i, 'name': by}], 'kaizenDate': d, 'updatedAt': iso(age), 'samBefore': samB, 'samAfter': samA, 'qty6m': qty, 'pdnCommunicated': pdn, 'remarks': ''}
    if sub is not None: o['submittedAt'] = iso(sub)
    return o
def rv_item(style, frm, to, by, age):
    return {'styleKey': style, 'style': style, 'customer': 'ACME', 'fromPu': frm, 'targetPu': to, 'lines': 'A1', 'sentBy': by, 'sentAt': iso(age), 'status': 'PENDING', 'reviewedBy': '', 'reviewedAt': '', 'reviewNote': '',
            'summary': {'totalVerA': 10, 'totalFinal': 8, 'totalSaving': 2, 'savingPct': 20}, 'rows': [{'opNo': 1, 'opName': 'Join shoulder', 'verA': 2, 'proposedSam': 1.5, 'newSam': 1.5}, {'opNo': 2, 'opName': 'Hem', 'verA': 3, 'proposedSam': None, 'newSam': None}]}
def fs(with_short=True):
    prep = {'proposals': {}, 'reviews': {}, 'actions': {}}
    if with_short: prep['shortage.json'] = SHORT
    return {
     'Linemapping.xlsx': LM, 'stylePlan.json': PLAN,
     'validations': {'a.json': {'style': 'LC-P', 'status': 'PASS', 'pu': 'PU1', 'user': 'Hoa', 'savedAt': iso(1)}, 'b.json': {'style': 'LC-F', 'status': 'FAIL', 'pu': 'PU1', 'user': 'Hoa', 'savedAt': iso(4)},
                     'c.json': {'style': 'LC-F', 'status': 'FAIL', 'pu': 'PU1', 'user': 'Hoa', 'savedAt': iso(2)}, 'd.json': {'style': 'LC-B', 'status': 'PASS', 'pu': 'PU2', 'user': 'Lan', 'savedAt': iso(1)}},
     'variations': {'v.json': {'style': 'LC-F', 'action': 'LAYOUT_TO_FIX', 'at': iso(3), 'by': 'Mai'}},
     'activity': {'2026-12.jsonl': json.dumps({'at': iso(1), 'user': 'Lan', 'action': 'CHECK', 'style': 'LC-B'}) + '\n'},
     'kaizen': {'config.json': {}, 'media': {'truoc.mp4': 'FAKEVIDEO'}, 'items': {
         'k1.json': kz_item('k1', 'APPROVED', 'PU1', 'KP-0001.2026', 'Template cho tui sau', 'Hoa', 10, samB=2.0, samA=1.2, qty=60000, pdn=False, kd=160),
         'k2.json': kz_item('k2', 'APPROVED', 'PU1', 'KP-0002.2026', 'Doi may 2 kim', 'Lan', 25, samB=1.5, samA=1.4, qty=9000, pdn=True, kd=200),
         'k3.json': dict(kz_item('k3', 'SUBMITTED', 'PU1', '', 'Gop cong doan 12-13', 'Hoa', 5, sub=5), gsdBlocks=[{'id': 'b0', 'label': 'OPN 12', 'allowance': 1.1, 'before': [{'code': 'OM2H', 'freq': 1, 'desc': 'Lay 2 manh', 'sam': 0.0432}, {'code': 'DP1H', 'freq': 2, 'desc': 'Chuyen BTP', 'sam': 0.0288}], 'after': [{'code': 'OM2H', 'freq': 1, 'desc': 'Lay 2 manh', 'sam': 0.0432}, {'code': 'FSLD', 'freq': 1, 'desc': 'Gap doi', 'sam': 0.0264}]}],
                       imagesBefore=['data:image/gif;base64,R0lGODlhAQABAAAAACw='], videosBefore=[{'label': 'Truoc', 'ref': 'media:truoc.mp4'}], videosAfter=[{'label': 'Sau', 'ref': 'https://example.invalid/sau.mp4'}, {'label': 'Sau 2', 'ref': 'vdir:2026/sau2.mp4'}, {'label': 'Sau 3', 'ref': '\\\\\\\\server\\\\share\\\\sau3.mp4'}]),
         'k4.json': kz_item('k4', 'SUBMITTED', 'PU2', '', 'Giam thao tac gap ong', 'Mai', 1, sub=1),
         'k5.json': kz_item('k5', 'REVISION', 'PU1', '', 'Sua phieu', 'Lan', 3),
         'k6.json': kz_item('k6', 'REJECTED', 'PU2', '', 'Trung ma', 'Mai', 8),
         'k7.json': kz_item('k7', 'APPROVED', 'PU2', 'KP-0003.2026', 'Template ve sinh', 'Mai', 20, samB=3.0, samA=1.5, qty=40000, pdn=True, kd=20)}},
     'prep': prep,
     'sam_saving': {'reviews': {'LC-B.json': rv_item('LC-B', 'PU2', 'PU1', 'Lan', 5), 'LC-N.json': rv_item('LC-N', 'PU3', 'PU1', 'Tuan', 1), 'LC-Z.json': rv_item('LC-Z', 'PU1', 'PU2', 'Hoa', 2)}, 'styles': {'s1.json': {'styleKey': 'LC-P', 'style': 'LC-P', 'savedAt': at_wk(0, 15), 'savedBy': 'Hoa', 'summary': {'totalVerA': 10, 'totalFinal': 8, 'totalSaving': 2, 'savingPct': 20}, 'ops': OPS},
                                'ops_old.json': {'styleKey': 'LC-OLD', 'style': 'LC-OLD', 'savedAt': (mon - datetime.timedelta(days=3)).isoformat(), 'savedBy': 'Lan', 'summary': {'totalVerA': 6, 'totalFinal': 5, 'totalSaving': 1}, 'ops': OPS[:2]}},
                    'activity': {'2026-12.jsonl': json.dumps({'at': iso(1), 'user': 'Hoa', 'action': 'SAVE_STYLE', 'style': 'LC-P', 'detail': 'VerA 10 -> 8'}) + '\n'},
                    'style_plan.json': PLAN}}
def mock(f):
    return """
(function(){ const FS=%s; window.__FS=FS;
 function mk(name,node){ return { kind:'directory', name, async *values(){ for (const k of Object.keys(node)) yield mk2(k,node[k],node); }, async *entries(){ for (const k of Object.keys(node)) yield [k,mk2(k,node[k],node)]; }, async removeEntry(n){ delete node[n]; }, async getDirectoryHandle(n,o){ if(!(n in node)&&o&&o.create) node[n]={}; if(!(n in node)||typeof node[n]!=='object'||('kind' in node[n])||node[n].__b64) throw new Error('nf'); return mk(n,node[n]); }, async getFileHandle(n,o){ if(!(n in node)&&o&&o.create) node[n]=''; if(!(n in node)) throw new Error('nf'); return mk2(n,node[n],node); } }; }
 function mk2(n,v,par){ if (v&&v.__b64) return { kind:'file', name:n, async getFile(){ const b=atob(v.__b64); const u=new Uint8Array(b.length); for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i); return { arrayBuffer: async()=>u.buffer, size:u.length }; } }; if (typeof v==='string'||(n.endsWith('.json')&&v&&typeof v==='object'&&!Array.isArray(v)&&!('kind' in v))||(n.endsWith('.jsonl'))) return { kind:'file', name:n, async createWritable(){ let buf=''; return { async write(t){ buf+=t; }, async close(){ par[n]=buf; } }; }, async getFile(){ return new File([typeof v==='string'?v:JSON.stringify(v)], n); } }; return mk(n,v); }
 const dirH=()=>{ const h=mk('data',FS); h.queryPermission=async()=>localStorage.getItem('__perm')||'granted'; h.requestPermission=async()=>{ if(localStorage.getItem('__perm')==='denied') return 'denied'; localStorage.setItem('__perm','granted'); return 'granted'; }; return h; };
 const KV=()=>JSON.parse(localStorage.getItem('__kv')||'{}');
 const req=(v)=>{ const r={result:v}; setTimeout(()=>{ r.onsuccess&&r.onsuccess(); },0); return r; };
 Object.defineProperty(window,'indexedDB',{configurable:true,value:{ open(){ const r={}; const st={ get:(k)=>{ const v=KV()[k]; return req(v?dirH():undefined); }, put:(v,k)=>{ const o=KV(); o[k]=1; localStorage.setItem('__kv',JSON.stringify(o)); const x={}; return x; } };
   const db={ createObjectStore(){}, transaction(){ const tx={ objectStore:()=>st }; setTimeout(()=>tx.oncomplete&&tx.oncomplete(),0); return tx; } };
   r.result=db; setTimeout(()=>{ r.onupgradeneeded&&r.onupgradeneeded(); r.onsuccess&&r.onsuccess(); },0); return r; } }});
 window.showDirectoryPicker=async()=>dirH(); })();
""" % json.dumps(f)
URL = 'file:///' + str(ROOT / 'dashboard/SupervisorDashboard.html').replace('\\', '/')
def new_page(br, f):
    pg = br.new_page(viewport={'width': 1400, 'height': 1300}); pg.errs = []; pg.on('pageerror', lambda e: pg.errs.append(str(e)))
    pg.add_init_script(mock(f)); pg.goto(URL); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(300); return pg
txt = lambda pg, sel: re.sub(r'\s+', ' ', pg.inner_text(sel))
def login(pg, pu='PU1', name='Max Test'):
    pg.fill('#lgName', name); pg.select_option('#lgPU', pu); pg.click('#lgStart'); pg.wait_for_selector('.kpis', timeout=10000)
with sync_playwright() as p:
    br = p.chromium.launch(**CHROME)
    pg = new_page(br, fs())
    check('first visit: the login window (name, PU, data folder) and no dashboard', pg.is_visible('#login') and pg.locator('.kpis').count() == 0 and pg.is_visible('#lgName') and pg.is_visible('#lgDirBtn'))
    check('PU list is empty until the data folder is chosen', pg.is_disabled('#lgPU'))
    pg.click('#lgDirBtn'); pg.wait_for_timeout(800)
    pus = pg.evaluate("[...document.querySelectorAll('#lgPU option')].map(o=>o.value)")
    check('after choosing the folder the PU choices come from Linemapping.xlsx, sorted, plus All PUs', pus == ['PU1', 'PU2', '*'] and 'chưa chọn' not in txt(pg, '#lgDir') and '✅' in txt(pg, '#lgDir'), str(pus) + txt(pg, '#lgDir'))
    pg.click('#lgStart'); check('Start without a name is refused', pg.is_visible('#login') and 'ít nhất 2' in txt(pg, '#lgMsg'))
    login(pg, 'PU1')
    check('logged in: window closed, user chip shows the name, log out button', not pg.is_visible('#login') and '👤 Max Test' in txt(pg, '#userChip') and pg.is_visible('#btnLogout'))
    check('sticky bar: PU switch (PU1 pressed), period, week picker', pg.get_attribute('#ctl [data-pu="PU1"]', 'aria-pressed') == 'true' and pg.locator('#ctl [data-per]').count() == 4 and pg.locator('#ctl [data-wk]').count() == 3)
    # --- remembered: reload = straight into the dashboard
    pg.reload(); pg.wait_for_selector('.kpis', timeout=10000)
    check('RELOAD: remembered, no login window, same name and PU', not pg.is_visible('#login') and '👤 Max Test' in txt(pg, '#userChip') and pg.get_attribute('#ctl [data-pu="PU1"]', 'aria-pressed') == 'true')
    pg.evaluate("localStorage.setItem('__perm','prompt')"); pg.reload(); pg.wait_for_selector('#login:not([hidden])'); pg.wait_for_timeout(500)
    check('browser forgot the permission: the login shows prefilled (name, PU, folder ticked), one click on Start', pg.input_value('#lgName') == 'Max Test' and pg.input_value('#lgPU') == 'PU1' and '✅' in txt(pg, '#lgDir') and pg.locator('.kpis').count() == 0)
    pg.click('#lgStart'); pg.wait_for_selector('.kpis', timeout=10000); check('Start (no typing) opens the dashboard again', not pg.is_visible('#login') and pg.get_attribute('#ctl [data-pu="PU1"]', 'aria-pressed') == 'true')
    pg.click('#btnLogout'); pg.wait_for_selector('#login:not([hidden])'); check('Log out shows the login again with the remembered values', pg.input_value('#lgName') == 'Max Test' and pg.locator('.kpis').count() == 0)
    pg.select_option('#lgPU', '*'); pg.click('#lgStart'); pg.wait_for_selector('.kpis'); check('log in again with All PUs', pg.get_attribute('#ctl [data-pu="*"]', 'aria-pressed') == 'true'); pg.click('#ctl [data-pu="PU1"]'); pg.wait_for_selector('.kpis')
    check('the PU switch in the bar is remembered for the next start', pg.evaluate("localStorage.getItem('sd_pu')") == 'PU1')
    wk0 = txt(pg, '#ctl .wkt'); check('week picker shows the current week (Tuần N · dd/mm – dd/mm)', re.match(r'Tuần \d+ · \d\d/\d\d – \d\d/\d\d$', wk0) is not None, wk0)
    k = [re.sub(r'\s+', ' ', e) for e in pg.evaluate("[...document.querySelectorAll('.kpi')].map(t=>t.innerText)")]
    check('4 tiles (Layout Check, Máy chuẩn bị, SAM Saving, Kaizen), no Shortage actions tile', len(k) == 4 and k[0].startswith('Layout Check') and k[1].startswith('Máy chuẩn bị') and k[2].startswith('SAM Saving') and k[3].startswith('Kaizen'), str(k))
    check('Kaizen tile (PU1): 2 approved, 1 waiting approval, 815 SAH saved, 1 Token/Quarterly', '2 đã duyệt' in k[3] and '1 chờ duyệt' in k[3] and '815 SAH' in k[3] and '1 Token/Quarterly' in k[3], k[3])
    check('LC tile: 1 failed this week (LC-F), 2 of 3 not done', re.search(r'\b1 không đạt \(tuần\)', k[0]) is not None and '33 % đã xong' in k[0] and '3 mã' in k[0], k[0])
    check('Prep tile: 4 machines short, 1 group short', k[1].count('4') >= 1 and '1 nhóm thiếu' in k[1] and 'máy thiếu' in k[1], k[1])
    pg.click('[data-more]'); att = [re.sub(r'\s+', ' ', e) for e in pg.evaluate("[...document.querySelectorAll('.row')].map(a=>a.innerText)")]; pg.click('[data-more]')
    check('needs attention lists the flagged check, the machine shortage and a SAM item', any('LC-F' in a and 'báo Giám sát' in a for a in att) and any('BT1M thiếu 4 máy' in a for a in att) and any('LC-N' in a for a in att), str(att))
    check('no prep rows or shortage actions in the list', not any(('chờ IE Tech' in a or 'quá hạn' in a or 'Dự kiến' in a) and 'Kaizen' not in a for a in att))
    pg.click('[data-attf="IBM"]'); n = pg.locator('.row').count(); check('tool filter IBM leaves only the machine shortage row', n == 1, str(n)); pg.click('[data-attf="ALL"]')
    # --- flow bars by week -> drawer
    check('flow bars: LC, prep (machine groups) and SAM, segments clickable', pg.locator('.stack').count() == 4 and pg.locator('.stack i[data-flow]').count() >= 6)
    pg.click('.stack i[data-flow="LC|FAIL"]'); pg.wait_for_selector('#drawer.on'); d = txt(pg, '#drawer')
    check('click Layout Check Fail -> drawer lists only the failed style of the week with its checks', 'LC-F' in d and 'LC-P' not in d and 'LC-N' not in d and 'A1-C' in d and ' 2' in d, d[:200])
    pg.click('[data-dst="ALL"]'); d = txt(pg, '#drawer'); check('All status chip lists the 3 PU1 styles of the week, not the next-week or running style', all(x in d for x in ['LC-P', 'LC-F', 'LC-N']) and 'LC-NEXT' not in d and 'LC-RUN' not in d and 'LC-B' not in d, d[:300])
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300); check('Esc closes the drawer', pg.locator('#drawer.on').count() == 0)
    pg.click('.legend [data-flow="SAM|SAVED"]'); pg.wait_for_selector('#drawer.on'); d = txt(pg, '#drawer'); check('click SAM Saving: Saved -> LC-P saved by Hoa', 'LC-P' in d and 'Hoa' in d and 'LC-N' not in d.split('Tuần ', 1)[1], d[:200])
    pg.click('[data-dst="ALL"]'); d = txt(pg, '#drawer'); check('SAM drawer All: statuses of unsaved styles by days left', 'LC-N' in d and 'LC-F' in d and 'LC-P' in d, d[:300]); pg.click('#dclose'); pg.wait_for_timeout(300)
    # --- prep tile -> machine status + usage per PU
    pg.click('.kpi[data-open="PREP"]'); pg.wait_for_selector('#drawer.on'); d = txt(pg, '#drawer')
    check('Prep drawer: factory machine status per group (BT1M short 4, SN2M tight, OL5T enough)', all(x in d for x in ['BT1M', 'SN2M', 'OL5T', 'Thiếu', 'Sát', 'Đủ']) , d[:400])
    check('Prep drawer: usage in the chosen PU (PU1: BT1M in use 9, prepped 3), no IE Tech / overdue words', '9' in d and 'Đang dùng' in d and 'chờ IE Tech' not in d and 'quá hạn' not in d, d[:600])
    pg.click('[data-dpu="PU2"]'); d = txt(pg, '#drawer'); check('switching the drawer PU chip changes the usage table (PU2 has only BT1M)', 'BT1M' in d and pg.locator('#dbody table').nth(1).locator('tbody tr').count() == 1)
    pg.click('#dclose'); pg.wait_for_timeout(300)
    # --- saved per week bars -> styles with saving % and operations
    check('Styles saved per week: clickable bars', pg.locator('.bars [data-saved]').count() >= 2)
    pg.click('.bars [data-saved][aria-pressed="true"]'); pg.wait_for_selector('#drawer.on'); d = txt(pg, '#drawer')
    check('click this week bar -> saved styles with saving %, SAM and operations saved (3 / 4)', 'LC-P' in d and re.search(r'20[.,]0 %', d) and '3 / 4' in d and 'LC-OLD' not in d, d[:400]); pg.click('#dclose'); pg.wait_for_timeout(300)
    older = [b.get_attribute('data-saved') for b in pg.locator('.bars [data-saved]').all()]; pg.click('.bars [data-saved]:not([aria-pressed="true"])'); pg.wait_for_selector('#drawer.on'); d = txt(pg, '#drawer')
    check('click the older week bar -> LC-OLD with 1 / 2 operations; the page week follows the click', 'LC-OLD' in d and '1 / 2' in d and txt(pg, '#ctl .wkt') != wk0, d[:300])
    pg.click('#drawer [data-wk="0"]'); pg.wait_for_timeout(200); d = txt(pg, '#drawer'); check('week buttons inside the drawer move the drawer week (back to this week: LC-P)', 'LC-P' in d and txt(pg, '#ctl .wkt') == wk0); pg.click('#dclose'); pg.wait_for_timeout(300)
    # --- week picker
    pg.click('#ctl [data-wk="1"]'); wk1 = txt(pg, '#ctl .wkt'); check('next week: label changes, flow shows next-week style only', wk1 != wk0 and '1 mã' in txt(pg, '.flow'), wk1 + ' / ' + txt(pg, '.flow')[:120])
    pg.click('#ctl [data-wk="-1"]'); pg.click('#ctl [data-wk="-1"]'); check('previous weeks: no styles', '0 mã' in txt(pg, '.flow')); pg.click('#ctl [data-wk="0"]'); check('This week button returns', txt(pg, '#ctl .wkt') == wk0)
    # --- PU switch from the bar, no gate
    kzr = [txt(pg, '.row') for _ in [0]]
    pg.click('[data-attf="KZ"]'); att = re.sub(r'\s+', ' ', pg.inner_text('.card:has(h2:has-text("Cần xử lý"))')); pg.click('[data-attf="ALL"]')
    check('Needs attention lists the Kaizen sheet waiting 5 days and the overdue PDN / SAM milestones', 'Gop cong doan 12-13' in att and 'quá hạn báo PDN' in att and 'quá hạn đổi SAM' in att, att[:600])
    pg.click('.kpi[data-open="KZ"]'); pg.wait_for_selector('#drawer.on'); dk = txt(pg, '#drawer')
    check('Kaizen drawer: PU1 sheets only, status chips, milestones section', 'Template cho tui sau' in dk and 'Giam thao tac gap ong' not in dk and 'Chờ duyệt 1' in dk and 'Mốc sắp tới' in dk, dk[:400])
    pg.click('#drawer [data-dst="SUBMITTED"]'); dk2 = txt(pg, '#dbody')
    check('Kaizen drawer filter: waiting approval shows the PU1 sheet with days waited', 'Gop cong doan 12-13' in dk2 and '5 ngày' in dk2 and 'Template cho tui sau' not in dk2.split('Mốc sắp tới')[0], dk2[:300])
    pg.click('#dclose'); pg.wait_for_timeout(250)
    # --- decisions from the dashboard
    k = [re.sub(r'\s+', ' ', e) for e in pg.evaluate("[...document.querySelectorAll('.kpi')].map(t=>t.innerText)")]
    check('SAM tile (PU1) counts proposals from other PUs waiting for PU1 (2: from PU2 and PU3; the PU1 -> PU2 one is not ours)', '2 đề xuất chờ duyệt' in k[2] or '2 đề xuất từ PU khác' in k[2], k[2])
    pg.click('[data-attf="SAM"]'); att2 = re.sub(r'\s+', ' ', pg.inner_text('.card:has(h2:has-text("Cần xử lý"))')); pg.click('[data-attf="ALL"]')
    check('attention lists the proposal waiting 5 days (red) from PU2', 'LC-B' in att2 and 'từ PU2' in att2 and 'chờ Main PU duyệt 5 ngày' in att2, att2[:500])
    pg.click('.kpi[data-open="SAM"]'); pg.wait_for_selector('#drawer.on'); ds = txt(pg, '#dbody')
    check('SAM drawer starts with the waiting proposals (2) and a decide button each', 'Đề xuất từ PU khác chờ duyệt (2)' in ds and pg.locator('[data-sel^="RV:"]').count() == 2 and 'LC-Z' not in ds.split('Mã hàng')[0], ds[:300])
    pg.click('[data-sel="RV:LC-B"]'); pg.wait_for_selector('[data-act="RV:LC-B:APPROVED"]'); dd_ = txt(pg, '#dbody')
    check('proposal detail shows PU from / to, sender and only the saved operation rows', 'PU2' in dd_ and 'Lan' in dd_ and 'Join shoulder' in dd_ and 'Hem' not in dd_ and pg.locator('[data-act="KZ:x:REVISION"]').count() == 0)
    pg.click('[data-act="RV:LC-B:REJECTED"]'); check('reject without a note is refused and nothing is written', pg.is_visible('#dmsg') and 'ghi chú' in txt(pg, '#dmsg') and pg.evaluate("__FS.sam_saving.reviews['LC-B.json'].status") == 'PENDING')
    pg.fill('#dnote', 'Sai thao tac 2'); pg.click('[data-act="RV:LC-B:REJECTED"]'); pg.wait_for_function("__FS.sam_saving.reviews['LC-B.json'].status !== 'PENDING'", timeout=5000); pg.wait_for_timeout(500)
    r1 = pg.evaluate("__FS.sam_saving.reviews['LC-B.json']"); r1 = json.loads(r1) if isinstance(r1, str) else r1
    act = pg.evaluate("Object.values(__FS.sam_saving.activity).join('')")
    check('reject writes the review file (status, name, note) and an activity line', r1['status'] == 'REJECTED' and r1['reviewedBy'] == 'Max Test' and r1['reviewNote'] == 'Sai thao tac 2' and 'REJECT_REVIEW' in act and 'Max Test' in act, str(r1)[:200])
    check('after the decision the proposal leaves the list (1 left) and the file keeps its operation rows', pg.locator('[data-sel^="RV:"]').count() == 1 and len(r1['rows']) == 2)
    pg.click('#dclose'); pg.wait_for_timeout(250)
    pg.click('.kpi[data-open="KZ"]'); pg.wait_for_selector('#drawer.on'); pg.click('#drawer [data-dst="SUBMITTED"]'); pg.click('[data-sel="KZ:k3"]'); pg.wait_for_selector('[data-act="KZ:k3:APPROVED"]')
    check('Kaizen detail has Approve / Ask for revision / Reject', pg.locator('[data-act^="KZ:k3:"]').count() == 3)
    ev = txt(pg, '#dbody')
    check('detail shows the ACE codes before / after with removed, added counts and the SAM change', 'Mã ACE' in ev and 'OM2H' in ev and 'DP1H' in ev and 'FSLD' in ev and '-1 bỏ' in ev and '+1 thêm' in ev, ev[:600])
    pg.wait_for_selector('[data-imgs="Before"] img', timeout=3000)
    check('the photo is shown and the 4 videos are listed (3 After, 1 Before)', pg.locator('[data-imgs="Before"] img').count() == 1 and pg.locator('[data-vid]').count() == 4)
    pg.click('[data-vid="Before:0"]'); pg.wait_for_selector('#dvid video', timeout=3000)
    check('a video stored as media: in data\\kaizen\\media plays inside the drawer', pg.get_attribute('#dvid video', 'src').startswith('blob:'))
    pg.click('[data-vid="After:0"]'); pg.wait_for_selector('#dvid video', timeout=3000)
    check('a video given as a web link plays from the link', pg.get_attribute('#dvid video', 'src') == 'https://example.invalid/sau.mp4')
    pg.click('[data-vid="After:2"]'); pg.wait_for_selector('#dvid code', timeout=3000)
    check('a video stored as a network path shows the path to copy and does not try to play', 'server' in txt(pg, '#dvid') and pg.locator('#dvid video').count() == 0, txt(pg, '#dvid'))
    pg.evaluate("(()=>{ window.showDirectoryPicker = async()=>{ throw new Error('cancel'); }; })()"); pg.click('[data-vid="After:1"]'); pg.wait_for_selector('#dvid .tag', timeout=3000)
    check('a video kept in the Kaizen video folder asks for that folder once; when not chosen it says which file is missing and how', 'sau2.mp4' in txt(pg, '#dvid') and 'thư mục video' in txt(pg, '#dvid'), txt(pg, '#dvid'))
    pg.fill('#dnote', 'Tot'); pg.click('[data-act="KZ:k3:APPROVED"]'); pg.wait_for_function("(()=>{const o=__FS.kaizen.items['k3.json']; const j=typeof o==='string'?JSON.parse(o):o; return j.status==='APPROVED'})()", timeout=5000); pg.wait_for_timeout(500)
    k3 = pg.evaluate("__FS.kaizen.items['k3.json']"); k3 = json.loads(k3) if isinstance(k3, str) else k3; cnt = pg.evaluate("__FS.kaizen['kp_counter.json']"); cnt = json.loads(cnt) if isinstance(cnt, str) else cnt
    yr = str(now.year); kact = pg.evaluate("Object.values(__FS.kaizen.activity).join('')")
    check('approve gives the next KP number (KP-0003 exists, so 0004), writes reviewer, counter and activity', k3['status'] == 'APPROVED' and k3['kpNo'] == 'KP-0004.' + yr and k3['reviewedBy'] == 'Max Test' and k3['reviewComment'] == 'Tot' and cnt.get(yr) == 4 and '"action":"APPROVE"' in kact and 'dashboard' in kact, str(k3)[:160] + str(cnt))
    kz2 = txt(pg, '#dbody'); check('the approved sheet is no longer waiting: Kaizen counts update (3 approved, 0 waiting)', 'Chờ duyệt 0' in kz2 and 'Đã duyệt 3' in kz2, kz2[:200])
    pg.click('#dclose'); pg.wait_for_timeout(250)
    # a PU2 sheet cannot be decided while viewing PU1
    pg.click('#ctl [data-pu="*"]'); pg.wait_for_selector('.kpis'); pg.click('.kpi[data-open="KZ"]'); pg.wait_for_selector('#drawer.on'); pg.click('#drawer [data-dst="SUBMITTED"]'); pg.click('[data-sel="KZ:k4"]'); pg.wait_for_selector('#dbody')
    check('All PUs view may decide any PU (as in SAM Saving)', pg.locator('[data-act="KZ:k4:APPROVED"]').count() == 1)
    pg.click('#dclose'); pg.wait_for_timeout(250); pg.click('#ctl [data-pu="PU1"]'); pg.wait_for_selector('.kpis')
    pg.click('#ctl [data-pu="PU2"]'); k2 = [re.sub(r'\s+', ' ', e) for e in pg.evaluate("[...document.querySelectorAll('.kpi')].map(t=>t.innerText)")]
    check('PU2 from the bar: 0 failed, LC 1 style loading this week (LC-B)', re.search(r'\b0 không đạt \(tuần\)', k2[0]) and '1 mã' in k2[0], k2[0])
    check('machine shortage is factory-wide (same 4 short under PU2)', 'máy thiếu' in k2[1] and re.search(r'\b4 máy thiếu', k2[1]), k2[1])
    pg.click('#ctl [data-pu="*"]'); pg.wait_for_timeout(100); check('All PUs: 4 styles of the week in the LC bar', '4 mã' in txt(pg, '.flow'), txt(pg, '.flow')[:150])
    check('the PU choice is remembered', pg.evaluate("localStorage.getItem('sd_pu')") == '*')
    pg.click('header .lang [data-lang="en"]'); pg.wait_for_timeout(100); check('English switch', pg.inner_text('h1') == 'Supervisor Dashboard' and 'Week' in txt(pg, '#ctl .wkt'))
    pg.click('.row'); pg.wait_for_selector('#drawer.on'); pg.click('#dclose'); pg.wait_for_timeout(250)
    pg.click('[data-open="ACT"]'); pg.wait_for_selector('#drawer.on'); check('Recent activity drawer has the CSV button and no IBM rows', pg.locator('#bCsv').count() == 1 and 'IBM' not in txt(pg, '#dbody')); pg.click('#dclose')
    pg.screenshot(path=str(pathlib.Path(os.environ.get('SHOT', os.environ.get('TEMP', '.'))) / 'sd_v11.png'), full_page=True)
    check('no JavaScript error', not pg.errs, str(pg.errs)); pg.close()
    # --- no snapshot yet
    pg = new_page(br, fs(False)); pg.click('#lgDirBtn'); pg.wait_for_timeout(800); login(pg, 'PU1')
    k3 = re.sub(r'\s+', ' ', pg.evaluate("document.querySelectorAll('.kpi')[1].innerText")); check('without prep\\shortage.json the Prep tile says so and the page still works', 'chưa có dữ liệu' in k3 and 'shortage.json' in k3 and pg.locator('.stack').count() == 3, k3)
    pg.click('.kpi[data-open="PREP"]'); pg.wait_for_selector('#drawer.on'); check('Prep drawer explains the missing snapshot', 'shortage.json' in txt(pg, '#dbody')); check('no JavaScript error (no snapshot)', not pg.errs, str(pg.errs))
    br.close()
print(sum(ok), '/', len(ok), 'passed'); sys.exit(0 if all(ok) else 1)
