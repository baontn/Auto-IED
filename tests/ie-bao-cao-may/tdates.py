#!/usr/bin/env python3
"""Plan dates must not shift by a day in Vietnam time (SheetJS gives 23:59:30 of the day before there). Run: python3 tests/ie-bao-cao-may/tdates.py  (needs node + openpyxl)"""
import subprocess, sys, tempfile, pathlib, datetime as dt, openpyxl
R = pathlib.Path(__file__).resolve().parents[2]; T = pathlib.Path(tempfile.mkdtemp())
wb = openpyxl.Workbook(); ws = wb.active; ws.append(['Line', 'GOP', 'Style No', 'Date'])
for d in (2, 3, 4): ws.append(['B03', 'G%d' % d, 'S%d' % d, dt.datetime(2026, 12, d)])
wb.save(T / 'p.xlsx')
js = r"""
const fs=require('fs'),vm=require('vm');const ctx={console};vm.createContext(ctx);
vm.runInContext(fs.readFileSync('%s/vendor/xlsx.full.min.js','utf8'),ctx);
vm.runInContext('var XLSX=XLSX||this.XLSX;',ctx);
vm.runInContext(fs.readFileSync('%s/src/ie-bao-cao-may/prep.js','utf8'),ctx);
vm.runInContext(fs.readFileSync('%s/src/ie-bao-cao-may/logic.js','utf8'),ctx);
const wb=ctx.XLSX.read(fs.readFileSync('%s/p.xlsx'),{type:'buffer',cellDates:true});
const rows=ctx.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1});
console.log(JSON.stringify(rows.slice(1).map(r=>[ctx.dk(r[3]),ctx.dayKey(r[3]),ctx.fmtDate(r[3])])));
""" % (R, R, R, T)
(T / 't.js').write_text(js); bad = 0
for tz in ('UTC', 'Asia/Ho_Chi_Minh', 'America/Los_Angeles', 'Pacific/Auckland'):
    o = subprocess.run(['node', str(T / 't.js')], env={'TZ': tz, 'PATH': '/usr/bin:/bin:/usr/local/bin'}, capture_output=True, text=True)
    want = '[[%d,%d,"02/12/26"],[%d,%d,"03/12/26"],[%d,%d,"04/12/26"]]' % tuple(x for d in (2, 3, 4) for x in (int(dt.datetime(2026, 12, d, tzinfo=dt.timezone.utc).timestamp() * 1000),) * 2)
    ok = o.stdout.strip() == want; bad += not ok; print('PASS' if ok else 'FAIL', tz, o.stdout.strip()[:140], o.stderr[-200:] if not ok else '')
sys.exit(1 if bad else 0)
