"""Structure check of data-conso/DataConso_PowerQuery.xlsx (turnkey, no Excel needed): XML well-formed,
DataMashup parses back to the 13 queries of data-conso/pq, privacy firewall off, balanced brackets in the M code."""
import base64, io, os, re, struct, subprocess, sys, zipfile
from xml.dom import minidom
root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
out = os.path.join(root, 'data-conso', 'DataConso_PowerQuery.xlsx')
subprocess.check_call([sys.executable, os.path.join(root, 'tools', 'build_data_conso_xlsx.py'), out])
z = zipfile.ZipFile(out); fails = []
for n in z.namelist():
    if n.endswith(('.xml', '.rels')) and n != 'customXml/item1.xml': minidom.parseString(z.read(n))
raw = z.read('customXml/item1.xml').decode('utf-16')
b = base64.b64decode(re.search('>(.*)<', raw).group(1))
ln = struct.unpack('<I', b[4:8])[0]; pkg = b[8:8 + ln]; p = 8 + ln
pl = struct.unpack('<I', b[p:p + 4])[0]; perm = b[p + 4:p + 4 + pl].decode()
m = zipfile.ZipFile(io.BytesIO(pkg)).read('Formulas/Section1.m').decode('utf-8-sig')
if '<FirewallEnabled>false' not in perm: fails.append('firewall not disabled')
names = re.findall(r'^shared (\w+) =', m, re.M)
if len(names) != 13: fails.append('queries: %s' % names)
for o, c in ('()', '[]', '{}'):
    if m.count(o) != m.count(c): fails.append('unbalanced ' + o + c)
if m.count('"') % 2: fails.append('odd number of quotes')
if re.search(r'PWD|UID\s*=', m, re.I): fails.append('credentials in M code')
for t in ('Data Conso', 'Missing Styles'):
    if t.encode() not in z.read('xl/workbook.xml'): fails.append('sheet ' + t)
print('FAIL' if fails else 'PASS', fails); sys.exit(bool(fails))
