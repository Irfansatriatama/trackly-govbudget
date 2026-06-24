import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

const CATEGORY_LABELS: Record<string, string> = {
  '11': 'Gaji & Tunjangan',
  '12': 'Barang & Jasa',
  '13.1': 'Modal Kecil',
  '13.2': 'Modal Pembangunan',
  '14-21': 'Transfer Publik',
};

interface UnitBreakdown {
  unitId: string;
  unitName: string;
  unitCode: string | null;
  level: string | null;
  finalAppropriation: number;
  realization: number;
  remaining: number;
  absorptionPct: number;
  children?: UnitBreakdown[];
}

@Injectable()
export class GovDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  // ─── helpers ───────────────────────────────────────────────────────────────

  /** Collect all unit ids reachable from a parent (parent + direct children). */
  private async resolveUnitIds(orgUnitId: string): Promise<string[]> {
    const children = await this.prisma.unit.findMany({
      where: { parentId: orgUnitId },
      select: { id: true },
    });
    return [orgUnitId, ...children.map((c) => c.id)];
  }

  /** Sum approved expense transactions, optionally scoped to a set of unit ids. */
  private async sumRealization(
    fiscalYearId: string,
    unitIds?: string[],
  ): Promise<number> {
    const result = await this.prisma.budgetTransaction.aggregate({
      _sum: { totalAmount: true },
      where: {
        fiscalYearId,
        status: 'approved',
        type: 'expense',
        deletedAt: null,
        ...(unitIds ? { unitId: { in: unitIds } } : {}),
      },
    });
    return Number(result._sum.totalAmount ?? 0);
  }

  // ─── getMinisterialSummary ─────────────────────────────────────────────────

  async getMinisterialSummary(fiscalYearId: string, orgUnitId?: string) {
    // --- total appropriation
    const appWhere: Record<string, unknown> = { fiscalYearId };
    if (orgUnitId) {
      const unitIds = await this.resolveUnitIds(orgUnitId);
      appWhere['orgUnitId'] = { in: unitIds };
    }

    const appAgg = await this.prisma.governmentBudget.aggregate({
      _sum: { finalAppropriation: true },
      where: appWhere as Parameters<
        typeof this.prisma.governmentBudget.aggregate
      >[0]['where'],
    });
    const totalFinalAppropriation = Number(
      appAgg._sum.finalAppropriation ?? 0,
    );

    // --- total realization
    const txUnitIds = orgUnitId
      ? await this.resolveUnitIds(orgUnitId)
      : undefined;
    const totalRealization = await this.sumRealization(fiscalYearId, txUnitIds);

    const totalRemaining = totalFinalAppropriation - totalRealization;
    const absorptionPct =
      totalFinalAppropriation > 0
        ? (totalRealization / totalFinalAppropriation) * 100
        : 0;

    // --- pending approvals
    const pendingApprovals = await this.prisma.budgetTransaction.count({
      where: {
        fiscalYearId,
        status: 'awaiting_approval',
        deletedAt: null,
        ...(txUnitIds ? { unitId: { in: txUnitIds } } : {}),
      },
    });

    // --- unit breakdown
    const unitBreakdown = await this.buildUnitBreakdown(
      fiscalYearId,
      orgUnitId ?? null,
    );

    return {
      totalFinalAppropriation,
      totalRealization,
      totalRemaining,
      absorptionPct: Math.round(absorptionPct * 100) / 100,
      pendingApprovals,
      unitBreakdown,
    };
  }

  private async buildUnitBreakdown(
    fiscalYearId: string,
    parentId: string | null,
  ): Promise<UnitBreakdown[]> {
    // Fetch direct children (or top-level if parentId is null)
    const units = await this.prisma.unit.findMany({
      where: parentId ? { parentId } : { parentId: null },
      select: { id: true, name: true, code: true, level: true },
      orderBy: { name: 'asc' },
    });

    const results: UnitBreakdown[] = [];
    for (const unit of units) {
      const allIds = await this.resolveUnitIds(unit.id);

      const appAgg = await this.prisma.governmentBudget.aggregate({
        _sum: { finalAppropriation: true },
        where: { fiscalYearId, orgUnitId: { in: allIds } },
      });
      const finalAppropriation = Number(appAgg._sum.finalAppropriation ?? 0);
      const realization = await this.sumRealization(fiscalYearId, allIds);
      const remaining = finalAppropriation - realization;
      const absorptionPct =
        finalAppropriation > 0
          ? Math.round((realization / finalAppropriation) * 10000) / 100
          : 0;

      // Recurse for children
      const children = await this.buildUnitBreakdown(fiscalYearId, unit.id);

      results.push({
        unitId: unit.id,
        unitName: unit.name,
        unitCode: unit.code,
        level: unit.level,
        finalAppropriation,
        realization,
        remaining,
        absorptionPct,
        children: children.length ? children : undefined,
      });
    }
    return results;
  }

  // ─── getAbsorptionByCategory ───────────────────────────────────────────────

  async getAbsorptionByCategory(fiscalYearId: string, orgUnitId?: string) {
    const unitIds = orgUnitId
      ? await this.resolveUnitIds(orgUnitId)
      : undefined;

    // Distinct economic categories present in GovernmentBudget for this FY
    const budgets = await this.prisma.governmentBudget.groupBy({
      by: ['economicCategory'],
      _sum: { finalAppropriation: true },
      where: {
        fiscalYearId,
        ...(unitIds ? { orgUnitId: { in: unitIds } } : {}),
      },
    });

    const results = await Promise.all(
      budgets.map(async (b) => {
        const finalAppropriation = Number(b._sum.finalAppropriation ?? 0);
        const realization = await this.prisma.budgetTransaction.aggregate({
          _sum: { totalAmount: true },
          where: {
            fiscalYearId,
            status: 'approved',
            type: 'expense',
            economicCategory: b.economicCategory,
            deletedAt: null,
            ...(unitIds ? { unitId: { in: unitIds } } : {}),
          },
        });
        const realizationAmt = Number(realization._sum.totalAmount ?? 0);
        const absorptionPct =
          finalAppropriation > 0
            ? Math.round((realizationAmt / finalAppropriation) * 10000) / 100
            : 0;
        return {
          economicCategory: b.economicCategory,
          label: CATEGORY_LABELS[b.economicCategory] ?? b.economicCategory,
          finalAppropriation,
          realization: realizationAmt,
          absorptionPct,
        };
      }),
    );

    return results.sort((a, b) =>
      a.economicCategory.localeCompare(b.economicCategory),
    );
  }

  // ─── getAbsorptionByProgram ────────────────────────────────────────────────

  async getAbsorptionByProgram(fiscalYearId: string, orgUnitId?: string) {
    const unitIds = orgUnitId
      ? await this.resolveUnitIds(orgUnitId)
      : undefined;

    const budgets = await this.prisma.governmentBudget.groupBy({
      by: ['programId'],
      _sum: { finalAppropriation: true },
      where: {
        fiscalYearId,
        programId: { not: null },
        ...(unitIds ? { orgUnitId: { in: unitIds } } : {}),
      },
    });

    const results = await Promise.all(
      budgets
        .filter((b) => b.programId !== null)
        .map(async (b) => {
          const program = await this.prisma.govProgram.findUnique({
            where: { id: b.programId! },
            select: { id: true, code: true, name: true },
          });
          const finalAppropriation = Number(b._sum.finalAppropriation ?? 0);
          const realization = await this.prisma.budgetTransaction.aggregate({
            _sum: { totalAmount: true },
            where: {
              fiscalYearId,
              status: 'approved',
              type: 'expense',
              govProgramId: b.programId,
              deletedAt: null,
              ...(unitIds ? { unitId: { in: unitIds } } : {}),
            },
          });
          const realizationAmt = Number(realization._sum.totalAmount ?? 0);
          const absorptionPct =
            finalAppropriation > 0
              ? Math.round((realizationAmt / finalAppropriation) * 10000) / 100
              : 0;
          return {
            programId: b.programId!,
            programCode: program?.code ?? '',
            programName: program?.name ?? '',
            finalAppropriation,
            realization: realizationAmt,
            absorptionPct,
          };
        }),
    );

    return results.sort((a, b) => a.programCode.localeCompare(b.programCode));
  }

  // ─── getMonthlyTrend ───────────────────────────────────────────────────────

  async getMonthlyTrend(fiscalYearId: string, orgUnitId?: string) {
    const unitIds = orgUnitId
      ? await this.resolveUnitIds(orgUnitId)
      : undefined;

    const MONTH_LABELS = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
    ];

    // Fetch all approved transactions for the fiscal year
    const transactions = await this.prisma.budgetTransaction.findMany({
      where: {
        fiscalYearId,
        status: 'approved',
        deletedAt: null,
        ...(unitIds ? { unitId: { in: unitIds } } : {}),
      },
      select: { transactionDate: true, totalAmount: true, type: true },
    });

    // Aggregate by month
    const monthlyExpense = new Array(12).fill(0) as number[];
    const monthlyIncome = new Array(12).fill(0) as number[];

    for (const tx of transactions) {
      const month = new Date(tx.transactionDate).getMonth(); // 0-based
      if (tx.type === 'expense') {
        monthlyExpense[month] += Number(tx.totalAmount);
      } else if (tx.type === 'income') {
        monthlyIncome[month] += Number(tx.totalAmount);
      }
    }

    return Array.from({ length: 12 }, (_, i) => ({
      month: i + 1,
      monthLabel: MONTH_LABELS[i],
      expense: Math.round(monthlyExpense[i] * 100) / 100,
      income: Math.round(monthlyIncome[i] * 100) / 100,
    }));
  }
}
