export type EconomicCategory = '11' | '12' | '13.1' | '13.2' | '14-21';

export class CreateGovernmentBudgetDto {
  fiscalYearId!: string;
  orgUnitId!: string;
  programId?: string;
  subProgramId?: string;
  functionalCode?: string;
  economicCategory!: EconomicCategory;
  initialAppropriation!: number;
  description?: string;
}

export class UpdateGovernmentBudgetDto {
  fiscalYearId?: string;
  orgUnitId?: string;
  programId?: string;
  subProgramId?: string;
  functionalCode?: string;
  economicCategory?: EconomicCategory;
  description?: string;
}

export class GovernmentBudgetResponseDto {
  id!: string;
  fiscalYearId!: string;
  orgUnitId!: string;
  programId?: string | null;
  subProgramId?: string | null;
  functionalCode?: string | null;
  economicCategory!: string;
  description?: string | null;
  initialAppropriation!: number;
  finalAppropriation!: number;
  isActive!: boolean;
  createdById?: string | null;
  createdAt!: Date;
  updatedAt!: Date;
  // Computed
  realization?: number;
  absorptionPct?: number;
  amendmentsCount?: number;
}
