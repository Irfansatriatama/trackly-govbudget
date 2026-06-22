import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { Session } from '@thallesp/nestjs-better-auth';
import type { UserSession } from '@thallesp/nestjs-better-auth';
import { auth } from '../auth/auth';
import { BudgetService } from './budget.service';

type SessionUser = {
  id: string;
  name: string;
  role: string;
};

function actor(session: UserSession<typeof auth>): SessionUser {
  return {
    id: session.user.id,
    name: session.user.name,
    role: session.user.role as string,
  };
}

@Controller('budget')
export class BudgetController {
  constructor(private readonly budget: BudgetService) {}

  @Get('available-approvers')
  availableApprovers(@Session() session: UserSession<typeof auth>) {
    return this.budget.getAvailableApprovers(actor(session));
  }

  @Get('dashboard')
  dashboard(
    @Session() session: UserSession<typeof auth>,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('category') category?: string,
    @Query('unitId') unitId?: string,
  ) {
    return this.budget.dashboard(actor(session), { from, to, category, unitId });
  }

  @Get('meta/me')
  me(@Session() session: UserSession<typeof auth>) {
    return this.budget.meMeta(actor(session));
  }

  @Get('pending-approvals')
  pendingApprovals(@Session() session: UserSession<typeof auth>) {
    return this.budget.listPendingApprovals(actor(session));
  }

  @Get('allocations')
  listAllocations(
    @Session() session: UserSession<typeof auth>,
    @Query('period') period?: string,
    @Query('activeOnly') activeOnly?: string,
    @Query('page') page?: string,
    @Query('take') take?: string,
  ) {
    return this.budget.listAllocations(actor(session), {
      period,
      activeOnly: activeOnly === '1' || activeOnly === 'true',
      page,
      take,
    });
  }

  @Get('allocations/:id')
  getAllocation(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
  ) {
    return this.budget.getAllocation(actor(session), id);
  }

  @Get('allocations/:id/logs')
  listAllocationLogs(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
    @Query('page') page?: string,
    @Query('take') take?: string,
  ) {
    return this.budget.listAllocationLogs(actor(session), id, { page, take });
  }

  @Post('allocations')
  createAllocation(
    @Session() session: UserSession<typeof auth>,
    @Body()
    body: {
      name: string;
      period?: string;
      year?: number;
      quarter?: number;
      month?: number;
      description?: string;
      initialAmount?: number;
      initialDescription?: string;
    },
  ) {
    return this.budget.createAllocation(actor(session), body);
  }

  @Patch('allocations/:id')
  updateAllocation(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
    @Body()
    body: {
      name?: string;
      period?: string | null;
      year?: number | null;
      quarter?: number | null;
      month?: number | null;
      description?: string | null;
      isActive?: boolean;
    },
  ) {
    return this.budget.updateAllocation(actor(session), id, body);
  }

  @Post('allocations/:id/adjust')
  adjustAllocation(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
    @Body()
    body: { type: string; amount: number; description: string },
  ) {
    return this.budget.adjustAllocation(actor(session), id, body);
  }

  @Post('allocations/legacy-upsert')
  upsertAllocation(
    @Session() session: UserSession<typeof auth>,
    @Body()
    body: {
      period: string;
      allocatedAmount: number;
      year?: number;
      quarter?: number;
      month?: number;
      notes?: string;
    },
  ) {
    return this.budget.upsertAllocation(actor(session), body);
  }

  @Get('approvers')
  listApprovers(
    @Session() session: UserSession<typeof auth>,
    @Query('page') page?: string,
    @Query('take') take?: string,
  ) {
    return this.budget.listApprovers(actor(session), { page, take });
  }

  @Post('approvers')
  addApprover(
    @Session() session: UserSession<typeof auth>,
    @Body() body: { userId: string },
  ) {
    return this.budget.addApprover(actor(session), body);
  }

  @Delete('approvers/:id')
  removeApprover(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
  ) {
    return this.budget.removeApprover(actor(session), id);
  }

