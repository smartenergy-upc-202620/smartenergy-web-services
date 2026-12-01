import { Body, Controller, ForbiddenException, Get, Headers, Post, Query, ServiceUnavailableException, NotFoundException } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { IsString, IsUUID, Length } from 'class-validator';

export class AssignDeviceDto {
  @IsUUID() ownerId:string;
  @IsString() @Length(1,120) label:string;
}
@ApiExcludeController()
@Controller('internal/ownership')
export class OwnershipController {
  constructor(@InjectDataSource() private readonly db:DataSource){}
  private verify(key?:string){
    const expected=process.env.SMARTENERGY_WRITE_KEY;
    if(!expected||expected.length<32)throw new ServiceUnavailableException('Internal access unavailable');
    const a=Buffer.from(expected),b=Buffer.from(key??'');
    if(a.length!==b.length||!timingSafeEqual(a,b))throw new ForbiddenException('Gateway authorization required');
  }
  @Get('devices')
  async devices(@Headers('x-smartenergy-write-key') key?:string,@Query('ownerId') ownerId?:string){
    this.verify(key);
    if(ownerId!==undefined){
      if(typeof ownerId!=='string'||! /^[0-9a-f-]{36}$/i.test(ownerId))throw new ForbiddenException('Invalid owner');
      return this.db.query('SELECT device_id AS "deviceId",owner_id AS "ownerId",label FROM identity_access.device_ownership WHERE owner_id=$1 ORDER BY label,device_id',[ownerId]);
    }
    return this.db.query('SELECT device_id AS "deviceId",owner_id AS "ownerId",label FROM identity_access.device_ownership ORDER BY label,device_id');
  }
  @Get('users')
  async users(@Headers('x-smartenergy-write-key') key?:string){
    this.verify(key);
    return this.db.query('SELECT id,email,role,created_at AS "createdAt" FROM identity_access.users ORDER BY created_at DESC LIMIT 200');
  }
  @Post('devices')
  async assign(@Headers('x-smartenergy-write-key') key:string|undefined,@Body() body:AssignDeviceDto){
    this.verify(key);
    const user=await this.db.query('SELECT id FROM identity_access.users WHERE id=$1',[body.ownerId]);
    if(!user.length)throw new NotFoundException('User not found');
    const label=body.label.trim();
    if(!label)throw new ForbiddenException('Device label required');
    const rows=await this.db.query('INSERT INTO identity_access.device_ownership (device_id,owner_id,label) VALUES ($1,$2,$3) RETURNING device_id AS "deviceId",owner_id AS "ownerId",label',['tf1-lab-'+randomUUID(),body.ownerId,label]);
    return rows[0];
  }
}
