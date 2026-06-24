// ── GovProgram DTOs ──────────────────────────────────────────────────────────

export class CreateGovProgramDto {
  code!: string;
  name!: string;
  description?: string;
  isActive?: boolean;
}

export class UpdateGovProgramDto {
  code?: string;
  name?: string;
  description?: string;
  isActive?: boolean;
}

export class GovProgramResponseDto {
  id!: string;
  code!: string;
  name!: string;
  description?: string | null;
  isActive!: boolean;
  createdAt!: Date;
  updatedAt!: Date;
  subPrograms?: GovSubProgramResponseDto[];
}

// ── GovSubProgram DTOs ───────────────────────────────────────────────────────

export class CreateGovSubProgramDto {
  code!: string;
  name!: string;
  isActive?: boolean;
}

export class UpdateGovSubProgramDto {
  code?: string;
  name?: string;
  isActive?: boolean;
}

export class GovSubProgramResponseDto {
  id!: string;
  programId!: string;
  code!: string;
  name!: string;
  isActive!: boolean;
  createdAt!: Date;
}
