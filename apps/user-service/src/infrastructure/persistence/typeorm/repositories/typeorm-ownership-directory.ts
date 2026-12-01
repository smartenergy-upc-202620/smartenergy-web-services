import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { OwnershipDirectory, OwnedDevice, DirectoryUser } from '../../../../application/ports/ownership-directory.port';
@Injectable()
export class TypeOrmOwnershipDirectory implements OwnershipDirectory {
  constructor(@InjectDataSource() private readonly db:DataSource){}
  devices(ownerId?:string):Promise<OwnedDevice[]>{
    return ownerId===undefined
      ? this.db.query('SELECT device_id AS "deviceId",owner_id AS "ownerId",label FROM identity_access.device_ownership ORDER BY label,device_id')
      : this.db.query('SELECT device_id AS "deviceId",owner_id AS "ownerId",label FROM identity_access.device_ownership WHERE owner_id=$1 ORDER BY label,device_id',[ownerId]);
  }
  users():Promise<DirectoryUser[]>{
    return this.db.query('SELECT id,email,role,created_at AS "createdAt" FROM identity_access.users ORDER BY created_at DESC LIMIT 200');
  }
  async reserveReading(operatorId:string,operationId:string,fingerprint:string){
    const rows=await this.db.query('WITH reserved AS (INSERT INTO identity_access.reading_receipts(operator_id,operation_id,fingerprint) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING fingerprint,result) SELECT fingerprint,result FROM reserved',[operatorId,operationId,fingerprint]);
    if(rows.length)return {created:true,...rows[0]};
    const existing=await this.db.query('SELECT fingerprint,result FROM identity_access.reading_receipts WHERE operator_id=$1 AND operation_id=$2',[operatorId,operationId]);
    if(!existing.length)throw new Error('Receipt reservation could not be verified');
    return {created:false,...existing[0]};
  }
  async finishReading(operatorId:string,operationId:string,fingerprint:string,result:Record<string,unknown>):Promise<boolean>{
    const rows=await this.db.query('WITH finished AS (UPDATE identity_access.reading_receipts SET result=$4::jsonb WHERE operator_id=$1 AND operation_id=$2 AND fingerprint=$3 AND result IS NULL RETURNING operation_id) SELECT operation_id FROM finished',[operatorId,operationId,fingerprint,JSON.stringify(result)]);
    return rows.length===1;
  }
  async assign(ownerId:string,label:string):Promise<OwnedDevice|null>{
    const rows=await this.db.query('INSERT INTO identity_access.device_ownership (device_id,owner_id,label) SELECT $1,id,$3 FROM identity_access.users WHERE id=$2 RETURNING device_id AS "deviceId",owner_id AS "ownerId",label',['tf1-lab-'+randomUUID(),ownerId,label]);
    return rows[0]??null;
  }
}
