export class AlertRuleNotFoundException extends Error {
  constructor() { super('Alert rule not found'); this.name = 'AlertRuleNotFoundException'; }
}
