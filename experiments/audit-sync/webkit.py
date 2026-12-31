"""Static export on an intercepted, synthetic origin. No network passthrough."""
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
import re

root = Path("out").resolve()
session_key = re.search(r'SESSION_KEY = "([^"]+)"', Path("app/tmb-session.ts").read_text())[1]
url = "https://audit.invalid/computo-aac/"

def serve(route):
    req = route.request
    path = urlsplit(req.url).path
    if req.url.startswith(url):
        file = (root / (path[len("/computo-aac/"):] or "index.html")).resolve()
        if root in file.parents and file.is_file():
            return route.fulfill(path=file)
    return route.abort()

with sync_playwright() as p:
    browser = p.webkit.launch()
    ctx = browser.new_context(**p.devices["iPhone 13"], service_workers="block")
    ctx.route("**/*", serve)
    a, b = ctx.new_page(), ctx.new_page()
    errors = []
    a.on("pageerror", lambda e: errors.append(str(e)))
    a.add_init_script("localStorage.setItem('metro-year-2021','synthetic-private')")
    a.goto(url)
    a.get_by_text("Dades antigues en aquest navegador").wait_for()
    assert "synthetic-private" not in a.locator("body").inner_text()
    a.get_by_text("Continua sense importar-les").click()
    a.wait_for_selector("input", state="attached", timeout=15000)
    b.goto(url)
    b.get_by_text("Tanca l’altra pestanya",exact=False).wait_for()
    assert b.locator("input").count()==0
    assert a.evaluate("document.documentElement.scrollWidth <= innerWidth")
    b.evaluate("(key)=>localStorage.setItem(key,JSON.stringify({access_token:'synthetic',expires_at:4000000000}))",session_key)
    a.get_by_text("Sessió canviada",exact=False).wait_for(timeout=5000)
    assert a.locator("input").count()==0
    b.evaluate("(key)=>localStorage.removeItem(key)", session_key)
    b.reload()
    b.get_by_text("Dades antigues en aquest navegador").wait_for()
    assert b.evaluate("localStorage.getItem('metro-year-2021')")=="synthetic-private"
    assert not errors, errors
    print("WebKit",browser.version,"mobile guest rendered, no page overflow, legacy preserved, single writer, token lock and transfer")
    browser.close()
