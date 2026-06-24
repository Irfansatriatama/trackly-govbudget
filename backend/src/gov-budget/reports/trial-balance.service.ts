import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { IpsasReportQueryDto } from './ipsas.dto';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface TrialBalanceEntry {
  accountCode: string;
  accountName: string;
  accountType: string;
  debit: number;
  credit: number;
}

export interface TrialBalanceResult {
  asOf: string;
  entries: TrialBalanceEntry[];
  totalDebit: number;
  totalCredit: number;
}

/**
 * Trial Balance per organisational unit.
 *
 * Built from approved BudgetTransactions that have an associated BudgetAccount.
 * Convention:
 *   expense transactions → debit the account
 *   income  transactions → credit the account
 *
 * Grouped by BudgetAccount (code + name + accountType).
 * Rows with no accountId are skipped.
 */
@Injectable()
export class TrialBalanceService {
  constructor(private readonly prisma: PrismaService) {}

  async generate(query: IpsasReportQueryDto): Promise<TrialBalanceResult> {
    const { fiscalYearId, orgUnitId, asOf } = query;

    const rows = await this.prisma.budgetTransaction.findMany({
      where: {
        fiscalYearId,
        status: 'approved',
        deletedAt: null,
        accountId: { not: null },
        ...(orgUnitId && { unitId: orgUnitId }),
        ...(asOf && { transactionDate: { lte: new Date(asOf) } }),
      },
      select: {
        type: true,
        totalAmount: true,
        account: {
          select: {
            code: true,
            name: true,
            accountType: true,
          },
        },
      },
    });

    // Aggregate per account
    const map = new Map<
      string,
      { accountCode: string; accountName: string; accountType: string; debit: number; credit: number }
    >();

    for (const tx of rows) {
      if (!tx.account) continue;
      const key = tx.account.code;
      if (!map.has(key)) {
        map.set(key, {
          accountCode: tx.account.code,
          accountName: tx.account.name,
          accountType: tx.account.accountType,
          debit: 0,
          credit: 0,
        });
      }
      const entry = map.get(key)!;
      const amt = Number(tx.totalAmount);
      if (tx.type === 'expense') {
        entry.debit += amt;
      } else {
        entry.credit += amt;
      }
    }

    const entries: TrialBalanceEntry[] = [...map.values()]
      .sort((a, b) => a.accountCode.localeCompare(b.accountCode))
      .map((e) => ({
        ...e,
        debit: round2(e.debit),
        credit: round2(e.credit),
      }));

    const totalDebit = round2(entries.reduce((s, e) => s + e.debit, 0));
    const totalCredit = round2(entries.reduce((s, e) => s + e.credit, 0));

    return {
      asOf: asOf ?? new Date().toISOString().slice(0, 10),
      entries,
      totalDebit,
      totalCredit,
    };
  }
}
