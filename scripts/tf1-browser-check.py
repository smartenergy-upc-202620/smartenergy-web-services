"""Real Chromium tests against an isolated local candidate and PostgreSQL."""
from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import json
import os

BASE = "http://127.0.0.1:8000"
OUT = Path("tf1-browser-evidence")
OUT.mkdir(exist_ok=True)
results = []
pages = {
    "inicio": "La energía,",
    "panel": "Consumo acumulado",
    "mediciones": "Ranking de consumo por dispositivo",
    "historial": "Consumo por periodo",
    "costos": "Costo estimado",
    "comparacion": "Comparación de periodos",
    "reportes": "Reporte del backend",
    "alertas": "Alertas registradas",
    "ahorro": "Tendencia creciente",
    "evaluacion": "Ahorro observado",
    "arquitectura": "Vista de contenedores",
    "historias": "Historias HU01–HU09",
    "servicios": "Disponibilidad observable",
    "cuenta": "Iniciar sesión",
    "operador": "Acceso seguro",
}

with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True)
    context = browser.new_context(viewport={"width":1920,"height":1080},device_scale_factor=1)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(BASE, wait_until="domcontentloaded")

    def nav(route, marker):
        page.evaluate("(route) => location.hash = route", route)
        expect(page.locator("#view").get_by_text(marker, exact=False).first).to_be_visible(timeout=30000)
        expect(page.locator("#view [role=alert]")).to_have_count(0)
        if route not in ("inicio","arquitectura","historias","operador","cuenta"):
            expect(page.locator("#view").get_by_text("Resultados", exact=True)).to_be_visible(timeout=30000)

    for route, marker in pages.items():
        nav(route, marker)
        page.screenshot(path=str(OUT / (route + ".png")), full_page=True)
        results.append({"case":"live-"+route,"status":"PASS"})

    # Empty result is different from measured zero.
    for route, marker in [("panel","No existen mediciones"),("costos","No disponible"),("reportes","No existen datos suficientes")]:
        nav(route,pages[route])
        page.locator('select[name=device]').select_option("tf1-lab-empty")
        page.get_by_role("button",name="Consultar",exact=True).click()
        expect(page.locator("#view").get_by_text(marker,exact=False).first).to_be_visible(timeout=30000)
        results.append({"case":"empty-"+route,"status":"PASS"})

    nav("cuenta","Iniciar sesión")
    form=page.locator("#account-register")
    form.locator('input[name=email]').fill("browser-home-ci@example.test")
    form.locator('input[name=password]').fill("LocalOnlyPassword789")
    form.locator('input[type=checkbox]').check()
    form.get_by_role("button",name="Registrar usuario").click()
    expect(page.get_by_text("Perfil autenticado",exact=True)).to_be_visible(timeout=30000)
    expect(page.get_by_text("Usuario de hogar",exact=True)).to_be_visible()
    page.screenshot(path=str(OUT/"account-profile.png"),full_page=True)
    results.append({"case":"account-register-profile","status":"PASS"})
    page.get_by_role("button",name="Cerrar sesión",exact=True).click()
    expect(page.get_by_text("Iniciar sesión",exact=True)).to_be_visible()
    login=page.locator("#account-login")
    login.locator('input[name=email]').fill("browser-home-ci@example.test")
    login.locator('input[name=password]').fill("LocalOnlyPassword789")
    login.get_by_role("button",name="Acceder a mi cuenta").click()
    expect(page.get_by_text("Perfil autenticado",exact=True)).to_be_visible(timeout=30000)
    page.get_by_role("button",name="Cerrar sesión",exact=True).click()
    results.append({"case":"account-login-logout","status":"PASS"})
    nav("operador","Acceso seguro")
    page.locator('#operator-login input[name=email]').fill("operator-ci@example.test")
    page.locator('#operator-login input[name=password]').fill("LocalOnlyPassword123")
    page.get_by_role("button",name="Ingresar",exact=True).click()
    expect(page.get_by_text("Operador autorizado",exact=True)).to_be_visible(timeout=30000)
    page.get_by_role("button",name="Normal (2)",exact=True).click()
    page.get_by_role("button",name="Registrar y evaluar",exact=True).click()
    expect(page.get_by_text("Evaluación completada",exact=True)).to_be_visible(timeout=30000)
    expect(page.get_by_text("No existen registros para esta consulta.",exact=True)).to_be_visible()
    results.append({"case":"operator-normal","status":"PASS"})
    page.get_by_role("button",name="Pico (9)",exact=True).click()
    page.get_by_role("button",name="Registrar y evaluar",exact=True).click()
    expect(page.get_by_text("Evaluación completada",exact=True)).to_be_visible(timeout=30000)
    expect(page.locator("#view").get_by_text("exceeding the",exact=False).first).to_be_visible()
    page.screenshot(path=str(OUT/"operator-peak.png"),full_page=True)
    results.append({"case":"operator-peak","status":"PASS"})
    edit=page.locator("#operator-edit")
    edit.locator('select[name=id]').select_option(index=1)
    edit.locator('input[name=name]').fill("Laboratorio CI actualizado")
    edit.locator('input[name=thresholdKwh]').fill("7")
    edit.locator('input[name=active]').uncheck()
    edit.locator('input[name=confirm]').check()
    edit.get_by_role("button",name="Guardar cambios").click()
    expect(page.get_by_text("Regla guardada",exact=True)).to_be_visible(timeout=30000)
    expect(page.locator('#operator-edit input[name=thresholdKwh]')).to_have_value("7")
    expect(page.locator('#operator-edit input[name=active]')).not_to_be_checked()
    page.screenshot(path=str(OUT/"operator-edit.png"),full_page=True)
    results.append({"case":"operator-edit","status":"PASS"})
    page.get_by_role("button",name="Cerrar sesión",exact=True).click()
    expect(page.get_by_text("Acceso seguro",exact=True)).to_be_visible()
    results.append({"case":"operator-logout","status":"PASS"})

    # Responsive: check the browser's actual layout, not just CSS.
    for w,h in [(1920,1080),(1366,768),(1280,720),(768,1024),(390,844)]:
        page.set_viewport_size({"width":w,"height":h})
        nav("ahorro",pages["ahorro"])
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1"),f"horizontal overflow at {w}"
        page.screenshot(path=str(OUT/f"responsive-{w}.png"),full_page=True)
        results.append({"case":f"responsive-{w}","status":"PASS"})

    page.set_viewport_size({"width":1366,"height":768})
    page.get_by_role("button",name="Modo exposición",exact=True).click()
    expect(page.locator("body")).to_have_class("presentation")
    page.get_by_role("button",name="Salir de exposición",exact=True).click()
    expect(page.locator("body")).not_to_have_class("presentation")
    results.append({"case":"presentation","status":"PASS"})
    page.get_by_role("button",name="Usar contingencia",exact=True).click()
    expect(page.locator("#banner")).to_contain_text("MODO CONTINGENCIA")
    nav("evaluacion","Ahorro observado")
    expect(page.locator("#view").get_by_text("Histórico verificado",exact=True)).to_be_visible()
    results.append({"case":"contingency","status":"PASS"})
    assert not errors, f"browser errors: {errors}"
    results.append({"case":"browser-errors","status":"PASS"})
    browser.close()

(OUT/"summary.json").write_text(json.dumps(results,indent=2),encoding="utf-8")
print(json.dumps({"passed":len(results),"failed":0,"scope":"real local Chromium and local services"},indent=2))
