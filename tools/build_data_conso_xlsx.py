#!/usr/bin/env python3
"""Build data-conso/DataConso_PowerQuery.xlsx: an Excel workbook with the Power Query queries of
data-conso/pq/*.pq embedded (DataMashup part), the two output tables bound to their queries and the
machine-code lookup table. No company data, no passwords. Usage: python3 tools/build_data_conso_xlsx.py [out.xlsx]
"""
import base64, io, os, re, struct, sys, uuid, zipfile
from xml.sax.saxutils import escape

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PQ = os.path.join(ROOT, 'data-conso', 'pq')
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'data-conso', 'DataConso_PowerQuery.xlsx')

# name -> load target (None = connection only)
QUERIES = ['Settings', 'StyleKey', 'InList', 'EmptyOps', 'ShapeOps', 'PlanDaily', 'StyleList', 'MachineCodeLookup',
           'DB3_Results', 'DB1_Results', 'DB2_Results', 'DataConso', 'MissingStyles']
LOADED = {'DataConso': ('Data Conso', ['StyleNo', 'OperationNo', 'OperationName', 'BaseSAM', 'MachineCode', 'CM', 'Machine', 'DataSource']),
          'PlanDaily': ('Plan', ['Unit', 'Line', 'cust_name_short', 'Plan_Date', 'Style_Code', 'Plan_Qty']),
          'MissingStyles': ('Missing Styles', ['StyleNo', 'Status'])}

def body(name):
    txt = open(os.path.join(PQ, name + '.pq'), encoding='utf-8').read().replace('\r\n', '\n')
    lines = txt.split('\n')
    while lines and lines[0].lstrip().startswith('//'):
        lines.pop(0)
    return '\n'.join(lines).strip()

# ---------------- DataMashup ----------------
def section_m():
    return 'section Section1;\n\n' + '\n\n'.join('shared %s =\n%s;' % (n, body(n)) for n in QUERIES) + '\n'

def u32(n): return struct.pack('<I', n)

