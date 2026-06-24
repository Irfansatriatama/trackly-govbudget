import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { IpsasReportQueryDto } from './ipsas.dto';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * IPSAS Cash Flow Statement (Table 3).
 *
 * Operating activities  — all income and non-capital expense transactions.
 * Investing activities  — capital expenditures (economicCategory "13.1" or "13.2").
 * Financing activities  — borrowing receipts / repayments (not yet tracked, returns 0).
 *
 * Category mapping for income (operating receipts):
 *   tax_revenue, non_tax_revenue, transfers_from_gov,
 *   social_contributions, external_assistance → operating
 *   external_borrowings, domestic_borrowings   → financing receipts
 *
 * Capital expense categories: "13.1", "13.2" → investing payments.
 * All other expense categories → operating payments.
 */
@Injectable()
export class IpsasT3Service {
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

    // ── Income transactions ──────────────────────────────────────────────────
    const incomeRows = await this.prisma.budgetTransaction.findMany({
      where: { ...baseWhere, type: 'income' },
      select: { category: true, totalAmount: true },
    });

    const operatingReceipts = {
      taxRevenue: 0,
      nonTaxRevenue: 0,
      transfersFromGov: 0,
      socialContributions: 0,
      externalAssistance: 0,
      otherOperatingReceipts: 0,
    };
    const financingReceipts = {
      externalBorrowings: 0,
      domesticBorrowings: 0,
    };

    for (const row of incomeRows) {
      const amt = Number(row.totalAmount);
      switch (row.category) {
        case 'tax_revenue':
          operatingReceipts.taxRevenue += amt;
          break;
        case 'non_tax_revenue':
          operatingReceipts.nonTaxRevenue += amt;
          break;
        case 'transfers_from_gov':
          operatingReceipts.transfersFromGov += amt;
          break;
        case 'social_contributions':
          operatingReceipts.socialContributions += amt;
          break;
        case 'external_assistance':
          operatingReceipts.externalAssistance += amt;
          break;
        case 'external_borrowings':
          financingReceipts.externalBorrowings += amt;
          break;
        case 'domestic_borrowings':
          financingReceipts.domesticBorrowings += amt;
          break;
        default:
          operatingReceipts.otherOperatingReceipts += amt;
      }
    }

    // ── Expense transactions ─────────────────────────────────────────────────
    const expenseRows = await this.prisma.budgetTransaction.findMany({
      where: { ...baseWhere, type: 'expense' },
      select: { economicCategory: true, totalAmount: true },
    });

    const operatingPayments = {
      compensationOfEmployees: 0,
      useOfGoodsAndServices: 0,
      subsidies: 0,
      otherOperatingPayments: 0,
    };
    let investingPayments = 0;

    for (const row of expenseRows) {
      const amt = Number(row.totalAmount);
      switch (row.economicCategory) {
        case '11':
          operatingPayments.compensationOfEmployees += amt;
          break;
        case '12':
          operatingPayments.useOfGoodsAndServices += amt;
          break;
        case '13.1':
        case '13.2':
          // Capital expenditure → investing
          investingPayments += amt;
          break;
        case '14-21':
          operatingPayments.subsidies += amt;
          break;
        default:
          operatingPayments.otherOperatingPayments += amt;
      }
    }

    // ── Totals ───────────────────────────────────────────────────────────────
    const operatingReceiptsTotal =
      operatingReceipts.taxRevenue +
      operatingReceipts.nonTaxRevenue +
      operatingReceipts.transfersFromGov +
      operatingReceipts.socialContributions +
      operatingReceipts.externalAssistance +
      operatingReceipts.otherOperatingReceipts;

    const operatingPaymentsTotal =
      operatingPayments.compensationOfEmployees +
      operatingPayments.useOfGoodsAndServices +
      operatingPayments.subsidies +
      operatingPayments.otherOperatingPayments;

    const netOperating = operatingReceiptsTotal - operatingPaymentsTotal;
    const netInvesting = 0 - investingPayments;

    const financingReceiptsTotal =
      financingReceipts.externalBorrowings + financingReceipts.domesticBorrowings;
    const netFinancing = financingReceiptsTotal - 0;

    const netCashFlow = netOperating + netInvesting + netFinancing;
    const openingBalance = 0;
    const closingBalance = openingBalance + netCashFlow;

    return {
      operating: {
        receipts: {
          ...operatingReceipts,
          total: round2(operatingReceiptsTotal),
        },
        payments: {
          ...operatingPayments,
          total: round2(operatingPaymentsTotal),
        },
        net: round2(netOperating),
      },
      investing: {
        receipts: 0,
        payments: round2(investingPayments),
        net: round2(netInvesting),
      },
      financing: {
        receipts: round2(financingReceiptsTotal),
        payments: 0,
        net: round2(netFinancing),
      },
      netCashFlow: round2(netCashFlow),
      openingBalance,
      closingBalance: round2(closingBalance),
    };
  }
}
