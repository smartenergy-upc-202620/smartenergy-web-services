// Idempotent, append-only ownership backfill. Never reassign existing devices.
import pg from 'pg';
import assert from 'node:assert/strict';
if(process.env.SMARTENERGY_PRIVATE_SCOPE!=='true'){console.log('Private ownership backfill disabled');process.exit(0)}
const owner=process.env.SMARTENERGY_ACADEMIC_OWNER_ID;
assert.match(owner??'',/^[0-9a-f-]{36}$/i);
assert.ok(process.env.DATABASE_URL);
const devices=[['demo-us08-8e6bf013-3b1','Caso de consumo elevado'],['demo-us09-8e6bf013-3b1','Caso de ahorro'],['demo-few-8e6bf013-3b1','Caso de datos escasos'],['tf1-lab-kitchen','Cocina'],['tf1-lab-office','Oficina'],['tf1-lab-fridge','Refrigeración'],['tf1-lab-climate','Climatización'],['tf1-lab-empty','Caso sin registros']];
const db=new pg.Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:10000,statement_timeout:20000});
await db.connect();
try{
 await db.query('BEGIN');
 assert.equal((await db.query('SELECT id FROM identity_access.users WHERE id=$1',[owner])).rowCount,1,'Academic owner must exist');
 let inserted=0;
 for(const [id,label] of devices){
   inserted+=(await db.query('INSERT INTO identity_access.device_ownership (device_id,owner_id,label) VALUES ($1,$2,$3) ON CONFLICT (device_id) DO NOTHING',[id,owner,label])).rowCount;
   const r=await db.query('SELECT owner_id FROM identity_access.device_ownership WHERE device_id=$1',[id]);
   assert.equal(r.rows[0].owner_id,owner,'Existing ownership conflict; refusing reassignment');
 }
 await db.query('COMMIT');console.log(JSON.stringify({academicDevices:devices.length,inserted,policy:'existing readings untouched; no reassignment'}));
}catch(e){await db.query('ROLLBACK');throw e}finally{await db.end()}
