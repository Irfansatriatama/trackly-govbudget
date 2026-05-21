import { IsArray, IsString } from 'class-validator';

export class TransferTasksDto {
  @IsArray()
  @IsString({ each: true })
  taskIds!: string[];

  @IsString()
  targetProjectId!: string;
}
