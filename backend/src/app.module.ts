import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ServeStaticModule } from '@nestjs/serve-static';
import { AuthModule } from '@thallesp/nestjs-better-auth';
import { join } from 'path';

/** Sama dengan `upload.controller` / `uploadDir()` agar file yang diunggah bisa di-serve. */
function uploadsRootPath() {
  return process.env.UPLOAD_DIR || join(process.cwd(), 'uploads');
}
import { auth } from './auth/auth';
import { PrismaModule } from './prisma/prisma.module';
import { CommonModule } from './common/common.module';
import { HealthModule } from './health/health.module';
import { UsersModule } from './users/users.module';
import { ProjectsModule } from './projects/projects.module';
import { TasksModule } from './tasks/tasks.module';
import { SprintsModule } from './sprints/sprints.module';
import { MaintenanceModule } from './maintenance/maintenance.module';
import { MeetingsModule } from './meetings/meetings.module';
import { DiscussionsModule } from './discussions/discussions.module';
import { ClientsModule } from './clients/clients.module';
import { CompaniesModule } from './companies/companies.module';
import { AssetsModule } from './assets/assets.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ActivityLogModule } from './activity-log/activity-log.module';
import { NotesModule } from './notes/notes.module';
import { SettingsModule } from './settings/settings.module';
import { ReportsModule } from './reports/reports.module';
import { UploadModule } from './upload/upload.module';
import { BudgetModule } from './budget/budget.module';
import { UnitsModule } from './units/units.module';
import { ApprovalReminderModule } from './approval-reminder/approval-reminder.module';
import { DeadlineReminderModule } from './deadline-reminder/deadline-reminder.module';
import { GovBudgetModule } from './gov-budget/gov-budget.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    AuthModule.forRoot({
      auth,
      disableTrustedOriginsCors: true,
      bodyParser: {
        json: { limit: '2mb' },
        urlencoded: { limit: '2mb', extended: true },
      },
    }),
    ServeStaticModule.forRoot({
      rootPath: uploadsRootPath(),
      serveRoot: '/uploads',
      serveStaticOptions: { index: false },
    }),
    PrismaModule,
    CommonModule,
    HealthModule,
    UsersModule,
    ProjectsModule,
    TasksModule,
    SprintsModule,
    MaintenanceModule,
    MeetingsModule,
    DiscussionsModule,
    ClientsModule,
    CompaniesModule,
    AssetsModule,
    NotificationsModule,
    ActivityLogModule,
    NotesModule,
    SettingsModule,
    ReportsModule,
    UploadModule,
    BudgetModule,
    UnitsModule,
    ApprovalReminderModule,
    DeadlineReminderModule,
    GovBudgetModule,
  ],
})
export class AppModule {}
