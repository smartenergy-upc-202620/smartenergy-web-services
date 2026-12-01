import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { performance } from 'node:perf_hooks';
const OUT='tf1-architecture-evidence';
mkdirSync(OUT,{recursive:true});
const base={monolith:'http://127.0.0.1:3100',microservices:'http://127.0.0.1:3000'};
const env={...process.env,SMARTENERGY_EXPERIMENT:'1',NODE_ENV:'production',JWT_SECRET:'tf1-isolated-ci-jwt-not-production',SMARTENERGY_WRITE_KEY:'tf1-isolated-ci-write-key-not-production',DB_SYNCHRONIZE:'false',DB_SSL:'false',USER_SERVICE_URL:'http://127.0.0.1:3001',ENERGY_SERVICE_URL:'http://127.0.0.1:3002',ALERT_SERVICE_URL:'http://127.0.0.1:3003'};
const verifyDb=(raw,name)=>{const u=new URL(raw);assert.equal(u.protocol,'postgresql:');assert.equal(u.hostname,'127.0.0.1');assert.equal(u.pathname,'/'+name);assert.equal(u.search,'');assert.equal(u.hash,'')};
verifyDb(env.DATABASE_URL,'tf1_micro');verifyDb(env.MONOLITH_DATABASE_URL,'tf1_monolith');
const procs=new Map(), sessions={},cases=[],samples=[],faults=[];
const app=(name,entry,extra={})=>{
  assert.ok(existsSync(entry+'.js')||existsSync(entry),entry);
  const log=createWriteStream(OUT+'/'+name+'.log',{flags:'a'});
  const proc=spawn(process.execPath,[entry],{env:{...env,...extra},stdio:['ignore','pipe','pipe']});
  proc.stdout.pipe(log,{end:false});proc.stderr.pipe(log,{end:false});proc.on('exit',()=>log.end());procs.set(name,proc);return proc;
};
async function stop(name){const p=procs.get(name);if(!p||p.exitCode!==null||p.signalCode!==null)return;const done=once(p,'exit');p.kill('SIGTERM');await Promise.race([done,sleep(5000)]);if(p.exitCode===null&&p.signalCode===null){p.kill('SIGKILL');await done}}
async function request(origin,path,{method='GET',body,token,timeout=15000}={}){
  const start=performance.now();
  const r=await fetch(origin+path,{method,headers:{Accept:'application/json',...(body===undefined?{}:{'Content-Type':'application/json'}),...(token?{Authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(timeout)});
  const data=await r.json();return {status:r.status,data,ms:performance.now()-start};
}
async function health(origin){for(let i=0;i<60;i++){try{if((await request(origin,'/api/v1/health',{timeout:1500})).status===200)return}catch{}await sleep(1000)}throw Error('Health unavailable: '+origin)}
const norm=v=>Array.isArray(v)?v.map(norm):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().filter(k=>!['id','ruleId','createdAt','generatedAt','timestamp','accessToken'].includes(k)).map(k=>[k,norm(v[k])])):v;
const P='/api/v1', A='tf1-lab-a', B='tf1-lab-b', C='tf1-lab-empty';
const credentials={email:'operator@tf1.example.test',password:'LocalOnlyPassword123',role:'BUSINESS_ADMIN'};
async function register(origin){const r=await request(origin,P+'/auth/register',{method:'POST',body:credentials});assert.equal(r.status,201);assert.ok(r.data.id);return r.data.id}
async function login(name,origin){const r=await request(origin,P+'/auth/login',{method:'POST',body:{email:credentials.email,password:credentials.password}});assert.equal(r.status,200);assert.ok(r.data.accessToken);sessions[name]=r.data.accessToken}
async function pair(label,path,options={},expected=200,check,compare=true){
  const outputs={};
  for(const name of Object.keys(base)){const r=await request(base[name],P+path,{...options,token:options.auth?sessions[name]:undefined});assert.equal(r.status,expected,label+' '+name);if(check)check(r.data);outputs[name]={status:r.status,data:norm(r.data)}}
  if(compare)assert.deepEqual(outputs.monolith.data,outputs.microservices.data,label+' equivalent response');
  cases.push({label,path,expected,monolith:outputs.monolith.status,microservices:outputs.microservices.status,equivalent:compare?'normalized-body':'status-and-explicit-assertions',result:'PASS',responses:outputs});
  console.log('PASS',label,expected);
}
const iso=(day,h='12:00:00')=>'2026-11-'+String(day).padStart(2,'0')+'T'+h+'.000Z';
const qs=o=>new URLSearchParams(o).toString();
const reading=(deviceId,consumptionKwh,measuredAt)=>({deviceId,consumptionKwh,measuredAt});
const summarize=arr=>{const v=[...arr].sort((a,b)=>a-b);return {n:v.length,p50Ms:+v[Math.ceil(v.length*.5)-1].toFixed(3),p95Ms:+v[Math.ceil(v.length*.95)-1].toFixed(3),meanMs:+(v.reduce((a,b)=>a+b,0)/v.length).toFixed(3),maxMs:+v.at(-1).toFixed(3)}};
let report={complete:false};
try{
  app('user','dist/apps/user-service/main');app('energy','dist/apps/energy-monitoring-service/main');app('alert','dist/apps/alert-service/main');
  await Promise.all([3001,3002,3003].map(p=>health('http://127.0.0.1:'+p)));
  const microID=await register('http://127.0.0.1:3001');
  app('gateway','dist/apps/api-gateway/main',{SMARTENERGY_OPERATOR_IDS:microID});await health(base.microservices);
  app('monolith','dist/experiments/monolith/main');await health(base.monolith);
  const monoID=await register(base.monolith);await stop('monolith');app('monolith','dist/experiments/monolith/main',{SMARTENERGY_OPERATOR_IDS:monoID});await health(base.monolith);
  for(const name of Object.keys(base))await login(name,base[name]);
  await pair('identity profile','/users/me',{auth:true},200,d=>assert.equal(d.email,credentials.email));
  await pair('operator access','/operator/monitoring/access',{auth:true},200,d=>assert.equal(d.authorised,true));
  await pair('anonymous write rejected','/measurements',{method:'POST',body:reading(A,2,iso(2))},401,undefined,false);
  await pair('threshold rule','/alert-rules',{method:'POST',body:{name:'Experiment threshold',thresholdKwh:5,active:true},auth:true},201,d=>assert.equal(d.thresholdKwh,5));
  for(const [id,rows] of [[A,[[2,iso(2,'15:00:00')],[2,iso(3,'15:00:00')],[2.5,iso(4,'08:00:00')],[2.5,iso(5,'08:00:00')],[9,iso(6,'20:00:00')]]],[B,[[6,iso(9)],[6,iso(12)],[4.5,iso(16)],[4.5,iso(19)]]]]){
    for(const [value,at] of rows)await pair('seed '+id+' '+at,'/measurements',{method:'POST',body:reading(id,value,at),auth:true},201,d=>assert.equal(d.consumptionKwh,value));
  }
  await pair('US01 summary','/measurements/summary?'+qs({deviceId:A}),{},200,d=>{assert.equal(d.totalConsumptionKwh,18);assert.equal(d.totalMeasurements,5)});
  await pair('US02 device readings','/measurements?'+qs({deviceId:A}),{},200,d=>assert.equal(d.length,5));
  await pair('US03 cost','/measurements/estimated-cost?'+qs({deviceId:A,tariffPerKwh:.7}),{},200,d=>assert.equal(d.estimatedCost,12.6));
  for(const granularity of ['day','week','month'])await pair('US04 '+granularity,'/measurements/grouped-history?'+qs({deviceId:A,granularity}),{},200,d=>assert.equal(d.totalConsumptionKwh,18));
  await pair('US05 comparison','/measurements/compare-periods?'+qs({deviceId:B,baselineFrom:iso(8,'00:00:00'),baselineTo:'2026-11-14T23:59:59.999Z',comparisonFrom:iso(15,'00:00:00'),comparisonTo:'2026-11-21T23:59:59.999Z'}),{},200,d=>assert.equal(d.percentageChange,-25));
  await pair('US06 monthly report','/measurements/report?'+qs({deviceId:B,period:'month',referenceDate:iso(15)}),{},200,d=>assert.equal(d.totalConsumptionKwh,21));
  await pair('US06 empty report','/measurements/report?'+qs({deviceId:C,period:'month',referenceDate:iso(15)}),{},200,d=>assert.equal(d.hasData,false));
  await pair('US07 normal automatic evaluation','/operator/monitoring/readings',{method:'POST',auth:true,body:reading('tf1-lab-operator',2,iso(25))},201,d=>{assert.equal(d.alertEvaluationStatus,'completed');assert.equal(d.evaluation.alerts.length,0)});
  await pair('US07 peak automatic evaluation','/operator/monitoring/readings',{method:'POST',auth:true,body:reading('tf1-lab-operator',9,iso(26))},201,d=>{assert.equal(d.alertEvaluationStatus,'completed');assert.equal(d.evaluation.alerts.length,1)});
  await pair('US07 stored alerts','/alerts',{},200,d=>assert.equal(d.length,1));
  await pair('US08 recommendations','/measurements/recommendations?'+qs({deviceId:A,tariffPerKwh:.7}),{},200,d=>{assert.equal(d.recommendations.length,3);assert.equal(d.totalConsumptionKwh,18)});
  await pair('US08 insufficient','/measurements/recommendations?'+qs({deviceId:C}),{},200,d=>assert.equal(d.hasSufficientData,false));
  await pair('US08 invalid tariff','/measurements/recommendations?'+qs({deviceId:A,tariffPerKwh:0}),{},400,undefined,false);
  await pair('US09 savings','/measurements/savings-evaluation?'+qs({deviceId:B,actionDate:iso(15,'00:00:00'),windowDays:7}),{},200,d=>{assert.equal(d.savedKwh,3);assert.equal(d.percentageChange,-25)});
  await pair('US09 insufficient','/measurements/savings-evaluation?'+qs({deviceId:C,actionDate:iso(15,'00:00:00'),windowDays:7}),{},200,d=>assert.equal(d.hasSufficientData,false));
  await pair('US09 invalid window','/measurements/savings-evaluation?'+qs({deviceId:B,actionDate:iso(15,'00:00:00'),windowDays:0}),{},400,undefined,false);
  const reads=['/measurements/summary?'+qs({deviceId:A}),'/measurements/estimated-cost?'+qs({deviceId:A,tariffPerKwh:.7}),'/measurements/recommendations?'+qs({deviceId:A,tariffPerKwh:.7})];
  for(let i=0;i<10;i++)for(const name of Object.keys(base))await request(base[name],P+reads[i%reads.length]);
  for(let i=0;i<90;i++){const path=reads[i%reads.length];const order=i%2?['microservices','monolith']:['monolith','microservices'];for(const name of order){const r=await request(base[name],P+path);assert.equal(r.status,200);samples.push({architecture:name,endpoint:path.split('?')[0],iteration:i,ms:+r.ms.toFixed(3)})}}
  const latency=Object.fromEntries(Object.keys(base).map(n=>[n,summarize(samples.filter(s=>s.architecture===n).map(s=>s.ms))]));
  async function probe(name,path){try{const r=await request(base[name],P+path,{timeout:5000});return r.status}catch{return 'unreachable'}}
  await stop('alert');const microAlert=await probe('microservices','/alerts'),microEnergy=await probe('microservices','/measurements/summary?deviceId='+A),microReady=await probe('microservices','/system/readiness');assert.equal(microAlert,503);assert.equal(microEnergy,200);assert.equal(microReady,503);faults.push({experiment:'stop standalone Alert Service process',architecture:'microservices',alerts:microAlert,energy:microEnergy,readiness:microReady});
  await stop('monolith');const monoAlert=await probe('monolith','/alerts'),monoEnergy=await probe('monolith','/measurements/summary?deviceId='+A);assert.equal(monoAlert,'unreachable');assert.equal(monoEnergy,'unreachable');faults.push({experiment:'stop single application process containing all contexts',architecture:'monolith',alerts:monoAlert,energy:monoEnergy});
  report={complete:true,pairedCases:cases.length,requestsForPairedCases:cases.length*2,latency,benchmark:{warmupPerArchitecture:10,measuredPerArchitecture:90,concurrency:1,endpoints:reads.map(x=>x.split('?')[0]),scope:'same CI runner, loopback, warm, synthetic 9 readings plus operator readings; not cloud'},faults,limitations:['Process-level failure comparison; not a simulated internal exception.','One physical PostgreSQL server; separate experimental databases.','Monolith uses one public schema and one DataSource; microservices use three schemas and pools.','Not a load test, no statistical confidence interval, no claim of universal speed advantage.']};console.log(JSON.stringify(report,null,2));
}catch(e){report={complete:false,pairedCases:cases.length,error:e.message};console.error(e);process.exitCode=1}finally{
  writeFileSync(OUT+'/summary.json',JSON.stringify(report,null,2));
  writeFileSync(OUT+'/equivalence.json',JSON.stringify(cases,null,2));
  writeFileSync(OUT+'/latency.csv','architecture,endpoint,iteration,ms\n'+samples.map(s=>[s.architecture,s.endpoint,s.iteration,s.ms].join(',')).join('\n')+'\n');
  writeFileSync(OUT+'/faults.json',JSON.stringify(faults,null,2));
  for(const name of [...procs.keys()].reverse())await stop(name);
}
