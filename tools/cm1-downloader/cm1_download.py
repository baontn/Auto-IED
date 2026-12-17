#!/usr/bin/env python3
"""
CM1 Style Bulletin - Comp. Batch Excel Downloader
-------------------------------------------------
Reads a list of style names from an Excel (.xlsx), CSV, or TXT file,
opens Crystal Martin One (CM1) in a visible browser so you can sign in,
navigates to "Style Bulletin - Comp.", opens each order via its document
(paper) icon, and clicks the "Excel" button to download the file.

Usage:
  python cm1_download.py --input Style_name.xlsx
  python cm1_download.py --input Style_name.xlsx --output ./downloads
  python cm1_download.py --inspect   # inspect page frames/inputs/buttons after login
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import re
import sys
import time
import xml.etree.ElementTree as ET
import zipfile
from datetime import datetime
from pathlib import Path
from typing import Any, Optional

DEFAULT_CONFIG_PATH = Path(__file__).with_name("config.json")


def load_config(path: Path) -> dict[str, Any]:
    defaults: dict[str, Any] = {
        "login_url": "https://webapp.zs.crystal-martin.com/cm1/Login.aspx?IsReturn=yes#page8",
        "menu_parent_text": "Style Bulletin",
        "menu_item_text": "Style Bulletin - Comp.",
        "excel_button_text": "Excel",
        "browser": "auto",  # auto | msedge | chrome | chromium
        "profile_dir": "browser_profile",
        "output_dir": "downloads",
        "timeout_ms": 20000,
        "download_timeout_ms": 45000,
        "delay_between_styles_sec": 0.8,
        "strip_size_suffix_fallback": True,
        "selectors": {
            "search_input": "",
            "search_button": "",
            "row_open_icon": "",
            "excel_button": "",
        },
    }
    if path.exists():
        try:
            user_cfg = json.loads(path.read_text(encoding="utf-8"))
            for k, v in user_cfg.items():
                if k == "selectors" and isinstance(v, dict):
                    defaults["selectors"].update(v)
                else:
                    defaults[k] = v
        except Exception as exc:
            print(f"[WARN] Could not parse {path}: {exc}. Using defaults.")
    return defaults


def sanitize_filename(name: str) -> str:
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "_", name.strip())
    return cleaned.strip(" .") or "order"


def read_styles_from_xlsx_stdlib(xlsx_path: Path, column_index: int = 0) -> list[str]:
    """Read first worksheet of an .xlsx file without requiring openpyxl."""
    ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    with zipfile.ZipFile(xlsx_path, "r") as zf:
        shared: list[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in root.findall("s:si", ns):
                shared.append("".join(t.text or "" for t in si.findall(".//s:t", ns)))

        sheet_name = "xl/worksheets/sheet1.xml"
        if sheet_name not in zf.namelist():
            candidates = sorted(
                n for n in zf.namelist() if n.startswith("xl/worksheets/sheet") and n.endswith(".xml")
            )
            if not candidates:
                raise ValueError(f"No worksheet found in {xlsx_path}")
            sheet_name = candidates[0]

        root = ET.fromstring(zf.read(sheet_name))
        styles: list[str] = []
        for row in root.findall(".//s:sheetData/s:row", ns):
            cells = row.findall("s:c", ns)
            if not cells:
                continue
            row_vals: list[str] = []
            for c in cells:
                t = c.attrib.get("t")
                v = c.find("s:v", ns)
                val = ""
                if v is not None and v.text is not None:
                    val = shared[int(v.text)] if t == "s" else v.text
                else:
                    is_el = c.find("s:is", ns)
                    if is_el is not None:
                        val = "".join(x.text or "" for x in is_el.findall(".//s:t", ns))
                row_vals.append(val.strip())
            if column_index < len(row_vals) and row_vals[column_index]:
                styles.append(row_vals[column_index])
        return styles


def read_styles(input_path: Path, column_index: int = 0) -> list[str]:
    if not input_path.exists():
        raise FileNotFoundError(f"Input file not found: {input_path}")

    suffix = input_path.suffix.lower()
    raw: list[str] = []

    if suffix in (".xlsx", ".xlsm"):
        try:
            import openpyxl  # type: ignore

            wb = openpyxl.load_workbook(input_path, read_only=True, data_only=True)
            ws = wb.active
            for row in ws.iter_rows(values_only=True):
                if row and column_index < len(row) and row[column_index] is not None:
                    val = str(row[column_index]).strip()
                    if val:
                        raw.append(val)
            wb.close()
        except ImportError:
            raw = read_styles_from_xlsx_stdlib(input_path, column_index=column_index)
    elif suffix == ".csv":
        with input_path.open("r", encoding="utf-8-sig", newline="") as f:
            for row in csv.reader(f):
                if row and column_index < len(row) and row[column_index].strip():
                    raw.append(row[column_index].strip())
    else:
        for line in input_path.read_text(encoding="utf-8-sig").splitlines():
            if line.strip():
                raw.append(line.strip())

    # Drop common header labels if present on row 1
    header_words = {
        "style",
        "style name",
        "style_name",
        "stylename",
        "style no",
        "style no.",
        "order",
        "ma hang",
        "mã hàng",
    }
    if raw and raw[0].strip().lower() in header_words:
        raw = raw[1:]

    # Deduplicate while preserving order
    seen: set[str] = set()
    result: list[str] = []
    for item in raw:
        if item not in seen:
            seen.add(item)
            result.append(item)
    return result


def pick_input_file_dialog() -> Optional[Path]:
    """Open a native file picker on Windows/macOS/Linux when --input is omitted."""
    try:
        import tkinter as tk
        from tkinter import filedialog

        root = tk.Tk()
        root.withdraw()
        root.attributes("-topmost", True)
        selected = filedialog.askopenfilename(
            title="Chon file Excel danh sach ma hang (Style_name.xlsx)",
            filetypes=[
                ("Excel / CSV / Text", "*.xlsx *.xlsm *.csv *.txt"),
                ("All files", "*.*"),
            ],
        )
        root.destroy()
        return Path(selected) if selected else None
    except Exception:
        return None


def all_frames(page: Any) -> list[Any]:
    """Return page + all child frames, main frame first."""
    frames = []
    try:
        for fr in page.frames:
            frames.append(fr)
    except Exception:
        pass
    return frames


def dump_dom_diagnostics(page: Any, out_path: Path, label: str = "inspect") -> None:
    """Save a sanitized snapshot of frames, inputs, buttons, and table headers for debugging."""
    snapshot: dict[str, Any] = {
        "captured_at": datetime.now().isoformat(),
        "label": label,
        "page_url": page.url,
        "page_title": "",
        "frames": [],
    }
    try:
        snapshot["page_title"] = page.title()
    except Exception:
        pass

    js_probe = """
    () => {
      const vis = (el) => {
        const r = el.getBoundingClientRect();
        const st = window.getComputedStyle(el);
        return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none';
      };
      const inputs = Array.from(document.querySelectorAll('input, textarea, select'))
        .filter(el => el.type !== 'password' && el.type !== 'hidden')
        .slice(0, 60)
        .map(el => ({
          tag: el.tagName.toLowerCase(),
          type: el.type || '',
          id: el.id || '',
          name: el.name || '',
          placeholder: el.placeholder || '',
          title: el.title || '',
          className: (el.className || '').toString().slice(0, 80),
          visible: vis(el),
          label: el.labels && el.labels[0] ? el.labels[0].innerText.trim().slice(0, 60) : ''
        }));
      const buttons = Array.from(document.querySelectorAll('button, input[type=button], input[type=submit], a'))
        .filter(el => vis(el))
        .map(el => ({
          tag: el.tagName.toLowerCase(),
          id: el.id || '',
          text: (el.innerText || el.value || el.title || '').trim().replace(/\\s+/g, ' ').slice(0, 80),
          className: (el.className || '').toString().slice(0, 80),
          onclick: (el.getAttribute('onclick') || '').slice(0, 120),
          href: (el.getAttribute('href') || '').slice(0, 120)
        }))
        .filter(b => b.text || b.id)
        .slice(0, 100);
      const tables = Array.from(document.querySelectorAll('table'))
        .filter(t => vis(t))
        .slice(0, 15)
        .map(t => ({
          id: t.id || '',
          className: (t.className || '').toString().slice(0, 80),
          rows: t.rows.length,
          headers: Array.from(t.querySelectorAll('th')).slice(0, 20).map(th => th.innerText.trim().slice(0, 50))
        }));
      return { url: location.href, title: document.title, inputs, buttons, tables };
    }
    """

    for idx, fr in enumerate(all_frames(page)):
        try:
            info = fr.evaluate(js_probe)
            info["frame_index"] = idx
            info["frame_name"] = fr.name
            snapshot["frames"].append(info)
        except Exception as exc:
            snapshot["frames"].append(
                {"frame_index": idx, "frame_name": getattr(fr, "name", ""), "url": getattr(fr, "url", ""), "error": str(exc)}
            )

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[DIAG] Saved DOM diagnostics to: {out_path}")


def launch_browser_context(playwright: Any, cfg: dict[str, Any], base_dir: Path, headless: bool = False) -> Any:
    profile_dir = base_dir / cfg["profile_dir"]
    profile_dir.mkdir(parents=True, exist_ok=True)

    browser_pref = (cfg.get("browser") or "auto").lower()
    channels = (
        ["msedge", "chrome", None]
        if browser_pref == "auto"
        else [None if browser_pref == "chromium" else browser_pref]
    )

    last_err: Optional[Exception] = None
    for ch in channels:
        try:
            kwargs: dict[str, Any] = {
                "user_data_dir": str(profile_dir),
                "headless": headless,
                "accept_downloads": True,
                "viewport": None if not headless else {"width": 1440, "height": 900},
                "args": [] if headless else ["--start-maximized"],
            }
            if ch:
                kwargs["channel"] = ch
            ctx = playwright.chromium.launch_persistent_context(**kwargs)
            print(f"[INFO] Browser launched ({ch or 'playwright-chromium'}, headless={headless}).")
            return ctx
        except Exception as exc:
            last_err = exc
    raise RuntimeError(
        f"Failed to launch browser. Run `playwright install chromium` or install Edge/Chrome. Last error: {last_err}"
    )


def wait_for_login(page: Any, login_url: str) -> None:
    print(f"[STEP] Opening CM1: {login_url}")
    page.goto(login_url, wait_until="domcontentloaded", timeout=60000)

    print("\n" + "=" * 68)
    print("  HAY DANG NHAP CM1 TREN CUA SO TRINH DUYET VUA MO")
    print("  (Nhap Domain User / Password hoac quet QR login)")
    print("  Sau khi da vao man hinh chinh, quay lai day va nhan ENTER.")
    print("=" * 68)
    input(">>> Nhan ENTER sau khi dang nhap thanh cong: ")


def find_and_click_menu(page: Any, parent_text: str, item_text: str, timeout_ms: int) -> bool:
    """Locate and click 'Style Bulletin - Comp.' across main page and all frames."""
    print(f"[STEP] Navigating to '{parent_text}' -> '{item_text}' ...")

    def try_click_item() -> bool:
        for fr in all_frames(page):
            loc = fr.get_by_text(item_text, exact=False)
            try:
                count = loc.count()
            except Exception:
                count = 0
            for i in range(count):
                el = loc.nth(i)
                try:
                    if el.is_visible():
                        el.click(timeout=5000)
                        return True
                except Exception:
                    continue
        return False

    if try_click_item():
        page.wait_for_timeout(1200)
        return True

    # Try expanding parent folder "Style Bulletin" first
    for fr in all_frames(page):
        loc = fr.get_by_text(parent_text, exact=False)
        try:
            count = loc.count()
        except Exception:
            count = 0
        for i in range(count):
            el = loc.nth(i)
            try:
                if el.is_visible():
                    el.click(timeout=5000)
                    page.wait_for_timeout(800)
                    if try_click_item():
                        page.wait_for_timeout(1200)
                        return True
            except Exception:
                continue

    # Poll briefly in case frames are still loading
    deadline = time.time() + (timeout_ms / 1000.0)
    while time.time() < deadline:
        if try_click_item():
            page.wait_for_timeout(1200)
            return True
        page.wait_for_timeout(500)

    return False


def find_search_input(page: Any, custom_selector: str) -> tuple[Optional[Any], Optional[Any]]:
    """Return (frame, locator) for the style search input."""
    frames = all_frames(page)

    if custom_selector:
        for fr in frames:
            loc = fr.locator(custom_selector).first
            try:
                if loc.count() > 0 and loc.is_visible():
                    return fr, loc
            except Exception:
                continue

    # Heuristic selectors ordered from most specific to general
    candidate_selectors = [
        "input[id*='Style' i]:not([type='hidden']):not([type='checkbox']):not([type='radio'])",
        "input[name*='Style' i]:not([type='hidden']):not([type='checkbox']):not([type='radio'])",
        "input[placeholder*='Style' i]",
        "input[id*='Search' i]:not([type='hidden']):not([type='button']):not([type='submit'])",
        "input[name*='Search' i]:not([type='hidden']):not([type='button']):not([type='submit'])",
        "input[placeholder*='Search' i]",
        "input[id*='Filter' i]:not([type='hidden'])",
        "input[type='search']",
        "input[type='text']",
    ]

    # Prefer content frames (non-menu frames) first, then main frame
    ordered_frames = sorted(
        frames,
        key=lambda f: (
            0 if any(k in (f.url or "").lower() for k in ("bulletin", "comp", "style", "list", "main")) else 1,
            0 if f != page.main_frame else 1,
        ),
    )

    for sel in candidate_selectors:
        for fr in ordered_frames:
            try:
                locs = fr.locator(sel)
                cnt = min(locs.count(), 15)
                for i in range(cnt):
                    el = locs.nth(i)
                    if el.is_visible() and el.is_enabled():
                        return fr, el
            except Exception:
                continue

    return None, None


def trigger_search(frame: Any, input_loc: Any, style_name: str, custom_btn_selector: str) -> None:
    input_loc.click()
    input_loc.fill("")
    input_loc.fill(style_name)

    if custom_btn_selector:
        btn = frame.locator(custom_btn_selector).first
        if btn.count() > 0 and btn.is_visible():
            btn.click()
            return

    # Try pressing Enter first; also click Search/Query/Find button if visible
    input_loc.press("Enter")
    frame.wait_for_timeout(400)

    btn_candidates = [
        "button:has-text('Search')",
        "input[type='submit'][value*='Search' i]",
        "input[type='button'][value*='Search' i]",
        "button:has-text('Query')",
        "input[value*='Query' i]",
        "button:has-text('Find')",
        "input[value*='Find' i]",
        "button:has-text('Filter')",
        "a:has-text('Search')",
    ]
    for sel in btn_candidates:
        try:
            btn = frame.locator(sel).first
            if btn.count() > 0 and btn.is_visible():
                btn.click()
                return
        except Exception:
            continue


def locate_style_row(page: Any, style_name: str, strip_suffix_fallback: bool) -> tuple[Optional[Any], Optional[Any], str]:
    """Find the table row containing style_name across all frames."""
    candidates = [style_name]
    if strip_suffix_fallback:
        base = re.sub(r"\([^)]*\)\s*$", "", style_name).strip()
        if base and base != style_name:
            candidates.append(base)

    for target in candidates:
        for fr in all_frames(page):
            try:
                rows = fr.locator("tr").filter(has_text=target)
                cnt = rows.count()
                for i in range(cnt):
                    r = rows.nth(i)
                    # Skip outer layout wrapper tables that contain nested tables
                    if r.locator("table").count() > 0:
                        continue
                    if r.is_visible():
                        return fr, r, target
            except Exception:
                continue
    return None, None, style_name


def click_paper_icon_in_row(
    context: Any, page: Any, row_frame: Any, row_loc: Any, custom_icon_selector: str
) -> tuple[Any, bool]:
    """
    Click the document/paper icon inside the order row.
    Returns (target_page, opened_new_tab).
    """
    icon_loc = None

    if custom_icon_selector:
        cand = row_loc.locator(custom_icon_selector).first
        if cand.count() > 0 and cand.is_visible():
            icon_loc = cand

    if icon_loc is None:
        selectors = [
            "a:has(img)",
            "input[type='image']",
            "button:has(img)",
            "img[onclick]",
            "img",
            "a[title*='View' i]",
            "a[title*='Detail' i]",
            "a[title*='Open' i]",
            "a[title*='Bulletin' i]",
            "button[title*='View' i]",
            "a",
            "button",
        ]
        for sel in selectors:
            try:
                cands = row_loc.locator(sel)
                cnt = min(cands.count(), 10)
                for i in range(cnt):
                    el = cands.nth(i)
                    if el.is_visible():
                        icon_loc = el
                        break
                if icon_loc is not None:
                    break
            except Exception:
                continue

    if icon_loc is None:
        raise RuntimeError("Could not find the document/paper icon in the matched row.")

    pages_before = len(context.pages)
    try:
        with context.expect_page(timeout=4000) as new_page_info:
            icon_loc.click()
        new_page = new_page_info.value
        new_page.wait_for_load_state("domcontentloaded", timeout=20000)
        new_page.wait_for_timeout(800)
        return new_page, True
    except Exception:
        # Either it didn't open a new tab (same-page / modal / iframe) or popup opened slightly after
        page.wait_for_timeout(1200)
        if len(context.pages) > pages_before:
            new_page = context.pages[-1]
            new_page.wait_for_load_state("domcontentloaded", timeout=20000)
            return new_page, True
        return page, False


def find_excel_button(target_page: Any, excel_text: str, custom_selector: str) -> Optional[Any]:
    frames = all_frames(target_page)

    if custom_selector:
        for fr in frames:
            try:
                loc = fr.locator(custom_selector).first
                if loc.count() > 0 and loc.is_visible():
                    return loc
            except Exception:
                continue

    selectors = [
        f"button:has-text('{excel_text}')",
        f"input[type='button'][value='{excel_text}']",
        f"input[type='submit'][value='{excel_text}']",
        f"input[value*='{excel_text}' i]",
        f"a:has-text('{excel_text}')",
        f"[role='button']:has-text('{excel_text}')",
    ]
    for sel in selectors:
        for fr in frames:
            try:
                locs = fr.locator(sel)
                cnt = min(locs.count(), 10)
                for i in range(cnt):
                    el = locs.nth(i)
                    if el.is_visible():
                        return el
            except Exception:
                continue
    return None


def close_or_return_to_list(target_page: Any, main_page: Any, opened_new_tab: bool) -> None:
    if opened_new_tab:
        try:
            target_page.close()
        except Exception:
            pass
        return

    # Check if there is a modal close button first
    close_selectors = [
        "button:has-text('Close')",
        "input[value='Close']",
        "button[title='Close']",
        ".ui-dialog-titlebar-close",
        ".x-tool-close",
        ".close",
    ]
    for fr in all_frames(main_page):
        for sel in close_selectors:
            try:
                btn = fr.locator(sel).last
                if btn.count() > 0 and btn.is_visible():
                    btn.click()
                    main_page.wait_for_timeout(500)
                    return
            except Exception:
                continue

    # Fallback: browser back
    try:
        main_page.go_back(wait_until="domcontentloaded", timeout=15000)
        main_page.wait_for_timeout(800)
    except Exception:
        pass


def download_single_style(
    context: Any,
    main_page: Any,
    style_name: str,
    output_dir: Path,
    cfg: dict[str, Any],
) -> tuple[bool, str]:
    selectors = cfg.get("selectors", {})
    timeout_ms = int(cfg.get("timeout_ms", 20000))
    dl_timeout_ms = int(cfg.get("download_timeout_ms", 45000))

    search_frame, search_input = find_search_input(main_page, selectors.get("search_input", ""))
    if search_input is not None and search_frame is not None:
        trigger_search(search_frame, search_input, style_name, selectors.get("search_button", ""))
        main_page.wait_for_timeout(1200)
    else:
        print(f"  [WARN] Search input not found; scanning visible rows for '{style_name}'...")

    # Wait for row to appear
    row_frame = None
    row_loc = None
    matched_text = style_name
    deadline = time.time() + (timeout_ms / 1000.0)
    while time.time() < deadline:
        row_frame, row_loc, matched_text = locate_style_row(
            main_page, style_name, bool(cfg.get("strip_size_suffix_fallback", True))
        )
        if row_loc is not None:
            break
        main_page.wait_for_timeout(400)

    if row_loc is None or row_frame is None:
        return False, "NOT_FOUND_IN_LIST"

    if matched_text != style_name:
        print(f"  [INFO] Matched via base style '{matched_text}'")

    target_page, opened_new_tab = click_paper_icon_in_row(
        context, main_page, row_frame, row_loc, selectors.get("row_open_icon", "")
    )

    try:
        excel_btn = None
        deadline = time.time() + (timeout_ms / 1000.0)
        while time.time() < deadline:
            excel_btn = find_excel_button(
                target_page, cfg.get("excel_button_text", "Excel"), selectors.get("excel_button", "")
            )
            if excel_btn is not None:
                break
            target_page.wait_for_timeout(400)

        if excel_btn is None:
            return False, "EXCEL_BUTTON_NOT_FOUND"

        with target_page.expect_download(timeout=dl_timeout_ms) as dl_info:
            excel_btn.click()
        download = dl_info.value

        suggested = download.suggested_filename or f"{sanitize_filename(style_name)}.xlsx"
        ext = Path(suggested).suffix or ".xlsx"
        dest_path = output_dir / f"{sanitize_filename(style_name)}{ext}"
        if dest_path.exists():
            ts = datetime.now().strftime("%H%M%S")
            dest_path = output_dir / f"{sanitize_filename(style_name)}_{ts}{ext}"

        download.save_as(str(dest_path))
        return True, str(dest_path)
    finally:
        close_or_return_to_list(target_page, main_page, opened_new_tab)


def write_summary_csv(results: list[dict[str, str]], output_dir: Path) -> Path:
    report_path = output_dir / f"download_report_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv"
    with report_path.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=["style_name", "status", "detail"])
        writer.writeheader()
        writer.writerows(results)
    return report_path


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Batch download Style Bulletin - Comp. Excel files from CM1.")
    p.add_argument("--input", "-i", type=Path, help="Path to Excel (.xlsx), CSV, or TXT file containing style names.")
    p.add_argument("--column", "-c", type=int, default=0, help="0-based column index for style names (default: 0).")
    p.add_argument("--output", "-o", type=Path, help="Output folder for downloaded Excel files.")
    p.add_argument("--config", type=Path, default=DEFAULT_CONFIG_PATH, help="Path to config.json.")
    p.add_argument("--url", help="Override CM1 login URL.")
    p.add_argument(
        "--skip-menu",
        action="store_true",
        help="Skip clicking 'Style Bulletin - Comp.' (use if you already navigated there manually).",
    )
    p.add_argument(
        "--inspect",
        action="store_true",
        help="After login, save a sanitized DOM snapshot (frames, inputs, buttons, tables) and exit.",
    )
    p.add_argument(
        "--no-login-prompt",
        action="store_true",
        help="Do not pause for ENTER after opening the URL (useful for automated tests).",
    )
    p.add_argument(
        "--headless",
        action="store_true",
        help="Run browser in headless mode (useful for automated tests).",
    )
    return p.parse_args()


def main() -> int:
    args = parse_args()
    base_dir = Path(__file__).resolve().parent
    cfg = load_config(args.config)
    if args.url:
        cfg["login_url"] = args.url

    output_dir = args.output.resolve() if args.output else (base_dir / cfg["output_dir"]).resolve()
    output_dir.mkdir(parents=True, exist_ok=True)

    styles: list[str] = []
    if not args.inspect:
        input_path = args.input
        if input_path is None:
            input_path = pick_input_file_dialog()
            if input_path is None:
                print("[ERROR] No input file selected. Pass --input Style_name.xlsx")
                return 2
        styles = read_styles(input_path, column_index=args.column)
        if not styles:
            print(f"[ERROR] No style names found in {input_path}")
            return 2
        print(f"[INFO] Loaded {len(styles)} style(s) from {input_path}:")
        for idx, s in enumerate(styles, 1):
            print(f"  {idx}. {s}")

    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("[ERROR] Playwright is not installed.")
        print("Run:  pip install playwright")
        print("Then: playwright install chromium")
        return 1

    with sync_playwright() as p:
        context = launch_browser_context(p, cfg, base_dir, headless=args.headless)
        page = context.pages[0] if context.pages else context.new_page()

        try:
            if args.no_login_prompt:
                page.goto(cfg["login_url"], wait_until="domcontentloaded", timeout=60000)
            else:
                wait_for_login(page, cfg["login_url"])

            if args.inspect:
                diag_path = output_dir / f"debug_dom_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
                dump_dom_diagnostics(page, diag_path, label="manual_inspect")
                print("[DONE] Inspect complete. You can share the JSON file to fine-tune selectors.")
                return 0

            if not args.skip_menu:
                ok_menu = find_and_click_menu(
                    page,
                    cfg.get("menu_parent_text", "Style Bulletin"),
                    cfg.get("menu_item_text", "Style Bulletin - Comp."),
                    int(cfg.get("timeout_ms", 20000)),
                )
                if not ok_menu:
                    diag_path = output_dir / "debug_menu_not_found.json"
                    dump_dom_diagnostics(page, diag_path, label="menu_not_found")
                    print(
                        "[WARN] Could not auto-click 'Style Bulletin - Comp.'.\n"
                        "       Please click 'Style Bulletin - Comp.' manually in the browser, then press ENTER."
                    )
                    if not args.no_login_prompt:
                        input(">>> Nhan ENTER sau khi da mo trang Style Bulletin - Comp.: ")

            results: list[dict[str, str]] = []
            dumped_on_fail = False
            for idx, style in enumerate(styles, 1):
                print(f"\n[{idx}/{len(styles)}] Processing: {style}")
                try:
                    ok, detail = download_single_style(context, page, style, output_dir, cfg)
                except Exception as exc:
                    ok, detail = False, f"ERROR: {exc}"

                status = "OK" if ok else "FAILED"
                print(f"  -> {status}: {detail}")
                results.append({"style_name": style, "status": status, "detail": detail})

                if not ok and not dumped_on_fail:
                    dump_dom_diagnostics(page, output_dir / "debug_last_failure.json", label=f"fail_{style}")
                    dumped_on_fail = True

                delay = float(cfg.get("delay_between_styles_sec", 0.8))
                if delay > 0 and idx < len(styles):
                    time.sleep(delay)

            report_path = write_summary_csv(results, output_dir)
            ok_count = sum(1 for r in results if r["status"] == "OK")
            print("\n" + "=" * 68)
            print(f"  HOAN TAT: {ok_count}/{len(results)} don hang da tai thanh cong.")
            print(f"  Thu muc luu file : {output_dir}")
            print(f"  Bao cao ket qua  : {report_path}")
            print("=" * 68)
            return 0 if ok_count == len(results) else 3
        finally:
            context.close()


if __name__ == "__main__":
    sys.exit(main())
