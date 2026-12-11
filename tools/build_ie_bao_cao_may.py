#!/usr/bin/env python3
"""Build ie-bao-cao-may/IE_BaoCaoMay.html (one offline file) from src/ie-bao-cao-may + vendor libraries.

Usage:  python3 tools/build_ie_bao_cao_may.py          # IE Báo cáo máy
        python3 tools/build_ie_bao_cao_may.py --ppc    # PPC app (ppc/PPC.html): same sources, only Data / Plan / Similar layouts / Operation match, read-only
Version is read from src/ie-bao-cao-may/VERSION and shown in the page header (tag "vX.Y").
"""
import pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC, VENDOR = ROOT / 'src' / 'ie-bao-cao-may', ROOT / 'vendor'
OUT_IBM = ROOT / 'ie-bao-cao-may' / 'IE_BaoCaoMay.html'
# placeholder in tpl.html (/*__NAME__*/) -> file. ORDER MATTERS only for readability: each placeholder sits in its own <script>.
PARTS = [('XLSX', VENDOR / 'xlsx.full.min.js'), ('EXCELJS', VENDOR / 'exceljs.min.js'), ('CORE', SRC / 'core.js'), ('I18N', SRC / 'i18n.js'),
         ('WORKER', SRC / 'worker.js'), ('LOGIC', SRC / 'logic.js'), ('PREP', SRC / 'prep.js'), ('APP', SRC / 'app.js'), ('PREPUI', SRC / 'prepui.js'),
         ('TECHUI', SRC / 'techui.js'), ('RESIDUI', SRC / 'residui.js'), ('POOLUI', SRC / 'poolui.js'), ('LIKEUI', SRC / 'likeui.js'), ('GANTTUI', SRC / 'ganttui.js'), ('OPSUI', SRC / 'opsui.js'), ('CHGLOG', SRC / 'chglog.js'), ('PBI', SRC / 'pbi.js'), ('CLOSEACT', SRC / 'closeact.js'), ('TABS', SRC / 'tabs.js'), ('RESIZE', SRC / 'resize.js')]

def main(ppc=False):
    OUT = ROOT / 'ppc' / 'PPC.html' if ppc else OUT_IBM
    html = (SRC / 'tpl.html').read_text(encoding='utf-8')
    if ppc:   # PPC app: no role switch, only its four tabs, flag read by tabs.js
        html = html.replace('</head>', '<script>window.APP_PPC=1</script>\n</head>', 1)
        html = re.sub(r'<div role="group" aria-label="Role" id="roleSeg".*?</div>', '<div id="roleSeg" style="margin-left:auto"></div>', html, count=1, flags=re.S)
        html = re.sub(r'<button data-tab="(db|prep|resid|notice|activity)"[^>]*></button>', '', html)
        html = html.replace('<title>IE Báo cáo máy — MACHINE DATABASE</title>', '<title>PPC — Plan &amp; layout matching</title>')
    else:     # IBM: the PPC role button is removed (kept in the code, see CLAUDE.md "PPC app")
        html = re.sub(r'<button data-role="ppc"[^>]*></button>', '', html)
    for name, path in PARTS:
        code = path.read_text(encoding='utf-8')
        if name == 'I18N' and ppc:
            code += '\n' + (SRC / 'ppcmode.js').read_text(encoding='utf-8')
        if name == 'XLSX':
            code = code.replace('<!--', '<\\!--')                   # an HTML comment opener inside a <script> would break the page
        if '</script' in code.lower():
            sys.exit('ERROR: "</script" found in %s' % path.name)
        marker = '/*__%s__*/' % name
        if marker not in html:
            sys.exit('ERROR: placeholder %s missing in tpl.html' % marker)
        html = html.replace(marker, code)
    version = (SRC / ('PPC_VERSION' if ppc else 'VERSION')).read_text(encoding='utf-8').strip()
    html = html.replace('{{VERSION}}', version)
    if '/*__' in html or '{{' in html.split('<body>')[1][:4000]:
        sys.exit('ERROR: unreplaced placeholder left in the output')
    OUT.parent.mkdir(exist_ok=True); OUT.write_text(html, encoding='utf-8')
    print('built %s (v%s, %d KB)' % (OUT.relative_to(ROOT), version, len(html) // 1024))

if __name__ == '__main__':
    main('--ppc' in sys.argv)
