import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ActivityLogService } from '../common/services/activity-log.service';
import {
  assertProjectAccess,
  isAdminRole,
  isPmRole,
  resolveEffectiveRole,
} from '../lib/project-access';

/** Start of UTC calendar day — matches date-only Meeting rows stored from `yyyy-MM-dd` input. */
function utcCalendarDayStart(reference = new Date()): Date {
  return new Date(
    Date.UTC(
      reference.getUTCFullYear(),
      reference.getUTCMonth(),
      reference.getUTCDate(),
    ),
  );
}

const MS_24H = 24 * 60 * 60 * 1000;

function normalizeStoredMeetingStatus(status: string): string {
  if (status === 'completed') return 'done';
  if (status === 'canceled') return 'cancelled';
  return status;
}

function isHistoryMeetingStatus(status: string): boolean {
  const s = normalizeStoredMeetingStatus(status);
  return s === 'done' || s === 'cancelled';
}

function canEditMeetingContentRole(role: string, status: string): boolean {
  const r = String(role ?? '').trim().toLowerCase();
  if (r === 'viewer' || r === 'client') return false;
  const isDone = normalizeStoredMeetingStatus(status) === 'done';
  if (isDone) return isAdminRole(r) || isPmRole(r);
  return true;
}

/** Combine UTC calendar `date` with `HH:mm` startTime (same convention as list date filters). */
function meetingStartAtUtc(date: Date, startTime: string): Date {
  const parts = startTime.trim().split(':');
  const hours = Math.min(23, Math.max(0, parseInt(parts[0] ?? '0', 10) || 0));
  const minutes = Math.min(59, Math.max(0, parseInt(parts[1] ?? '0', 10) || 0));
  return new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate(),
      hours,
      minutes,
      0,
      0,
    ),
  );
}

export type MeetingsListFilters = {
  from?: string;
  to?: string;
  order?: 'asc' | 'desc';
  search?: string;
  statusCsv?: string;
  type?: string;
  projectId?: string;
  pastOnly?: boolean;
  upcomingOnly?: boolean;
  limit?: number;
  offset?: number;
};

const MEETINGS_LIST_ROW_SELECT = {
  id: true,
  title: true,
  type: true,
  date: true,
  startTime: true,
  endTime: true,
  status: true,
  location: true,
  projects: { select: { project: { select: { id: true, name: true } } } },
  createdBy: {
    select: { id: true, name: true, image: true, role: true, clientId: true },
  },
  attendees: {
    select: {
      user: {
        select: { id: true, name: true, image: true, role: true, clientId: true },
      },
    },
  },
  agendaItems: {
    where: { deletedAt: null },
    select: { done: true },
  },
} satisfies Prisma.MeetingSelect;

