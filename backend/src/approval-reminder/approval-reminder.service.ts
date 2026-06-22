import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  NotificationRow,
  NotificationService,
} from '../common/services/notification.service';
import { BudgetTransactionStatus } from '../common/prisma-enums';
import { PrismaService } from '../prisma/prisma.service';

function subHours(date: Date, hours: number): Date {
  return new Date(date.getTime() - hours * 60 * 60 * 1000);
}

@Injectable()
export class ApprovalReminderService {
  private readonly logger = new Logger(ApprovalReminderService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationService,
  ) {}

  @Cron('0 */12 * * *')
  async handleApprovalReminder() {
    try {
      const pendingTx = await this.prisma.budgetTransaction.findMany({
        where: {
          status: BudgetTransactionStatus.AWAITING_APPROVAL,
          deletedAt: null,
        },
        include: {
          transactionApprovers: {
            where: { decision: null },
            include: { user: { select: { id: true } } },
          },
        },
      });

      const rows: NotificationRow[] = [];
      const since = subHours(new Date(), 12);

      for (const tx of pendingTx) {
        for (const approver of tx.transactionApprovers) {
          const alreadySent = await this.prisma.notification.findFirst({
            where: {
              userId: approver.userId,
              entityId: tx.id,
              action: 'approval_reminder',
              createdAt: { gte: since },
            },
          });
          if (alreadySent) continue;
          rows.push({
            userId: approver.userId,
            entityType: 'budget',
            entityId: tx.id,
            entityName: tx.title,
            action: 'approval_reminder',
            message: `Pengingat: transaksi "${tx.title}" masih menunggu persetujuan Anda`,
          });
        }
      }

      if (!rows.length) {
        this.logger.log('Approval reminder: no new notifications to send');
        return;
      }

      await this.notifications.createMany(this.prisma, rows);
      this.logger.log(`Approval reminder: sent ${rows.length} notification(s)`);
    } catch (err) {
      this.logger.error('Approval reminder cron failed', err);
    }
  }
}
