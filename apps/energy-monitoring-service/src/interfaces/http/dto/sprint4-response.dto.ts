import { ApiProperty } from '@nestjs/swagger';
export class SavingRecommendationDoc {
  @ApiProperty({format:'uuid'}) id: string;
  @ApiProperty() deviceId: string;
  @ApiProperty({enum:['PEAK_CONSUMPTION','OFF_HOURS_CONSUMPTION','INCREASING_TREND']}) type: string;
  @ApiProperty({enum:['high','medium','low']}) priority: string;
  @ApiProperty() message: string;
  @ApiProperty() estimatedSavingKwh: number;
  @ApiProperty({type:Number,nullable:true}) estimatedSavingCost: number | null;
  @ApiProperty({type:String,nullable:true,example:'PEN'}) currency: string | null;
  @ApiProperty({format:'date-time'}) generatedAt: string;
}
export class SavingRecommendationsDoc {
  @ApiProperty() deviceId: string;
  @ApiProperty() analyzedMeasurements: number;
  @ApiProperty() totalConsumptionKwh: number;
  @ApiProperty() hasSufficientData: boolean;
  @ApiProperty({type:[SavingRecommendationDoc]}) recommendations: SavingRecommendationDoc[];
  @ApiProperty() message: string;
}
export class SavingsWindowDoc {
  @ApiProperty({format:'date-time'}) from: string;
  @ApiProperty({format:'date-time'}) to: string;
  @ApiProperty() totalMeasurements: number;
  @ApiProperty({type:Number,nullable:true}) totalConsumptionKwh: number | null;
  @ApiProperty() hasData: boolean;
}
export class SavingsEvaluationDoc {
  @ApiProperty() deviceId: string;
  @ApiProperty({format:'date-time'}) actionDate: string;
  @ApiProperty() windowDays: number;
  @ApiProperty({type:SavingsWindowDoc}) before: SavingsWindowDoc;
  @ApiProperty({type:SavingsWindowDoc}) after: SavingsWindowDoc;
  @ApiProperty() hasSufficientData: boolean;
  @ApiProperty({type:Number,nullable:true}) differenceKwh: number | null;
  @ApiProperty({type:Number,nullable:true}) percentageChange: number | null;
  @ApiProperty({type:Number,nullable:true}) savedKwh: number | null;
  @ApiProperty({enum:['reduced','increased','no_change','insufficient_data']}) result: string;
  @ApiProperty() message: string;
}