  @Get('transactions/export/xlsx')
  async exportXlsx(
    @Session() session: UserSession<typeof auth>,
    @Res() res: Response,
    @Query('status') status?: string,
    @Query('category') category?: string,
    @Query('type') type?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('q') q?: string,
  ) {
    const { buffer, filename } = await this.budget.exportXlsx(actor(session), {
      status,
      category,
      type,
      from,
      to,
      q,
    });
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(buffer);
  }

  @Get('transactions/export/pdf')
  async exportPdf(
    @Session() session: UserSession<typeof auth>,
    @Res() res: Response,
    @Query('status') status?: string,
    @Query('category') category?: string,
    @Query('type') type?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('q') q?: string,
  ) {
    const { buffer, filename } = await this.budget.exportPdf(actor(session), {
      status,
      category,
      type,
      from,
      to,
      q,
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename}"`,
    );
    const body = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    return res.send(body);
  }

  @Get('transactions')
  listTransactions(
    @Session() session: UserSession<typeof auth>,
    @Query('page') page?: string,
    @Query('take') take?: string,
    @Query('status') status?: string,
    @Query('category') category?: string,
    @Query('type') type?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('q') q?: string,
  ) {
    return this.budget.listTransactions(actor(session), {
      page,
      take,
      status,
      category,
      type,
      from,
      to,
      q,
    });
  }

  @Post('transactions')
  createTransaction(
    @Session() session: UserSession<typeof auth>,
    @Body() body: Record<string, unknown>,
  ) {
    return this.budget.createTransaction(actor(session), body);
  }

  @Get('transactions/next-number')
  previewNextTransactionNumber(@Session() session: UserSession<typeof auth>) {
    return this.budget.previewNextTransactionNumber(actor(session));
  }

  @Get('transactions/:id')
  getTransaction(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
  ) {
    return this.budget.getTransaction(actor(session), id);
  }

  @Patch('transactions/:id')
  updateTransaction(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.budget.updateTransaction(actor(session), id, body);
  }

  @Delete('transactions/:id')
  removeTransaction(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
  ) {
    return this.budget.removeTransaction(actor(session), id);
  }

  @Post('transactions/:id/submit')
  submitTransaction(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
  ) {
    return this.budget.submitTransaction(actor(session), id);
  }

  @Post('transactions/:id/approve')
  approveTransaction(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
    @Body() body: { note?: string; budgetId?: string },
  ) {
    return this.budget.approveTransaction(actor(session), id, body ?? {});
  }

  @Post('transactions/:id/reject')
  rejectTransaction(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
    @Body() body: { note: string },
  ) {
    return this.budget.rejectTransaction(actor(session), id, body.note);
  }

  // ─── Chart of Accounts (COA) ──────────────────────────────────────────

  @Get('accounts')
  listAccounts(
    @Session() session: UserSession<typeof auth>,
    @Query('postableOnly') postableOnly?: string,
    @Query('accountType') accountType?: string,
  ) {
    return this.budget.listAccounts(actor(session), {
      postableOnly: postableOnly === 'true',
      accountType,
    });
  }

  @Get('accounts/tree')
  listAccountTree(@Session() session: UserSession<typeof auth>) {
    return this.budget.listAccountTree(actor(session));
  }

  @Get('accounts/report/summary')
  accountReportSummary(@Session() session: UserSession<typeof auth>) {
    return this.budget.accountReportSummary(actor(session));
  }

  @Post('accounts')
  createAccount(
    @Session() session: UserSession<typeof auth>,
    @Body()
    body: {
      code: string;
      name: string;
      parentId?: string | null;
      accountType?: string;
      sortOrder?: number;
    },
  ) {
    return this.budget.createAccount(actor(session), body);
  }

  @Patch('accounts/:id')
  updateAccount(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
    @Body() body: { name?: string; isActive?: boolean; sortOrder?: number },
  ) {
    return this.budget.updateAccount(actor(session), id, body);
  }

  @Delete('accounts/:id')
  deleteAccount(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
  ) {
    return this.budget.deleteAccount(actor(session), id);
  }
}
