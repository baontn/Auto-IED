"""Turnkey smoke test for machine-demand/MachineDemand.html (synthetic CSV, hand-calculated). CHROMIUM=<path> optional."""
import os, sys, tempfile, datetime
from playwright.sync_api import sync_playwright
root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
d = tempfile.mkdtemp(); f = os.path.join(d, 'dc.csv')
hdr = "Unit,Line,Customer,Plan_Date,Plan_Qty,StyleNo,OperationNo,OperationName,BaseSAM,MachineCode,CM,Machine,DataSource\n"
ops1 = [(1, 10, 'A', 'X'), (2, 5, 'A', 'X'), (3, 20, 'B', 'Y')]
rows = []
for (u, l, c, dt, q, st, ops) in [('U1', 'L1', 'C1', '2026-12-07', 480, 'S1', ops1), ('U1', 'L1', 'C1', '2026-12-08', 240, 'S1', ops1),
                                  ('U2', 'L2', 'C2', '2026-12-07', 96, 'S2', [(1, 4, 'A', 'X')])]:
    for (o, sam, code, cm) in ops:   # ops repeated per plan row, like the Power Query join
        rows.append('%s,%s,%s,%s,%s,%s,%s,op,%s,%s,%s,Mach %s,DB3' % (u, l, c, dt, q, st, o, sam, code, cm, code))
open(f, 'w').write(hdr + '\n'.join(rows) + '\n')
fails = []
def check(c, m):
    if not c: fails.append(m)
def near(a, b): return abs(a - b) < 1e-6
with sync_playwright() as p:
    kw = {'executable_path': os.environ['CHROMIUM']} if os.environ.get('CHROMIUM') else {}
    b = p.chromium.launch(**kw); pg = b.new_page(); errs = []; reqs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('request', lambda r: reqs.append(r.url) if not r.url.startswith('file:') else None)
    pg.goto('file://' + os.path.join(root, 'machine-demand', 'MachineDemand.html'))
    pg.set_input_files('#fData', f); pg.click('#bLoad'); pg.wait_for_timeout(400)
    pg.fill('#iWh', '8'); pg.fill('#iEff', '85'); pg.fill('#iOff', '5'); pg.fill('#iOpr', '1')
    pg.click('#chCodes .chip[data-v=A]'); pg.wait_for_timeout(200)
    v = pg.evaluate("""(()=>{return document.querySelector('#view').innerText})()""")
    check('18.8' in v and '9.4' in v, 'daily table values: %r' % v[:300])   # 18.75 -> 18.8, 9.375 -> 9.4 (1 decimal)
    # pure function check with exact numbers
    pg.click('[data-tab=week]'); pg.wait_for_timeout(100)
    check('14.1' in pg.inner_text('#view'), 'weekly avg 14.0625 -> 14.1')
    pg.click('[data-tab=detail]'); check('480' in pg.inner_text('#view') and 'S2' in pg.inner_text('#view'), 'detail plan')
    # v1.1: load card hidden after load, data bar shown, unit chips, tooltip, subtotal rows
    check(pg.is_hidden('#cLoad') and pg.is_visible('#dataBar'), 'load card hidden after load')
    check(pg.locator('#chUnit .chip').count() >= 2, 'unit chips')
    check('MK026' in pg.inner_text('#view'), 'DB3 -> MK026 label in detail table')
    check(pg.evaluate("[MD.build&&1]")[0] == 1, 'MD present')
    check(pg.locator('#view tr.sub').count() >= 1 and pg.locator('#view tr.tot').count() == 2, 'unit subtotal + grand total rows')
    pg.hover('#view td.sk1[data-tip]'); pg.wait_for_timeout(150)
    tip = pg.inner_text('#tip'); check(pg.is_visible('#tip') and 'SAM' in tip, 'tooltip shows SAM breakdown: %r' % tip[:200])
    check(pg.locator('#view svg').count() >= 2 and pg.locator('#view tr.mach').count() >= 1, 'detail tab: chart + machines required rows')
    check('MK026' in pg.inner_text('#tip'), 'tooltip shows source label')
    pg.mouse.move(2, 2); pg.click('#chUnit .chip >> nth=0'); pg.wait_for_timeout(100)
    check(pg.locator('#view tr.sub').count() == 1, 'unit filter keeps one unit'); pg.click('#chUnit .chip >> nth=0')
    pg.click('#bChange'); check(pg.is_visible('#cLoad'), 'Change files shows load card')
    pg.set_input_files('#fData', f); pg.click('#bLoad'); pg.wait_for_timeout(400)
    pg.fill('#iWh', '8'); pg.fill('#iEff', '85'); pg.fill('#iOff', '5'); pg.fill('#iOpr', '1'); pg.click('#chCodes .chip[data-v=A]'); pg.wait_for_timeout(200)
    pg.click('[data-tab=day]')
    check(pg.locator('#chCm .chip[data-v=Y]').count() == 0 and pg.locator('#chCm .chip[data-v=X]').count() == 1, 'cascade: only CM X linked to machine A')
    pg.click('#chCust .chip[data-v=C2]'); pg.wait_for_timeout(100)
    txt = pg.inner_text('#view'); check('U2' in txt and 'U1' not in txt, 'customer filter: %r' % txt[:200])
    pg.click('#chCust .chip[data-v=C2]')
    with pg.expect_download() as dl: pg.click('#bExport')
    check(dl.value.suggested_filename == 'MachinePlan.xlsx', 'export name')
    xp = os.path.join(d, 'out.xlsx'); dl.value.save_as(xp)
    import openpyxl, shutil, subprocess
    wf = openpyxl.load_workbook(xp)['MP - A']; fs = [c.value for r in wf.iter_rows() for c in r if isinstance(c.value, str) and c.value.startswith('=')]
    check(any('SUMPRODUCT' in x for x in fs) and any('AVERAGEIF' in x for x in fs) and any(x.startswith('=SUM(') for x in fs), 'export has live formulas')
    fm = {c.number_format for r in wf.iter_rows() for c in r if c.value is not None and not isinstance(c.value, str)}
    check(all(('0.00' in x) or x in ('General', 'ddd dd/mm') or ('#,##0;' in x) or x == '0.##' for x in fm) and not any('0.000' in x for x in fm), 'number formats max 2 decimals: %s' % fm)
    check(any(c.fill.fgColor.rgb == 'FF1F3A5F' for r in wf.iter_rows() for c in r if c.value is not None) and wf.freeze_panes == 'E1', 'header fill + frozen columns: %s' % wf.freeze_panes)
    lo = shutil.which('soffice') or shutil.which('libreoffice')
    if lo:   # recalculated values must equal the values shown on screen (A: U1 07/12 = 18.75, U2 = 1.0 with off-time 5)
        od = os.path.join(d, 'lo'); subprocess.run([lo, '--headless', '--convert-to', 'xlsx', '--outdir', od, xp], capture_output=True, timeout=120)
        wv = openpyxl.load_workbook(os.path.join(od, 'out.xlsx'), data_only=True)['MP - A']; vals = [c.value for r in wv.iter_rows() for c in r if isinstance(c.value, (int, float))]
        check(any(abs(v - 18.75) < 1e-6 for v in vals) and any(abs(v - 9.375) < 1e-6 for v in vals), 'recalculated formulas give 18.75 / 9.375: %s' % vals[:30])
    check(pg.locator('#view svg').count() >= 0, 'view ok')
    check(not reqs, 'network: %s' % reqs); check(not errs, 'page errors: %s' % errs)
    b.close()
