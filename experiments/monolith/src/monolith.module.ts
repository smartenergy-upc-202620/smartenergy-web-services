import { Module, Injectable, CanActivate, ExecutionContext, Inject, UnauthorizedException, ForbiddenException, ServiceUnavailableException, Body, Controller, Get, Post, Req } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApiBearerAuth, ApiTags, ApiOperation, ApiCreatedResponse, ApiProperty } from '@nestjs/swagger';
import { IsISO8601, IsNumber, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import type { Request } from 'express';
import { AppConfigModule, HealthModule, DatabaseReadinessController } from '@app/common';
import { IdentityModule } from './user-service.module';
import { EnergyModule } from './energy-monitoring-service.module';
import { AlertModule } from './alert-service.module';
import { IDENTITY_ACCESS_ORM_ENTITIES } from '../../../apps/user-service/src/infrastructure/persistence/typeorm/identity-access.persistence';
import { ENERGY_MONITORING_ORM_ENTITIES } from '../../../apps/energy-monitoring-service/src/infrastructure/persistence/typeorm/energy-monitoring.persistence';
import { ALERTING_ORM_ENTITIES } from '../../../apps/alert-service/src/infrastructure/persistence/typeorm/alerting.persistence';
import { TOKEN_SERVICE, TokenService } from '../../../apps/user-service/src/application/ports/token-service.port';
import { GetCurrentUserUseCase } from '../../../apps/user-service/src/application/use-cases/get-current-user.use-case';
import { CreateEnergyMeasurementUseCase } from '../../../apps/energy-monitoring-service/src/application/use-cases/create-energy-measurement.use-case';
import { EvaluateMeasurementForAlertsUseCase } from '../../../apps/alert-service/src/application/use-cases/evaluate-measurement-for-alerts.use-case';
import { EnergyMeasurementResponseDto } from '../../../apps/energy-monitoring-service/src/interfaces/http/dto/energy-measurement-response.dto';
import { AlertResponseDto } from '../../../apps/alert-service/src/interfaces/http/dto/alert-response.dto';

@Injectable()
export class OperatorGuard implements CanActivate {
  constructor(@Inject(TOKEN_SERVICE) private readonly tokens: TokenService, private readonly users:GetCurrentUserUseCase){}
  async canActivate(ctx:ExecutionContext):Promise<boolean>{
    const req=ctx.switchToHttp().getRequest<Request>();
    const path=req.originalUrl.split('?')[0].replace(/\/$/,'');
    const write=['POST','PUT','PATCH','DELETE'].includes(req.method);
    if(!write && path!=='/api/v1/operator/monitoring/access')return true;
    if(req.method==='POST' && ['/api/v1/auth/register','/api/v1/auth/login'].includes(path))return true;
    const operators=(process.env.SMARTENERGY_OPERATOR_IDS??'').split(',').map(v=>v.trim()).filter(Boolean);
    if(!operators.length)throw new ServiceUnavailableException('Operator writes are not configured');
    const m=/^Bearer ([^\s]+)$/i.exec(req.headers.authorization??'');
    if(!m)throw new UnauthorizedException('Operator authentication required');
    const payload=await this.tokens.verify(m[1]);
    if(!payload)throw new UnauthorizedException('Invalid operator session');
    let user;
    try{user=await this.users.execute(payload.sub)}catch{throw new UnauthorizedException('Invalid operator session')}
    if(!operators.includes(user.id))throw new ForbiddenException('Operator permission required');
    return true;
  }
}

export class ReadingDto {
  @ApiProperty({example:'tf1-lab-kitchen'})
  @IsString() @MaxLength(100) @Matches(/^tf1-lab-[a-zA-Z0-9-]+$/)
  deviceId:string;
  @ApiProperty({minimum:0,maximum:100000})
  @IsNumber({allowNaN:false,allowInfinity:false}) @Min(0) @Max(100000)
  consumptionKwh:number;
  @ApiProperty({example:'2026-11-30T20:00:00.000Z'})
  @IsISO8601({strict:true})
  measuredAt:string;
}

@ApiTags('operator-monitoring')
@ApiBearerAuth()
@Controller('operator/monitoring')
export class LocalMonitoringController {
  constructor(private readonly createReading:CreateEnergyMeasurementUseCase,private readonly evaluateAlerts:EvaluateMeasurementForAlertsUseCase){}
  @Get('access')
  access(){return {authorised:true}}
  @Post('readings')
  @ApiOperation({summary:'Persist a reading and evaluate alerts through in-process calls'})
  @ApiCreatedResponse({description:'Measurement and alert evaluation result'})
  async register(@Body() reading:ReadingDto){
    const measurement=EnergyMeasurementResponseDto.fromDomain(await this.createReading.execute({...reading,measuredAt:new Date(reading.measuredAt)}));
    try{
      const result=await this.evaluateAlerts.execute({deviceId:reading.deviceId,consumptionKwh:reading.consumptionKwh});
      return {measurement,alertEvaluationStatus:'completed',evaluation:{evaluatedRules:result.evaluatedRules,alerts:result.alerts.map(AlertResponseDto.fromDomain)}};
    }catch{
      return {measurement,alertEvaluationStatus:'unknown',evaluation:null,message:'Measurement persisted. Alert evaluation failed or outcome is unknown; inspect alerts before retrying.'};
    }
  }
}

/** Experiment only: one process, one listener, one DataSource, one schema. */
@Module({
  imports:[AppConfigModule,HealthModule.register('smartenergy-monolith'),
    TypeOrmModule.forRootAsync({useFactory:()=>({
      type:'postgres' as const,url:process.env.MONOLITH_DATABASE_URL,schema:'public',synchronize:true,
      entities:[...IDENTITY_ACCESS_ORM_ENTITIES,...ENERGY_MONITORING_ORM_ENTITIES,...ALERTING_ORM_ENTITIES],
    })}),
    IdentityModule,EnergyModule,AlertModule],
  controllers:[DatabaseReadinessController,LocalMonitoringController],
  providers:[{provide:APP_GUARD,useClass:OperatorGuard}],
})
export class MonolithModule {}
