import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  fmtDateDdMmYyyy,
  fmtDateTimeDdMmYyyy,
  pdfPlain,
  renderTablePdfWithPdfKit,
} from '../common/pdf-table-kit';
import { Prisma } from '@prisma/client';
import { ProjectRole } from '../common/prisma-enums';
import { formatTaskTypeLabel } from '../tasks/task-types';
import { PrismaService } from '../prisma/prisma.service';
import { assertProjectAccess } from '../lib/project-access';
import { taskCountsByProjectId } from '../lib/project-task-counts';
import {
  taskWhereDeveloperAssignedOnly,
  taskWhereDeveloperGanttInvolved,
} from '../lib/task-developer-scope';
import {
  KANBAN_COLUMN_DB_STATUSES,
  parseKanbanColumnKey,
  prismaWhereStatusMatchesKanbanColumn,
} from '../tasks/kanban-column';
import {
  buildDashboardMeta,
  dashboardSkipForPage,
  dashboardTakeForPage,
  parseDashboardLimit,
  parseDashboardPage,
} from '../common/dashboard-pagination';

const DONE_STATUSES = ['done', 'completed'] as const;
const CANCEL_STATUSES = ['cancelled', 'canceled'] as const;

/** Parking lot — excluded from team workload (Run-in Pipeline only). */
const PARKING_LOT_DB_STATUSES = [
  ...KANBAN_COLUMN_DB_STATUSES.on_hold,
  ...KANBAN_COLUMN_DB_STATUSES.cancelled,
];

function taskDistributionBucket(
  status: string,
):
  | 'backlog'
  | 'todo'
  | 'in_progress'
  | 'in_review'
  | 'awaiting_approval'
  | 'on_check'
  | 'need_revision'
  | 'done'
  | 'other' {
  const s = status.toLowerCase();
  if (s === 'done' || s === 'completed') return 'done';
  if (s === 'backlog') return 'backlog';
  if (s === 'todo') return 'todo';
  if (s === 'in_progress') return 'in_progress';
  if (s === 'awaiting_approval') return 'awaiting_approval';
  if (s === 'on_check') return 'on_check';
  if (s === 'need_revision') return 'need_revision';
  if (s === 'in_review' || s === 'review' || s === 'testing')
    return 'in_review';
  return 'other';
}

