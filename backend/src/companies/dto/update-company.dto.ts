import { IsString, MinLength } from 'class-validator';

export class UpdateCompanyDto {
  @IsString()
  @MinLength(1)
  name!: string;
}