@Injectable()
export class MeetingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityLog: ActivityLogService,
  ) {}

  /** Hanya pembuat, peserta undangan (MeetingAttendee), atau admin yang boleh akses. */
  private meetingAccessWhere(
    userId: string,
    effectiveRole: string,
  ): Prisma.MeetingWhereInput {
    const active: Prisma.MeetingWhereInput = { deletedAt: null };
    if (isAdminRole(effectiveRole)) return active;
    return {
      AND: [
        active,
        {
          OR: [
            { createdById: userId },
            { attendees: { some: { userId } } },
          ],
        },
      ],
    };
  }

  private resolveRole(userId: string, sessionRole: string | undefined | null) {
    return resolveEffectiveRole(this.prisma, userId, sessionRole);
  }

  /**
   * scheduled → ongoing when start time is reached;
   * ongoing → done 24h after start if not marked done manually.
   */
  private async syncAutomaticMeetingStatuses(): Promise<void> {
    const now = new Date();
    const rows = await this.prisma.meeting.findMany({
      where: {
        deletedAt: null,
        status: { in: ['scheduled', 'ongoing', 'completed', 'canceled'] },
      },
      select: { id: true, date: true, startTime: true, status: true },
    });

    const toOngoing: string[] = [];
    const toDone: string[] = [];
    const toNormalize: { id: string; status: string }[] = [];

    for (const row of rows) {
      const canonical = normalizeStoredMeetingStatus(row.status);
      if (canonical !== row.status) {
        toNormalize.push({ id: row.id, status: canonical });
      }
      if (canonical !== 'scheduled' && canonical !== 'ongoing') continue;

      const startAt = meetingStartAtUtc(row.date, row.startTime);
      const autoDoneAt = startAt.getTime() + MS_24H;

      if (canonical === 'scheduled') {
        if (now.getTime() >= autoDoneAt) {
          toDone.push(row.id);
        } else if (now.getTime() >= startAt.getTime()) {
          toOngoing.push(row.id);
        }
      } else if (canonical === 'ongoing' && now.getTime() >= autoDoneAt) {
        toDone.push(row.id);
      }
    }

    if (toOngoing.length === 0 && toDone.length === 0 && toNormalize.length === 0) {
      return;
    }

    await this.prisma.$transaction(async (tx) => {
      if (toOngoing.length > 0) {
        await tx.meeting.updateMany({
          where: { id: { in: toOngoing } },
          data: { status: 'ongoing' },
        });
      }
      if (toDone.length > 0) {
        await tx.meeting.updateMany({
          where: { id: { in: toDone } },
          data: { status: 'done' },
        });
      }
      for (const { id, status } of toNormalize) {
        await tx.meeting.update({ where: { id }, data: { status } });
      }
    });
  }

  /** Creator is tracked via createdById, not MeetingAttendee. */
  private filterInviteeUserIds(inviteeIds: string[], creatorId: string): string[] {
    const uniq = [...new Set(inviteeIds)].filter(Boolean);
    return uniq.filter((id) => id !== creatorId);
  }

  private async getMeetingPermissionContext(meetingId: string) {
    const row = await this.prisma.meeting.findFirst({
      where: { id: meetingId, deletedAt: null },
      select: { createdById: true, status: true },
    });
    if (!row) throw new NotFoundException();
    return row;
  }

  private assertCanManageMeetingRecord(
    session: { id: string; role: string },
    meeting: { createdById: string; status: string },
  ) {
    const role = String(session.role ?? '').trim().toLowerCase();
    if (session.role === 'viewer' || session.role === 'client') {
      throw new ForbiddenException();
    }
    if (isHistoryMeetingStatus(meeting.status)) {
      if (!isAdminRole(role)) throw new ForbiddenException();
      return;
    }
    if (isAdminRole(role)) return;
    if (meeting.createdById === session.id) return;
    throw new ForbiddenException();
  }

  private assertCanRemoveParticipants(
    session: { id: string; role: string },
    creatorId: string,
  ) {
    const role = String(session.role ?? '').trim().toLowerCase();
    if (isAdminRole(role)) return;
    if (creatorId === session.id) return;
    throw new ForbiddenException();
  }

  private assertCanEditMeetingContent(
    session: { role: string },
    status: string,
  ) {
    if (!canEditMeetingContentRole(session.role, status)) {
      throw new ForbiddenException();
    }
  }

  private assertCanDeleteMeeting(
    session: { id: string; role: string },
    meeting: { createdById: string; status: string },
  ) {
    const role = String(session.role ?? '').trim().toLowerCase();
    if (isHistoryMeetingStatus(meeting.status)) {
      if (!isAdminRole(role)) throw new ForbiddenException();
      return;
    }
    if (isAdminRole(role)) return;
    if (meeting.createdById === session.id) return;
    throw new ForbiddenException();
  }

  /** Shared filter for {@link MeetingsService.list} and {@link MeetingsService.countList}. */
  private meetingListWhere(
    userId: string,
    effectiveRole: string,
    f: MeetingsListFilters,
  ): Prisma.MeetingWhereInput {
    if (f.pastOnly && f.upcomingOnly) {
      throw new BadRequestException('past dan upcoming tidak bisa bersamaan');
    }

    const parts: Prisma.MeetingWhereInput[] = [
      this.meetingAccessWhere(userId, effectiveRole),
    ];

    if (f.from || f.to) {
      parts.push({
        date: {
          ...(f.from ? { gte: new Date(f.from) } : {}),
          ...(f.to ? { lte: new Date(f.to) } : {}),
        },
      });
    }

    const dayStart = utcCalendarDayStart();
    if (f.pastOnly) {
      parts.push({ date: { lt: dayStart } });
    } else if (f.upcomingOnly) {
      parts.push({ date: { gte: dayStart } });
    }

    const q = typeof f.search === 'string' ? f.search.trim() : '';
    if (q) {
      parts.push({
        OR: [
          { title: { contains: q, mode: 'insensitive' } },
          { description: { contains: q, mode: 'insensitive' } },
        ],
      });
    }

    const statRaw = typeof f.statusCsv === 'string' ? f.statusCsv.trim() : '';
    if (statRaw) {
      const statusIn = [
        ...new Set(
          statRaw
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean),
        ),
      ];
      if (statusIn.length > 0) {
        parts.push({ status: { in: statusIn } });
      }
    }

    const typeTrim = typeof f.type === 'string' ? f.type.trim() : '';
    if (typeTrim && typeTrim !== '__all') {
      parts.push({ type: typeTrim });
    }

    const projectTrim = typeof f.projectId === 'string' ? f.projectId.trim() : '';
    if (projectTrim) {
      parts.push({
        projects: { some: { projectId: projectTrim } },
      });
    }

    return parts.length === 1 ? parts[0]! : { AND: parts };
  }

  async list(userId: string, role: string, filters?: MeetingsListFilters) {
    await this.syncAutomaticMeetingStatuses();
    const effectiveRole = await this.resolveRole(userId, role);
    const f = filters ?? {};
    const where = this.meetingListWhere(userId, effectiveRole, f);

    let takeLimit: number | undefined;
    let skipN: number | undefined;
    if (typeof f.limit === 'number' && !Number.isNaN(f.limit) && f.limit > 0) {
      takeLimit = Math.min(150, Math.max(1, Math.floor(f.limit)));
      skipN = Math.max(0, Math.floor(f.offset ?? 0));
    }

    return this.prisma.meeting.findMany({
      where,
      orderBy: { date: f.order === 'desc' ? 'desc' : 'asc' },
      select: MEETINGS_LIST_ROW_SELECT,
      ...(takeLimit !== undefined ? { take: takeLimit, skip: skipN ?? 0 } : {}),
    });
  }

  /** Count meetings matching filters (same access scope as {@link MeetingsService.list}). */
  async countList(userId: string, role: string, filters?: MeetingsListFilters) {
    await this.syncAutomaticMeetingStatuses();
    const effectiveRole = await this.resolveRole(userId, role);
    const f = filters ?? {};
    const where = this.meetingListWhere(userId, effectiveRole, f);
    return this.prisma.meeting.count({ where });
  }

  async create(
    session: { id: string; name: string; role: string },
    body: {
      title: string;
      description?: string;
      type: string;
      date: string;
      startTime: string;
      endTime: string;
      location?: string;
      status?: string;
      clientId?: string;
      projectIds?: string[];
      attendeeIds?: string[];
    },
  ) {
    if (session.role === 'viewer' || session.role === 'client') {
      throw new ForbiddenException();
    }
    return this.prisma.$transaction(async (tx) => {
      const inviteeCreates = body.attendeeIds?.length
        ? this.filterInviteeUserIds(body.attendeeIds, session.id)
        : [];
      const m = await tx.meeting.create({
        data: {
          title: body.title,
          description: body.description,
          type: body.type,
          date: new Date(body.date),
          startTime: body.startTime,
          endTime: body.endTime,
          location: body.location,
          status: body.status ?? 'scheduled',
          clientId: body.clientId ?? null,
          createdById: session.id,
          projects: body.projectIds?.length
            ? {
                create: body.projectIds.map((projectId) => ({ projectId })),
              }
            : undefined,
          attendees:
            inviteeCreates.length > 0
              ? {
                  create: inviteeCreates.map((userId) => ({ userId })),
                }
              : undefined,
        },
      });
      await this.activityLog.log(tx, {
        entityType: 'meeting',
        entityId: m.id,
        entityName: m.title,
        action: 'created',
        actor: { id: session.id, name: session.name },
      });
      return m;
    });
  }

  async getById(userId: string, role: string, id: string) {
    await this.syncAutomaticMeetingStatuses();
    const effectiveRole = await this.resolveRole(userId, role);
    const m = await this.prisma.meeting.findFirst({
      where: { AND: [{ id }, this.meetingAccessWhere(userId, effectiveRole)] },
      include: {
        projects: { include: { project: true } },
        attendees: {
          include: {
            user: {
              select: {
                id: true,
                name: true,
                image: true,
                role: true,
                clientId: true,
              },
            },
          },
        },
        agendaItems: { where: { deletedAt: null }, orderBy: { order: 'asc' } },
        actionItems: { orderBy: { id: 'asc' } },
        createdBy: { select: { id: true, name: true, image: true } },
        notulensiAttachments: { where: { deletedAt: null } },
        client: {
          select: {
            id: true,
            companyName: true,
            contactPerson: true,
            contactEmail: true,
            logo: true,
          },
        },
      },
    });
    if (!m) throw new NotFoundException();
    return m;
  }

  async update(
    session: { id: string; name: string; role: string },
    id: string,
    body: Record<string, unknown>,
  ) {
    await this.getById(session.id, session.role, id);
    const permissionCtx = await this.getMeetingPermissionContext(id);
    this.assertCanManageMeetingRecord(session, permissionCtx);
    const projectIds = body.projectIds as string[] | undefined;
    const attendeeIds = body.attendeeIds as string[] | undefined;
    const meetingCreatorId = permissionCtx.createdById;
    if (attendeeIds !== undefined) {
      this.assertCanRemoveParticipants(session, meetingCreatorId);
    }
    return this.prisma.$transaction(async (tx) => {
      if (projectIds !== undefined) {
        await tx.meetingProject.deleteMany({ where: { meetingId: id } });
        if (projectIds.length > 0) {
          await tx.meetingProject.createMany({
            data: projectIds.map((projectId) => ({ meetingId: id, projectId })),
          });
        }
      }
      if (attendeeIds !== undefined) {
        const invitees = this.filterInviteeUserIds(attendeeIds, meetingCreatorId);
        await tx.meetingAttendee.deleteMany({ where: { meetingId: id } });
        if (invitees.length > 0) {
          await tx.meetingAttendee.createMany({
            data: invitees.map((userId) => ({ meetingId: id, userId })),
          });
        }
      }
      return tx.meeting.update({
        where: { id },
        data: {
          title: body.title as string | undefined,
          description: body.description as string | undefined,
          type: body.type as string | undefined,
          date: body.date ? new Date(body.date as string) : undefined,
          startTime: body.startTime as string | undefined,
          endTime: body.endTime as string | undefined,
          location: body.location as string | undefined,
          status: body.status as string | undefined,
          clientId: body.clientId !== undefined ? (body.clientId as string | null) : undefined,
        },
      });
    });
  }

  async remove(session: { id: string; name: string; role: string }, id: string) {
    const prev = await this.getById(session.id, session.role, id);
    this.assertCanDeleteMeeting(session, {
      createdById: prev.createdById,
      status: prev.status,
    });
    await this.prisma.$transaction(async (tx) => {
      await tx.meeting.update({
        where: { id },
        data: { deletedAt: new Date() },
      });
      await this.activityLog.log(tx, {
        entityType: 'meeting',
        entityId: id,
        entityName: prev.title,
        action: 'deleted',
        actor: { id: session.id, name: session.name },
        metadata: { softDelete: true },
      });
    });
    return { ok: true };
  }

  async patchNotulensi(
    session: { id: string; role: string },
    id: string,
    body: { content: string },
  ) {
    const meeting = await this.getById(session.id, session.role, id);
    this.assertCanEditMeetingContent(session, meeting.status);
    if (typeof body?.content !== 'string') {
      throw new BadRequestException('content must be a string');
    }
    return this.prisma.meeting.update({
      where: { id },
      data: {
        notulensiContent: body.content,
        notulensiCreatedBy: session.id,
        notulensiUpdatedAt: new Date(),
      },
    });
  }

  async addNotulensiAttachment(
    session: { id: string; role: string },
    meetingId: string,
    body: { url: string; name: string; mimeType?: string; size?: number },
  ) {
    const meeting = await this.getById(session.id, session.role, meetingId);
    this.assertCanEditMeetingContent(session, meeting.status);
    return this.prisma.meetingNotulensiAttachment.create({
      data: {
        meetingId,
        url: body.url,
        name: body.name,
        mimeType: body.mimeType,
        size: body.size,
        uploadedBy: session.id,
      },
    });
  }

  async removeNotulensiAttachment(
    session: { id: string; name: string; role: string },
    meetingId: string,
    attachmentId: string,
  ) {
    const row = await this.prisma.meetingNotulensiAttachment.findFirst({
      where: { id: attachmentId, meetingId, deletedAt: null },
    });
    if (!row) throw new NotFoundException();
    const meeting = await this.getById(session.id, session.role, meetingId);
    this.assertCanEditMeetingContent(session, meeting.status);
    await this.prisma.$transaction(async (tx) => {
      await tx.meetingNotulensiAttachment.update({
        where: { id: attachmentId },
        data: { deletedAt: new Date() },
      });
      await this.activityLog.log(tx, {
        entityType: 'meeting_notulensi_attachment',
        entityId: attachmentId,
        entityName: row.name,
        action: 'deleted',
        actor: { id: session.id, name: session.name },
        metadata: { softDelete: true, meetingId },
      });
    });
    return { ok: true };
  }

  async addAgenda(session: { id: string; role: string }, id: string, text: string) {
    const meeting = await this.getById(session.id, session.role, id);
    this.assertCanEditMeetingContent(session, meeting.status);
    const max = await this.prisma.meetingAgendaItem.aggregate({
      where: { meetingId: id, deletedAt: null },
      _max: { order: true },
    });
    return this.prisma.meetingAgendaItem.create({
      data: { meetingId: id, text, order: (max._max.order ?? 0) + 1 },
    });
  }

  async patchAgenda(
    session: { id: string; role: string },
    meetingId: string,
    itemId: string,
    body: { text?: string; done?: boolean; order?: number },
  ) {
    const meeting = await this.getById(session.id, session.role, meetingId);
    this.assertCanEditMeetingContent(session, meeting.status);
    const item = await this.prisma.meetingAgendaItem.findFirst({
      where: { id: itemId, meetingId, deletedAt: null },
    });
    if (!item) throw new NotFoundException();
    return this.prisma.meetingAgendaItem.update({
      where: { id: itemId },
      data: body,
    });
  }

  async deleteAgendaItem(
    session: { id: string; name: string; role: string },
    meetingId: string,
    itemId: string,
  ) {
    const meeting = await this.getById(session.id, session.role, meetingId);
    this.assertCanEditMeetingContent(session, meeting.status);
    const item = await this.prisma.meetingAgendaItem.findFirst({
      where: { id: itemId, meetingId, deletedAt: null },
    });
    if (!item) throw new NotFoundException();
    await this.prisma.$transaction(async (tx) => {
      await tx.meetingAgendaItem.update({
        where: { id: itemId },
        data: { deletedAt: new Date() },
      });
      await this.activityLog.log(tx, {
        entityType: 'meeting_agenda_item',
        entityId: itemId,
        entityName: item.text.slice(0, 200),
        action: 'deleted',
        actor: { id: session.id, name: session.name },
        metadata: { softDelete: true, meetingId },
      });
    });
    return { ok: true };
  }

  async addActionItem(
    session: { id: string; role: string },
    meetingId: string,
    body: { title: string; assigneeId?: string; dueDate?: string },
  ) {
    const meeting = await this.getById(session.id, session.role, meetingId);
    this.assertCanEditMeetingContent(session, meeting.status);
    return this.prisma.meetingActionItem.create({
      data: {
        meetingId,
        title: body.title,
        assigneeId: body.assigneeId,
        dueDate: body.dueDate ? new Date(body.dueDate) : undefined,
      },
    });
  }

  async patchActionItem(
    session: { id: string; role: string },
    meetingId: string,
    itemId: string,
    body: Record<string, unknown>,
  ) {
    const meeting = await this.getById(session.id, session.role, meetingId);
    this.assertCanEditMeetingContent(session, meeting.status);
    const row = await this.prisma.meetingActionItem.findFirst({
      where: { id: itemId, meetingId },
    });
    if (!row) throw new NotFoundException();
    const assigneeRaw = body.assigneeId;
    const assigneeId =
      assigneeRaw === undefined
        ? undefined
        : (assigneeRaw as string | null);
    const dueRaw = body.dueDate;
    const dueDate =
      dueRaw === undefined
        ? undefined
        : dueRaw === null || dueRaw === ''
          ? null
          : new Date(dueRaw as string);
    return this.prisma.meetingActionItem.update({
      where: { id: itemId },
      data: {
        title: body.title as string | undefined,
        assigneeId,
        dueDate,
        done: body.done as boolean | undefined,
      },
    });
  }

  async convertActionToTask(
    session: { id: string; name: string; role: string },
    meetingId: string,
    itemId: string,
    projectId: string,
  ) {
    const meeting = await this.getById(session.id, session.role, meetingId);
    this.assertCanEditMeetingContent(session, meeting.status);
    const item = await this.prisma.meetingActionItem.findFirst({
      where: { id: itemId, meetingId },
    });
    if (!item) throw new NotFoundException();
    const link = await this.prisma.meetingProject.findFirst({
      where: { meetingId, projectId },
    });
    if (!link) throw new BadRequestException('Project not linked to meeting');
    await assertProjectAccess(this.prisma, session.id, session.role, projectId);
    return this.prisma.$transaction(async (tx) => {
      const task = await tx.task.create({
        data: {
          projectId,
          title: item.title,
          reporterId: session.id,
          status: 'todo',
        },
      });
      await tx.meetingActionItem.update({
        where: { id: itemId },
        data: { taskId: task.id },
      });
      return task;
    });
  }
}
