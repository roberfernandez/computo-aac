"""Static Next export, synthetic sessions, intercepted HTTP only. No device or SAP."""
import json
import re
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

root = Path("out").resolve()
base = "https://local.invalid/computo-aac/"
key = re.search(r'SESSION_KEY = "([^"]+)"', Path("app/tmb-session.ts").read_text())[1]
uid = "00000000-0000-4000-8000-000000000001"

def check(browser, platform, agent, admin):
    ctx = browser.new_context(user_agent=agent, viewport={"width":390 if platform=="Android" else 1152,"height":850},
                              has_touch=platform!="Windows", service_workers="block")
    attempted = []
    def serve(route):
        req = route.request
        path = urlsplit(req.url).path
        if req.url.startswith(base):
            file = (root / (path[len("/computo-aac/"):] or "index.html")).resolve()
            if root in file.parents and file.is_file():
                return route.fulfill(path=file)
        if path.endswith("/sap-admin-ticket"):
            attempted.append(req.post_data_json)
            return route.fulfill(status=403,json={"error":"synthetic stop"})
        if path=="/auth/v1/user":
            return route.fulfill(json={"id":uid,"app_metadata":{"computo_sap_admin":admin}})
        if path.endswith("/solicitudes_acceso"):
            return route.fulfill(json=[{"user_id":uid,"estado":"aprobado"}])
        if path.startswith("/rest/"):
            return route.fulfill(json=[])
        return route.abort()
    ctx.route("**/*",serve)
    page=ctx.new_page()
    page.set_default_timeout(12000)
    page.add_init_script(f"""localStorage.setItem({json.dumps(key)},JSON.stringify({{access_token:'synthetic',expires_at:4000000000}}));
        localStorage.setItem('metro-profile-v2',JSON.stringify({{contract:'85.81',turn:'T8',fiestaLetter:'M'}}));""")
    # Chromium has_touch exposes one touch point. Desktop-mode iPads are multi-touch.
    if platform=="iPad":
        page.add_init_script("Object.defineProperty(navigator, 'maxTouchPoints', {get:()=>5})")
    page.goto(base)
    page.locator("#sap-pilot").wait_for()
    page.keyboard.press("Escape")
    short=page.get_by_text("Prova curta · només octubre de 2026")
    if platform=="Windows":
        page.get_by_text("Instal·lar el pont de prova",exact=False).click()
        assert page.locator('a[href$=".exe"]').is_visible()
        page.evaluate("window.postMessage({source:'computo-sap-chrome-v1',type:'ready',version:'0.1.1'},location.origin)")
        page.get_by_text("La detecció no confirma",exact=False).wait_for()
        assert not page.locator('a[href$=".exe"]').count()
    elif platform=="iPad":
        page.evaluate("window.postMessage({source:'computo-sap-chrome-v1',type:'ready'},location.origin)")
        page.evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))")
        page.get_by_text("Recupera la còpia privada del teu compte",exact=False).first.wait_for()
        page.get_by_text("iPhone/iPad no disposen",exact=False).wait_for()
        assert not page.locator('a[href$=".exe"],a[href$=".apk"]').count()
    elif admin:
        short.click()
        page.wait_for_function("document.body.innerText.includes('synthetic stop')")
    if platform=="Android" and admin:
        assert attempted==[{"action":"issue","year":2026,"scope":"october-test"}]
    else:
        assert not short.count() and not attempted
    print(platform,"pilot" if admin else "approved","OK",flush=True)
    ctx.close()

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path="/usr/bin/chromium")
    for pilot in [True,False]:
        check(browser,"Android","Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile",pilot)
    check(browser,"Windows","Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0",True)
    check(browser,"iPad","Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Safari/605.1",True)
    browser.close()
