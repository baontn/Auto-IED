#!/usr/bin/env python3
"""Put the Tet (Lunar New Year) banner decoration (src/shared/newyear.html) into the home page and every tool, or take it out.
python3 tools/newyear.py [--remove]   then rebuild the generated tools (tools/build_*.py). Running it again replaces the block."""
import pathlib, re, sys
R = pathlib.Path(__file__).resolve().parents[1]
DIRECT = ['index.html', 'layout-check/LayoutCheck.html', 'plan-compare/PlanCompare.html', 'machine-demand/MachineDemand.html', 'sql-data/SqlData.html']
B = (R / 'src/shared/newyear.html').read_text(encoding='utf-8').strip()
def main():
    for p in [R / d for d in DIRECT] + sorted(R.glob('src/*/tpl.html')):
        raw = p.read_bytes().decode('utf-8'); nl = '\r\n' if '\r\n' in raw else '\n'
        s = re.sub(r'<!--NEWYEAR-->.*?<!--/NEWYEAR-->\r?\n', '', raw, flags=re.S)
        if '--remove' not in sys.argv:
            i = s.rfind('</body>'); assert i > 0, p; s = s[:i] + B.replace('\n', nl) + nl + s[i:]
        p.write_bytes(s.encode('utf-8')); print(p.relative_to(R))


if __name__ == '__main__': main()
