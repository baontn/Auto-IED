"""Screenshots of Machine Demand and SQL Data from SYNTHETIC demo data (no company data).
Usage: python3 tests/machine-demand/shots.py OUTDIR   (CHROMIUM=<path> optional)"""
import os, sys, random, tempfile, datetime
from playwright.sync_api import sync_playwright
root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
out = sys.argv[1] if len(sys.argv) > 1 else '.'; os.makedirs(out, exist_ok=True)
random.seed(7); d = tempfile.mkdtemp()
MACH = [('1NLS', 'Single needle lockstitch', 'S'), ('2NFS', 'Two needle flatlock', 'F'), ('3OL', 'Overlock 3 thread', 'O'), ('BTK', 'Bartack', 'B')]
styles = ['DEMO-A1', 'DEMO-B2 48HC', 'DEMO-C3', 'DEMO-D4', 'DEMO-E5']
ops = {s: [(31 + i * 3, round(random.uniform(8, 40), 1), random.choice(MACH)) for i in range(random.randint(8, 12))] for s in styles}
plan = [('Demo Brand 1', 'PU1', 'A1', styles[0]), ('Demo Brand 1', 'PU1', 'A2', styles[1]), ('Demo Brand 2', 'PU2', 'B1', styles[2]), ('Demo Brand 2', 'PU2', 'B2', styles[3]), ('Demo Brand 1', 'PU3', 'C1', styles[4])]
start = datetime.date(2026, 12, 7); rows = ["Unit,Line,Customer,Plan_Date,Plan_Qty,StyleNo,OperationNo,OperationName,BaseSAM,MachineCode,CM,Machine,DataSource"]
for k in range(24):
    dt = start + datetime.timedelta(days=k)
    if dt.weekday() == 6: continue
    for cu, u, l, st in plan:
        q = random.choice([300, 360, 420, 480, 540])
        for (o, sam, (code, name, cm)) in ops[st]:
            rows.append('%s,%s,%s,%s,%d,%s,%d,Op %d,%s,%s,%s,%s,DB3' % (u, l, cu, dt, q, st, o, o, sam, code, cm, name))
dc = os.path.join(d, 'DataConso_demo.csv'); open(dc, 'w').write('\n'.join(rows) + '\n')
sam = os.path.join(d, 'sam_demo.csv'); open(sam, 'w').write("StyleNo,IEDDate,OperationNo,OperationName,BaseSAM,Machine\n" + '\n'.join(
    '%s,2026-11-01,%d,Op %d,%s,%s' % (s, o, o, sm, m[1]) for s in styles for (o, sm, m) in ops[s]) + '\n')
pl = os.path.join(d, 'plan_demo.csv'); open(pl, 'w').write("Line,Style No,Date\n" + '\n'.join('%s,%s,%s' % (l, st, start + datetime.timedelta(days=k)) for cu, u, l, st in plan + [('x', 'PU4', 'D1', 'DEMO-NOSAM')] for k in range(10)) + '\n')
import openpyxl
wb = openpyxl.Workbook(); wb.active.title = 'Read Me'; wb.active.append(['Demo workbook (synthetic)'])
o = wb.create_sheet('Data Conso'); o.append(['StyleNo', 'OperationNo', 'OperationName', 'BaseSAM', 'MachineCode', 'CM', 'Machine', 'DataSource'])
for st in styles:
    for (op, sm, (code, name, cm)) in ops[st]: o.append([st, str(op), 'Op %d' % op, sm, code, cm, name, 'DB3'])
pw = wb.create_sheet('Plan'); pw.append(['Unit', 'Line', 'cust_name_short', 'Plan_Date', 'Style_Code', 'Plan_Qty'])
for k in range(24):
    dt = start + datetime.timedelta(days=k)
    if dt.weekday() == 6: continue
    for cu, u, l, st in plan: pw.append([u, l, cu, datetime.datetime(dt.year, dt.month, dt.day), st, random.choice([300, 360, 420, 480, 540])])
two = os.path.join(d, 'DataConso_demo.xlsx'); wb.save(two)
with sync_playwright() as p:
    kw = {'executable_path': os.environ['CHROMIUM']} if os.environ.get('CHROMIUM') else {}
    b = p.chromium.launch(**kw)
    pg = b.new_page(viewport={'width': 1360, 'height': 640}); pg.goto('file://' + os.path.join(root, 'machine-demand', 'MachineDemand.html'))
    pg.set_input_files('#fData', two); pg.wait_for_selector('#bLoad'); pg.wait_for_timeout(300); pg.screenshot(path=os.path.join(out, 'md-load.png'))
    for scheme in ('light', 'dark'):
        pg = b.new_page(viewport={'width': 1360, 'height': 900}, color_scheme=scheme)
        pg.goto('file://' + os.path.join(root, 'machine-demand', 'MachineDemand.html')); pg.set_input_files('#fData', dc); pg.click('#bLoad'); pg.wait_for_timeout(500)
        pg.fill('#iOff', '5'); pg.click('#chCodes .chip[data-v="1NLS"]'); pg.click('#chCodes .chip[data-v="3OL"]'); pg.wait_for_timeout(300)
        pg.screenshot(path=os.path.join(out, 'md-day-%s.png' % scheme))
        if scheme == 'light':
            pg.click('[data-tab=week]'); pg.wait_for_timeout(200); pg.screenshot(path=os.path.join(out, 'md-week.png'))
            pg.click('[data-tab=detail]'); pg.wait_for_timeout(200); pg.hover('#view td.sk1[data-tip]'); pg.wait_for_timeout(200); pg.screenshot(path=os.path.join(out, 'md-detail.png'))
        if scheme == 'light':
            pg.click('[data-mode=hc]'); pg.click('[data-tab=day]'); pg.mouse.move(2, 2); pg.wait_for_timeout(300); pg.screenshot(path=os.path.join(out, 'md-hc.png'))
        pg2 = b.new_page(viewport={'width': 1360, 'height': 800}, color_scheme=scheme)
        pg2.goto('file://' + os.path.join(root, 'sql-data', 'SqlData.html')); pg2.set_input_files('#fSam', sam); pg2.set_input_files('#fPlan', pl); pg2.wait_for_timeout(500)
        pg2.click('[data-tab=check]'); pg2.wait_for_timeout(200); pg2.screenshot(path=os.path.join(out, 'sd-check-%s.png' % scheme))
    b.close()
print('ok', out)
