import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { formatTaskTypeLabel } from './task-types';
import {
  parseListPage,
  parseListPageSize,
} from '../common/list-pagination';
import { PrismaService } from '../prisma/prisma.service';
import { ActivityLogService } from '../common/services/activity-log.service';
import { TaskStatusLogStatus } from '../common/prisma-enums';
import {
  NotificationRow,
  NotificationService,
} from '../common/services/notification.service';
import {
  assertProjectAccess,
  isAdminRole,
  isPmRole,
  resolveEffectiveRole,
} from '../lib/project-access';
import { taskWhereDeveloperGanttInvolved } from '../lib/task-developer-scope';
import { recalcProjectProgress } from '../lib/project-progress';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { BulkUpdateDto } from './dto/bulk-update.dto';
import { TransferTasksDto } from './dto/transfer-tasks.dto';
import {
  CreateTaskCommentDto,
  UpdateTaskCommentDto,
} from './dto/comment.dto';
import {
  CreateChecklistDto,
  CreateChecklistGroupDto,
  UpdateChecklistDto,
  UpdateChecklistGroupDto,
} from './dto/checklist.dto';
import { LogTimeDto } from './dto/log-time.dto';
import { CreateDependencyDto } from './dto/dependency.dto';
import { CreateTaskReferenceDto } from './dto/reference.dto';
import { PatchTaskAttachmentDto } from './dto/attachment.dto';
import {
  isParkingLotKanbanColumn,
  parseKanbanColumnKey,
  prismaWhereStatusMatchesKanbanColumn,
  taskStatusToKanbanColumn,
} from './kanban-column';

function normalizeExternalTaskAttachmentUrl(raw: string): string {
  const t = raw.trim();
  const withProto = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(t) ? t : `https://${t}`;
  const u = new URL(withProto);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new BadRequestException('Hanya URL http(s) yang diperbolehkan');
  }
  return u.toString();
}

/** Unggahan lokal (`/uploads/...`) atau URL http(s). */
function assertAndNormalizeTaskAttachmentUrl(url: string): string {
  const t = url.trim();
  if (!t) throw new BadRequestException('URL wajib diisi');
  if (t.startsWith('/')) {
    if (!t.startsWith('/uploads/')) {
      throw new BadRequestException('Path lampiran tidak valid');
    }
    return t;
  }
  try {
    return normalizeExternalTaskAttachmentUrl(t);
  } catch (e) {
    if (e instanceof BadRequestException) throw e;
    throw new BadRequestException('URL tidak valid');
  }
}

const taskListSelect = {
  id: true,
  shareToken: true,
  taskNumber: true,
  title: true,
  status: true,
  priority: true,
  type: true,
  storyPoints: true,
  dueDate: true,
  startDate: true,
  sprintId: true,
  parentTaskId: true,
  epicId: true,
  timeLogged: true,
  createdAt: true, // Gantt fallback range when dates missing
  updatedAt: true,
  tags: true,
  clientUserId: true,
  pmReporterId: true,
  project: { select: { id: true, code: true, name: true } },
  references: {
    where: { reference: { deletedAt: null } },
    orderBy: { createdAt: 'asc' as const },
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
    select: { user: { select: { id: true, name: true, image: true } } },
  },
  sprint: {
    where: { deletedAt: null },
    select: { id: true, name: true },
  },
  _count: {
    select: {
      comments: { where: { deletedAt: null } },
      checklistItems: { where: { deletedAt: null } },
      references: true,
    },
  },
  dependsOn: {
    where: {
      deletedAt: null,
      dependsOn: { deletedAt: null },
    },
    select: { dependsOnId: true },
  },
} as const;

const taskReferenceDetailSelect = {
  id: true,
  referenceId: true,
  createdById: true,
  createdAt: true,
  reference: {
    select: {
      id: true,
      taskNumber: true,
      title: true,
      status: true,
      priority: true,
      project: { select: { id: true, name: true, code: true } },
    },
  },
} as const;

type TaskListRow = Prisma.TaskGetPayload<{ select: typeof taskListSelect }>;

type TaskListRowWithEpic = TaskListRow & {
  epic: { id: string; title: string } | null;
};

/** Written to `ActivityLog.changes` for task `updated`; clients should read `before` / `after` per field key. */
type TaskUpdateActivityChanges = Record<string, { before: unknown; after: unknown }>;

