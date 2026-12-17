#!/usr/bin/env python3
"""Build cm1-downloader/CM1Downloader.html by embedding tools/cm1-downloader/cm1_download.py."""

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "tools" / "cm1-downloader"
OUT_HTML = ROOT / "cm1-downloader" / "CM1Downloader.html"


def main() -> None:
    tpl = (SRC_DIR / "tpl.html").read_text(encoding="utf-8")
    py_src = (SRC_DIR / "cm1_download.py").read_text(encoding="utf-8")
    if "</script" in py_src.lower():
        raise ValueError("cm1_download.py must not contain a literal </script tag")
    marker = "/*__PY_SOURCE__*/"
    if tpl.count(marker) != 1:
        raise ValueError(f"Expected exactly 1 {marker} marker in tpl.html")
    OUT_HTML.parent.mkdir(parents=True, exist_ok=True)
    OUT_HTML.write_text(tpl.replace(marker, py_src, 1), encoding="utf-8")
    print(f"Built {OUT_HTML} ({OUT_HTML.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
