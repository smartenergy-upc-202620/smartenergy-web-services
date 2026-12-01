import { ApiProperty } from '@nestjs/swagger';
export class SavingRecommendationDoc {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() deviceId: string;
  @ApiProperty({
    enum: ['PEAK_CONSUMPTION', 'OFF_HOURS_CONSUMPTION', 'INCREASING_TREND'],
  })
  type: string;
  @ApiProperty({ enum: ['high', 'medium', 'low'] }) priority: string;
  @ApiProperty() message: string;
  @ApiProperty({
    description: 'Estimated energy savings in kWh. Opportunities may overlap.',
    example: 4.5,
  })
  estimatedSavingKwh: number;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Estimated savings in PEN, null without a tariff.',
    example: 3.15,
  })
  estimatedSavingCost: number | null;
  @ApiProperty({ type: String, nullable: true, example: 'PEN' }) currency:
    string | null;
  @ApiProperty({ format: 'date-time' }) generatedAt: string;
}
export class SavingRecommendationsDoc {
  @ApiProperty() deviceId: string;
  @ApiProperty({ type: 'integer', minimum: 0, example: 5 })
  analyzedMeasurements: number;
  @ApiProperty() totalConsumptionKwh: number;
  @ApiProperty() hasSufficientData: boolean;
  @ApiProperty({ type: [SavingRecommendationDoc] })
  recommendations: SavingRecommendationDoc[];
  @ApiProperty() message: string;
}
export class SavingsWindowDoc {
  @ApiProperty({ format: 'date-time' }) from: string;
  @ApiProperty({ format: 'date-time' }) to: string;
  @ApiProperty({ type: 'integer', minimum: 0, example: 2 })
  totalMeasurements: number;
  @ApiProperty({ type: Number, nullable: true }) totalConsumptionKwh:
    number | null;
  @ApiProperty() hasData: boolean;
}
export class SavingsEvaluationDoc {
  @ApiProperty() deviceId: string;
  @ApiProperty({ format: 'date-time' }) actionDate: string;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 90, example: 7 })
  windowDays: number;
  @ApiProperty({ type: SavingsWindowDoc }) before: SavingsWindowDoc;
  @ApiProperty({ type: SavingsWindowDoc }) after: SavingsWindowDoc;
  @ApiProperty() hasSufficientData: boolean;
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Consumption after minus consumption before in kWh, null when evaluation is incomplete.',
    example: -3,
  })
  differenceKwh: number | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Change relative to the baseline as a percentage, null for a zero baseline or an incomplete evaluation.',
    example: -25,
  })
  percentageChange: number | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Positive reduction in kWh, zero when consumption stays equal or increases, null when evaluation is incomplete.',
    example: 3,
  })
  savedKwh: number | null;
  @ApiProperty({
    enum: ['reduced', 'increased', 'no_change', 'insufficient_data'],
  })
  result: string;
  @ApiProperty() message: string;
}
