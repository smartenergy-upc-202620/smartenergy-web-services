import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsString,
  IsNotEmpty,
  MaxLength,
  IsOptional,
  IsISO8601,
  Matches,
  IsNumber,
  IsPositive,
  IsInt,
  Min,
  Max,
} from 'class-validator';
export class SavingRecommendationsQueryDto {
  @ApiProperty({ example: 'device-001', minLength: 1, maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  deviceId: string;
  @ApiPropertyOptional({
    format: 'date-time',
    pattern: 'Z$',
    description: 'Inclusive UTC start.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(/Z$/)
  from?: string;
  @ApiPropertyOptional({
    format: 'date-time',
    pattern: 'Z$',
    description: 'Inclusive UTC end, on or after from.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(/Z$/)
  to?: string;
  @ApiPropertyOptional({
    example: 0.7,
    description: 'Positive tariff in PEN/kWh.',
    minimum: 0,
    exclusiveMinimum: true,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @IsPositive({ message: 'tariffPerKwh must be a positive number' })
  tariffPerKwh?: number;
}
export class SavingsEvaluationQueryDto {
  @ApiProperty({ example: 'device-001', minLength: 1, maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  deviceId: string;
  @ApiProperty({
    example: '2026-11-15T00:00:00.000Z',
    format: 'date-time',
    pattern: 'Z$',
    description: 'UTC instant at which the saving action was applied.',
  })
  @IsISO8601({ strict: true })
  @Matches(/Z$/)
  actionDate: string;
  @ApiPropertyOptional({ type: 'integer', default: 7, minimum: 1, maximum: 90 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  windowDays?: number;
}
