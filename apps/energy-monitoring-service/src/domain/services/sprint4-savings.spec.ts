import { analyseSavings, PeakConsumptionStrategy, OffHoursConsumptionStrategy, IncreasingTrendStrategy } from './saving-recommendations';
import { evaluateSavingAction, evaluationWindows } from './saving-action-evaluation';
const r = (consumptionKwh:number, date='2026-11-02T15:00:00.000Z') => ({consumptionKwh, measuredAt:new Date(date)});
const action=new Date('2026-11-15T00:00:00.000Z'), now=new Date('2026-11-30T00:00:00.000Z');
describe('Sprint 4 US08',()=>{
 it('generates ordered opportunities for documented sample',()=>{const rows=[r(2),r(2,'2026-11-03T15:00:00Z'),r(2.5,'2026-11-04T08:00:00Z'),r(2.5,'2026-11-05T08:00:00Z'),r(9,'2026-11-06T20:00:00Z')];const a=analyseSavings(rows);expect(a.totalConsumptionKwh).toBe(18);expect(a.opportunities.map(x=>[x.type,x.estimatedSavingKwh])).toEqual([['INCREASING_TREND',7.167],['PEAK_CONSUMPTION',5.4],['OFF_HOURS_CONSUMPTION',.5]]);});
 it('returns insufficient data below three measurements',()=>expect(analyseSavings([r(2),r(8)]).hasSufficientData).toBe(false));
 it('does not recommend savings for stable efficient readings',()=>expect(analyseSavings([r(2),r(2),r(2)]).opportunities).toEqual([]));
 it('handles zero readings',()=>expect(analyseSavings([r(0),r(0),r(0)]).opportunities).toEqual([]));
 it('does not treat exact 150 percent as peak',()=>expect(new PeakConsumptionStrategy().analyse([r(1),r(1),r(2)],4)).toBeNull());
 it('does not recommend at exactly 25 percent off-hours',()=>expect(new OffHoursConsumptionStrategy().analyse([r(1,'2026-11-02T04:00:00Z'),r(3)],4)).toBeNull());
 it('does not recommend at exactly 10 percent increase',()=>expect(new IncreasingTrendStrategy().analyse([r(10),r(10),r(11),r(11)],42)).toBeNull());
});
describe('Sprint 4 US09',()=>{
 it('computes reduction from 12 to 9',()=>{const v=evaluateSavingAction(action,7,[r(6),r(6)],[r(4.5),r(4.5)],now);expect(v).toMatchObject({result:'reduced',differenceKwh:-3,percentageChange:-25,savedKwh:3});});
 it('computes increased consumption',()=>expect(evaluateSavingAction(action,7,[r(6),r(6)],[r(9),r(9)],now)).toMatchObject({result:'increased',percentageChange:50,savedKwh:0}));
 it('computes unchanged consumption',()=>expect(evaluateSavingAction(action,7,[r(6),r(6)],[r(6),r(6)],now).result).toBe('no_change'));
 it('never divides by zero',()=>expect(evaluateSavingAction(action,7,[r(0),r(0)],[r(2),r(2)],now).percentageChange).toBeNull());
 it('does not fabricate results when data is missing',()=>expect(evaluateSavingAction(action,7,[r(6),r(6)],[r(4.5)],now)).toMatchObject({result:'insufficient_data',differenceKwh:null,savedKwh:null}));
 it('returns insufficient while after window is unfinished',()=>expect(evaluateSavingAction(action,7,[r(6),r(6)],[r(4.5),r(4.5)],action).hasSufficientData).toBe(false));
 it('uses adjacent nonoverlapping windows',()=>{const v=evaluationWindows(action,7);expect(v.before.from.toISOString()).toBe('2026-11-08T00:00:00.000Z');expect(v.before.to.toISOString()).toBe('2026-11-14T23:59:59.999Z');expect(v.after.to.toISOString()).toBe('2026-11-21T23:59:59.999Z');});
 it.each([0,91,1.5,NaN])('rejects invalid window %s',n=>expect(()=>evaluationWindows(action,n)).toThrow());
});
