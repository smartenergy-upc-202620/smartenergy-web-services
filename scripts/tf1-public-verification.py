"""Read-only public release verification. No credentials or valid mutation payloads."""
from playwright.sync_api import sync_playwright, expect
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import json, time, urllib.request, urllib.error, urllib.parse, statistics, hashlib, datetime, re, math
OUT=Path("tf1-public-evidence"); OUT.mkdir(exist_ok=True)
RELEASE="v1.0.2"
ALLOWED={ "demo-us08-8e6bf013-3b1","demo-us09-8e6bf013-3b1","demo-few-8e6bf013-3b1","tf1-lab-kitchen","tf1-lab-office","tf1-lab-fridge","tf1-lab-climate","tf1-lab-empty" }
BASE="https://smartenergy-tf1-api-gateway-jf5q.onrender.com"
PORTAL="https://smartenergy-tf1-portal-ixs6.onrender.com"
BACKUP="https://smartenergy-web-demo-a3ok.onrender.com"
SERVICES={"user":"https://smartenergy-tf1-user-service-jf5q.onrender.com","energy":"https://smartenergy-tf1-energy-monitoring.onrender.com","alert":"https://smartenergy-tf1-alert-service-jf5q.onrender.com","gateway":BASE}
A="demo-us08-8e6bf013-3b1"; B="demo-us09-8e6bf013-3b1"; F="demo-few-8e6bf013-3b1"
results=[]; times=[]; failures=[]
def check(label,fn):
    try:
        fn(); results.append({"case":label,"status":"PASS"}); print("PASS",label,flush=True)
    except Exception as e:
        results.append({"case":label,"status":"FAIL","error":str(e)[:800]}); failures.append(label); print("FAIL",label,str(e)[:300],flush=True)
def http(url,method="GET",body=None,headers=None,timeout=85):
    req=urllib.request.Request(url,method=method,data=None if body is None else json.dumps(body).encode(),headers={"Accept":"application/json",**({"Content-Type":"application/json"} if body is not None else {}),**(headers or {})})
    start=time.monotonic()
    try:
        response=urllib.request.urlopen(req,timeout=timeout)
    except urllib.error.HTTPError as e: response=e
    with response:
        raw=response.read(); status=response.status; hdr=dict(response.headers.items())
    try: data=json.loads(raw)
    except Exception: data=None
    return status,data,hdr,round((time.monotonic()-start)*1000,2)
def query(path,**kw):return BASE+"/api/v1/"+path+("?" + urllib.parse.urlencode(kw) if kw else "")
def verify(label,url,status=200,assertion=lambda d:True,method="GET",body=None,headers=None,save=True):
    s,d,h,ms=http(url,method,body,headers)
    assert s==status, f"HTTP {s}, expected {status}"
    assert assertion(d), "Unexpected semantic result"
    if save and method=="GET" and d is not None:
        # Persist only academic data and API contracts; never entire unrestricted alerts.
        (OUT/(label+".json")).write_text(json.dumps({"url":url,"status":s,"body":d,"ms":ms},indent=2),encoding="utf-8")
    return s,d,h,ms
def warm(name,url):
    for i in range(3):
        try:
            s,_,_,_=http(url+"/api/v1/health")
            if s==200:return
        except Exception:pass
        time.sleep(4)
    raise AssertionError("Service did not wake")
with ThreadPoolExecutor(max_workers=4) as pool:
    futures={n:pool.submit(warm,n,u) for n,u in SERVICES.items()}
    for n,f in futures.items():check("warm-"+n,f.result)
for n,u in SERVICES.items():
    check("health-"+n,lambda n=n,u=u:verify("health-"+n,u+"/api/v1/health"))
    if n!="gateway":check("readiness-"+n,lambda n=n,u=u:verify("readiness-"+n,u+"/api/v1/readiness",assertion=lambda d:d.get("database")=="up"))
