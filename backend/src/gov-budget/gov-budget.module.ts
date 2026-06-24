import { Module } from '@nestjs/common';

import { FiscalYearController } from './fiscal-year/fiscal-year.controller';
import { FiscalYearService } from './fiscal-year/fiscal-year.service';

import { ProgramController } from './program/program.controller';
import { ProgramService } from './program/program.service';

import { OrgUnitController } from './org-unit/org-unit.controller';
import { OrgUnitService } from './org-unit/org-unit.service';

import { AppropriationController } from './appropriation/appropriation.controller';
import { AppropriationService } from './appropriation/appropriation.service';
import { AmendmentService } from './appropriation/amendment.service';

import { GovDashboardController } from './dashboard/gov-dashboard.controller';
import { GovDashboardService } from './dashboard/gov-dashboard.service';

import { ReportsController } from './reports/reports.controller';
import { IpsasT1Service } from './reports/ipsas-t1.service';
import { IpsasT2Service } from './reports/ipsas-t2.service';
import { IpsasT3Service } from './reports/ipsas-t3.service';
import { IpsasT4Service } from './reports/ipsas-t4.service';
import { TrialBalanceService } from './reports/trial-balance.service';

@Module({
  controllers: [
    FiscalYearController,
    ProgramController,
    OrgUnitController,
    AppropriationController,
    GovDashboardController,
    ReportsController,
  ],
  providers: [
    FiscalYearService,
    ProgramService,
    OrgUnitService,
    AppropriationService,
    AmendmentService,
    GovDashboardService,
    IpsasT1Service,
    IpsasT2Service,
    IpsasT3Service,
    IpsasT4Service,
    TrialBalanceService,
  ],
  exports: [
    FiscalYearService,
    ProgramService,
    OrgUnitService,
    AppropriationService,
    AmendmentService,
    GovDashboardService,
    IpsasT1Service,
    IpsasT2Service,
    IpsasT3Service,
    IpsasT4Service,
    TrialBalanceService,
  ],
})
export class GovBudgetModule {}
