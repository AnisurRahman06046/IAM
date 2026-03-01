import { IsArray, IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { RuleMatchType } from '../../database/entities/service-route-rule.entity';

export class CreateRouteRuleDto {
  @ApiProperty({ example: '/', description: 'Path pattern to match (supports * and ** wildcards)' })
  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  @Matches(/^[a-zA-Z0-9/\-_*]+$/, { message: 'Path pattern can only contain alphanumerics, slashes, dashes, underscores, and wildcards' })
  pathPattern: string;

  @ApiProperty({ example: ['POST'], description: 'HTTP methods this rule applies to' })
  @IsArray()
  @IsString({ each: true })
  httpMethods: string[];

  @ApiProperty({ example: ['apply_visa', 'manage_all'], description: 'Roles required (checked by match type)' })
  @IsArray()
  @IsString({ each: true })
  requiredRoles: string[];

  @ApiPropertyOptional({ example: 'any', enum: RuleMatchType, description: 'any=OR (need any role), all=AND (need all roles)' })
  @IsOptional()
  @IsEnum(RuleMatchType)
  matchType?: RuleMatchType;

  @ApiPropertyOptional({ example: 'Allow submitting visa applications' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ example: 0, description: 'Sort order (lower = higher priority)' })
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}
