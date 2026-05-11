import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Min,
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
  @Type(() => Number)
  @IsInt()
  @Min(0)
  size?: number;
}

/** POST /tasks/:id/comments — teks dan/atau lampiran; `content` boleh dihilangkan jika hanya lampiran. */
export class CreateTaskCommentDto {
  @IsOptional()
  @IsString()
  content?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TaskCommentAttachmentItemDto)
  attachments?: TaskCommentAttachmentItemDto[];
}

/** PATCH /tasks/:id/comments/:commentId — hanya penulis komentar */
export class UpdateTaskCommentDto {
  @IsString()
  content!: string;
}
