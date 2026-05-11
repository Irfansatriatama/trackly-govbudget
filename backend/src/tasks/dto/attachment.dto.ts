import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class AddTaskAttachmentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  url!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(500)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  mimeType?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  size?: number;
}

export class PatchTaskAttachmentDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  url?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  name?: string;
}
