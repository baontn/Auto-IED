#!/usr/bin/env python3
"""Capture manual screenshots for SAM Saving V1.6.0 into manual/img/ss-*.png.

Uses headless Google Chrome via Playwright and a synthetic demo workbook
(virtual_sam_saving_demo.xlsx) so no real company data is exposed.
"""
import functools
import http.server
import socketserver
import threading
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "manual" / "img"
DEMO_XLSX = Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/"
    "cd1f3f42-ec89-4d3e-9863-d15dc0105a8f/scratch/virtual_sam_saving_demo.xlsx"
)


def start_server(directory: Path):
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(directory))
    handler.log_message = lambda *args, **kwargs: None
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, port


def clear_toasts(page):
    page.evaluate("() => { const l = document.getElementById('log'); if (l) l.innerHTML = ''; }")
    time.sleep(0.15)


def main():
    assert DEMO_XLSX.exists(), f"Missing demo workbook: {DEMO_XLSX}"
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    httpd, port = start_server(ROOT)
    url = f"http://127.0.0.1:{port}/sam-saving/SamSaving.html"
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(
                executable_path="/usr/bin/google-chrome",
                headless=True,
                args=["--no-sandbox", "--disable-gpu"],
            )
            ctx = browser.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
            page = ctx.new_page()
            page.goto(url, wait_until="networkidle")
            time.sleep(0.4)

            # Ensure English UI for crisp universal manual screenshots
            en_btn = page.locator("#login .lang button[data-lang='en']")
            if en_btn.count() > 0:
                en_btn.click()
                time.sleep(0.2)

            # 1. Login / Setup screen
            page.fill("#lgName", "Demo IE")
            if page.locator("#lgPu").count() > 0:
                page.select_option("#lgPu", "PU2 Intimate")
            clear_toasts(page)
            page.locator("#login .modal").screenshot(path=str(OUT_DIR / "ss-01-login.png"))
            print("Captured ss-01-login.png")

            # Enter Quick Local Test mode
            page.click("#lgQuick")
            page.wait_for_selector("#login", state="hidden", timeout=5000)
            time.sleep(0.3)

            # Load synthetic demo workbook via hidden file input #hiddenDbInput
            page.set_input_files("#hiddenDbInput", str(DEMO_XLSX))
            time.sleep(1.2)
            clear_toasts(page)

            # 2. Style Saving workspace: pick first New Style in sidebar and apply proposals/rules
            first_style = page.locator("#list .item").first
            if first_style.count() > 0:
                first_style.click()
                time.sleep(0.4)
                btn_prop = page.locator("#work button:has-text('Apply All Proposed')")
                if btn_prop.count() > 0:
                    btn_prop.first.click()
                    time.sleep(0.2)
                btn_rules = page.locator("#work button:has-text('Apply Standard Rules')")
                if btn_rules.count() > 0:
                    btn_rules.first.click()
                    time.sleep(0.2)
            clear_toasts(page)
            page.screenshot(path=str(OUT_DIR / "ss-02-saving.png"))
            print("Captured ss-02-saving.png")

            # Send to Main PU (PU1) for Review, then switch to PU1 in Settings to show Main PU Review approval buttons
            btn_send = page.locator("#btnSendReview")
            if btn_send.count() > 0:
                btn_send.click()
                time.sleep(0.4)
            page.click("#btnSettings")
            time.sleep(0.2)
            page.select_option("#stPu", "PU1")
            page.click("#stClose")
            time.sleep(0.2)
            page.click('button[data-tab="reviews"]')
            time.sleep(0.4)
            clear_toasts(page)
            page.screenshot(path=str(OUT_DIR / "ss-09-reviews.png"))
            print("Captured ss-09-reviews.png")

            # 3. Code Library tab
            page.click('button[data-tab="library"]')
            time.sleep(0.4)
            clear_toasts(page)
            page.screenshot(path=str(OUT_DIR / "ss-03-library.png"))
            print("Captured ss-03-library.png")

            # 4. Dashboard tab (All Departments)
            page.click('button[data-tab="dashboard"]')
            time.sleep(0.5)
            page.set_viewport_size({"width": 1440, "height": 1120})
            time.sleep(0.3)
            clear_toasts(page)
            page.screenshot(path=str(OUT_DIR / "ss-04-dashboard.png"))
            print("Captured ss-04-dashboard.png")

            # 5. Dashboard tab (Filtered to Cutting)
            dept_sel = page.locator("#dDept")
            if dept_sel.count() > 0:
                opts = dept_sel.evaluate("el => Array.from(el.options).map(o => o.value)")
                target = "Cutting" if "Cutting" in opts else (opts[1] if len(opts) > 1 else "")
                if target:
                    dept_sel.select_option(target)
                    time.sleep(0.4)
            clear_toasts(page)
            page.screenshot(path=str(OUT_DIR / "ss-05-dashboard-dept.png"))
            print("Captured ss-05-dashboard-dept.png")

            # Reset viewport to 1440x900
            page.set_viewport_size({"width": 1440, "height": 900})
            time.sleep(0.2)

            # 6. Costing Status tab
            page.click('button[data-tab="costing"]')
            time.sleep(0.4)
            clear_toasts(page)
            page.screenshot(path=str(OUT_DIR / "ss-06-costing.png"))
            print("Captured ss-06-costing.png")

            # 7. Style Detail tab
            page.click('button[data-tab="detail"]')
            time.sleep(0.4)
            clear_toasts(page)
            page.screenshot(path=str(OUT_DIR / "ss-07-detail.png"))
            print("Captured ss-07-detail.png")

            # 8. Status tab
            page.click('button[data-tab="status"]')
            time.sleep(0.4)
            clear_toasts(page)
            page.screenshot(path=str(OUT_DIR / "ss-08-status.png"))
            print("Captured ss-08-status.png")

            browser.close()
    finally:
        httpd.shutdown()


if __name__ == "__main__":
    main()
