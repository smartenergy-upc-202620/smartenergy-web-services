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
  nav(a,"alertas","Alertas registradas")
  nav(u,"alertas","Alertas registradas")
  expect(a.locator("#view")).to_contain_text("Cocina A")
  expect(u.locator("#view")).to_contain_text("Oficina B")
  a.wait_for_function("seenAlerts !== null",timeout=45000)
  u.wait_for_function("seenAlerts !== null",timeout=45000)
  nav(op,"operador","Operador autorizado")
  select_reading(op,"Oficina B · tenant-b@example.test",8)
  expect(op.get_by_text("Evaluación completada",exact=True)).to_be_visible(timeout=45000)
  u.bring_to_front()
  expect(u.locator("#notice")).to_contain_text("Nueva alerta de consumo",timeout=45000)
  expect(u.locator("#view")).to_contain_text("Alertas registradas · 2",timeout=45000)
  expect(u.locator("#notice")).to_contain_text("Oficina B")
  expect(a.locator("#view")).not_to_contain_text("Oficina B")
  expect(a.locator("#notice")).not_to_contain_text("Oficina B")
  u.screenshot(path=str(OUT/"automatic-private-alert.png"),full_page=True)
  passed("three real browser sessions; B receives own new alert without manual refresh")
  nav(u,"panel","Consumo acumulado")
  expect(u.locator("#view .metric").filter(has_text="Consumo acumulado")).to_contain_text("15 kWh")
  passed("automatic alert consistent with updated private consumption")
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
  assert u.evaluate("monitorUntil===0 && seenAlerts===null && unreadAlerts.size===0")
  expect(u.locator("#notice")).to_be_empty()
  login(u,"tenant-a@example.test","IsolatedOnlyPass123")
  nav(u,"alertas","Alertas registradas")
  expect(u.locator("#view")).to_contain_text("Cocina A")
  expect(u.locator("#view")).not_to_contain_text("Oficina B")
  passed("logout clears monitor and cross-account data")
  assert not errors,errors
  passed("no uncaught Chromium errors")
  b.close()
finally:
 (OUT/"stability-browser.json").write_text(json.dumps(results,indent=2),encoding="utf-8")
print(json.dumps({"stabilityBrowserPassed":len(results),"failed":0}))
