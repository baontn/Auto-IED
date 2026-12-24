#!/usr/bin/env python3
"""IE Bao cao may v7.50: IE Tech batch blocks (same layout / same changeover on several lines): one check, one click.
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
    pend = lambda: hp.evaluate("TS.rows.filter(x=>x.group==='BT1M'&&x.status==='PENDING').map(x=>x.key)")
    keys = pend(); check('demo data has pending prep rows', len(keys) >= 3, str(len(keys)))
    blocks = hp.evaluate("TS.blocks.map(b=>[b.id,b.rows.length])"); print('blocks without scan data:', blocks)
    # force a same-layout situation: the first two pending rows sit on one layout file (what the scan would say)
    hp.evaluate("(ks)=>{window.__sim=ks; tSimMatch=function(x){return window.__sim.indexOf(x.key)>=0?{files:['demo layout.xlsx'],group:[]}:null;};}", keys[:2]); hp.evaluate("techRender()"); hp.wait_for_timeout(400)
    check('the batch card shows a same-layout block with 2 rows', hp.evaluate("!!document.querySelector('#tBatch details[data-bo=same]')") and hp.evaluate("TS.blocks[0].id==='same'&&TS.blocks[0].rows.length===2"), str(hp.evaluate("TS.blocks.map(b=>[b.id,b.rows.length])")))
    SH = os.environ.get('SHOT')
    if SH: hp.set_viewport_size({'width': 1500, 'height': 900}); hp.evaluate('window.scrollTo(0,0)'); hp.screenshot(path=SH + '/batch1_closed.png', full_page=False)
    hp.click('#tBatch details[data-bo="same"] summary'); hp.wait_for_timeout(200)
    if SH: hp.locator('#tBatch').screenshot(path=SH + '/batch2_open.png')
    check('opening the block lists its rows and keeps it open after a redraw', hp.evaluate("document.querySelector('#tBatch details[data-bo=same]').open") and (hp.evaluate("techRender()") or True) and hp.evaluate("document.querySelector('#tBatch details[data-bo=same]').open"))
    n0 = len(pend()); hp.evaluate("window.__c=window.confirm;window.confirm=()=>false"); hp.click('#tBatch [data-ba="same"]'); hp.wait_for_timeout(600); hp.evaluate("window.confirm=window.__c")
    check('cancel in the confirm box changes nothing', len(pend()) == n0)
    hp.click('#tBatch [data-ba="same"]'); hp.wait_for_timeout(2500)
    if SH: hp.screenshot(path=SH + '/batch3_after_same.png', full_page=False)
    st = hp.evaluate("(ks)=>ks.map(k=>{const x=TS.rows.filter(r=>r.key===k)[0];return x&&x.status})", keys[:2])
    check('both rows are REMOVED with one click', st == ['REMOVED', 'REMOVED'], str(st))
    check('each review record says same layout, written by IE Tech', hp.evaluate("TS.reviews.filter(r=>r.sameLayout&&r.by==='Hoa').length") == 2)
    check('the style pairs are remembered once each in prep/shared', hp.evaluate("(TS.shared||[]).length") >= 1, str(hp.evaluate("(TS.shared||[]).length")))
    check('the block is gone and the pending count dropped by 2', hp.evaluate("!document.querySelector('#tBatch details[data-bo=same]')") and len(pend()) == n0 - 2)
    # pair block: make two pending rows look like the same changeover (same from -> to) and keep them all
    ks = pend()[:2]; hp.evaluate("(ks)=>{TS.rows.forEach(x=>{if(ks.indexOf(x.key)>=0){x.from='RUN-A';x.to='NEXT-B';}});}", ks)
    pb = hp.evaluate("(ks)=>prepBatchBlocks(TS.rows.filter(x=>ks.indexOf(x.key)>=0),null).map(b=>[b.id,b.rows.length])", ks); check('two rows with the same from -> to make a pair block', pb == [['pair', 2]], str(pb))
    hp.evaluate("(ks)=>{const o=techRows;window.__o=o;techRows=function(){const r=o();r.forEach(x=>{if(ks.indexOf(x.key)>=0){x.from='RUN-A';x.to='NEXT-B';}});return r;};}", ks); hp.evaluate("techRender()"); hp.wait_for_timeout(400)
    check('the pair block is shown with Keep / Remove buttons', hp.evaluate("!!document.querySelector('#tBatch [data-ba=keep]')&&!!document.querySelector('#tBatch [data-ba=remove]')"))
    hp.click('#tBatch [data-ba="keep"]'); hp.wait_for_timeout(2500)
    st = hp.evaluate("(ks)=>ks.map(k=>{const x=TS.rows.filter(r=>r.key===k)[0];return x&&x.status})", ks); check('both rows are KEPT with one click', st == ['KEPT', 'KEPT'], str(st))
    hp.click('#tGrid [data-qu]') if False else None
    hoa.push(); mai.pull(); pg.click('#bRefresh'); pg.wait_for_timeout(3000)
    rv = [json.loads(f.read_text()) for f in pathlib.Path(simlib.SHARE).rglob('prep/reviews/*.json')]
    check('4 decisions by Hoa are in the shared folder (prep/reviews)', len([r for r in rv if r.get('by') == 'Hoa']) >= 4, str(len(rv)))
    check('no page errors', not errs, str(errs)); br.close()
print('RESULT', 'ALL PASS' if all(ok) else f'{ok.count(False)} FAILED'); sys.exit(0 if all(ok) else 1)
