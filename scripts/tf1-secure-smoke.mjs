import assert from 'node:assert/strict';
const base='http://127.0.0.1:3000/api/v1';
const key=process.env.SMARTENERGY_WRITE_KEY;
if(!key||!process.env.SMARTENERGY_TEST_TOKEN)throw Error('Run only on an isolated local database with test operator configuration');
const token=process.env.SMARTENERGY_TEST_TOKEN;
const device='tf1-lab-ci';
let passed=0;
const readTimes=[];
async function req(label,path,{method='GET',body,auth,expected=200,origin,host=base,internal=false}={}){
  const headers={Accept:'application/json',...(body===undefined?{}:{'Content-Type':'application/json'}),...(auth?{Authorization:'Bearer '+auth}:{}),...(internal?{'x-smartenergy-write-key':key}:{}),...(origin?{Origin:origin}:{})};
  const start=performance.now();
  const res=await fetch(host+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
  assert.equal(res.status,expected,label);const data=await res.json();
  if(origin)assert.equal(res.headers.get('access-control-allow-origin'),origin,label+' CORS');
  const elapsed=Math.round(performance.now()-start);if(method==='GET'&&res.ok)readTimes.push(elapsed);
  passed++;console.log('PASS',label,res.status,elapsed+'ms');return data;
}
for(const port of [3001,3002,3003]) {
  const d=await req('database readiness '+port,'/readiness',{host:'http://127.0.0.1:'+port+'/api/v1'});
  assert.equal(d.database,'up');
}
const ready=await req('system database readiness','/system/readiness');assert.equal(ready.status,'ok');
const stamp=new Date().toISOString(),reading={deviceId:device,consumptionKwh:9,measuredAt:stamp};
await req('deny direct energy write','/measurements',{method:'POST',body:reading,expected:403,host:'http://127.0.0.1:3002/api/v1'});
await req('deny direct alert write','/alerts/evaluate',{method:'POST',body:{deviceId:device,consumptionKwh:9},expected:403,host:'http://127.0.0.1:3003/api/v1'});
await req('deny anonymous gateway write','/measurements',{method:'POST',body:reading,expected:401});
await req('deny anonymous workflow','/operator/monitoring/readings',{method:'POST',body:reading,expected:401});
await req('deny invalid JWT','/operator/monitoring/readings',{method:'POST',body:reading,expected:401,auth:'bad'});
await req('operator permission','/operator/monitoring/access',{auth:token,origin:'http://127.0.0.1:8000'});
const rule=await req('create threshold','/alert-rules',{method:'POST',body:{name:'TF1 isolated test '+device,thresholdKwh:5,active:true},auth:token,expected:201});
let normal=await req('automatic evaluation normal','/operator/monitoring/readings',{method:'POST',body:{...reading,consumptionKwh:2},auth:token,expected:201});
assert.equal(normal.alertEvaluationStatus,'completed');assert.equal(normal.evaluation.alerts.length,0);
let peak=await req('automatic evaluation peak','/operator/monitoring/readings',{method:'POST',body:reading,auth:token,expected:201});
assert.equal(peak.alertEvaluationStatus,'completed');assert.ok(peak.evaluation.alerts.some(a=>a.deviceId===device));
const rows=await req('persisted readings','/measurements?deviceId='+device);assert.equal(rows.length,2);
const alerts=await req('persisted alerts','/alerts');assert.ok(alerts.some(a=>a.deviceId===device));
const summary=await req('updated summary','/measurements/summary?deviceId='+device);assert.equal(summary.totalConsumptionKwh,11);
const cost=await req('estimated cost','/measurements/estimated-cost?deviceId='+device+'&tariffPerKwh=0.7');assert.equal(cost.estimatedCost,7.7);
await req('invalid lab id','/operator/monitoring/readings',{method:'POST',body:{...reading,deviceId:'not-laboratory'},auth:token,expected:400});
await req('invalid negative reading','/operator/monitoring/readings',{method:'POST',body:{...reading,consumptionKwh:-1},auth:token,expected:400});
const rec=await req('insufficient recommendations','/measurements/recommendations?deviceId='+device+'&tariffPerKwh=0.7');assert.equal(rec.hasSufficientData,false);
const ev=await req('unfinished evaluation','/measurements/savings-evaluation?deviceId='+device+'&actionDate='+encodeURIComponent(stamp)+'&windowDays=7');assert.equal(ev.hasSufficientData,false);
// Historical laboratory records in an isolated CI database; no production writes.
const A='demo-us08-8e6bf013-3b1', B='demo-us09-8e6bf013-3b1';
for(const [id,values] of [[A,[[2,'2026-11-02T15:00:00.000Z'],[2,'2026-11-03T15:00:00.000Z'],[2.5,'2026-11-04T08:00:00.000Z'],[2.5,'2026-11-05T08:00:00.000Z'],[9,'2026-11-06T20:00:00.000Z']]],[B,[[6,'2026-11-09T12:00:00.000Z'],[6,'2026-11-12T12:00:00.000Z'],[4.5,'2026-11-16T12:00:00.000Z'],[4.5,'2026-11-19T12:00:00.000Z']]]]){
  for(const [consumptionKwh,measuredAt] of values)await req('seed '+id,'/measurements',{method:'POST',body:{deviceId:id,consumptionKwh,measuredAt},auth:token,expected:201});
}
for(const granularity of ['day','week','month']){
  const h=await req('US04 '+granularity,'/measurements/grouped-history?deviceId='+A+'&granularity='+granularity);
  assert.equal(h.totalConsumptionKwh,18);assert.equal(h.hasData,true);
}
const compare=await req('US05 periods','/measurements/compare-periods?deviceId='+B+'&baselineFrom=2026-11-08T00:00:00.000Z&baselineTo=2026-11-14T23:59:59.999Z&comparisonFrom=2026-11-15T00:00:00.000Z&comparisonTo=2026-11-21T23:59:59.999Z');assert.equal(compare.percentageChange,-25);
const report=await req('US06 monthly report','/measurements/report?deviceId='+B+'&period=month&referenceDate=2026-11-15T00:00:00.000Z');assert.equal(report.totalConsumptionKwh,21);
const week=await req('US06 weekly report','/measurements/report?deviceId='+B+'&period=week&referenceDate=2026-11-10T00:00:00.000Z');assert.equal(week.totalConsumptionKwh,12);
const noReport=await req('US06 empty report','/measurements/report?deviceId=tf1-lab-empty&period=month&referenceDate=2026-11-15T00:00:00.000Z');assert.equal(noReport.hasData,false);
const rs=await req('US08 three strategies','/measurements/recommendations?deviceId='+A+'&tariffPerKwh=0.7');assert.equal(rs.recommendations.length,3);assert.equal(rs.totalConsumptionKwh,18);
await req('US08 invalid tariff','/measurements/recommendations?deviceId='+A+'&tariffPerKwh=0',{expected:400});
const savings=await req('US09 completed evaluation','/measurements/savings-evaluation?deviceId='+B+'&actionDate=2026-11-15T00:00:00.000Z&windowDays=7');assert.equal(savings.percentageChange,-25);assert.equal(savings.savedKwh,3);
await req('US09 invalid window','/measurements/savings-evaluation?deviceId='+B+'&actionDate=2026-11-15T00:00:00.000Z&windowDays=0',{expected:400});
// Compare the scope boundary and real administrative update in the isolated DB.
await req('deny direct energy read','/measurements?deviceId='+A,{expected:403,host:'http://127.0.0.1:3002/api/v1'});
await req('deny direct alerts read','/alerts',{expected:403,host:'http://127.0.0.1:3003/api/v1'});
await req('deny missing device scope','/measurements/summary',{expected:403});
await req('deny unapproved device','/measurements/summary?deviceId=private-fixture',{expected:403});
await req('deny duplicate scope filter','/measurements/summary?deviceId='+A+'&deviceId='+B,{expected:403});
await req('deny operator unapproved lab write','/operator/monitoring/readings',{method:'POST',body:{...reading,deviceId:'tf1-lab-unapproved'},auth:token,expected:403});
// Synthetic negative fixture bypasses Gateway only in isolated CI with its internal test key.
const privateRow=await req('create out-of-scope synthetic fixture','/measurements',{method:'POST',body:{...reading,deviceId:'private-fixture'},expected:201,host:'http://127.0.0.1:3002/api/v1',internal:true});
await req('deny record by UUID outside scope','/measurements/'+privateRow.id,{expected:404});
const encodedId='%'+privateRow.id.charCodeAt(0).toString(16)+privateRow.id.slice(1);
await req('deny encoded UUID outside scope','/measurements/'+encodedId+'?deviceId='+A,{expected:404});
const privateAlerts=await req('generate out-of-scope synthetic alert','/alerts/evaluate',{method:'POST',body:{deviceId:'private-fixture',consumptionKwh:9},expected:200,host:'http://127.0.0.1:3003/api/v1',internal:true});
assert.ok(privateAlerts.alerts.length);
await req('deny private alert by UUID','/alerts/'+privateAlerts.alerts[0].id,{expected:404});
const filteredAlerts=await req('filter private alerts','/alerts');assert.ok(filteredAlerts.every(a=>a.deviceId!=='private-fixture'));
await req('deny anonymous rules','/alert-rules',{expected:401});
await req('deny anonymous update','/alert-rules/'+rule.id,{method:'PUT',body:{name:'not authorised',thresholdKwh:8,active:false},expected:401});
const updated=await req('update rule','/alert-rules/'+rule.id,{method:'PUT',body:{name:'TF1 updated threshold',thresholdKwh:8,active:false},auth:token});
assert.equal(updated.id,rule.id);assert.equal(updated.active,false);assert.equal(updated.thresholdKwh,8);assert.equal(updated.createdAt,rule.createdAt);
const rules=await req('read persisted rule','/alert-rules',{auth:token});assert.ok(rules.some(x=>x.id===rule.id&&x.active===false&&x.thresholdKwh===8));
const silent=await req('inactive rule not triggered','/operator/monitoring/readings',{method:'POST',body:reading,auth:token,expected:201});assert.equal(silent.evaluation.alerts.length,0);
const preserved=await req('historic alert preserved','/alerts');assert.ok(preserved.some(a=>a.deviceId===device));
await req('restore active test rule','/alert-rules/'+rule.id,{method:'PUT',body:{name:'TF1 isolated test '+device,thresholdKwh:5,active:true},auth:token});
for(const id of ['tf1-lab-kitchen','tf1-lab-office','tf1-lab-fridge','tf1-lab-climate']){
  const rows=await req('seeded portfolio '+id,'/measurements?deviceId='+id);
  assert.equal(rows.length,120);
  assert.equal(new Set(rows.map(x=>x.id)).size,120);
  assert.ok(rows.every(x=>x.deviceId===id&&x.consumptionKwh>0));
}
const home=await req('register ordinary user','/auth/register',{method:'POST',body:{email:'home-ci@example.test',password:'LocalOnlyPassword456',role:'HOME_USER'},expected:201});
const session=await req('login ordinary user','/auth/login',{method:'POST',body:{email:'home-ci@example.test',password:'LocalOnlyPassword456'}});
const profile=await req('authenticated home profile','/users/me',{auth:session.accessToken});
assert.equal(profile.id,home.id);assert.equal(profile.role,'HOME_USER');assert.ok(!('password' in profile)&&!('passwordHash' in profile));
await req('ordinary account cannot operate','/operator/monitoring/access',{auth:session.accessToken,expected:403});
readTimes.sort((a,b)=>a-b);
console.log(JSON.stringify({requestsPassed:passed,device,complete:true,localReadLatency:{count:readTimes.length,p95Ms:readTimes[Math.max(0,Math.ceil(readTimes.length*.95)-1)],maxMs:readTimes.at(-1),targetMs:2000,scope:'isolated CI, not Render'}},null,2));
