import { Controller, Get, Query, Res } from '@nestjs/common';
import { Response } from 'express';
import * as XLSX from 'xlsx';

import { IpsasReportQueryDto } from './ipsas.dto';
import { IpsasT1Service } from './ipsas-t1.service';
import { IpsasT2Service } from './ipsas-t2.service';
import { IpsasT3Service } from './ipsas-t3.service';
import { IpsasT4Service } from './ipsas-t4.service';
import { TrialBalanceService } from './trial-balance.service';

function xlsxBuffer(sheetName: string, data: object[]): Buffer {
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

function sendXlsx(res: Response, buffer: Buffer, filename: string): void {
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(buffer);
}

@Controller('gov-budget/reports')
export class ReportsController {
  constructor(
    private readonly t1: IpsasT1Service,
    private readonly t2: IpsasT2Service,
    private readonly t3: IpsasT3Service,
    private readonly t4: IpsasT4Service,
    private readonly trialBalance: TrialBalanceService,
  ) {}

  // ── T1: Statement of Receipts & Payments ────────────────────────────────

  @Get('t1')
  getT1(
    @Query('fiscalYearId') fiscalYearId: string,
    @Query('orgUnitId') orgUnitId?: string,
    @Query('programId') programId?: string,
    @Query('asOf') asOf?: string,
  ) {
    const query: IpsasReportQueryDto = { fiscalYearId, orgUnitId, programId, asOf };
    return this.t1.generate(query);
  }

  @Get('t1/export/xlsx')
  async exportT1Xlsx(
    @Query('fiscalYearId') fiscalYearId: string,
    @Query('orgUnitId') orgUnitId?: string,
    @Query('programId') programId?: string,
    @Query('asOf') asOf?: string,
    @Res() res?: Response,
  ) {
    const query: IpsasReportQueryDto = { fiscalYearId, orgUnitId, programId, asOf };
    const report = await this.t1.generate(query);

    const rows = [
      // Receipts section
      { Section: 'RECEIPTS', Item: 'Tax Revenue', Amount: report.receipts.taxRevenue },
      { Section: 'RECEIPTS', Item: 'Non-Tax Revenue', Amount: report.receipts.nonTaxRevenue },
      { Section: 'RECEIPTS', Item: 'Transfers from Government', Amount: report.receipts.transfersFromGov },
      { Section: 'RECEIPTS', Item: 'Social Contributions', Amount: report.receipts.socialContributions },
      { Section: 'RECEIPTS', Item: 'External Assistance', Amount: report.receipts.externalAssistance },
      { Section: 'RECEIPTS', Item: 'External Borrowings', Amount: report.receipts.externalBorrowings },
      { Section: 'RECEIPTS', Item: 'Domestic Borrowings', Amount: report.receipts.domesticBorrowings },
      { Section: 'RECEIPTS', Item: 'Other Receipts', Amount: report.receipts.otherReceipts },
      { Section: 'RECEIPTS', Item: 'TOTAL RECEIPTS', Amount: report.receipts.total },
      // Payments section
      { Section: 'PAYMENTS', Item: 'Compensation of Employees', Amount: report.payments.compensationOfEmployees },
      { Section: 'PAYMENTS', Item: 'Use of Goods and Services', Amount: report.payments.useOfGoodsAndServices },
      { Section: 'PAYMENTS', Item: 'Consumption of Assets', Amount: report.payments.consumptionOfAssets },
      { Section: 'PAYMENTS', Item: 'Subsidies', Amount: report.payments.subsidies },
      { Section: 'PAYMENTS', Item: 'Grants Payable', Amount: report.payments.grantsPayable },
      { Section: 'PAYMENTS', Item: 'Social Benefits', Amount: report.payments.socialBenefits },
      { Section: 'PAYMENTS', Item: 'Other Payments', Amount: report.payments.otherPayments },
      { Section: 'PAYMENTS', Item: 'TOTAL PAYMENTS', Amount: report.payments.total },
      // Net
      { Section: 'NET', Item: 'Deficit / Surplus', Amount: report.deficitSurplus },
    ];

    const buffer = xlsxBuffer('T1 - Receipts & Payments', rows);
    sendXlsx(res!, buffer, `IPSAS-T1-${report.period.replace(/\s/g, '-')}.xlsx`);
  }

  // ── T2: Budget vs Actual ─────────────────────────────────────────────────

  @Get('t2')
  getT2(
    @Query('fiscalYearId') fiscalYearId: string,
    @Query('orgUnitId') orgUnitId?: string,
    @Query('programId') programId?: string,
    @Query('asOf') asOf?: string,
  ) {
    const query: IpsasReportQueryDto = { fiscalYearId, orgUnitId, programId, asOf };
    return this.t2.generate(query);
  }

  @Get('t2/export/xlsx')
  async exportT2Xlsx(
    @Query('fiscalYearId') fiscalYearId: string,
    @Query('orgUnitId') orgUnitId?: string,
    @Query('programId') programId?: string,
    @Query('asOf') asOf?: string,
    @Res() res?: Response,
  ) {
    const query: IpsasReportQueryDto = { fiscalYearId, orgUnitId, programId, asOf };
    const rows = await this.t2.generate(query);

    const data = rows.map((r) => ({
      'Org Unit': r.orgUnitName ?? '',
      'Economic Category': r.economicCategory,
      Label: r.label,
      'Initial Appropriation': r.initialAppropriation,
      Amendment: r.amendment,
      'Final Appropriation': r.finalAppropriation,
      Realization: r.realization,
      Variance: r.variance,
      'Execution %': r.executionPct,
    }));

    const buffer = xlsxBuffer('T2 - Budget vs Actual', data);
    sendXlsx(res!, buffer, `IPSAS-T2-${fiscalYearId}.xlsx`);
  }

  // ── T3: Cash Flow Statement ──────────────────────────────────────────────

  @Get('t3')
  getT3(
    @Query('fiscalYearId') fiscalYearId: string,
    @Query('orgUnitId') orgUnitId?: string,
    @Query('programId') programId?: string,
    @Query('asOf') asOf?: string,
  ) {
    const query: IpsasReportQueryDto = { fiscalYearId, orgUnitId, programId, asOf };
    return this.t3.generate(query);
  }

  // ── T4: Functional Classification ────────────────────────────────────────

  @Get('t4')
  getT4(
    @Query('fiscalYearId') fiscalYearId: string,
    @Query('orgUnitId') orgUnitId?: string,
    @Query('programId') programId?: string,
    @Query('asOf') asOf?: string,
  ) {
    const query: IpsasReportQueryDto = { fiscalYearId, orgUnitId, programId, asOf };
    return this.t4.generate(query);
  }

  // ── Trial Balance ────────────────────────────────────────────────────────

  @Get('trial-balance')
  getTrialBalance(
    @Query('fiscalYearId') fiscalYearId: string,
    @Query('orgUnitId') orgUnitId?: string,
    @Query('programId') programId?: string,
    @Query('asOf') asOf?: string,
  ) {
    const query: IpsasReportQueryDto = { fiscalYearId, orgUnitId, programId, asOf };
    return this.trialBalance.generate(query);
  }
}
