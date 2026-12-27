"""Phone-size check of the app: live refresh, GPS, back button, offline. Needs: pip install playwright; playwright install chromium
Run: python tools/check_app.py https://liorda.github.io/where-to-fish/"""
import os,json,sys,tempfile,pathlib
URL=sys.argv[1] if len(sys.argv)>1 else "http://localhost:8124/"; OUT=pathlib.Path(tempfile.mkdtemp()); print("screenshots in",OUT)
from playwright.sync_api import sync_playwright
px=os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
with sync_playwright() as p:
    b=p.chromium.launch(proxy=dict(server=px,bypass="localhost") if px else None)
    c=b.new_context(viewport=dict(width=390,height=780),device_scale_factor=1.5,is_mobile=True,has_touch=True,ignore_https_errors=bool(px),geolocation=dict(latitude=38.58,longitude=-121.49),permissions=["geolocation"],service_workers="allow"); g=c.new_page(); er=[]
    g.on("pageerror",lambda e:er.append(str(e))); g.on("console",lambda m:er.append(m.text[:160]) if m.type=="error" else None)
    import time; t=time.time(); g.goto(URL); g.wait_for_selector(".row",timeout=110000); print("first list",round(time.time()-t,1),"s",g.inner_text("#town"),g.inner_text("#count"),g.inner_text("#age"))
    g.wait_for_function("!document.getElementById('age').textContent.includes('Updating')",timeout=110000); print("all done",round(time.time()-t,1),g.inner_text("#age")); g.wait_for_timeout(500); g.screenshot(path=str(OUT/"p1.png"))
    D=g.evaluate("caches.open('fish-live').then(c=>c.match('last.json')).then(r=>r.json())"); print("fails",D['fails'],"no wx",[s['id'] for s in D['spots'] if not s.get('wx')],"no sea",[s['id'] for s in D['spots'] if s['t']=='surf' and not s.get('sea')],"fc",len(D['fc']),"fresh",D['fresh'])
    g.click(".row"); g.wait_for_timeout(500); g.screenshot(path=str(OUT/"p2.png")); g.go_back(); g.wait_for_timeout(500); print("back closes panel",not g.evaluate("document.getElementById('sheet').classList.contains('up')"),g.url)
    g.click("#where"); g.wait_for_timeout(300); g.screenshot(path=str(OUT/"p3.png")); g.fill("#q","Fresno"); g.click("#hits button"); g.wait_for_timeout(500); print("manual",g.inner_text("#town"),"follow",g.evaluate("JSON.parse(localStorage.fish1).follow"))
    c.set_offline(True); g.reload(); g.wait_for_selector(".row",timeout=20000); g.wait_for_timeout(600); print("offline:",g.inner_text("#town"),g.inner_text("#age")); g.screenshot(path=str(OUT/"p4.png")); print("errors",[e for e in er if 'ERR_INTERNET' not in e][:6]); b.close()
