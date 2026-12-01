import { Body, Controller, Get, Headers, Post, Header } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiTags, ApiUnauthorizedResponse, ApiForbiddenResponse } from '@nestjs/swagger';
import { IsString, IsUUID, Length } from 'class-validator';
import { DownstreamProxy } from '../../../infrastructure/http/downstream-proxy';
export class AssignDeviceRequest {
  @ApiProperty({format:'uuid'}) @IsUUID() ownerId:string;
  @ApiProperty({maxLength:120,example:'Refrigeración'}) @IsString() @Length(1,120) label:string;
}
@ApiTags('device-ownership')
@ApiBearerAuth()
@ApiUnauthorizedResponse({description:'Authentication required'})
@ApiForbiddenResponse({description:'Operator permission required for administrative routes'})
@Controller()
export class OwnershipRoutesController {
  constructor(private readonly proxy:DownstreamProxy){}
  @Get('devices')
  @Header('Cache-Control','private, no-store')
  @ApiOperation({summary:'List only devices owned by the authenticated account'})
  devices(@Headers('authorization') authorization?:string){return this.proxy.myDevices(authorization)}
  @Get('admin/users')
  @Header('Cache-Control','private, no-store')
  @ApiOperation({summary:'Operator only: list up to 200 accounts without credential data'})
  users(@Headers('authorization') authorization?:string){return this.proxy.adminDirectory('users',authorization)}
  @Get('admin/devices')
  @Header('Cache-Control','private, no-store')
  @ApiOperation({summary:'Operator only: list registered device ownership'})
  allDevices(@Headers('authorization') authorization?:string){return this.proxy.adminDirectory('devices',authorization)}
  @Post('admin/devices')
  @Header('Cache-Control','private, no-store')
  @ApiOperation({summary:'Operator only: allocate a new unique device to an existing account; never transfer history'})
  assign(@Body() body:AssignDeviceRequest,@Headers('authorization') authorization?:string){return this.proxy.adminDirectory('devices',authorization,body)}
}