def package_zip():
    b = io.BytesIO()
    with zipfile.ZipFile(b, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml', '<?xml version="1.0" encoding="utf-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="text/xml" /><Default Extension="m" ContentType="application/x-ms-m" /></Types>')
        z.writestr('Config/Package.xml', '<?xml version="1.0" encoding="utf-8"?><Package xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><Version>2.129.181.0</Version><MinVersion>2.21.0.0</MinVersion><Culture>en-US</Culture><Parts /></Package>')
        z.writestr('Formulas/Section1.m', '﻿' + section_m())
    return b.getvalue()

def permissions():
    # FirewallEnabled=false = "Ignore the Privacy Levels" for this workbook (the Formula.Firewall error of the old chat)
    return ('<?xml version="1.0" encoding="utf-8"?><PermissionList xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
            '<CanEvaluateFuturePackages>false</CanEvaluateFuturePackages><FirewallEnabled>false</FirewallEnabled><WorkbookGroupType xsi:nil="true" /></PermissionList>').encode('utf-8')

def metadata():
    items = ['<Item><ItemLocation><ItemType>AllFormulas</ItemType><ItemPath /></ItemLocation><StableEntries /></Item>']
    for n in QUERIES:
        if n in LOADED:
            ent = ('<Entry Type="FillEnabled" Value="l1" /><Entry Type="FillToDataModelEnabled" Value="l0" />'
                   '<Entry Type="FillTarget" Value="s%s" /><Entry Type="ResultType" Value="sTable" />' % escape(n))
        else:
            ent = '<Entry Type="FillEnabled" Value="l0" /><Entry Type="FillToDataModelEnabled" Value="l0" />'
        items.append('<Item><ItemLocation><ItemType>Formula</ItemType><ItemPath>Section1/%s</ItemPath></ItemLocation><StableEntries>%s</StableEntries></Item>' % (n, ent))
    xml = ('<?xml version="1.0" encoding="utf-8"?><LocalPackageMetadataFile xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><Items>%s</Items></LocalPackageMetadataFile>' % ''.join(items)).encode('utf-8')
    return u32(0) + u32(len(xml)) + xml + u32(0)

def datamashup_bytes():
    pkg, perm, meta = package_zip(), permissions(), metadata()
    return u32(0) + u32(len(pkg)) + pkg + u32(len(perm)) + perm + u32(len(meta)) + meta + u32(0)

# ---------------- worksheet XML ----------------
NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
def col(i):
    s = ''
    i += 1
    while i: i, r = divmod(i - 1, 26); s = chr(65 + r) + s
    return s
def cell(r, c, text, style=0):
    return '<c r="%s%d" t="inlineStr"%s><is><t>%s</t></is></c>' % (col(c), r, (' s="%d"' % style) if style else '', escape(text))
def sheet(rows, widths, table_rid=None):
    cols = '<cols>%s</cols>' % ''.join('<col min="%d" max="%d" width="%s" customWidth="1"/>' % (i + 1, i + 1, w) for i, w in enumerate(widths))
    data = ''.join('<row r="%d">%s</row>' % (r + 1, ''.join(cell(r + 1, c, t, 1 if (r == 0 and False) else 0) for c, t in enumerate(row))) for r, row in enumerate(rows))
    tp = '<tableParts count="1"><tablePart r:id="%s"/></tableParts>' % table_rid if table_rid else ''
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet %s><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/>%s<sheetData>%s</sheetData>%s</worksheet>' % (NS, cols, data, tp)

def table_xml(tid, name, cols_, query_conn=None):
    ref = 'A1:%s2' % col(len(cols_) - 1)
    if query_conn:
        tc = ''.join('<tableColumn id="%d" uniqueName="%d" name="%s" queryTableFieldId="%d"/>' % (i + 1, i + 1, escape(c), i + 1) for i, c in enumerate(cols_))
        return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" id="%d" name="%s" displayName="%s" ref="%s" tableType="queryTable" totalsRowShown="0" connectionId="%d"><autoFilter ref="%s"/><tableColumns count="%d">%s</tableColumns><tableStyleInfo name="TableStyleMedium2" showFirstColumn="0" showLastColumn="0" showRowStripes="1" showColumnStripes="0"/></table>'
                % (tid, name, name, ref, query_conn, ref, len(cols_), tc))
    tc = ''.join('<tableColumn id="%d" name="%s"/>' % (i + 1, escape(c)) for i, c in enumerate(cols_))
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" id="%d" name="%s" displayName="%s" ref="%s" totalsRowShown="0"><autoFilter ref="%s"/><tableColumns count="%d">%s</tableColumns><tableStyleInfo name="TableStyleMedium2" showFirstColumn="0" showLastColumn="0" showRowStripes="1" showColumnStripes="0"/></table>'
            % (tid, name, name, ref, ref, len(cols_), tc))

def query_table_xml(cols_):
    f = ''.join('<queryTableField id="%d" name="%s" tableColumnId="%d"/>' % (i + 1, escape(c), i + 1) for i, c in enumerate(cols_))
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><queryTable xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" name="ExternalData_%%d" connectionId="%%d" autoFormatId="16" applyNumberFormats="0" applyBorderFormats="0" applyFontFormats="0" applyPatternFormats="0" applyAlignmentFormats="0" applyWidthHeightFormats="0"><queryTableRefresh nextId="%d"><queryTableFields count="%d">%s</queryTableFields></queryTableRefresh></queryTable>'
            % (len(cols_) + 1, len(cols_), f))

