import { Module } from '@nestjs/common';
import { Sprint4SavingsController } from './interfaces/http/controllers/sprint4-savings.controller';
import { GetSavingRecommendationsUseCase } from './application/use-cases/get-saving-recommendations.use-case';
import { EvaluateSavingActionUseCase } from './application/use-cases/evaluate-saving-action.use-case';
import { TypeOrmModule } from '@nestjs/typeorm';

import {
  AppConfigModule,
  HealthModule,
  DatabaseReadinessController,
  postgresTypeOrmModule,
} from '@app/common';

import { CreateEnergyMeasurementUseCase } from './application/use-cases/create-energy-measurement.use-case';
import { CompareEnergyPeriodsUseCase } from './application/use-cases/compare-energy-periods.use-case';

import { GetEnergyReportUseCase } from './application/use-cases/get-energy-report.use-case';

import { GetEnergyConsumptionSummaryUseCase } from './application/use-cases/get-energy-consumption-summary.use-case';

import { GetEnergyMeasurementByIdUseCase } from './application/use-cases/get-energy-measurement-by-id.use-case';

import { GetEstimatedEnergyCostUseCase } from './application/use-cases/get-estimated-energy-cost.use-case';

import { GetGroupedEnergyHistoryUseCase } from './application/use-cases/get-grouped-energy-history.use-case';

import { ListEnergyMeasurementsUseCase } from './application/use-cases/list-energy-measurements.use-case';

import { ENERGY_MEASUREMENT_REPOSITORY } from './domain/repositories/energy-measurement.repository';

import {
  ENERGY_MONITORING_ORM_ENTITIES,
  ENERGY_MONITORING_SCHEMA,
} from './infrastructure/persistence/typeorm/energy-monitoring.persistence';

import { TypeOrmEnergyMeasurementRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-energy-measurement.repository';

import { EnergyMeasurementsController } from './interfaces/http/controllers/energy-measurements.controller';

@Module({
  imports: [
    AppConfigModule,

    HealthModule.register('energy-monitoring-service'),

    postgresTypeOrmModule(
      ENERGY_MONITORING_SCHEMA,
      ENERGY_MONITORING_ORM_ENTITIES,
    ),

    TypeOrmModule.forFeature(ENERGY_MONITORING_ORM_ENTITIES),
  ],

  controllers: [DatabaseReadinessController, Sprint4SavingsController, EnergyMeasurementsController],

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
})
export class AppModule {}