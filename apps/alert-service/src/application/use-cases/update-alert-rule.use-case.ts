import { Inject, Injectable } from '@nestjs/common';
import { AlertRule } from '../../domain/entities/alert-rule.entity';
import { ALERT_RULE_REPOSITORY, AlertRuleRepository } from '../../domain/repositories/alert-rule.repository';
import { AlertRuleNotFoundException } from '../exceptions/alert-rule-not-found.exception';

export interface UpdateAlertRuleCommand { name: string; thresholdKwh: number; active: boolean; }

@Injectable()
export class UpdateAlertRuleUseCase {
  constructor(@Inject(ALERT_RULE_REPOSITORY) private readonly rules: AlertRuleRepository) {}
  async execute(id: string, command: UpdateAlertRuleCommand): Promise<AlertRule> {
    const previous = (await this.rules.findAll()).find(rule => rule.id === id);
    if (!previous) throw new AlertRuleNotFoundException();
    const updated = AlertRule.create({
      id: previous.id, name: command.name, thresholdKwh: command.thresholdKwh,
      active: command.active, createdAt: previous.createdAt,
    });
    await this.rules.save(updated);
    return updated;
  }
}
