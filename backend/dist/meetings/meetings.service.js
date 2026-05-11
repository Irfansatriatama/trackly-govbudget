"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MeetingsService = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../prisma/prisma.service");
const activity_log_service_1 = require("../common/services/activity-log.service");
const project_access_1 = require("../lib/project-access");
function utcCalendarDayStart(reference = new Date()) {
    return new Date(Date.UTC(reference.getUTCFullYear(), reference.getUTCMonth(), reference.getUTCDate()));
}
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
        select: { id: true, name: true, image: true },
    },
    attendees: {
        take: 8,
        select: {
            user: { select: { id: true, name: true, image: true } },
        },
    },
    agendaItems: {
        where: { deletedAt: null },
        select: { done: true },
    },
};
let MeetingsService = class MeetingsService {
    prisma;
    activityLog;
    constructor(prisma, activityLog) {
        this.prisma = prisma;
        this.activityLog = activityLog;
    }
    meetingAccessWhere(userId, role) {
        const active = { deletedAt: null };
        if (role === 'admin')
            return active;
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
    filterInviteeUserIds(inviteeIds, creatorId) {
        const uniq = [...new Set(inviteeIds)].filter(Boolean);
        return uniq.filter((id) => id !== creatorId);
    }
    meetingListWhere(userId, role, f) {
        if (f.pastOnly && f.upcomingOnly) {
            throw new common_1.BadRequestException('past dan upcoming tidak bisa bersamaan');
        }
        const parts = [
            this.meetingAccessWhere(userId, role),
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
        }
        else if (f.upcomingOnly) {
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
                ...new Set(statRaw
                    .split(',')
                    .map((x) => x.trim())
                    .filter(Boolean)),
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
        return parts.length === 1 ? parts[0] : { AND: parts };
    }
    async list(userId, role, filters) {
        const f = filters ?? {};
        const where = this.meetingListWhere(userId, role, f);
        let takeLimit;
        let skipN;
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
    async countList(userId, role, filters) {
        const f = filters ?? {};
        const where = this.meetingListWhere(userId, role, f);
        return this.prisma.meeting.count({ where });
    }
    async create(session, body) {
        if (session.role === 'viewer' || session.role === 'client') {
            throw new common_1.ForbiddenException();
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
                    attendees: inviteeCreates.length > 0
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
    async getById(userId, role, id) {
        const m = await this.prisma.meeting.findFirst({
            where: { AND: [{ id }, this.meetingAccessWhere(userId, role)] },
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
        if (!m)
            throw new common_1.NotFoundException();
        return m;
    }
    async update(session, id, body) {
        await this.getById(session.id, session.role, id);
        if (session.role === 'viewer' || session.role === 'client') {
            throw new common_1.ForbiddenException();
        }
        const projectIds = body.projectIds;
        const attendeeIds = body.attendeeIds;
        const creatorRow = await this.prisma.meeting.findFirst({
            where: {
                AND: [{ id }, this.meetingAccessWhere(session.id, session.role)],
            },
            select: { createdById: true },
        });
        if (!creatorRow)
            throw new common_1.NotFoundException();
        const { createdById: meetingCreatorId } = creatorRow;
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
                    title: body.title,
                    description: body.description,
                    type: body.type,
                    date: body.date ? new Date(body.date) : undefined,
                    startTime: body.startTime,
                    endTime: body.endTime,
                    location: body.location,
                    status: body.status,
                    clientId: body.clientId !== undefined ? body.clientId : undefined,
                },
            });
        });
    }
    async remove(session, id) {
        const prev = await this.getById(session.id, session.role, id);
        if (session.role !== 'admin' && session.role !== 'pm') {
            throw new common_1.ForbiddenException();
        }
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
    async patchNotulensi(session, id, body) {
        await this.getById(session.id, session.role, id);
        if (session.role === 'viewer' || session.role === 'client') {
            throw new common_1.ForbiddenException();
        }
        if (typeof body?.content !== 'string') {
            throw new common_1.BadRequestException('content must be a string');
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
    async addNotulensiAttachment(session, meetingId, body) {
        await this.getById(session.id, session.role, meetingId);
        if (session.role === 'viewer' || session.role === 'client') {
            throw new common_1.ForbiddenException();
        }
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
    async removeNotulensiAttachment(session, meetingId, attachmentId) {
        const row = await this.prisma.meetingNotulensiAttachment.findFirst({
            where: { id: attachmentId, meetingId, deletedAt: null },
        });
        if (!row)
            throw new common_1.NotFoundException();
        await this.getById(session.id, session.role, meetingId);
        if (session.role === 'viewer' || session.role === 'client') {
            throw new common_1.ForbiddenException();
        }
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
    async addAgenda(session, id, text) {
        await this.getById(session.id, session.role, id);
        if (session.role === 'viewer' || session.role === 'client') {
            throw new common_1.ForbiddenException();
        }
        const max = await this.prisma.meetingAgendaItem.aggregate({
            where: { meetingId: id, deletedAt: null },
            _max: { order: true },
        });
        return this.prisma.meetingAgendaItem.create({
            data: { meetingId: id, text, order: (max._max.order ?? 0) + 1 },
        });
    }
    async patchAgenda(session, meetingId, itemId, body) {
        await this.getById(session.id, session.role, meetingId);
        if (session.role === 'viewer' || session.role === 'client') {
            throw new common_1.ForbiddenException();
        }
        const item = await this.prisma.meetingAgendaItem.findFirst({
            where: { id: itemId, meetingId, deletedAt: null },
        });
        if (!item)
            throw new common_1.NotFoundException();
        return this.prisma.meetingAgendaItem.update({
            where: { id: itemId },
            data: body,
        });
    }
    async deleteAgendaItem(session, meetingId, itemId) {
        await this.getById(session.id, session.role, meetingId);
        if (session.role === 'viewer' || session.role === 'client') {
            throw new common_1.ForbiddenException();
        }
        const item = await this.prisma.meetingAgendaItem.findFirst({
            where: { id: itemId, meetingId, deletedAt: null },
        });
        if (!item)
            throw new common_1.NotFoundException();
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
    async addActionItem(session, meetingId, body) {
        await this.getById(session.id, session.role, meetingId);
        if (session.role === 'viewer' || session.role === 'client') {
            throw new common_1.ForbiddenException();
        }
        return this.prisma.meetingActionItem.create({
            data: {
                meetingId,
                title: body.title,
                assigneeId: body.assigneeId,
                dueDate: body.dueDate ? new Date(body.dueDate) : undefined,
            },
        });
    }
    async patchActionItem(session, meetingId, itemId, body) {
        await this.getById(session.id, session.role, meetingId);
        if (session.role === 'viewer' || session.role === 'client') {
            throw new common_1.ForbiddenException();
        }
        const row = await this.prisma.meetingActionItem.findFirst({
            where: { id: itemId, meetingId },
        });
        if (!row)
            throw new common_1.NotFoundException();
        const assigneeRaw = body.assigneeId;
        const assigneeId = assigneeRaw === undefined
            ? undefined
            : assigneeRaw;
        const dueRaw = body.dueDate;
        const dueDate = dueRaw === undefined
            ? undefined
            : dueRaw === null || dueRaw === ''
                ? null
                : new Date(dueRaw);
        return this.prisma.meetingActionItem.update({
            where: { id: itemId },
            data: {
                title: body.title,
                assigneeId,
                dueDate,
                done: body.done,
            },
        });
    }
    async convertActionToTask(session, meetingId, itemId, projectId) {
        await this.getById(session.id, session.role, meetingId);
        const item = await this.prisma.meetingActionItem.findFirst({
            where: { id: itemId, meetingId },
        });
        if (!item)
            throw new common_1.NotFoundException();
        const link = await this.prisma.meetingProject.findFirst({
            where: { meetingId, projectId },
        });
        if (!link)
            throw new common_1.BadRequestException('Project not linked to meeting');
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, projectId);
        if (session.role === 'viewer' || session.role === 'client') {
            throw new common_1.ForbiddenException();
        }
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
};
exports.MeetingsService = MeetingsService;
exports.MeetingsService = MeetingsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        activity_log_service_1.ActivityLogService])
], MeetingsService);
//# sourceMappingURL=meetings.service.js.map