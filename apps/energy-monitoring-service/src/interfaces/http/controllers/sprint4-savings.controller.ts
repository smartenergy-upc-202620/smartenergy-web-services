import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ErrorResponseDto } from '@app/common';
import { GetSavingRecommendationsUseCase } from '../../../application/use-cases/get-saving-recommendations.use-case';
import { EvaluateSavingActionUseCase } from '../../../application/use-cases/evaluate-saving-action.use-case';
import {
  SavingRecommendationsQueryDto,
  SavingsEvaluationQueryDto,
} from '../dto/sprint4-savings.dto';
import {
  SavingRecommendationsDoc,
  SavingsEvaluationDoc,
} from '../dto/sprint4-response.dto';
@ApiTags('measurements')
@Controller('measurements')
export class Sprint4SavingsController {
  constructor(
    private readonly recommendationsUseCase: GetSavingRecommendationsUseCase,
    private readonly evaluationUseCase: EvaluateSavingActionUseCase,
  ) {}
  @Get('recommendations')
  @ApiOperation({
    summary: 'US08 - Get energy saving recommendations',
    description:
      'Analyse per-device measurements, consumption peaks, off-hours consumption in Lima, and increasing trends. Estimates are not guaranteed savings.',
  })
  @ApiOkResponse({
    type: SavingRecommendationsDoc,
    description:
      'Recommendations ordered by estimated kWh saved. Fewer than three readings return an empty list.',
  })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: 'Invalid device, date range or tariff.',
  })
  recommendations(@Query() query: SavingRecommendationsQueryDto) {
    return this.recommendationsUseCase.execute(
      {
        deviceId: query.deviceId,
        ...(query.from ? { from: new Date(query.from) } : {}),
        ...(query.to ? { to: new Date(query.to) } : {}),
      },
      query.tariffPerKwh,
    );
  }
  @Get('savings-evaluation')
  @ApiOperation({
    summary: 'US09 - Evaluate savings action',
    description:
      'Compare equal-length UTC windows before and after actionDate; at least two measurements per window are required.',
  })
  @ApiOkResponse({
    type: SavingsEvaluationDoc,
    description:
      'Evaluation, including insufficient_data for incomplete windows or too few readings.',
  })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: 'Invalid device, action date or window length.',
  })
  evaluation(@Query() query: SavingsEvaluationQueryDto) {
    return this.evaluationUseCase.execute(
      query.deviceId,
      new Date(query.actionDate),
      query.windowDays ?? 7,
    );
  }
}
