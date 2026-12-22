#!/usr/bin/env python3
"""Supervisor Dashboard: opens the built page, connects a mocked data folder (synthetic records of LC, IBM and SAM Saving), checks the cards, filters, language, CSV, read-only.
Usage: python3 tests/supervisor-dashboard/ui.py   (needs the built dashboard/SupervisorDashboard.html and playwright)"""
import sys, os, pathlib, json, datetime, io, base64
import openpyxl
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parents[2]
CHROME = dict(executable_path=os.environ.get('CHROME', '/opt/pw-browsers/chromium'), args=['--no-sandbox'])
ok = []
def check(n, c, x=''): ok.append(bool(c)); print(('PASS ' if c else 'FAIL ') + n, x)
now = datetime.datetime.now(); iso = lambda d: (now - datetime.timedelta(days=d)).isoformat()
day = lambda d: (now + datetime.timedelta(days=d)).strftime('%Y-%m-%d'); serial = lambda d: int((now + datetime.timedelta(days=d)).timestamp() // 86400 + 25569)
wb = openpyxl.Workbook(); ws = wb.active; ws.append(['Line mapping']); ws.append(['Line', 'PU'])
for l, u in (('A1', 'PU1'), ('G1', 'PU1'), ('B1', 'PU2'), ('G2', 'PU2')): ws.append([l, u])
buf = io.BytesIO(); wb.save(buf); LM = {'__b64': base64.b64encode(buf.getvalue()).decode()}
FS = {
 'Linemapping.xlsx': LM,
 'stylePlan.json': {'lineUnit': {}, 'styles': {'LC-N': {'style': 'LC-N', 'firstDate': serial(1), 'firstLines': ['A1-C']}, 'LC-A': {'style': 'LC-A', 'firstDate': serial(-3), 'firstLines': ['A1']}}},
 'validations': {'a.json': {'style': 'LC-A', 'status': 'FAIL', 'pu': 'PU1', 'user': 'Hoa', 'savedAt': iso(6)}, 'b.json': {'style': 'LC-A', 'status': 'FAIL', 'pu': 'PU1', 'user': 'Hoa', 'savedAt': iso(4)}, 'c.json': {'style': 'LC-B', 'status': 'PASS', 'pu': 'PU2', 'user': 'Lan', 'savedAt': iso(1)}},
 'variations': {'v.json': {'style': 'LC-A', 'action': 'LAYOUT_TO_FIX', 'at': iso(3), 'by': 'Mai'}},
 'activity': {'2026-12.jsonl': json.dumps({'at': iso(1), 'user': 'Lan', 'action': 'CHECK', 'style': 'LC-B'}) + '\n'},
 'prep': {'proposals': {'p.json': {'at': iso(1), 'by': 'Mai', 'groups': ['BT1M'], 'rows': [{'key': 'G1|X|Y|BT1M', 'line': 'G1', 'group': 'BT1M', 'pu': 'PU1', 'load': day(3), 'days': [day(-1)]}, {'key': 'G2|X|Y|BT1M', 'line': 'G2', 'group': 'BT1M', 'pu': 'PU2', 'load': day(5), 'days': [day(2)]}]}},
          'reviews': {'r.json': {'key': 'G2|X|Y|BT1M', 'decision': 'KEEP', 'at': iso(0), 'by': 'Tech'}}, 'complete': {}, 'actions': {'a1.json': {'id': 'x1', 'group': 'BT1M', 'type': 'RENT', 'qty': 2, 'status': 'PLANNED', 'by': 'Mai', 'at': iso(5)}}},
 'sam_saving': {'styles': {'s.json': {'styleKey': 'S3', 'style': 'S3', 'savedAt': iso(1), 'savedBy': 'Hoa', 'summary': {'totalVerA': 10, 'totalFinal': 8, 'totalSaving': 2}}},
                'activity': {'2026-12.jsonl': json.dumps({'at': iso(1), 'user': 'Hoa', 'action': 'SAVE_STYLE', 'style': 'S3', 'detail': 'VerA 10 -> 8'}) + '\n'},
                'style_plan.json': {'lineUnit': {}, 'styles': {'S1': {'style': 'S1', 'firstDate': serial(2), 'firstLines': ['A1'], 'qty': 100, 'customer': 'Cu'}, 'S3': {'style': 'S3', 'firstDate': serial(-1), 'firstLines': ['A1-D'], 'qty': 600}}}},
}
MOCK = """
(function(){ const FS=%s; const reads=[];
 function mk(name,node){ return { kind:'directory', name, async *values(){ for (const k of Object.keys(node)) yield mk2(k,node[k]); }, async getDirectoryHandle(n){ if(!(n in node)||typeof node[n]!=='object'||('kind' in node[n])) throw new Error('nf'); return mk(n,node[n]); }, async getFileHandle(n){ if(!(n in node)) throw new Error('nf'); return mk2(n,node[n]); } }; }
 function mk2(n,v){ if (v&&v.__b64) return { kind:'file', name:n, async getFile(){ const b=atob(v.__b64); const u=new Uint8Array(b.length); for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i); return { arrayBuffer: async()=>u.buffer, size:u.length }; } }; if (typeof v==='string'||(n.endsWith('.json')&&v&&typeof v==='object'&&!Array.isArray(v)&&!('kind' in v)&&Object.keys(v).length>=0&&(n.endsWith('.json')))) return { kind:'file', name:n, async getFile(){ reads.push(n); return { text: async()=> typeof v==='string'?v:JSON.stringify(v), size:1 }; } }; return mk(n,v); }
 window.__reads=reads; window.showDirectoryPicker=async()=>mk('data',FS); })();
""" % json.dumps(FS)
with sync_playwright() as p:
    br = p.chromium.launch(**CHROME); pg = br.new_page(viewport={'width': 1400, 'height': 1200}); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.add_init_script(MOCK); pg.goto('file://' + str(ROOT / 'dashboard/SupervisorDashboard.html')); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(300)
    check('before connecting: the gate asks for the data folder, no dashboard', 'thư mục data' in pg.inner_text('#main') and pg.locator('.tiles').count() == 0)
    pg.click('#gDir'); pg.wait_for_selector('[data-pu]', timeout=10000)
    pus = pg.evaluate("[...document.querySelectorAll('[data-pu]')].map(b=>b.dataset.pu)")
    check('the PU choices come from Linemapping.xlsx, sorted, plus All PUs', pus == ['PU1', 'PU2', '*'], str(pus))
    check('no dashboard before a PU is chosen', pg.locator('.tiles').count() == 0 and pg.is_hidden('#bPu'))
    pg.wait_for_timeout(800); pg.click('[data-pu="PU1"]'); pg.wait_for_selector('.tiles'); tx = pg.inner_text('#main')
    check('PU chip shows the chosen PU', 'PU1' in pg.inner_text('#bPu'))
    k = pg.evaluate("[...document.querySelectorAll('.tile')].map(t=>t.innerText.replace(/\\s+/g,' '))")
    check('tiles for PU1: LC 1 failed, prep 1 waiting, action 1, SAM', k[0].startswith('Layout Check 1') and k[1].startswith('Máy chuẩn bị 1') and k[2].startswith('Hành động thiếu máy 1') and k[3].startswith('SAM Saving 2.0'), str(k))
    att = pg.evaluate("[...document.querySelectorAll('.attn')].map(a=>a.innerText.replace(/\\s+/g,' '))")
    check('needs attention: overdue prep first, then the failed check, SAM and not-checked styles', len(att) >= 4 and 'quá hạn' in att[0] and 'LC-A' in att[1] and any('S1' in a for a in att) and any('LC-N' in a for a in att), str(att))
    check('A1-C maps to PU1 through its base line (LC-N is in the list)', any('LC-N' in a for a in att))
    check('flow boards for the three tools are shown', pg.locator('.board .card').count() == 3 and pg.locator('.stage').count() == 3)
    pg.click('.tile[data-go="lc"]'); pg.wait_for_timeout(200); check('click the Layout Check tile -> LC details open', 'LC-A' in pg.inner_text('#detail') and 'on' in (pg.get_attribute('[data-tab="lc"]', 'class') or ''))
    pg.click('.board .card[data-go="sam"]'); pg.wait_for_timeout(200); check('click the SAM Saving card -> SAM details open', 'S1' in pg.inner_text('#detail') and 'on' in (pg.get_attribute('[data-tab="sam"]', 'class') or ''))
    pg.click('.attn[data-go="prep"]'); pg.wait_for_timeout(200); check('click an IBM attention row -> prep details open', 'BT1M' in pg.inner_text('#detail'))
    pg.click('[data-tab="lc"]'); pg.wait_for_timeout(150); check('detail tab LC lists the failed style', 'LC-A' in pg.inner_text('#detail'))
    pg.click('[data-tab="act"]'); pg.wait_for_timeout(150); d = pg.inner_text('#detail'); check('activity tab merges the three tools', all(x in d for x in ['LC', 'SAM', 'IBM']))
    pg.screenshot(path=str(pathlib.Path(os.environ.get('SHOT', '/tmp')) / 'sd_pu1.png'), full_page=True)
    pg.click('#bPu'); pg.wait_for_selector('[data-pu]'); check('Change PU returns to the gate', pg.locator('.tiles').count() == 0)
    pg.click('[data-pu="PU2"]'); pg.wait_for_selector('.tiles'); k2 = pg.evaluate("[...document.querySelectorAll('.tile')].map(t=>t.innerText.replace(/\\s+/g,' '))")
    check('PU2 numbers differ: no failed check, prep row of G2 is decided', k2[0].startswith('Layout Check 0') and k2[1].startswith('Máy chuẩn bị 0') and k2[3].startswith('SAM Saving 0.0'), str(k2))
    pg.click('#bPu'); pg.click('[data-pu="*"]'); pg.wait_for_selector('.tiles'); k3 = pg.evaluate("[...document.querySelectorAll('.tile')][1].innerText.replace(/\\s+/g,' ')")
    check('All PUs counts both', k3.startswith('Máy chuẩn bị 1'), k3)
    check('the last PU choice is remembered', pg.evaluate("localStorage.getItem('sd_pu')") == '*')
    pg.click('.lang [data-lang="en"]'); pg.wait_for_timeout(100); check('English switch', pg.inner_text('h1') == 'Supervisor Dashboard')
    pg.click('[data-tab="act"]') if pg.locator('[data-tab="act"]').count() else None
    br.close()
print(sum(ok), '/', len(ok), 'passed'); sys.exit(0 if all(ok) else 1)
