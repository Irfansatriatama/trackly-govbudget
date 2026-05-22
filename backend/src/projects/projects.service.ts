import { randomBytes } from 'crypto';
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ProjectRole, type ProjectRole as ProjectRoleType } from '../common/prisma-enums';
import {
  buildListMeta,
  parseListPage,
  parseListPageSize,
} from '../common/list-pagination';
import { PrismaService } from '../prisma/prisma.service';
import { ActivityLogService } from '../common/services/activity-log.service';
import { NotificationService } from '../common/services/notification.service';
import { assertProjectAccess } from '../lib/project-access';
import { taskCountsByProjectId } from '../lib/project-task-counts';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import {
  AddProjectMemberDto,
  UpdateProjectMemberDto,
} from './dto/project-member.dto';
import { ProjectMemberAssignmentDto } from './dto/project-member-assignment.dto';

const cardSelect = {
  id: true,
  name: true,
  code: true,
  status: true,
  phase: true,
  priority: true,
  clientId: true,
  parentId: true,
  startDate: true,
  endDate: true,
  progress: true,
  coverColor: true,
  coverImageUrl: true,
  tags: true,
  createdAt: true,
} as const;

const PROJECT_ROLE_LABELS: Record<string, string> = {
  PM: 'Project Manager',
  DEVELOPER: 'Developer',
  VIEWER: 'Viewer',
  CLIENT: 'Client',
};

