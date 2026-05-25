import { Controller, Get, Param, Query } from '@nestjs/common';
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

  @Get('my-tasks')
  dashboardMyTasks(
    @Session() session: UserSession<typeof auth>,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.reports.dashboardMyTasks(
      session.user.id,
      session.user.role as string,
      page,
      limit,
    );
  }

  @Get('recent-projects')
  dashboardRecentProjects(
    @Session() session: UserSession<typeof auth>,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.reports.dashboardRecentProjects(
      session.user.id,
      session.user.role as string,
      page,
      limit,
    );
  }

  @Get('gantt')
  dashboardGantt(
    @Session() session: UserSession<typeof auth>,
    @Query('projectId') projectId: string,
    @Query('assigneeId') assigneeId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.reports.dashboardGantt(
      session.user.id,
      session.user.role as string,
      projectId,
      assigneeId,
      page,
      limit,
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
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.reports.dashboardUpcomingDeadlines(
      session.user.id,
      session.user.role as string,
      projectId,
      page,
      limit,
    );
  }

  @Get('member-tasks/:memberId')
  dashboardMemberTasks(
    @Session() session: UserSession<typeof auth>,
    @Param('memberId') memberId: string,
    @Query('search') search?: string,
    @Query('status') status?: string | string[],
    @Query('priority') priority?: string | string[],
    @Query('projectId') projectId?: string,
    @Query('sortBy') sortBy?: string,
    @Query('sortDir') sortDir?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.reports.dashboardMemberTasks(
      session.user.id,
      session.user.role as string,
      memberId,
      {
        search,
        status,
        priority,
        projectId,
        sortBy,
        sortDir,
        page,
        limit,
      },
    );
  }

  @Get('reminders')
  dashboardReminders(@Session() session: UserSession<typeof auth>) {
    return this.reports.dashboardReminders(
      session.user.id,
      session.user.role as string,
    );
  }
}
