import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { IpsasReportQueryDto } from './ipsas.dto';

/**
 * IPSAS Statement of Receipts and Payments (Table 1).
 *
 * Receipt categories are derived from BudgetTransaction.type === 'income'.
 * Payment buckets are derived from BudgetTransaction.economicCategory (expense transactions).
 *
 * Economic category mapping:
 *  "11"    → Compensation of Employees
 *  "12"    → Use of Goods & Services
 *  "13.1"  → Consumption of Fixed Assets (part of consumptionOfAssets)
 *  "13.2"  → Consumption of Natural Resources (part of consumptionOfAssets)
 *  "14-21" → Subsidies / Social Transfers
 *  other   → Other Payments
 *
 * Receipt category mapping (via BudgetTransaction.category):
 *  "tax_revenue"          → taxRevenue
 *  "non_tax_revenue"      → nonTaxRevenue
 *  "transfers_from_gov"   → transfersFromGov
 *  "social_contributions" → socialContributions
 *  "external_assistance"  → externalAssistance
 *  "external_borrowings"  → externalBorrowings
 *  "domestic_borrowings"  → domesticBorrowings
 *  other income           → otherReceipts
 */
@Injectable()
export class IpsasT1Service {
  constructor(private readonly prisma: PrismaService) {}

  async generate(query: IpsasReportQueryDto) {
    const { fiscalYearId, orgUnitId, asOf } = query;

    const baseWhere = {
      fiscalYearId,
      status: 'approved',
      deletedAt: null as null,
      ...(orgUnitId && { unitId: orgUnitId }),
      ...(asOf && { transactionDate: { lte: new Date(asOf) } }),
    };

    // ── Fetch income transactions ────────────────────────────────────────────
    const incomeRows = await this.prisma.budgetTransaction.findMany({
      where: { ...baseWhere, type: 'income' },
      select: { category: true, totalAmount: true },
    });

    const receipts = {
      taxRevenue: 0,
      nonTaxRevenue: 0,
      transfersFromGov: 0,
      socialContributions: 0,
      externalAssistance: 0,
      externalBorrowings: 0,
      domesticBorrowings: 0,
      otherReceipts: 0,
      total: 0,
    };

    for (const row of incomeRows) {
      const amt = Number(row.totalAmount);
      switch (row.category) {
        case 'tax_revenue':
          receipts.taxRevenue += amt;
          break;
        case 'non_tax_revenue':
          receipts.nonTaxRevenue += amt;
          break;
        case 'transfers_from_gov':
          receipts.transfersFromGov += amt;
          break;
        case 'social_contributions':
          receipts.socialContributions += amt;
          break;
        case 'external_assistance':
          receipts.externalAssistance += amt;
          break;
        case 'external_borrowings':
          receipts.externalBorrowings += amt;
          break;
        case 'domestic_borrowings':
          receipts.domesticBorrowings += amt;
          break;
        default:
          receipts.otherReceipts += amt;
      }
    }
    receipts.total =
      receipts.taxRevenue +
      receipts.nonTaxRevenue +
      receipts.transfersFromGov +
      receipts.socialContributions +
      receipts.externalAssistance +
      receipts.externalBorrowings +
      receipts.domesticBorrowings +
      receipts.otherReceipts;

    // ── Fetch expense transactions ───────────────────────────────────────────
    const expenseRows = await this.prisma.budgetTransaction.findMany({
      where: { ...baseWhere, type: 'expense' },
      select: { economicCategory: true, totalAmount: true },
    });

    const payments = {
      compensationOfEmployees: 0,
      useOfGoodsAndServices: 0,
      consumptionOfAssets: 0,
      subsidies: 0,
      grantsPayable: 0,
      socialBenefits: 0,
      otherPayments: 0,
      total: 0,
    };

    for (const row of expenseRows) {
      const amt = Number(row.totalAmount);
      switch (row.economicCategory) {
        case '11':
          payments.compensationOfEmployees += amt;
          break;
        case '12':
          payments.useOfGoodsAndServices += amt;
          break;
        case '13.1':
        case '13.2':
          payments.consumptionOfAssets += amt;
          break;
        case '14-21':
          payments.subsidies += amt;
          break;
        default:
          payments.otherPayments += amt;
      }
    }
    payments.total =
      payments.compensationOfEmployees +
      payments.useOfGoodsAndServices +
      payments.consumptionOfAssets +
      payments.subsidies +
      payments.grantsPayable +
      payments.socialBenefits +
      payments.otherPayments;

    // ── Resolve period label ─────────────────────────────────────────────────
    const fy = await this.prisma.fiscalYear.findUnique({
      where: { id: fiscalYearId },
      select: { year: true },
    });
    const period = fy ? `Fiscal Year ${fy.year}` : fiscalYearId;

    return {
      title: 'Statement of Receipts and Payments',
      period,
      receipts,
      payments,
      deficitSurplus: receipts.total - payments.total,
    };
  }
}