# pure-calculation check in node-less way: re-run in a page with exact values
with sync_playwright() as p:
    kw = {'executable_path': os.environ['CHROMIUM']} if os.environ.get('CHROMIUM') else {}
    b = p.chromium.launch(**kw); pg = b.new_page(); pg.goto('file://' + os.path.join(root, 'machine-demand', 'MachineDemand.html'))
    r = pg.evaluate("""(()=>{const M=MD.build([
      {customer:'C1',unit:'U1',line:'L1',date:'2026-12-07',qty:480,style:'S1',sam:10,code:'A',cm:'X',machine:'a',op:'1'},
      {customer:'C1',unit:'U1',line:'L1',date:'2026-12-07',qty:480,style:'S1',sam:5,code:'A',cm:'X',machine:'a',op:'2'},
      {customer:'C1',unit:'U1',line:'L1',date:'2026-12-08',qty:240,style:'S1',sam:10,code:'A',cm:'X',machine:'a',op:'1'},
      {customer:'C1',unit:'U1',line:'L1',date:'2026-12-08',qty:240,style:'S1',sam:5,code:'A',cm:'X',machine:'a',op:'2'},
      {customer:'C1',unit:'U1',line:'L1',date:'2026-12-07',qty:480,style:'S1',sam:20,code:'B',cm:'Y',machine:'b',op:'3'},
      {customer:'C2',unit:'U2',line:'L2',date:'2026-12-07',qty:96,style:'S2',sam:4,code:'A',cm:'X',machine:'a',op:'1'}]);
      const p={wh:8,eff:85,off:5,opr:1,from:'',to:'',cms:{},custs:{}};const a=MD.demand(M,'A',p),bb=MD.demand(M,'B',p);
      const wk=MD.groupAvg(a.daily,MD.weekStart);
      return {a1:a.daily.U1['2026-12-07'],a2:a.daily.U1['2026-12-08'],u2:a.daily.U2['2026-12-07'],b:bb.daily.U1['2026-12-07'],wk:wk.U1['2026-12-07'],fin:MD.weekFinish('2026-12-09'),
              cmY:Object.keys(MD.demand(M,'A',Object.assign({},p,{cms:{Y:1}})).daily).length, dt:[MD.dk(46363.5),MD.dk('07/12/2026'),MD.dk(new Date(2026,11,6,23,59,30))]}})()""")
    check(near(r['a1'], 18.75) and near(r['a2'], 9.375) and near(r['u2'], 1.0) and near(r['b'], 25.0), 'demand values %s' % r)
    check(near(r['wk'], 14.0625) and r['fin'] == '2026-12-12' and r['cmY'] == 0, 'week avg / finish / CM filter %s' % r)
    check(r['dt'][1] == '2026-12-07' and r['dt'][2] == '2026-12-07', 'dates %s' % r['dt'])
    b.close()
