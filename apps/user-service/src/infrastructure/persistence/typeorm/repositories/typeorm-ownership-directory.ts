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
  async assign(ownerId:string,label:string):Promise<OwnedDevice|null>{
    const rows=await this.db.query('INSERT INTO identity_access.device_ownership (device_id,owner_id,label) SELECT $1,id,$3 FROM identity_access.users WHERE id=$2 RETURNING device_id AS "deviceId",owner_id AS "ownerId",label',['tf1-lab-'+randomUUID(),ownerId,label]);
    return rows[0]??null;
  }
}
