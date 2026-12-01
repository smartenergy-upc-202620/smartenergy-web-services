import { AlertRule } from '../../domain/entities/alert-rule.entity';
import { AlertRuleRepository } from '../../domain/repositories/alert-rule.repository';
import { UpdateAlertRuleUseCase } from './update-alert-rule.use-case';
import { AlertRuleNotFoundException } from '../exceptions/alert-rule-not-found.exception';

describe('UpdateAlertRuleUseCase',()=>{
  const original=AlertRule.create({id:'a',name:'Original',thresholdKwh:5,active:true,createdAt:new Date('2026-11-01T00:00:00Z')});
  let repository:jest.Mocked<AlertRuleRepository>;
  beforeEach(()=>{repository={save:jest.fn().mockResolvedValue(undefined),findAll:jest.fn().mockResolvedValue([original]),findActive:jest.fn()}});
  it('preserves identity and creation date while replacing editable fields',async()=>{
    const updated=await new UpdateAlertRuleUseCase(repository).execute('a',{name:'Revised',thresholdKwh:8,active:false});
    expect([updated.id,updated.createdAt,updated.name,updated.thresholdKwh,updated.active]).toEqual([original.id,original.createdAt,'Revised',8,false]);
    expect(repository.save).toHaveBeenCalledWith(updated);
  });
  it('rejects an unknown rule',async()=>{
    await expect(new UpdateAlertRuleUseCase(repository).execute('missing',{name:'Revised',thresholdKwh:8,active:true})).rejects.toBeInstanceOf(AlertRuleNotFoundException);
    expect(repository.save).not.toHaveBeenCalled();
  });
  it('rejects a non-positive threshold without writing',async()=>{
    await expect(new UpdateAlertRuleUseCase(repository).execute('a',{name:'Revised',thresholdKwh:0,active:true})).rejects.toThrow();
    expect(repository.save).not.toHaveBeenCalled();
  });
});
