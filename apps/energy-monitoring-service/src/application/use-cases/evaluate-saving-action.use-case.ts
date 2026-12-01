import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { ENERGY_MEASUREMENT_REPOSITORY, EnergyMeasurementRepository } from '../../domain/repositories/energy-measurement.repository';
import { evaluationWindows, evaluateSavingAction } from '../../domain/services/saving-action-evaluation';
@Injectable()
export class EvaluateSavingActionUseCase {
  constructor(@Inject(ENERGY_MEASUREMENT_REPOSITORY) private readonly measurements: EnergyMeasurementRepository) {}
  async execute(deviceId: string, actionDate: Date, windowDays = 7) {
    if (!deviceId || !deviceId.trim()) throw new BadRequestException('deviceId must not be empty');
    if (!Number.isFinite(actionDate.getTime()) || !Number.isInteger(windowDays) || windowDays < 1 || windowDays > 90) throw new BadRequestException('Invalid actionDate or windowDays (1-90)');
    let windows: ReturnType<typeof evaluationWindows>;
    try { windows = evaluationWindows(actionDate, windowDays); } catch { throw new BadRequestException('Invalid evaluation window'); }
    const [before, after] = await Promise.all([this.measurements.findAll({deviceId, ...windows.before}), this.measurements.findAll({deviceId, ...windows.after})]);
    return { deviceId, ...evaluateSavingAction(actionDate, windowDays, before, after) };
  }
}
