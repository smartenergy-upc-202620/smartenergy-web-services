import { Reading, roundKwh } from './saving-recommendations';
const DAY = 86400000;
export function evaluationWindows(actionDate: Date, windowDays: number) {
  const t = actionDate.getTime();
  if (!Number.isFinite(t) || !Number.isInteger(windowDays) || windowDays < 1 || windowDays > 90) throw new RangeError('Invalid evaluation window');
  const from = t - windowDays * DAY, end = t + windowDays * DAY - 1;
  if (!Number.isFinite(new Date(from).getTime()) || !Number.isFinite(new Date(end).getTime())) throw new RangeError('Invalid evaluation window');
  return { before: { from: new Date(from), to: new Date(t - 1) }, after: { from: new Date(t), to: new Date(end) } };
}
export function evaluateSavingAction(actionDate: Date, windowDays: number, beforeRows: Reading[], afterRows: Reading[], now: Date = new Date()) {
  const ranges = evaluationWindows(actionDate, windowDays);
  const summarize = (rows: Reading[], range: {from: Date; to: Date}) => ({ from: range.from.toISOString(), to: range.to.toISOString(), totalMeasurements: rows.length, totalConsumptionKwh: rows.length ? roundKwh(rows.reduce((n,r) => n + r.consumptionKwh, 0)) : null, hasData: rows.length > 0 });
  const before = summarize(beforeRows, ranges.before), after = summarize(afterRows, ranges.after);
  const complete = now.getTime() >= ranges.after.to.getTime();
  const base = { actionDate: actionDate.toISOString(), windowDays, before, after };
  if (!complete || beforeRows.length < 2 || afterRows.length < 2) return { ...base, hasSufficientData: false, differenceKwh: null, percentageChange: null, savedKwh: null, result: 'insufficient_data', message: complete ? 'Not enough measurements yet to evaluate the saving action.' : 'The evaluation period has not finished yet. Not enough information to evaluate the saving action.' };
  const beforeTotal = beforeRows.reduce((n,r) => n+r.consumptionKwh, 0), afterTotal = afterRows.reduce((n,r) => n+r.consumptionKwh, 0);
  const difference = roundKwh(afterTotal-beforeTotal);
  const percentageChange = beforeTotal === 0 ? null : Math.round((afterTotal-beforeTotal)/beforeTotal*10000)/100;
  const result = difference < 0 ? 'reduced' : difference > 0 ? 'increased' : 'no_change';
  return { ...base, hasSufficientData: true, differenceKwh: difference, percentageChange, savedKwh: Math.max(0,-difference), result, message: result === 'reduced' ? `Energy consumption decreased${percentageChange === null ? '' : ` by ${Math.abs(percentageChange)}%`} after the saving action (${Math.abs(difference)} kWh saved).` : result === 'increased' ? 'Energy consumption increased after the saving action.' : 'Energy consumption did not change.' };
}