check("system-readiness",lambda:verify("system-readiness",query("system/readiness"),assertion=lambda d:d.get("status")=="ok"))
check("system-health",lambda:verify("system-health",query("system/health"),assertion=lambda d:d.get("status")=="ok"))
check("openapi",lambda:verify("openapi",BASE+"/docs-json",assertion=lambda d:all("/api/v1/"+p in d["paths"] for p in ["measurements/recommendations","measurements/savings-evaluation","operator/monitoring/readings"])))
cases=[
("us01",query("measurements/summary",deviceId=A),lambda d:d["totalConsumptionKwh"]==18 and d["totalMeasurements"]==5),
("us02",query("measurements",deviceId=A),lambda d:len(d)==5 and all(x["deviceId"]==A for x in d)),
("us03",query("measurements/estimated-cost",deviceId=A,tariffPerKwh=.7),lambda d:d["estimatedCost"]==12.6),
("us04",query("measurements/grouped-history",deviceId=A,granularity="day"),lambda d:d["totalConsumptionKwh"]==18 and len(d["periods"])==5),
("us05",query("measurements/compare-periods",deviceId=B,baselineFrom="2026-11-08T00:00:00.000Z",baselineTo="2026-11-14T23:59:59.999Z",comparisonFrom="2026-11-15T00:00:00.000Z",comparisonTo="2026-11-21T23:59:59.999Z"),lambda d:d["percentageChange"]==-25),
("us06",query("measurements/report",deviceId=B,period="month",referenceDate="2026-11-15T00:00:00.000Z"),lambda d:d["totalConsumptionKwh"]==21),
("us07",query("alerts"),lambda d:any(x.get("deviceId")==A and x.get("consumptionKwh")==9 for x in d)),
("us08",query("measurements/recommendations",deviceId=A,tariffPerKwh=.7),lambda d:len(d["recommendations"])==3 and d["totalConsumptionKwh"]==18),
("us09",query("measurements/savings-evaluation",deviceId=B,actionDate="2026-11-15T00:00:00.000Z",windowDays=7),lambda d:d["percentageChange"]==-25 and d["savedKwh"]==3),
("us08-insufficient",query("measurements/recommendations",deviceId=F),lambda d:d["hasSufficientData"] is False),
("us09-insufficient",query("measurements/savings-evaluation",deviceId=F,actionDate="2026-11-15T00:00:00.000Z",windowDays=7),lambda d:d["hasSufficientData"] is False)]
for label,url,assertion in cases:
    check(label,lambda label=label,url=url,assertion=assertion:verify(label,url,assertion=assertion,save=label!="us07"))
