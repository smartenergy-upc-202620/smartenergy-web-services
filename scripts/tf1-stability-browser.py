"""Real Chromium, isolated PostgreSQL; injected transport faults explicitly labelled."""
import json, os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
OUT=Path("tf1-browser-evidence");OUT.mkdir(exist_ok=True)
BASE="http://127.0.0.1:8000"
API="http://127.0.0.1:3000/api/v1/"
results=[]
def passed(name):
 results.append({"case":name,"status":"PASS"});print("PASS STABILITY",name,flush=True)
def nav(p,route,marker):
 p.evaluate("(r)=>location.hash=r",route)
 expect(p.locator("#view").get_by_text(marker,exact=False).first).to_be_visible(timeout=45000)
def login(p,email,password):
 p.goto(BASE+"/#cuenta",wait_until="domcontentloaded")
 f=p.locator("#account-login");f.locator("input[name=email]").fill(email);f.locator("input[name=password]").fill(password)
 f.get_by_role("button",name="Acceder a mi cuenta").click()
 expect(p.locator("#view").get_by_text("Perfil autenticado",exact=True)).to_be_visible(timeout=45000)
 expect(p.locator("#session")).to_contain_text(email)
def select_reading(p,label,value):
 p.wait_for_function("adminPending.length === 0",timeout=45000)
 p.locator("#operator-reading select[name=deviceId]").select_option(label=label,timeout=45000)
 p.locator("#operator-reading input[name=consumptionKwh]").fill(str(value))
 p.get_by_role("button",name="Registrar y evaluar",exact=True).click()
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(headless=True)
  contexts=[b.new_context(viewport={"width":1440,"height":900}) for _ in range(3)]
  a,u,op=[c.new_page() for c in contexts]
  errors=[]
  for p in (a,u,op):p.on("pageerror",lambda e:errors.append(str(e)))
  login(a,"tenant-a@example.test","IsolatedOnlyPass123")
  login(u,"tenant-b@example.test","IsolatedOnlyPass123")
  login(op,"operator-ci@example.test","LocalOnlyPassword123")
  a.bring_to_front()
  a.wait_for_function("!document.hidden",timeout=45000)
  nav(a,"alertas","Alertas registradas")
  a.wait_for_function("seenAlerts !== null && seenAlerts.size === 1",timeout=45000)
  u.bring_to_front()
  u.wait_for_function("!document.hidden",timeout=45000)
  nav(u,"alertas","Alertas registradas")
  u.wait_for_function("seenAlerts !== null && seenAlerts.size === 1",timeout=45000)
  expect(a.locator("#view")).to_contain_text("Cocina A")
  expect(u.locator("#view")).to_contain_text("Oficina B")
  baseline_a=set(a.evaluate("Array.from(seenAlerts)"))
  baseline_b=set(u.evaluate("Array.from(seenAlerts)"))
  assert baseline_a.isdisjoint(baseline_b)
  op.bring_to_front()
  nav(op,"operador","Operador autorizado")
  with op.expect_response(lambda r: r.url==API+"operator/monitoring/readings" and r.request.method=="POST",timeout=45000) as recorded:
   select_reading(op,"Oficina B · tenant-b@example.test",8)
  response=recorded.value
  assert response.status==201, "operator reading not persisted"
  result=response.json()
  assert result["measurement"]["deviceId"]==response.request.post_data_json["deviceId"]
  assert result["measurement"]["consumptionKwh"]==8
  assert result["alertEvaluationStatus"]=="completed"
  generated={x["id"] for x in result["evaluation"]["alerts"]}
  assert generated and generated.isdisjoint(baseline_b), "backend did not generate a new alert"
  # Separate diagnostic: verify the actual tenant-scoped API response without changing the UI.
  def scoped_alert_ids(p):
   token=p.evaluate("accountToken")
   r=p.request.get(API+"alerts",headers={"Authorization":"Bearer "+token})
   assert r.status==200
   return {x["id"] for x in r.json()}
  assert generated.issubset(scoped_alert_ids(u)), "new alert absent from tenant B API"
  assert scoped_alert_ids(a)==baseline_a, "tenant A API changed unexpectedly"
  expect(op.get_by_text("Evaluación completada",exact=True)).to_be_visible(timeout=45000)
  u.bring_to_front()
  u.wait_for_function("!document.hidden",timeout=45000)
  print("STABILITY: confirmed persisted tenant B alert and tenant A isolation before UI assertion",flush=True)
  expect(u.locator("#notice")).to_contain_text("Nueva alerta de consumo",timeout=45000)
  expect(u.locator("#view")).to_contain_text("Alertas registradas · 2",timeout=45000)
  expect(u.locator("#notice")).to_contain_text("Oficina B")
  expect(a.locator("#view")).not_to_contain_text("Oficina B")
  expect(a.locator("#notice")).not_to_contain_text("Oficina B")
  expect(u.locator("#nav a[href='#alertas'] .alert-count")).to_have_text(str(len(generated)))
  assert generated.issubset(set(u.evaluate("Array.from(seenAlerts)")))
  u.screenshot(path=str(OUT/"automatic-private-alert.png"),full_page=True)
  passed("three real browser sessions; B receives own new alert without manual refresh")
  u.locator("[data-dismiss-notice]").click()
  with u.expect_response(lambda r: r.url==API+"alerts" and r.request.method=="GET" and r.status==200,timeout=45000):
   pass
  u.wait_for_function("!monitorBusy",timeout=45000)
  expect(u.locator("#notice")).to_be_empty()
  expect(u.locator("#nav a[href='#alertas'] .alert-count")).to_have_text(str(len(generated)))
  passed("subsequent polling does not repeat dismissed notification")
  a.bring_to_front()
  a.wait_for_function("!document.hidden",timeout=45000)
  with a.expect_response(lambda r: r.url==API+"alerts" and r.request.method=="GET" and r.status==200,timeout=45000):
   pass
  a.wait_for_function("!monitorBusy",timeout=45000)
  expect(a.locator("#notice")).to_be_empty()
  assert set(a.evaluate("Array.from(seenAlerts)"))==baseline_a
  passed("tenant A remains isolated after its own automatic refresh")
  u.bring_to_front()
  nav(u,"panel","Consumo acumulado")
  expect(u.locator("#view .metric").filter(has_text="Consumo acumulado")).to_contain_text("15 kWh")
  passed("automatic alert consistent with updated private consumption")
  # Real foreground refresh: check each user-visible state independently.
  u.wait_for_function("!monitorBusy && !viewRefresh",timeout=45000)
  u.evaluate("stopAuto()")
  u.evaluate("""() => {
   document.activeElement?.blur();
   document.querySelector('.trace details').open=true;
   window.scrollTo({top:Math.min(260,document.scrollingElement.scrollHeight-innerHeight),behavior:'instant'});
  }""")
  u.evaluate("() => new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
  u.evaluate("""() => {
   const f=document.querySelector('#filters');
   window.seRefreshProof={form:f,nav:document.querySelector('#nav a[href="#panel"]'),result:document.querySelector('#query-results'),metric:document.querySelector('#query-results .metric'),scroll:document.scrollingElement.scrollTop,values:JSON.stringify(Object.fromEntries(new FormData(f)))};
  }""")
  other=contexts[1].new_page()
  other.goto("about:blank")
  other.bring_to_front()
  u.bring_to_front()
  u.wait_for_function("!document.hidden",timeout=45000)
  with u.expect_response(lambda r: "/measurements/summary?" in r.url and r.status==200,timeout=45000):
   u.evaluate("startAuto()")
  u.wait_for_function("!monitorBusy && !viewRefresh",timeout=45000)
  u.evaluate("() => new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
  proof=u.evaluate("""() => {
    const p=window.seRefreshProof;
    return {form:p.form===document.querySelector('#filters'),nav:p.nav===document.querySelector('#nav a[href="#panel"]'),result:p.result===document.querySelector('#query-results'),metric:p.metric===document.querySelector('#query-results .metric'),scrollBefore:p.scroll,scrollAfter:document.scrollingElement.scrollTop,filters:p.values===JSON.stringify(Object.fromEntries(new FormData(document.querySelector('#filters')))),details:document.querySelector('.trace details').open};
  }""")
  print("TAB RETURN PROOF",json.dumps(proof),flush=True)
  assert all(proof[k] for k in ["form","nav","result","metric","filters","details"]),proof
  assert abs(proof["scrollBefore"]-proof["scrollAfter"])<=2,proof
  expect(u.locator("#view .metric").filter(has_text="Consumo acumulado")).to_contain_text("15 kWh")
  u.screenshot(path=str(OUT/"panel-tab-return-preserved.png"),full_page=True)
  passed("tab return and real background GET preserve DOM, selected filters, scroll and open trace")
  u.locator("#filters input[name=tariff]").fill("0.85")
  u.locator("#filters input[name=tariff]").blur()
  u.evaluate("stopAuto()")
  with u.expect_response(lambda r: r.url==API+"alerts" and r.status==200,timeout=45000):
   u.evaluate("startAuto()")
  u.wait_for_function("!monitorBusy && !viewRefresh",timeout=45000)
  expect(u.locator("#filters input[name=tariff]")).to_have_value("0.85")
  assert u.evaluate("window.seRefreshProof.form===document.querySelector('#filters')")
  expect(u.locator("#view .metric").filter(has_text="Costo estimado")).to_contain_text("10,50")
  passed("unsubmitted filter draft survives background polling without changing displayed result")
  u.locator("#filters input[name=tariff]").fill("0.7")
  u.locator("#filters input[name=tariff]").blur()
  other.close()
  # Inject one read failure; the second request is a real service call.
  count={"get":0}
  def transient(route):
   if route.request.method=="GET":
    count["get"]+=1
    if count["get"]==1:
     route.fulfill(status=503,content_type="application/json",body='{"message":"Injected transient failure"}',headers={"access-control-allow-origin":BASE})
     return
   route.continue_()
  u.route("**/api/v1/measurements/summary?*",transient)
  u.get_by_role("button",name="Consultar",exact=True).click()
  expect(u.locator("#view .metric").filter(has_text="Consumo acumulado")).to_contain_text("15 kWh",timeout=45000)
  assert count["get"]>=2
  u.unroute("**/api/v1/measurements/summary?*",transient)
  passed("injected HTTP 503 on read recovered automatically")
  # Simulate a response loss after a real successful write. The receipt must
  # prevent a second measurement even when the user explicitly reconciles.
  calls=[]
  def lose_response(route):
   if route.request.method=="POST":
    calls.append(route.request.post_data_json["operationId"])
    if len(calls)==1:
     response=route.fetch(timeout=45000)
     assert response.status==201
     route.abort("failed")
     return
   route.continue_()
  op.route("**/api/v1/operator/monitoring/readings",lose_response)
  select_reading(op,"Oficina B · tenant-b@example.test",2)
  expect(op.get_by_role("button",name="Consultar operación pendiente",exact=True)).to_be_visible(timeout=45000)
  expect(op.get_by_role("button",name="Registrar y evaluar",exact=True)).to_be_disabled()
  assert len(calls)==1
  op.get_by_role("button",name="Consultar operación pendiente",exact=True).click()
  expect(op.get_by_text("Operación confirmada; no se duplicó la medición.",exact=True)).to_be_visible(timeout=45000)
  assert len(calls)==2 and calls[0]==calls[1]
  op.unroute("**/api/v1/operator/monitoring/readings",lose_response)
  passed("injected lost write response; same UUID reconciled, no automatic POST retry")
  u.bring_to_front()
  expect(u.locator("#view .metric").filter(has_text="Consumo acumulado")).to_contain_text("17 kWh",timeout=45000)
  expect(u.locator("#view .metric").filter(has_text="Mediciones")).to_contain_text("3")
  passed("dashboard refreshed automatically without duplicate consumption")
  nav(u,"reportes","Reporte del backend")
  expect(u.locator("input[name=referenceDate]")).to_have_value(u.evaluate("today()"))
  expect(u.locator("#view")).to_contain_text("17 kWh")
  passed("current month selected for ordinary accounts")
  nav(u,"alertas","Alertas registradas")
  expect(u.locator("#view")).to_contain_text("superando el umbral")
  expect(u.locator("#view")).not_to_contain_text("Demo 8e6bf013-3b1")
  passed("Spanish alert presentation without historical label")
  # Read-only fault on rule list; directory remains available.
  def rules_down(route):
   if route.request.method=="GET":route.fulfill(status=503,content_type="application/json",body='{"message":"Injected unavailable rule service"}',headers={"access-control-allow-origin":BASE})
   else:route.continue_()
  op.route("**/api/v1/alert-rules",rules_down)
  op.get_by_role("button",name="Actualizar conexión").click()
  expect(op.locator("#view")).to_contain_text("tenant-b@example.test",timeout=20000)
  expect(op.locator("#view")).to_contain_text("No disponibles temporalmente: Reglas",timeout=45000)
  expect(op.get_by_role("button",name="Crear regla",exact=True)).to_be_disabled()
  op.unroute("**/api/v1/alert-rules",rules_down)
  passed("directory remains available when rule read is unavailable (injected)")
  u.locator("[data-global-logout]").click()
  expect(u.locator("#account-login")).to_be_visible()
  assert u.evaluate("monitorUntil===0 && monitorTimer===null && monitorAbort===null && !monitorBusy && seenAlerts===null && unreadAlerts.size===0")
  expect(u.locator("#notice")).to_be_empty()
  login(u,"tenant-a@example.test","IsolatedOnlyPass123")
  nav(u,"alertas","Alertas registradas")
  expect(u.locator("#view")).to_contain_text("Cocina A")
  expect(u.locator("#view")).not_to_contain_text("Oficina B")
  passed("logout clears monitor and cross-account data")
  expect(u.locator("#notice")).to_be_empty()
  assert not errors,errors
  passed("no uncaught Chromium errors")
  b.close()
except Exception:
 # Capture safe diagnostics only; never record tokens, credentials, or raw request headers.
 for name,p in (("tenant-a",a),("tenant-b",u),("operator",op)):
  try:
   state=p.evaluate("({hidden:document.hidden,route:current,sessionGeneration,monitorUntil,monitorBusy,scheduled:monitorTimer!==null,seenCount:seenAlerts?.size??null,unreadCount:unreadAlerts.size,notice:document.querySelector('#notice')?.innerText??''})")
   print("STABILITY DIAGNOSTIC",name,json.dumps(state),flush=True)
   p.screenshot(path=str(OUT/(name+"-failure.png")),full_page=True)
  except Exception as diagnostic_error:
   print("STABILITY DIAGNOSTIC unavailable",name,type(diagnostic_error).__name__,flush=True)
 raise
finally:
 (OUT/"stability-browser.json").write_text(json.dumps(results,indent=2),encoding="utf-8")
print(json.dumps({"stabilityBrowserPassed":len(results),"failed":0}))
