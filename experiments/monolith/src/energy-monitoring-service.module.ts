import { Module } from '@nestjs/common';
import { Sprint4SavingsController } from '../../../apps/energy-monitoring-service/src/interfaces/http/controllers/sprint4-savings.controller';
import { GetSavingRecommendationsUseCase } from '../../../apps/energy-monitoring-service/src/application/use-cases/get-saving-recommendations.use-case';
import { EvaluateSavingActionUseCase } from '../../../apps/energy-monitoring-service/src/application/use-cases/evaluate-saving-action.use-case';
import { TypeOrmModule } from '@nestjs/typeorm';


import { CreateEnergyMeasurementUseCase } from '../../../apps/energy-monitoring-service/src/application/use-cases/create-energy-measurement.use-case';
import { CompareEnergyPeriodsUseCase } from '../../../apps/energy-monitoring-service/src/application/use-cases/compare-energy-periods.use-case';

import { GetEnergyReportUseCase } from '../../../apps/energy-monitoring-service/src/application/use-cases/get-energy-report.use-case';

import { GetEnergyConsumptionSummaryUseCase } from '../../../apps/energy-monitoring-service/src/application/use-cases/get-energy-consumption-summary.use-case';

import { GetEnergyMeasurementByIdUseCase } from '../../../apps/energy-monitoring-service/src/application/use-cases/get-energy-measurement-by-id.use-case';

import { GetEstimatedEnergyCostUseCase } from '../../../apps/energy-monitoring-service/src/application/use-cases/get-estimated-energy-cost.use-case';

import { GetGroupedEnergyHistoryUseCase } from '../../../apps/energy-monitoring-service/src/application/use-cases/get-grouped-energy-history.use-case';

import { ListEnergyMeasurementsUseCase } from '../../../apps/energy-monitoring-service/src/application/use-cases/list-energy-measurements.use-case';

import { ENERGY_MEASUREMENT_REPOSITORY } from '../../../apps/energy-monitoring-service/src/domain/repositories/energy-measurement.repository';

import {
  ENERGY_MONITORING_ORM_ENTITIES,
  ENERGY_MONITORING_SCHEMA,
} from '../../../apps/energy-monitoring-service/src/infrastructure/persistence/typeorm/energy-monitoring.persistence';

import { TypeOrmEnergyMeasurementRepository } from '../../../apps/energy-monitoring-service/src/infrastructure/persistence/typeorm/repositories/typeorm-energy-measurement.repository';

import { EnergyMeasurementsController } from '../../../apps/energy-monitoring-service/src/interfaces/http/controllers/energy-measurements.controller';

@Module({
  imports: [
TypeOrmModule.forFeature(ENERGY_MONITORING_ORM_ENTITIES),
  ],

  controllers: [Sprint4SavingsController, EnergyMeasurementsController],

  providers: [
    CreateEnergyMeasurementUseCase,

    ListEnergyMeasurementsUseCase,

    GetEnergyMeasurementByIdUseCase,

    GetEnergyConsumptionSummaryUseCase,

    // US03 - Estimated energy cost
    GetEstimatedEnergyCostUseCase,

    // US04 - Grouped consumption history
    GetGroupedEnergyHistoryUseCase,

    // US05 - Period consumption comparison
    CompareEnergyPeriodsUseCase,

    // US06 - Energy reports
    GetEnergyReportUseCase,
    GetSavingRecommendationsUseCase,
    EvaluateSavingActionUseCase,

    {
      provide: ENERGY_MEASUREMENT_REPOSITORY,
      useClass: TypeOrmEnergyMeasurementRepository,
    },
  ],
  exports: [CreateEnergyMeasurementUseCase],
})
export class EnergyModule {}