// Explicit synthetic academic seed; safe to repeat, never updates or deletes existing readings.
import pg from 'pg';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const enabled=process.env.SMARTENERGY_SEED_ACADEMIC==='1';
if(!enabled){console.log('Academic dataset seed disabled');process.exit(0)}
if(!process.env.DATABASE_URL)throw Error('DATABASE_URL required');
const devices=[['tf1-lab-kitchen',1.8],['tf1-lab-office',1.2],['tf1-lab-fridge',0.65],['tf1-lab-climate',2.4]];
const hours=[5,11,17,23];
const idFor=(device,date)=>{
  const h=createHash('sha256').update('smartenergy-tf1-presentation-v1|'+device+'|'+date).digest('hex');
  return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-a'+h.slice(17,20)+'-'+h.slice(20,32);
};
const rows=[];
for(const [device,base] of devices)for(let day=1;day<=30;day++)for(const [slot,hour] of hours.entries()){
  const at=new Date(Date.UTC(2026,10,day,hour)).toISOString();
  const weekend=[0,6].includes(new Date(at).getUTCDay());
  const wave=1+0.15*Math.sin(day*1.7+slot);
  const factor=[0.62,1.0,1.28,0.95][slot]*(weekend&&device==='tf1-lab-office'?0.55:1);
  const saving=day>=15&&device==='tf1-lab-climate'?0.76:1;
  const kwh=+(base*factor*wave*saving+(device==='tf1-lab-kitchen'&&day%7===0&&slot===2?2.2:0)).toFixed(3);
  assert.ok(kwh>0&&Number.isFinite(kwh));
  rows.push([idFor(device,at),device,kwh,at]);
}
assert.equal(rows.length,480);assert.equal(new Set(rows.map(x=>x[0])).size,480);
const db=new pg.Client({connectionString:process.env.DATABASE_URL,ssl:process.env.DB_SSL==='true'?{rejectUnauthorized:true}:undefined,connectionTimeoutMillis:10000,statement_timeout:20000});
await db.connect();
try{
  await db.query('BEGIN');
  let inserted=0;
  for(const row of rows){
    const r=await db.query('INSERT INTO energy_monitoring.energy_measurements (id,device_id,consumption_kwh,measured_at) VALUES ($1,$2,$3,$4) ON CONFLICT (id) DO NOTHING',row);inserted+=r.rowCount;
  }
  const result=await db.query('SELECT device_id,COUNT(*)::int AS records FROM energy_monitoring.energy_measurements WHERE id=ANY($1::uuid[]) GROUP BY device_id ORDER BY device_id',[rows.map(x=>x[0])]);
  assert.equal(result.rows.length,4);
  assert.ok(result.rows.every(x=>x.records===120));
  await db.query('COMMIT');
  console.log(JSON.stringify({dataset:'academic-synthetic-november-2026-v1',expected:480,inserted,verified:result.rows,policy:'append-only; stable fixture IDs; no existing records overwritten'}));
}catch(e){await db.query('ROLLBACK');throw e}finally{await db.end()}