README = [
 ['DataConso_PowerQuery: how to use / Cách dùng'],
 ['1. Sheet "Sheet2": paste the machine lookup (A = MachineCode, B = MachineName) into the table Sheet2Table. / Dán bảng mã máy vào bảng Sheet2Table (cột A mã máy, cột B tên máy).'],
 ['2. Data > Refresh All. Excel asks for the SQL login of each server once (Data Source Settings). / Dữ liệu > Làm mới tất cả; nhập tài khoản SQL của từng server một lần.'],
 ['3. If Excel asks to approve a native database query, click Run (once per query text). / Nếu Excel hỏi quyền chạy truy vấn gốc, bấm Run.'],
 ['4. Result: "Data Conso" (operations x plan rows) and "Missing Styles". / Kết quả ở hai sheet Data Conso và Missing Styles.'],
 ['5. Servers, databases and the plan window (days back / months ahead) are in the query Settings (Data > Queries & Connections). / Đổi server, database, khoảng ngày kế hoạch trong query Settings.'],
 ['6. This workbook already has "Ignore the Privacy Levels" set, so no Formula.Firewall error. If you still see it: File > Options > Query Options > Privacy. / Đã đặt sẵn bỏ qua Privacy Levels.'],
 ['No passwords are stored in this file. / File không chứa mật khẩu.'],
]

def compact():
    """Fallback without the embedded DataMashup: 3 paste-in queries (Blank Query > Advanced Editor)."""
    d = os.path.join(ROOT, 'data-conso', 'pq_compact'); os.makedirs(d, exist_ok=True)
    helpers = ['Settings', 'StyleKey', 'InList', 'EmptyOps', 'ShapeOps', 'StyleList', 'MachineCodeLookup', 'DB3_Results', 'DB1_Results', 'DB2_Results']
    lets = ',\n'.join('    %s =\n%s' % (n, '\n'.join('    ' + l for l in body(n).split('\n'))) for n in helpers)
    write = lambda f, t: open(os.path.join(d, f), 'w', encoding='utf-8').write(t)
    write('1_PlanDaily.pq', '// Query name: PlanDaily  (needs Settings values inline). Load To: Table, existing worksheet "Plan" A1\n' + body('PlanDaily').replace('S = Settings,', 'S = %s,' % ' '.join(body('Settings').split())))
    write('2_DataConso.pq', '// Query name: DataConso  (self-contained). Load To: Table, existing worksheet "Data Conso" A1\nlet\n%s,\n    Result =\n%s\nin\n    Result\n' % (lets, '\n'.join('    ' + l for l in body('DataConso').split('\n'))))
    write('3_MissingStyles.pq', '// Query name: MissingStyles  (needs the queries PlanDaily and DataConso). Load To: Table, worksheet "Missing Styles" A1\nlet\n    Found = List.Buffer(List.Transform(DataConso[StyleNo], each if _ = null then "" else Text.Upper(Text.Trim(_)))),\n    Styles = Table.Distinct(Table.RenameColumns(Table.SelectColumns(PlanDaily, {"Style_Code"}), {{"Style_Code", "StyleNo"}})),\n    Miss = Table.SelectRows(Styles, each not List.Contains(Found, Text.Upper(Text.Trim(_[StyleNo])))),\n    Add = Table.AddColumn(Miss, "Status", each "Not found in any database (DB3, DB1, DB2)", type text),\n    Result = if Table.IsEmpty(Add) then #table(type table [StyleNo = text, Status = text], {{"All styles found", ""}}) else Add\nin\n    Result\n')
    print('wrote', d)

README_PLAIN = [
 ['DataConso_Shell: add the 3 queries by paste / Thêm 3 truy vấn bằng cách dán'],
 ['1. Data > Get Data > From Other Sources > Blank Query. Open Advanced Editor, paste the content of 1_PlanDaily.pq, Done, rename the query to PlanDaily. Load To: Table, Existing worksheet, sheet "Plan" cell A1 (create the sheet first).'],
 ['2. Same with 2_DataConso.pq, name DataConso. Load To: Table, Existing worksheet, sheet "Data Conso" cell A1.'],
 ['3. Same with 3_MissingStyles.pq, name MissingStyles. Load To: Table, Existing worksheet, sheet "Missing Styles" cell A1.'],
 ['4. Sheet "Sheet2": paste the machine lookup into Sheet2Table (A = MachineCode, B = MachineName).'],
 ['5. File > Options > Query Options > Current Workbook > Privacy: tick "Ignore the Privacy Levels...". Then Data > Refresh All, enter the SQL login of each server once, click Run if Excel asks to approve a native query.'],
 ['Vietnamese: dán lần lượt 3 file .pq trong thư mục pq_compact vào Advanced Editor theo thứ tự trên; mỗi query đặt đúng tên và chọn Load To như ghi.'],
 ['No passwords are stored. / Không lưu mật khẩu.'],
]

