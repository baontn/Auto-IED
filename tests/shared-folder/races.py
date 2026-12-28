#!/usr/bin/env python3
"""Several people on ONE shared folder (Chrome's own file system OPFS + a delay per file operation), synthetic data, turnkey.
Kaizen: KP numbers stay unique when supervisors approve at the same moment; an approval is never overwritten from a screen opened before it; duplicate numbers of older versions can be renumbered.
SAM Saving: a Main PU decision is never overwritten from an old screen.
Usage: CHROMIUM=<chrome path> python3 tests/shared-folder/races.py [delay ms]   (needs playwright, openpyxl)"""
import asyncio, functools, http.server, io, json, os, pathlib, socketserver, sys, threading, datetime as dt
import openpyxl
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parents[2]; LAT = int(sys.argv[1]) if len(sys.argv) > 1 else 15
def wb(sheets):
    w = openpyxl.Workbook(); w.remove(w.active)
    for n, rows in sheets.items():
        ws = w.create_sheet(n)
        for r in rows: ws.append(r)
    b = io.BytesIO(); w.save(b); return b.getvalue()
UNITS = ['PU1', 'PU2 Sport', 'PU2 Intimate', 'PU3', 'PU5']; TODAY = dt.datetime.combine(dt.date.today(), dt.time())
FILES = {'/lm.xlsx': wb({'Linemapping': [['Line', 'PU']] + [['L%d' % i, u] for i, u in enumerate(UNITS)]}),
 '/sam.xlsx': wb({'Data Conso': [['StyleNo', 'OperationNo', 'GxCode', 'Opn Name', 'Machine', 'Type', 'Department', 'Version A SAM', 'MK026 SAM', 'MK026 Eff Date']] + [['OLD', i, 'GX%d' % i, 'Op', '1NLS', 'SEW', 'Sewing', 1, .9, TODAY] for i in range(1, 6)],
   'New Style Ops': [['StyleNo', 'OperationNo', 'GxCode', 'Opn Name', 'Machine', 'Type', 'Department', 'Original SAM']] + [['ST-A', i, 'GX%d' % i, 'Op', '1NLS', 'SEW', 'Sewing', 1] for i in range(1, 6)],
   'Plan': [['Line', 'Style_Code', 'Plan_Date', 'CUST_NAME_SHORT', 'PLAN_QTY'], ['L3', 'ST-A', TODAY, 'VSS', 500]]})}
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        if self.path in FILES: self.send_response(200); self.end_headers(); self.wfile.write(FILES[self.path])
        else: super().do_GET()
srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(H, directory=str(ROOT))); srv.daemon_threads = True
threading.Thread(target=srv.serve_forever, daemon=True).start(); B = 'http://127.0.0.1:%d/' % srv.server_address[1]
ok = []; errs = []
def check(n, c, x=''): ok.append(bool(c)); print(('PASS ' if c else 'FAIL ') + n, '' if c else x)
async def jc(pg, q): await pg.wait_for_selector(q, state='attached', timeout=15000); await pg.evaluate('q=>document.querySelector(q).click()', q)
async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path=os.environ.get('CHROMIUM') or None, args=['--disable-renderer-backgrounding', '--disable-background-timer-throttling'])
        ctx = await br.new_context(); await ctx.add_init_script('window.__LAT=%d' % LAT); await ctx.add_init_script(path=str(pathlib.Path(__file__).parent / 'fs.js'))
        a = await ctx.new_page(); await a.goto(B + 'kaizen/Kaizen.html'); await a.evaluate("async()=>{await __put('data/Linemapping.xlsx','/lm.xlsx'); await __put('pick/sam.xlsx','/sam.xlsx')}")
        async def kz(name, role, pu):
            pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); await pg.goto(B + 'kaizen/Kaizen.html'); await pg.fill('#lgId', name); await pg.fill('#lgName', name); await pg.select_option('#lgRole', role); await jc(pg, '#lgDirBtn')
            await pg.wait_for_function("p=>[...document.querySelector('#lgPu').options].some(o=>o.text===p)", arg=pu); await pg.wait_for_timeout(600 + LAT * 20); await pg.select_option('#lgPu', pu); await jc(pg, '#lgStart'); await pg.wait_for_timeout(600 + LAT * 20)
            assert '(' + pu + ')' in await pg.inner_text('#userChip'); return pg
        async def sub(pg, code):
            await jc(pg, '#navTabs button[data-tab="form"]')
            for q, v in (('#fProj', 'K ' + code), ('[data-oi="0"][data-ok="code"]', code), ('[data-oi="0"][data-ok="smv"]', '1.2'), ('#fSamA', '0.8'), ('#fQty', '20000')): await pg.fill(q, v)
            await jc(pg, '#btnSubmit'); await pg.wait_for_function("()=>!document.querySelector('#btnSubmit')")
        async def items(): return {i['projectName']: i for i in [json.loads(v) for k, v in (await a.evaluate("()=>__dump('data/kaizen/items')")).items()]}
        async def edit(pg, name): await jc(pg, '#navTabs button[data-tab="queue"]'); await jc(pg, '[data-qf="mine"]'); await pg.evaluate("n=>[...document.querySelectorAll('#main tr')].find(r=>r.textContent.includes(n)).querySelector('[data-edit]').click()", name)
        # ---- KP numbers: five supervisors, screens loaded before, two rounds at the same moment
        off = await asyncio.gather(*[kz('IE ' + u, 'officer', u) for u in UNITS])
        for u, pg in zip(UNITS, off): await sub(pg, 'A-' + u); await sub(pg, 'B-' + u)
        sup = await asyncio.gather(*[kz('SUP ' + u, 'sup', u) for u in UNITS])
        async def approve(pg): await jc(pg, '#main [data-rev]'); await jc(pg, '#dBtnApp'); await pg.wait_for_function("()=>!document.querySelector('#drawer').classList.contains('on')", timeout=60000)
        for r in (1, 2):
            await asyncio.gather(*[approve(pg) for pg in sup]); it = await items(); kp = [i['kpNo'] for i in it.values() if i['status'] == 'APPROVED']
            check('round %d: five approvals at the same moment give different KP numbers' % r, len(kp) == 5 * r and len(set(kp)) == 5 * r, kp)
        seqs = sorted(int(k[3:7]) for k in kp); check('no number is skipped', seqs == list(range(1, 11)), seqs)
        cnt = list((await a.evaluate("()=>__dump('data/kaizen')")).items()); check('the counter file holds the highest number', [v for k, v in cnt if k == 'kp_counter.json'] and max(json.loads(dict(cnt)['kp_counter.json']).values()) == 10, dict(cnt).get('kp_counter.json'))
        # ---- an old officer screen must not overwrite the approval
        n = 'K A-PU1'; before = (await items())[n]; await edit(off[0], n); await off[0].fill('#fProj', n + ' changed'); await jc(off[0], '#btnSubmit'); await off[0].wait_for_timeout(500 + LAT * 20); now = {i['id']: i for i in (await items()).values()}[before['id']]
        check('officer on an old screen cannot overwrite the approval', now == before, now); check('the officer is told who changed it', 'SUP PU1' in await off[0].inner_text('body'))
        await sub(off[0], 'NEXT'); it = await items(); check('the next new Kaizen of that officer is a new sheet', it.get('K NEXT', {}).get('status') == 'SUBMITTED' and it['K NEXT']['id'] != before['id'] and it[n] == before)
        # ---- sheet still waiting, changed by someone else: the officer is asked; the reviewer note is kept
        await sub(off[1], 'C'); await jc(sup[1], '#bRef'); await sup[1].wait_for_timeout(500 + LAT * 40); await jc(sup[1], '#main [data-rev]'); await sup[1].fill('#dRevNote', 'add photo'); await jc(sup[1], '#dBtnRev'); await sup[1].wait_for_timeout(500 + LAT * 20)
        await off[1].evaluate('()=>{window.confirm=()=>false}'); await edit(off[1], 'K C'); await jc(off[1], '#btnSubmit'); await off[1].wait_for_timeout(500 + LAT * 20); check('answer No: the returned sheet stays returned', (await items())['K C']['status'] == 'REVISION')
        await edit(off[1], 'K C'); await jc(off[1], '#btnSubmit'); await off[1].wait_for_timeout(500 + LAT * 20); c = (await items())['K C']; check('after that the latest version opens and can be sent again', c['status'] == 'SUBMITTED' and c['reviewComment'] == 'add photo', c)
        # ---- two approvers of one unit, both screens old: the second decision is refused
        s2 = await kz('SUP2', 'sup', 'PU2 Sport'); await jc(sup[1], '#bRef'); await sup[1].wait_for_timeout(500 + LAT * 40); await approve(sup[1]); await jc(s2, '#main [data-rev]'); await s2.fill('#dRevNote', 'no'); await jc(s2, '#dBtnRej'); await s2.wait_for_timeout(500 + LAT * 20)
        c = (await items())['K C']; check('second approver cannot reject what was just approved', c['status'] == 'APPROVED' and c['reviewedBy'] == 'SUP PU2 Sport', c)
        # ---- draft saved twice from the same form is not a conflict
        await jc(off[2], '#navTabs button[data-tab="form"]'); await off[2].fill('#fProj', 'K D'); await jc(off[2], '#btnDraft'); await off[2].wait_for_timeout(300 + LAT * 20); await off[2].fill('#fProj', 'K D2'); await jc(off[2], '#btnDraft'); await off[2].wait_for_timeout(300 + LAT * 20); check('a draft can be saved again and again', 'K D2' in await items() and 'K D' not in await items())
        # ---- numbers given twice by older versions
        await a.evaluate("async()=>{const d=await __dir('data/kaizen/items');let one=null;for await(const[n,h]of d.entries()){const o=JSON.parse(await(await h.getFile()).text());if(o.status!=='APPROVED')continue;if(o.pu==='PU3'&&!one){one=o}if(o.pu==='PU5'){o.kpNo='KP-0001.'+o.kpNo.slice(-4);const w=await h.createWritable();await w.write(JSON.stringify(o));await w.close()}}}")
        await jc(sup[4], '#bRef'); await sup[4].wait_for_timeout(600 + LAT * 40); await jc(sup[4], '#navTabs button[data-tab="queue"]'); await jc(sup[4], '[data-qf="all"]'); await sup[4].evaluate("()=>[...document.querySelectorAll('#main tr')].find(r=>r.textContent.includes('K A-PU5')).querySelector('[data-rev]').click()")
        await jc(sup[4], '#dKpNew'); await sup[4].wait_for_function("()=>!document.querySelector('#drawer').classList.contains('on')", timeout=20000); x = (await items())['K A-PU5']; check('a doubled number can be replaced by a new one', int(x['kpNo'][3:7]) > 10 and x['kpNoOld'].startswith('KP-0001'), x['kpNo'])
        # ---- SAM Saving
        async def ss(name, role, pu):
            pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); await pg.goto(B + 'sam-saving/SamSaving.html'); await pg.wait_for_timeout(200); await pg.evaluate("()=>{window.__pick='sam.xlsx'}"); await pg.fill('#lgName', name); await jc(pg, f"#login [data-role='{role}']"); await jc(pg, '#lgDirBtn'); await jc(pg, '#lgDbBtn'); await pg.wait_for_timeout(200 + LAT * 5)
            await pg.select_option('#lgPu', pu); await jc(pg, '#lgStart'); await pg.wait_for_timeout(1500 + LAT * 60); return pg
        async def op(pg): await jc(pg, '.tabs button[data-tab="check"]'); await pg.wait_for_timeout(100); await pg.evaluate("()=>[...document.querySelectorAll('#list > div')].find(d=>d.textContent.includes('ST-A')).click()"); await jc(pg, '#btnApplyAll')
        async def rv(): return [json.loads(v) for v in (await a.evaluate("()=>__dump('data/sam_saving/reviews')")).values()]
        ie = await ss('IE X', 'IE', 'PU3'); await op(ie); await jc(ie, '#btnSendReview'); await ie.wait_for_timeout(500 + LAT * 20); s1, s3 = await asyncio.gather(ss('MAIN', 'Supervisor', 'PU1'), ss('MAIN2', 'Supervisor', 'PU1'))
        await jc(s1, '.tabs button[data-tab="reviews"]'); await jc(s1, '.btn-rev-approve'); await s1.wait_for_timeout(500 + LAT * 20); check('proposal approved', [(r['status'], r['reviewedBy']) for r in await rv()] == [('APPROVED', 'MAIN')], await rv())
        await op(ie); await jc(ie, '#btnSendReview'); await ie.wait_for_timeout(500 + LAT * 20); check('re-send from an old screen does not undo the approval', (await rv())[0]['status'] == 'APPROVED'); check('the IE screen now shows the approval (save is open)', await ie.is_enabled('#btnSaveStyle'))
        await jc(s3, '.tabs button[data-tab="reviews"]'); await s3.evaluate("()=>{document.querySelector('.rev-note-in').value='no'}"); await jc(s3, '.btn-rev-reject'); await s3.wait_for_timeout(500 + LAT * 20); check('second supervisor on an old screen cannot reject it', (await rv())[0]['reviewedBy'] == 'MAIN')
        check('no page errors', not errs, errs); await br.close()
    print(sum(ok), '/', len(ok)); sys.exit(0 if all(ok) else 1)
asyncio.run(main())
