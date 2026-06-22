import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import {
  NotificationRow,
  NotificationService,
} from '../common/services/notification.service';
import { ProjectRole } from '../common/prisma-enums';
import { PrismaService } from '../prisma/prisma.service';
import { KANBAN_COLUMN_DB_STATUSES } from '../tasks/kanban-column';

const DEADLINE_ACTIONS = ['due_tomorrow', 'due_today', 'overdue'] as const;
type DeadlineAction = (typeof DEADLINE_ACTIONS)[number];

const EXCLUDED_STATUSES = [
  ...KANBAN_COLUMN_DB_STATUSES.completed,
  ...KANBAN_COLUMN_DB_STATUSES.cancelled,
  ...KANBAN_COLUMN_DB_STATUSES.on_hold,
];

const insensitiveMode = Prisma.QueryMode.insensitive;

type TaskRow = {
  id: string;
  title: string;
  dueDate: Date | null;
  projectId: string;
  project: { name: string };
  assignees: { userId: string }[];
};

@Injectable()
export class DeadlineReminderService {
  private readonly logger = new Logger(DeadlineReminderService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationService,
  ) {}

  // @Cron('0 8 * * *')
  async handleDeadlineReminder() {
    try {
      const todayStart = startOfDay(new Date());
      const todayEnd = addDays(todayStart, 1);
      const tomorrowStart = todayEnd;
      const tomorrowEnd = addDays(tomorrowStart, 1);

      const baseWhere: Prisma.TaskWhereInput = {
        deletedAt: null,
        dueDate: { not: null },
        assignees: { some: {} },
        status: {
          notIn: EXCLUDED_STATUSES,
          mode: insensitiveMode,
        },
      };

      const taskSelect = {
        id: true,
        title: true,
        dueDate: true,
        projectId: true,
        project: { select: { name: true } },
        assignees: { select: { userId: true } },
      } satisfies Prisma.TaskSelect;

      const [dueTomorrowTasks, dueTodayTasks, overdueTasks, existingToday] =
        await Promise.all([
          this.prisma.task.findMany({
            where: {
              ...baseWhere,
              dueDate: { gte: tomorrowStart, lt: tomorrowEnd },
            },
            select: taskSelect,
          }),
          this.prisma.task.findMany({
            where: {
              ...baseWhere,
              dueDate: { gte: todayStart, lt: todayEnd },
            },
            select: taskSelect,
          }),
          this.prisma.task.findMany({
            where: {
              ...baseWhere,
              dueDate: { lt: todayStart },
            },
            select: taskSelect,
          }),
          this.prisma.notification.findMany({
            where: {
              action: { in: [...DEADLINE_ACTIONS] },
              createdAt: { gte: todayStart, lt: todayEnd },
            },
            select: { entityId: true, action: true, userId: true },
          }),
        ]);

      const sentToday = new Set(
        existingToday.map((n) => dedupeKey(n.entityId, n.action, n.userId)),
      );

      const overdueProjectIds = [
        ...new Set(overdueTasks.map((t) => t.projectId)),
      ];
      const pmByProject = await this.loadProjectManagers(overdueProjectIds);

      const rows: NotificationRow[] = [];

      for (const task of dueTomorrowTasks) {
        this.appendAssigneeRows(
          rows,
          sentToday,
          task,
          'due_tomorrow',
          `Task "${task.title}" is due tomorrow`,
        );
      }

      for (const task of dueTodayTasks) {
        this.appendAssigneeRows(
          rows,
          sentToday,
          task,
          'due_today',
          `Task "${task.title}" is due today`,
        );
      }

      for (const task of overdueTasks) {
        const dueLabel = this.formatDueDate(task.dueDate);
        const message = `Task "${task.title}" is overdue since ${dueLabel}`;
        const assigneeIds = task.assignees.map((a) => a.userId);
        const pmIds = pmByProject.get(task.projectId) ?? [];
        const recipientIds = [...new Set([...assigneeIds, ...pmIds])];

        for (const userId of recipientIds) {
          this.appendRow(rows, sentToday, task, userId, 'overdue', message);
        }
      }

      if (!rows.length) {
        this.logger.log('Deadline reminder: no new notifications to send');
        return;
      }

      await this.prisma.$transaction(async (tx) => {
        await this.notifications.createMany(tx, rows);
      });

      this.logger.log(
        `Deadline reminder: sent ${rows.length} notification(s) ` +
          `(H-1: ${dueTomorrowTasks.length}, H-0: ${dueTodayTasks.length}, overdue tasks: ${overdueTasks.length})`,
      );
    } catch (err) {
      this.logger.error('Deadline reminder cron failed', err);
    }
  }

  private async loadProjectManagers(
    projectIds: string[],
  ): Promise<Map<string, string[]>> {
    const map = new Map<string, string[]>();
    if (!projectIds.length) return map;

    const members = await this.prisma.projectMember.findMany({
      where: {
        projectId: { in: projectIds },
        projectRole: ProjectRole.PM,
      },
      select: { projectId: true, userId: true },
    });

    for (const m of members) {
      const list = map.get(m.projectId) ?? [];
      list.push(m.userId);
      map.set(m.projectId, list);
    }
    return map;
  }

  private appendAssigneeRows(
    rows: NotificationRow[],
    sentToday: Set<string>,
    task: TaskRow,
    action: DeadlineAction,
    message: string,
  ) {
    for (const { userId } of task.assignees) {
      this.appendRow(rows, sentToday, task, userId, action, message);
    }
  }

  private appendRow(
    rows: NotificationRow[],
    sentToday: Set<string>,
    task: TaskRow,
    userId: string,
    action: DeadlineAction,
    message: string,
  ) {
    const key = dedupeKey(task.id, action, userId);
    if (sentToday.has(key)) return;
    sentToday.add(key);

    rows.push({
      userId,
      actorId: null,
      actorName: null,
      actorAvatar: null,
      entityType: 'task',
      entityId: task.id,
      entityName: task.title,
      action,
      message,
      projectId: task.projectId,
      projectName: task.project.name,
    });
  }

  private formatDueDate(date: Date | null): string {
    if (!date) return '—';
    return date.toLocaleDateString('en-US', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }
}

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function addDays(d: Date, days: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + days);
  return x;
}

function dedupeKey(entityId: string, action: string, userId: string): string {
  return `${entityId}:${action}:${userId}`;
}
