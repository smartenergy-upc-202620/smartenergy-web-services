import { Controller, Get, Req, Res } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiUnauthorizedResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ErrorResponseDto } from '@app/common';
import type { Request, Response } from 'express';
import { DownstreamProxy } from '../../../infrastructure/http/downstream-proxy';
import {
  SavingRecommendationsDoc,
  SavingsEvaluationDoc,
} from '../dto/sprint4-response.dto';
@ApiTags('measurements')
@ApiBearerAuth()
@ApiUnauthorizedResponse({type:ErrorResponseDto})
@ApiForbiddenResponse({type:ErrorResponseDto})
@Controller('measurements')
export class Sprint4SavingsRoutesController {
  constructor(private readonly proxy: DownstreamProxy) {}
  @Get('recommendations')
  @ApiOperation({
    summary: 'US08 - Get energy saving recommendations',
    description:
      'Analyse recorded consumption peaks, off-hours usage (23:00 to 06:00 Lima time) and increasing trends. At least three readings are required. A valid request with insufficient data returns an empty list. Estimated savings may overlap.',
  })
  @ApiQuery({
    name: 'deviceId',
    required: true,
    schema: { type: 'string', minLength: 1, maxLength: 100 },
    example: 'device-001',
    description: 'Identifier of the device whose measurements are analysed.',
  })
  @ApiQuery({
    name: 'from',
    required: false,
    schema: { type: 'string', format: 'date-time', pattern: 'Z$' },
    description: 'Inclusive UTC start (ISO 8601 ending in Z).',
    example: '2026-11-01T00:00:00.000Z',
  })
  @ApiQuery({
    name: 'to',
    required: false,
    schema: { type: 'string', format: 'date-time', pattern: 'Z$' },
    description: 'Inclusive UTC end (ISO 8601 ending in Z), on or after from.',
    example: '2026-11-07T23:59:59.999Z',
  })
  @ApiQuery({
    name: 'tariffPerKwh',
    required: false,
    schema: { type: 'number', minimum: 0, exclusiveMinimum: true },
    example: 0.7,
    description:
      'Optional tariff in PEN/kWh. When omitted, estimatedSavingCost and currency are null.',
  })
  @ApiOkResponse({
    type: SavingRecommendationsDoc,
    description:
      'Analysis with recommendations ordered by estimated kWh saved.',
  })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: 'Invalid device, date range or tariff.',
  })
  @ApiServiceUnavailableResponse({
    type: ErrorResponseDto,
    description: 'Energy Monitoring Service is unavailable.',
  })
  recommendations(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.proxy.forward('energy-monitoring-service', req, res);
  }
  @Get('savings-evaluation')
  @ApiOperation({
    summary: 'US09 - Evaluate savings action',
    description:
      'Compare two adjacent UTC windows of equal length. The action timestamp starts the second window. At least two readings per window and a completed second window are required. Otherwise the result is insufficient_data. The comparison measures changes in consumption.',
  })
  @ApiQuery({
    name: 'deviceId',
    required: true,
    schema: { type: 'string', minLength: 1, maxLength: 100 },
    example: 'device-001',
    description: 'Identifier of the device whose measurements are analysed.',
  })
  @ApiQuery({
    name: 'actionDate',
    required: true,
    schema: { type: 'string', format: 'date-time', pattern: 'Z$' },
    example: '2026-11-15T00:00:00.000Z',
    description: 'UTC instant at which the saving action was applied.',
  })
  @ApiQuery({
    name: 'windowDays',
    required: false,
    schema: { type: 'integer', minimum: 1, maximum: 90, default: 7 },
    example: 7,
    description: 'Length of each window in days.',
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
  @ApiServiceUnavailableResponse({
    type: ErrorResponseDto,
    description: 'Energy Monitoring Service is unavailable.',
  })
  evaluation(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.proxy.forward('energy-monitoring-service', req, res);
  }
}
