import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { IpsasReportQueryDto } from './ipsas.dto';

const COFOG_LABELS: Record<string, string> = {
  '701': 'General Public Services',
  '702': 'Defence',
  '703': 'Public Order & Safety',
  '704': 'Economic Affairs',
  '705': 'Environmental Protection',
  '706': 'Housing & Community',
  '707': 'Health',
  '708': 'Recreation, Culture & Religion',
  '709': 'Education',
  '710': 'Social Protection',
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface T4Row {
  functionalCode: string;
  functionalName: string;
  finalAppropriation: number;
  realization: number;
  variance: number;
  executionPct: number;
}

/**
 * IPSAS Functional Classification Statement (Table 4).
 *
 * Groups GovernmentBudget by functionalCode (COFOG).
 * Realization comes from approved expense BudgetTransactions grouped by functionalCode.
 */
@Injectable()
export class IpsasT4Service {
  constructor(private readonly prisma: PrismaService) {}

  async generate(query: IpsasReportQueryDto): Promise<T4Row[]> {
    const { fiscalYearId, orgUnitId, asOf } = query;

    // ── Appropriations by functional code ────────────────────────────────────
    const budgets = await this.prisma.governmentBudget.findMany({
      where: {
        fiscalYearId,
        ...(orgUnitId && { orgUnitId }),
        functionalCode: { not: null },
      },
      select: { functionalCode: true, finalAppropriation: true },
    });

    const appropriationMap = new Map<string, number>();
    for (const b of budgets) {
      const code = b.functionalCode!;
      appropriationMap.set(
        code,
        (appropriationMap.get(code) ?? 0) + Number(b.finalAppropriation),
      );
    }

    // ── Realization by functional code ───────────────────────────────────────
    const txRows = await this.prisma.budgetTransaction.findMany({
      where: {
        fiscalYearId,
        status: 'approved',
        type: 'expense',
        deletedAt: null,
        ...(orgUnitId && { unitId: orgUnitId }),
        ...(asOf && { transactionDate: { lte: new Date(asOf) } }),
        functionalCode: { not: null },
      },
      select: { functionalCode: true, totalAmount: true },
    });

    const realizationMap = new Map<string, number>();
    for (const tx of txRows) {
      const code = tx.functionalCode!;
      realizationMap.set(
        code,
        (realizationMap.get(code) ?? 0) + Number(tx.totalAmount),
      );
    }

    // ── Build rows ───────────────────────────────────────────────────────────
    // Union of codes from both appropriations and transactions
    const allCodes = new Set([...appropriationMap.keys(), ...realizationMap.keys()]);

    const rows: T4Row[] = [];
    for (const code of allCodes) {
      const finalAppropriation = round2(appropriationMap.get(code) ?? 0);
      const realization = round2(realizationMap.get(code) ?? 0);
      const variance = round2(finalAppropriation - realization);
      const executionPct =
        finalAppropriation > 0
          ? round2((realization / finalAppropriation) * 100)
          : 0;

      rows.push({
        functionalCode: code,
        functionalName: COFOG_LABELS[code] ?? `Function ${code}`,
        finalAppropriation,
        realization,
        variance,
        executionPct,
      });
    }

    rows.sort((a, b) => a.functionalCode.localeCompare(b.functionalCode));
    return rows;
  }
}