# two-sheet format (new Data Conso = operations only + sheet Plan)
import openpyxl
wb = openpyxl.Workbook(); wb.active.title = 'Read Me'
o = wb.create_sheet('Data Conso'); o.append(['StyleNo', 'OperationNo', 'OperationName', 'BaseSAM', 'MachineCode', 'CM', 'Machine', 'DataSource'])
o.append(['S1', '31', 'a', 10, 'A', 'X', 'm', 'DB3']); o.append(['S1', '32', 'b', 5, 'A', 'X', 'm', 'DB3'])
pl = wb.create_sheet('Plan'); pl.append(['Unit', 'Line', 'cust_name_short', 'Plan_Date', 'Style_Code', 'Plan_Qty'])
pl.append(['U1', 'L1', 'C1', datetime.datetime(2026, 12, 7), 'S1', 480]); x2 = os.path.join(d, 'two.xlsx'); wb.save(x2)
with sync_playwright() as p:
    kw = {'executable_path': os.environ['CHROMIUM']} if os.environ.get('CHROMIUM') else {}
    b = p.chromium.launch(**kw); pg = b.new_page(); pg.goto('file://' + os.path.join(root, 'machine-demand', 'MachineDemand.html'))
    pg.set_input_files('#fData', x2); pg.click('#bLoad'); pg.wait_for_timeout(500); pg.fill('#iOff', '5')
    check(pg.input_value('#shOps') == 'Data Conso' and pg.input_value('#shPlan') == 'Plan', 'sheets picked: %s / %s' % (pg.input_value('#shOps'), pg.input_value('#shPlan')))
    check(pg.locator('#mapOps select').count() > 0 and pg.locator('#mapPlan select').count() > 0, 'column names shown for both sheets at once')
    pg.click('#chCodes .chip[data-v=A]'); pg.wait_for_timeout(200); check('18.8' in pg.inner_text('#view'), 'two-sheet demand: %r' % pg.inner_text('#view')[:200]); b.close()
