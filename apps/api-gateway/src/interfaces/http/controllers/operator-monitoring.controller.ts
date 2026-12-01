import { Body, Controller, Get, Headers, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags, ApiUnauthorizedResponse, ApiForbiddenResponse, ApiServiceUnavailableResponse } from '@nestjs/swagger';
import { IsISO8601, IsOptional, IsUUID, IsNumber, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { DownstreamProxy } from '../../../infrastructure/http/downstream-proxy';

export class OperatorReadingDto {
  @ApiProperty({example:'tf1-lab-kitchen'})
  @IsString() @MaxLength(100) @Matches(/^tf1-lab-[a-zA-Z0-9-]+$/)
  deviceId: string;
  @ApiPropertyOptional({format:'uuid',description:'Required in private scope. Reuse for explicit reconciliation; never automatically retry writes.'})
  @IsOptional() @IsUUID() operationId?:string;
  @ApiProperty({example:8.2,minimum:0,maximum:100000})
  @IsNumber({allowNaN:false,allowInfinity:false}) @Min(0) @Max(100000)
  consumptionKwh: number;
  @ApiProperty({example:'2026-11-30T20:00:00.000Z'})
  @IsISO8601({strict:true})
  measuredAt: string;
}

@ApiTags('operator-monitoring')
@ApiBearerAuth()
@Controller('operator/monitoring')
export class OperatorMonitoringController {
  constructor(private readonly proxy: DownstreamProxy) {}
  @Get('access')
  @ApiOperation({summary:'Check whether the authenticated user is an authorised operator'})
  async access(@Headers('authorization') authorization?:string) {
    await this.proxy.operatorHeaders(authorization,true);
    return { authorised:true };
  }
  @Post('readings')
  @ApiOperation({summary:'Register a synthetic reading and automatically evaluate active alert rules',description:'Operator only. Laboratory device IDs must start with tf1-lab-. A successful measurement may have an unknown alert evaluation outcome; do not blindly retry.'})
  @ApiCreatedResponse({description:'Measurement persisted; alertEvaluationStatus completed or unknown',schema:{type:'object',properties:{measurement:{type:'object'},alertEvaluationStatus:{type:'string',enum:['completed','unknown']},evaluation:{type:'object',nullable:true},message:{type:'string'}}}})
  @ApiUnauthorizedResponse({description:'Missing or invalid authentication'})
  @ApiForbiddenResponse({description:'Operator permission required'})
  @ApiServiceUnavailableResponse({description:'Operator configuration or downstream service unavailable'})
  register(@Body() reading:OperatorReadingDto,@Headers('authorization') authorization?:string) {
    return this.proxy.registerAndEvaluate(reading,authorization);
  }
}
