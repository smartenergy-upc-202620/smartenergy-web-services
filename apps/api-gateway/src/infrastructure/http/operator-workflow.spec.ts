import { BadRequestException, ForbiddenException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { DownstreamProxy } from './downstream-proxy';

describe('TF1 operator workflow', () => {
  const proxy = new DownstreamProxy({userServiceUrl:'http://user:3001',energyMonitoringServiceUrl:'http://energy:3002',alertServiceUrl:'http://alert:3003'});
  const reading = {deviceId:'tf1-lab-kitchen',consumptionKwh:9,measuredAt:'2026-11-30T20:00:00.000Z'};
  const auth = 'Bearer test-token';
  const key = 'test-only-key-not-for-deployment-123456789';
  let f: jest.SpyInstance;
  let previousKey: string|undefined, previousIds: string|undefined;
  const json = (data: unknown, status=200) => new Response(JSON.stringify(data), {status,headers:{'content-type':'application/json'}});
  beforeEach(() => {
    previousKey=process.env.SMARTENERGY_WRITE_KEY; previousIds=process.env.SMARTENERGY_OPERATOR_IDS;
    process.env.SMARTENERGY_WRITE_KEY=key; process.env.SMARTENERGY_OPERATOR_IDS='operator-1';
    f=jest.spyOn(global,'fetch');
  });
  afterEach(() => {
    f.mockRestore();
    if(previousKey===undefined) delete process.env.SMARTENERGY_WRITE_KEY; else process.env.SMARTENERGY_WRITE_KEY=previousKey;
    if(previousIds===undefined) delete process.env.SMARTENERGY_OPERATOR_IDS; else process.env.SMARTENERGY_OPERATOR_IDS=previousIds;
  });
  it('fails closed without server configuration', async () => {
    delete process.env.SMARTENERGY_WRITE_KEY;
    await expect(proxy.registerAndEvaluate(reading,auth)).rejects.toThrow(ServiceUnavailableException);
    expect(f).not.toHaveBeenCalled();
  });
  it('rejects anonymous writes', async () => {
    await expect(proxy.registerAndEvaluate(reading)).rejects.toThrow(UnauthorizedException);
    expect(f).not.toHaveBeenCalled();
  });
  it('rejects a normal authenticated user before writing', async () => {
    f.mockResolvedValueOnce(json({id:'ordinary-user'}));
    await expect(proxy.registerAndEvaluate(reading,auth)).rejects.toThrow(ForbiddenException);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('rejects an expired session', async () => {
    f.mockResolvedValueOnce(json({},401));
    await expect(proxy.registerAndEvaluate(reading,auth)).rejects.toThrow(UnauthorizedException);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it.each([0,1])('stores measurement and evaluates once (%i alerts)', async count => {
    f.mockResolvedValueOnce(json({id:'operator-1'})).mockResolvedValueOnce(json({id:'m1',...reading},201)).mockResolvedValueOnce(json({alerts:Array(count).fill({id:'a1'}),evaluatedRules:1}));
    const out=await proxy.registerAndEvaluate(reading,auth);
    expect(out.alertEvaluationStatus).toBe('completed');
    expect(out.measurement).toMatchObject({id:'m1'});
    expect(out.evaluation).toMatchObject({alerts:Array(count).fill({id:'a1'})});
    expect(f).toHaveBeenCalledTimes(3);
    expect(String(f.mock.calls[1][0])).toBe('http://energy:3002/api/v1/measurements');
    expect(String(f.mock.calls[2][0])).toBe('http://alert:3003/api/v1/alerts/evaluate');
    expect(f.mock.calls[1][1].headers['x-smartenergy-write-key']).toBe(key);
    expect(JSON.parse(f.mock.calls[2][1].body)).toEqual({deviceId:reading.deviceId,consumptionKwh:9});
  });
  it('does not evaluate if the measurement is rejected', async () => {
    f.mockResolvedValueOnce(json({id:'operator-1'})).mockResolvedValueOnce(json({},400));
    await expect(proxy.registerAndEvaluate(reading,auth)).rejects.toThrow(BadRequestException);
    expect(f).toHaveBeenCalledTimes(2);
  });
  it('returns a persisted reading and unknown evaluation without retrying', async () => {
    f.mockResolvedValueOnce(json({id:'operator-1'})).mockResolvedValueOnce(json({id:'m1'},201)).mockRejectedValueOnce(new Error('timeout'));
    const out=await proxy.registerAndEvaluate(reading,auth);
    expect(out).toMatchObject({measurement:{id:'m1'},alertEvaluationStatus:'unknown',evaluation:null});
    expect(f).toHaveBeenCalledTimes(3);
  });
  it('does not evaluate after an uncertain write', async () => {
    f.mockResolvedValueOnce(json({id:'operator-1'})).mockRejectedValueOnce(new Error('timeout'));
    await expect(proxy.registerAndEvaluate(reading,auth)).rejects.toThrow(ServiceUnavailableException);
    expect(f).toHaveBeenCalledTimes(2);
  });
});