/** Simpan audit dalam bentuk { field: { before, after } } agar UI bisa menampilkan diff. */
function auditField(
  changes: Record<string, { before: unknown; after: unknown }>,
  key: string,
  before: unknown,
  after: unknown,
) {
  const norm = (v: unknown) => {
    if (v instanceof Date) return v.toISOString();
    if (v === undefined) return null;
    if (typeof v === 'object' && v !== null && 'toNumber' in v) {
      try {
        return Number((v as { toNumber: () => number }).toNumber());
      } catch {
        return v;
      }
    }
    return v;
  };
  const b = norm(before);
  const a = norm(after);
  if (JSON.stringify(b) === JSON.stringify(a)) return;
  changes[key] = { before: b, after: a };
}

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityLog: ActivityLogService,
    private readonly notifications: NotificationService,
  ) {}

  private actor(session: { id: string; name: string }) {
    return { id: session.id, name: session.name };
  }

  private async resolveActorAvatar(userId: string): Promise<string | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { image: true },
    });
    return user?.image ?? null;
  }

  private async resolveProjectNotificationContext(
    projectId: string,
    session: { id: string; name: string },
  ): Promise<{ actorAvatar: string | null; projectName: string | null }> {
    const [actorAvatar, project] = await Promise.all([
      this.resolveActorAvatar(session.id),
      this.prisma.project.findUnique({
        where: { id: projectId },
        select: { name: true },
      }),
    ]);
    return {
      actorAvatar,
      projectName: project?.name ?? null,
    };
  }

  private projectNotificationBase(
    session: { id: string; name: string },
    actorAvatar: string | null,
    projectId: string,
    projectName: string | null,
  ) {
    return {
      actorId: session.id,
      actorName: session.name,
      actorAvatar,
      entityType: 'project' as const,
      entityId: projectId,
      entityName: projectName,
      projectId,
      projectName,
    };
  }

  private projectRoleLabel(role: string): string {
    return PROJECT_ROLE_LABELS[role.toUpperCase()] ?? role;
  }

  /** Maps PATCH body date fields to Prisma: undefined = skip, null = clear, Date = set. */
  private coalescePatchDate(
    v: string | null | undefined,
  ): Date | null | undefined {
    if (v === undefined) return undefined;
    if (v === null) return null;
    const t = String(v).trim();
    if (!t) return null;
    const d = new Date(t);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  private defaultCreatorProjectRole(sessionRole: string): ProjectRoleType {
    return sessionRole === 'pm' ? ProjectRole.PM : ProjectRole.DEVELOPER;
  }

  private slugPrefixFromName(name: string): string {
    const cleaned = name
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '')
      .toUpperCase();
    if (!cleaned) return 'PRJ';
    return cleaned.slice(0, 6);
  }

  /** Kode unik untuk Project.code (huruf/angka, max 24). */
  private async uniqueProjectCodeInTx(
    tx: Prisma.TransactionClient,
    name: string,
  ): Promise<string> {
    const base = this.slugPrefixFromName(name);
    for (let attempt = 0; attempt < 40; attempt++) {
      const suffix =
        attempt === 0 ? '' : `-${randomBytes(2).toString('hex').toUpperCase()}`;
      const code = `${base}${suffix}`.slice(0, 24);
      const exists = await tx.project.findFirst({
        where: { code },
        select: { id: true },
      });
      if (!exists) return code;
    }
    return `P${randomBytes(4).toString('hex').toUpperCase()}`.slice(0, 20);
  }

  private buildMemberCreates(
    session: { id: string; role: string },
    assignments: ProjectMemberAssignmentDto[] | undefined,
  ): { userId: string; projectRole: ProjectRoleType }[] {
    const roleMap = new Map<string, ProjectRoleType>();
    for (const m of assignments ?? []) {
      roleMap.set(m.userId, m.projectRole);
    }
    if (!roleMap.has(session.id)) {
      roleMap.set(session.id, this.defaultCreatorProjectRole(session.role));
    }
    return [...roleMap.entries()].map(([userId, projectRole]) => ({
      userId,
      projectRole,
    }));
  }

  async list(userId: string, role: string) {
    const where =
      role === 'admin'
        ? { deletedAt: null }
        : {
            deletedAt: null,
            members: { some: { userId } },
          };
    const rows = await this.prisma.project.findMany({
      where,
      select: {
        ...cardSelect,
        description: true,
        budget: true,
        client: { select: { id: true, companyName: true, logo: true } },
        members: {
          take: 5,
          select: {
            user: {
              select: { id: true, name: true, image: true },
            },
          },
        },
      },
      orderBy: { name: 'asc' },
    });
    const ids = rows.map((r) => r.id);
    const stats = await taskCountsByProjectId(this.prisma, ids);
    return rows.map((r) => {
      const t = stats.get(r.id) ?? {
        pipelineTotal: 0,
        pipelineCompleted: 0,
        allTotal: 0,
        taskDone: 0,
        taskTotal: 0,
        statusBreakdown: {},
      };
      return {
        ...r,
        pipelineTotal: t.pipelineTotal,
        pipelineCompleted: t.pipelineCompleted,
        allTotal: t.allTotal,
        statusBreakdown: t.statusBreakdown,
        taskDone: t.taskDone,
        taskTotal: t.taskTotal,
      };
    });
  }

  async listPaged(
    userId: string,
    role: string,
    q: {
      page?: string;
      take?: string;
      search?: string;
      status?: string;
      phase?: string;
      clientId?: string;
    },
  ) {
    const page = parseListPage(q.page);
    const take = parseListPageSize(q.take);

    const accessible: Prisma.ProjectWhereInput =
      role === 'admin'
        ? { deletedAt: null }
        : { deletedAt: null, members: { some: { userId } } };

    const clauses: Prisma.ProjectWhereInput[] = [accessible];

    if (q.status?.trim()) {
      clauses.push({ status: q.status.trim() });
    }
    if (q.phase?.trim()) {
      clauses.push({ phase: q.phase.trim() });
    }
    if (q.clientId?.trim()) {
      clauses.push({ clientId: q.clientId.trim() });
    }
    const s = q.search?.trim();
    if (s) {
      clauses.push({
        OR: [
          { name: { contains: s, mode: 'insensitive' } },
          { code: { contains: s, mode: 'insensitive' } },
        ],
      });
    }

    const where: Prisma.ProjectWhereInput =
      clauses.length === 1 ? clauses[0]! : { AND: clauses };

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.project.count({ where }),
      this.prisma.project.findMany({
        where,
        select: {
          ...cardSelect,
          description: true,
          budget: true,
          client: { select: { id: true, companyName: true, logo: true } },
          members: {
            take: 5,
            select: {
              user: {
                select: { id: true, name: true, image: true },
              },
            },
          },
        },
        orderBy: { name: 'asc' },
        skip: (page - 1) * take,
        take,
      }),
    ]);
    const ids = rows.map((r) => r.id);
    const stats = await taskCountsByProjectId(this.prisma, ids);
    const data = rows.map((r) => {
      const t = stats.get(r.id) ?? {
        pipelineTotal: 0,
        pipelineCompleted: 0,
        allTotal: 0,
        taskDone: 0,
        taskTotal: 0,
        statusBreakdown: {},
      };
      return {
        ...r,
        pipelineTotal: t.pipelineTotal,
        pipelineCompleted: t.pipelineCompleted,
        allTotal: t.allTotal,
        statusBreakdown: t.statusBreakdown,
        taskDone: t.taskDone,
        taskTotal: t.taskTotal,
      };
    });
    return { data, meta: buildListMeta(total, page, take) };
  }

  async create(
    session: { id: string; name: string; role: string },
    dto: CreateProjectDto,
  ) {
    if (
      session.role === 'viewer' ||
      session.role === 'client' ||
      session.role === 'developer'
    ) {
      throw new ForbiddenException();
    }
    return this.prisma.$transaction(async (tx) => {
      const memberCreates = this.buildMemberCreates(
        session,
        session.role === 'admin' || session.role === 'pm'
          ? dto.members
          : undefined,
      );
      const code = await this.uniqueProjectCodeInTx(tx, dto.name);
      const p = await tx.project.create({
        data: {
          name: dto.name,
          code,
          description: dto.description,
          status: dto.status ?? 'active',
          phase: dto.phase,
          priority: dto.priority ?? 'medium',
          clientId: dto.clientId,
          parentId: dto.parentId,
          startDate: dto.startDate ? new Date(dto.startDate) : undefined,
          endDate: dto.endDate ? new Date(dto.endDate) : undefined,
          actualEndDate: dto.actualEndDate
            ? new Date(dto.actualEndDate)
            : undefined,
          budget: dto.budget,
          actualCost: dto.actualCost,
          tags: dto.tags ?? [],
          coverColor: dto.coverColor,
          coverImageUrl: dto.coverImageUrl?.trim() || undefined,
          createdById: session.id,
          members: {
            create: memberCreates,
          },
        },
        select: cardSelect,
      });
      await this.activityLog.log(tx, {
        projectId: p.id,
        entityType: 'project',
        entityId: p.id,
        entityName: p.name,
        action: 'created',
        actor: this.actor(session),
      });
      return p;
    });
  }

  async getById(userId: string, role: string, id: string) {
    await assertProjectAccess(this.prisma, userId, role, id);
    const p = await this.prisma.project.findFirst({
      where: { id, deletedAt: null },
      select: {
        ...cardSelect,
        description: true,
        actualEndDate: true,
        budget: true,
        actualCost: true,
        createdById: true,
        client: {
          select: {
            id: true,
            companyName: true,
            industry: true,
            website: true,
            address: true,
            contactPerson: true,
            contactEmail: true,
            contactPhone: true,
            logo: true,
          },
        },
        parent: { select: { id: true, name: true, code: true } },
        createdBy: { select: { id: true, name: true, image: true } },
        members: {
          take: 64,
          select: {
            projectRole: true,
            user: {
              select: { id: true, name: true, image: true, role: true },
            },
          },
        },
      },
    });
    if (!p) throw new NotFoundException();
    const counts =
      (await taskCountsByProjectId(this.prisma, [id])).get(id) ?? {
        pipelineTotal: 0,
        pipelineCompleted: 0,
        allTotal: 0,
        taskDone: 0,
        taskTotal: 0,
        statusBreakdown: {},
      };
    const maintenanceOpen = await this.prisma.maintenance.count({
      where: {
        projectId: id,
        status: { notIn: ['completed', 'canceled'] },
      },
    });
    return {
      ...p,
      pipelineTotal: counts.pipelineTotal,
      pipelineCompleted: counts.pipelineCompleted,
      allTotal: counts.allTotal,
      statusBreakdown: counts.statusBreakdown,
      taskDone: counts.taskDone,
      taskTotal: counts.taskTotal,
      maintenanceOpen,
    };
  }

  async update(
    session: { id: string; name: string; role: string },
    id: string,
    dto: UpdateProjectDto,
  ) {
    await assertProjectAccess(this.prisma, session.id, session.role, id);
    if (
      session.role === 'viewer' ||
      session.role === 'client' ||
      session.role === 'developer'
    ) {
      throw new ForbiddenException();
    }
    const prev = await this.prisma.project.findFirst({
      where: { id, deletedAt: null },
      select: {
        name: true,
        description: true,
        status: true,
        phase: true,
        priority: true,
        clientId: true,
        parentId: true,
        startDate: true,
        endDate: true,
        actualEndDate: true,
        budget: true,
        actualCost: true,
        tags: true,
        coverColor: true,
        coverImageUrl: true,
      },
    });
    if (!prev) throw new NotFoundException();
    if (dto.members !== undefined && session.role !== 'admin' && session.role !== 'pm') {
      throw new ForbiddenException();
    }
    const prevMemberCount =
      dto.members !== undefined
        ? await this.prisma.projectMember.count({ where: { projectId: id } })
        : 0;
    return this.prisma.$transaction(async (tx) => {
      const p = await tx.project.update({
        where: { id },
        data: {
          name: dto.name,
          description: dto.description,
          status: dto.status,
          phase: dto.phase,
          priority: dto.priority,
          clientId: dto.clientId,
          parentId: dto.parentId,
          startDate: this.coalescePatchDate(dto.startDate),
          endDate: this.coalescePatchDate(dto.endDate),
          actualEndDate: this.coalescePatchDate(dto.actualEndDate),
          budget: dto.budget,
          actualCost: dto.actualCost,
          tags: dto.tags,
          coverColor: dto.coverColor,
          coverImageUrl:
            dto.coverImageUrl === undefined
              ? undefined
              : dto.coverImageUrl?.trim() || null,
        },
        select: { ...cardSelect, description: true, actualEndDate: true, budget: true, actualCost: true },
      });
      if (dto.members !== undefined) {
        await tx.projectMember.deleteMany({ where: { projectId: id } });
        const rows = this.buildMemberCreates(session, dto.members);
        await tx.projectMember.createMany({
          data: rows.map((m) => ({
            projectId: id,
            userId: m.userId,
            projectRole: m.projectRole,
          })),
        });
      }
      const changedFields: Record<string, { before: unknown; after: unknown }> =
        {};
      auditField(changedFields, 'name', prev.name, p.name);
      auditField(changedFields, 'description', prev.description, p.description);
      auditField(changedFields, 'status', prev.status, p.status);
      auditField(changedFields, 'phase', prev.phase, p.phase);
      auditField(changedFields, 'priority', prev.priority, p.priority);
      auditField(changedFields, 'clientId', prev.clientId, p.clientId);
      auditField(changedFields, 'parentId', prev.parentId, p.parentId);
      auditField(changedFields, 'startDate', prev.startDate, p.startDate);
      auditField(changedFields, 'endDate', prev.endDate, p.endDate);
      auditField(
        changedFields,
        'actualEndDate',
        prev.actualEndDate,
        p.actualEndDate,
      );
      auditField(changedFields, 'budget', prev.budget, p.budget);
      auditField(changedFields, 'actualCost', prev.actualCost, p.actualCost);
      const prevTags = [...(prev.tags ?? [])].sort().join('|');
      const nextTags = [...(p.tags ?? [])].sort().join('|');
      if (prevTags !== nextTags) {
        changedFields.tags = { before: prev.tags ?? [], after: p.tags ?? [] };
      }
      auditField(changedFields, 'coverColor', prev.coverColor, p.coverColor);
      auditField(
        changedFields,
        'coverImageUrl',
        prev.coverImageUrl,
        p.coverImageUrl,
      );
      if (dto.members !== undefined) {
        auditField(
          changedFields,
          'teamMembers',
          prevMemberCount,
          dto.members.length,
        );
      }
      await this.activityLog.log(tx, {
        projectId: id,
        entityType: 'project',
        entityId: id,
        entityName: p.name,
        action: 'updated',
        actor: this.actor(session),
        changes:
          Object.keys(changedFields).length > 0
            ? (changedFields as unknown as Prisma.InputJsonValue)
            : undefined,
      });
      return p;
    });
  }

  async remove(session: { id: string; name: string; role: string }, id: string) {
    await assertProjectAccess(this.prisma, session.id, session.role, id);
    if (session.role !== 'admin' && session.role !== 'pm') {
      throw new ForbiddenException();
    }
    await this.prisma.project.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    return { ok: true };
  }

  /** Anggota proyek saja (bisa dipilih sebagai assignee task). */
  async listUsersForTaskAssignees(
    userId: string,
    role: string,
    projectId: string,
  ) {
    await assertProjectAccess(this.prisma, userId, role, projectId);
    const rows = await this.prisma.projectMember.findMany({
      where: { projectId, user: { deletedAt: null } },
      select: {
        user: {
          select: { id: true, name: true, image: true, role: true },
        },
      },
      orderBy: { user: { name: 'asc' } },
    });
    return rows.map((r) => r.user);
  }

  async listMembers(userId: string, role: string, projectId: string) {
    await assertProjectAccess(this.prisma, userId, role, projectId);
    return this.prisma.projectMember.findMany({
      where: { projectId },
      select: {
        projectRole: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            username: true,
            image: true,
            role: true,
          },
        },
      },
    });
  }

  async listMembersPaged(
    userId: string,
    role: string,
    projectId: string,
    q: { page?: string; take?: string },
  ) {
    await assertProjectAccess(this.prisma, userId, role, projectId);
    const page = parseListPage(q.page);
    const take = parseListPageSize(q.take);
    const where = { projectId };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.projectMember.count({ where }),
      this.prisma.projectMember.findMany({
        where,
        select: {
          projectRole: true,
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              username: true,
              image: true,
              role: true,
            },
          },
        },
        orderBy: { user: { name: 'asc' } },
        skip: (page - 1) * take,
        take,
      }),
    ]);
    return { data: rows, meta: buildListMeta(total, page, take) };
  }

  async addMember(
    session: { id: string; name: string; role: string },
    projectId: string,
    dto: AddProjectMemberDto,
  ) {
    await assertProjectAccess(this.prisma, session.id, session.role, projectId);
    if (session.role !== 'admin') {
      throw new ForbiddenException();
    }
    const member = await this.prisma.projectMember.create({
      data: {
        projectId,
        userId: dto.userId,
        projectRole: dto.projectRole,
      },
      select: {
        projectRole: true,
        user: {
          select: { id: true, name: true, email: true, image: true },
        },
      },
    });

    const { actorAvatar, projectName } =
      await this.resolveProjectNotificationContext(projectId, session);
    const notifBase = this.projectNotificationBase(
      session,
      actorAvatar,
      projectId,
      projectName,
    );
    await this.notifications.createMany(this.prisma, [
      {
        ...notifBase,
        userId: dto.userId,
        action: 'member_added',
        message: `${session.name} added you to project "${projectName ?? ''}"`,
      },
    ]);

    return member;
  }

  async updateMember(
    session: { id: string; name: string; role: string },
    projectId: string,
    userId: string,
    dto: UpdateProjectMemberDto,
  ) {
    await assertProjectAccess(this.prisma, session.id, session.role, projectId);
    if (session.role !== 'admin') {
      throw new ForbiddenException();
    }
    const existing = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId } },
      select: { projectRole: true },
    });
    if (!existing) {
      throw new NotFoundException();
    }

    const member = await this.prisma.projectMember.update({
      where: { projectId_userId: { projectId, userId } },
      data: { projectRole: dto.projectRole },
      select: {
        projectRole: true,
        user: { select: { id: true, name: true } },
      },
    });

    if (existing.projectRole !== dto.projectRole) {
      const { actorAvatar, projectName } =
        await this.resolveProjectNotificationContext(projectId, session);
      const notifBase = this.projectNotificationBase(
        session,
        actorAvatar,
        projectId,
        projectName,
      );
      const roleLabel = this.projectRoleLabel(dto.projectRole);
      await this.notifications.createMany(this.prisma, [
        {
          ...notifBase,
          userId,
          action: 'member_role_changed',
          message: `${session.name} changed your role in project "${projectName ?? ''}" to ${roleLabel}`,
        },
      ]);
    }

    return member;
  }

  async removeMember(
    session: { id: string; name: string; role: string },
    projectId: string,
    userId: string,
  ) {
    await assertProjectAccess(this.prisma, session.id, session.role, projectId);
    if (session.role !== 'admin') {
      throw new ForbiddenException();
    }

    const [project, existing] = await Promise.all([
      this.prisma.project.findUnique({
        where: { id: projectId },
        select: { name: true },
      }),
      this.prisma.projectMember.findUnique({
        where: { projectId_userId: { projectId, userId } },
        select: { userId: true },
      }),
    ]);
    if (!existing) {
      throw new NotFoundException();
    }

    const actorAvatar = await this.resolveActorAvatar(session.id);
    const projectName = project?.name ?? null;
    const notifBase = this.projectNotificationBase(
      session,
      actorAvatar,
      projectId,
      projectName,
    );
    await this.notifications.createMany(this.prisma, [
      {
        ...notifBase,
        userId,
        action: 'member_removed',
        message: `You have been removed from project "${projectName ?? ''}"`,
      },
    ]);

    await this.prisma.projectMember.delete({
      where: { projectId_userId: { projectId, userId } },
    });
    return { ok: true };
  }
}
