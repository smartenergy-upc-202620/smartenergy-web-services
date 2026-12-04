import json, time, secrets, urllib.request, urllib.error, urllib.parse, re
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
OUT=Path("tf1-public-private-evidence");OUT.mkdir(exist_ok=True)
API="https://smartenergy-tf1-api-gateway-jf5q.onrender.com"
BASE=API+"/api/v1"
PORTAL="https://smartenergy-tf1-portal-ixs6.onrender.com"
BACKUP="https://smartenergy-web-demo-a3ok.onrender.com"
SERVICES={"user":"https://smartenergy-tf1-user-service-jf5q.onrender.com","energy":"https://smartenergy-tf1-energy-monitoring.onrender.com","alert":"https://smartenergy-tf1-alert-service-jf5q.onrender.com"}
A="demo-us08-8e6bf013-3b1";B="demo-us09-8e6bf013-3b1"
results=[]
def passed(label,status=None):
    results.append({"case":label,"status":"PASS","http":status});print("PASS PUBLIC PRIVATE",label,status or "",flush=True)
def request(url,method="GET",body=None,token=None,headers=None):
    h={"Accept":"application/json",**(headers or {})}
    if body is not None:h["Content-Type"]="application/json"
    if token:h["Authorization"]="Bearer "+token
    req=urllib.request.Request(url,data=None if body is None else json.dumps(body).encode(),headers=h,method=method)
    try:
        with urllib.request.urlopen(req,timeout=95) as r:status=r.status;raw=r.read();response_headers=dict(r.headers)
    except urllib.error.HTTPError as e:status=e.code;raw=e.read();response_headers=dict(e.headers)
    try:data=json.loads(raw)
    except (ValueError,UnicodeError):data=raw.decode("utf-8",errors="replace")
    return status,data,response_headers
def check(label,url,expected=200,assertion=None,**kwargs):
    status,data,h=request(url,**kwargs)
    assert status==expected,f"{label}: HTTP {status}, expected {expected}"
    if assertion:assert assertion(data),label+" semantic check"
    passed(label,status)
    return data,h
def login(email,password):
    d,_=check("valid login "+email,BASE+"/auth/login",method="POST",body={"email":email,"password":password},assertion=lambda x:isinstance(x.get("accessToken"),str))
    return d["accessToken"]
