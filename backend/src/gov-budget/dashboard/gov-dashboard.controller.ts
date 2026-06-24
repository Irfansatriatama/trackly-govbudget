import { Controller, Get, Query } from '@nestjs/common';
import { GovDashboardService } from './gov-dashboard.service';

@Controller('gov-budget/dashboard')
export class GovDashboardController {
  constructor(private readonly service: GovDashboardService) {}

  /** GET /gov-budget/dashboard/summary?fiscalYearId=&orgUnitId= */
  @Get('summary')
  getSummary(
    @Query('fiscalYearId') fiscalYearId: string,
    @Query('orgUnitId') orgUnitId?: string,
  ) {
    return this.service.getMinisterialSummary(fiscalYearId, orgUnitId);
  }

  /** GET /gov-budget/dashboard/by-category?fiscalYearId=&orgUnitId= */
  @Get('by-category')
  getByCategory(
    @Query('fiscalYearId') fiscalYearId: string,
    @Query('orgUnitId') orgUnitId?: string,
  ) {
    return this.service.getAbsorptionByCategory(fiscalYearId, orgUnitId);
  }

  /** GET /gov-budget/dashboard/by-program?fiscalYearId=&orgUnitId= */
  @Get('by-program')
  getByProgram(
    @Query('fiscalYearId') fiscalYearId: string,
    @Query('orgUnitId') orgUnitId?: string,
  ) {
    return this.service.getAbsorptionByProgram(fiscalYearId, orgUnitId);
  }

  /** GET /gov-budget/dashboard/monthly-trend?fiscalYearId=&orgUnitId= */
  @Get('monthly-trend')
  getMonthlyTrend(
    @Query('fiscalYearId') fiscalYearId: string,
    @Query('orgUnitId') orgUnitId?: string,
  ) {
    return this.service.getMonthlyTrend(fiscalYearId, orgUnitId);
  }
}
