import { IsString } from 'class-validator';

export class CreateTaskReferenceDto {
  @IsString()
  referenceId!: string;
}
