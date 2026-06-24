export class IpsasReportQueryDto {
  fiscalYearId!: string;
  orgUnitId?: string;
  programId?: string;
  /** ISO date string, e.g. "2024-12-31". Used as an upper-bound filter on transactionDate. */
  asOf?: string;
}
