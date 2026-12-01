import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
const base = 'http://127.0.0.1:3000';
const evidence = resolve(process.argv[2] || 'sprint4-evidence');
await mkdir(evidence, {recursive:true});
const records = [];
const stamp = randomUUID().slice(0,12);
const ids = {us08:`s4-us08-${stamp}`, us09:`s4-us09-${stamp}`, few:`s4-few-${stamp}`, empty:`s4-empty-${stamp}`};
const actionDate='2026-11-15T00:00:00.000Z';
const recPath='/api/v1/measurements/recommendations';
const evalPath='/api/v1/measurements/savings-evaluation';
async function request(label,path,expected,body,check) {
  const method=body===undefined?'GET':'POST';
  let entry={label,method,url:base+path,requestBody:body};
  try {
    const res=await fetch(base+path,{method, ...(body!==undefined?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
    const txt=await res.text();let data; try{data=JSON.parse(txt)}catch{data=txt}
    Object.assign(entry,{status:res.status,response:data});
    assert.equal(res.status,expected,`${label}: expected HTTP ${expected}, got ${res.status}`);
    if(check) check(data);
    entry.pass=true;
  }catch(e){entry.pass=false;entry.error=e.message;}
  records.push(entry); console.log(`${entry.pass?'PASS':'FAIL'} ${label}: HTTP ${entry.status??'N/A'}${entry.error?' - '+entry.error:''}`);
  await writeFile(join(evidence,label+'.json'),JSON.stringify(entry,null,2));
  if(!entry.pass) throw Error(entry.error);
  return entry.response;
}
function query(path,params){return path+'?'+new URLSearchParams(params).toString()}
async function seed(id,rows){for(let i=0;i<rows.length;i++){const [consumptionKwh,measuredAt]=rows[i];await request(`${id}-${i+1}`,'/api/v1/measurements',201,{deviceId:id,consumptionKwh,measuredAt},v=>assert.ok(v.id));}}
const us08Rows=[[2,'2026-11-02T15:00:00.000Z'],[2,'2026-11-03T15:00:00.000Z'],[2.5,'2026-11-04T08:00:00.000Z'],[2.5,'2026-11-05T08:00:00.000Z'],[9,'2026-11-06T20:00:00.000Z']];
const us09Rows=[[6,'2026-11-09T12:00:00.000Z'],[6,'2026-11-12T12:00:00.000Z'],[4.5,'2026-11-16T12:00:00.000Z'],[4.5,'2026-11-19T12:00:00.000Z']];
let error=null;
try{
  await request('01-health','/api/v1/system/health',200,undefined,v=>assert.equal(v.status,'ok'));
  await request('02-openapi','/docs-json',200,undefined,v=>{assert.ok(v.paths[recPath]?.get);assert.ok(v.paths[evalPath]?.get)});
  await seed(ids.us08,us08Rows);await seed(ids.us09,us09Rows);await seed(ids.few,[[6,'2026-11-09T12:00:00.000Z']]);
  await request('03-us08-recommendations',query(recPath,{deviceId:ids.us08,tariffPerKwh:'0.7'}),200,undefined,v=>{assert.equal(v.hasSufficientData,true);assert.equal(v.analyzedMeasurements,5);assert.equal(v.totalConsumptionKwh,18);assert.deepEqual(v.recommendations.map(x=>[x.type,x.estimatedSavingKwh,x.estimatedSavingCost]),[['INCREASING_TREND',7.167,5.02],['PEAK_CONSUMPTION',5.4,3.78],['OFF_HOURS_CONSUMPTION',.5,.35]]);});
  await request('04-us08-no-tariff',query(recPath,{deviceId:ids.us08}),200,undefined,v=>assert.ok(v.recommendations.every(x=>x.estimatedSavingCost===null)));
  await request('05-us08-insufficient',query(recPath,{deviceId:ids.few}),200,undefined,v=>{assert.equal(v.hasSufficientData,false);assert.deepEqual(v.recommendations,[]);});
  await request('06-us08-invalid-tariff',query(recPath,{deviceId:ids.us08,tariffPerKwh:'0'}),400);
  await request('07-us09-reduced',query(evalPath,{deviceId:ids.us09,actionDate,windowDays:'7'}),200,undefined,v=>{assert.equal(v.result,'reduced');assert.equal(v.before.totalConsumptionKwh,12);assert.equal(v.after.totalConsumptionKwh,9);assert.equal(v.percentageChange,-25);assert.equal(v.savedKwh,3);});
  await request('08-us09-insufficient',query(evalPath,{deviceId:ids.few,actionDate}),200,undefined,v=>{assert.equal(v.result,'insufficient_data');assert.equal(v.differenceKwh,null);});
  await request('09-us09-unfinished',query(evalPath,{deviceId:ids.us09,actionDate:new Date().toISOString()}),200,undefined,v=>assert.equal(v.hasSufficientData,false));
  await request('10-us09-invalid-window',query(evalPath,{deviceId:ids.us09,actionDate,windowDays:'0'}),400);
}catch(e){error=e.message;process.exitCode=1;}
const summary={timestamp:new Date().toISOString(),base,deviceIds:ids,actionDate,requests:records.length,passed:records.filter(x=>x.pass).length,failed:records.filter(x=>!x.pass).length,complete:!error,error,results:records.map(({label,status,pass})=>({label,status,pass}))};
await writeFile(join(evidence,'smoke-summary.json'),JSON.stringify(summary,null,2));console.log(JSON.stringify(summary,null,2));