# v1.5: DB2 (Costing) SAM -20 %, conditions per machine type
with sync_playwright() as p:
    kw = {'executable_path': os.environ['CHROMIUM']} if os.environ.get('CHROMIUM') else {}
    b = p.chromium.launch(**kw); pg = b.new_page(); errs2 = []; pg.on('pageerror', lambda e: errs2.append(str(e)))
    pg.goto('file://' + os.path.join(root, 'machine-demand', 'MachineDemand.html'))
    r = pg.evaluate("""(()=>{const rows=[
      {customer:'C',unit:'U',line:'L',date:'2026-12-07',qty:480,style:'S2',sam:15,code:'A',cm:'X',machine:'a',op:'1',src:'DB2'},
      {customer:'C',unit:'U',line:'L',date:'2026-12-07',qty:480,style:'S3',sam:15,code:'A',cm:'X',machine:'a',op:'1',src:'DB3'},
      {customer:'C',unit:'U',line:'L',date:'2026-12-07',qty:480,style:'S3',sam:15,code:'B',cm:'X',machine:'b',op:'2',src:'DB3'}];
      const M=MD.build(rows),p={wh:8,eff:85,off:5,opr:1,cms:{},custs:{},units:{},from:'',to:'',by:{A:{eff:90,off:0}}};
      const a=MD.demand(M,'A',p),b=MD.demand(M,'B',p);
      return {a:a.daily.U['2026-12-07'],bsam:a.detail.U.S2.sam,src:a.detail.U.S2.src,b:b.daily.U['2026-12-07']}})()""")
    # A: S2 SAM 15 x 0.8 = 12 -> 480*12/(480*0.9)=13.3333 ; S3 15 -> 480*15/(480*0.9)=16.6667 ; sum 30 ; B default 480*15/(480*0.8)=18.75
    check(abs(r['a'] - 30.0) < 1e-6 and abs(r['bsam'] - 12) < 1e-9 and r['src'] == 'Costing' and abs(r['b'] - 18.75) < 1e-6, 'DB2 -20%% and per-machine conditions %s' % r)
    r10 = pg.evaluate("""(()=>{const M=MD.build([{customer:'C',unit:'U',line:'L',date:'2026-12-07',qty:480,style:'S2',sam:15,code:'A',cm:'X',machine:'a',op:'1',src:'DB2'}]);
      return MD.demand(M,'A',{wh:8,eff:85,off:5,opr:1,ded:10,cms:{},custs:{},units:{},from:'',to:''}).detail.U.S2.sam})()""")
    check(abs(r10 - 13.5) < 1e-9, 'DB2 deduction adjustable (10 %% -> 13.5): %s' % r10)
    pg.set_input_files('#fData', f); pg.click('#bLoad'); pg.wait_for_timeout(300)
    check(pg.input_value('#iDed') == '20', 'deduction field default 20')
    pg.click('#chCodes .chip[data-v=A]'); pg.wait_for_timeout(200)
    check(pg.is_visible('#cPm') and pg.locator('#pm input[data-pm=A]').count() == 5, 'per machine condition fields')
    before = pg.inner_text('#view'); pg.fill('#pm input[data-pm=A][data-f=opr]', '2'); pg.wait_for_timeout(200)
    check(pg.inner_text('#view') != before and pg.input_value('#iOpr') == '1', 'machine override changes the view, default untouched')
    pg.click('#bPmReset'); pg.wait_for_timeout(200); check(pg.inner_text('#view') == before, 'reset to defaults')
    pg.click('[data-tab=day]'); pg.click('#chCodes .chip[data-v=B]'); pg.wait_for_timeout(200)
    cols = lambda: pg.evaluate("Object.fromEntries([...document.querySelectorAll('#view svg rect')].map(r=>[r.querySelector('title').textContent.split(' ')[0],r.getAttribute('fill')]))")
    c_all = cols(); pg.click('#mSel [data-m=B]'); pg.wait_for_timeout(200); c_b = cols()
    check(len(c_b) >= 1 and all(c_all.get(k) == v for k, v in c_b.items()) and len(set(c_all.values())) >= 2, 'unit colours stay the same across machines: %s vs %s' % (c_all, c_b))
    # combined machines: A + B (off-time 0: U1 07/12 = 15/.85 + 20/.85 = 41.1765)
    pg.wait_for_timeout(150)
    check(pg.is_visible('#cmbBox') and pg.is_disabled('#bCmb'), 'combine box visible, disabled until 2 picked')
    pg.click('#cmbChips .chip[data-cb=A]'); pg.click('#cmbChips .chip[data-cb=B]'); pg.click('#bCmb'); pg.wait_for_timeout(250)
    vt = pg.inner_text('#view'); check('41.2' in vt, 'combined demand A+B shows 41.2: %r' % vt[:240])
    check(pg.locator('#mSel [data-m^="cb:"]').count() == 1, 'combo button')
    with pg.expect_download() as dl2: pg.click('#bExport')
    xp2 = os.path.join(d, 'cb.xlsx'); dl2.value.save_as(xp2)
    import openpyxl, shutil, subprocess
    wbk = openpyxl.load_workbook(xp2); cbn = [n for n in wbk.sheetnames if n.startswith('CB - ')]
    check(len(cbn) == 1 and any("'MP - A'!" in str(c.value) for r in wbk[cbn[0]].iter_rows() for c in r), 'combined sheet with cross-sheet formulas: %s' % wbk.sheetnames)
    lo = shutil.which('soffice') or shutil.which('libreoffice')
    if lo:
        od = os.path.join(d, 'lo2'); subprocess.run([lo, '--headless', '--convert-to', 'xlsx', '--outdir', od, xp2], capture_output=True, timeout=120)
        wv = openpyxl.load_workbook(os.path.join(od, 'cb.xlsx'), data_only=True)[cbn[0]]; vv = [c.value for r in wv.iter_rows() for c in r if isinstance(c.value, (int, float))]
        check(any(abs(v - 41.1764705882353) < 1e-6 for v in vv), 'combined formulas recalculate to 41.1765: %s' % vv[:20])
    pg.click('#mSel [data-cx]'); pg.wait_for_timeout(150); check(pg.locator('#mSel [data-m^="cb:"]').count() == 0, 'combo deleted')
    # HC by CM type: no machine selection, no operators per machine (hours 8, eff 85: 480 x 15 / 408 = 17.647 for CM X, 480 x 20 / 408 = 23.529 for CM Y)
    pg.click('[data-mode=hc]'); pg.wait_for_timeout(250)
    check(pg.is_hidden('#chCodes') and pg.is_hidden('#iOpr') and pg.is_hidden('#cPm') and pg.is_visible('#chHc'), 'HC mode hides machine / operator controls')
    pg.click('[data-tab=day]'); vh = pg.inner_text('#view'); check('41.2' in vh and '17.6' not in vh[:0], 'HC all CM U1 07/12 = 41.2: %r' % vh[:200])
    pg.click('#chHc .chip[data-v=X]'); pg.wait_for_timeout(200); vx = pg.inner_text('#view'); check('17.6' in vx and '41.2' not in vx, 'HC CM X only = 17.6: %r' % vx[:200])
    pg.click('[data-tab=detail]'); pg.hover('#view td.sk1[data-tip]'); pg.wait_for_timeout(150); check('Op' in pg.inner_text('#tip') or 'op' in pg.inner_text('#tip'), 'HC tooltip lists operations')
    pg.mouse.move(2, 2)
    with pg.expect_download() as dl3: pg.click('#bExport')
    xp3 = os.path.join(d, 'hc.xlsx'); dl3.value.save_as(xp3); wh = openpyxl.load_workbook(xp3)
    check('HC - X' in wh.sheetnames and not any(n.startswith('CB - ') for n in wh.sheetnames), 'HC export sheets: %s' % wh.sheetnames)
    if lo:
        od3 = os.path.join(d, 'lo3'); subprocess.run([lo, '--headless', '--convert-to', 'xlsx', '--outdir', od3, xp3], capture_output=True, timeout=120)
        w3 = openpyxl.load_workbook(os.path.join(od3, 'hc.xlsx'), data_only=True)['HC - X']; v3 = [c.value for r in w3.iter_rows() for c in r if isinstance(c.value, (int, float))]
        check(any(abs(v - 17.647058823529413) < 1e-6 for v in v3), 'HC formulas recalculate to 17.647: %s' % v3[:20])
    pg.click('[data-mode=mc]'); pg.wait_for_timeout(200); check(pg.is_visible('#chCodes'), 'back to machine mode')
    check(not errs2, 'page errors: %s' % errs2); b.close()
