import { Global, Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { ActivityLogService } from './services/activity-log.service';
import { NotificationService } from './services/notification.service';

@Global()
@Module({
  imports: [NotificationsModule],
  providers: [ActivityLogService, NotificationService],
  exports: [ActivityLogService, NotificationService],
})
export class CommonModule {}
