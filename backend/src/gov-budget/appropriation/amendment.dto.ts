export type AmendmentStatus = 'approved' | 'rejected' | 'draft';

export class CreateAmendmentDto {
  govBudgetId!: string;
  amount!: number;
  justification!: string;
  referenceDoc?: string;
}

export class UpdateAmendmentDto {
  amount?: number;
  justification?: string;
  referenceDoc?: string;
}

export class ApproveAmendmentDto {
  status!: 'approved' | 'rejected';
}
