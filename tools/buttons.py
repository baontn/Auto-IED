#!/usr/bin/env python3
"""Copy the button standard (src/shared/buttons.css) into the home page and every tool, as the last style of <head>.
python3 tools/buttons.py   then rebuild the generated tools (tools/build_*.py). Running it again replaces the block."""
import pathlib, re
from newyear import DIRECT, R
C = '<!--BUTTONS--><style>\n' + (R / 'src/shared/buttons.css').read_text(encoding='utf-8').strip() + '\n</style><!--/BUTTONS-->\n'
for p in [R / d for d in DIRECT] + sorted(R.glob('src/*/tpl.html')):
    raw = p.read_bytes().decode('utf-8'); nl = '\r\n' if '\r\n' in raw else '\n'
    s = re.sub(r'<!--BUTTONS-->.*?<!--/BUTTONS-->\r?\n', '', raw, flags=re.S)
    i = s.find('</head>'); assert i > 0, p
    p.write_bytes((s[:i] + C.replace('\n', nl) + s[i:]).encode('utf-8')); print(p.relative_to(R))