check("us08-invalid",lambda:verify("us08-invalid",query("measurements/recommendations",deviceId=A,tariffPerKwh=0),400))
check("us09-invalid",lambda:verify("us09-invalid",query("measurements/savings-evaluation",deviceId=B,actionDate="2026-11-15T00:00:00.000Z",windowDays=0),400))
check("anonymous-operator",lambda:verify("anonymous-operator",query("operator/monitoring/access"),401,save=False))
check("invalid-token-operator",lambda:verify("invalid-token-operator",query("operator/monitoring/access"),401,headers={"Authorization":"Bearer invalid-test-token"},save=False))
# Payloads are deliberately invalid so no valid record can be created even if access control regresses.
check("anonymous-gateway-write",lambda:verify("anonymous-gateway-write",query("measurements"),401,method="POST",body={"consumptionKwh":-1},save=False))
check("direct-energy-write-denied",lambda:verify("direct-energy-write-denied",SERVICES["energy"]+"/api/v1/measurements",403,method="POST",body={"consumptionKwh":-1},save=False))
check("direct-alert-write-denied",lambda:verify("direct-alert-write-denied",SERVICES["alert"]+"/api/v1/alerts/evaluate",403,method="POST",body={"consumptionKwh":-1},save=False))
# Audit release: tests use only missing or artificial out-of-scope identifiers.
check("direct-energy-read-denied",lambda:verify("direct-energy-read-denied",SERVICES["energy"]+"/api/v1/measurements?deviceId="+A,403,save=False))
check("direct-alert-read-denied",lambda:verify("direct-alert-read-denied",SERVICES["alert"]+"/api/v1/alerts",403,save=False))
check("missing-device-denied",lambda:verify("missing-device-denied",query("measurements/summary"),403,save=False))
check("unapproved-device-denied",lambda:verify("unapproved-device-denied",query("measurements/summary",deviceId="tf1-audit-nonexistent-scope"),403,save=False))
check("duplicate-device-denied",lambda:verify("duplicate-device-denied",query("measurements/summary",deviceId=A)+"&deviceId="+B,403,save=False))
check("scoped-alerts",lambda:verify("scoped-alerts",query("alerts"),assertion=lambda d:isinstance(d,list) and all(x.get("deviceId") in ALLOWED for x in d),save=False))
check("anonymous-rules-denied",lambda:verify("anonymous-rules-denied",query("alert-rules"),401,save=False))
check("anonymous-update-denied",lambda:verify("anonymous-update-denied",query("alert-rules/00000000-0000-4000-8000-000000000000"),401,method="PUT",body={"thresholdKwh":-1},save=False))
# Verify the exact 480 deterministic synthetic records independently of existing lab records.
def portfolio(device,base):
    status,rows,_,_=http(query("measurements",deviceId=device,**{"from":"2026-11-01T00:00:00.000Z","to":"2026-11-30T23:59:59.999Z"}))
    assert status==200 and isinstance(rows,list)
    by_id={r["id"]:r for r in rows}
    assert len(by_id)==len(rows)
    expected=[]
    for day in range(1,31):
        for slot,hour in enumerate([5,11,17,23]):
            at=datetime.datetime(2026,11,day,hour,tzinfo=datetime.timezone.utc)
            stamp=at.isoformat(timespec="milliseconds").replace("+00:00","Z")
            h=hashlib.sha256(("smartenergy-tf1-presentation-v1|"+device+"|"+stamp).encode()).hexdigest()
            ident=h[:8]+"-"+h[8:12]+"-4"+h[13:16]+"-a"+h[17:20]+"-"+h[20:32]
            factor=[.62,1,1.28,.95][slot]*(.55 if at.weekday()>=5 and device=="tf1-lab-office" else 1)
            saving=.76 if day>=15 and device=="tf1-lab-climate" else 1
            value=round(base*factor*(1+.15*math.sin(day*1.7+slot))*saving+(2.2 if device=="tf1-lab-kitchen" and day%7==0 and slot==2 else 0),3)
            assert ident in by_id, "Missing synthetic fixture"
            row=by_id[ident]
            assert row["deviceId"]==device and abs(row["consumptionKwh"]-value)<.00001
            assert datetime.datetime.fromisoformat(row["measuredAt"].replace("Z","+00:00"))==at
            expected.append(row)
    assert len(expected)==120
    (OUT/("portfolio-"+device+".json")).write_text(json.dumps({"device":device,"verifiedFixtureRecords":len(expected),"totalDeviceRecordsInNovember":len(rows),"fixtureTotalKwh":round(sum(x["consumptionKwh"] for x in expected),3),"records":expected},indent=2),encoding="utf-8")
    print("PORTFOLIO",device,len(expected),flush=True)
for dev,base in [("tf1-lab-kitchen",1.8),("tf1-lab-office",1.2),("tf1-lab-fridge",.65),("tf1-lab-climate",2.4)]:
    check("portfolio-"+dev,lambda dev=dev,base=base:portfolio(dev,base))
def audited_contract():
    s,d,_,_=http(BASE+"/docs-json")
    assert s==200
    paths=d["paths"]
    assert "put" in paths["/api/v1/alert-rules/{id}"]
    schemas=d["components"]["schemas"]
    assert schemas["SavingsEvaluationDoc"]["properties"]["result"]["enum"]==["reduced","increased","no_change","insufficient_data"]
    assert schemas["SavingRecommendationDoc"]["properties"]["estimatedSavingCost"]["nullable"] is True
    assert any(p.get("name")=="deviceId" and p.get("required") for p in paths["/api/v1/measurements/recommendations"]["get"]["parameters"])
    (OUT/"openapi-audited.json").write_text(json.dumps(d,indent=2),encoding="utf-8")
