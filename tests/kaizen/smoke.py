#!/usr/bin/env python3
"""Turnkey Playwright smoke test for kaizen/Kaizen.html (zero external data needed)."""
import os, pathlib, sys
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
HTML = (ROOT / 'kaizen' / 'Kaizen.html').resolve().as_uri()

def launch_browser(p):
    exe = os.environ.get('CHROMIUM')
    if exe:
        return p.chromium.launch(executable_path=exe)
    for ch in ('msedge', 'chrome', None):
        try:
            return p.chromium.launch(channel=ch) if ch else p.chromium.launch()
        except Exception:
            continue
    raise RuntimeError('No Chromium/Edge/Chrome executable found')

def main():
    errors = []
    with sync_playwright() as p:
        browser = launch_browser(p)
        page = browser.new_page(viewport={'width': 1366, 'height': 860})
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)

        page.goto(HTML, wait_until='domcontentloaded')

        # 1. Login as IED Officer (local mode)
        page.fill('#lgId', '226387')
        page.fill('#lgName', 'Ta Thi Thu Trang')
        page.select_option('#lgRole', 'officer')
        page.select_option('#lgPu', 'PU5')
        page.click('#lgStart')
        page.wait_for_selector('#fProj')

        # 2. Fill Kaizen Detail Form (6-month SAH -> Token/Quarterly)
        page.fill('#fProj', 'Combine OPN 34/35 test kaizen')
        page.fill('[data-oi="0"][data-ok="code"]', 'NKLGOLAT2106')
        page.fill('[data-oi="0"][data-ok="smv"]', '1.20')
        page.fill('#fSamA', '0.70')
        page.fill('#fQty', '20000')

        strip_txt = page.locator('#metricsStrip').inner_text()
        assert 'Token/Quarterly' in strip_txt, f'Expected Token/Quarterly, got: {strip_txt}'

        # Submit to Supervisor
        page.click('#btnSubmit')
        page.wait_for_selector('[data-rev]')

        # 3. Switch role to Supervisor, review & approve -> auto KP number
        page.click('#roleBar button[data-role="sup"]')
        page.click('[data-rev]')
        page.wait_for_selector('#dBtnApp')
        page.click('#dBtnApp')
        page.wait_for_timeout(200)

        # 4. Check Kaizen Summary tab
        page.click('#navTabs button[data-tab="summary"]')
        sum_txt = page.locator('#main').inner_text()
        assert 'KP-0001.' in sum_txt, f'Expected auto KP-0001.YYYY in summary, got: {sum_txt[:400]}'
        assert 'Combine OPN 34/35 test kaizen' in sum_txt

        # 5. Check Dashboard & Awardees tab
        page.click('#navTabs button[data-tab="dash"]')
        dash_txt = page.locator('#main').inner_text()
        assert '166.67' in dash_txt, f'Expected 166.67 SAH in dashboard, got: {dash_txt[:400]}'

        # 6. Toggle EN/VI language
        page.click('header .lang button[data-lang="en"]')
        assert 'Kaizen Management' in page.locator('header h1').inner_text()
        page.click('header .lang button[data-lang="vi"]')
        assert 'Quản lý Kaizen' in page.locator('header h1').inner_text()

        browser.close()

    if errors:
        print('CONSOLE/PAGE ERRORS:', errors)
        sys.exit(1)
    print('Playwright smoke test PASSED (0 console/page errors)!')

if __name__ == '__main__':
    main()
