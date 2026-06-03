import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';
import { TASK_TYPES } from '../task-types';

export class CreateTaskDto {
  @IsString()
  projectId!: string;

  @IsString()
  @MinLength(1)
  title!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsIn([...TASK_TYPES])
  type?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  priority?: string;

  @IsOptional()
  @IsString()
  sprintId?: string;

  @IsOptional()
  @IsString()
  epicId?: string;

  @IsOptional()
  @IsString()
  parentTaskId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  storyPoints?: number;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  assigneeIds?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  dependsOnIds?: string[];

  /** Task acuan informatif (bukan dependensi blocking). */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  referenceIds?: string[];

  @IsOptional()
  @IsString()
  clientUserId?: string;

  @IsOptional()
  @IsString()
  pmReporterId?: string;
}
