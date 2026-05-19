import { IsDateString, IsIn, IsOptional, IsString, MinLength } from 'class-validator';
import { SprintStatus, type SprintStatus as SprintStatusType } from '../../common/prisma-enums';

export class CreateSprintDto {
  @IsString()
  projectId!: string;

  @IsString()
  @MinLength(1)
  name!: string;

  @IsOptional()
  @IsString()
  goal?: string;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;
}

export class UpdateSprintDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  goal?: string;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsIn(Object.values(SprintStatus))
  status?: SprintStatusType;

  @IsOptional()
  @IsString()
  retroNotes?: string;
}

export class CompleteSprintDto {
  @IsIn(['backlog', 'carry'])
  unfinishedTaskAction!: 'backlog' | 'carry';
}
