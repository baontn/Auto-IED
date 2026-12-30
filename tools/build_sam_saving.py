#!/usr/bin/env python3
"""Build sam-saving/SamSaving.html from src/sam-saving/{tpl.html,core.js,i18n.js,app.js}.

Usage:  python3 tools/build_sam_saving.py
"""
import pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'src' / 'sam-saving'
VENDOR = ROOT / 'vendor'
OUT = ROOT / 'sam-saving' / 'SamSaving.html'
PARTS = [
    ('EXCELJS', VENDOR / 'exceljs.min.js'),
    ('CORE', SRC / 'core.js'),
    ('I18N', SRC / 'i18n.js'),
    ('APP', SRC / 'app.js'),
]


def main():
    html = (SRC / 'tpl.html').read_text(encoding='utf-8')
    for name, path in PARTS:
        code = path.read_text(encoding='utf-8')
        if name != 'EXCELJS' and '</script' in code.lower():
            sys.exit('ERROR: "</script" found in %s' % path.name)
        marker = '/*__%s__*/' % name
        if marker not in html:
            sys.exit('ERROR: placeholder %s missing in tpl.html' % marker)
        html = html.replace(marker, code.replace('</script', '<\\/script') if name == 'EXCELJS' else code, 1)
    version = (SRC / 'VERSION').read_text(encoding='utf-8').strip()
    html = html.replace('{{VERSION}}', version)
    if '/*__' in html:
        sys.exit('ERROR: unreplaced placeholder left in the output')
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(html, encoding='utf-8')
    print('built %s (v%s, %d KB)' % (OUT.relative_to(ROOT), version, len(html) // 1024))


if __name__ == '__main__':
    main()
