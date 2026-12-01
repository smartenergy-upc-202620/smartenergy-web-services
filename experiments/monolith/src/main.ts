import { NestFactory } from '@nestjs/core';
import { configureHttpApp, setupSwagger } from '@app/common';
import { MonolithModule } from './monolith.module';
import { USER_ERROR_STATUSES } from '../../../apps/user-service/src/interfaces/http/error-statuses';
import { ENERGY_ERROR_STATUSES } from '../../../apps/energy-monitoring-service/src/interfaces/http/error-statuses';
import { ALERT_ERROR_STATUSES } from '../../../apps/alert-service/src/interfaces/http/error-statuses';
async function main(){
  const raw=process.env.MONOLITH_DATABASE_URL;
  if(process.env.SMARTENERGY_EXPERIMENT!=='1'||!raw)throw new Error('Explicit isolated experiment configuration required');
  const u=new URL(raw);
  if(u.protocol!=='postgresql:'||u.hostname!=='127.0.0.1'||u.pathname!=='/tf1_monolith'||u.search||u.hash)throw new Error('Only the isolated local tf1_monolith database is allowed');
  if(!process.env.JWT_SECRET)throw new Error('JWT_SECRET required');
  const app=await NestFactory.create(MonolithModule);
  configureHttpApp(app,[...USER_ERROR_STATUSES,...ENERGY_ERROR_STATUSES,...ALERT_ERROR_STATUSES]);
  setupSwagger(app,{title:'SmartEnergy — experimental modular monolith',description:'Single-process reference, synthetic data only',bearerAuth:true});
  app.enableShutdownHooks();
  await app.listen(3100,'127.0.0.1');
}
void main().catch(e=>{console.error('Monolith startup failed:',e instanceof Error?e.message:'unknown');process.exit(1)});
