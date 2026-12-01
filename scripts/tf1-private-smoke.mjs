import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {writeFileSync,mkdirSync} from 'node:fs';
const BASE='http://127.0.0.1:3000/api/v1',OP=process.env.SMARTENERGY_TEST_TOKEN;
assert.ok(OP&&process.env.SMARTENERGY_PRIVATE_SCOPE==='true');
const results=[];
async function req(label,path,{auth,method='GET',body,expected=200,host=BASE}={}){
 const res=await fetch(host+path,{method,headers:{Accept:'application/json',...(auth?{Authorization:'Bearer '+auth}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
 if(res.status!==expected){const raw=await res.text();console.error('Unexpected isolated HTTP response',label,res.status,raw.slice(0,600));assert.equal(res.status,expected,label+' HTTP status')};
 const d=method==='HEAD'?null:await res.json();
 results.push({label,status:res.status,result:'PASS'});console.log('PASS PRIVATE',label,res.status);return d;
}
async function user(email){
 const password='IsolatedOnlyPass123';
 const p=await req('register '+email,'/auth/register',{method:'POST',body:{email,password,role:'HOME_USER'},expected:201});
 const s=await req('login '+email,'/auth/login',{method:'POST',body:{email,password}});
 const me=await req('profile '+email,'/users/me',{auth:s.accessToken});
 assert.equal(me.id,p.id);assert.equal(me.email,email);assert.ok(!('passwordHash' in me));return {id:p.id,token:s.accessToken};
}
mkdirSync('tf1-browser-evidence',{recursive:true});
try{
 const a=await user('tenant-a@example.test'),b=await user('tenant-b@example.test');
 const A='demo-us08-8e6bf013-3b1',B='demo-us09-8e6bf013-3b1';
 const paths=['/measurements?deviceId='+A,'/measurements/summary?deviceId='+A,'/measurements/estimated-cost?deviceId='+A+'&tariffPerKwh=0.7','/measurements/grouped-history?deviceId='+A+'&granularity=day','/measurements/compare-periods?deviceId='+B+'&baselineFrom=2026-11-08T00:00:00.000Z&baselineTo=2026-11-14T23:59:59.999Z&comparisonFrom=2026-11-15T00:00:00.000Z&comparisonTo=2026-11-21T23:59:59.999Z','/measurements/report?deviceId='+B+'&period=month&referenceDate=2026-11-15T00:00:00.000Z','/measurements/recommendations?deviceId='+A+'&tariffPerKwh=0.7','/measurements/savings-evaluation?deviceId='+B+'&actionDate=2026-11-15T00:00:00.000Z&windowDays=7'];
 for(const p of [...paths,'/alerts','/devices','/admin/users','/admin/devices']) await req('anonymous denied '+p,p,{expected:401});
 for(const p of paths) await req('new tenant cannot read history '+p,p,{auth:a.token,expected:403});
 assert.deepEqual(await req('new tenant devices empty','/devices',{auth:a.token}),[]);
 assert.deepEqual(await req('new tenant alerts empty','/alerts',{auth:a.token}),[]);
 assert.deepEqual(await req('second tenant devices empty','/devices',{auth:b.token}),[]);
 await req('ordinary user cannot list users','/admin/users',{auth:a.token,expected:403});
 await req('ordinary user cannot list all devices','/admin/devices',{auth:a.token,expected:403});
 await req('ordinary user cannot allocate devices','/admin/devices',{auth:a.token,method:'POST',body:{ownerId:a.id,label:'Invalid'},expected:403});
 await req('ordinary user cannot read global rules','/alert-rules',{auth:a.token,expected:403});
 await req('internal ownership direct access denied','/internal/ownership/devices',{host:'http://127.0.0.1:3001/api/v1',auth:a.token,expected:403});
 await req('internal users direct access denied','/internal/ownership/users',{host:'http://127.0.0.1:3001/api/v1',expected:403});
 await req('direct energy read denied','/measurements?deviceId='+A,{host:'http://127.0.0.1:3002/api/v1',auth:a.token,expected:403});
 await req('direct alert read denied','/alerts',{host:'http://127.0.0.1:3003/api/v1',auth:a.token,expected:403});
 const users=await req('operator directory','/admin/users',{auth:OP});assert.ok(users.some(u=>u.id===a.id)&&users.some(u=>u.id===b.id));assert.ok(users.every(u=>!('passwordHash'in u)&&!('password_hash'in u)));
 const owned=await req('operator historical devices','/devices',{auth:OP});assert.equal(owned.length,8);assert.ok(owned.some(d=>d.deviceId===A));
 for(const [i,p] of paths.entries()){
  const d=await req('operator regression '+p,p,{auth:OP});
  if(i===0)assert.equal(d.length,5);
  if(i===1)assert.equal(d.totalConsumptionKwh,18);
  if(i===2)assert.equal(d.estimatedCost,12.6);
  if(i===3)assert.equal(d.totalConsumptionKwh,18);
  if(i===4)assert.equal(d.percentageChange,-25);
  if(i===5)assert.equal(d.totalConsumptionKwh,21);
  if(i===6)assert.equal(d.recommendations.length,3);
  if(i===7)assert.equal(d.savedKwh,3);
 }
 const da=await req('assign A','/admin/devices',{auth:OP,method:'POST',body:{ownerId:a.id,label:'Cocina A'},expected:201});
 const db=await req('assign B','/admin/devices',{auth:OP,method:'POST',body:{ownerId:b.id,label:'Oficina B'},expected:201});
 assert.notEqual(da.deviceId,db.deviceId);
 assert.deepEqual((await req('A own devices','/devices',{auth:a.token})).map(d=>d.deviceId),[da.deviceId]);
 assert.deepEqual((await req('B own devices','/devices',{auth:b.token})).map(d=>d.deviceId),[db.deviceId]);
 const empty=await req('A allocated device empty','/measurements/summary?deviceId='+da.deviceId,{auth:a.token});assert.equal(empty.totalMeasurements,0);
 const reading=(deviceId,consumptionKwh)=>({deviceId,consumptionKwh,measuredAt:new Date().toISOString(),operationId:randomUUID()});
 await req('ordinary user cannot ingest','/operator/monitoring/readings',{auth:a.token,method:'POST',body:reading(da.deviceId,9),expected:403});
 const operationA=reading(da.deviceId,9);
 const pa=await req('operator records A','/operator/monitoring/readings',{auth:OP,method:'POST',body:operationA,expected:201});
 const again=await req('idempotent operation replay','/operator/monitoring/readings',{auth:OP,method:'POST',body:operationA,expected:201});
 assert.deepEqual(again,pa);
 await req('same operation different payload denied','/operator/monitoring/readings',{auth:OP,method:'POST',body:{...operationA,consumptionKwh:10},expected:409});
 await req('operation ID required in private scope','/operator/monitoring/readings',{auth:OP,method:'POST',body:{deviceId:da.deviceId,consumptionKwh:2,measuredAt:new Date().toISOString()},expected:400});
 const pb=await req('operator records B','/operator/monitoring/readings',{auth:OP,method:'POST',body:reading(db.deviceId,7),expected:201});
 assert.equal(pa.alertEvaluationStatus,'completed');assert.equal(pb.alertEvaluationStatus,'completed');
 assert.ok(pa.evaluation.alerts.length&&pb.evaluation.alerts.length);
 const sa=await req('A sees only own summary','/measurements/summary?deviceId='+da.deviceId,{auth:a.token});assert.equal(sa.totalConsumptionKwh,9);
 const sb=await req('B sees only own summary','/measurements/summary?deviceId='+db.deviceId,{auth:b.token});assert.equal(sb.totalConsumptionKwh,7);
 for(const [u,other] of [[a,db],[b,da]]){
  for(const p of ['/measurements','/measurements/summary','/measurements/estimated-cost','/measurements/grouped-history','/measurements/report','/measurements/recommendations','/measurements/savings-evaluation','/measurements/compare-periods'])await req('cross tenant '+u.id.slice(0,8)+' '+p,p+'?deviceId='+other.deviceId,{auth:u.token,expected:403});
  await req('missing filter cannot aggregate other devices','/measurements/summary',{auth:u.token,expected:403});
 }
 const aa=await req('A own alerts','/alerts',{auth:a.token}),ab=await req('B own alerts','/alerts',{auth:b.token});assert.equal(aa.length,1);assert.equal(ab.length,1);assert.ok(aa.every(x=>x.deviceId===da.deviceId)&&ab.every(x=>x.deviceId===db.deviceId));
 await req('A cannot read B measurement UUID','/measurements/'+pb.measurement.id,{auth:a.token,expected:404});
 await req('B cannot read A alert UUID','/alerts/'+pa.evaluation.alerts[0].id,{auth:b.token,expected:404});
 const encoded='%'+pb.measurement.id.charCodeAt(0).toString(16)+pb.measurement.id.slice(1);
 await req('A cannot read encoded B UUID','/measurements/'+encoded+'?deviceId='+da.deviceId,{auth:a.token,expected:404});
 await req('duplicate filter denied','/measurements/summary?deviceId='+da.deviceId+'&deviceId='+db.deviceId,{auth:a.token,expected:403});
 await req('invalid bearer denied','/measurements?deviceId='+da.deviceId,{auth:'invalid',expected:401});
 await req('HEAD cannot leak record existence','/measurements/'+pb.measurement.id,{auth:a.token,method:'HEAD',expected:405});
 await req('invalid reference date rejected','/measurements/report?deviceId='+da.deviceId+'&period=month&referenceDate=0001-01-01',{auth:a.token,expected:400});
 writeFileSync('tf1-browser-evidence/private-http.json',JSON.stringify({complete:true,passed:results.length,results},null,2));console.log(JSON.stringify({privateHttpPassed:results.length,failed:0}));
}catch(e){writeFileSync('tf1-browser-evidence/private-http.json',JSON.stringify({complete:false,passed:results.length,results,error:e.message},null,2));throw e}
