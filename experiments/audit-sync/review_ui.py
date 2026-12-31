"""Headless functional test. Serve the static export from memory only."""
import base64
import hashlib
import re
import json
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

root = Path("out").resolve()
base = "https://review.invalid/computo-aac/"
unexpected = []


def local(route):
    url = route.request.url
    if not url.startswith(base):
        unexpected.append(urlparse(url).hostname)
        return route.abort()
    path = (root / urlparse(url).path.removeprefix("/computo-aac/")).resolve()
    if path.is_dir():
        path /= "index.html"
    if root not in path.parents or not path.is_file():
        return route.fulfill(status=404, body="")
    if path.suffix == ".html":
        body = path.read_bytes()
        hashes = []
        for script in re.findall(rb"<script[^>]*>(.*?)</script>",body,re.S):
            if script:
                digest = base64.b64encode(hashlib.sha256(script).digest()).decode()
                hashes.append("'sha256-" + digest + "'")
        csp = ("base-uri 'none'; object-src 'none'; frame-ancestors 'none'; "
               "form-action 'none'; connect-src 'self'; "
               "script-src " + base + "_next/static/ " + " ".join(hashes))
        return route.fulfill(body=body, content_type="text/html; charset=utf-8",
                             headers={"Content-Security-Policy": csp})
    route.fulfill(path=path)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    page = browser.new_page(viewport={"width": 390, "height": 844}, service_workers="block")
    page.route("**/*", local)
    page.add_init_script("""window.cspErrors = [];
        document.addEventListener('securitypolicyviolation', e => window.cspErrors.push(e.violatedDirective))""")
    page.goto(base+"revisio/")
    page.get_by_text("Provar amb dades fictícies").click()
    download = page.get_by_role("button", name="Descarregar la proposta")
    download.wait_for()
    assert download.is_disabled()
    for side, expected in enumerate(["FEST", "DCOM"]):
        page.get_by_role("radio").nth(side).check()
        with page.expect_download() as result:
            download.click()
        saved = json.loads(result.value.path().read_text())
        assert saved["plan"]["1"]["days"][0]["status"] == expected
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    page.locator("input[type=file]").set_input_files(
        {"name": "bad.json", "mimeType": "application/json", "buffer": b"{}"})
    page.locator("main").get_by_role("alert").wait_for()
    assert not download.count()
    assert not page.evaluate("window.cspErrors"), page.evaluate("window.cspErrors")
    assert not unexpected
    browser.close()
    print("Both choices, export, invalid input, mobile width and network isolation OK")
