import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CreateAlertRuleUseCase } from '../../../apps/alert-service/src/application/use-cases/create-alert-rule.use-case';
import { EvaluateMeasurementForAlertsUseCase } from '../../../apps/alert-service/src/application/use-cases/evaluate-measurement-for-alerts.use-case';
import { GetAlertByIdUseCase } from '../../../apps/alert-service/src/application/use-cases/get-alert-by-id.use-case';
import { ListAlertRulesUseCase } from '../../../apps/alert-service/src/application/use-cases/list-alert-rules.use-case';
import { ListAlertsUseCase } from '../../../apps/alert-service/src/application/use-cases/list-alerts.use-case';
import { ALERT_RULE_REPOSITORY } from '../../../apps/alert-service/src/domain/repositories/alert-rule.repository';
import { ALERT_REPOSITORY } from '../../../apps/alert-service/src/domain/repositories/alert.repository';
import { ALERT_EVALUATION_STRATEGY } from '../../../apps/alert-service/src/domain/services/alert-evaluation.strategy';
import { ThresholdAlertStrategy } from '../../../apps/alert-service/src/domain/services/threshold-alert.strategy';
import {
  ALERTING_ORM_ENTITIES,
  ALERTING_SCHEMA,
} from '../../../apps/alert-service/src/infrastructure/persistence/typeorm/alerting.persistence';
import { TypeOrmAlertRuleRepository } from '../../../apps/alert-service/src/infrastructure/persistence/typeorm/repositories/typeorm-alert-rule.repository';
import { TypeOrmAlertRepository } from '../../../apps/alert-service/src/infrastructure/persistence/typeorm/repositories/typeorm-alert.repository';
import { AlertRulesController } from '../../../apps/alert-service/src/interfaces/http/controllers/alert-rules.controller';
import { AlertsController } from '../../../apps/alert-service/src/interfaces/http/controllers/alerts.controller';

@Module({
  imports: [
TypeOrmModule.forFeature(ALERTING_ORM_ENTITIES),
  ],
  controllers: [AlertRulesController, AlertsController],
  providers: [
    CreateAlertRuleUseCase,
    ListAlertRulesUseCase,
    EvaluateMeasurementForAlertsUseCase,
    ListAlertsUseCase,
    GetAlertByIdUseCase,
    { provide: ALERT_RULE_REPOSITORY, useClass: TypeOrmAlertRuleRepository },
    { provide: ALERT_REPOSITORY, useClass: TypeOrmAlertRepository },
    { provide: ALERT_EVALUATION_STRATEGY, useClass: ThresholdAlertStrategy },
  ],
  exports: [EvaluateMeasurementForAlertsUseCase],
})
export class AlertModule {}
