import { Controller, Get, Query } from '@nestjs/common';
import { Session } from '@thallesp/nestjs-better-auth';
import type { UserSession } from '@thallesp/nestjs-better-auth';
import { auth } from '../auth/auth';
import { ReportsService } from './reports.service';

/**
 * Dashboard endpoints under `api/reports/dashboard/...`.
 * Dedicated controller (path per segment) avoids routing issues some setups
 * hit with `@Get('dashboard/gantt-bundle')` on a single `reports` controller.
 */
@Controller('reports/dashboard')
export class ReportsDashboardController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  dashboard(@Session() session: UserSession<typeof auth>) {
    return this.reports.dashboard(
      session.user.id,
      session.user.role as string,
    );
  }

  @Get('gantt-bundle')
  dashboardGanttBundle(
    @Session() session: UserSession<typeof auth>,
    @Query('projectId') projectId?: string,
  ) {
    return this.reports.dashboardGanttBundle(
      session.user.id,
      session.user.role as string,
      projectId,
    );
  }

  @Get('task-distribution')
  dashboardTaskDistribution(
    @Session() session: UserSession<typeof auth>,
    @Query('projectId') projectId?: string,
  ) {
    return this.reports.dashboardTaskDistribution(
      session.user.id,
      session.user.role as string,
      projectId,
    );
  }

  @Get('progress-overview')
  dashboardProgressOverview(
    @Session() session: UserSession<typeof auth>,
    @Query('projectId') projectId?: string,
  ) {
    return this.reports.dashboardProgressOverview(
      session.user.id,
      session.user.role as string,
      projectId,
    );
  }

  @Get('upcoming-deadlines')
  dashboardUpcomingDeadlines(
    @Session() session: UserSession<typeof auth>,
    @Query('projectId') projectId?: string,
  ) {
    return this.reports.dashboardUpcomingDeadlines(
      session.user.id,
      session.user.role as string,
      projectId,
    );
  }
}