try:
    for name,url in SERVICES.items():
        for attempt in range(3):
            try:
                check(name+" readiness",url+"/api/v1/readiness",assertion=lambda d:d.get("database")=="up");break
            except Exception:
                if attempt==2:raise
                time.sleep(5)
    check("gateway readiness",BASE+"/system/readiness",assertion=lambda d:d.get("status")=="ok")
    paths=["/measurements?deviceId="+A,"/measurements/summary?deviceId="+A,"/measurements/estimated-cost?deviceId="+A+"&tariffPerKwh=0.7","/measurements/grouped-history?deviceId="+A+"&granularity=day","/measurements/compare-periods?deviceId="+B+"&baselineFrom=2026-11-08T00:00:00.000Z&baselineTo=2026-11-14T23:59:59.999Z&comparisonFrom=2026-11-15T00:00:00.000Z&comparisonTo=2026-11-21T23:59:59.999Z","/measurements/report?deviceId="+B+"&period=month&referenceDate=2026-11-15T00:00:00.000Z","/measurements/recommendations?deviceId="+A,"/measurements/savings-evaluation?deviceId="+B+"&actionDate=2026-11-15T00:00:00.000Z&windowDays=7"]
    for p in paths+["/alerts","/devices","/admin/users","/admin/devices","/alert-rules","/users/me","/operator/monitoring/access"]:
        check("anonymous denied "+p,BASE+p,401)
    check("direct energy read denied",SERVICES["energy"]+"/api/v1/measurements?deviceId="+A,403)
    check("direct alert read denied",SERVICES["alert"]+"/api/v1/alerts",403)
    check("direct ownership read denied",SERVICES["user"]+"/api/v1/internal/ownership/devices",403)
    check("direct account directory denied",SERVICES["user"]+"/api/v1/internal/ownership/users",403)
    check("anonymous admin assignment denied",BASE+"/admin/devices",401,method="POST",body={"ownerId":"00000000-0000-4000-8000-000000000000","label":"Denied"})
    for origin in [PORTAL,BACKUP]:
        st,_,h=request(BASE+"/devices",method="OPTIONS",headers={"Origin":origin,"Access-Control-Request-Method":"GET","Access-Control-Request-Headers":"authorization"})
        assert st in (200,204) and any(k.lower()=="access-control-allow-origin" and v==origin for k,v in h.items());passed("CORS "+origin,st)
        st,_,h=request(BASE+"/admin/devices",method="OPTIONS",headers={"Origin":origin,"Access-Control-Request-Method":"POST","Access-Control-Request-Headers":"authorization,content-type"})
        assert st in (200,204) and any(k.lower()=="access-control-allow-origin" and v==origin for k,v in h.items());passed("CORS administrative POST "+origin,st)
    d,_=check("OpenAPI private routes",API+"/docs-json",assertion=lambda x:all(p in x["paths"] for p in ["/api/v1/devices","/api/v1/admin/users","/api/v1/admin/devices","/api/v1/measurements/recommendations"]))
    assert d["paths"]["/api/v1/measurements/recommendations"]["get"].get("security")
    (OUT/"openapi.json").write_text(json.dumps(d,indent=2),encoding="utf-8")
    emails=["qa-v110-"+secrets.token_hex(6)+"@example.test" for _ in range(2)]
    passwords=[secrets.token_urlsafe(24) for _ in range(2)]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True)
        page=browser.new_page(viewport={"width":1440,"height":900},device_scale_factor=2)
        errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
        page.goto(PORTAL,wait_until="domcontentloaded",timeout=95000)
        expect(page.locator("#view h1")).to_contain_text("Entiende tu energía.")
        expect(page.locator("#sidebar")).not_to_be_visible()
        page.screenshot(path=str(OUT/"landing.png"),full_page=True);passed("public landing")
        page.evaluate("location.hash='panel'")
        expect(page.locator("#account-login")).to_be_visible(timeout=30000)
        expect(page.locator("#sidebar")).not_to_be_visible()
        page.screenshot(path=str(OUT/"login.png"),full_page=True);passed("private deep link redirected")
        f=page.locator("#account-register")
        f.locator("input[name=email]").fill(emails[0]);f.locator("input[name=password]").fill(passwords[0]);f.locator("input[type=checkbox]").check()
        f.get_by_role("button",name="Registrar usuario").click()
        expect(page.locator("#view").get_by_text("Perfil autenticado",exact=True)).to_be_visible(timeout=95000)
        expect(page.locator("#session")).to_contain_text(emails[0])
        page.screenshot(path=str(OUT/"registered-profile.png"),full_page=True);passed("public browser registration and profile")
        page.evaluate("location.hash='panel'")
        expect(page.locator("#view").get_by_text("Tu cuenta todavía no tiene dispositivos asignados.",exact=False)).to_be_visible(timeout=95000)
        page.screenshot(path=str(OUT/"empty-private-dashboard.png"),full_page=True);passed("new account empty dashboard")
        page.evaluate("location.hash='operador'")
        expect(page.locator("#view").get_by_text("Acceso restringido",exact=False)).to_be_visible()
        passed("ordinary account admin UI denied")
        page.locator("[data-global-logout]").click();expect(page.locator("#account-login")).to_be_visible()
        page.reload(wait_until="domcontentloaded")
        f=page.locator("#account-login");f.locator("input[name=email]").fill(emails[0]);f.locator("input[name=password]").fill(passwords[0]);f.get_by_role("button",name="Acceder a mi cuenta").click()
        expect(page.locator("#view").get_by_text("Perfil autenticado",exact=True)).to_be_visible(timeout=95000)
        page.screenshot(path=str(OUT/"persistent-profile.png"),full_page=True);passed("public relogin after reload")
        for w,h in [(1920,1080),(1366,768),(390,844)]:
            page.set_viewport_size({"width":w,"height":h});page.evaluate("location.hash='panel'")
            expect(page.locator("#view").get_by_text("Tu cuenta todavía no tiene dispositivos asignados.",exact=False)).to_be_visible(timeout=95000)
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
            page.screenshot(path=str(OUT/f"private-responsive-{w}.png"),full_page=True);passed("private responsive "+str(w))
        page.locator("[data-global-logout]").click();expect(page.locator("#account-login")).to_be_visible();passed("logout clears private UI")
        assert not errors;passed("no Chromium page errors")
        page.close()
        page=browser.new_page(viewport={"width":1440,"height":900},device_scale_factor=2)
        page.goto(BACKUP+"/#panel",wait_until="domcontentloaded",timeout=95000)
        expect(page.locator("#account-login")).to_be_visible(timeout=30000)
        expect(page.locator("#sidebar")).not_to_be_visible()
        page.screenshot(path=str(OUT/"backup-private-login.png"),full_page=True);passed("backup private navigation")
        browser.close()
    check("second synthetic account registration",BASE+"/auth/register",201,method="POST",body={"email":emails[1],"password":passwords[1],"role":"HOME_USER"})
    tokens=[login(e,p) for e,p in zip(emails,passwords)]
    profiles=[]
    for i,(email,token) in enumerate(zip(emails,tokens),1):
        p,_=check(f"account {i} own persisted profile",BASE+"/users/me",token=token,assertion=lambda x:x.get("email")==email and "passwordHash" not in x and "password_hash" not in x)
        profiles.append(p["id"])
        check(f"account {i} own devices empty",BASE+"/devices",token=token,assertion=lambda x:x==[])
        check(f"account {i} own alerts empty",BASE+"/alerts",token=token,assertion=lambda x:x==[])
        for path in paths:check(f"account {i} other portfolio denied "+path,BASE+path,403,token=token)
        for path in ["/admin/users","/admin/devices","/alert-rules","/operator/monitoring/access"]:check(f"account {i} operator permission denied "+path,BASE+path,403,token=token)
        check(f"account {i} no global aggregate",BASE+"/measurements/summary",403,token=token)
        check(f"account {i} unauthorized allocation",BASE+"/admin/devices",403,token=token,method="POST",body={"ownerId":p["id"],"label":"Denied"})
    assert profiles[0]!=profiles[1];passed("distinct persisted identities")
    results.append({"case":"operator authenticated ownership and 480 historic measurements on Render","status":"BLOCKED","reason":"Requires existing private operator password; no credentials requested or stored."})
    results.append({"case":"public operator device assignment and cross-account populated isolation","status":"BLOCKED","reason":"Requires real authorized operator session. Passed in isolated CI."})
finally:
    summary={"release":"v1.1.0","passed":sum(x["status"]=="PASS" for x in results),"blocked":sum(x["status"]=="BLOCKED" for x in results),"results":results,"scope":"Two synthetic HOME_USER accounts intentionally registered; no measurement, rule, assignment or production credential written by QA."}
    (OUT/"summary.json").write_text(json.dumps(summary,indent=2),encoding="utf-8")
    print("FINAL",json.dumps({k:summary[k] for k in ["release","passed","blocked"]}),flush=True)