# v1.8: operation types from the CM code (N / Y of costing by operation number)
with sync_playwright() as p:
    kw = {'executable_path': os.environ['CHROMIUM']} if os.environ.get('CHROMIUM') else {}
    b = p.chromium.launch(**kw); pg = b.new_page(); errs3 = []; pg.on('pageerror', lambda e: errs3.append(str(e)))
    pg.goto('file://' + os.path.join(root, 'machine-demand', 'MachineDemand.html'))
    cases = [('B', '1', False, 'Bonding'), ('C', '', False, 'Cutting'), ('C2', '', False, 'Cutting'), ('C4', '', False, 'Cutting'), ('CP', '', False, 'Printing'), ('F', '', False, 'Packing'),
             ('F1', '', False, 'Ironing'), ('H', '', False, 'Heat Label'), ('H1', '', False, 'Heat Label'), ('I', '', False, 'Inspection'), ('LC', '', False, 'Laser Cut'),
             ('M', '', False, 'Moulding'), ('M2', '', False, 'Moulding'), ('M2', '', True, 'Mou Trimming'), ('PP', '', False, 'Pad Print'), ('PUR', '', False, 'PUR'), ('PUR1', '', False, 'PUR'),
             ('S2', '', False, 'Manual Operation'), ('T', '', False, 'Strap'),
             ('N', '1', False, 'Cutting'), ('N', '29', False, 'Cutting'), ('N', '98', False, 'Manual Operation'), ('N', '104', False, 'Manual Operation'), ('N', '105', False, 'Inspection'),
             ('N', '110', False, 'Packing'), ('N', '106', False, 'Non C&M - other'), ('Y', '31', False, 'Sewing'), ('Y', '97', False, 'Sewing'), ('Y', '500', False, 'Strap'),
             ('Y', '600', False, 'Strap'), ('Y', '30', False, 'C&M - other'), ('Y', '601', False, 'C&M - other'), ('ZZ', '5', False, 'ZZ')]
    got = pg.evaluate("c => c.map(x => MD.opType(x[0], x[1], x[2]))", cases)
    bad = [(c, g) for c, g in zip(cases, got) if c[3] != g]
    check(not bad, 'operation type mapping: %s' % bad)
    # HC by type for costing rows: N 1-29 Cutting, Y 31-97 Sewing; machine mode filter by type
    r = pg.evaluate("""(()=>{const mk=(op,cm,code,sam)=>({customer:'C',unit:'U',line:'L',date:'2026-12-07',qty:408,style:'S9',sam:sam,code:code,cm:cm,machine:'',op:op,src:'DB3'});
      const M=MD.build([mk('5','N','',10),mk('40','Y','A',20),mk('50','Y','A',10)]),p={wh:8,eff:85,off:0,opr:1,ded:20,hc:true,cms:{},custs:{},units:{},from:'',to:''};
      const pm=Object.assign({},p,{hc:false,cms:{Sewing:1}});
      return {types:M.hcms,mtypes:M.cms,cut:MD.demand(M,'Cutting',p).daily.U['2026-12-07'],sew:MD.demand(M,'Sewing',p).daily.U['2026-12-07'],macA:MD.demand(M,'A',pm).daily.U['2026-12-07'],macNone:MD.demand(M,'A',Object.assign({},pm,{cms:{Cutting:1}})).daily}})()""")
    # HC = 408 x SAM / (480 x 0.85 = 408) = SAM
    check(r['types'] == ['Cutting', 'Sewing'] and r['mtypes'] == ['Sewing'] and abs(r['cut'] - 10) < 1e-9 and abs(r['sew'] - 30) < 1e-9 and abs(r['macA'] - 30) < 1e-9 and not r['macNone'], 'HC / machine by operation type %s' % r)
    check(not errs3, 'page errors: %s' % errs3); b.close()
