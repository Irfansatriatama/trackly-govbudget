/** DB stores these as TEXT (no PostgreSQL enum types). */

export const ProjectRole = {
  PM: 'PM',
  DEVELOPER: 'DEVELOPER',
  VIEWER: 'VIEWER',
  CLIENT: 'CLIENT',
} as const;

export type ProjectRole = (typeof ProjectRole)[keyof typeof ProjectRole];

export const SprintStatus = {
  PLANNING: 'PLANNING',
  ACTIVE: 'ACTIVE',
  COMPLETED: 'COMPLETED',
} as const;

export type SprintStatus = (typeof SprintStatus)[keyof typeof SprintStatus];

export const NotePermission = {
  VIEW: 'VIEW',
  EDIT: 'EDIT',
} as const;

export type NotePermission = (typeof NotePermission)[keyof typeof NotePermission];

export const BudgetTransactionType = {
  INCOME: 'income',
  EXPENSE: 'expense',
} as const;

export type BudgetTransactionType =
  (typeof BudgetTransactionType)[keyof typeof BudgetTransactionType];

export const BudgetTransactionStatus = {
  DRAFT: 'draft',
  PENDING_APPROVAL: 'pending_approval',
  AWAITING_APPROVAL: 'awaiting_approval',
  APPROVED: 'approved',
  REJECTED: 'rejected',
} as const;

export type BudgetTransactionStatus =
  (typeof BudgetTransactionStatus)[keyof typeof BudgetTransactionStatus];

export const BudgetCategory = {
  OPERATIONAL: 'operational',
  ASSETS: 'assets',
  SDM: 'sdm',
  TRAVEL: 'travel',
  OTHER: 'other',
} as const;

export type BudgetCategory = (typeof BudgetCategory)[keyof typeof BudgetCategory];

/** COA account types — for future balance sheet / P&L reports. */
export const BudgetAccountType = {
  ASSET: 'asset',
  LIABILITY: 'liability',
  EQUITY: 'equity',
  INCOME: 'income',
  EXPENSE: 'expense',
} as const;

export type BudgetAccountType =
  (typeof BudgetAccountType)[keyof typeof BudgetAccountType];

export const BudgetNormalBalance = {
  DEBIT: 'debit',
  CREDIT: 'credit',
} as const;

export type BudgetNormalBalance =
  (typeof BudgetNormalBalance)[keyof typeof BudgetNormalBalance];

export const BudgetAllocationLogType = {
  INCREASE: 'increase',
  DECREASE: 'decrease',
  ADJUSTMENT: 'adjustment',
} as const;

export type BudgetAllocationLogType =
  (typeof BudgetAllocationLogType)[keyof typeof BudgetAllocationLogType];

export const BudgetApprovalDecision = {
  APPROVED: 'approved',
  REJECTED: 'rejected',
} as const;

export type BudgetApprovalDecision =
  (typeof BudgetApprovalDecision)[keyof typeof BudgetApprovalDecision];

export const TaskStatusLogStatus = {
  ON_HOLD: 'ON_HOLD',
  CANCELLED: 'CANCELLED',
} as const;

export type TaskStatusLogStatus =
  (typeof TaskStatusLogStatus)[keyof typeof TaskStatusLogStatus];
