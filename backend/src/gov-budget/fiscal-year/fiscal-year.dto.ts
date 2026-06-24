export type FiscalYearStatus = 'active' | 'closed' | 'draft';

export class CreateFiscalYearDto {
  year!: number;
  status?: FiscalYearStatus;
  startDate?: string;
  endDate?: string;
}

export class UpdateFiscalYearDto {
  year?: number;
  status?: FiscalYearStatus;
  startDate?: string;
  endDate?: string;
}

export class SetFiscalYearStatusDto {
  status!: FiscalYearStatus;
}

export class FiscalYearResponseDto {
  id!: string;
  year!: number;
  status!: string;
  startDate?: Date | null;
  endDate?: Date | null;
  createdAt!: Date;
  updatedAt!: Date;
  _count?: { governmentBudgets: number };
}