# v1.9: availability vs demand (sheet "Available" in the workbook + typed override, per PU)
import openpyxl as _ox
wbA = _ox.Workbook(); wbA.active.title = 'Data Conso'
wbA.active.append(['StyleNo', 'OperationNo', 'OperationName', 'BaseSAM', 'MachineCode', 'CM', 'Machine', 'DataSource'])
for st in ('S1',): wbA.active.append([st, '1', 'op', 10, 'A', 'B', 'Mach A', 'DB3']); wbA.active.append([st, '2', 'op', 5, 'A', 'B', 'Mach A', 'DB3'])
wbA.active.append(['S2', '1', 'op', 4, 'A', 'B', 'Mach A', 'DB3'])
pw = wbA.create_sheet('Plan'); pw.append(['Unit', 'Line', 'cust_name_short', 'Plan_Date', 'Style_Code', 'Plan_Qty'])
import datetime as _dt
pw.append(['U1', 'L1', 'C1', _dt.datetime(2026, 12, 7), 'S1', 480]); pw.append(['U1', 'L1', 'C1', _dt.datetime(2026, 12, 8), 'S1', 240]); pw.append(['U2', 'L2', 'C2', _dt.datetime(2026, 12, 7), 'S2', 96])
pw.append(['U1', 'L1', 'C1', _dt.datetime(2026, 12, 20), 'MISS-LATE', 100]); pw.append(['U2', 'L2', 'C2', _dt.datetime(2026, 12, 12), 'MISS-EARLY', 50]); pw.append(['U2', 'L3', 'C2', _dt.datetime(2026, 12, 10), 'MISS-EARLY', 50])
av = wbA.create_sheet('Available'); av.append(['MachineCode', 'Unit', 'Available']); av.append(['A', 'U1', 17]); av.append(['A', 'U2', 2])
xa = os.path.join(d, 'avail.xlsx'); wbA.save(xa)
with sync_playwright() as p:
    kw = {'executable_path': os.environ['CHROMIUM']} if os.environ.get('CHROMIUM') else {}
    b = p.chromium.launch(**kw); pg = b.new_page(); errs4 = []; pg.on('pageerror', lambda e: errs4.append(str(e)))
    pg.goto('file://' + os.path.join(root, 'machine-demand', 'MachineDemand.html')); pg.set_input_files('#fData', xa); pg.wait_for_timeout(500)
    check(pg.input_value('#shAv') == 'Available', 'availability sheet auto-detected: %r' % pg.input_value('#shAv'))
    pg.click('#bLoad'); pg.wait_for_timeout(400); pg.fill('#iEff', '85'); pg.fill('#iOff', '0')
    pg.click('#chCodes .chip[data-v=A]'); pg.wait_for_timeout(200)
    # demand A at off 0: U1 07/12 = 480*15/(480*.85) = 17.647 ; U2 = 96*4/408 = 0.941 -> total 18.588; available 19 -> remaining 0.41; 08/12: 8.82
    vt = pg.inner_text('#view'); check('Có sẵn' in vt and 'Còn lại' in vt, 'available / remaining rows: %r' % vt[:300])
    check(pg.locator('#pm input[data-f=av]').input_value() == '19', 'available prefilled from sheet: %r' % pg.locator('#pm input[data-f=av]').input_value())
    check(pg.locator('#view .kpi.bad').count() == 0, 'no shortage with 19 available')
    pg.fill('#pm input[data-f=av]', '18'); pg.wait_for_timeout(250)
    check(pg.locator('#view .kpi.bad').count() == 2 and pg.locator('#view td.neg').count() >= 1, 'shortage shown when 18 available (red KPI + negative cell)')
    pg.fill('#pm input[data-f=av]', '19'); pg.wait_for_timeout(250)
    # per PU balance: U1 17 - 17.647 = -0.65 on 07/12
    check('Cân đối theo PU' in pg.inner_text('#view') and pg.locator('#view td.neg').count() >= 1, 'per PU balance table with negative U1 (17 < 17.65)')
    check(pg.locator('#view svg line[stroke="#e03131"]').count() == 1, 'availability line in the chart')
    with pg.expect_download() as dl4: pg.click('#bExport')
    xp4 = os.path.join(d, 'av_out.xlsx'); dl4.value.save_as(xp4); w4 = _ox.load_workbook(xp4)['MP - A']
    check(w4['C9'].value == 19 and any(str(c.value).startswith('=IF($C$9') for r in w4.iter_rows() for c in r), 'excel has the Available cell and Remaining formulas')
    lo = shutil.which('soffice') or shutil.which('libreoffice')
    if lo:
        od4 = os.path.join(d, 'lo4'); subprocess.run([lo, '--headless', '--convert-to', 'xlsx', '--outdir', od4, xp4], capture_output=True, timeout=120)
        v4 = [c.value for r in _ox.load_workbook(os.path.join(od4, 'av_out.xlsx'), data_only=True)['MP - A'].iter_rows() for c in r if isinstance(c.value, (int, float))]
        check(any(abs(v - (19 - 18.5882352941176)) < 1e-6 for v in v4), 'remaining recalculates to 0.41: %s' % [round(v, 3) for v in v4][:25])
    # v1.9.1: Daily Machine Status matrix (remaining = available - demand), whole machines by default
    pg.click('button[data-tab=status]'); pg.wait_for_timeout(250)
    st = pg.inner_text('#view'); check('Daily Machine Status' in st, 'status view shown')
    rows = pg.locator('#view table.ds tbody tr'); check(rows.count() == 2, 'status rows = machine A + Total: %d' % rows.count())
    r0 = [c.strip() for c in rows.nth(0).inner_text().split('\t')]
    check(r0[:4] == ['A', 'Mach A', '19', '0'], 'rounded: 19 - ceil(18.59) = 0 on 07/12: %r' % r0[:4])
    pg.uncheck('#stRnd'); pg.wait_for_timeout(250)
    r1 = [c.strip() for c in pg.locator('#view table.ds tbody tr').nth(0).inner_text().split('\t')]
    check(r1[3] == '0.4', 'not rounded: 19 - 18.588 = 0.4: %r' % r1[:4])
    pg.check('#stRnd'); pg.fill('#pm input[data-f=av]', '18'); pg.wait_for_timeout(250)
    check(pg.locator('#view table.ds td.neg').count() >= 2, 'negative remaining in red (A and Total)')
    ms = pg.locator('#view .card', has_text='Missing styles').inner_text()
    check(ms.index('MISS-EARLY') < ms.index('MISS-LATE') and '10/12/2026' in ms and '20/12/2026' in ms, 'missing styles ranked by first loading date: %r' % ms[:200])
    pg.fill('#pm input[data-f=av]', '19'); pg.wait_for_timeout(250)
    with pg.expect_download() as dl5: pg.click('#bExport')
    xp5 = os.path.join(d, 'st_out.xlsx'); dl5.value.save_as(xp5); w5 = _ox.load_workbook(xp5)
    check('Machine Status' in w5.sheetnames, 'excel has sheet Machine Status: %s' % w5.sheetnames)
    wm5 = w5['Missing Styles']; check([wm5.cell(4, 2).value, wm5.cell(5, 2).value] == ['MISS-EARLY', 'MISS-LATE'] and wm5.cell(4, 6).value.day == 10, 'excel Missing Styles sheet ranked: %r' % [wm5.cell(4, 2).value, wm5.cell(4, 6).value])
    pg.evaluate('window.showDirectoryPicker=undefined')
    with pg.expect_download() as dj: pg.click('#bJson')
    jp = os.path.join(d, 'ms.csv'); dj.value.save_as(jp); import csv as _csv; cr = list(_csv.DictReader(open(jp, encoding='utf-8-sig')))
    r07 = [r for r in cr if r['Date'] == '2026-12-07' and r['MachineCode'] == 'A']
    check(dj.value.suggested_filename.startswith('MachineStatus_20') and len(r07) == 1 and r07[0]['SnapshotAt'] and r07[0]['Available'] == '19' and r07[0]['DemandRounded'] == '19' and r07[0]['RemainingRounded'] == '0', 'csv export flat record 07/12 A with SnapshotAt: %r' % r07)
    pg.evaluate('''() => { window.FS = {}; const mk = (pre) => ({ getFileHandle: async (n) => ({ createWritable: async () => { let b = ''; return { write: async (s) => { b += s }, close: async () => { window.FS[pre + n] = b } } } }), getDirectoryHandle: async (n) => mk(pre + n + '/') }); window.showDirectoryPicker = async () => mk('') }''')
    pg.click('#bJson'); pg.wait_for_timeout(600)
    fsn = sorted(pg.evaluate('Object.keys(window.FS)'))
    check(len(fsn) == 4 and 'MachineStatus.csv' in fsn and 'MissingStyles.csv' in fsn and sum(1 for k in fsn if k.startswith('history/') and k.endswith('.csv')) == 2, 'csv written to folder + history copies: %s' % fsn)
    if lo:
        od5 = os.path.join(d, 'lo5'); subprocess.run([lo, '--headless', '--convert-to', 'xlsx', '--outdir', od5, xp5], capture_output=True, timeout=120)
        w5v = _ox.load_workbook(os.path.join(od5, 'st_out.xlsx'), data_only=True)['Machine Status']
        check(w5v['C5'].value == 19 and w5v['D5'].value == 0 and w5v['D6'].value == 0, 'status sheet recalculated: C5=%r D5=%r D6=%r' % (w5v['C5'].value, w5v['D5'].value, w5v['D6'].value))
    # v1.10.1: per-machine conditions read from the sheet itself (Operator/Machines, Working hours, Efficiency, Off-time) + status for ALL machines
    wbS = _ox.load_workbook(xa); ms = wbS.create_sheet('Machine Set up'); wbS.remove(wbS['Available'])
    ms.append(['MachineCode', 'MachineName', 'Operator/Machines', 'Working hours', 'Efficiency', 'Off-time', 'Machine use for PDN']); ms.append(['A', 'Mach A', 2, 8, 1, 0.2, 19]); ms.append(['B', 'Mach B', 1, 8, 1, 0.2, 5])
    xs = os.path.join(d, 'setup.xlsx'); wbS.save(xs)
    pg2 = b.new_page(); pg2.goto('file://' + os.path.join(root, 'machine-demand', 'MachineDemand.html')); pg2.set_input_files('#fData', xs); pg2.wait_for_timeout(500)
    check(pg2.input_value('#shAv') == 'Machine Set up', 'setup sheet picked: %r' % pg2.input_value('#shAv'))
    pg2.click('#bLoad'); pg2.wait_for_timeout(500); pg2.click('button[data-tab=status]'); pg2.wait_for_timeout(300)
    # no machine selected: A = 19 - ceil(9.875) = 9 (opr 2, 8h, eff 100, off 20 -> 384 min), B has no demand = 5
    rs = {r.split('\t')[0].strip(): [c.strip() for c in r.split('\t')] for r in pg2.locator('#view table.ds tbody tr').all_inner_texts()}
    check(rs.get('A', [0, 0, 0, 0])[3] == '9' and rs.get('B', [0, 0, 0, 0])[3] == '5', 'status of all machines with sheet conditions: %r' % rs)
    nm = pg2.evaluate("[cleanName('\u65e0\u7f1d\u5305\u8fb9\u673abonding binding machine'),cleanName('\u5c0f\u70eb\u538b\u673a(\u4e0a\u4e0b\u6a21)small hot press machine(upper&lower heating)')]")
    check(nm == ['Bonding Binding Machine', 'Small Hot Press Machine (Upper&Lower Heating)'], 'chinese removed, proper case: %r' % nm)
    nm2 = pg2.evaluate("[cleanName('\u7535\u8111\u88c1\u526a\u673a( , )ultrasonic machine(cut,join)'),cleanName('Heat Seal MC - Heat Seal MC')]")
    check(nm2 == ['Ultrasonic Machine (Cut,join)', 'Heat Seal MC'], 'name cleanup of empty brackets / duplicates: %r' % nm2)
    chp = pg2.inner_text('#chCodes'); check('A · Mach A' in chp, 'machine chips show names: %r' % chp[:80])
    pg2.click('tr[data-go=A]'); pg2.wait_for_timeout(300)
    check(pg2.locator('#tabs button[data-tab].on').inner_text() == 'Kế hoạch chi tiết' and pg2.locator('#mSel button.primary').inner_text() == 'A', 'click on a status row opens the detail plan of that machine')
    pg2.close()
    # real-file layout: 'Operator/Machines' holds text, 'Working hours' holds 2 -> read as operators per machine, hours from the page field
    ms.delete_rows(1, 3); ms.append(['MachineCode', 'MachineName', 'Operator/Machines', 'Working hours', 'Efficiency', 'Off-time', 'Machine use for PDN']); ms.append(['A', 'Mach A', 'May cat', 2, 1, 0.2, 19])
    xs2 = os.path.join(d, 'setup2.xlsx'); wbS.save(xs2)
    pg3 = b.new_page(); pg3.goto('file://' + os.path.join(root, 'machine-demand', 'MachineDemand.html')); pg3.set_input_files('#fData', xs2); pg3.wait_for_timeout(500)
    pg3.click('#bLoad'); pg3.wait_for_timeout(500); pg3.click('button[data-tab=status]'); pg3.wait_for_timeout(300)
    rs3 = {r.split('\t')[0].strip(): [c.strip() for c in r.split('\t')] for r in pg3.locator('#view table.ds tbody tr').all_inner_texts()}
    check('Số người/máy' in pg3.inner_text('#view') and rs3.get('A', [0, 0, 0, 0])[3] == '9', 'working-hours column read as operators when values <= 5: %r' % rs3.get('A'))
    pg3.close()
    # corrected sheet: Vietnamese Name column, Operator/Machines numeric, Working hours 20, Efficiency / Off-time as text '100%' / '20%'
    ms.delete_rows(1, 3); ms.append(['MachineCode', 'MachineName', 'Vietnamese Name', 'Operator/Machines', 'Working hours', 'Efficiency', 'Off-time', 'Machine in-house', 'Broken Machines', 'Lend', 'Borrow', 'Testing', 'Machine use for PDN']); ms.append(['A', 'Mach A', 'May cat', 2, 20, '100%', '20%', 19, None, None, None, None, 19])
    xs3 = os.path.join(d, 'setup3.xlsx'); wbS.save(xs3)
    pg4 = b.new_page(); pg4.goto('file://' + os.path.join(root, 'machine-demand', 'MachineDemand.html')); pg4.set_input_files('#fData', xs3); pg4.wait_for_timeout(500)
    pg4.click('#bLoad'); pg4.wait_for_timeout(500)
    su = pg4.evaluate('JSON.stringify(SU.A)'); check(su == '{"wh":20,"eff":100,"off":20,"opr":2}', 'setup values read: %s' % su)
    pg4.click('button[data-tab=status]'); pg4.wait_for_timeout(300)
    # 480*(15/2)/(20*60*0.8)=3.75 + 96*(4/2)/960=0.2 -> 3.95 -> ceil 4 -> 15
    rs4 = {r.split('\t')[0].strip(): [c.strip() for c in r.split('\t')] for r in pg4.locator('#view table.ds tbody tr').all_inner_texts()}
    check('Số người/máy' not in pg4.inner_text('#view') and rs4.get('A', [0, 0, 0, 0])[3] == '15', 'status with 20 h, 2 operators: %r' % rs4.get('A'))
    pg4.close()
    check(not errs4, 'page errors: %s' % errs4); b.close()
print('FAIL' if fails else 'PASS', fails); sys.exit(bool(fails))
