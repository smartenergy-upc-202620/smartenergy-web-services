import { Controller, Get, Req, Res } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { ErrorResponseDto } from '@app/common';
import type { Request, Response } from 'express';
import { DownstreamProxy } from '../../../infrastructure/http/downstream-proxy';
import { SavingRecommendationsDoc, SavingsEvaluationDoc } from '../dto/sprint4-response.dto';
@ApiTags('measurements')
@Controller('measurements')
export class Sprint4SavingsRoutesController {
  constructor(private readonly proxy: DownstreamProxy) {}
  @Get('recommendations')
  @ApiOperation({summary:'US08 - Get energy saving recommendations'})
  @ApiQuery({name:'deviceId',required:true,type:String,example:'device-001'})
  @ApiQuery({name:'from',required:false,type:String,format:'date-time'})
  @ApiQuery({name:'to',required:false,type:String,format:'date-time'})
  @ApiQuery({name:'tariffPerKwh',required:false,type:Number,example:0.7})
  @ApiOkResponse({type:SavingRecommendationsDoc}) @ApiBadRequestResponse({type:ErrorResponseDto})
  recommendations(@Req() req:Request,@Res({passthrough:true}) res:Response) { return this.proxy.forward('energy-monitoring-service',req,res); }
  @Get('savings-evaluation')
  @ApiOperation({summary:'US09 - Evaluate savings action'})
  @ApiQuery({name:'deviceId',required:true,type:String,example:'device-001'})
  @ApiQuery({name:'actionDate',required:true,type:String,format:'date-time',example:'2026-11-15T00:00:00.000Z'})
  @ApiQuery({name:'windowDays',required:false,type:Number,example:7,description:'Integer from 1 to 90; default 7'})
  @ApiOkResponse({type:SavingsEvaluationDoc}) @ApiBadRequestResponse({type:ErrorResponseDto})
  evaluation(@Req() req:Request,@Res({passthrough:true}) res:Response) { return this.proxy.forward('energy-monitoring-service',req,res); }
}