check("audited-openapi",audited_contract)
def cors():
    s,d,h,ms=http(cases[0][1],headers={"Origin":PORTAL})
    assert s==200 and any(k.lower()=="access-control-allow-origin" and v==PORTAL for k,v in h.items()),"Portal origin not allowed"
    s,d,h,ms=http(cases[0][1],headers={"Origin":"https://invalid.example.test"})
    assert not any(k.lower()=="access-control-allow-origin" and v in ("*","https://invalid.example.test") for k,v in h.items()),"Unexpected CORS origin"
check("cors-allowlist",cors)
def cors_backup():
    s,_,h,_=http(cases[0][1],headers={"Origin":BACKUP})
    assert s==200 and any(k.lower()=="access-control-allow-origin" and v==BACKUP for k,v in h.items())
check("cors-backup",cors_backup)
def cors_put():
    s,_,h,_=http(query("alert-rules/00000000-0000-4000-8000-000000000000"),method="OPTIONS",headers={"Origin":PORTAL,"Access-Control-Request-Method":"PUT","Access-Control-Request-Headers":"authorization,content-type"})
    assert s in (200,204)
    assert any(k.lower()=="access-control-allow-methods" and "PUT" in v for k,v in h.items())
check("cors-put-preflight",cors_put)
def timing():
    for i in range(30):
        url=cases[[0,2,7][i%3]][1];s,d,h,ms=http(url);assert s==200;times.append(ms)
    a=sorted(times); print("PUBLIC_LATENCY",json.dumps({"n":len(a),"p50Ms":statistics.median(a),"p95Ms":a[28],"maxMs":max(a),"scope":"sequential warm public HTTPS reads from GitHub runner; not concurrent load"}),flush=True)