def build_bas():
    """data-conso/DataConsoSetup.bas: one-time macro that creates the 3 queries with Excel's own API (Queries.Add)."""
    def strip(t):
        L = t.replace('\r\n', '\n').split('\n')
        while L and L[0].lstrip().startswith('//'): L.pop(0)
        return [x.rstrip() for x in L if x.strip()]
    names = [('PlanDaily', '1_PlanDaily'), ('DataConso', '2_DataConso'), ('MissingStyles', '3_MissingStyles')]
    out = ['Attribute VB_Name = "DataConsoSetup"', 'Option Explicit', '',
           "' One-time setup (generated by tools/build_data_conso_xlsx.py). Import: Alt+F11 > File > Import File, then run",
           "'   Step1_AddQueries  -> creates the queries PlanDaily, DataConso, MissingStyles and the sheet Sheet2",
           "'   (paste the machine lookup into Sheet2Table, tick Ignore the Privacy Levels in Query Options),",
           "'   Step2_LoadResults -> loads DataConso and MissingStyles into their sheets and refreshes (SQL login asked once per server).",
           "' No passwords are stored here.", '']
    for n, f in names:
        L = strip(open(os.path.join(ROOT, 'data-conso', 'pq_compact', f + '.pq'), encoding='utf-8').read())
        out.append('Private Function Q_%s() As String' % n); out.append('    Dim s As String')
        for line in L:
            assert all(ord(c) < 127 for c in line), (n, line)
            out.append('    s = s & "%s" & vbLf' % line.replace('"', '""'))
        out.append('    Q_%s = s' % n); out.append('End Function'); out.append('')
    out += open(os.path.join(ROOT, 'tools', 'data_conso_setup_tail.bas'), encoding='utf-8').read().split('\n')
    path = os.path.join(ROOT, 'data-conso', 'DataConsoSetup.bas')
    open(path, 'w', encoding='cp1252', newline='').write('\r\n'.join(x.rstrip('\r') for x in out).rstrip() + '\r\n')
    print('wrote', path)

