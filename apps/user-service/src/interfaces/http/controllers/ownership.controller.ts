import { Body, Controller, ForbiddenException, Get, Headers, Inject, Post, Query, ServiceUnavailableException, NotFoundException, BadRequestException } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { timingSafeEqual } from 'node:crypto';
import { IsString, IsUUID, Length } from 'class-validator';
import { OWNERSHIP_DIRECTORY, OwnershipDirectory } from '../../../application/ports/ownership-directory.port';
export class AssignDeviceDto {
  @IsUUID() ownerId:string;
  @IsString() @Length(1,120) label:string;
}
@ApiExcludeController()
@Controller('internal/ownership')
export class OwnershipController {
  constructor(@Inject(OWNERSHIP_DIRECTORY) private readonly directory:OwnershipDirectory){}
  private verify(key?:string){
    const expected=process.env.SMARTENERGY_WRITE_KEY;
    if(!expected||expected.length<32)throw new ServiceUnavailableException('Internal access unavailable');
    const a=Buffer.from(expected),b=Buffer.from(key??'');
    if(a.length!==b.length||!timingSafeEqual(a,b))throw new ForbiddenException('Gateway authorization required');
  }
  @Get('devices')
  async devices(@Headers('x-smartenergy-write-key') key?:string,@Query('ownerId') ownerId?:string){
    this.verify(key);
    if(ownerId!==undefined&&(typeof ownerId!=='string'||! /^[0-9a-f-]{36}$/i.test(ownerId)))throw new BadRequestException('Invalid owner');
    return this.directory.devices(ownerId);
  }
  @Get('users')
  async users(@Headers('x-smartenergy-write-key') key?:string){
    this.verify(key);return this.directory.users();
  }
  @Post('devices')
  async assign(@Headers('x-smartenergy-write-key') key:string|undefined,@Body() body:AssignDeviceDto){
    this.verify(key);
    const label=body.label.trim();
    if(!label)throw new BadRequestException('Device label required');
    const device=await this.directory.assign(body.ownerId,label);
    if(!device)throw new NotFoundException('User not found');
    return device;
  }
}
