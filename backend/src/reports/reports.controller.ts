import { Controller, Get, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Session } from '@thallesp/nestjs-better-auth';
import type { UserSession } from '@thallesp/nestjs-better-auth';
import { auth } from '../auth/auth';
import { ReportsService } from './reports.service';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('progress')
  progress(
    @Session() session: UserSession<typeof auth>,
    @Query('projectId') projectId: string,
  ) {
    return this.reports.progress(
      session.user.id,
      session.user.role as string,
      projectId,
    );
  }

  @Get('workload')
  workload(
    @Session() session: UserSession<typeof auth>,
    @Query('projectId') projectId: string,
  ) {
    return this.reports.workload(
      session.user.id,
      session.user.role as string,
      projectId,
    );
  }

  @Get('burndown')
  burndown(
    @Session() session: UserSession<typeof auth>,
    @Query('projectId') projectId: string,
    @Query('sprintId') sprintId: string,
  ) {
    return this.reports.burndown(
      session.user.id,
      session.user.role as string,
      projectId,
      sprintId,
    );
  }

  @Get('maintenance-summary')
  maint(
    @Session() session: UserSession<typeof auth>,
    @Query('projectId') projectId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.reports.maintenanceSummary(
      session.user.id,
      session.user.role as string,
      projectId,
      from,
      to,
    );
  }

  @Get('assets')
  assets(
    @Session() session: UserSession<typeof auth>,
    @Query('projectId') projectId: string,
  ) {
    return this.reports.assetsReport(
      session.user.id,
      session.user.role as string,
      projectId,
    );
  }

  @Get('tasks-pdf')
  async tasksPdf(
    @Session() session: UserSession<typeof auth>,
    @Res({ passthrough: false }) res: Response,
    @Query('projectId') projectId: string,
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('search') search?: string,
  ) {
    const pdf = await this.reports.tasksTablePdf(
      session.user.id,
      session.user.role as string,
      projectId,
      { status, priority, search },
    );
    const safeCode = projectId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="task-report-${safeCode}.pdf"`,
    );
    const body = Buffer.isBuffer(pdf) ? pdf : Buffer.from(pdf);
    res.send(body);
  }
}
