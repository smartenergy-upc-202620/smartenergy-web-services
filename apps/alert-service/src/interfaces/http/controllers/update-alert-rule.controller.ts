import { Body, Controller, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { ApiBadRequestResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsNumber, IsPositive, IsString, MaxLength } from 'class-validator';
import { UpdateAlertRuleUseCase } from '../../../application/use-cases/update-alert-rule.use-case';
import { AlertRuleResponseDto } from '../dto/alert-response.dto';
import { ErrorResponseDto } from '@app/common';

export class UpdateAlertRuleDto {
  @ApiProperty({example:'Laboratory threshold',maxLength:120})
  @IsString() @IsNotEmpty() @MaxLength(120)
  name: string;
  @ApiProperty({example:5,minimum:0,exclusiveMinimum:true})
  @IsNumber({allowNaN:false,allowInfinity:false}) @IsPositive()
  thresholdKwh: number;
  @ApiProperty({example:true})
  @IsBoolean()
  active: boolean;
}

@ApiTags('alert-rules')
@Controller('alert-rules')
export class UpdateAlertRuleController {
  constructor(private readonly updateRule: UpdateAlertRuleUseCase) {}
  @Put(':id')
  @ApiOperation({summary:'Update an existing threshold rule without deleting historical alerts'})
  @ApiOkResponse({type:AlertRuleResponseDto})
  @ApiBadRequestResponse({type:ErrorResponseDto})
  @ApiNotFoundResponse({type:ErrorResponseDto})
  async update(@Param('id',ParseUUIDPipe) id:string,@Body() dto:UpdateAlertRuleDto) {
    return AlertRuleResponseDto.fromDomain(await this.updateRule.execute(id,dto));
  }
}
