import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  list(
    userId: string,
    page?: string,
    take?: string,
    unreadOnly?: string,
  ) {
    const p = Math.max(1, parseInt(page || '1', 10) || 1);
    const t = Math.min(100, Math.max(1, parseInt(take || '30', 10) || 30));
    const onlyUnread = unreadOnly === '1' || unreadOnly === 'true';
    const where = {
      userId,
      ...(onlyUnread ? { read: false } : {}),
    };
    return this.prisma.$transaction([
      this.prisma.notification.count({ where }),
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (p - 1) * t,
        take: t,
      }),
    ]).then(([total, data]) => ({ data, meta: { total, page: p, take: t } }));
  }

  unreadCount(userId: string) {
    return this.prisma.notification.count({
      where: { userId, read: false },
    });
  }

  async markRead(userId: string, id: string) {
    await this.prisma.notification.updateMany({
      where: { id, userId },
      data: { read: true },
    });
    return { ok: true };
  }

  async markAllRead(userId: string) {
    await this.prisma.notification.updateMany({
      where: { userId, read: false },
      data: { read: true },
    });
    return { ok: true };
  }

  async deleteOne(userId: string, id: string) {
    const row = await this.prisma.notification.findFirst({
      where: { id, userId },
    });
    if (!row) {
      const other = await this.prisma.notification.findUnique({
        where: { id },
      });
      if (other) throw new ForbiddenException();
      throw new NotFoundException();
    }
    await this.prisma.notification.delete({ where: { id } });
    return { ok: true };
  }

  async deleteAllRead(userId: string) {
    const result = await this.prisma.notification.deleteMany({
      where: { userId, read: true },
    });
    return { deleted: result.count };
  }
}
