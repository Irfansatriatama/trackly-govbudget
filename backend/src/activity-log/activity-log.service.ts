import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { assertProjectAccess } from '../lib/project-access';

@Injectable()
export class ActivityLogReadService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    userId: string,
    role: string,
    q: {
      projectId?: string;
      entityType?: string;
      /** Koma-separator, mis. `task,sprint` */
      entityTypes?: string;
      entityId?: string;
      action?: string;
      actorId?: string;
      search?: string;
      dateFrom?: string;
      dateTo?: string;
      page?: string;
      take?: string;
    },
  ) {
    const projectIdTrim = q.projectId?.trim() || '';
    if (projectIdTrim) {
      await assertProjectAccess(this.prisma, userId, role, projectIdTrim);
      if (role === 'viewer' || role === 'client') {
        throw new ForbiddenException();
      }
    } else if (role !== 'admin') {
      throw new ForbiddenException('projectId is required');
    }
    const p = Math.max(1, parseInt(q.page || '1', 10) || 1);
    const t = Math.min(100, Math.max(1, parseInt(q.take || '50', 10) || 50));
    const where: Record<string, unknown> = {};
    if (projectIdTrim) where.projectId = projectIdTrim;
    const typesCsv = q.entityTypes?.trim();
    if (typesCsv) {
      const parts = typesCsv
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (parts.length) where.entityType = { in: parts };
    } else if (q.entityType) {
      where.entityType = q.entityType;
    }
    if (q.entityId) where.entityId = q.entityId;
    if (q.action) where.action = q.action;
    if (q.actorId) where.actorId = q.actorId;
    if (q.search) where.entityName = { contains: q.search, mode: 'insensitive' };
    if (q.dateFrom || q.dateTo) {
      where.createdAt = {
        ...(q.dateFrom ? { gte: new Date(q.dateFrom) } : {}),
        ...(q.dateTo ? { lte: new Date(q.dateTo + 'T23:59:59Z') } : {}),
      };
    }
    const [total, data] = await this.prisma.$transaction([
      this.prisma.activityLog.count({ where }),
      this.prisma.activityLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (p - 1) * t,
        take: t,
        select: {
          id: true,
          projectId: true,
          entityType: true,
          entityId: true,
          entityName: true,
          action: true,
          actorId: true,
          actorName: true,
          changes: true,
          metadata: true,
          createdAt: true,
          actor: { select: { id: true, name: true, image: true } },
        },
      }),
    ]);
    return { data, meta: { total, page: p, take: t } };
  }
}
