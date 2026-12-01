export interface Reading { consumptionKwh: number; measuredAt: Date }
export type RecommendationType = 'PEAK_CONSUMPTION' | 'OFF_HOURS_CONSUMPTION' | 'INCREASING_TREND';
export type Priority = 'high' | 'medium' | 'low';
export interface Opportunity { type: RecommendationType; message: string; estimatedSavingKwh: number; priority: Priority }
export const roundKwh = (n: number) => Math.round(n * 1000) / 1000;
const sum = (rows: Reading[]) => rows.reduce((s, r) => s + r.consumptionKwh, 0);
export interface SavingStrategy { analyse(rows: Reading[], total: number): Omit<Opportunity, 'priority'> | null }
export class PeakConsumptionStrategy implements SavingStrategy {
  analyse(rows: Reading[], total: number): Omit<Opportunity, 'priority'> | null {
    const average = total / rows.length;
    const peaks = rows.filter(r => r.consumptionKwh > average * 1.5);
    if (!peaks.length) return null;
    return { type: 'PEAK_CONSUMPTION', message: 'Stagger the use of high-consumption equipment to avoid consumption peaks.', estimatedSavingKwh: peaks.reduce((s, r) => s + r.consumptionKwh - average, 0) };
  }
}
export class OffHoursConsumptionStrategy implements SavingStrategy {
  analyse(rows: Reading[], total: number): Omit<Opportunity, 'priority'> | null {
    if (total <= 0) return null;
    const offHours = rows.filter(r => { const hour = (r.measuredAt.getUTCHours() + 19) % 24; return hour >= 23 || hour < 6; });
    const excess = sum(offHours) - total * 0.25;
    if (excess <= 0) return null;
    return { type: 'OFF_HOURS_CONSUMPTION', message: 'Review equipment running between 23:00 and 06:00 (Lima time).', estimatedSavingKwh: excess };
  }
}
export class IncreasingTrendStrategy implements SavingStrategy {
  analyse(rows: Reading[], _total: number): Omit<Opportunity, 'priority'> | null {
    const middle = Math.ceil(rows.length / 2);
    const before = rows.slice(0, middle), after = rows.slice(middle);
    if (!before.length || !after.length) return null;
    const first = sum(before) / before.length, last = sum(after) / after.length;
    if (first <= 0 || last <= first * 1.1) return null;
    return { type: 'INCREASING_TREND', message: 'Review equipment and habits responsible for the increasing consumption trend.', estimatedSavingKwh: (last - first) * after.length };
  }
}
export function analyseSavings(input: Reading[]) {
  const rows = [...input].sort((a,b) => a.measuredAt.getTime() - b.measuredAt.getTime());
  const total = sum(rows);
  const hasSufficientData = rows.length >= 3;
  const strategies: SavingStrategy[] = [new PeakConsumptionStrategy(), new OffHoursConsumptionStrategy(), new IncreasingTrendStrategy()];
  const opportunities: Opportunity[] = [];
  if (hasSufficientData && total > 0) for (const strategy of strategies) {
    const result = strategy.analyse(rows, total);
    if (!result || roundKwh(result.estimatedSavingKwh) <= 0) continue;
    const fraction = result.estimatedSavingKwh / total;
    opportunities.push({ ...result, estimatedSavingKwh: roundKwh(result.estimatedSavingKwh), priority: fraction >= .2 ? 'high' : fraction >= .1 ? 'medium' : 'low' });
  }
  opportunities.sort((a,b) => b.estimatedSavingKwh - a.estimatedSavingKwh);
  return { analyzedMeasurements: rows.length, totalConsumptionKwh: roundKwh(total), hasSufficientData, opportunities };
}