check("public-warm-latency",timing)
pages={"inicio":"La energía,","panel":"Consumo acumulado","mediciones":"Ranking de consumo por dispositivo","historial":"Consumo por periodo","costos":"Costo estimado","comparacion":"Comparación de periodos","reportes":"Reporte del backend","alertas":"Alertas registradas","ahorro":"Tendencia creciente","evaluacion":"Ahorro observado","arquitectura":"Vista de contenedores","historias":"Historias HU01–HU09","servicios":"Disponibilidad observable","cuenta":"Iniciar sesión","operador":"Acceso seguro"}
def browser():
    with sync_playwright() as pw:
        b=pw.chromium.launch(headless=True)
        page=b.new_page(viewport={"width":1920,"height":1080},device_scale_factor=2)
        errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
        def nav(route):
            page.goto(PORTAL+"/#"+route,wait_until="domcontentloaded",timeout=90000)
            expect(page.locator("#banner")).to_contain_text("MODO CONECTADO",timeout=90000)
            expect(page.locator("#view").get_by_text(pages[route],exact=False).first).to_be_visible(timeout=90000)
            if route not in ("inicio","arquitectura","historias","operador","cuenta"):
                expect(page.locator("#view").get_by_text("Resultados",exact=True)).to_be_visible(timeout=90000)
            expect(page.locator("#view [role=alert]")).to_have_count(0)
        for route in pages:
            def one(route=route):
                nav(route);page.screenshot(path=str(OUT/("portal-"+route+".png")),full_page=True)
            check("portal-"+route,one)
        def portfolio_ui():
            nav("panel")
            expect(page.locator('select[name=device]')).to_have_value("tf1-lab-kitchen")
            expect(page.get_by_text("Evolución diaria registrada",exact=True)).to_be_visible()
            nav("mediciones")
            expect(page.locator("#view").get_by_text("Se muestran los 50 primeros registros",exact=False)).to_be_visible()
            for label in ["Cocina","Oficina","Refrigeración","Climatización"]:
                expect(page.locator("#view .barset").get_by_text(label,exact=True)).to_be_visible()
            page.screenshot(path=str(OUT/"portfolio-ranking.png"),full_page=True)
        check("portfolio-ui",portfolio_ui)
        def account_ui():
            nav("cuenta")
            expect(page.locator("#account-login")).to_be_visible()
            expect(page.locator("#account-register")).to_be_visible()
            page.locator('#account-login input[name=email]').fill("tf1-invalid-session@example.test")
            page.locator('#account-login input[name=password]').fill("InvalidOnlyTest123")
            page.get_by_role("button",name="Acceder a mi cuenta",exact=True).click()
            expect(page.locator("#view").get_by_text("Sesión inválida o caducada.",exact=False)).to_be_visible(timeout=30000)
        check("account-invalid-login-ui",account_ui)
        def branding():
            nav("inicio")
            assert "demo" not in urllib.parse.urlparse(page.url).hostname.lower()
            expect(page).to_have_title("SmartEnergy | Centro de energía")
            expect(page.locator(".sidefoot")).to_contain_text("v1.0.2")
            assert not re.search(r"\bdemo\b|\bdemostraci[oó]n\b",page.locator("body").inner_text(),re.I)
        check("product-branding",branding)
        def backup():
            page.goto(BACKUP+"/#panel",wait_until="domcontentloaded",timeout=90000)
            expect(page.locator("#view").get_by_text("Resultados",exact=True)).to_be_visible(timeout=90000)
            expect(page.locator("#view [role=alert]")).to_have_count(0)
            page.screenshot(path=str(OUT/"backup-portal.png"),full_page=True)
        check("backup-portal",backup)
        for w,h in [(1920,1080),(1366,768),(1280,720),(768,1024),(390,844)]:
            def responsive(w=w,h=h):
                page.set_viewport_size({"width":w,"height":h});nav("ahorro")
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
                page.screenshot(path=str(OUT/("responsive-"+str(w)+".png")),full_page=True)
            check("responsive-"+str(w),responsive)
        def presentation():
            page.set_viewport_size({"width":1366,"height":768});nav("evaluacion")
            page.get_by_role("button",name="Modo exposición",exact=True).click()
            expect(page.locator("body")).to_have_class("presentation")
            page.screenshot(path=str(OUT/"presentation.png"),full_page=True)
            page.get_by_role("button",name="Salir de exposición",exact=True).click()
            expect(page.locator("body")).not_to_have_class("presentation")
        check("presentation",presentation)
        def contingency():
            nav("evaluacion");page.get_by_role("button",name="Usar contingencia",exact=True).click()
            expect(page.locator("#banner")).to_contain_text("MODO CONTINGENCIA")
            expect(page.locator("#view").get_by_text("Histórico verificado",exact=True)).to_be_visible()
            page.screenshot(path=str(OUT/"contingency.png"),full_page=True)
        check("contingency",contingency)
        check("browser-errors",lambda: (_ for _ in ()).throw(AssertionError(str(errors))) if errors else None)
        b.close()
check("browser-execution",browser)
def portal_release_code():
    req=urllib.request.Request(PORTAL+"/app.js",headers={"Cache-Control":"no-cache"})
    with urllib.request.urlopen(req,timeout=60) as response: code=response.read().decode("utf-8")
    assert "Administrar reglas existentes" in code and "Guardar cambios" in code and "operator-edit" in code and "account-register" in code and "tf1-lab-climate" in code
check("portal-audited-build",portal_release_code)
results.append({"case":"operator-valid-login-and-write","status":"BLOCKED","reason":"Requires private password and explicit controlled write; no credentials used by CI."})
results.append({"case":"ordinary-valid-registration-and-session-public","status":"BLOCKED","reason":"Public validation remains read-only; full flow passed isolated CI."})
summary={"release":RELEASE,"passed":sum(x["status"]=="PASS" for x in results),"failed":len(failures),"blocked":sum(x["status"]=="BLOCKED" for x in results),"results":results,"latencyMs":times,"scope":"public Render, read-only except invalid negative authorization probes"}
(OUT/"summary.json").write_text(json.dumps(summary,indent=2),encoding="utf-8")
print("FINAL",json.dumps({k:summary[k] for k in ["passed","failed","blocked"]}),flush=True)
if failures:raise SystemExit(1)
