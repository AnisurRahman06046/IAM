import { IsInt, IsNotEmpty, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateProductServiceDto {
  @ApiProperty({ example: 'Visa Management' })
  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  name: string;

  @ApiProperty({ example: 'visa-mgmt', description: 'Unique slug per product' })
  @IsNotEmpty()
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/, { message: 'Slug must be lowercase alphanumeric with dashes' })
  slug: string;

  @ApiPropertyOptional({ example: 'Handles visa application processing' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiProperty({ example: 'localhost' })
  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  host: string;

  @ApiProperty({ example: 4001 })
  @IsNotEmpty()
  @IsInt()
  @Min(1)
  @Max(65535)
  port: number;

  @ApiProperty({ example: '/applications', description: 'Base path for this service (unique per product)' })
  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  @Matches(/^\/[a-z0-9\-_/]*$/, { message: 'Base path must start with / and contain only lowercase alphanumerics, dashes, underscores, and slashes' })
  basePath: string;
}
