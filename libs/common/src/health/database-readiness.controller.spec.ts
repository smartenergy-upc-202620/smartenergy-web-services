import type { Response } from 'express';
import type { DataSource } from 'typeorm';
import { DatabaseReadinessController } from './database-readiness.controller';
describe('PostgreSQL readiness',()=>{
  const response={status:jest.fn()} as unknown as Response;
  beforeEach(()=>jest.clearAllMocks());
  it('runs a read-only query and returns readiness',async()=>{
    const query=jest.fn().mockResolvedValue([{ '?column?':1 }]);
    const c=new DatabaseReadinessController({isInitialized:true,query} as unknown as DataSource);
    await expect(c.check(response)).resolves.toEqual({status:'ok',database:'up'});
    expect(query).toHaveBeenCalledWith('SELECT 1');expect(response.status).toHaveBeenCalledWith(200);
  });
  it('returns 503 when PostgreSQL rejects a query',async()=>{
    const c=new DatabaseReadinessController({isInitialized:true,query:jest.fn().mockRejectedValue(new Error('db down'))} as unknown as DataSource);
    await expect(c.check(response)).resolves.toEqual({status:'degraded',database:'down'});expect(response.status).toHaveBeenCalledWith(503);
  });
  it('returns 503 before initialization',async()=>{
    const c=new DatabaseReadinessController({isInitialized:false} as DataSource);
    await expect(c.check(response)).resolves.toEqual({status:'degraded',database:'down'});expect(response.status).toHaveBeenCalledWith(503);
  });
});
