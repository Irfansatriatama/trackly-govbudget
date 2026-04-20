import { Module } from '@nestjs/common';
import { ReportsController } from './reports.controller';
import { ReportsDashboardController } from './reports-dashboard.controller';
import { ReportsService } from './reports.service';

@Module({
  controllers: [ReportsController, ReportsDashboardController],
  providers: [ReportsService],
})
export class ReportsModule {}
