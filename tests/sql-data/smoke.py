"""Turnkey smoke test for sql-data/SqlData.html (synthetic CSV). CHROMIUM=<path> optional."""
import os, sys, tempfile
from playwright.sync_api import sync_playwright
root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
d = tempfile.mkdtemp()
sam = os.path.join(d, 'sam.csv'); plan = os.path.join(d, 'plan.csv')
open(sam, 'w', encoding='utf-8').write(
 "StyleNo,IEDDate,OperationNo,OperationName,BaseSAM,Machine\n"
 "AAA1(XX),2026-01-01,31,old,9.0,1NLS\n"
 "AAA1(XX),2026-03-01,31,Join,10.5,1NLS\n"
 "AAA1(XX),2026-03-01,40,Hem,5.5,2NFS\n"
 "AAA1(XX),2026-03-01,20,Cut,3,MAN\n"
 "BBB2 48HC,2026-02-01,50,Bind,4,1NLS\n")
open(plan, 'w', encoding='utf-8').write(
 "Line,Style No,Date\nA1,AAA1(XX),2026-12-07\nA1,AAA1(XX),2026-12-08\nA1,BBB2 48HC,2026-12-09\nA2,CCC3,2026-12-07\nA2,NOT SET UP,2026-12-08\n")
fails = []
def check(c, m):
    if not c: fails.append(m)
with sync_playwright() as p:
    kw = {'executable_path': os.environ['CHROMIUM']} if os.environ.get('CHROMIUM') else {}
    b = p.chromium.launch(**kw); pg = b.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    reqs = []; pg.on('request', lambda r: reqs.append(r.url) if not r.url.startswith('file:') else None)
    pg.goto('file://' + os.path.join(root, 'sql-data', 'SqlData.html'))
    pg.set_input_files('#fSam', sam); pg.set_input_files('#fPlan', plan); pg.wait_for_timeout(500)
    r = pg.evaluate("(()=>{const s=SD.calcSam();const a=s.list.find(x=>x.style==='AAA1(XX)');return {n:s.list.length,ied:a.ied,sam:a.sam,nops:a.nops,mach:a.mach}})()")
    check(r['n'] == 2 and r['ied'] == '2026-03-01' and abs(r['sam'] - 19) < 1e-9 and r['nops'] == 3, 'sam latest date: %s' % r)
    pg.check('#cOps')
    r = pg.evaluate("SD.calcSam().list.find(x=>x.style==='AAA1(XX)').sam")
    check(abs(r - 16) < 1e-9, 'machine ops only (op 20 excluded): %s' % r)
    pg.click('[data-tab=plan]')
    k = pg.inner_text('.kpis')
    check('3' in k and '2' in k, 'kpis: %r' % k)   # 3 styles, 2 with SAM (BBB2 48HC matched exactly), 1 without
    pg.select_option('#sFilt', 'no'); rows = pg.locator('#view tbody tr').count()
    check(rows == 1 and 'CCC3' in pg.inner_text('#view tbody'), 'filter without SAM: %d' % rows)
    pg.click('[data-tab=line]'); check(pg.locator('#view tbody tr').count() == 3, 'line rows')
    pg.click('#lang button[data-lang=en]'); check('Plan vs SAM' in pg.inner_text('#tabs'), 'EN switch')
    check(not reqs, 'network requests: %s' % reqs); check(not errs, 'page errors: %s' % errs)
    b.close()
print('FAIL' if fails else 'PASS', fails); sys.exit(1 if fails else 0)
