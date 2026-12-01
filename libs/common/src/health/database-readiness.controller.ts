import { Controller, Get, Res } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { DataSource } from 'typeorm';

@ApiTags('health')
@Controller('readiness')
export class DatabaseReadinessController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}
  @Get()
  @ApiOperation({summary:'Readiness of the service and its PostgreSQL connection'})
  @ApiOkResponse({description:'Database connection confirmed by SELECT 1'})
  @ApiServiceUnavailableResponse({description:'Database connection unavailable'})
  async check(@Res({passthrough:true}) response: Response) {
    let timer: ReturnType<typeof setTimeout>|undefined;
    try {
      if (!this.db.isInitialized) throw new Error('Not initialized');
      await Promise.race([
        this.db.query('SELECT 1'),
        new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('Database timeout')),2000)}),
      ]);
      response.status(200);
      return {status:'ok',database:'up'};
    } catch {
      response.status(503);
      return {status:'degraded',database:'down'};
    } finally {
      if(timer)clearTimeout(timer);
    }
  }
}
