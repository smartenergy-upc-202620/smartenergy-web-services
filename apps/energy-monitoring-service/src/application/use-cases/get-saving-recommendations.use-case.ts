import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { ENERGY_MEASUREMENT_REPOSITORY, EnergyMeasurementRepository, EnergyMeasurementFilter } from '../../domain/repositories/energy-measurement.repository';
import { analyseSavings } from '../../domain/services/saving-recommendations';
@Injectable()
export class GetSavingRecommendationsUseCase {
  constructor(@Inject(ENERGY_MEASUREMENT_REPOSITORY) private readonly measurements: EnergyMeasurementRepository) {}
  async execute(filter: EnergyMeasurementFilter, tariffPerKwh?: number) {
    const deviceId = filter.deviceId;
    if (!deviceId || !deviceId.trim()) throw new BadRequestException('deviceId must not be empty');
    if (tariffPerKwh !== undefined && (!Number.isFinite(tariffPerKwh) || tariffPerKwh <= 0)) throw new BadRequestException('tariffPerKwh must be a positive number');
    if ((filter.from && !Number.isFinite(filter.from.getTime())) || (filter.to && !Number.isFinite(filter.to.getTime())) || (filter.from && filter.to && filter.from > filter.to)) throw new BadRequestException('Invalid date range');
    const records = await this.measurements.findAll(filter);
    const { opportunities, ...analysis } = analyseSavings(records);
    const generatedAt = new Date().toISOString();
    const recommendations = opportunities.map(o => ({ id: randomUUID(), deviceId, ...o, generatedAt, estimatedSavingCost: tariffPerKwh === undefined ? null : Math.round(o.estimatedSavingKwh * tariffPerKwh * 100)/100, currency: tariffPerKwh === undefined ? null : 'PEN' }));
    return { deviceId, ...analysis, recommendations, message: !analysis.hasSufficientData ? 'Not enough measurements to analyse consumption habits.' : recommendations.length ? 'Saving recommendations generated.' : 'No saving opportunities detected.' };
  }
}
