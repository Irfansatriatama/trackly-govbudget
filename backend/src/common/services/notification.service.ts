import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { NotificationStreamService } from '../../notifications/notification-stream.service';
import { PrismaService } from '../../prisma/prisma.service';

export type NotificationRow = {
  userId: string;
  actorId?: string | null;
  actorName?: string | null;
  actorAvatar?: string | null;
  entityType: string;
  entityId: string;
  entityName?: string | null;
  action: string;
  message: string;
  projectId?: string | null;
  projectName?: string | null;
};

@Injectable()
export class NotificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationStream: NotificationStreamService,
  ) {}

  async createMany(tx: Prisma.TransactionClient, rows: NotificationRow[]) {
    if (!rows.length) return;
    await tx.notification.createMany({
      data: rows.map((r) => ({
        userId: r.userId,
        actorId: r.actorId ?? undefined,
        actorName: r.actorName ?? undefined,
        actorAvatar: r.actorAvatar ?? undefined,
        entityType: r.entityType,
        entityId: r.entityId,
        entityName: r.entityName ?? undefined,
        action: r.action,
        message: r.message,
        projectId: r.projectId ?? undefined,
        projectName: r.projectName ?? undefined,
      })),
    });

    const userIds = [...new Set(rows.map((r) => r.userId))];
    setImmediate(() => {
      void this.pushStreamEvents(userIds);
    });
  }

  private async pushStreamEvents(userIds: string[]) {
    for (const userId of userIds) {
      const [count, latest] = await Promise.all([
        this.prisma.notification.count({
          where: { userId, read: false },
        }),
        this.prisma.notification.findFirst({
          where: { userId },
          orderBy: { createdAt: 'desc' },
        }),
      ]);
      this.notificationStream.emit(userId, {
        type: 'new_notification',
        count,
        data: latest
          ? {
              id: latest.id,
              message: latest.message,
              read: latest.read,
              createdAt: latest.createdAt.toISOString(),
              entityType: latest.entityType,
              entityId: latest.entityId,
              projectId: latest.projectId,
              actorName: latest.actorName,
              actorAvatar: latest.actorAvatar,
              projectName: latest.projectName,
            }
          : undefined,
      });
    }
  }
}
