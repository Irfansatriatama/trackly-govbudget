import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { IpsasReportQueryDto } from './ipsas.dto';

const ECONOMIC_CATEGORY_LABELS: Record<string, string> = {
  '11': 'Compensation of Employees',
  '12': 'Use of Goods and Services',
  '13.1': 'Consumption of Fixed Assets',
  '13.2': 'Consumption of Natural Resources',
  '14-21': 'Subsidies and Social Transfers',
};

function ecLabel(code: string): string {
  return ECONOMIC_CATEGORY_LABELS[code] ?? `Economic Category ${code}`;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface T2Row {
  economicCategory: string;
  label: string;
  orgUnitId?: string;
  orgUnitName?: string;
  initialAppropriation: number;
  amendment: number;
  finalAppropriation: number;
  realization: number;
  variance: number;
  executionPct: number;
}

/**
 * IPSAS Statement of Comparison of Budget vs Actual (Table 2).
 *
 * Groups by economicCategory (and optionally by orgUnit when no orgUnitId filter).
 * Returns rows sorted by economicCategory.
 */
@Injectable()
export class IpsasT2Service {
  constructor(private readonly prisma: PrismaService) {}

  async generate(query: IpsasReportQueryDto): Promise<T2Row[]> {
    const { fiscalYearId, orgUnitId, asOf } = query;

    // ── Fetch GovernmentBudget rows ──────────────────────────────────────────
    const budgets = await this.prisma.governmentBudget.findMany({
      where: {
        fiscalYearId,
        ...(orgUnitId && { orgUnitId }),
      },
      include: {
        orgUnit: { select: { id: true, name: true } },
      },
    });

    // For each budget row, compute realization from approved expense transactions
    const transactionWhere = {
      fiscalYearId,
      status: 'approved',
      type: 'expense',
      deletedAt: null as null,
      ...(orgUnitId && { unitId: orgUnitId }),
      ...(asOf && { transactionDate: { lte: new Date(asOf) } }),
    };

    // Group budget by economicCategory (+ orgUnit when no filter)
    // Key: `${economicCategory}|${orgUnitId}`
    type BucketKey = string;
    const buckets = new Map<
      BucketKey,
      {
        economicCategory: string;
        orgUnitId: string;
        orgUnitName: string;
        initialAppropriation: number;
        amendment: number;
        finalAppropriation: number;
      }
    >();

    for (const b of budgets) {
      const key = orgUnitId
        ? b.economicCategory
        : `${b.economicCategory}|${b.orgUnitId}`;
      const existing = buckets.get(key);
      const initial = Number(b.initialAppropriation);
      const final = Number(b.finalAppropriation);
      const amend = final - initial;
      if (existing) {
        existing.initialAppropriation += initial;
        existing.amendment += amend;
        existing.finalAppropriation += final;
      } else {
        buckets.set(key, {
          economicCategory: b.economicCategory,
          orgUnitId: b.orgUnitId,
          orgUnitName: b.orgUnit?.name ?? b.orgUnitId,
          initialAppropriation: initial,
          amendment: amend,
          finalAppropriation: final,
        });
      }
    }

    // ── Fetch realization per economicCategory (+ orgUnit) ───────────────────
    const txRows = await this.prisma.budgetTransaction.findMany({
      where: transactionWhere,
      select: { economicCategory: true, unitId: true, totalAmount: true },
    });

    const realizationMap = new Map<string, number>();
    for (const tx of txRows) {
      const ec = tx.economicCategory ?? 'unknown';
      const unitKey = orgUnitId ? ec : `${ec}|${tx.unitId ?? ''}`;
      realizationMap.set(unitKey, (realizationMap.get(unitKey) ?? 0) + Number(tx.totalAmount));
    }

    // ── Build output rows ────────────────────────────────────────────────────
    const rows: T2Row[] = [];

    for (const [key, bucket] of buckets.entries()) {
      const realization = realizationMap.get(key) ?? 0;
      const variance = bucket.finalAppropriation - realization;
      const executionPct =
        bucket.finalAppropriation > 0
          ? round2((realization / bucket.finalAppropriation) * 100)
          : 0;

      const row: T2Row = {
        economicCategory: bucket.economicCategory,
        label: ecLabel(bucket.economicCategory),
        initialAppropriation: round2(bucket.initialAppropriation),
        amendment: round2(bucket.amendment),
        finalAppropriation: round2(bucket.finalAppropriation),
        realization: round2(realization),
        variance: round2(variance),
        executionPct,
      };

      if (!orgUnitId) {
        row.orgUnitId = bucket.orgUnitId;
        row.orgUnitName = bucket.orgUnitName;
      }

      rows.push(row);
    }

    // Sort by economicCategory then orgUnitName
    rows.sort((a, b) => {
      if (a.economicCategory < b.economicCategory) return -1;
      if (a.economicCategory > b.economicCategory) return 1;
      return (a.orgUnitName ?? '').localeCompare(b.orgUnitName ?? '');
    });

    return rows;
  }
}
