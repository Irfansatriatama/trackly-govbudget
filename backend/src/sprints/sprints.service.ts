import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { SprintStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ActivityLogService } from '../common/services/activity-log.service';
import { assertProjectAccess } from '../lib/project-access';
import { CreateSprintDto, UpdateSprintDto, CompleteSprintDto } from './dto/sprint.dto';

@Injectable()
export class SprintsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityLog: ActivityLogService,
  ) {}

  async list(userId: string, role: string, projectId: string) {
    await assertProjectAccess(this.prisma, userId, role, projectId);
    return this.prisma.sprint.findMany({
      where: { projectId, deletedAt: null },
      select: {
        id: true,
        name: true,
        goal: true,
        startDate: true,
        endDate: true,
        status: true,
        retroNotes: true,
        createdAt: true,
        _count: {
          select: { tasks: { where: { deletedAt: null } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async create(
    session: { id: string; name: string; role: string },
    dto: CreateSprintDto,
  ) {
    await assertProjectAccess(this.prisma, session.id, session.role, dto.projectId);
    if (
      session.role === 'viewer' ||
      session.role === 'client' ||
      session.role === 'developer'
    ) {
      throw new ForbiddenException();
    }
    return this.prisma.$transaction(async (tx) => {
      const s = await tx.sprint.create({
        data: {
          projectId: dto.projectId,
          name: dto.name,
          goal: dto.goal,
          startDate: dto.startDate ? new Date(dto.startDate) : undefined,
          endDate: dto.endDate ? new Date(dto.endDate) : undefined,
        },
      });
      await this.activityLog.log(tx, {
        projectId: dto.projectId,
        entityType: 'sprint',
        entityId: s.id,
        entityName: s.name,
        action: 'created',
        actor: { id: session.id, name: session.name },
      });
      return s;
    });
  }

  async getById(userId: string, role: string, id: string) {
    const s = await this.prisma.sprint.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, projectId: true, name: true, goal: true, status: true },
    });
    if (!s) throw new NotFoundException();
    await assertProjectAccess(this.prisma, userId, role, s.projectId);
    return this.prisma.sprint.findFirst({
      where: { id, deletedAt: null },
      include: {
        tasks: {
          where: { deletedAt: null },
          select: {
            id: true,
            title: true,
            status: true,
            storyPoints: true,
          },
        },
      },
    });
  }

  async update(
    session: { id: string; name: string; role: string },
    id: string,
    dto: UpdateSprintDto,
  ) {
    const s = await this.prisma.sprint.findFirst({
      where: { id, deletedAt: null },
      select: {
        projectId: true,
        name: true,
        goal: true,
        startDate: true,
        endDate: true,
        status: true,
      },
    });
    if (!s) throw new NotFoundException();
    await assertProjectAccess(this.prisma, session.id, session.role, s.projectId);
    if (session.role === 'viewer' || session.role === 'client') {
      throw new ForbiddenException();
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.sprint.update({
        where: { id },
        data: {
          name: dto.name,
          goal: dto.goal,
          startDate: dto.startDate ? new Date(dto.startDate) : dto.startDate,
          endDate: dto.endDate ? new Date(dto.endDate) : dto.endDate,
          status: dto.status,
          retroNotes: dto.retroNotes,
        },
      });
      const changedFields: Record<string, { before: unknown; after: unknown }> = {};
      if (dto.name !== undefined && dto.name !== s.name) changedFields.name = { before: s.name, after: dto.name };
      if (dto.goal !== undefined && dto.goal !== s.goal) changedFields.goal = { before: s.goal, after: dto.goal };
      if (dto.status !== undefined && dto.status !== s.status) changedFields.status = { before: s.status, after: dto.status };
      if (dto.startDate !== undefined) changedFields.startDate = { before: s.startDate, after: dto.startDate };
      if (dto.endDate !== undefined) changedFields.endDate = { before: s.endDate, after: dto.endDate };

      await this.activityLog.log(tx, {
        projectId: s.projectId,
        entityType: 'sprint',
        entityId: id,
        entityName: s.name,
        action: 'updated',
        actor: { id: session.id, name: session.name },
        changes: Object.keys(changedFields).length > 0
          ? (changedFields as unknown as import('@prisma/client').Prisma.InputJsonValue)
          : undefined,
      });
      return updated;
    });
  }

  async remove(session: { id: string; name: string; role: string }, id: string) {
    const s = await this.prisma.sprint.findFirst({
      where: { id, deletedAt: null },
      select: { projectId: true, name: true },
    });
    if (!s) throw new NotFoundException();
    await assertProjectAccess(this.prisma, session.id, session.role, s.projectId);
    if (session.role === 'viewer' || session.role === 'client') {
      throw new ForbiddenException();
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.task.updateMany({
        where: { sprintId: id, deletedAt: null },
        data: { sprintId: null },
      });
      await tx.sprint.update({
        where: { id },
        data: { deletedAt: new Date() },
      });
      await this.activityLog.log(tx, {
        projectId: s.projectId,
        entityType: 'sprint',
        entityId: id,
        entityName: s.name,
        action: 'deleted',
        actor: { id: session.id, name: session.name },
        metadata: { softDelete: true },
      });
    });
    return { ok: true };
  }

  async activate(session: { id: string; name: string; role: string }, id: string) {
    const s = await this.prisma.sprint.findFirst({
      where: { id, deletedAt: null },
      select: { projectId: true, name: true },
    });
    if (!s) throw new NotFoundException();
    await assertProjectAccess(this.prisma, session.id, session.role, s.projectId);
    if (session.role === 'viewer' || session.role === 'client') {
      throw new ForbiddenException();
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.sprint.updateMany({
        where: { projectId: s.projectId, status: SprintStatus.ACTIVE, deletedAt: null },
        data: { status: SprintStatus.PLANNING },
      });
      const active = await tx.sprint.update({
        where: { id },
        data: { status: SprintStatus.ACTIVE },
      });
      await this.activityLog.log(tx, {
        projectId: s.projectId,
        entityType: 'sprint',
        entityId: id,
        entityName: s.name,
        action: 'activated',
        actor: { id: session.id, name: session.name },
      });
      return active;
    });
  }

  async complete(
    session: { id: string; name: string; role: string },
    id: string,
    body: CompleteSprintDto,
  ) {
    const s = await this.prisma.sprint.findFirst({
      where: { id, deletedAt: null },
      select: { projectId: true, name: true },
    });
    if (!s) throw new NotFoundException();
    await assertProjectAccess(this.prisma, session.id, session.role, s.projectId);
    if (session.role === 'viewer' || session.role === 'client') {
      throw new ForbiddenException();
    }
    return this.prisma.$transaction(async (tx) => {
      const unfinished = await tx.task.findMany({
        where: {
          sprintId: id,
          deletedAt: null,
          status: { notIn: ['done', 'completed'] },
        },
        select: { id: true },
      });
      if (body.unfinishedTaskAction === 'backlog') {
        await tx.task.updateMany({
          where: { id: { in: unfinished.map((t) => t.id) } },
          data: { sprintId: null },
        });
      }
      const done = await tx.sprint.update({
        where: { id },
        data: { status: SprintStatus.COMPLETED },
      });
      await this.activityLog.log(tx, {
        projectId: s.projectId,
        entityType: 'sprint',
        entityId: id,
        entityName: s.name,
        action: 'completed',
        actor: { id: session.id, name: session.name },
        metadata: { unfinishedTaskAction: body.unfinishedTaskAction },
      });
      return done;
    });
  }
}
