import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class TaskCommentAttachmentItemDto {
  @IsString()
  url!: string;

  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  mimeType?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  size?: number;
}

/** POST /tasks/:id/comments — text and/or file metadata */
export class CreateTaskCommentDto {
  @IsString()
  content!: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TaskCommentAttachmentItemDto)
  attachments?: TaskCommentAttachmentItemDto[];
}

export class TaskCommentDto {
  @IsString()
  @MinLength(1)
  content!: string;
}
