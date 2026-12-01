import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsString, IsNotEmpty, MaxLength, IsOptional, IsISO8601, Matches, IsNumber, IsPositive, IsInt, Min, Max } from 'class-validator';
export class SavingRecommendationsQueryDto {
  @ApiProperty({ example: 'device-001' }) @IsString() @IsNotEmpty() @MaxLength(100) deviceId: string;
  @ApiPropertyOptional({ format: 'date-time' }) @IsOptional() @IsISO8601({ strict: true }) @Matches(/Z$/) from?: string;
  @ApiPropertyOptional({ format: 'date-time' }) @IsOptional() @IsISO8601({ strict: true }) @Matches(/Z$/) to?: string;
  @ApiPropertyOptional({ example: 0.7, description: 'Positive tariff in PEN/kWh' }) @IsOptional() @Type(() => Number) @IsNumber() @IsPositive({message:'tariffPerKwh must be a positive number'}) tariffPerKwh?: number;
}
export class SavingsEvaluationQueryDto {
  @ApiProperty({ example: 'device-001' }) @IsString() @IsNotEmpty() @MaxLength(100) deviceId: string;
  @ApiProperty({ example: '2026-11-15T00:00:00.000Z', format: 'date-time' }) @IsISO8601({strict:true}) @Matches(/Z$/) actionDate: string;
  @ApiPropertyOptional({ default: 7, minimum: 1, maximum: 90 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(90) windowDays?: number;
}
