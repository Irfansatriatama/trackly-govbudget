import { Module } from '@nestjs/common';
import { DeadlineReminderService } from './deadline-reminder.service';

@Module({
  providers: [DeadlineReminderService],
})
export class DeadlineReminderModule {}
