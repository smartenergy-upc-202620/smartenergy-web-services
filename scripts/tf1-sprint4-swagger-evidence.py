"""Real browser interaction with local Swagger. No production access."""
import json
from pathlib import Path
from urllib.parse import urlparse,parse_qs
from playwright.sync_api import sync_playwright,expect

OUT=Path("tf1-sprint4-evidence")
report=json.loads((OUT/"newman-report.json").read_text())
assert report["run"]["stats"]["assertions"]["failed"]==0
smoke=json.loads((OUT/"http"/"smoke-summary.json").read_text())
assert smoke["complete"] and smoke["failed"]==0
ids=smoke["deviceIds"]
results=[]
with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True)
    ctx=browser.new_context(viewport={"width":1600,"height":1000},record_video_dir=str(OUT/"video"),record_video_size={"width":1600,"height":1000})
    page=ctx.new_page()
    page.goto("http://127.0.0.1:3000/docs",wait_until="networkidle",timeout=45000)
    expect(page.locator(".swagger-ui .info").first).to_be_visible()
    page.screenshot(path=str(OUT/"swagger-overview.png"),full_page=True)
    for name,route,params,expected in [
      ("US08","/api/v1/measurements/recommendations",{"deviceId":ids["us08"],"tariffPerKwh":"0.7"},"7.167"),
      ("US09","/api/v1/measurements/savings-evaluation",{"deviceId":ids["us09"],"actionDate":"2026-11-15T00:00:00.000Z","windowDays":"7"},"-25")
    ]:
        path=page.locator(".opblock-summary-path").filter(has_text=route)
        expect(path).to_have_count(1)
        block=page.locator(".opblock").filter(has=path)
        block.locator(".opblock-summary").click()
        block.get_by_role("button",name="Try it out").click()
        for key,value in params.items():
            field=block.locator('tr[data-param-name="'+key+'"] input')
            expect(field).to_have_count(1)
            field.fill(value)
        with page.expect_response(lambda r:r.request.method=="GET" and urlparse(r.url).path==route,timeout=30000) as req:
            block.get_by_role("button",name="Execute",exact=True).click()
        response=req.value
        assert response.status==200,(name,response.status)
        data=response.json()
        if name=="US08":
            assert data["totalConsumptionKwh"]==18
            assert len(data["recommendations"])==3
        else:
            assert data["percentageChange"]==-25 and data["savedKwh"]==3
        expect(block.locator(".live-responses-table")).to_contain_text("200")
        expect(block.locator(".live-responses-table")).to_contain_text(expected)
        block.locator(".live-responses-table").scroll_into_view_if_needed()
        page.screenshot(path=str(OUT/(name.lower()+"-swagger-response.png")),full_page=True)
        (OUT/(name.lower()+"-swagger-response.json")).write_text(json.dumps(data,indent=2),encoding="utf-8")
        results.append({"case":name,"status":"PASS","http":response.status})
        print("PASS SWAGGER",name,response.status,flush=True)
        page.wait_for_timeout(2500)
        block.locator(".opblock-summary").click()
    ctx.close()
    browser.close()
(OUT/"swagger-summary.json").write_text(json.dumps({"results":results,"scope":"Actual local Swagger browser requests; synthetic test data; not production or team testimony."},indent=2),encoding="utf-8")
