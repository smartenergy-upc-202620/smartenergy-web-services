import type { Request, Response } from 'express';
import { writeProtection } from './bootstrap-service';

describe('Direct service write protection', () => {
  const original = process.env.SMARTENERGY_WRITE_KEY;
  const originalNode = process.env.NODE_ENV;
  const key='test-only-key-not-for-deployment-123456789';
  beforeEach(()=>{process.env.NODE_ENV='production';process.env.SMARTENERGY_WRITE_KEY=key});
  afterEach(()=>{if(original===undefined)delete process.env.SMARTENERGY_WRITE_KEY;else process.env.SMARTENERGY_WRITE_KEY=original;if(originalNode===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=originalNode});
  const run=(method:string,supplied?:string)=>{const next=jest.fn();const json=jest.fn();const status=jest.fn().mockReturnValue({json});writeProtection({method,get:()=>supplied} as unknown as Request,{status} as unknown as Response,next);return{next,status}};
  it('permits reads',()=>expect(run('GET').next).toHaveBeenCalled());
  it('denies an anonymous direct write',()=>expect(run('POST').status).toHaveBeenCalledWith(403));
  it('denies an incorrect key',()=>expect(run('PATCH','bad').status).toHaveBeenCalledWith(403));
  it('permits a valid internal key',()=>expect(run('POST',key).next).toHaveBeenCalled());
  it('fails closed in production with no key',()=>{delete process.env.SMARTENERGY_WRITE_KEY;expect(run('POST').status).toHaveBeenCalledWith(503)});
});
