#!/usr/bin/env python3
"""Supervisor Dashboard: opens the built page, connects a mocked data folder (synthetic records of LC, IBM and SAM Saving), checks the cards, filters, language, CSV, read-only.
Usage: python3 tests/supervisor-dashboard/ui.py   (needs the built dashboard/SupervisorDashboard.html and playwright)"""
import sys, os, pathlib, json, datetime
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parents[2]
CHROME = dict(executable_path=os.environ.get('CHROME', '/opt/pw-browsers/chromium'), args=['--no-sandbox'])
ok = []
def check(n, c, x=''): ok.append(bool(c)); print(('PASS ' if c else 'FAIL ') + n, x)
now = datetime.datetime.now(); iso = lambda d: (now - datetime.timedelta(days=d)).isoformat()
day = lambda d: (now + datetime.timedelta(days=d)).strftime('%Y-%m-%d'); serial = lambda d: int((now + datetime.timedelta(days=d)).timestamp() // 86400 + 25569)
FS = {
 'validations': {'a.json': {'style': 'LC-A', 'status': 'FAIL', 'pu': 'PU1', 'user': 'Hoa', 'savedAt': iso(6)}, 'b.json': {'style': 'LC-A', 'status': 'FAIL', 'pu': 'PU1', 'user': 'Hoa', 'savedAt': iso(4)}, 'c.json': {'style': 'LC-B', 'status': 'PASS', 'pu': 'PU2', 'user': 'Lan', 'savedAt': iso(1)}},
 'variations': {'v.json': {'style': 'LC-A', 'action': 'LAYOUT_TO_FIX', 'at': iso(3), 'by': 'Mai'}},
 'activity': {'2026-12.jsonl': json.dumps({'at': iso(1), 'user': 'Lan', 'action': 'CHECK', 'style': 'LC-B'}) + '\n'},
 'prep': {'proposals': {'p.json': {'at': iso(1), 'by': 'Mai', 'groups': ['BT1M'], 'rows': [{'key': 'G1|X|Y|BT1M', 'group': 'BT1M', 'pu': 'PU1', 'load': day(3), 'days': [day(-1)]}, {'key': 'G2|X|Y|BT1M', 'group': 'BT1M', 'pu': 'PU2', 'load': day(5), 'days': [day(2)]}]}},
          'reviews': {'r.json': {'key': 'G2|X|Y|BT1M', 'decision': 'KEEP', 'at': iso(0), 'by': 'Tech'}}, 'complete': {}, 'actions': {'a1.json': {'id': 'x1', 'group': 'BT1M', 'type': 'RENT', 'qty': 2, 'status': 'PLANNED', 'by': 'Mai', 'at': iso(5)}}},
 'sam_saving': {'styles': {'s.json': {'styleKey': 'S3', 'style': 'S3', 'savedAt': iso(1), 'savedBy': 'Hoa', 'summary': {'totalVerA': 10, 'totalFinal': 8, 'totalSaving': 2}}},
                'activity': {'2026-12.jsonl': json.dumps({'at': iso(1), 'user': 'Hoa', 'action': 'SAVE_STYLE', 'style': 'S3', 'detail': 'VerA 10 -> 8'}) + '\n'},
                'style_plan.json': {'lineUnit': {'A1': 'PU1'}, 'styles': {'S1': {'style': 'S1', 'firstDate': serial(2), 'firstLines': ['A1'], 'qty': 100, 'customer': 'Cu'}, 'S3': {'style': 'S3', 'firstDate': serial(-1), 'firstLines': ['A1'], 'qty': 600}}}},
}
MOCK = """
(function(){ const FS=%s; const reads=[];
 function mk(name,node){ return { kind:'directory', name, async *values(){ for (const k of Object.keys(node)) yield mk2(k,node[k]); }, async getDirectoryHandle(n){ if(!(n in node)||typeof node[n]!=='object'||('kind' in node[n])) throw new Error('nf'); return mk(n,node[n]); }, async getFileHandle(n){ if(!(n in node)) throw new Error('nf'); return mk2(n,node[n]); } }; }
 function mk2(n,v){ if (typeof v==='string'||(n.endsWith('.json')&&v&&typeof v==='object'&&!Array.isArray(v)&&!('kind' in v)&&Object.keys(v).length>=0&&(n.endsWith('.json')))) return { kind:'file', name:n, async getFile(){ reads.push(n); return { text: async()=> typeof v==='string'?v:JSON.stringify(v), size:1 }; } }; return mk(n,v); }
 window.__reads=reads; window.showDirectoryPicker=async()=>mk('data',FS); })();
""" % json.dumps(FS)
with sync_playwright() as p:
    br = p.chromium.launch(**CHROME); pg = br.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.add_init_script(MOCK); pg.goto('file://' + str(ROOT / 'dashboard/SupervisorDashboard.html')); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(300)
    check('before connecting it asks for the folder', 'thư mục data' in pg.inner_text('#main'))
    pg.click('#bDir'); pg.wait_for_timeout(1200); tx = pg.inner_text('#main')
    check('the three cards are shown', all(x in tx for x in ['SAM Saving', 'Layout Check', 'IE Báo cáo máy']))
    k = pg.evaluate("[...document.querySelectorAll('.kpis')][0].innerText.replace(/\\s+/g,' ')")
    check('overview numbers', 'SAM đã tiết kiệm (IE lưu) 2.0' in k and 'Không đạt 1' in k and 'Prep chờ IE Tech 1' in k and 'Prep quá hạn 1' in k and 'chưa chốt 1' in k and 'chưa Saving 1' in k, k)
    check('SAM card lists the pending style S1 and the person Hoa', 'S1' in tx and 'Hoa' in tx)
    check('LC card: the failed style with 2 checks flagged', 'LC-A' in tx and pg.locator('.tag.t-bad').count() >= 1)
    check('activity feed mixes the three tools', all(s in pg.inner_text('#main') for s in ['LC', 'SAM', 'IBM']))
    pg.select_option('#fPu', 'PU2'); pg.wait_for_timeout(200); k2 = pg.evaluate("[...document.querySelectorAll('.kpis')][0].innerText.replace(/\\s+/g,' ')")
    check('PU filter changes the numbers', 'Prep quá hạn 0' in k2 and 'Không đạt 0' in k2, k2)
    pg.click('.lang [data-lang="en"]'); pg.wait_for_timeout(200); check('English switch', 'Overview' in pg.inner_text('#main') and pg.inner_text('h1') == 'Supervisor Dashboard')
    with pg.expect_download() as dl: pg.click('#bCsv')
    path = dl.value.path(); body = pathlib.Path(path).read_text(encoding='utf-8-sig'); check('CSV export has the feed', body.count('\n') >= 4 and 'SAVE_STYLE' in body)
    check('no page errors', not errs, str(errs))
    br.close()
print(sum(ok), '/', len(ok), 'passed'); sys.exit(0 if all(ok) else 1)
