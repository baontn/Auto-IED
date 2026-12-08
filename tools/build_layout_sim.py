#!/usr/bin/env python3
"""Build layout-sim/LayoutSim.html (one offline file) from src/layout-sim + vendor libraries (SheetJS, three.js).

Usage:  python3 tools/build_layout_sim.py
Also writes layout-sim/ocr-engine.js (OCR sidecar) and layout-sim/standalone/LayoutSim.html (one file, OCR embedded).
Version is read from src/layout-sim/VERSION and shown in the page header.
"""
import base64, json, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC, VENDOR = ROOT / 'src' / 'layout-sim', ROOT / 'vendor'
OUT = ROOT / 'layout-sim' / 'LayoutSim.html'
PARTS = [('XLSX', VENDOR / 'xlsx.full.min.js'), ('THREE', VENDOR / 'three.min.js'), ('I18N', SRC / 'i18n.js'), ('LIB', SRC / 'lib.js'),
         ('MODEL', SRC / 'model.js'), ('PLAN2D', SRC / 'plan2d.js'), ('VIEW3D', SRC / 'view3d.js'), ('IMGPASTE', SRC / 'imgpaste.js'), ('XLIMPORT', SRC / 'xlimport.js'), ('FLOW', SRC / 'flow.js'), ('PROJECT', SRC / 'project.js'), ('PROFILE', SRC / 'profile.js'), ('SIM', SRC / 'sim.js'), ('CHANGES', SRC / 'changes.js'), ('APP', SRC / 'app.js')]

def main():
    html = (SRC / 'tpl.html').read_text(encoding='utf-8')
    for name, path in PARTS:
        code = path.read_text(encoding='utf-8')
        if name in ('XLSX', 'THREE'):
            code = code.replace('<!--', '<\\!--')
        if '</script' in code.lower():
            sys.exit('ERROR: "</script" found in %s' % path.name)
        marker = '/*__%s__*/' % name
        if marker not in html:
            sys.exit('ERROR: placeholder %s missing in tpl.html' % marker)
        html = html.replace(marker, code)
    version = (SRC / 'VERSION').read_text(encoding='utf-8').strip()
    html = html.replace('{{VERSION}}', version)
    if '/*__' in html:
        sys.exit('ERROR: unreplaced placeholder left in the output')
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(html, encoding='utf-8')
    print('built %s (v%s, %d KB)' % (OUT.relative_to(ROOT), version, len(html) // 1024))
    ocr = build_ocr()
    build_standalone(html, ocr, version)

def build_standalone(html, ocr, version):
    """layout-sim/standalone/LayoutSim.html: ONE file to download on its own (OCR engine embedded as text, run only
    when a picture is pasted; no link to the IE Tools home page or the IE manual)."""
    html, n = re.subn(r'\s*<a id="bHome"[^\n]*?</a>', '', html, count=1)
    if n != 1:
        sys.exit('ERROR: #bHome not found for the standalone file')
    html = html.replace('<head>', '<head><script>window.LS_STANDALONE = true;</script>', 1)   # 📖 opens LayoutSim-manual(.en).html next to it
    if '</script' in ocr.lower() or '<!--' in ocr:
        sys.exit('ERROR: ocr-engine text cannot be embedded in a script tag')
    tag = '<script type="text/plain" id="lsOcrEmbed">' + ocr + '</script>\n</body>'
    i = html.rfind('</body>')
    html = html[:i] + tag + html[i + len('</body>'):]
    p = ROOT / 'layout-sim' / 'standalone' / 'LayoutSim.html'
    p.parent.mkdir(exist_ok=True)
    p.write_text(html, encoding='utf-8')
    print('built %s (v%s, %d KB, standalone)' % (p.relative_to(ROOT), version, len(html) // 1024))
    build_standalone_manual(p.parent)

def build_standalone_manual(out_dir):
    """LayoutSim-manual.html / .en.html next to the standalone file: the manual with its CSS, logo and screenshots inlined."""
    man = ROOT / 'manual'
    def uri(path):
        return 'data:image/png;base64,' + base64.b64encode(path.read_bytes()).decode('ascii')
    css = (man / 'manual.css').read_text(encoding='utf-8')
    for src, dst, other in (('layout-sim.html', 'LayoutSim-manual.html', 'LayoutSim-manual.en.html'), ('layout-sim.en.html', 'LayoutSim-manual.en.html', 'LayoutSim-manual.html')):
        s = (man / src).read_text(encoding='utf-8')
        s = s.replace('<link rel="stylesheet" href="manual.css">', '<style>' + css + '</style>')
        s = s.replace('href="../icon.png"', 'href="' + uri(ROOT / 'icon.png') + '"').replace('src="../logo.png"', 'src="' + uri(ROOT / 'logo.png') + '"')
        s = re.sub(r'\s*<a href="\.\./index\.html">[^<]*</a>', '', s)
        s = s.replace('href="layout-sim.en.html"', 'href="' + other + '"').replace('href="layout-sim.html"', 'href="' + other + '"')
        s = re.sub(r'<a href="img/[^"]+">(<img src="img/[^"]+"[^>]*>)</a>', r'\1', s)
        s = re.sub(r'src="img/([^"]+)"', lambda m: 'src="' + uri(man / 'img' / m.group(1)) + '"', s)
        if re.search(r'(src|href)="(\.\./|img/|manual\.css)', s):
            sys.exit('ERROR: link left in the standalone manual %s' % dst)
        (out_dir / dst).write_text(s, encoding='utf-8')
        print('built %s (%d KB)' % ((out_dir / dst).relative_to(ROOT), len(s) // 1024))

def build_ocr():
    """layout-sim/ocr-engine.js: Tesseract.js 5.1.1 + LSTM/SIMD core + English LSTM data, loaded on demand (no network)."""
    T = VENDOR / 'tesseract'
    main = (T / 'tesseract.min.js').read_text(encoding='utf-8')
    worker = (T / 'tesseract-core-simd-lstm.wasm.js').read_text(encoding='utf-8') + '\n;\n' + (T / 'worker.min.js').read_text(encoding='utf-8')
    eng = base64.b64encode((T / 'eng.traineddata.gz').read_bytes()).decode('ascii')
    out = ('/* Generated by tools/build_layout_sim.py. Tesseract.js 5.1.1 and tesseract.js-core 5.1.1 (Apache-2.0), '
           'English LSTM data (tessdata, Apache-2.0). See vendor/tesseract. */\n' + main + '\n;window.LS_OCR_CODE=' + json.dumps(worker) + ';\nwindow.LS_OCR_ENG="' + eng + '";\n')
    p = ROOT / 'layout-sim' / 'ocr-engine.js'
    p.write_text(out, encoding='utf-8')
    print('built %s (%d KB)' % (p.relative_to(ROOT), len(out) // 1024))
    return out

if __name__ == '__main__':
    main()
