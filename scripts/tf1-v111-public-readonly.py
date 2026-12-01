import hashlib, json, time, urllib.request, urllib.error
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

OUT=Path("tf1-public-v111-evidence");OUT.mkdir(exist_ok=True)
API="https://smartenergy-tf1-api-gateway-jf5q.onrender.com"
BASE=API+"/api/v1"
PORTALS=["https://smartenergy-tf1-portal-ixs6.onrender.com","https://smartenergy-web-demo-a3ok.onrender.com"]
SERVICES={"user":"https://smartenergy-tf1-user-service-jf5q.onrender.com","energy":"https://smartenergy-tf1-energy-monitoring.onrender.com","alert":"https://smartenergy-tf1-alert-service-jf5q.onrender.com"}
results=[]
failures=[]
def failed(name,reason):
    failures.append(name)
    results.append({"case":name,"status":"FAIL","reason":str(reason)[:300]})
    print("FAIL PUBLIC",name,str(reason)[:300],flush=True)
def passed(name,status=None):
    results.append({"case":name,"status":"PASS","http":status})
    print("PASS PUBLIC",name,status or "",flush=True)
def request(url,method="GET",headers=None):
    req=urllib.request.Request(url,headers={"Accept":"application/json","Cache-Control":"no-cache",**(headers or {})},method=method)
    try:
        with urllib.request.urlopen(req,timeout=95) as r:return r.status,r.read(),dict(r.headers)
    except urllib.error.HTTPError as e:return e.code,e.read(),dict(e.headers)
def check(name,url,status=200,validator=None,**kwargs):
    actual,raw,h=request(url,**kwargs)
    assert actual==status,f"{name}: HTTP {actual}, expected {status}"
    if validator:assert validator(json.loads(raw)),name+" response contract"
    passed(name,actual);return raw,h
def await_check(name,url,validator):
    for n in range(4):
        try:return check(name,url,validator=validator)
        except Exception:
            if n==3:raise
            time.sleep(5)
try:
    for name,url in SERVICES.items():
        try:await_check(name+" readiness",url+"/api/v1/readiness",lambda d:d.get("database")=="up")
        except Exception as e:failed(name+" readiness",e)
    try:await_check("gateway readiness",BASE+"/system/readiness",lambda d:d.get("status")=="ok")
    except Exception as e:failed("gateway readiness",e)
    paths=["/measurements","/measurements/summary","/measurements/estimated-cost","/measurements/grouped-history","/measurements/compare-periods","/measurements/report","/measurements/recommendations","/measurements/savings-evaluation","/alerts","/devices","/admin/users","/admin/devices","/alert-rules","/users/me","/operator/monitoring/access"]
    for p in paths:
        try:check("anonymous denied "+p,BASE+p,401)
        except Exception as e:failed("anonymous denied "+p,e)
    for name,path in [("energy","/measurements"),("alert","/alerts"),("user","/internal/ownership/devices"),("user","/internal/ownership/users")]:
        try:check("direct access denied "+name+path,SERVICES[name]+"/api/v1"+path,403)
        except Exception as e:failed("direct access denied "+name+path,e)
    try:
        raw,_=check("OpenAPI contract",API+"/docs-json",validator=lambda d:all(p in d.get("paths",{}) for p in ["/api/v1/devices","/api/v1/measurements/recommendations","/api/v1/operator/monitoring/readings"]))
        doc=json.loads(raw);(OUT/"openapi.json").write_text(json.dumps(doc,indent=2),encoding="utf-8")
        schema=doc.get("components",{}).get("schemas",{}).get("OperatorReadingDto",{})
        assert "operationId" in schema.get("properties",{}),"candidate operationId not present"
        passed("OpenAPI v1.1.1 operationId")
    except Exception as e:failed("OpenAPI v1.1.1",e)
    for i,origin in enumerate(PORTALS):
        st,_,h=request(BASE+"/devices",method="OPTIONS",headers={"Origin":origin,"Access-Control-Request-Method":"GET","Access-Control-Request-Headers":"authorization"})
        assert st in (200,204) and any(k.lower()=="access-control-allow-origin" and v==origin for k,v in h.items())
        passed("CORS portal "+str(i+1),st)
        for asset in ["index.html","app.js","style.css"]:
            expected=hashlib.sha256((Path("web-demo")/asset).read_bytes()).hexdigest()
            # Compare raw production assets to the exact approved release checkout.
            for attempt in range(4):
                st,raw,_=request(origin+"/"+asset+"?qa=b0cc712")
                if st==200 and hashlib.sha256(raw).hexdigest()==expected:break
                if attempt==3:break
                time.sleep(5)
            if st==200 and hashlib.sha256(raw).hexdigest()==expected:passed("exact SHA256 portal "+str(i+1)+" "+asset,st)
            else:failed("exact SHA256 portal "+str(i+1)+" "+asset,"published asset differs from approved commit")
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True)
        for i,origin in enumerate(PORTALS):
            p=browser.new_page(viewport={"width":1440,"height":900},device_scale_factor=1)
            errors=[];p.on("pageerror",lambda e:errors.append(str(e)))
            p.goto(origin,wait_until="domcontentloaded",timeout=95000)
            expect(p.locator("#view h1")).to_contain_text("Entiende tu energía.")
            expect(p.locator("#sidebar")).not_to_be_visible()
            p.screenshot(path=str(OUT/f"portal-{i+1}-landing.png"),full_page=True);passed("landing portal "+str(i+1))
            p.goto(origin+"/#panel",wait_until="domcontentloaded",timeout=95000)
            expect(p.locator("#account-login")).to_be_visible(timeout=30000)
            expect(p.locator("#sidebar")).not_to_be_visible()
            p.screenshot(path=str(OUT/f"portal-{i+1}-login.png"),full_page=True);passed("anonymous private redirect portal "+str(i+1))
            assert not errors;passed("no page errors portal "+str(i+1))
            p.close()
        try:
            p=browser.new_page(viewport={"width":1440,"height":1000})
            p.goto(API+"/docs",wait_until="domcontentloaded",timeout=95000)
            expect(p.locator(".swagger-ui .info").first).to_be_visible(timeout=45000)
            p.screenshot(path=str(OUT/"swagger-public.png"),full_page=True);passed("Swagger UI public")
            p.close()
        except Exception as e:failed("Swagger UI public",e)
        browser.close()
finally:
    summary={"release":"v1.1.1","approved_commit":"b0cc712ef53a8f18974c0ea906955bfc774265da","passed":sum(x["status"]=="PASS" for x in results),"failed":len(failures),"results":results,"scope":"GET and OPTIONS only; no accounts, readings, rules, assignments, secrets or production writes. Authenticated private functions verified in isolated CI 46618672017, not in this public test."}
    (OUT/"summary.json").write_text(json.dumps(summary,indent=2),encoding="utf-8")
    print("FINAL PUBLIC",json.dumps({"passed":sum(x["status"]=="PASS" for x in results),"failed":len(failures)}),flush=True)
assert not failures, failures
