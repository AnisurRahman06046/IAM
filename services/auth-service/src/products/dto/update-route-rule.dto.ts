import { IsArray, IsEnum, IsInt, IsOptional, IsString, Matches, MaxLength, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { RuleMatchType } from '../../database/entities/service-route-rule.entity';

export class UpdateRouteRuleDto {
  @ApiPropertyOptional({ example: '/*' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Matches(/^[a-zA-Z0-9/\-_*]+$/, { message: 'Path pattern can only contain alphanumerics, slashes, dashes, underscores, and wildcards' })
  pathPattern?: string;

  @ApiPropertyOptional({ example: ['GET', 'POST'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  httpMethods?: string[];

  @ApiPropertyOptional({ example: ['view_applications'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  requiredRoles?: string[];

  @ApiPropertyOptional({ enum: RuleMatchType })
  @IsOptional()
  @IsEnum(RuleMatchType)
  matchType?: RuleMatchType;

  @ApiPropertyOptional({ example: 'Updated description' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}