def build(plain=False, OUT=OUT):
    sheets = [('Read Me', README_PLAIN if plain else README, [140], None),
              ('Sheet2', [['MachineCode', 'MachineName'], ['', '']], [18, 40], ('Sheet2Table', ['MachineCode', 'MachineName'], None))]
    for q, (sn, cols_) in LOADED.items():
        sheets.append((sn, [[]], [16] * len(cols_), None) if plain else (sn, [cols_, [''] * len(cols_)], [16] * len(cols_), (q, cols_, q)))
    conns = [(i + 1, n) for i, n in enumerate(QUERIES)]
    cid = dict((n, i) for i, n in conns)

    ct = ['<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>', '<Default Extension="xml" ContentType="application/xml"/>',
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
          '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
          '<Override PartName="/xl/connections.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.connections+xml"/>',
          '<Override PartName="/customXml/itemProps1.xml" ContentType="application/vnd.openxmlformats-officedocument.customXmlProperties+xml"/>']
    wb_rels = ['<Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
               '<Relationship Id="rIdC" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/connections" Target="connections.xml"/>',
               '<Relationship Id="rIdX" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/customXml" Target="../customXml/item1.xml"/>']
    files = {}
    wb_sheets = []
    tid = 0
    for i, (sn, rows, widths, tbl) in enumerate(sheets, 1):
        ct.append('<Override PartName="/xl/worksheets/sheet%d.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' % i)
        wb_rels.append('<Relationship Id="rId%d" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet%d.xml"/>' % (i, i))
        wb_sheets.append('<sheet name="%s" sheetId="%d" r:id="rId%d"/>' % (escape(sn), i, i))
        if tbl:
            tid += 1
            tname, tcols, q = tbl
            files['xl/worksheets/sheet%d.xml' % i] = sheet(rows, widths, 'rId1')
            files['xl/worksheets/_rels/sheet%d.xml.rels' % i] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/table" Target="../tables/table%d.xml"/></Relationships>' % tid
            files['xl/tables/table%d.xml' % tid] = table_xml(tid, tname, tcols, cid[q] if q else None)
            ct.append('<Override PartName="/xl/tables/table%d.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml"/>' % tid)
            if q:
                files['xl/queryTables/queryTable%d.xml' % tid] = query_table_xml(tcols) % (tid, cid[q])
                files['xl/tables/_rels/table%d.xml.rels' % tid] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/queryTable" Target="../queryTables/queryTable%d.xml"/></Relationships>' % tid
                ct.append('<Override PartName="/xl/queryTables/queryTable%d.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.queryTable+xml"/>' % tid)
        else:
            files['xl/worksheets/sheet%d.xml' % i] = sheet(rows, widths)
    cx = []
    for i, n in conns:
        only = '' if n in LOADED else ' onlyUseConnection="1"'
        cx.append('<connection id="%d" keepAlive="1" name="Query - %s" description="Connection to the \'%s\' query in the workbook." type="5" refreshedVersion="6" background="1"%s saveData="1"><dbPr connection="Provider=Microsoft.Mashup.OleDb.1;Data Source=$Workbook$;Location=%s;Extended Properties=&quot;&quot;" command="SELECT * FROM [%s]"/></connection>' % (i, n, n, only, n, n))
    if not plain:
      files['xl/connections.xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><connections xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">%s</connections>' % ''.join(cx)
    files['xl/workbook.xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook %s><workbookPr/><bookViews><workbookView activeTab="0"/></bookViews><sheets>%s</sheets></workbook>' % (NS, ''.join(wb_sheets))
    if plain:
        wb_rels = [r for r in wb_rels if 'rIdC' not in r and 'rIdX' not in r]; ct = [c for c in ct if 'connections' not in c and 'itemProps' not in c]
    files['xl/_rels/workbook.xml.rels'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">%s</Relationships>' % ''.join(wb_rels)
    files['xl/styles.xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs></styleSheet>'
    files['_rels/.rels'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'
    files['[Content_Types].xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">%s</Types>' % ''.join(ct)
    guid = '{%s}' % str(uuid.uuid4()).upper()
    if not plain:
      files['customXml/itemProps1.xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><ds:datastoreItem ds:itemID="%s" xmlns:ds="http://schemas.openxmlformats.org/officeDocument/2006/customXml"><ds:schemaRefs><ds:schemaRef ds:uri="http://schemas.microsoft.com/DataMashup"/></ds:schemaRefs></ds:datastoreItem>' % guid
    if not plain:
      files['customXml/_rels/item1.xml.rels'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/customXmlProps" Target="itemProps1.xml"/></Relationships>'
    dm = None if plain else '<DataMashup xmlns="http://schemas.microsoft.com/DataMashup">%s</DataMashup>' % base64.b64encode(datamashup_bytes()).decode()
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with zipfile.ZipFile(OUT, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml', files.pop('[Content_Types].xml'))
        for k, v in files.items():
            z.writestr(k, v)
        if dm: z.writestr('customXml/item1.xml', b'\xff\xfe' + dm.encode('utf-16-le'))
    print('wrote', OUT)

if __name__ == '__main__':
    build()
    build(True, os.path.join(ROOT, 'data-conso', 'DataConso_Shell.xlsx'))
    compact()
    build_bas()