function eachDayInclusive(start: Date, end: Date, maxDays = 90): Date[] {
  const out: Date[] = [];
  const cur = new Date(start);
  cur.setUTCHours(0, 0, 0, 0);
  const lim = new Date(end);
  lim.setUTCHours(0, 0, 0, 0);
  while (cur <= lim && out.length < maxDays) {
    out.push(new Date(cur));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

const NON_TERMINAL_PROJECT_STATUSES = ['completed', 'cancelled', 'archived'] as const;

const PRIORITY_SORT_RANK: Record<string, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

const REMINDER_EXCLUDED_STATUSES = [
  ...KANBAN_COLUMN_DB_STATUSES.completed,
  ...KANBAN_COLUMN_DB_STATUSES.cancelled,
  ...KANBAN_COLUMN_DB_STATUSES.on_hold,
];

const insensitiveMode = Prisma.QueryMode.insensitive;

function parseQueryStringArray(raw?: string | string[]): string[] {
  if (!raw) return [];
  const arr = Array.isArray(raw) ? raw : [raw];
  return [
    ...new Set(
      arr
        .flatMap((s) => s.split(','))
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
}

function startOfLocalDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function addLocalDays(d: Date, days: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + days);
  return x;
}

/** Pecah WHERE task dashboard (harus menyertakan `deletedAt: null`). */
function taskDashboardScopeParts(where: Prisma.TaskWhereInput): {
  blocked: boolean;
  projectIds: string[];
} {
  if (!('AND' in where) || !Array.isArray(where.AND)) {
    return { blocked: false, projectIds: [] };
  }
  for (const part of where.AND) {
    if (!part || typeof part !== 'object' || !('projectId' in part)) continue;
    const pid = (part as { projectId: unknown }).projectId;
    if (pid === '__no_access__') return { blocked: true, projectIds: [] };
    if (typeof pid === 'string') return { blocked: false, projectIds: [pid] };
    if (
      pid &&
      typeof pid === 'object' &&
      'in' in pid &&
      Array.isArray((pid as { in: string[] }).in)
    ) {
      return { blocked: false, projectIds: (pid as { in: string[] }).in };
    }
  }
  return { blocked: false, projectIds: [] };
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Proyek "aktif" — bukan completed/cancelled/archived */
  private activeProjectWhere(): Prisma.ProjectWhereInput {
    return {
      status: { notIn: [...NON_TERMINAL_PROJECT_STATUSES] },
      deletedAt: null,
    };
  }

  /** Hanya admin: semua proyek aktif. Peran lain: proyek aktif yang user ikuti. */
  private projectWhereForDashboard(
    userId: string,
    role: string,
  ): Prisma.ProjectWhereInput {
    const active = this.activeProjectWhere();
    if (role === 'admin') {
      return active;
    }
    return {
      AND: [active, { members: { some: { userId } } }],
    };
  }

  private async accessibleProjectIds(
    userId: string,
    role: string,
  ): Promise<string[]> {
    const rows = await this.prisma.project.findMany({
      where: this.projectWhereForDashboard(userId, role),
      select: { id: true },
    });
    return rows.map((r) => r.id);
  }

  private async assertDashboardProjectRead(
    userId: string,
    role: string,
    projectId: string,
  ): Promise<void> {
    if (role === 'admin') return;
    await assertProjectAccess(this.prisma, userId, role, projectId);
  }

  /** KPI / widget dashboard developer: hanya task yang di-assign ke user (tanpa nest AND baru). */
  private mergeDeveloperAssignedReportsScope(
    role: string,
    userId: string,
    base: Prisma.TaskWhereInput,
  ): Prisma.TaskWhereInput {
    if (role.toLowerCase() !== 'developer') return base;
    const a = taskWhereDeveloperAssignedOnly(userId);
    if ('AND' in base && Array.isArray(base.AND)) {
      return { AND: [...base.AND, a] };
    }
    return { AND: [base, a] };
  }

  /** Gantt dashboard developer: assign / reporter / komentar — flatten AND untuk taskDashboardScopeParts. */
  private mergeDeveloperGanttDashboardScope(
    role: string,
    userId: string,
    base: Prisma.TaskWhereInput,
  ): Prisma.TaskWhereInput {
    if (role.toLowerCase() !== 'developer') return base;
    const g = taskWhereDeveloperGanttInvolved(userId);
    if ('AND' in base && Array.isArray(base.AND)) {
      return { AND: [...base.AND, g] };
    }
    return { AND: [base, g] };
  }

  /** Scope tasks to accessible project(s). `all` = semua proyek sesuai peran. */
  private async taskWhereForDashboardScope(
    userId: string,
    role: string,
    projectIdParam?: string,
  ): Promise<Prisma.TaskWhereInput> {
    const activeTask: Prisma.TaskWhereInput = { deletedAt: null };
    const all = !projectIdParam || projectIdParam === 'all';
    if (!all) {
      await this.assertDashboardProjectRead(userId, role, projectIdParam);
      return { AND: [{ projectId: projectIdParam }, activeTask] };
    }
    const ids = await this.accessibleProjectIds(userId, role);
    if (ids.length === 0) {
      return { AND: [{ projectId: '__no_access__' }, activeTask] };
    }
    return { AND: [{ projectId: { in: ids } }, activeTask] };
  }

  async dashboardTaskDistribution(
    userId: string,
    role: string,
    projectIdParam?: string,
  ) {
    const base = this.mergeDeveloperAssignedReportsScope(
      role,
      userId,
      await this.taskWhereForDashboardScope(userId, role, projectIdParam),
    );
    const rows = await this.prisma.task.groupBy({
      by: ['status'],
      where: base,
      _count: { id: true },
    });
    const buckets = {
      backlog: 0,
      todo: 0,
      in_progress: 0,
      awaiting_approval: 0,
      on_check: 0,
      need_revision: 0,
      in_review: 0,
      done: 0,
      other: 0,
    };
    for (const r of rows) {
      const b = taskDistributionBucket(r.status);
      buckets[b] += r._count.id;
    }
    const order: {
      key: keyof typeof buckets;
      label: string;
    }[] = [
      { key: 'backlog', label: 'Backlog' },
      { key: 'todo', label: 'To Do' },
      { key: 'in_progress', label: 'In Progress' },
      { key: 'awaiting_approval', label: 'Awaiting Approval' },
      { key: 'on_check', label: 'On Check' },
      { key: 'need_revision', label: 'Need Revision' },
      { key: 'in_review', label: 'In Review' },
      { key: 'done', label: 'Done' },
    ];
    const list = order.map((o) => ({
      key: o.key,
      label: o.label,
      count: buckets[o.key],
    }));
    if (buckets.other > 0) {
      list.push({ key: 'other', label: 'Other', count: buckets.other });
    }
    const total = list.reduce((s, x) => s + x.count, 0);
    return { buckets: list, total };
  }

  async dashboardProgressOverview(
    userId: string,
    role: string,
    projectIdParam?: string,
  ) {
    const base = this.mergeDeveloperAssignedReportsScope(
      role,
      userId,
      await this.taskWhereForDashboardScope(userId, role, projectIdParam),
    );
    const tasks = await this.prisma.task.findMany({
      where: base,
      select: { status: true, priority: true, dueDate: true },
    });
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let completed = 0;
    let inProgress = 0;
    let overdue = 0;
    const priMap: Record<string, number> = {
      critical: 0,
      high: 0,
      medium: 0,
      low: 0,
    };
    for (const t of tasks) {
      const s = t.status.toLowerCase();
      const isDone = s === 'done' || s === 'completed';
      const isCancel = s === 'cancelled' || s === 'canceled';
      if (isDone) {
        completed += 1;
        continue;
      }
      if (isCancel) continue;
      inProgress += 1;
      const p = (t.priority || 'medium').toLowerCase();
      if (p in priMap) priMap[p] += 1;
      else priMap.medium += 1;
      if (t.dueDate) {
        const d = new Date(t.dueDate);
        d.setHours(0, 0, 0, 0);
        if (d < today) overdue += 1;
      }
    }
    const total = tasks.length;
    const completionPercent =
      total > 0 ? Math.round((completed / total) * 100) : 0;
    const byPriority = (
      ['critical', 'high', 'medium', 'low'] as const
    ).map((priority) => ({
      priority,
      count: priMap[priority] ?? 0,
    }));
    return {
      total,
      completed,
      inProgress,
      overdue,
      completionPercent,
      byPriority,
    };
  }

  async dashboardUpcomingDeadlines(
    userId: string,
    role: string,
    projectIdParam?: string,
    pageParam?: string,
    limitParam?: string,
  ) {
    const page = parseDashboardPage(pageParam);
    const take = parseDashboardLimit(
      limitParam,
      dashboardTakeForPage(page),
    );
    const skip = dashboardSkipForPage(page);
    const base = this.mergeDeveloperAssignedReportsScope(
      role,
      userId,
      await this.taskWhereForDashboardScope(userId, role, projectIdParam),
    );
    const where = {
      ...base,
      dueDate: { not: null },
      status: { notIn: [...DONE_STATUSES, ...CANCEL_STATUSES] },
    };
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const [total, tasks] = await this.prisma.$transaction([
      this.prisma.task.count({ where }),
      this.prisma.task.findMany({
        where,
        select: {
          id: true,
          title: true,
          dueDate: true,
          project: { select: { id: true, name: true } },
        },
        orderBy: { dueDate: 'asc' },
        skip,
        take,
      }),
    ]);
    const items = tasks.map((t) => {
      const due = t.dueDate ? new Date(t.dueDate) : null;
      let overdueDays: number | null = null;
      if (due) {
        due.setHours(0, 0, 0, 0);
        if (due < today) {
          overdueDays = Math.ceil(
            (today.getTime() - due.getTime()) / (24 * 60 * 60 * 1000),
          );
        }
      }
      return {
        id: t.id,
        title: t.title,
        dueDate: t.dueDate,
        projectId: t.project.id,
        projectName: t.project.name,
        overdueDays,
      };
    });
    return {
      items,
      meta: buildDashboardMeta(total, page, items.length),
    };
  }

  async dashboardMyTasks(
    userId: string,
    role: string,
    pageParam?: string,
    limitParam?: string,
  ) {
    const page = parseDashboardPage(pageParam);
    const take = parseDashboardLimit(
      limitParam,
      dashboardTakeForPage(page),
    );
    const skip = dashboardSkipForPage(page);
    const projectFilter = this.projectWhereForDashboard(userId, role);
    const notDone = { notIn: [...DONE_STATUSES, ...CANCEL_STATUSES] };
    const where = {
      project: projectFilter,
      deletedAt: null,
      status: notDone,
      assignees: { some: { userId } },
    } satisfies Prisma.TaskWhereInput;

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.task.count({ where }),
      this.prisma.task.findMany({
        where,
        select: {
          id: true,
          title: true,
          status: true,
          priority: true,
          dueDate: true,
          project: { select: { id: true, name: true } },
        },
        orderBy: [{ dueDate: 'asc' }, { title: 'asc' }],
        skip,
        take,
      }),
    ]);

    return {
      items: rows,
      meta: buildDashboardMeta(total, page, rows.length),
    };
  }

  async dashboardRecentProjects(
    userId: string,
    role: string,
    pageParam?: string,
    limitParam?: string,
  ) {
    const page = parseDashboardPage(pageParam);
    const take = parseDashboardLimit(
      limitParam,
      dashboardTakeForPage(page),
    );
    const skip = dashboardSkipForPage(page);
    const projectFilter = this.projectWhereForDashboard(userId, role);

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.project.count({ where: projectFilter }),
      this.prisma.project.findMany({
        where: projectFilter,
        select: {
          id: true,
          name: true,
          status: true,
          progress: true,
          coverColor: true,
        },
        orderBy: { updatedAt: 'desc' },
        skip,
        take,
      }),
    ]);

    const ids = rows.map((p) => p.id);
    const recentStats = await taskCountsByProjectId(this.prisma, ids);
    const items = rows.map((p) => {
      const t = recentStats.get(p.id) ?? { taskDone: 0, taskTotal: 0 };
      return { ...p, taskDone: t.taskDone, taskTotal: t.taskTotal };
    });

    return {
      items,
      meta: buildDashboardMeta(total, page, items.length),
    };
  }

  /** Gantt dashboard (satu proyek): task paginated + sprint meta di halaman pertama. */
  async dashboardGantt(
    userId: string,
    role: string,
    projectId: string,
    assigneeIdParam?: string,
    pageParam?: string,
    limitParam?: string,
  ) {
    await this.assertDashboardProjectRead(userId, role, projectId);
    const page = parseDashboardPage(pageParam);
    const take = parseDashboardLimit(
      limitParam,
      dashboardTakeForPage(page),
    );
    const skip = dashboardSkipForPage(page);

    /** Hanya task aktif (backlog → need revision); exclude completed, on hold, cancelled. */
    let base: Prisma.TaskWhereInput = {
      AND: [
        { projectId },
        { deletedAt: null },
        {
          status: {
            notIn: REMINDER_EXCLUDED_STATUSES,
            mode: insensitiveMode,
          },
        },
      ],
    };
    const r = role.toLowerCase();
    if (r === 'developer') {
      base = this.mergeDeveloperGanttDashboardScope(role, userId, base);
    } else if (assigneeIdParam && assigneeIdParam !== 'all') {
      base = {
        AND: [
          ...(Array.isArray(base.AND) ? base.AND : [base]),
          { assignees: { some: { userId: assigneeIdParam } } },
        ],
      };
    }

    const [total, tasks] = await this.prisma.$transaction([
      this.prisma.task.count({ where: base }),
      this.prisma.task.findMany({
        where: base,
        select: {
          id: true,
          title: true,
          status: true,
          startDate: true,
          dueDate: true,
          createdAt: true,
          sprintId: true,
          dependsOn: {
            where: { deletedAt: null },
            select: { dependsOnId: true },
          },
          project: { select: { id: true, name: true, code: true } },
          sprint: { select: { id: true, name: true } },
        },
        orderBy: [{ dueDate: 'asc' }, { title: 'asc' }],
        skip,
        take,
      }),
    ]);

    const sprintRows =
      page === 1
        ? await this.prisma.sprint.findMany({
            where: { projectId, deletedAt: null },
            select: { id: true, name: true },
            orderBy: [{ startDate: 'desc' }, { name: 'asc' }],
          })
        : [];

    return {
      items: tasks,
      sprints: sprintRows,
      meta: buildDashboardMeta(total, page, tasks.length),
    };
  }

  async progress(userId: string, role: string, projectId: string) {
    await assertProjectAccess(this.prisma, userId, role, projectId);
    if (role !== 'admin' && role !== 'pm') throw new ForbiddenException();
    const [byStatus, byPriority] = await this.prisma.$transaction([
      this.prisma.task.groupBy({
        by: ['status'],
        where: { projectId, deletedAt: null },
        _count: { id: true },
        orderBy: { status: 'asc' },
      }),
      this.prisma.task.groupBy({
        by: ['priority'],
        where: { projectId, deletedAt: null },
        _count: { id: true },
        orderBy: { priority: 'asc' },
      }),
    ]);
    const allTotal = byStatus.reduce((sum, row) => {
      const c = row._count as { id?: number };
      return sum + (c?.id ?? 0);
    }, 0);
    return { byStatus, byPriority, allTotal };
  }

  async workload(userId: string, role: string, projectId: string) {
    await assertProjectAccess(this.prisma, userId, role, projectId);
    if (role !== 'admin' && role !== 'pm') throw new ForbiddenException();
    const rows = await this.prisma.taskAssignee.groupBy({
      by: ['userId'],
      where: { task: { projectId, deletedAt: null } },
      _count: { taskId: true },
    });
    const users = await this.prisma.user.findMany({
      where: { id: { in: rows.map((r) => r.userId) } },
      select: { id: true, name: true },
    });
    const umap = Object.fromEntries(users.map((u) => [u.id, u.name]));
    return rows.map((r) => ({
      userId: r.userId,
      name: umap[r.userId],
      tasks: r._count.taskId,
    }));
  }

  async burndown(userId: string, role: string, projectId: string, sprintId: string) {
    await assertProjectAccess(this.prisma, userId, role, projectId);
    if (role !== 'admin' && role !== 'pm') throw new ForbiddenException();
    const sprint = await this.prisma.sprint.findFirst({
      where: { id: sprintId, projectId, deletedAt: null },
      select: {
        id: true,
        name: true,
        startDate: true,
        endDate: true,
        createdAt: true,
      },
    });
    if (!sprint) throw new NotFoundException();
    const tasks = await this.prisma.task.findMany({
      where: { projectId, sprintId, deletedAt: null },
      select: {
        id: true,
        status: true,
        storyPoints: true,
        completedAt: true,
        updatedAt: true,
      },
    });
    let start = sprint.startDate
      ? new Date(sprint.startDate)
      : new Date(sprint.createdAt);
    let end = sprint.endDate ? new Date(sprint.endDate) : new Date();
    if (start > end) {
      const t = start;
      start = end;
      end = t;
    }
    const days = eachDayInclusive(start, end);
    const numDays = Math.max(1, days.length);
    const points = (t: { storyPoints: number | null }) => t.storyPoints ?? 1;
    const totalPoints = tasks.reduce((s, t) => s + points(t), 0);

    function remainingOnDay(day: Date): number {
      const dayStr = day.toISOString().slice(0, 10);
      return tasks.reduce((sum, t) => {
        if (['done', 'completed'].includes(t.status)) {
          const when = t.completedAt ?? t.updatedAt;
          if (when && when.toISOString().slice(0, 10) <= dayStr) {
            return sum;
          }
        }
        return sum + points(t);
      }, 0);
    }

    const series = days.map((d, i) => ({
      date: d.toISOString().slice(0, 10),
      ideal: Math.round((totalPoints * (numDays - i - 1)) / numDays),
      remaining: remainingOnDay(d),
    }));

    return {
      sprint: {
        id: sprint.id,
        name: sprint.name,
        startDate: sprint.startDate,
        endDate: sprint.endDate,
      },
      totalPoints,
      series,
    };
  }

  async maintenanceSummary(
    userId: string,
    role: string,
    projectId: string,
    from?: string,
    to?: string,
  ) {
    await assertProjectAccess(this.prisma, userId, role, projectId);
    if (role !== 'admin' && role !== 'pm') throw new ForbiddenException();
    const where: Record<string, unknown> = { projectId };
    if (from || to) {
      where.createdAt = {};
      if (from) (where.createdAt as Record<string, Date>).gte = new Date(from);
      if (to) (where.createdAt as Record<string, Date>).lte = new Date(to);
    }
    const [byStatus, byType] = await this.prisma.$transaction([
      this.prisma.maintenance.groupBy({
        by: ['status'],
        where,
        _count: { id: true },
        orderBy: { status: 'asc' },
      }),
      this.prisma.maintenance.groupBy({
        by: ['type'],
        where,
        _count: { id: true },
        orderBy: { type: 'asc' },
      }),
    ]);
    return { byStatus, byType };
  }

  async assetsReport(userId: string, role: string, projectId: string) {
    await assertProjectAccess(this.prisma, userId, role, projectId);
    if (role !== 'admin' && role !== 'pm') throw new ForbiddenException();
    return this.prisma.asset.findMany({
      where: {
        deletedAt: null,
        OR: [{ projectId }, { projectId: null }],
      },
      select: {
        id: true,
        name: true,
        category: true,
        status: true,
        serialNumber: true,
        projectId: true,
        purchaseDate: true,
        purchasePrice: true,
        assignedTo: true,
        warrantyExpiry: true,
      },
      orderBy: { name: 'asc' },
    });
  }

  /**
   * Kartu KPI dashboard — isi mengikuti peran; bagian bawah dashboard memakai data yang sama seperti sebelumnya.
   */
  private async dashboardKpiCards(
    userId: string,
    role: string,
  ): Promise<{ id: string; label: string; value: number; sub: string }[]> {
    const r = role.toLowerCase();
    const projectFilter = this.projectWhereForDashboard(userId, role);
    const ids = await this.accessibleProjectIds(userId, role);
    const noAccess = ids.length === 0;
    const taskInScope: Prisma.TaskWhereInput = noAccess
      ? { AND: [{ projectId: '__no_access__' }, { deletedAt: null }] }
      : { AND: [{ projectId: { in: ids } }, { deletedAt: null }] };
    const notDone = { notIn: [...DONE_STATUSES, ...CANCEL_STATUSES] };

    if (r === 'admin') {
      const [projects, clients, users, totalTasks] = await this.prisma.$transaction([
        this.prisma.project.count({ where: projectFilter }),
        this.prisma.client.count({
          where: { projects: { some: projectFilter } },
        }),
        this.prisma.user.count({ where: { status: 'active' } }),
        this.prisma.task.count({ where: taskInScope }),
      ]);
      return [
        {
          id: 'total_projects',
          label: 'Total proyek',
          value: projects,
          sub: 'Proyek operasional (bukan selesai / batal / arsip)',
        },
        {
          id: 'total_clients',
          label: 'Total klien',
          value: clients,
          sub: 'Klien dengan proyek di cakupan ini',
        },
        {
          id: 'total_users',
          label: 'Total pengguna',
          value: users,
          sub: 'Pengguna aktif di workspace',
        },
        {
          id: 'total_tasks',
          label: 'Total task',
          value: totalTasks,
          sub: 'Semua task pada proyek di cakupan',
        },
      ];
    }

    if (r === 'pm') {
      const [projects, clients, teamRows, totalTasks] = await this.prisma.$transaction([
        this.prisma.project.count({ where: projectFilter }),
        this.prisma.client.count({
          where: { projects: { some: projectFilter } },
        }),
        this.prisma.projectMember.findMany({
          where: {
            projectId: { in: noAccess ? [] : ids },
            projectRole: { in: [ProjectRole.PM, ProjectRole.DEVELOPER] },
          },
          distinct: ['userId'],
          select: { userId: true },
        }),
        this.prisma.task.count({ where: taskInScope }),
      ]);
      return [
        {
          id: 'total_projects',
          label: 'Total proyek',
          value: projects,
          sub: 'Proyek operasional',
        },
        {
          id: 'total_clients',
          label: 'Total klien',
          value: clients,
          sub: 'Klien dengan proyek di cakupan',
        },
        {
          id: 'team_pm_dev',
          label: 'Anggota tim (PM & dev)',
          value: teamRows.length,
          sub: 'Unik per pengguna di proyek yang Anda akses',
        },
        {
          id: 'total_tasks',
          label: 'Total task',
          value: totalTasks,
          sub: 'Semua task pada proyek di cakupan',
        },
      ];
    }

    if (r === 'client' || r === 'viewer') {
      const memberScope: Prisma.ProjectWhereInput = {
        members: { some: { userId } },
        deletedAt: null,
      };
      const [totalProjects, activeProjects, memberProjectRows, totalTasks, inProgress] =
        await this.prisma.$transaction([
          this.prisma.project.count({ where: memberScope }),
          this.prisma.project.count({
            where: { AND: [memberScope, this.activeProjectWhere()] },
          }),
          this.prisma.project.findMany({
            where: memberScope,
            select: { id: true },
          }),
          this.prisma.task.count({ where: taskInScope }),
          this.prisma.task.count({
            where: {
              ...taskInScope,
              status: 'in_progress',
            },
          }),
        ]);
      const memberIds = memberProjectRows.map((p) => p.id);
      let clientMembers = 0;
      if (memberIds.length > 0) {
        const rows = await this.prisma.projectMember.findMany({
          where: {
            projectId: { in: memberIds },
            projectRole: ProjectRole.CLIENT,
          },
          distinct: ['userId'],
          select: { userId: true },
        });
        clientMembers = rows.length;
      }
      return [
        {
          id: 'total_projects',
          label: 'Total proyek',
          value: totalProjects,
          sub: 'Proyek yang Anda ikuti (semua status)',
        },
        {
          id: 'active_projects',
          label: 'Proyek aktif',
          value: activeProjects,
          sub: 'Belum selesai / batal / arsip',
        },
        {
          id: 'client_members',
          label: 'Client member',
          value: clientMembers,
          sub: 'Pengguna berperan klien di proyek Anda',
        },
        {
          id: 'total_tasks',
          label: 'Total task',
          value: totalTasks,
          sub: 'Pada proyek aktif yang Anda ikuti',
        },
        {
          id: 'tasks_in_progress',
          label: 'Task in progress',
          value: inProgress,
          sub: 'Sedang dikerjakan',
        },
      ];
    }

    if (role.toLowerCase() !== 'developer') {
      const [totalTasks, openTasks, needRevision, completed] =
        await this.prisma.$transaction([
          this.prisma.task.count({ where: taskInScope }),
          this.prisma.task.count({
            where: { ...taskInScope, status: notDone },
          }),
          this.prisma.task.count({
            where: { ...taskInScope, status: 'need_revision' },
          }),
          this.prisma.task.count({
            where: {
              ...taskInScope,
              status: { in: [...DONE_STATUSES] },
            },
          }),
        ]);
      return [
        {
          id: 'total_tasks',
          label: 'Total task',
          value: totalTasks,
          sub: 'Pada proyek aktif yang Anda akses',
        },
        {
          id: 'open_tasks',
          label: 'Task terbuka',
          value: openTasks,
          sub: 'Belum selesai atau dibatalkan',
        },
        {
          id: 'need_revision',
          label: 'Task need revision',
          value: needRevision,
          sub: 'Perlu perbaikan',
        },
        {
          id: 'completed_tasks',
          label: 'Task completed',
          value: completed,
          sub: 'Selesai',
        },
      ];
    }

    const devAssigned: Prisma.TaskWhereInput = {
      AND: [taskInScope, taskWhereDeveloperAssignedOnly(userId)],
    };
    const devTotalWhere: Prisma.TaskWhereInput = {
      AND: [
        taskInScope,
        taskWhereDeveloperAssignedOnly(userId),
        { status: { notIn: [...CANCEL_STATUSES] } },
      ],
    };
    const [totalTasks, openTasks, inProgress, needRevision, completed] =
      await this.prisma.$transaction([
        this.prisma.task.count({ where: devTotalWhere }),
        this.prisma.task.count({
          where: { AND: [devAssigned, { status: notDone }] },
        }),
        this.prisma.task.count({
          where: {
            AND: [devAssigned, { status: 'in_progress' }],
          },
        }),
        this.prisma.task.count({
          where: {
            AND: [devAssigned, { status: 'need_revision' }],
          },
        }),
        this.prisma.task.count({
          where: {
            AND: [
              devAssigned,
              { status: { in: [...DONE_STATUSES] } },
            ],
          },
        }),
      ]);
    return [
      {
        id: 'total_tasks',
        label: 'Total task',
        value: totalTasks,
        sub: 'Task yang di-assign ke Anda (tanpa dibatalkan)',
      },
      {
        id: 'open_tasks',
        label: 'Task terbuka',
        value: openTasks,
        sub: 'Di-assign ke Anda, belum selesai',
      },
      {
        id: 'tasks_in_progress',
        label: 'Task in progress',
        value: inProgress,
        sub: 'Di-assign ke Anda, sedang dikerjakan',
      },
      {
        id: 'need_revision',
        label: 'Task need revision',
        value: needRevision,
        sub: 'Perlu perbaikan',
      },
      {
        id: 'completed_tasks',
        label: 'Task completed',
        value: completed,
        sub: 'Selesai',
      },
    ];
  }

  async dashboard(userId: string, role: string) {
    const r = role.toLowerCase();
    const projectFilter = this.projectWhereForDashboard(userId, role);
    const notDone = { notIn: [...DONE_STATUSES, ...CANCEL_STATUSES] };

    const openTaskWhere = {
      status: notDone,
      project: projectFilter,
      deletedAt: null,
      ...(r === 'developer' ? { assignees: { some: { userId } } } : {}),
    } satisfies Prisma.TaskWhereInput;

    /** Run-in pipeline only: excludes On Hold / Cancelled; includes Completed. */
    const workloadTaskWhere = {
      status: { notIn: PARKING_LOT_DB_STATUSES },
      project: projectFilter,
      deletedAt: null,
      ...(r === 'developer' ? { assignees: { some: { userId } } } : {}),
    } satisfies Prisma.TaskWhereInput;

    const [
      projectCount,
      clientCount,
      userCount,
      openTasksCount,
      accessibleProjects,
      assigneeRows,
    ] = await this.prisma.$transaction([
      this.prisma.project.count({ where: projectFilter }),
      this.prisma.client.count({
        where: { projects: { some: projectFilter } },
      }),
      this.prisma.user.count({ where: { status: 'active' } }),
      this.prisma.task.count({ where: openTaskWhere }),
      this.prisma.project.findMany({
        where: projectFilter,
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.taskAssignee.findMany({
        where: {
          task: {
            ...workloadTaskWhere,
          },
        },
        select: {
          userId: true,
          task: { select: { status: true } },
        },
      }),
    ]);

    const wlCount = new Map<string, number>();
    const wlCompleted = new Map<string, number>();
    const doneStatusSet = new Set<string>(DONE_STATUSES);
    for (const row of assigneeRows) {
      wlCount.set(row.userId, (wlCount.get(row.userId) ?? 0) + 1);
      const status = (row.task.status ?? '').toLowerCase();
      if (doneStatusSet.has(status)) {
        wlCompleted.set(row.userId, (wlCompleted.get(row.userId) ?? 0) + 1);
      }
    }
    const teamWorkloadRows = [...wlCount.entries()].map(([uid, n]) => ({
      userId: uid,
      n,
      completed: wlCompleted.get(uid) ?? 0,
    }));

    const wlIds = teamWorkloadRows.map((r) => r.userId);
    const wlUsers =
      wlIds.length > 0
        ? await this.prisma.user.findMany({
            where: { id: { in: wlIds } },
            select: { id: true, name: true, image: true },
          })
        : [];
    const wlMap = Object.fromEntries(wlUsers.map((u) => [u.id, u]));
    const teamWorkload = teamWorkloadRows
      .map((r) => ({
        userId: r.userId,
        name: wlMap[r.userId]?.name ?? '—',
        image: wlMap[r.userId]?.image ?? null,
        taskCount: r.n,
        completedCount: r.completed,
      }))
      .sort((a, b) => b.taskCount - a.taskCount)
      .slice(0, 12);

    const kpiCards = await this.dashboardKpiCards(userId, role);

    return {
      stats: {
        projects: projectCount,
        clients: clientCount,
        users: userCount,
        openTasks: openTasksCount,
      },
      kpiCards,
      accessibleProjects,
      recentProjects: [],
      teamWorkload,
      myTasks: [],
    };
  }

  /** Gantt dashboard: task + sprint meta untuk filter (multi-proyek). */
  async dashboardGanttBundle(
    userId: string,
    role: string,
    projectIdParam?: string,
  ) {
    const baseRaw = await this.taskWhereForDashboardScope(
      userId,
      role,
      projectIdParam,
    );
    const base = this.mergeDeveloperGanttDashboardScope(
      role,
      userId,
      {
        AND: [
          ...(Array.isArray(baseRaw.AND) ? baseRaw.AND : [baseRaw]),
          {
            status: {
              notIn: REMINDER_EXCLUDED_STATUSES,
              mode: insensitiveMode,
            },
          },
        ],
      },
    );
    const { blocked, projectIds: scopeProjectIds } = taskDashboardScopeParts(base);
    if (blocked) {
      return {
        tasks: [],
        sprints: [] as {
          id: string;
          name: string;
          status: string;
          projectId: string;
          label: string;
        }[],
      };
    }

    const projectIds =
      scopeProjectIds.length > 0
        ? [...scopeProjectIds]
        : ([] as string[]);

    const sprintProjectFilter =
      projectIds.length > 0 ? projectIds : ['__no_sprint_match__'];

    const [tasks, sprintRows] = await this.prisma.$transaction([
      this.prisma.task.findMany({
        where: base,
        select: {
          id: true,
          title: true,
          status: true,
          startDate: true,
          dueDate: true,
          createdAt: true,
          sprintId: true,
          dependsOn: {
            where: { deletedAt: null },
            select: { dependsOnId: true },
          },
          project: { select: { id: true, name: true, code: true } },
          sprint: { select: { id: true, name: true } },
        },
        orderBy: [{ dueDate: 'asc' }, { title: 'asc' }],
        take: 2000,
      }),
      this.prisma.sprint.findMany({
        where: { projectId: { in: sprintProjectFilter }, deletedAt: null },
        select: {
          id: true,
          name: true,
          status: true,
          projectId: true,
          project: { select: { name: true } },
        },
        orderBy: [{ startDate: 'desc' }, { name: 'asc' }],
        take: 500,
      }),
    ]);

    return {
      tasks,
      sprints: sprintRows.map((s) => ({
        id: s.id,
        name: s.name,
        status: s.status,
        projectId: s.projectId,
        label: `${s.project.name} — ${s.name}`,
      })),
    };
  }

  /** PDF daftar task (admin/PM): kolom lengkap — dirender dengan PDFKit (tanpa Chromium/Puppeteer). */
  async tasksTablePdf(
    userId: string,
    role: string,
    projectId: string,
    filters: { status?: string; priority?: string; search?: string },
  ): Promise<Buffer> {
    await assertProjectAccess(this.prisma, userId, role, projectId);
    if (role !== 'admin' && role !== 'pm') throw new ForbiddenException();

    /** Baris utama: tidak memuat task yang sudah soft-delete. */
    const where: Prisma.TaskWhereInput = {
      projectId,
      deletedAt: null,
    };
    if (filters.status && filters.status !== '__all__') {
      where.status = filters.status;
    }
    if (filters.priority && filters.priority !== '__all__') {
      where.priority = filters.priority;
    }
    if (filters.search?.trim()) {
      where.title = {
        contains: filters.search.trim(),
        mode: 'insensitive',
      };
    }

    const rows = await this.prisma.task.findMany({
      where,
      select: {
        taskNumber: true,
        title: true,
        description: true,
        status: true,
        priority: true,
        type: true,
        startDate: true,
        dueDate: true,
        pmReporterId: true,
        clientUserId: true,
        project: { select: { code: true, name: true } },
        references: {
          where: { reference: { deletedAt: null } },
          orderBy: { createdAt: 'asc' },
          select: {
            reference: {
              select: {
                taskNumber: true,
                title: true,
                project: { select: { code: true } },
              },
            },
          },
        },
        assignees: {
          select: { user: { select: { name: true } } },
        },
        sprint: {
          where: { deletedAt: null },
          select: { name: true },
        },
      },
      /** Urutan ekspor PDF: task paling awal masuk → paling akhir (`createdAt` asc). */
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 2000,
    });

    const userIds = [
      ...new Set(
        rows
          .flatMap((r) => [r.pmReporterId, r.clientUserId])
          .filter((x): x is string => Boolean(x)),
      ),
    ];
    const users =
      userIds.length > 0
        ? await this.prisma.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, name: true },
          })
        : [];
    const userMap = new Map(users.map((u) => [u.id, u.name]));

    const projectMeta =
      rows[0]?.project ??
      (await this.prisma.project.findUnique({
        where: { id: projectId },
        select: { code: true, name: true },
      }));

    const printedAt = fmtDateTimeDdMmYyyy(new Date());
    const fmtDate = fmtDateDdMmYyyy;

    const formatTaskPublicId = (code: string, taskNumber: number) =>
      `${code}-${String(taskNumber).padStart(4, '0')}`;

    const referencesPlain = (
      refs: (typeof rows)[0]['references'],
    ): string => {
      if (!refs?.length) return '—';
      const parts = refs.map((r) => {
        const ref = r.reference;
        const code = ref.project?.code;
        if (!code || !ref.taskNumber) return pdfPlain(ref.title, 40);
        const id = formatTaskPublicId(code, ref.taskNumber);
        return ref.title ? `${id} — ${pdfPlain(ref.title, 50)}` : id;
      });
      return pdfPlain(parts.join('; '), 120);
    };

    const headers: string[] = [
      'ID',
      'Referensi',
      'Judul',
      'Deskripsi',
      'Status',
      'Prioritas',
      'Tipe',
      'Assignees',
      'Sprint',
      'Mulai',
      'Tenggat',
      'PM reporter',
      'Client reporter',
    ];

    const dataRows: string[][] = rows.map((t) => {
      const code = t.project.code;
      const idStr =
        t.taskNumber > 0 ? formatTaskPublicId(code, t.taskNumber) : '—';
      const pm = t.pmReporterId
        ? pdfPlain(userMap.get(t.pmReporterId), 48)
        : '—';
      const clientR = t.clientUserId
        ? pdfPlain(userMap.get(t.clientUserId), 48)
        : '—';
      const assignees = pdfPlain(
        t.assignees.map((a) => a.user.name).join(', ') || '',
        70,
      );
      return [
        idStr,
        referencesPlain(t.references),
        pdfPlain(t.title, 70),
        pdfPlain(t.description, 260),
        pdfPlain(t.status, 22),
        pdfPlain(t.priority, 18),
        pdfPlain(formatTaskTypeLabel(t.type), 16),
        assignees,
        pdfPlain(t.sprint?.name, 28),
        fmtDate(t.startDate),
        fmtDate(t.dueDate),
        pm,
        clientR,
      ];
    });

    const metaProjectName = pdfPlain(projectMeta?.name ?? 'Proyek', 200);
    const metaProjectCode = pdfPlain(projectMeta?.code ?? '', 80);

    return renderTablePdfWithPdfKit({
      headers,
      dataRows,
      title: 'Laporan task',
      subtitle: `${metaProjectName} (${metaProjectCode}) · ${rows.length} task · dicetak: ${printedAt}`,
      columnFractions: [
        0.055, 0.085, 0.095, 0.195, 0.055, 0.045, 0.045, 0.085, 0.065, 0.055,
        0.055, 0.065, 0.065,
      ],
      emptyMessage: 'Tidak ada task.',
    });
  }

  private mapDashboardTaskReminderItem(
    t: {
      id: string;
      title: string;
      status: string;
      priority: string;
      dueDate: Date | null;
      project: { id: string; name: string; coverColor: string | null };
    },
    today: Date,
  ) {
    const due = t.dueDate ? new Date(t.dueDate) : null;
    let overdueDays: number | null = null;
    if (due) {
      const d = startOfLocalDay(due);
      if (d < today) {
        overdueDays = Math.ceil(
          (today.getTime() - d.getTime()) / (24 * 60 * 60 * 1000),
        );
      }
    }
    return {
      id: t.id,
      title: t.title,
      status: t.status,
      priority: t.priority,
      dueDate: t.dueDate,
      overdueDays,
      project: t.project,
    };
  }

  /** Task aktif (Run-in Pipeline) milik member — hanya admin/PM. */
  async dashboardMemberTasks(
    userId: string,
    actorRole: string,
    memberId: string,
    query: {
      search?: string;
      status?: string | string[];
      priority?: string | string[];
      projectId?: string;
      sortBy?: string;
      sortDir?: string;
      page?: string;
      limit?: string;
    },
  ) {
    const r = actorRole.toLowerCase();
    if (r !== 'admin' && r !== 'pm') {
      throw new ForbiddenException();
    }

    const page = parseDashboardPage(query.page);
    const take = parseDashboardLimit(
      query.limit,
      dashboardTakeForPage(page),
    );
    const skip = dashboardSkipForPage(page);
    const sortBy = query.sortBy === 'priority' ? 'priority' : 'dueDate';
    const sortDir = query.sortDir === 'desc' ? 'desc' : 'asc';

    const projectFilter = this.projectWhereForDashboard(userId, actorRole);
    let projectScope: Prisma.ProjectWhereInput = projectFilter;
    if (query.projectId?.trim()) {
      await this.assertDashboardProjectRead(
        userId,
        actorRole,
        query.projectId.trim(),
      );
      projectScope = {
        AND: [this.activeProjectWhere(), { id: query.projectId.trim() }],
      };
    }

    const andParts: Prisma.TaskWhereInput[] = [
      { deletedAt: null },
      {
        status: {
          notIn: PARKING_LOT_DB_STATUSES,
          mode: insensitiveMode,
        },
      },
      { assignees: { some: { userId: memberId } } },
      { project: projectScope },
    ];

    const search = query.search?.trim();
    if (search) {
      andParts.push({
        OR: [
          { title: { contains: search, mode: insensitiveMode } },
          {
            project: {
              name: { contains: search, mode: insensitiveMode },
            },
          },
        ],
      });
    }

    const statusCols = parseQueryStringArray(query.status)
      .map((s) => parseKanbanColumnKey(s))
      .filter((s): s is string => Boolean(s));
    if (statusCols.length) {
      andParts.push({
        OR: statusCols.map((col) =>
          prismaWhereStatusMatchesKanbanColumn(col),
        ),
      });
    }

    const priorities = parseQueryStringArray(query.priority);
    if (priorities.length) {
      andParts.push({
        priority: { in: priorities, mode: insensitiveMode },
      });
    }

    const where: Prisma.TaskWhereInput = { AND: andParts };
    const today = startOfLocalDay(new Date());

    const taskSelect = {
      id: true,
      title: true,
      status: true,
      priority: true,
      dueDate: true,
      project: { select: { id: true, name: true, coverColor: true } },
    } satisfies Prisma.TaskSelect;

    const [total, rows] = await this.prisma.$transaction(async (tx) => {
      const count = await tx.task.count({ where });

      if (sortBy === 'priority') {
        const all = await tx.task.findMany({
          where,
          select: {
            id: true,
            priority: true,
            dueDate: true,
            title: true,
          },
        });
        const rank = (p: string) =>
          PRIORITY_SORT_RANK[(p || 'medium').toLowerCase()] ?? 0;
        all.sort((a, b) => {
          const diff = rank(a.priority) - rank(b.priority);
          const priCmp = sortDir === 'desc' ? -diff : diff;
          if (priCmp !== 0) return priCmp;
          const aDue = a.dueDate ? new Date(a.dueDate).getTime() : Infinity;
          const bDue = b.dueDate ? new Date(b.dueDate).getTime() : Infinity;
          if (aDue !== bDue) return aDue - bDue;
          return a.title.localeCompare(b.title);
        });
        const pageIds = all.slice(skip, skip + take).map((x) => x.id);
        if (!pageIds.length) return [count, []] as const;
        const fetched = await tx.task.findMany({
          where: { id: { in: pageIds } },
          select: taskSelect,
        });
        const byId = new Map(fetched.map((row) => [row.id, row]));
        const ordered = pageIds
          .map((id) => byId.get(id))
          .filter((row): row is NonNullable<typeof row> => Boolean(row));
        return [count, ordered] as const;
      }

      const fetched = await tx.task.findMany({
        where,
        select: taskSelect,
        orderBy: [{ dueDate: sortDir }, { title: 'asc' }],
        skip,
        take,
      });
      return [count, fetched] as const;
    });

    const items = rows.map((t) =>
      this.mapDashboardTaskReminderItem(t, today),
    );

    return {
      items,
      meta: buildDashboardMeta(total, page, items.length),
    };
  }

  /** Pengingat task untuk modal dashboard / my-tasks. */
  async dashboardReminders(userId: string, role: string) {
    const projectFilter = this.projectWhereForDashboard(userId, role);
    const today = startOfLocalDay(new Date());
    const h3End = addLocalDays(today, 3);
    h3End.setHours(23, 59, 59, 999);

    const taskSelect = {
      id: true,
      title: true,
      status: true,
      priority: true,
      dueDate: true,
      project: { select: { id: true, name: true, coverColor: true } },
    } satisfies Prisma.TaskSelect;

    const baseScope: Prisma.TaskWhereInput = {
      deletedAt: null,
      project: projectFilter,
    };

    const [deadlineRaw, awaitingRaw] = await Promise.all([
      this.prisma.task.findMany({
        where: {
          ...baseScope,
          assignees: { some: { userId } },
          dueDate: { not: null, lte: h3End },
          status: {
            notIn: REMINDER_EXCLUDED_STATUSES,
            mode: insensitiveMode,
          },
        },
        select: taskSelect,
      }),
      this.prisma.task.findMany({
        where: {
          ...baseScope,
          reporterId: userId,
          OR: [
            prismaWhereStatusMatchesKanbanColumn('awaiting_approval'),
          ],
        },
        select: taskSelect,
      }),
    ]);

    deadlineRaw.sort((a, b) => {
      const aDue = a.dueDate ? startOfLocalDay(new Date(a.dueDate)) : today;
      const bDue = b.dueDate ? startOfLocalDay(new Date(b.dueDate)) : today;
      const aOver = aDue < today;
      const bOver = bDue < today;
      if (aOver !== bOver) return aOver ? -1 : 1;
      const tDiff = aDue.getTime() - bDue.getTime();
      if (tDiff !== 0) return tDiff;
      return a.title.localeCompare(b.title);
    });

    awaitingRaw.sort((a, b) => {
      const aDue = a.dueDate ? new Date(a.dueDate).getTime() : Infinity;
      const bDue = b.dueDate ? new Date(b.dueDate).getTime() : Infinity;
      if (aDue !== bDue) return aDue - bDue;
      return a.title.localeCompare(b.title);
    });

    return {
      deadlineTasks: deadlineRaw.map((t) =>
        this.mapDashboardTaskReminderItem(t, today),
      ),
      awaitingTasks: awaitingRaw.map((t) =>
        this.mapDashboardTaskReminderItem(t, today),
      ),
    };
  }
}
