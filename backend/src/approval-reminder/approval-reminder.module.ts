import { Module } from '@nestjs/common';
import { ApprovalReminderService } from './approval-reminder.service';

@Module({
  providers: [ApprovalReminderService],
})
export class ApprovalReminderModule {}