/** Proyek yang boleh jadi tujuan transfer (bukan completed/cancelled/archived). */
const NON_TERMINAL_PROJECT_STATUSES = [
  'completed',
  'cancelled',
  'archived',
] as const;

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityLog: ActivityLogService,
    private readonly notifications: NotificationService,
  ) {}

  private actor(s: { id: string; name: string }) {
    return { id: s.id, name: s.name };
  }

  /** Label status task for notification messages (matches UI labels). */
  private taskStatusLabel(status: string): string {
    const labels: Record<string, string> = {
      backlog: 'Backlog',
      todo: 'To Do',
      in_progress: 'In Progress',
      awaiting_approval: 'Awaiting Approval',
      on_check: 'On Check',
      need_revision: 'Need Revision',
      completed: 'Completed',
      on_hold: 'On Hold',
      cancelled: 'Cancelled',
      in_review: 'Awaiting Approval',
      review: 'Awaiting Approval',
      done: 'Completed',
    };
    return labels[status] ?? status;
  }

  private formatNotificationDueDate(date: Date | null): string {
    if (!date) return '—';
    return date.toLocaleDateString('en-US', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }

  private async resolveActorAvatar(
    tx: Prisma.TransactionClient,
    userId: string,
  ): Promise<string | null> {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { image: true },
    });
    return user?.image ?? null;
  }

  private async resolveNotificationContext(
    tx: Prisma.TransactionClient,
    session: { id: string; name: string },
    projectId: string,
  ): Promise<{ actorAvatar: string | null; projectName: string | null }> {
    const [actorAvatar, project] = await Promise.all([
      this.resolveActorAvatar(tx, session.id),
      tx.project.findUnique({ where: { id: projectId }, select: { name: true } }),
    ]);
    return {
      actorAvatar,
      projectName: project?.name ?? null,
    };
  }

  private async filterRecipientsByProjectMember(
    tx: Prisma.TransactionClient,
    projectId: string,
    candidateUserIds: string[],
    excludeUserId: string,
  ): Promise<string[]> {
    const unique = [
      ...new Set(candidateUserIds.filter((id) => id && id !== excludeUserId)),
    ];
    if (!unique.length) return [];
    const members = await tx.projectMember.findMany({
      where: {
        projectId,
        userId: { in: unique, not: excludeUserId },
      },
      select: { userId: true },
    });
    return members.map((m) => m.userId);
  }

  private taskNotificationBase(
    session: { id: string; name: string },
    actorAvatar: string | null,
    task: { id: string; title: string; projectId: string },
    projectName: string | null,
  ) {
    return {
      actorId: session.id,
      actorName: session.name,
      actorAvatar,
      entityType: 'task' as const,
      entityId: task.id,
      entityName: task.title,
      projectId: task.projectId,
      projectName,
    };
  }

  /** Ringkas teks untuk `ActivityLog.entityName` dan snapshot audit (satu baris). */
  private clipCommentAuditPreview(raw: string | null | undefined, max = 100): string {
    const t = (raw ?? '').replace(/\s+/g, ' ').trim();
    if (!t) return '(tanpa teks)';
    return t.length > max ? `${t.slice(0, max)}…` : t;
  }

  private async assertAssigneesInProject(
    tx: Prisma.TransactionClient,
    projectId: string,
    assigneeIds: string[] | undefined,
  ) {
    if (!assigneeIds?.length) return;
    const unique = [...new Set(assigneeIds)];
    const count = await tx.projectMember.count({
      where: { projectId, userId: { in: unique } },
    });
    if (count !== unique.length) {
      throw new BadRequestException(
        'Assignee harus merupakan anggota proyek yang terdaftar.',
      );
    }
  }

  /** Admin & PM saja: pembuatan/hapus task, bulk ops, dependensi, patch bidang perencanaan penuh. */
  private assertPlanningMutableRole(role: string) {
    if (role === 'viewer' || role === 'client' || role === 'developer') {
      throw new ForbiddenException();
    }
  }

  /** Developer hanya boleh berkolaborasi pada task yang di-assign kepadanya. */
  private async assertDeveloperAssignee(taskId: string, userId: string) {
    const m = await this.prisma.taskAssignee.findFirst({
      where: { taskId, userId },
      select: { taskId: true },
    });
    if (!m) throw new ForbiddenException();
  }

  /**
   * Viewer/client diblokir; developer wajib assignee; admin/pm bebas.
   * Gunakan `resolvedRole` dari return value `assertProjectAccess` agar role efektif
   * dipakai (bukan session.role yang bisa kosong karena cookie-cache).
   */
  private async assertCollaborativeTaskMutation(
    session: { id: string; role: string },
    taskId: string,
    resolvedRole?: string,
  ) {
    const role = resolvedRole ?? session.role;
    if (role === 'viewer' || role === 'client') {
      throw new ForbiddenException();
    }
    if (role === 'developer') {
      await this.assertDeveloperAssignee(taskId, session.id);
      return;
    }
    this.assertPlanningMutableRole(role);
  }

  /**
   * Komentar pada task: viewer/client boleh (anggota proyek); developer hanya jika assignee;
   * admin/pm bebas. Tidak membuka checklist/lampiran/status — hanya untuk endpoint komentar.
   */
  private async assertTaskCommentCollaboration(
    session: { id: string; role: string },
    taskId: string,
    resolvedRole?: string,
  ) {
    const role = resolvedRole ?? session.role;
    if (role === 'viewer' || role === 'client') {
      return;
    }
    if (role === 'developer') {
      await this.assertDeveloperAssignee(taskId, session.id);
      return;
    }
    this.assertPlanningMutableRole(role);
  }

  /** PATCH oleh developer: hanya `status` (geser kanban / tombol workflow). */
  private assertDeveloperTaskPatchAllowed(dto: UpdateTaskDto) {
    const raw = dto as Record<string, unknown>;
    const forbidden = [
      'title',
      'description',
      'type',
      'priority',
      'sprintId',
      'epicId',
      'parentTaskId',
      'storyPoints',
      'startDate',
      'dueDate',
      'tags',
      'assigneeIds',
      'dependsOnIds',
      'referenceIds',
      'clientUserId',
      'pmReporterId',
    ] as const;
    for (const k of forbidden) {
      if (raw[k] !== undefined) {
        throw new ForbiddenException();
      }
    }
    if (dto.status === undefined) {
      throw new BadRequestException('Tidak ada field yang boleh diubah');
    }
  }

  /** Task selesai (kolom completed) hanya admin yang boleh mengubah statusnya. */
  private assertCompletedStatusChangeAllowed(
    effectiveRole: string,
    existingStatus: string,
    newStatus: string | undefined,
  ) {
    if (newStatus === undefined || newStatus === existingStatus) return;
    if (taskStatusToKanbanColumn(existingStatus) !== 'completed') return;
    if (isAdminRole(effectiveRole)) return;
    throw new ForbiddenException(
      'Task yang sudah completed tidak dapat diubah statusnya',
    );
  }

  /** Developer tidak boleh memindahkan task ke Need Revision atau Completed. */
  private assertDeveloperStatusTargetAllowed(
    effectiveRole: string,
    newStatus: string | undefined,
  ) {
    if (newStatus === undefined) return;
    if (effectiveRole !== 'developer') return;
    const targetCol = taskStatusToKanbanColumn(newStatus);
    if (targetCol === 'need_revision' || targetCol === 'completed') {
      throw new ForbiddenException(
        'Developer tidak dapat memindahkan task ke status Need Revision atau Completed',
      );
    }
  }

  /**
   * Ubah id internal atau shareToken dependensi menjadi id task dalam proyek.
   * Dipakai sebelum validasi blocker / mengganti baris TaskDependency.
   */
  private async resolveDependsOnLookupKeysInProject(
    projectId: string,
    lookupKeys: string[],
  ): Promise<string[]> {
    const uniqueInputs = [...new Set(lookupKeys)];
    const out: string[] = [];
    for (const key of uniqueInputs) {
      const row = await this.prisma.task.findFirst({
        where: {
          deletedAt: null,
          projectId,
          OR: [{ id: key }, { shareToken: key }],
        },
        select: { id: true },
      });
      if (!row) {
        throw new BadRequestException(
          'Dependensi tidak valid atau task terkait telah dihapus',
        );
      }
      out.push(row.id);
    }
    return [...new Set(out)];
  }

  /** Ganti seluruh dependensi task (soft-delete yang dihapus, buat/aktifkan yang dipilih). */
  private async replaceTaskDependencies(
    tx: Prisma.TransactionClient,
    params: { taskId: string; projectId: string; dependsOnTaskIds: string[] },
  ) {
    const { taskId, projectId, dependsOnTaskIds } = params;
    const unique = [...new Set(dependsOnTaskIds)];
    if (unique.includes(taskId)) {
      throw new BadRequestException(
        'Task tidak boleh bergantung pada dirinya sendiri',
      );
    }
    if (unique.length > 0) {
      const n = await tx.task.count({
        where: {
          id: { in: unique },
          projectId,
          deletedAt: null,
        },
      });
      if (n !== unique.length) {
        throw new BadRequestException(
          'Dependensi tidak valid atau task terkait telah dihapus',
        );
      }
    }
    const removedAt = new Date();
    if (unique.length === 0) {
      await tx.taskDependency.updateMany({
        where: { taskId, deletedAt: null },
        data: { deletedAt: removedAt },
      });
    } else {
      await tx.taskDependency.updateMany({
        where: {
          taskId,
          deletedAt: null,
          dependsOnId: { notIn: unique },
        },
        data: { deletedAt: removedAt },
      });
    }
    for (const depId of unique) {
      const ex = await tx.taskDependency.findFirst({
        where: { taskId, dependsOnId: depId },
      });
      if (ex) {
        await tx.taskDependency.update({
          where: { id: ex.id },
          data: { deletedAt: null, type: 'blocks' },
        });
      } else {
        await tx.taskDependency.create({
          data: {
            taskId,
            dependsOnId: depId,
            type: 'blocks',
          },
        });
      }
    }
  }

  /**
   * Ubah id / shareToken menjadi id task acuan; user harus punya akses proyek task acuan.
   */
  private async resolveReferenceLookupKeys(
    session: { id: string; role: string },
    lookupKeys: string[],
  ): Promise<string[]> {
    const uniqueInputs = [...new Set(lookupKeys)];
    const out: string[] = [];
    for (const key of uniqueInputs) {
      const row = await this.prisma.task.findFirst({
        where: {
          deletedAt: null,
          OR: [{ id: key }, { shareToken: key }],
        },
        select: { id: true, projectId: true },
      });
      if (!row) {
        throw new BadRequestException(
          'Referensi tidak valid atau task terkait telah dihapus',
        );
      }
      await assertProjectAccess(
        this.prisma,
        session.id,
        session.role,
        row.projectId,
      );
      out.push(row.id);
    }
    return [...new Set(out)];
  }

  /** Ganti seluruh referensi informatif task (hard delete yang dihapus, buat yang baru). */
  private async replaceTaskReferences(
    tx: Prisma.TransactionClient,
    params: {
      taskId: string;
      referenceTaskIds: string[];
      createdById: string;
    },
  ) {
    const { taskId, referenceTaskIds, createdById } = params;
    const unique = [...new Set(referenceTaskIds)];
    if (unique.includes(taskId)) {
      throw new BadRequestException(
        'Task tidak dapat mereferensikan diri sendiri',
      );
    }
    if (unique.length > 0) {
      const n = await tx.task.count({
        where: { id: { in: unique }, deletedAt: null },
      });
      if (n !== unique.length) {
        throw new BadRequestException(
          'Referensi tidak valid atau task terkait telah dihapus',
        );
      }
      await tx.taskReference.deleteMany({
        where: { taskId, referenceId: { notIn: unique } },
      });
      for (const referenceId of unique) {
        const ex = await tx.taskReference.findUnique({
          where: { taskId_referenceId: { taskId, referenceId } },
        });
        if (!ex) {
          await tx.taskReference.create({
            data: { taskId, referenceId, createdById },
          });
        }
      }
    } else {
      await tx.taskReference.deleteMany({ where: { taskId } });
    }
  }

  private buildTaskWhere(
    q: {
      projectId: string;
      sprintId?: string;
      status?: string;
      statuses?: string[];
      priority?: string;
      assigneeId?: string;
      search?: string;
      tag?: string;
    },
    opts?: { backlogTodoPlanning?: boolean },
  ): Prisma.TaskWhereInput {
    /** Hanya task aktif (soft-delete dikecualikan) — termasuk untuk CSV/XLSX/PDF via /api/tasks & PDF service. */
    const where: Prisma.TaskWhereInput = { projectId: q.projectId, deletedAt: null };
    if (q.sprintId) where.sprintId = q.sprintId;

    if (opts?.backlogTodoPlanning) {
      if (q.priority) where.priority = q.priority;
      if (q.assigneeId) {
        where.assignees = { some: { userId: q.assigneeId } };
      }
      if (q.tag?.trim()) {
        where.tags = { has: q.tag.trim() };
      }
      if (q.search) {
        where.title = { contains: q.search, mode: 'insensitive' };
      }
      return {
        ...where,
        OR: [
          prismaWhereStatusMatchesKanbanColumn('backlog'),
          prismaWhereStatusMatchesKanbanColumn('todo'),
        ],
      };
    }

    if (q.statuses?.length) {
      where.status = { in: q.statuses, mode: Prisma.QueryMode.insensitive };
    } else if (q.status) {
      where.status = {
        equals: q.status,
        mode: Prisma.QueryMode.insensitive,
      };
    }
    if (q.priority) where.priority = q.priority;
    if (q.assigneeId) {
      where.assignees = { some: { userId: q.assigneeId } };
    }
    if (q.tag?.trim()) {
      where.tags = { has: q.tag.trim() };
    }
    if (q.search) {
      where.title = { contains: q.search, mode: 'insensitive' };
    }
    return where;
  }

  /**
   * Board/list backlog: semua anggota proyek melihat task proyek yang sama (PM mengatur siapa yang mengerjakan).
   * Gantt (`forGantt`): developer hanya task yang di-assign / dilaporkan / dikomentari olehnya.
   */
  private scopeTaskWhereForRole(
    role: string,
    userId: string,
    where: Prisma.TaskWhereInput,
    forGantt: boolean,
  ): Prisma.TaskWhereInput {
    if (!forGantt || role.toLowerCase() !== 'developer') {
      return where;
    }
    const inv = taskWhereDeveloperGanttInvolved(userId);
    if ('AND' in where && Array.isArray(where.AND)) {
      return { AND: [...where.AND, inv] };
    }
    return { AND: [where, inv] };
  }

  /** Stale / aging presets for cross-project task list (`listMyTasks`). */
  private mergeStalePresetIntoWhere(
    where: Prisma.TaskWhereInput,
    preset: string | undefined,
  ): Prisma.TaskWhereInput {
    const p = (preset ?? '').trim();
    if (!p || p === 'none') return where;
    const active: Prisma.TaskWhereInput = {
      status: {
        notIn: ['completed', 'cancelled', 'canceled', 'done'],
        mode: Prisma.QueryMode.insensitive,
      },
    };
    const now = new Date();
    if (p === 'open_30d') {
      const d = new Date(now);
      d.setDate(d.getDate() - 30);
      return { AND: [where, active, { createdAt: { lte: d } }] };
    }
    if (p === 'no_update_7d') {
      const d = new Date(now);
      d.setDate(d.getDate() - 7);
      return { AND: [where, active, { updatedAt: { lte: d } }] };
    }
    if (p === 'no_update_14d') {
      const d = new Date(now);
      d.setDate(d.getDate() - 14);
      return { AND: [where, active, { updatedAt: { lte: d } }] };
    }
    return where;
  }

  private async collectActiveSubtreeIds(
    tx: Prisma.TransactionClient,
    rootId: string,
  ): Promise<string[]> {
    const root = await tx.task.findFirst({
      where: { id: rootId, deletedAt: null },
      select: { id: true },
    });
    if (!root) return [];
    const out: string[] = [];
    const queue = [rootId];
    while (queue.length > 0) {
      const id = queue.shift()!;
      out.push(id);
      const kids = await tx.task.findMany({
        where: { parentTaskId: id, deletedAt: null },
        select: { id: true },
      });
      for (const k of kids) queue.push(k.id);
    }
    return out;
  }

  /** Setel ulang nomor tampilan task (1…n) untuk task aktif di proyek. */
  private async compactTaskNumbersForProject(
    tx: Prisma.TransactionClient,
    projectId: string,
  ) {
    const rows = await tx.task.findMany({
      where: { projectId, deletedAt: null },
      select: { id: true },
      orderBy: [{ taskNumber: 'asc' }, { createdAt: 'asc' }],
    });
    for (let i = 0; i < rows.length; i++) {
      await tx.task.update({
        where: { id: rows[i].id },
        data: { taskNumber: i + 1 },
      });
    }
  }

  private buildTaskOrderBy(
    sortBy?: string,
    sortDir?: string,
  ): Prisma.TaskOrderByWithRelationInput[] {
    const dir = sortDir === 'desc' ? 'desc' : 'asc';
    const allowed = new Set([
      'taskNumber',
      'title',
      'type',
      'status',
      'priority',
      'startDate',
      'dueDate',
      'createdAt',
      'updatedAt',
    ]);
    if (sortBy && allowed.has(sortBy)) {
      return [
        { [sortBy]: dir } as Prisma.TaskOrderByWithRelationInput,
        { id: dir },
      ];
    }
    return [{ taskNumber: 'asc' }, { id: 'asc' }];
  }

  private async attachEpicTitles(rows: TaskListRow[]): Promise<TaskListRowWithEpic[]> {
    const epicIds = [...new Set(rows.map((r) => r.epicId).filter(Boolean))] as string[];
    if (epicIds.length === 0) {
      return rows.map((r) => ({ ...r, epic: null }));
    }
    const epics = await this.prisma.task.findMany({
      where: { id: { in: epicIds }, deletedAt: null },
      select: { id: true, title: true },
    });
    const map = new Map(epics.map((e) => [e.id, e]));
    return rows.map((r) => ({
      ...r,
      epic: r.epicId
        ? (map.get(r.epicId) ?? { id: r.epicId, title: '(Epic tidak ditemukan)' })
        : null,
    }));
  }

  async list(
    userId: string,
    role: string,
    q: {
      projectId: string;
      sprintId?: string;
      status?: string;
      statuses?: string;
      priority?: string;
      assigneeId?: string;
      search?: string;
      tag?: string;
      page?: string;
      take?: string;
      cursor?: string;
      sortBy?: string;
      sortDir?: string;
      forGantt?: string;
      kanban?: string;
      kanbanColumn?: string;
      stalePreset?: string;
      backlogTodoBand?: string;
    },
  ) {
    const effectiveRole = await assertProjectAccess(
      this.prisma,
      userId,
      role,
      q.projectId,
    );
    const backlogTodoPlanning =
      q.backlogTodoBand === '1' || q.backlogTodoBand === 'true';
    const forGantt = q.forGantt === '1' || q.forGantt === 'true';
    const kanbanBulk = q.kanban === '1' || q.kanban === 'true';
    const kanbanColumnRaw = (q.kanbanColumn ?? '').trim();
    if (kanbanBulk && kanbanColumnRaw.length > 0) {
      if (!parseKanbanColumnKey(kanbanColumnRaw)) {
        throw new BadRequestException('Invalid kanbanColumn query value');
      }
    }
    const kanbanColumn =
      kanbanBulk && kanbanColumnRaw.length > 0
        ? parseKanbanColumnKey(kanbanColumnRaw)
        : null;
    const kanbanColumnMode = Boolean(kanbanColumn);
    let take: number;
    if (kanbanColumnMode) {
      take = Math.min(
        50,
        Math.max(1, parseInt(q.take || '5', 10) || 5),
      );
    } else if (forGantt || kanbanBulk) {
      take = Math.min(
        2000,
        Math.max(1, parseInt(q.take || '2000', 10) || 2000),
      );
    } else {
      take = parseListPageSize(q.take);
    }
    const parsedStatuses = backlogTodoPlanning
      ? undefined
      : q.statuses
        ? q.statuses.split(',').map((s) => s.trim()).filter(Boolean)
        : undefined;
    const qForWhere =
      forGantt && effectiveRole === 'developer'
        ? {
            ...q,
            assigneeId: undefined,
            statuses: parsedStatuses,
          }
        : { ...q, statuses: parsedStatuses };
    const scopedWhere = this.scopeTaskWhereForRole(
      effectiveRole,
      userId,
      this.buildTaskWhere(qForWhere, {
        backlogTodoPlanning,
      }),
      forGantt,
    );
    let where = q.stalePreset?.trim()
      ? this.mergeStalePresetIntoWhere(scopedWhere, q.stalePreset)
      : scopedWhere;

    if (kanbanColumnMode && kanbanColumn) {
      where = {
        AND: [where, prismaWhereStatusMatchesKanbanColumn(kanbanColumn)],
      };
    }

    if (q.cursor) {
      const anchor = await this.prisma.task.findFirst({
        where: { ...where, id: q.cursor },
        select: { createdAt: true, id: true },
      });
      if (!anchor) {
        throw new BadRequestException('Invalid cursor');
      }
      const cursorWhere: Prisma.TaskWhereInput = {
        AND: [
          where,
          {
            OR: [
              { createdAt: { lt: anchor.createdAt } },
              {
                AND: [
                  { createdAt: anchor.createdAt },
                  { id: { lt: anchor.id } },
                ],
              },
            ],
          },
        ],
      };
      const orderBy: Prisma.TaskOrderByWithRelationInput[] = [
        { createdAt: 'desc' },
        { id: 'desc' },
      ];
      const [total, chunk] = await this.prisma.$transaction([
        this.prisma.task.count({ where }),
        this.prisma.task.findMany({
          where: cursorWhere,
          select: taskListSelect,
          orderBy,
          take: take + 1,
        }),
      ]);
      const hasMore = chunk.length > take;
      const rows = hasMore ? chunk.slice(0, take) : chunk;
      const data = await this.attachEpicTitles(rows);
      const nextCursor = hasMore && data.length > 0 ? data[data.length - 1].id : null;
      return {
        data,
        meta: {
          total,
          take,
          nextCursor,
          hasMore,
          mode: 'cursor' as const,
        },
      };
    }

    const page = parseListPage(q.page);
    const orderBy = kanbanColumnMode
      ? ([
          { updatedAt: 'desc' },
          { id: 'desc' },
        ] as Prisma.TaskOrderByWithRelationInput[])
      : this.buildTaskOrderBy(q.sortBy, q.sortDir);
    const skip =
      kanbanBulk && !kanbanColumnMode ? 0 : (page - 1) * take;
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.task.count({ where }),
      this.prisma.task.findMany({
        where,
        select: taskListSelect,
        orderBy,
        skip,
        take,
      }),
    ]);
    const data = await this.attachEpicTitles(rows);
    return {
      data,
      meta: {
        total,
        page: kanbanBulk && !kanbanColumnMode ? 1 : page,
        take,
        pages:
          kanbanBulk && !kanbanColumnMode
            ? 1
            : Math.ceil(total / take) || 1,
        mode: 'offset' as const,
        ...(kanbanColumnMode && kanbanColumn
          ? { kanbanColumn }
          : {}),
      },
    };
  }

  /**
   * Daftar tugas lintas proyek untuk halaman "My Task".
   * - Non-admin: hanya task yang di-assign ke user ini, pada proyek yang dimiliki membership.
   * - Admin: semua task (opsional filter `assigneeId`, `projectIds`).
   */
  async listMyTasks(
    userId: string,
    role: string,
    q: {
      projectIds?: string;
      dueFrom?: string;
      dueTo?: string;
      assigneeId?: string;
      search?: string;
      page?: string;
      take?: string;
      status?: string;
      statuses?: string;
      sortBy?: string;
      sortDir?: string;
      stalePreset?: string;
      kanban?: string;
      kanbanColumn?: string;
    },
  ) {
    const kanbanBulk = q.kanban === '1' || q.kanban === 'true';
    const kanbanColumnRaw = (q.kanbanColumn ?? '').trim();
    if (kanbanBulk && kanbanColumnRaw.length > 0) {
      if (!parseKanbanColumnKey(kanbanColumnRaw)) {
        throw new BadRequestException('Invalid kanbanColumn query value');
      }
    }
    const kanbanColumn =
      kanbanBulk && kanbanColumnRaw.length > 0
        ? parseKanbanColumnKey(kanbanColumnRaw)
        : null;
    const kanbanColumnMode = Boolean(kanbanColumn);
    const take = kanbanColumnMode
      ? Math.min(50, Math.max(1, parseInt(q.take || '5', 10) || 5))
      : kanbanBulk
        ? Math.min(
            2000,
            Math.max(1, parseInt(q.take || '2000', 10) || 2000),
          )
        : parseListPageSize(q.take);
    const page = parseListPage(q.page);
    const parsedStatuses = q.statuses
      ? q.statuses.split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;

    const effectiveRole = await resolveEffectiveRole(this.prisma, userId, role);

    let projectIn: string[] | null = null;

    if (effectiveRole !== 'admin') {
      const memberships = await this.prisma.projectMember.findMany({
        where: { userId },
        select: { projectId: true },
      });
      projectIn = memberships.map((m) => m.projectId);
      if (q.projectIds?.trim()) {
        const wanted = new Set(
          q.projectIds.split(',').map((s) => s.trim()).filter(Boolean),
        );
        projectIn = projectIn.filter((id) => wanted.has(id));
      }
    } else if (q.projectIds?.trim()) {
      projectIn = q.projectIds.split(',').map((s) => s.trim()).filter(Boolean);
    }

    if (projectIn !== null && projectIn.length === 0) {
      return {
        data: [] as TaskListRowWithEpic[],
        meta: {
          total: 0,
          page,
          take,
          pages: 1,
          mode: 'offset' as const,
        },
      };
    }

    const where: Prisma.TaskWhereInput = {};
    if (projectIn !== null) {
      where.projectId = { in: projectIn };
    }

    if (parsedStatuses?.length) {
      where.status = {
        in: parsedStatuses,
        mode: Prisma.QueryMode.insensitive,
      };
    } else if (q.status) {
      where.status = {
        equals: q.status,
        mode: Prisma.QueryMode.insensitive,
      };
    }

    if (q.search?.trim()) {
      where.title = { contains: q.search.trim(), mode: 'insensitive' };
    }

    if (q.dueFrom?.trim() || q.dueTo?.trim()) {
      const due: Prisma.DateTimeNullableFilter = {};
      if (q.dueFrom?.trim()) {
        const d = new Date(q.dueFrom.trim());
        if (!Number.isNaN(d.getTime())) due.gte = d;
      }
      if (q.dueTo?.trim()) {
        const d = new Date(q.dueTo.trim());
        if (!Number.isNaN(d.getTime())) {
          d.setHours(23, 59, 59, 999);
          due.lte = d;
        }
      }
      if (due.gte !== undefined || due.lte !== undefined) {
        where.dueDate = due;
      }
    }

    const adminAssignee =
      effectiveRole === 'admin' && q.assigneeId?.trim()
        ? q.assigneeId.trim()
        : null;

    if (effectiveRole !== 'admin' || adminAssignee) {
      where.assignees = {
        some: { userId: adminAssignee ?? userId },
      };
    }

    where.deletedAt = null;

    let whereFiltered = this.mergeStalePresetIntoWhere(where, q.stalePreset);

    if (kanbanColumnMode && kanbanColumn) {
      whereFiltered = {
        AND: [
          whereFiltered,
          prismaWhereStatusMatchesKanbanColumn(kanbanColumn),
        ],
      };
    }

    const orderBy = kanbanColumnMode
      ? ([
          { updatedAt: 'desc' },
          { id: 'desc' },
        ] as Prisma.TaskOrderByWithRelationInput[])
      : this.buildTaskOrderBy(q.sortBy, q.sortDir);
    const skip =
      kanbanBulk && !kanbanColumnMode ? 0 : (page - 1) * take;
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.task.count({ where: whereFiltered }),
      this.prisma.task.findMany({
        where: whereFiltered,
        select: taskListSelect,
        orderBy,
        skip,
        take,
      }),
    ]);
    const data = await this.attachEpicTitles(rows);
    return {
      data,
      meta: {
        total,
        page: kanbanBulk && !kanbanColumnMode ? 1 : page,
        take,
        pages:
          kanbanBulk && !kanbanColumnMode
            ? 1
            : Math.ceil(total / take) || 1,
        mode: 'offset' as const,
        ...(kanbanColumnMode && kanbanColumn
          ? { kanbanColumn }
          : {}),
      },
    };
  }

  /**
   * Daftar task terkait user untuk tab "Task Terkait":
   * reporterId = user (dibuat oleh) ATAU pmReporterId = user (PM reporter).
   * Hanya admin & pm; scope proyek sama dengan listMyTasks.
   */
  async listMyRelatedTasks(
    userId: string,
    role: string,
    q: {
      projectIds?: string;
      dueFrom?: string;
      dueTo?: string;
      search?: string;
      page?: string;
      take?: string;
      status?: string;
      statuses?: string;
      priority?: string;
      sortBy?: string;
      sortDir?: string;
      stalePreset?: string;
      kanban?: string;
      kanbanColumn?: string;
    },
  ) {
    const effectiveRole = await resolveEffectiveRole(this.prisma, userId, role);
    if (effectiveRole !== 'admin' && effectiveRole !== 'pm') {
      throw new ForbiddenException();
    }

    const kanbanBulk = q.kanban === '1' || q.kanban === 'true';
    const kanbanColumnRaw = (q.kanbanColumn ?? '').trim();
    if (kanbanBulk && kanbanColumnRaw.length > 0) {
      if (!parseKanbanColumnKey(kanbanColumnRaw)) {
        throw new BadRequestException('Invalid kanbanColumn query value');
      }
    }
    const kanbanColumn =
      kanbanBulk && kanbanColumnRaw.length > 0
        ? parseKanbanColumnKey(kanbanColumnRaw)
        : null;
    const kanbanColumnMode = Boolean(kanbanColumn);
    const take = kanbanColumnMode
      ? Math.min(50, Math.max(1, parseInt(q.take || '5', 10) || 5))
      : kanbanBulk
        ? Math.min(
            2000,
            Math.max(1, parseInt(q.take || '2000', 10) || 2000),
          )
        : parseListPageSize(q.take);
    const page = parseListPage(q.page);
    const parsedStatuses = q.statuses
      ? q.statuses.split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;

    let projectIn: string[] | null = null;

    if (effectiveRole !== 'admin') {
      const memberships = await this.prisma.projectMember.findMany({
        where: { userId },
        select: { projectId: true },
      });
      projectIn = memberships.map((m) => m.projectId);
      if (q.projectIds?.trim()) {
        const wanted = new Set(
          q.projectIds.split(',').map((s) => s.trim()).filter(Boolean),
        );
        projectIn = projectIn.filter((id) => wanted.has(id));
      }
    } else if (q.projectIds?.trim()) {
      projectIn = q.projectIds.split(',').map((s) => s.trim()).filter(Boolean);
    }

    if (projectIn !== null && projectIn.length === 0) {
      return {
        data: [] as TaskListRowWithEpic[],
        meta: {
          total: 0,
          page,
          take,
          pages: 1,
          mode: 'offset' as const,
        },
      };
    }

    const where: Prisma.TaskWhereInput = {};
    if (projectIn !== null) {
      where.projectId = { in: projectIn };
    }

    if (parsedStatuses?.length) {
      where.status = {
        in: parsedStatuses,
        mode: Prisma.QueryMode.insensitive,
      };
    } else if (q.status) {
      where.status = {
        equals: q.status,
        mode: Prisma.QueryMode.insensitive,
      };
    }

    if (q.priority?.trim()) {
      where.priority = q.priority.trim();
    }

    if (q.search?.trim()) {
      where.title = { contains: q.search.trim(), mode: 'insensitive' };
    }

    if (q.dueFrom?.trim() || q.dueTo?.trim()) {
      const due: Prisma.DateTimeNullableFilter = {};
      if (q.dueFrom?.trim()) {
        const d = new Date(q.dueFrom.trim());
        if (!Number.isNaN(d.getTime())) due.gte = d;
      }
      if (q.dueTo?.trim()) {
        const d = new Date(q.dueTo.trim());
        if (!Number.isNaN(d.getTime())) {
          d.setHours(23, 59, 59, 999);
          due.lte = d;
        }
      }
      if (due.gte !== undefined || due.lte !== undefined) {
        where.dueDate = due;
      }
    }

    where.AND = [
      {
        OR: [{ reporterId: userId }, { pmReporterId: userId }],
      },
    ];
    where.deletedAt = null;

    let whereFiltered = this.mergeStalePresetIntoWhere(where, q.stalePreset);

    if (kanbanColumnMode && kanbanColumn) {
      whereFiltered = {
        AND: [
          whereFiltered,
          prismaWhereStatusMatchesKanbanColumn(kanbanColumn),
        ],
      };
    }

    const orderBy = kanbanColumnMode
      ? ([
          { updatedAt: 'desc' },
          { id: 'desc' },
        ] as Prisma.TaskOrderByWithRelationInput[])
      : this.buildTaskOrderBy(q.sortBy, q.sortDir);
    const skip =
      kanbanBulk && !kanbanColumnMode ? 0 : (page - 1) * take;
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.task.count({ where: whereFiltered }),
      this.prisma.task.findMany({
        where: whereFiltered,
        select: taskListSelect,
        orderBy,
        skip,
        take,
      }),
    ]);
    const data = await this.attachEpicTitles(rows);
    return {
      data,
      meta: {
        total,
        page: kanbanBulk && !kanbanColumnMode ? 1 : page,
        take,
        pages:
          kanbanBulk && !kanbanColumnMode
            ? 1
            : Math.ceil(total / take) || 1,
        mode: 'offset' as const,
        ...(kanbanColumnMode && kanbanColumn
          ? { kanbanColumn }
          : {}),
      },
    };
  }

  async create(
    session: { id: string; name: string; role: string },
    dto: CreateTaskDto,
  ) {
    await assertProjectAccess(this.prisma, session.id, session.role, dto.projectId);
    this.assertPlanningMutableRole(session.role);
    return this.prisma.$transaction(async (tx) => {
      await this.assertAssigneesInProject(tx, dto.projectId, dto.assigneeIds);
      const taskCount = await tx.task.count({
        where: { projectId: dto.projectId, deletedAt: null },
      });
      const taskNumber = taskCount + 1;
      const t = await tx.task.create({
        data: {
          shareToken: randomUUID(),
          taskNumber,
          projectId: dto.projectId,
          title: dto.title,
          description: dto.description,
          type: dto.type ?? 'task',
          status: dto.status ?? 'backlog',
          priority: dto.priority ?? 'medium',
          reporterId: session.id,
          sprintId: dto.sprintId,
          epicId: dto.epicId,
          parentTaskId: dto.parentTaskId,
          storyPoints: dto.storyPoints,
          startDate: dto.startDate ? new Date(dto.startDate) : undefined,
          dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
          tags: dto.tags ?? [],
          clientUserId: dto.clientUserId,
          pmReporterId: dto.pmReporterId,
          assignees: dto.assigneeIds?.length
            ? {
                create: dto.assigneeIds.map((uid) => ({ userId: uid })),
              }
            : undefined,
        },
        select: { id: true, title: true, projectId: true, status: true },
      });
      if (dto.dependsOnIds?.length) {
        const dependsOnTaskIds = await this.resolveDependsOnLookupKeysInProject(
          dto.projectId,
          dto.dependsOnIds,
        );
        await this.replaceTaskDependencies(tx, {
          taskId: t.id,
          projectId: dto.projectId,
          dependsOnTaskIds,
        });
      }
      if (dto.referenceIds?.length) {
        const referenceTaskIds = await this.resolveReferenceLookupKeys(
          session,
          dto.referenceIds,
        );
        await this.replaceTaskReferences(tx, {
          taskId: t.id,
          referenceTaskIds,
          createdById: session.id,
        });
      }
      await this.activityLog.log(tx, {
        projectId: t.projectId,
        entityType: 'task',
        entityId: t.id,
        entityName: t.title,
        action: 'created',
        actor: this.actor(session),
      });
      const memberIds = await tx.projectMember.findMany({
        where: { projectId: t.projectId, userId: { not: session.id } },
        select: { userId: true },
      });
      const { actorAvatar, projectName } = await this.resolveNotificationContext(
        tx,
        session,
        t.projectId,
      );
      const notifBase = this.taskNotificationBase(
        session,
        actorAvatar,
        t,
        projectName,
      );
      await this.notifications.createMany(
        tx,
        memberIds.map((m) => ({
          ...notifBase,
          userId: m.userId,
          action: 'created',
          message: `${session.name} created task "${t.title}"`,
        })),
      );
      await recalcProjectProgress(tx, t.projectId);
      return t;
    });
  }

  /** Token tautan berbagi: unik per task; diisi saat create atau saat GET detail pertama. */
  private async ensureTaskShareToken(taskId: string): Promise<string> {
    const cur = await this.prisma.task.findUnique({
      where: { id: taskId },
      select: { shareToken: true },
    });
    if (cur?.shareToken) return cur.shareToken;
    for (let attempt = 0; attempt < 8; attempt++) {
      const token = randomUUID();
      const updated = await this.prisma.task.updateMany({
        where: { id: taskId, shareToken: null },
        data: { shareToken: token },
      });
      if (updated.count > 0) return token;
      const again = await this.prisma.task.findUnique({
        where: { id: taskId },
        select: { shareToken: true },
      });
      if (again?.shareToken) return again.shareToken;
    }
    throw new ServiceUnavailableException(
      'Could not allocate task share token',
    );
  }

  async getById(userId: string, role: string, id: string) {
    const lookupKey = id.trim();
    const t = await this.prisma.task.findFirst({
      where: {
        deletedAt: null,
        OR: [{ id: lookupKey }, { shareToken: lookupKey }],
      },
      select: {
        id: true,
        shareToken: true,
        taskNumber: true,
        projectId: true,
        title: true,
        description: true,
        type: true,
        status: true,
        priority: true,
        reporterId: true,
        sprintId: true,
        epicId: true,
        parentTaskId: true,
        storyPoints: true,
        startDate: true,
        dueDate: true,
        completedAt: true,
        tags: true,
        timeLogged: true,
        clientUserId: true,
        pmReporterId: true,
        createdAt: true,
        updatedAt: true,
        transferredAt: true,
        transferredFromProject: {
          select: { id: true, name: true, code: true },
        },
        transferredBy: {
          select: { id: true, name: true, image: true },
        },
        project: { select: { id: true, code: true, name: true } },
        assignees: {
          select: { user: { select: { id: true, name: true, image: true } } },
        },
        attachments: { where: { deletedAt: null } },
        checklistGroups: {
          where: { deletedAt: null },
          orderBy: { order: 'asc' },
          select: {
            id: true,
            title: true,
            order: true,
            items: {
              where: { deletedAt: null },
              orderBy: { order: 'asc' },
              select: { id: true, text: true, done: true, order: true },
            },
          },
        },
        dependsOn: {
          where: { deletedAt: null, dependsOn: { deletedAt: null } },
          select: {
            id: true,
            type: true,
            dependsOn: {
              select: { id: true, title: true, status: true },
            },
          },
        },
        references: {
          where: { reference: { deletedAt: null } },
          orderBy: { createdAt: 'asc' as const },
          select: taskReferenceDetailSelect,
        },
        statusLogs: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            status: true,
            reason: true,
            createdAt: true,
            createdBy: {
              select: { id: true, name: true, image: true },
            },
          },
        },
      },
    });
    if (!t) throw new NotFoundException();

    /** Tautan share (`shareToken`) dan id internal: sama — harus anggota proyek tugas (admin bebas). */
    await assertProjectAccess(this.prisma, userId, role, t.projectId);

    const shareToken = t.shareToken ?? (await this.ensureTaskShareToken(t.id));

    // Enrich with creator (task reporter), PM/client reporter user info
    const [reporter, pmReporter, clientUser] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: t.reporterId },
        select: { id: true, name: true, image: true },
      }),
      t.pmReporterId
        ? this.prisma.user.findUnique({
            where: { id: t.pmReporterId },
            select: { id: true, name: true, image: true },
          })
        : null,
      t.clientUserId
        ? this.prisma.user.findUnique({
            where: { id: t.clientUserId },
            select: { id: true, name: true, image: true },
          })
        : null,
    ]);

    return { ...t, shareToken, reporter, pmReporter, clientUser };
  }

  async update(
    session: { id: string; name: string; role: string },
    id: string,
    dto: UpdateTaskDto,
  ) {
    const lookupKey = id.trim();
    const existing = await this.prisma.task.findFirst({
      where: {
        deletedAt: null,
        OR: [{ id: lookupKey }, { shareToken: lookupKey }],
      },
      select: {
        id: true,
        projectId: true,
        title: true,
        status: true,
        priority: true,
        type: true,
        sprintId: true,
        startDate: true,
        dueDate: true,
        description: true,
        tags: true,
        parentTaskId: true,
        epicId: true,
        storyPoints: true,
        clientUserId: true,
        pmReporterId: true,
        reporterId: true,
        assignees: { select: { userId: true } },
        dependsOn: {
          where: { deletedAt: null, dependsOn: { deletedAt: null } },
          select: { dependsOnId: true },
        },
        references: { select: { referenceId: true } },
      },
    });
    if (!existing) throw new NotFoundException();
    const internalTaskId = existing.id;
    const effectiveRole = await assertProjectAccess(
      this.prisma,
      session.id,
      session.role,
      existing.projectId,
    );
    if (session.role === 'developer') {
      await this.assertDeveloperAssignee(internalTaskId, session.id);
      this.assertDeveloperTaskPatchAllowed(dto);
    } else {
      this.assertPlanningMutableRole(session.role);
    }
    this.assertCompletedStatusChangeAllowed(
      effectiveRole,
      existing.status,
      dto.status,
    );
    this.assertDeveloperStatusTargetAllowed(effectiveRole, dto.status);
    let resolvedDependsOnTaskIds: string[] | undefined;
    if (dto.dependsOnIds !== undefined) {
      resolvedDependsOnTaskIds = await this.resolveDependsOnLookupKeysInProject(
        existing.projectId,
        dto.dependsOnIds,
      );
    }
    let resolvedReferenceTaskIds: string[] | undefined;
    if (dto.referenceIds !== undefined) {
      resolvedReferenceTaskIds = await this.resolveReferenceLookupKeys(
        session,
        dto.referenceIds,
      );
    }
    const progressStatuses = ['in_progress', 'awaiting_approval', 'on_check', 'need_revision', 'completed'];
    if (
      dto.status &&
      progressStatuses.includes(dto.status) &&
      taskStatusToKanbanColumn(existing.status) !== taskStatusToKanbanColumn(dto.status)
    ) {
      const depIdsForBlockerCheck =
        resolvedDependsOnTaskIds ??
        existing.dependsOn.map((d) => d.dependsOnId);
      if (depIdsForBlockerCheck.length > 0) {
        const depTasks = await this.prisma.task.findMany({
          where: { id: { in: depIdsForBlockerCheck }, deletedAt: null },
          select: { title: true, status: true },
        });
        const blockers = depTasks.filter(
          (tk) => !['completed', 'done'].includes(tk.status),
        );
        if (blockers.length > 0) {
          const titles = blockers.map((d) => `"${d.title}"`).join(', ');
          throw new BadRequestException(
            `Task ini diblokir oleh: ${titles}. Selesaikan dependensi terlebih dahulu.`,
          );
        }
      }
    }
    if (dto.status !== undefined) {
      const newCol = taskStatusToKanbanColumn(dto.status);
      const oldCol = taskStatusToKanbanColumn(existing.status);
      if (isParkingLotKanbanColumn(newCol) && oldCol !== newCol) {
        const reason = dto.reason?.trim();
        if (!reason) {
          throw new BadRequestException(
            'Alasan wajib diisi saat memindahkan task ke On Hold atau Cancelled.',
          );
        }
      }
    }
    return this.prisma.$transaction(async (tx) => {
      if (dto.assigneeIds !== undefined) {
        await this.assertAssigneesInProject(
          tx,
          existing.projectId,
          dto.assigneeIds,
        );
        await tx.taskAssignee.deleteMany({ where: { taskId: internalTaskId } });
        if (dto.assigneeIds.length) {
          await tx.taskAssignee.createMany({
            data: dto.assigneeIds.map((userId) => ({
              taskId: internalTaskId,
              userId,
            })),
          });
        }
      }
      if (dto.dependsOnIds !== undefined && resolvedDependsOnTaskIds) {
        await this.replaceTaskDependencies(tx, {
          taskId: internalTaskId,
          projectId: existing.projectId,
          dependsOnTaskIds: resolvedDependsOnTaskIds,
        });
      }
      if (dto.referenceIds !== undefined && resolvedReferenceTaskIds) {
        await this.replaceTaskReferences(tx, {
          taskId: internalTaskId,
          referenceTaskIds: resolvedReferenceTaskIds,
          createdById: session.id,
        });
      }
      const t = await tx.task.update({
        where: { id: internalTaskId },
        data: {
          title: dto.title,
          description: dto.description,
          type: dto.type,
          status: dto.status,
          priority: dto.priority,
          ...(dto.sprintId !== undefined ? { sprintId: dto.sprintId } : {}),
          epicId: dto.epicId,
          parentTaskId: dto.parentTaskId,
          storyPoints: dto.storyPoints,
          startDate: dto.startDate ? new Date(dto.startDate) : dto.startDate,
          dueDate: dto.dueDate ? new Date(dto.dueDate) : dto.dueDate,
          tags: dto.tags,
          ...(dto.clientUserId !== undefined ? { clientUserId: dto.clientUserId } : {}),
          ...(dto.pmReporterId !== undefined ? { pmReporterId: dto.pmReporterId } : {}),
          completedAt:
            dto.status === 'done' || dto.status === 'completed'
              ? new Date()
              : dto.status
                ? null
                : undefined,
        },
        select: { id: true, title: true, projectId: true, status: true },
      });
      if (dto.status !== undefined && dto.status !== existing.status) {
        const newCol = taskStatusToKanbanColumn(dto.status);
        const oldCol = taskStatusToKanbanColumn(existing.status);
        if (isParkingLotKanbanColumn(newCol) && oldCol !== newCol) {
          await tx.taskStatusLog.create({
            data: {
              taskId: internalTaskId,
              status:
                newCol === 'on_hold'
                  ? TaskStatusLogStatus.ON_HOLD
                  : TaskStatusLogStatus.CANCELLED,
              reason: dto.reason!.trim(),
              createdById: session.id,
            },
          });
        }
      }
      const normTagKey = (tags: string[] | null | undefined) =>
        [...(tags ?? [])]
          .map((x) => x.trim())
          .filter(Boolean)
          .sort()
          .join('|');
      const sortedIds = (ids: string[]) => [...ids].sort().join(',');

      const changedFields: TaskUpdateActivityChanges = {};
      if (dto.status !== undefined && dto.status !== existing.status) {
        changedFields.status = { before: existing.status, after: dto.status };
      }
      if (dto.priority !== undefined && dto.priority !== existing.priority) {
        changedFields.priority = {
          before: existing.priority,
          after: dto.priority,
        };
      }
      if (dto.type !== undefined && dto.type !== existing.type) {
        changedFields.type = { before: existing.type, after: dto.type };
      }
      if (dto.title !== undefined && dto.title !== existing.title) {
        changedFields.title = { before: existing.title, after: dto.title };
      }
      if (dto.sprintId !== undefined && dto.sprintId !== existing.sprintId) {
        changedFields.sprintId = {
          before: existing.sprintId,
          after: dto.sprintId,
        };
      }
      if (dto.description !== undefined) {
        const b = existing.description ?? '';
        const a = dto.description ?? '';
        if (b !== a) {
          changedFields.description = { before: b, after: a };
        }
      }
      if (dto.epicId !== undefined && dto.epicId !== existing.epicId) {
        changedFields.epicId = { before: existing.epicId, after: dto.epicId };
      }
      if (
        dto.parentTaskId !== undefined &&
        dto.parentTaskId !== existing.parentTaskId
      ) {
        changedFields.parentTaskId = {
          before: existing.parentTaskId,
          after: dto.parentTaskId,
        };
      }
      if (
        dto.storyPoints !== undefined &&
        dto.storyPoints !== existing.storyPoints
      ) {
        changedFields.storyPoints = {
          before: existing.storyPoints,
          after: dto.storyPoints,
        };
      }
      if (dto.startDate !== undefined) {
        const after = dto.startDate ? new Date(dto.startDate) : null;
        const bMs = existing.startDate ? existing.startDate.getTime() : null;
        const aMs = after ? after.getTime() : null;
        if (bMs !== aMs) {
          changedFields.startDate = {
            before: existing.startDate?.toISOString() ?? null,
            after: after?.toISOString() ?? null,
          };
        }
      }
      if (dto.dueDate !== undefined) {
        const after = dto.dueDate ? new Date(dto.dueDate) : null;
        const bMs = existing.dueDate ? existing.dueDate.getTime() : null;
        const aMs = after ? after.getTime() : null;
        if (bMs !== aMs) {
          changedFields.dueDate = {
            before: existing.dueDate?.toISOString() ?? null,
            after: after?.toISOString() ?? null,
          };
        }
      }
      if (
        dto.tags !== undefined &&
        normTagKey(dto.tags) !== normTagKey(existing.tags)
      ) {
        changedFields.tags = {
          before: existing.tags ?? [],
          after: dto.tags ?? [],
        };
      }
      if (dto.assigneeIds !== undefined) {
        const beforeIds = existing.assignees.map((x) => x.userId);
        if (sortedIds(beforeIds) !== sortedIds(dto.assigneeIds)) {
          changedFields.assignees = {
            before: beforeIds,
            after: dto.assigneeIds,
          };
        }
      }
      if (dto.dependsOnIds !== undefined && resolvedDependsOnTaskIds) {
        const beforeDepIds = existing.dependsOn.map((d) => d.dependsOnId);
        const afterDepIds = resolvedDependsOnTaskIds;
        if (sortedIds(beforeDepIds) !== sortedIds(afterDepIds)) {
          changedFields.dependsOnIds = {
            before: beforeDepIds,
            after: afterDepIds,
          };
        }
      }
      if (dto.referenceIds !== undefined && resolvedReferenceTaskIds) {
        const beforeRefIds = existing.references.map((r) => r.referenceId);
        const afterRefIds = resolvedReferenceTaskIds;
        if (sortedIds(beforeRefIds) !== sortedIds(afterRefIds)) {
          changedFields.referenceIds = {
            before: beforeRefIds,
            after: afterRefIds,
          };
        }
      }
      if (
        dto.clientUserId !== undefined &&
        dto.clientUserId !== existing.clientUserId
      ) {
        changedFields.clientUserId = {
          before: existing.clientUserId,
          after: dto.clientUserId,
        };
      }
      if (
        dto.pmReporterId !== undefined &&
        dto.pmReporterId !== existing.pmReporterId
      ) {
        changedFields.pmReporterId = {
          before: existing.pmReporterId,
          after: dto.pmReporterId,
        };
      }

      await this.activityLog.log(tx, {
        projectId: t.projectId,
        entityType: 'task',
        entityId: t.id,
        entityName: t.title,
        action: 'updated',
        actor: this.actor(session),
        changes: Object.keys(changedFields).length > 0
          ? (changedFields as unknown as Prisma.InputJsonValue)
          : undefined,
      });

      const { actorAvatar, projectName } = await this.resolveNotificationContext(
        tx,
        session,
        t.projectId,
      );
      const notifBase = this.taskNotificationBase(
        session,
        actorAvatar,
        t,
        projectName,
      );
      const notificationRows: NotificationRow[] = [];

      if (dto.assigneeIds !== undefined) {
        const beforeIds = existing.assignees.map((x) => x.userId);
        if (sortedIds(beforeIds) !== sortedIds(dto.assigneeIds)) {
          const beforeSet = new Set(beforeIds);
          const newlyAssigned = dto.assigneeIds.filter(
            (uid) => !beforeSet.has(uid),
          );
          const recipients = await this.filterRecipientsByProjectMember(
            tx,
            t.projectId,
            newlyAssigned,
            session.id,
          );
          for (const userId of recipients) {
            notificationRows.push({
              ...notifBase,
              userId,
              action: 'assigned',
              message: `${session.name} assigned task "${t.title}" to you`,
            });
          }
        }
      }

      if (dto.status !== undefined && dto.status !== existing.status) {
        const assigneeIds =
          dto.assigneeIds !== undefined
            ? dto.assigneeIds
            : existing.assignees.map((x) => x.userId);
        const recipients = await this.filterRecipientsByProjectMember(
          tx,
          t.projectId,
          [...assigneeIds, existing.reporterId],
          session.id,
        );
        const statusLabel = this.taskStatusLabel(dto.status);
        for (const userId of recipients) {
          notificationRows.push({
            ...notifBase,
            userId,
            action: 'status_changed',
            message: `${session.name} changed status of "${t.title}" to ${statusLabel}`,
          });
        }
      }

      if (dto.dueDate !== undefined) {
        const after = dto.dueDate ? new Date(dto.dueDate) : null;
        const bMs = existing.dueDate ? existing.dueDate.getTime() : null;
        const aMs = after ? after.getTime() : null;
        if (bMs !== aMs) {
          const assigneeIds =
            dto.assigneeIds !== undefined
              ? dto.assigneeIds
              : existing.assignees.map((x) => x.userId);
          const recipients = await this.filterRecipientsByProjectMember(
            tx,
            t.projectId,
            assigneeIds,
            session.id,
          );
          const dateLabel = this.formatNotificationDueDate(after);
          for (const userId of recipients) {
            notificationRows.push({
              ...notifBase,
              userId,
              action: 'due_date_changed',
              message: `${session.name} updated due date of "${t.title}" to ${dateLabel}`,
            });
          }
        }
      }

      await this.notifications.createMany(tx, notificationRows);
      await recalcProjectProgress(tx, t.projectId);
      return t;
    });
  }

  async remove(session: { id: string; name: string; role: string }, id: string) {
    const lookupKey = id.trim();
    const existing = await this.prisma.task.findFirst({
      where: {
        deletedAt: null,
        OR: [{ id: lookupKey }, { shareToken: lookupKey }],
      },
      select: { id: true, projectId: true, title: true },
    });
    if (!existing) throw new NotFoundException();
    const internalTaskId = existing.id;
    await assertProjectAccess(this.prisma, session.id, session.role, existing.projectId);
    this.assertPlanningMutableRole(session.role);
    await this.prisma.$transaction(async (tx) => {
      const subtreeIds = await this.collectActiveSubtreeIds(tx, internalTaskId);
      if (subtreeIds.length === 0) return;
      const rows = await tx.task.findMany({
        where: { id: { in: subtreeIds } },
        select: { id: true, title: true, taskNumber: true },
      });
      const proj = await tx.project.findUnique({
        where: { id: existing.projectId },
        select: { code: true },
      });
      const code = proj?.code ?? '';
      const pad = (n: number) => String(n).padStart(4, '0');
      const publicCodes = rows.map((r) =>
        code ? `${code}-${pad(r.taskNumber)}` : `#${r.taskNumber}`,
      );
      const removedAt = new Date();
      await tx.task.updateMany({
        where: { id: { in: subtreeIds } },
        data: { deletedAt: removedAt },
      });
      await this.compactTaskNumbersForProject(tx, existing.projectId);
      await this.activityLog.log(tx, {
        projectId: existing.projectId,
        entityType: 'task',
        entityId: internalTaskId,
        entityName: existing.title,
        action: 'deleted',
        actor: this.actor(session),
        metadata: {
          softDelete: true,
          removedTaskIds: subtreeIds,
          displayIdsBefore: publicCodes,
        },
      });
    });
    await recalcProjectProgress(this.prisma, existing.projectId);
    return { ok: true };
  }

  async bulkUpdate(
    session: { id: string; name: string; role: string },
    body: BulkUpdateDto,
  ) {
    this.assertPlanningMutableRole(session.role);
    const first = await this.prisma.task.findFirst({
      where: { id: { in: body.ids }, deletedAt: null },
      select: { projectId: true },
    });
    if (!first) throw new BadRequestException('No tasks');
    await assertProjectAccess(this.prisma, session.id, session.role, first.projectId);
    const sameProject = await this.prisma.task.count({
      where: {
        id: { in: body.ids },
        projectId: { not: first.projectId },
        deletedAt: null,
      },
    });
    if (sameProject) throw new BadRequestException('Tasks must share project');
    const patch: Prisma.TaskUpdateManyMutationInput = {};
    if (body.status !== undefined) patch.status = body.status;
    if (body.priority !== undefined) patch.priority = body.priority;
    if (body.sprintId !== undefined) {
      (patch as { sprintId?: string | null }).sprintId = body.sprintId;
    }

    // Fetch affected tasks for audit log
    const affectedTasks = await this.prisma.task.findMany({
      where: { id: { in: body.ids }, deletedAt: null },
      select: { id: true, title: true, status: true, priority: true, sprintId: true },
    });

    if (body.status !== undefined) {
      const effectiveRole = await resolveEffectiveRole(
        this.prisma,
        session.id,
        session.role,
      );
      if (!isAdminRole(effectiveRole)) {
        const hasCompleted = affectedTasks.some(
          (t) => taskStatusToKanbanColumn(t.status) === 'completed',
        );
        if (hasCompleted) {
          throw new ForbiddenException(
            'Task yang sudah completed tidak dapat diubah statusnya',
          );
        }
      }
    }

    let bulkSoftDeletedCount = 0;
    await this.prisma.$transaction(async (tx) => {
      if (body.action === 'delete') {
        const idSet = new Set<string>();
        for (const tid of body.ids) {
          for (const sid of await this.collectActiveSubtreeIds(tx, tid)) {
            idSet.add(sid);
          }
        }
        const allIds = [...idSet];
        const rows = await tx.task.findMany({
          where: { id: { in: allIds } },
          select: { id: true, title: true, taskNumber: true },
        });
        const proj = await tx.project.findUnique({
          where: { id: first.projectId },
          select: { code: true },
        });
        const code = proj?.code ?? '';
        const pad = (n: number) => String(n).padStart(4, '0');
        const displayBefore = rows.map((r) =>
          code ? `${code}-${pad(r.taskNumber)}` : `#${r.taskNumber}`,
        );
        const removedAt = new Date();
        await tx.task.updateMany({
          where: { id: { in: allIds } },
          data: { deletedAt: removedAt },
        });
        await this.compactTaskNumbersForProject(tx, first.projectId);
        await this.activityLog.log(tx, {
          projectId: first.projectId,
          entityType: 'task',
          entityId: 'bulk',
          entityName: `${allIds.length} task dihapus (soft delete)`,
          action: 'bulk_deleted',
          actor: this.actor(session),
          metadata: {
            softDelete: true,
            count: allIds.length,
            taskIds: allIds,
            displayIdsBefore: displayBefore,
          },
          changes: { tasks: rows.map((t) => ({ id: t.id, title: t.title })) },
        });
        bulkSoftDeletedCount = allIds.length;
        return;
      }
      if (Object.keys(patch).length === 0) {
        throw new BadRequestException('No fields to update');
      }
      await tx.task.updateMany({
        where: { id: { in: body.ids }, deletedAt: null },
        data: patch,
      });
      await this.activityLog.log(tx, {
        projectId: first.projectId,
        entityType: 'task',
        entityId: 'bulk',
        entityName: `${body.ids.length} task diperbarui`,
        action: 'bulk_updated',
        actor: this.actor(session),
        metadata: { count: body.ids.length, taskIds: body.ids },
        changes: {
          patch,
          tasks: affectedTasks.map((t) => ({
            id: t.id,
            title: t.title,
            before: { status: t.status, priority: t.priority, sprintId: t.sprintId },
          })),
        },
      });
    });
    await recalcProjectProgress(this.prisma, first.projectId);
    if (body.action === 'delete') {
      return { ok: true, deleted: bulkSoftDeletedCount };
    }
    return { ok: true, updated: body.ids.length };
  }

  async exportCsv(userId: string, role: string, projectId: string) {
    const effectiveRole = await assertProjectAccess(
      this.prisma,
      userId,
      role,
      projectId,
    );
    if (
      effectiveRole === 'viewer' ||
      effectiveRole === 'client' ||
      effectiveRole === 'developer'
    ) {
      throw new ForbiddenException();
    }
    const rows = await this.prisma.task.findMany({
      where: { projectId, deletedAt: null },
      select: {
        title: true,
        status: true,
        priority: true,
        type: true,
        storyPoints: true,
        dueDate: true,
        timeLogged: true,
      },
      orderBy: { title: 'asc' },
    });
    const header = [
      'Title',
      'Status',
      'Priority',
      'Type',
      'Points',
      'Due',
      'Hours',
    ];
    const lines = [
      header.join(','),
      ...rows.map((r) =>
        [
          `"${(r.title || '').replace(/"/g, '""')}"`,
          r.status,
          r.priority,
          formatTaskTypeLabel(r.type),
          r.storyPoints ?? '',
          r.dueDate ? r.dueDate.toISOString() : '',
          r.timeLogged ?? '',
        ].join(','),
      ),
    ];
    return lines.join('\n');
  }

  /** Samakan perilaku dengan `getById`: `id` internal atau `shareToken`. */
  private async resolveTaskForScopedRoutes(
    lookupKey: string,
  ): Promise<{ id: string; projectId: string } | null> {
    const key = lookupKey.trim();
    if (!key) return null;
    return this.prisma.task.findFirst({
      where: {
        deletedAt: null,
        OR: [{ id: key }, { shareToken: key }],
      },
      select: { id: true, projectId: true },
    });
  }

  async addComment(
    session: { id: string; name: string; role: string },
    taskLookup: string,
    dto: CreateTaskCommentDto,
  ) {
    const t = await this.resolveTaskForScopedRoutes(taskLookup);
    if (!t) throw new NotFoundException();
    const effectiveRole = await assertProjectAccess(this.prisma, session.id, session.role, t.projectId);
    await this.assertTaskCommentCollaboration(session, t.id, effectiveRole);
    const text = (dto.content ?? '').trim();
    const attIn = dto.attachments ?? [];
    if (!text && attIn.length === 0) {
      throw new BadRequestException('Komentar harus berisi teks atau setidaknya satu lampiran');
    }
    const previewLabel =
      text.length > 0
        ? this.clipCommentAuditPreview(text)
        : attIn.length > 0
          ? '(hanya lampiran)'
          : '(tanpa teks)';

    const taskMeta = await this.prisma.task.findUnique({
      where: { id: t.id },
      select: {
        id: true,
        title: true,
        projectId: true,
        reporterId: true,
        assignees: { select: { userId: true } },
        project: { select: { name: true } },
      },
    });
    if (!taskMeta) throw new NotFoundException();

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.taskComment.create({
        data: {
          taskId: t.id,
          authorId: session.id,
          content: text,
          ...(attIn.length > 0
            ? {
                attachments: {
                  create: attIn.map((a) => ({
                    url: a.url,
                    name: a.name,
                    mimeType: a.mimeType ?? null,
                    size: a.size ?? null,
                  })),
                },
              }
            : {}),
        },
        select: {
          id: true,
          content: true,
          createdAt: true,
          editedAt: true,
          authorId: true,
          attachments: {
            orderBy: { createdAt: 'asc' },
            select: {
              id: true,
              url: true,
              name: true,
              mimeType: true,
              size: true,
              createdAt: true,
            },
          },
        },
      });

      await this.activityLog.log(tx, {
        projectId: t.projectId,
        entityType: 'task',
        entityId: t.id,
        entityName: previewLabel,
        action: 'comment_created',
        actor: this.actor(session),
        metadata: { commentId: created.id, attachmentCount: attIn.length },
      });

      const commentAuthors = await tx.taskComment.findMany({
        where: { taskId: t.id, deletedAt: null },
        select: { authorId: true },
        distinct: ['authorId'],
      });
      const recipients = await this.filterRecipientsByProjectMember(
        tx,
        taskMeta.projectId,
        [
          taskMeta.reporterId,
          ...taskMeta.assignees.map((a) => a.userId),
          ...commentAuthors.map((c) => c.authorId),
        ],
        session.id,
      );
      const actorAvatar = await this.resolveActorAvatar(tx, session.id);
      const notifBase = this.taskNotificationBase(
        session,
        actorAvatar,
        taskMeta,
        taskMeta.project.name,
      );
      await this.notifications.createMany(
        tx,
        recipients.map((userId) => ({
          ...notifBase,
          userId,
          action: 'comment_created',
          message: `${session.name} commented on task "${taskMeta.title}"`,
        })),
      );

      return created;
    });
  }

  async listComments(userId: string, role: string, taskLookup: string) {
    const t = await this.resolveTaskForScopedRoutes(taskLookup);
    if (!t) throw new NotFoundException();
    await assertProjectAccess(this.prisma, userId, role, t.projectId);
    const comments = await this.prisma.taskComment.findMany({
      where: { taskId: t.id, deletedAt: null },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        content: true,
        createdAt: true,
        editedAt: true,
        authorId: true,
        attachments: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            url: true,
            name: true,
            mimeType: true,
            size: true,
          },
        },
      },
    });
    if (comments.length === 0) return [];
    const authorIds = [...new Set(comments.map((c) => c.authorId))];
    const authors = await this.prisma.user.findMany({
      where: { id: { in: authorIds } },
      select: { id: true, name: true, image: true },
    });
    const byId = new Map(authors.map((a) => [a.id, a]));
    return comments.map((c) => ({
      ...c,
      author:
        byId.get(c.authorId) ?? {
          id: c.authorId,
          name: 'Unknown',
          image: null as string | null,
        },
    }));
  }

  async listCommentAudit(userId: string, role: string, taskLookup: string) {
    const r = role.trim().toLowerCase();
    if (r !== 'admin' && r !== 'administrator') {
      throw new ForbiddenException();
    }
    const resolved = await this.resolveTaskForScopedRoutes(taskLookup);
    if (!resolved) throw new NotFoundException();
    await assertProjectAccess(this.prisma, userId, role, resolved.projectId);
    return this.prisma.activityLog.findMany({
      where: {
        projectId: resolved.projectId,
        entityType: 'task',
        entityId: resolved.id,
        action: {
          in: ['comment_created', 'comment_updated', 'comment_deleted'],
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        action: true,
        actorName: true,
        entityName: true,
        changes: true,
        createdAt: true,
      },
    });
  }

  async updateComment(
    session: { id: string; name: string; role: string },
    taskLookup: string,
    commentId: string,
    dto: UpdateTaskCommentDto,
  ) {
    const resolved = await this.resolveTaskForScopedRoutes(taskLookup);
    if (!resolved) throw new NotFoundException();
    const taskId = resolved.id;
    const c = await this.prisma.taskComment.findFirst({
      where: { id: commentId, taskId, deletedAt: null },
      select: {
        taskId: true,
        authorId: true,
        content: true,
        task: { select: { projectId: true } },
        _count: { select: { attachments: true } },
      },
    });
    if (!c || c.taskId !== taskId) throw new NotFoundException();
    const effectiveRole = await assertProjectAccess(this.prisma, session.id, session.role, c.task.projectId);
    await this.assertTaskCommentCollaboration(session, taskId, effectiveRole);
    if (c.authorId !== session.id) throw new ForbiddenException();

    const trimmed = (dto.content ?? '').trim();
    if (!trimmed && c._count.attachments === 0) {
      throw new BadRequestException(
        'Komentar harus berisi teks atau setidaknya satu lampiran',
      );
    }
    if (trimmed === (c.content ?? '').trim()) {
      return this.prisma.taskComment.findFirst({
        where: { id: commentId },
        select: {
          id: true,
          content: true,
          createdAt: true,
          editedAt: true,
          authorId: true,
          attachments: {
            orderBy: { createdAt: 'asc' },
            select: {
              id: true,
              url: true,
              name: true,
              mimeType: true,
              size: true,
            },
          },
        },
      });
    }

    const prevNorm = this.clipCommentAuditPreview(c.content ?? '');
    const nextNorm = this.clipCommentAuditPreview(trimmed);
    const changes: TaskUpdateActivityChanges = {
      content: { before: prevNorm, after: nextNorm },
    };

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.taskComment.update({
        where: { id: commentId },
        data: { content: trimmed, editedAt: new Date() },
        select: {
          id: true,
          content: true,
          createdAt: true,
          editedAt: true,
          authorId: true,
          attachments: {
            orderBy: { createdAt: 'asc' },
            select: {
              id: true,
              url: true,
              name: true,
              mimeType: true,
              size: true,
            },
          },
        },
      });

      await this.activityLog.log(tx, {
        projectId: c.task.projectId,
        entityType: 'task',
        entityId: taskId,
        entityName: nextNorm,
        action: 'comment_updated',
        actor: this.actor(session),
        changes: changes as unknown as Prisma.InputJsonValue,
        metadata: { commentId },
      });

      return updated;
    });
  }

  async removeComment(
    session: { id: string; name: string; role: string },
    taskLookup: string,
    commentId: string,
  ) {
    const resolved = await this.resolveTaskForScopedRoutes(taskLookup);
    if (!resolved) throw new NotFoundException();
    const taskId = resolved.id;
    const c = await this.prisma.taskComment.findFirst({
      where: { id: commentId, taskId, deletedAt: null },
      select: {
        authorId: true,
        content: true,
        task: { select: { projectId: true } },
      },
    });
    if (!c) throw new NotFoundException();
    const effectiveRole = await assertProjectAccess(this.prisma, session.id, session.role, c.task.projectId);
    await this.assertTaskCommentCollaboration(session, taskId, effectiveRole);
    if (c.authorId !== session.id) {
      throw new ForbiddenException();
    }
    const clipped = this.clipCommentAuditPreview(c.content ?? '', 120);
    await this.prisma.$transaction(async (tx) => {
      await tx.taskComment.update({
        where: { id: commentId },
        data: { deletedAt: new Date() },
      });
      await this.activityLog.log(tx, {
        projectId: c.task.projectId,
        entityType: 'task',
        entityId: taskId,
        entityName: clipped !== '(tanpa teks)' ? clipped : '(komentar)',
        action: 'comment_deleted',
        actor: this.actor(session),
        metadata: { softDelete: true, taskId, commentId },
      });
    });
    return { ok: true };
  }

  async addChecklistGroup(
    session: { id: string; role: string },
    taskLookup: string,
    dto: CreateChecklistGroupDto,
  ) {
    const t = await this.resolveTaskForScopedRoutes(taskLookup);
    if (!t) throw new NotFoundException();
    const taskId = t.id;
    const effectiveRole = await assertProjectAccess(this.prisma, session.id, session.role, t.projectId);
    await this.assertCollaborativeTaskMutation(session, taskId, effectiveRole);
    const maxOrder = await this.prisma.taskChecklistGroup.aggregate({
      where: { taskId, deletedAt: null },
      _max: { order: true },
    });
    const order = dto.order ?? (maxOrder._max.order ?? -1) + 1;
    const title =
      dto.title?.trim() ||
      `Checklist ${(await this.prisma.taskChecklistGroup.count({ where: { taskId, deletedAt: null } })) + 1}`;
    return this.prisma.taskChecklistGroup.create({
      data: { taskId, title, order },
    });
  }

  async updateChecklistGroup(
    session: { id: string; name: string; role: string },
    taskLookup: string,
    groupId: string,
    dto: UpdateChecklistGroupDto,
  ) {
    const resolved = await this.resolveTaskForScopedRoutes(taskLookup);
    if (!resolved) throw new NotFoundException();
    const taskId = resolved.id;
    const row = await this.prisma.taskChecklistGroup.findFirst({
      where: { id: groupId, taskId, deletedAt: null },
      select: {
        title: true,
        order: true,
        task: { select: { projectId: true } },
      },
    });
    if (!row) throw new NotFoundException();
    const effectiveRole = await assertProjectAccess(
      this.prisma,
      session.id,
      session.role,
      row.task.projectId,
    );
    await this.assertCollaborativeTaskMutation(session, taskId, effectiveRole);
    if (dto.title === undefined && dto.order === undefined) {
      throw new BadRequestException('Tidak ada field untuk diperbarui.');
    }

    const nextTitle =
      dto.title !== undefined ? dto.title.trim() : undefined;
    if (nextTitle !== undefined && !nextTitle) {
      throw new BadRequestException('Nama checklist tidak boleh kosong.');
    }

    const titleChanged =
      nextTitle !== undefined && nextTitle !== row.title;
    const orderChanged =
      dto.order !== undefined && dto.order !== row.order;

    if (!titleChanged && !orderChanged) {
      return this.prisma.taskChecklistGroup.findFirst({
        where: { id: groupId },
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.taskChecklistGroup.update({
        where: { id: groupId },
        data: {
          ...(nextTitle !== undefined && { title: nextTitle }),
          ...(dto.order !== undefined && { order: dto.order }),
        },
      });

      if (titleChanged && nextTitle !== undefined) {
        const changes: TaskUpdateActivityChanges = {
          title: { before: row.title, after: nextTitle },
        };
        await this.activityLog.log(tx, {
          projectId: row.task.projectId,
          entityType: 'task',
          entityId: taskId,
          entityName: nextTitle,
          action: 'checklist_renamed',
          actor: this.actor(session),
          changes: changes as unknown as Prisma.InputJsonValue,
          metadata: {
            checklistId: groupId,
            oldName: row.title,
            newName: nextTitle,
          },
        });
      }

      return updated;
    });
  }

  async removeChecklistGroup(
    session: { id: string; role: string },
    taskLookup: string,
    groupId: string,
  ) {
    const resolved = await this.resolveTaskForScopedRoutes(taskLookup);
    if (!resolved) throw new NotFoundException();
    const taskId = resolved.id;
    const row = await this.prisma.taskChecklistGroup.findFirst({
      where: { id: groupId, taskId, deletedAt: null },
      select: { task: { select: { projectId: true } } },
    });
    if (!row) throw new NotFoundException();
    const effectiveRole = await assertProjectAccess(
      this.prisma,
      session.id,
      session.role,
      row.task.projectId,
    );
    await this.assertCollaborativeTaskMutation(session, taskId, effectiveRole);
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.taskChecklistGroup.update({
        where: { id: groupId },
        data: { deletedAt: now },
      }),
      this.prisma.taskChecklistItem.updateMany({
        where: { groupId, deletedAt: null },
        data: { deletedAt: now },
      }),
    ]);
    return { ok: true };
  }

  async addChecklist(
    session: { id: string; role: string },
    taskLookup: string,
    dto: CreateChecklistDto,
  ) {
    const t = await this.resolveTaskForScopedRoutes(taskLookup);
    if (!t) throw new NotFoundException();
    const taskId = t.id;
    const effectiveRole = await assertProjectAccess(this.prisma, session.id, session.role, t.projectId);
    await this.assertCollaborativeTaskMutation(session, taskId, effectiveRole);
    const g = await this.prisma.taskChecklistGroup.findFirst({
      where: { id: dto.groupId, taskId, deletedAt: null },
      select: { id: true },
    });
    if (!g) throw new NotFoundException();
    const maxOrder = await this.prisma.taskChecklistItem.aggregate({
      where: { groupId: dto.groupId, deletedAt: null },
      _max: { order: true },
    });
    const order = dto.order ?? (maxOrder._max.order ?? -1) + 1;
    return this.prisma.taskChecklistItem.create({
      data: {
        taskId,
        groupId: dto.groupId,
        text: dto.text,
        order,
      },
    });
  }

  async updateChecklist(
    session: { id: string; role: string },
    taskLookup: string,
    checklistId: string,
    dto: UpdateChecklistDto,
  ) {
    const resolved = await this.resolveTaskForScopedRoutes(taskLookup);
    if (!resolved) throw new NotFoundException();
    const taskId = resolved.id;
    const row = await this.prisma.taskChecklistItem.findFirst({
      where: { id: checklistId, taskId, deletedAt: null },
      select: { taskId: true, task: { select: { projectId: true } } },
    });
    if (!row || row.taskId !== taskId) throw new NotFoundException();
    const effectiveRole = await assertProjectAccess(this.prisma, session.id, session.role, row.task.projectId);
    await this.assertCollaborativeTaskMutation(session, taskId, effectiveRole);
    if (
      dto.text === undefined &&
      dto.done === undefined &&
      dto.order === undefined
    ) {
      throw new BadRequestException('Tidak ada field untuk diperbarui.');
    }
    const data: Prisma.TaskChecklistItemUpdateInput = {
      ...(dto.text !== undefined && { text: dto.text }),
      ...(dto.done !== undefined && { done: dto.done }),
      ...(dto.order !== undefined && { order: dto.order }),
    };
    return this.prisma.taskChecklistItem.update({
      where: { id: checklistId },
      data,
    });
  }

  async removeChecklist(
    session: { id: string; role: string },
    taskLookup: string,
    checklistId: string,
  ) {
    const resolved = await this.resolveTaskForScopedRoutes(taskLookup);
    if (!resolved) throw new NotFoundException();
    const taskId = resolved.id;
    const row = await this.prisma.taskChecklistItem.findFirst({
      where: { id: checklistId, taskId, deletedAt: null },
      select: { taskId: true, task: { select: { projectId: true } } },
    });
    if (!row || row.taskId !== taskId) throw new NotFoundException();
    const effectiveRole = await assertProjectAccess(this.prisma, session.id, session.role, row.task.projectId);
    await this.assertCollaborativeTaskMutation(session, taskId, effectiveRole);
    await this.prisma.taskChecklistItem.update({
      where: { id: checklistId },
      data: { deletedAt: new Date() },
    });
    return { ok: true };
  }

  async logTime(
    session: { id: string; role: string },
    taskLookup: string,
    dto: LogTimeDto,
  ) {
    const key = taskLookup.trim();
    const t = await this.prisma.task.findFirst({
      where: {
        deletedAt: null,
        OR: [{ id: key }, { shareToken: key }],
      },
      select: { id: true, projectId: true, timeLogged: true },
    });
    if (!t) throw new NotFoundException();
    const taskId = t.id;
    const effectiveRole = await assertProjectAccess(this.prisma, session.id, session.role, t.projectId);
    await this.assertCollaborativeTaskMutation(session, taskId, effectiveRole);
    return this.prisma.task.update({
      where: { id: taskId },
      data: { timeLogged: (t.timeLogged ?? 0) + dto.hours },
      select: { id: true, timeLogged: true },
    });
  }

  async addAttachment(
    session: { id: string; role: string },
    taskLookup: string,
    body: { url: string; name: string; mimeType?: string; size?: number },
  ) {
    const t = await this.resolveTaskForScopedRoutes(taskLookup);
    if (!t) throw new NotFoundException();
    const taskId = t.id;
    const effectiveRole = await assertProjectAccess(this.prisma, session.id, session.role, t.projectId);
    await this.assertCollaborativeTaskMutation(session, taskId, effectiveRole);
    const name = body.name.trim();
    if (!name) throw new BadRequestException('Nama lampiran wajib diisi');
    const url = assertAndNormalizeTaskAttachmentUrl(body.url);
    return this.prisma.taskAttachment.create({
      data: {
        taskId,
        url,
        name,
        mimeType: body.mimeType,
        size: body.size,
      },
    });
  }

  async updateAttachment(
    session: { id: string; role: string },
    taskLookup: string,
    attachmentId: string,
    dto: PatchTaskAttachmentDto,
  ) {
    if (dto.url === undefined && dto.name === undefined) {
      throw new BadRequestException('Tidak ada perubahan');
    }
    const resolved = await this.resolveTaskForScopedRoutes(taskLookup);
    if (!resolved) throw new NotFoundException();
    const taskId = resolved.id;
    const a = await this.prisma.taskAttachment.findFirst({
      where: { id: attachmentId, taskId, deletedAt: null },
      select: { taskId: true, task: { select: { projectId: true } } },
    });
    if (!a || a.taskId !== taskId) throw new NotFoundException();
    const effectiveRole = await assertProjectAccess(
      this.prisma,
      session.id,
      session.role,
      a.task.projectId,
    );
    await this.assertCollaborativeTaskMutation(session, taskId, effectiveRole);

    const data: Prisma.TaskAttachmentUpdateInput = {};
    if (dto.url !== undefined) {
      data.url = assertAndNormalizeTaskAttachmentUrl(dto.url);
      data.mimeType = null;
      data.size = null;
    }
    if (dto.name !== undefined) {
      const name = dto.name.trim();
      if (!name) throw new BadRequestException('Nama lampiran tidak boleh kosong');
      data.name = name;
    }

    return this.prisma.taskAttachment.update({
      where: { id: attachmentId },
      data,
    });
  }

  async removeAttachment(
    session: { id: string; role: string },
    taskLookup: string,
    attachmentId: string,
  ) {
    const resolved = await this.resolveTaskForScopedRoutes(taskLookup);
    if (!resolved) throw new NotFoundException();
    const taskId = resolved.id;
    const a = await this.prisma.taskAttachment.findFirst({
      where: { id: attachmentId, taskId, deletedAt: null },
      select: { taskId: true, task: { select: { projectId: true } } },
    });
    if (!a || a.taskId !== taskId) throw new NotFoundException();
    const effectiveRole = await assertProjectAccess(this.prisma, session.id, session.role, a.task.projectId);
    await this.assertCollaborativeTaskMutation(session, taskId, effectiveRole);
    await this.prisma.taskAttachment.update({
      where: { id: attachmentId },
      data: { deletedAt: new Date() },
    });
    return { ok: true };
  }

  /** Proyek aktif yang user terlibat — untuk dropdown transfer (exclude satu proyek opsional). */
  async listTransferTargets(
    userId: string,
    role: string,
    excludeProjectId?: string,
  ) {
    const accessible: Prisma.ProjectWhereInput =
      role === 'admin'
        ? { deletedAt: null }
        : { deletedAt: null, members: { some: { userId } } };

    const where: Prisma.ProjectWhereInput = {
      AND: [
        accessible,
        { status: { notIn: [...NON_TERMINAL_PROJECT_STATUSES] } },
        ...(excludeProjectId?.trim()
          ? [{ id: { not: excludeProjectId.trim() } }]
          : []),
      ],
    };

    return this.prisma.project.findMany({
      where,
      select: { id: true, name: true, code: true, status: true },
      orderBy: { name: 'asc' },
    });
  }

  async transferTasks(
    session: { id: string; name: string; role: string },
    dto: TransferTasksDto,
  ) {
    this.assertPlanningMutableRole(session.role);

    const taskIds = [...new Set(dto.taskIds.map((id) => id.trim()).filter(Boolean))];
    if (taskIds.length === 0) {
      throw new BadRequestException('No tasks selected');
    }

    const targetProjectId = dto.targetProjectId.trim();
    if (!targetProjectId) {
      throw new BadRequestException('Target project required');
    }

    const tasks = await this.prisma.task.findMany({
      where: { id: { in: taskIds }, deletedAt: null },
      select: {
        id: true,
        projectId: true,
        taskNumber: true,
        title: true,
        parentTaskId: true,
      },
      orderBy: [{ taskNumber: 'asc' }, { createdAt: 'asc' }],
    });
    if (tasks.length !== taskIds.length) {
      throw new BadRequestException('One or more tasks not found');
    }

    const sourceProjectId = tasks[0]!.projectId;
    if (tasks.some((t) => t.projectId !== sourceProjectId)) {
      throw new BadRequestException('Tasks must share the same source project');
    }
    if (sourceProjectId === targetProjectId) {
      throw new BadRequestException('Target project must differ from source');
    }

    await assertProjectAccess(
      this.prisma,
      session.id,
      session.role,
      sourceProjectId,
    );
    await assertProjectAccess(
      this.prisma,
      session.id,
      session.role,
      targetProjectId,
    );

    const targetProject = await this.prisma.project.findFirst({
      where: {
        id: targetProjectId,
        deletedAt: null,
        status: { notIn: [...NON_TERMINAL_PROJECT_STATUSES] },
      },
      select: { id: true, name: true, code: true },
    });
    if (!targetProject) {
      throw new BadRequestException(
        'Target project is not active or does not exist',
      );
    }

    const [sourceProject] = await Promise.all([
      this.prisma.project.findUnique({
        where: { id: sourceProjectId },
        select: { id: true, name: true, code: true },
      }),
    ]);
    if (!sourceProject) throw new NotFoundException();

    const taskIdSet = new Set(taskIds);
    const transferredAt = new Date();
    const pad = (n: number) => String(n).padStart(4, '0');

    await this.prisma.$transaction(async (tx) => {
      const agg = await tx.task.aggregate({
        where: { projectId: targetProjectId, deletedAt: null },
        _max: { taskNumber: true },
      });
      let nextNum = agg._max.taskNumber ?? 0;

      const displayIdsBefore = tasks.map((t) =>
        sourceProject.code
          ? `${sourceProject.code}-${pad(t.taskNumber)}`
          : `#${t.taskNumber}`,
      );

      for (const task of tasks) {
        nextNum += 1;
        await tx.task.update({
          where: { id: task.id },
          data: {
            projectId: targetProjectId,
            taskNumber: nextNum,
            sprintId: null,
            epicId: null,
            parentTaskId:
              task.parentTaskId && taskIdSet.has(task.parentTaskId)
                ? task.parentTaskId
                : null,
            transferredFromProjectId: sourceProjectId,
            transferredAt,
            transferredById: session.id,
          },
        });
      }

      await tx.task.updateMany({
        where: {
          parentTaskId: { in: taskIds },
          id: { notIn: taskIds },
          deletedAt: null,
          projectId: sourceProjectId,
        },
        data: { parentTaskId: null },
      });

      await tx.task.updateMany({
        where: {
          epicId: { in: taskIds },
          id: { notIn: taskIds },
          deletedAt: null,
          projectId: sourceProjectId,
        },
        data: { epicId: null },
      });

      const deps = await tx.taskDependency.findMany({
        where: {
          deletedAt: null,
          OR: [{ taskId: { in: taskIds } }, { dependsOnId: { in: taskIds } }],
        },
        select: { id: true, taskId: true, dependsOnId: true },
      });
      const depIdsToRemove = deps
        .filter(
          (d) =>
            !(taskIdSet.has(d.taskId) && taskIdSet.has(d.dependsOnId)),
        )
        .map((d) => d.id);
      if (depIdsToRemove.length > 0) {
        await tx.taskDependency.updateMany({
          where: { id: { in: depIdsToRemove } },
          data: { deletedAt: transferredAt },
        });
      }

      await this.compactTaskNumbersForProject(tx, sourceProjectId);

      const displayIdsAfter = tasks.map((_, i) => {
        const n = (agg._max.taskNumber ?? 0) + i + 1;
        return targetProject.code
          ? `${targetProject.code}-${pad(n)}`
          : `#${n}`;
      });

      await this.activityLog.log(tx, {
        projectId: sourceProjectId,
        entityType: 'task',
        entityId: taskIds.length === 1 ? taskIds[0]! : 'bulk',
        entityName:
          taskIds.length === 1
            ? (tasks[0]?.title ?? 'Task')
            : `${taskIds.length} task dipindahkan`,
        action: 'transferred_out',
        actor: this.actor(session),
        metadata: {
          targetProjectId,
          targetProjectName: targetProject.name,
          taskIds,
          displayIdsBefore,
          displayIdsAfter,
        },
      });

      await this.activityLog.log(tx, {
        projectId: targetProjectId,
        entityType: 'task',
        entityId: taskIds.length === 1 ? taskIds[0]! : 'bulk',
        entityName:
          taskIds.length === 1
            ? (tasks[0]?.title ?? 'Task')
            : `${taskIds.length} task diterima`,
        action: 'transferred_in',
        actor: this.actor(session),
        metadata: {
          sourceProjectId,
          sourceProjectName: sourceProject.name,
          taskIds,
          displayIdsBefore,
          displayIdsAfter,
        },
      });
    });

    await recalcProjectProgress(this.prisma, sourceProjectId);
    await recalcProjectProgress(this.prisma, targetProjectId);

    return {
      ok: true,
      transferred: taskIds.length,
      sourceProjectId,
      targetProjectId,
    };
  }

  async addDependency(
    session: { id: string; role: string },
    taskLookup: string,
    dto: CreateDependencyDto,
  ) {
    const t = await this.resolveTaskForScopedRoutes(taskLookup);
    if (!t) throw new NotFoundException();
    const taskId = t.id;
    await assertProjectAccess(this.prisma, session.id, session.role, t.projectId);
    this.assertPlanningMutableRole(session.role);
    const dep = await this.prisma.task.findFirst({
      where: {
        deletedAt: null,
        projectId: t.projectId,
        OR: [{ id: dto.dependsOnId }, { shareToken: dto.dependsOnId }],
      },
      select: { id: true, projectId: true },
    });
    if (!dep) {
      throw new BadRequestException(
        'Dependensi tidak valid atau task terkait telah dihapus',
      );
    }
    const dependsOnInternalId = dep.id;
    const ex = await this.prisma.taskDependency.findFirst({
      where: { taskId, dependsOnId: dependsOnInternalId },
    });
    if (ex) {
      return this.prisma.taskDependency.update({
        where: { id: ex.id },
        data: { deletedAt: null, type: dto.type ?? 'blocks' },
      });
    }
    return this.prisma.taskDependency.create({
      data: {
        taskId,
        dependsOnId: dependsOnInternalId,
        type: dto.type ?? 'blocks',
      },
    });
  }

  async removeDependency(
    session: { id: string; role: string },
    taskLookup: string,
    depId: string,
  ) {
    const resolved = await this.resolveTaskForScopedRoutes(taskLookup);
    if (!resolved) throw new NotFoundException();
    const taskId = resolved.id;
    const d = await this.prisma.taskDependency.findFirst({
      where: { id: depId, taskId, deletedAt: null },
      select: { taskId: true, task: { select: { projectId: true } } },
    });
    if (!d || d.taskId !== taskId) throw new NotFoundException();
    await assertProjectAccess(this.prisma, session.id, session.role, d.task.projectId);
    this.assertPlanningMutableRole(session.role);
    await this.prisma.taskDependency.update({
      where: { id: depId },
      data: { deletedAt: new Date() },
    });
    return { ok: true };
  }

  async listReferences(taskId: string) {
    return this.prisma.taskReference.findMany({
      where: {
        taskId,
        reference: { deletedAt: null },
      },
      orderBy: { createdAt: 'asc' },
      select: taskReferenceDetailSelect,
    });
  }

  async addReference(
    session: { id: string; role: string },
    taskLookup: string,
    dto: CreateTaskReferenceDto,
  ) {
    const t = await this.resolveTaskForScopedRoutes(taskLookup);
    if (!t) throw new NotFoundException();
    const taskId = t.id;
    const effectiveRole = await assertProjectAccess(
      this.prisma,
      session.id,
      session.role,
      t.projectId,
    );
    await this.assertCollaborativeTaskMutation(session, taskId, effectiveRole);

    const refKey = dto.referenceId.trim();
    if (!refKey) {
      throw new BadRequestException('referenceId wajib diisi');
    }

    const refTask = await this.prisma.task.findFirst({
      where: {
        deletedAt: null,
        OR: [{ id: refKey }, { shareToken: refKey }],
      },
      select: { id: true, projectId: true },
    });
    if (!refTask) {
      throw new BadRequestException(
        'Task referensi tidak valid atau telah dihapus',
      );
    }
    const referenceInternalId = refTask.id;
    if (referenceInternalId === taskId) {
      throw new BadRequestException('Task tidak dapat mereferensikan diri sendiri');
    }

    await assertProjectAccess(
      this.prisma,
      session.id,
      session.role,
      refTask.projectId,
    );

    const dup = await this.prisma.taskReference.findUnique({
      where: {
        taskId_referenceId: { taskId, referenceId: referenceInternalId },
      },
      select: { id: true },
    });
    if (dup) {
      throw new BadRequestException('Referensi ini sudah ditambahkan');
    }

    return this.prisma.taskReference.create({
      data: {
        taskId,
        referenceId: referenceInternalId,
        createdById: session.id,
      },
      select: taskReferenceDetailSelect,
    });
  }

  async removeReference(
    session: { id: string; role: string },
    taskLookup: string,
    referenceIdParam: string,
  ) {
    const resolved = await this.resolveTaskForScopedRoutes(taskLookup);
    if (!resolved) throw new NotFoundException();
    const taskId = resolved.id;
    const effectiveRole = await assertProjectAccess(
      this.prisma,
      session.id,
      session.role,
      resolved.projectId,
    );
    await this.assertCollaborativeTaskMutation(session, taskId, effectiveRole);

    const refKey = referenceIdParam.trim();
    const refTask = await this.prisma.task.findFirst({
      where: {
        deletedAt: null,
        OR: [{ id: refKey }, { shareToken: refKey }],
      },
      select: { id: true },
    });
    if (!refTask) throw new NotFoundException();

    const row = await this.prisma.taskReference.findUnique({
      where: {
        taskId_referenceId: { taskId, referenceId: refTask.id },
      },
      select: { id: true, createdById: true },
    });
    if (!row) throw new NotFoundException();

    const canRemove =
      row.createdById === session.id ||
      isAdminRole(effectiveRole) ||
      isPmRole(effectiveRole);
    if (!canRemove) {
      throw new ForbiddenException(
        'Hanya pembuat referensi atau admin/PM yang dapat menghapus',
      );
    }

    await this.prisma.taskReference.delete({ where: { id: row.id } });
    return { ok: true };
  }
}
