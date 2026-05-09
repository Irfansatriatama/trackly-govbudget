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
exports.TasksService = void 0;
const common_1 = require("@nestjs/common");
const task_types_1 = require("./task-types");
const list_pagination_1 = require("../common/list-pagination");
const prisma_service_1 = require("../prisma/prisma.service");
const activity_log_service_1 = require("../common/services/activity-log.service");
const notification_service_1 = require("../common/services/notification.service");
const project_access_1 = require("../lib/project-access");
const task_developer_scope_1 = require("../lib/task-developer-scope");
const project_progress_1 = require("../lib/project-progress");
const kanban_column_1 = require("./kanban-column");
const taskListSelect = {
    id: true,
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
    createdAt: true,
    updatedAt: true,
    tags: true,
    clientUserId: true,
    pmReporterId: true,
    project: { select: { id: true, code: true, name: true } },
    parentTask: {
        where: { deletedAt: null },
        select: {
            id: true,
            taskNumber: true,
            title: true,
            project: { select: { code: true } },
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
            checklists: { where: { deletedAt: null } },
        },
    },
    dependsOn: { select: { dependsOnId: true } },
};
let TasksService = class TasksService {
    prisma;
    activityLog;
    notifications;
    constructor(prisma, activityLog, notifications) {
        this.prisma = prisma;
        this.activityLog = activityLog;
        this.notifications = notifications;
    }
    actor(s) {
        return { id: s.id, name: s.name };
    }
    async assertAssigneesInProject(tx, projectId, assigneeIds) {
        if (!assigneeIds?.length)
            return;
        const unique = [...new Set(assigneeIds)];
        const count = await tx.projectMember.count({
            where: { projectId, userId: { in: unique } },
        });
        if (count !== unique.length) {
            throw new common_1.BadRequestException('Assignee harus merupakan anggota proyek yang terdaftar.');
        }
    }
    assertPlanningMutableRole(role) {
        if (role === 'viewer' || role === 'client' || role === 'developer') {
            throw new common_1.ForbiddenException();
        }
    }
    async assertDeveloperAssignee(taskId, userId) {
        const m = await this.prisma.taskAssignee.findFirst({
            where: { taskId, userId },
            select: { taskId: true },
        });
        if (!m)
            throw new common_1.ForbiddenException();
    }
    async assertCollaborativeTaskMutation(session, taskId) {
        if (session.role === 'viewer' || session.role === 'client') {
            throw new common_1.ForbiddenException();
        }
        if (session.role === 'developer') {
            await this.assertDeveloperAssignee(taskId, session.id);
            return;
        }
        this.assertPlanningMutableRole(session.role);
    }
    assertDeveloperTaskPatchAllowed(dto) {
        const raw = dto;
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
            'clientUserId',
            'pmReporterId',
        ];
        for (const k of forbidden) {
            if (raw[k] !== undefined) {
                throw new common_1.ForbiddenException();
            }
        }
        if (dto.status === undefined) {
            throw new common_1.BadRequestException('Tidak ada field yang boleh diubah');
        }
    }
    buildTaskWhere(q) {
        const where = { projectId: q.projectId, deletedAt: null };
        if (q.sprintId)
            where.sprintId = q.sprintId;
        if (q.statuses?.length) {
            where.status = { in: q.statuses };
        }
        else if (q.status) {
            where.status = q.status;
        }
        if (q.priority)
            where.priority = q.priority;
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
    scopeTaskWhereForRole(role, userId, where, forGantt) {
        if (!forGantt || role.toLowerCase() !== 'developer') {
            return where;
        }
        const inv = (0, task_developer_scope_1.taskWhereDeveloperGanttInvolved)(userId);
        if ('AND' in where && Array.isArray(where.AND)) {
            return { AND: [...where.AND, inv] };
        }
        return { AND: [where, inv] };
    }
    mergeStalePresetIntoWhere(where, preset) {
        const p = (preset ?? '').trim();
        if (!p || p === 'none')
            return where;
        const active = {
            status: { notIn: ['completed', 'cancelled', 'done'] },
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
    async collectActiveSubtreeIds(tx, rootId) {
        const root = await tx.task.findFirst({
            where: { id: rootId, deletedAt: null },
            select: { id: true },
        });
        if (!root)
            return [];
        const out = [];
        const queue = [rootId];
        while (queue.length > 0) {
            const id = queue.shift();
            out.push(id);
            const kids = await tx.task.findMany({
                where: { parentTaskId: id, deletedAt: null },
                select: { id: true },
            });
            for (const k of kids)
                queue.push(k.id);
        }
        return out;
    }
    async compactTaskNumbersForProject(tx, projectId) {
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
    buildTaskOrderBy(sortBy, sortDir) {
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
                { [sortBy]: dir },
                { id: dir },
            ];
        }
        return [{ taskNumber: 'asc' }, { id: 'asc' }];
    }
    async attachEpicTitles(rows) {
        const epicIds = [...new Set(rows.map((r) => r.epicId).filter(Boolean))];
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
    async list(userId, role, q) {
        await (0, project_access_1.assertProjectAccess)(this.prisma, userId, role, q.projectId);
        const forGantt = q.forGantt === '1' || q.forGantt === 'true';
        const kanbanBulk = q.kanban === '1' || q.kanban === 'true';
        const kanbanColumnRaw = (q.kanbanColumn ?? '').trim();
        if (kanbanBulk && kanbanColumnRaw.length > 0) {
            if (!(0, kanban_column_1.parseKanbanColumnKey)(kanbanColumnRaw)) {
                throw new common_1.BadRequestException('Invalid kanbanColumn query value');
            }
        }
        const kanbanColumn = kanbanBulk && kanbanColumnRaw.length > 0
            ? (0, kanban_column_1.parseKanbanColumnKey)(kanbanColumnRaw)
            : null;
        const kanbanColumnMode = Boolean(kanbanColumn);
        let take;
        if (kanbanColumnMode) {
            take = Math.min(50, Math.max(1, parseInt(q.take || '5', 10) || 5));
        }
        else if (forGantt || kanbanBulk) {
            take = Math.min(2000, Math.max(1, parseInt(q.take || '2000', 10) || 2000));
        }
        else {
            take = (0, list_pagination_1.parseListPageSize)(q.take);
        }
        const parsedStatuses = q.statuses
            ? q.statuses.split(',').map((s) => s.trim()).filter(Boolean)
            : undefined;
        const qForWhere = forGantt && role.toLowerCase() === 'developer'
            ? { ...q, assigneeId: undefined, statuses: parsedStatuses }
            : { ...q, statuses: parsedStatuses };
        const scopedWhere = this.scopeTaskWhereForRole(role, userId, this.buildTaskWhere(qForWhere), forGantt);
        let where = q.stalePreset?.trim()
            ? this.mergeStalePresetIntoWhere(scopedWhere, q.stalePreset)
            : scopedWhere;
        if (kanbanColumnMode && kanbanColumn) {
            where = {
                AND: [
                    where,
                    { status: { in: kanban_column_1.KANBAN_COLUMN_DB_STATUSES[kanbanColumn] } },
                ],
            };
        }
        if (q.cursor) {
            const anchor = await this.prisma.task.findFirst({
                where: { ...where, id: q.cursor },
                select: { createdAt: true, id: true },
            });
            if (!anchor) {
                throw new common_1.BadRequestException('Invalid cursor');
            }
            const cursorWhere = {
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
            const orderBy = [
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
                    mode: 'cursor',
                },
            };
        }
        const page = (0, list_pagination_1.parseListPage)(q.page);
        const orderBy = kanbanColumnMode
            ? [
                { updatedAt: 'desc' },
                { id: 'desc' },
            ]
            : this.buildTaskOrderBy(q.sortBy, q.sortDir);
        const skip = kanbanBulk && !kanbanColumnMode ? 0 : (page - 1) * take;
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
                pages: kanbanBulk && !kanbanColumnMode
                    ? 1
                    : Math.ceil(total / take) || 1,
                mode: 'offset',
                ...(kanbanColumnMode && kanbanColumn
                    ? { kanbanColumn }
                    : {}),
            },
        };
    }
    async listMyTasks(userId, role, q) {
        const kanbanBulk = q.kanban === '1' || q.kanban === 'true';
        const kanbanColumnRaw = (q.kanbanColumn ?? '').trim();
        if (kanbanBulk && kanbanColumnRaw.length > 0) {
            if (!(0, kanban_column_1.parseKanbanColumnKey)(kanbanColumnRaw)) {
                throw new common_1.BadRequestException('Invalid kanbanColumn query value');
            }
        }
        const kanbanColumn = kanbanBulk && kanbanColumnRaw.length > 0
            ? (0, kanban_column_1.parseKanbanColumnKey)(kanbanColumnRaw)
            : null;
        const kanbanColumnMode = Boolean(kanbanColumn);
        const take = kanbanColumnMode
            ? Math.min(50, Math.max(1, parseInt(q.take || '5', 10) || 5))
            : kanbanBulk
                ? Math.min(2000, Math.max(1, parseInt(q.take || '2000', 10) || 2000))
                : (0, list_pagination_1.parseListPageSize)(q.take);
        const page = (0, list_pagination_1.parseListPage)(q.page);
        const parsedStatuses = q.statuses
            ? q.statuses.split(',').map((s) => s.trim()).filter(Boolean)
            : undefined;
        let projectIn = null;
        if (role !== 'admin') {
            const memberships = await this.prisma.projectMember.findMany({
                where: { userId },
                select: { projectId: true },
            });
            projectIn = memberships.map((m) => m.projectId);
            if (q.projectIds?.trim()) {
                const wanted = new Set(q.projectIds.split(',').map((s) => s.trim()).filter(Boolean));
                projectIn = projectIn.filter((id) => wanted.has(id));
            }
        }
        else if (q.projectIds?.trim()) {
            projectIn = q.projectIds.split(',').map((s) => s.trim()).filter(Boolean);
        }
        if (projectIn !== null && projectIn.length === 0) {
            return {
                data: [],
                meta: {
                    total: 0,
                    page,
                    take,
                    pages: 1,
                    mode: 'offset',
                },
            };
        }
        const where = {};
        if (projectIn !== null) {
            where.projectId = { in: projectIn };
        }
        if (parsedStatuses?.length) {
            where.status = { in: parsedStatuses };
        }
        else if (q.status) {
            where.status = q.status;
        }
        if (q.search?.trim()) {
            where.title = { contains: q.search.trim(), mode: 'insensitive' };
        }
        if (q.dueFrom?.trim() || q.dueTo?.trim()) {
            const due = {};
            if (q.dueFrom?.trim()) {
                const d = new Date(q.dueFrom.trim());
                if (!Number.isNaN(d.getTime()))
                    due.gte = d;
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
        const adminAssignee = role === 'admin' && q.assigneeId?.trim() ? q.assigneeId.trim() : null;
        if (role !== 'admin' || adminAssignee) {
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
                    { status: { in: kanban_column_1.KANBAN_COLUMN_DB_STATUSES[kanbanColumn] } },
                ],
            };
        }
        const orderBy = kanbanColumnMode
            ? [
                { updatedAt: 'desc' },
                { id: 'desc' },
            ]
            : this.buildTaskOrderBy(q.sortBy, q.sortDir);
        const skip = kanbanBulk && !kanbanColumnMode ? 0 : (page - 1) * take;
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
                pages: kanbanBulk && !kanbanColumnMode
                    ? 1
                    : Math.ceil(total / take) || 1,
                mode: 'offset',
                ...(kanbanColumnMode && kanbanColumn
                    ? { kanbanColumn }
                    : {}),
            },
        };
    }
    async create(session, dto) {
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, dto.projectId);
        this.assertPlanningMutableRole(session.role);
        return this.prisma.$transaction(async (tx) => {
            await this.assertAssigneesInProject(tx, dto.projectId, dto.assigneeIds);
            const taskCount = await tx.task.count({
                where: { projectId: dto.projectId, deletedAt: null },
            });
            const taskNumber = taskCount + 1;
            const t = await tx.task.create({
                data: {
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
                const n = await tx.task.count({
                    where: {
                        id: { in: dto.dependsOnIds },
                        projectId: dto.projectId,
                        deletedAt: null,
                    },
                });
                if (n !== dto.dependsOnIds.length) {
                    throw new common_1.BadRequestException('Dependensi tidak valid atau task terkait telah dihapus');
                }
                for (const depId of dto.dependsOnIds) {
                    const ex = await tx.taskDependency.findFirst({
                        where: { taskId: t.id, dependsOnId: depId },
                    });
                    if (ex) {
                        await tx.taskDependency.update({
                            where: { id: ex.id },
                            data: { deletedAt: null, type: 'blocks' },
                        });
                    }
                    else {
                        await tx.taskDependency.create({
                            data: {
                                taskId: t.id,
                                dependsOnId: depId,
                                type: 'blocks',
                            },
                        });
                    }
                }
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
            await this.notifications.createMany(tx, memberIds.map((m) => ({
                userId: m.userId,
                actorId: session.id,
                actorName: session.name,
                entityType: 'task',
                entityId: t.id,
                entityName: t.title,
                action: 'created',
                message: `${session.name} created task "${t.title}"`,
                projectId: t.projectId,
            })));
            await (0, project_progress_1.recalcProjectProgress)(this.prisma, t.projectId);
            return t;
        });
    }
    async getById(userId, role, id) {
        const t = await this.prisma.task.findFirst({
            where: { id, deletedAt: null },
            select: {
                id: true,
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
                project: { select: { id: true, code: true, name: true } },
                assignees: {
                    select: { user: { select: { id: true, name: true, image: true } } },
                },
                attachments: { where: { deletedAt: null } },
                checklists: {
                    where: { deletedAt: null },
                    orderBy: { order: 'asc' },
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
            },
        });
        if (!t)
            throw new common_1.NotFoundException();
        await (0, project_access_1.assertProjectAccess)(this.prisma, userId, role, t.projectId);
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
        return { ...t, reporter, pmReporter, clientUser };
    }
    async update(session, id, dto) {
        const existing = await this.prisma.task.findFirst({
            where: { id, deletedAt: null },
            select: {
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
                assignees: { select: { userId: true } },
            },
        });
        if (!existing)
            throw new common_1.NotFoundException();
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, existing.projectId);
        if (session.role === 'developer') {
            await this.assertDeveloperAssignee(id, session.id);
            this.assertDeveloperTaskPatchAllowed(dto);
        }
        else {
            this.assertPlanningMutableRole(session.role);
        }
        const progressStatuses = ['in_progress', 'awaiting_approval', 'on_check', 'need_revision', 'completed'];
        if (dto.status && progressStatuses.includes(dto.status) && existing.status !== dto.status) {
            const deps = await this.prisma.taskDependency.findMany({
                where: {
                    taskId: id,
                    deletedAt: null,
                    dependsOn: { deletedAt: null },
                },
                include: { dependsOn: { select: { title: true, status: true } } },
            });
            const blockers = deps.filter((d) => !['completed', 'done'].includes(d.dependsOn.status));
            if (blockers.length > 0) {
                const titles = blockers.map((d) => `"${d.dependsOn.title}"`).join(', ');
                throw new common_1.BadRequestException(`Task ini diblokir oleh: ${titles}. Selesaikan dependensi terlebih dahulu.`);
            }
        }
        return this.prisma.$transaction(async (tx) => {
            if (dto.assigneeIds !== undefined) {
                await this.assertAssigneesInProject(tx, existing.projectId, dto.assigneeIds);
                await tx.taskAssignee.deleteMany({ where: { taskId: id } });
                if (dto.assigneeIds.length) {
                    await tx.taskAssignee.createMany({
                        data: dto.assigneeIds.map((userId) => ({ taskId: id, userId })),
                    });
                }
            }
            const t = await tx.task.update({
                where: { id },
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
                    completedAt: dto.status === 'done' || dto.status === 'completed'
                        ? new Date()
                        : dto.status
                            ? null
                            : undefined,
                },
                select: { id: true, title: true, projectId: true, status: true },
            });
            const normTagKey = (tags) => [...(tags ?? [])]
                .map((x) => x.trim())
                .filter(Boolean)
                .sort()
                .join('|');
            const sortedIds = (ids) => [...ids].sort().join(',');
            const changedFields = {};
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
            if (dto.parentTaskId !== undefined &&
                dto.parentTaskId !== existing.parentTaskId) {
                changedFields.parentTaskId = {
                    before: existing.parentTaskId,
                    after: dto.parentTaskId,
                };
            }
            if (dto.storyPoints !== undefined &&
                dto.storyPoints !== existing.storyPoints) {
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
            if (dto.tags !== undefined &&
                normTagKey(dto.tags) !== normTagKey(existing.tags)) {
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
            if (dto.clientUserId !== undefined &&
                dto.clientUserId !== existing.clientUserId) {
                changedFields.clientUserId = {
                    before: existing.clientUserId,
                    after: dto.clientUserId,
                };
            }
            if (dto.pmReporterId !== undefined &&
                dto.pmReporterId !== existing.pmReporterId) {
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
                    ? changedFields
                    : undefined,
            });
            await (0, project_progress_1.recalcProjectProgress)(this.prisma, t.projectId);
            return t;
        });
    }
    async remove(session, id) {
        const existing = await this.prisma.task.findFirst({
            where: { id, deletedAt: null },
            select: { projectId: true, title: true },
        });
        if (!existing)
            throw new common_1.NotFoundException();
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, existing.projectId);
        this.assertPlanningMutableRole(session.role);
        await this.prisma.$transaction(async (tx) => {
            const subtreeIds = await this.collectActiveSubtreeIds(tx, id);
            if (subtreeIds.length === 0)
                return;
            const rows = await tx.task.findMany({
                where: { id: { in: subtreeIds } },
                select: { id: true, title: true, taskNumber: true },
            });
            const proj = await tx.project.findUnique({
                where: { id: existing.projectId },
                select: { code: true },
            });
            const code = proj?.code ?? '';
            const pad = (n) => String(n).padStart(4, '0');
            const publicCodes = rows.map((r) => code ? `${code}-${pad(r.taskNumber)}` : `#${r.taskNumber}`);
            const removedAt = new Date();
            await tx.task.updateMany({
                where: { id: { in: subtreeIds } },
                data: { deletedAt: removedAt },
            });
            await this.compactTaskNumbersForProject(tx, existing.projectId);
            await this.activityLog.log(tx, {
                projectId: existing.projectId,
                entityType: 'task',
                entityId: id,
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
        await (0, project_progress_1.recalcProjectProgress)(this.prisma, existing.projectId);
        return { ok: true };
    }
    async bulkUpdate(session, body) {
        this.assertPlanningMutableRole(session.role);
        const first = await this.prisma.task.findFirst({
            where: { id: { in: body.ids }, deletedAt: null },
            select: { projectId: true },
        });
        if (!first)
            throw new common_1.BadRequestException('No tasks');
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, first.projectId);
        const sameProject = await this.prisma.task.count({
            where: {
                id: { in: body.ids },
                projectId: { not: first.projectId },
                deletedAt: null,
            },
        });
        if (sameProject)
            throw new common_1.BadRequestException('Tasks must share project');
        const patch = {};
        if (body.status !== undefined)
            patch.status = body.status;
        if (body.priority !== undefined)
            patch.priority = body.priority;
        if (body.sprintId !== undefined) {
            patch.sprintId = body.sprintId;
        }
        const affectedTasks = await this.prisma.task.findMany({
            where: { id: { in: body.ids }, deletedAt: null },
            select: { id: true, title: true, status: true, priority: true, sprintId: true },
        });
        let bulkSoftDeletedCount = 0;
        await this.prisma.$transaction(async (tx) => {
            if (body.action === 'delete') {
                const idSet = new Set();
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
                const pad = (n) => String(n).padStart(4, '0');
                const displayBefore = rows.map((r) => code ? `${code}-${pad(r.taskNumber)}` : `#${r.taskNumber}`);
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
                throw new common_1.BadRequestException('No fields to update');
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
        await (0, project_progress_1.recalcProjectProgress)(this.prisma, first.projectId);
        if (body.action === 'delete') {
            return { ok: true, deleted: bulkSoftDeletedCount };
        }
        return { ok: true, updated: body.ids.length };
    }
    async exportCsv(userId, role, projectId) {
        await (0, project_access_1.assertProjectAccess)(this.prisma, userId, role, projectId);
        if (role === 'viewer' ||
            role === 'client' ||
            role === 'developer') {
            throw new common_1.ForbiddenException();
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
            ...rows.map((r) => [
                `"${(r.title || '').replace(/"/g, '""')}"`,
                r.status,
                r.priority,
                (0, task_types_1.formatTaskTypeLabel)(r.type),
                r.storyPoints ?? '',
                r.dueDate ? r.dueDate.toISOString() : '',
                r.timeLogged ?? '',
            ].join(',')),
        ];
        return lines.join('\n');
    }
    async addComment(session, taskId, dto) {
        const t = await this.prisma.task.findFirst({
            where: { id: taskId, deletedAt: null },
            select: { projectId: true },
        });
        if (!t)
            throw new common_1.NotFoundException();
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, t.projectId);
        await this.assertCollaborativeTaskMutation(session, taskId);
        const text = (dto.content ?? '').trim();
        const attIn = dto.attachments ?? [];
        if (!text && attIn.length === 0) {
            throw new common_1.BadRequestException('Komentar harus berisi teks atau setidaknya satu lampiran');
        }
        return this.prisma.taskComment.create({
            data: {
                taskId,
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
    }
    async listComments(userId, role, taskId) {
        const t = await this.prisma.task.findFirst({
            where: { id: taskId, deletedAt: null },
            select: { projectId: true },
        });
        if (!t)
            throw new common_1.NotFoundException();
        await (0, project_access_1.assertProjectAccess)(this.prisma, userId, role, t.projectId);
        const comments = await this.prisma.taskComment.findMany({
            where: { taskId, deletedAt: null },
            orderBy: { createdAt: 'asc' },
            select: {
                id: true,
                content: true,
                createdAt: true,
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
        if (comments.length === 0)
            return [];
        const authorIds = [...new Set(comments.map((c) => c.authorId))];
        const authors = await this.prisma.user.findMany({
            where: { id: { in: authorIds } },
            select: { id: true, name: true, image: true },
        });
        const byId = new Map(authors.map((a) => [a.id, a]));
        return comments.map((c) => ({
            ...c,
            author: byId.get(c.authorId) ?? {
                id: c.authorId,
                name: 'Unknown',
                image: null,
            },
        }));
    }
    async updateComment(session, taskId, commentId, dto) {
        const c = await this.prisma.taskComment.findFirst({
            where: { id: commentId, taskId, deletedAt: null },
            select: { taskId: true, authorId: true, task: { select: { projectId: true } } },
        });
        if (!c || c.taskId !== taskId)
            throw new common_1.NotFoundException();
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, c.task.projectId);
        if (session.role === 'viewer' || session.role === 'client') {
            throw new common_1.ForbiddenException();
        }
        if (session.role === 'developer') {
            await this.assertDeveloperAssignee(taskId, session.id);
            if (c.authorId !== session.id)
                throw new common_1.ForbiddenException();
        }
        else {
            this.assertPlanningMutableRole(session.role);
            if (c.authorId !== session.id && session.role !== 'admin' && session.role !== 'pm') {
                throw new common_1.ForbiddenException();
            }
        }
        return this.prisma.taskComment.update({
            where: { id: commentId },
            data: { content: dto.content },
        });
    }
    async removeComment(session, taskId, commentId) {
        const c = await this.prisma.taskComment.findFirst({
            where: { id: commentId, taskId, deletedAt: null },
            select: {
                authorId: true,
                content: true,
                task: { select: { projectId: true } },
            },
        });
        if (!c)
            throw new common_1.NotFoundException();
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, c.task.projectId);
        await this.assertCollaborativeTaskMutation(session, taskId);
        if (c.authorId !== session.id) {
            throw new common_1.ForbiddenException();
        }
        const clipped = (c.content ?? '').slice(0, 120);
        await this.prisma.$transaction(async (tx) => {
            await tx.taskComment.update({
                where: { id: commentId },
                data: { deletedAt: new Date() },
            });
            await this.activityLog.log(tx, {
                projectId: c.task.projectId,
                entityType: 'task_comment',
                entityId: commentId,
                entityName: clipped || '(komentar)',
                action: 'deleted',
                actor: this.actor(session),
                metadata: { softDelete: true, taskId },
            });
        });
        return { ok: true };
    }
    async addChecklist(session, taskId, dto) {
        const t = await this.prisma.task.findFirst({
            where: { id: taskId, deletedAt: null },
            select: { projectId: true },
        });
        if (!t)
            throw new common_1.NotFoundException();
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, t.projectId);
        await this.assertCollaborativeTaskMutation(session, taskId);
        return this.prisma.taskChecklist.create({
            data: {
                taskId,
                text: dto.text,
                order: dto.order ?? 0,
            },
        });
    }
    async updateChecklist(session, taskId, checklistId, dto) {
        const row = await this.prisma.taskChecklist.findFirst({
            where: { id: checklistId, taskId, deletedAt: null },
            select: { taskId: true, task: { select: { projectId: true } } },
        });
        if (!row || row.taskId !== taskId)
            throw new common_1.NotFoundException();
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, row.task.projectId);
        await this.assertCollaborativeTaskMutation(session, taskId);
        return this.prisma.taskChecklist.update({
            where: { id: checklistId },
            data: dto,
        });
    }
    async removeChecklist(session, taskId, checklistId) {
        const row = await this.prisma.taskChecklist.findFirst({
            where: { id: checklistId, taskId, deletedAt: null },
            select: { taskId: true, task: { select: { projectId: true } } },
        });
        if (!row || row.taskId !== taskId)
            throw new common_1.NotFoundException();
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, row.task.projectId);
        await this.assertCollaborativeTaskMutation(session, taskId);
        await this.prisma.taskChecklist.update({
            where: { id: checklistId },
            data: { deletedAt: new Date() },
        });
        return { ok: true };
    }
    async logTime(session, taskId, dto) {
        const t = await this.prisma.task.findFirst({
            where: { id: taskId, deletedAt: null },
            select: { projectId: true, timeLogged: true },
        });
        if (!t)
            throw new common_1.NotFoundException();
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, t.projectId);
        await this.assertCollaborativeTaskMutation(session, taskId);
        return this.prisma.task.update({
            where: { id: taskId },
            data: { timeLogged: (t.timeLogged ?? 0) + dto.hours },
            select: { id: true, timeLogged: true },
        });
    }
    async addAttachment(session, taskId, body) {
        const t = await this.prisma.task.findFirst({
            where: { id: taskId, deletedAt: null },
            select: { projectId: true },
        });
        if (!t)
            throw new common_1.NotFoundException();
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, t.projectId);
        await this.assertCollaborativeTaskMutation(session, taskId);
        return this.prisma.taskAttachment.create({
            data: {
                taskId,
                url: body.url,
                name: body.name,
                mimeType: body.mimeType,
                size: body.size,
            },
        });
    }
    async removeAttachment(session, taskId, attachmentId) {
        const a = await this.prisma.taskAttachment.findFirst({
            where: { id: attachmentId, taskId, deletedAt: null },
            select: { taskId: true, task: { select: { projectId: true } } },
        });
        if (!a || a.taskId !== taskId)
            throw new common_1.NotFoundException();
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, a.task.projectId);
        await this.assertCollaborativeTaskMutation(session, taskId);
        await this.prisma.taskAttachment.update({
            where: { id: attachmentId },
            data: { deletedAt: new Date() },
        });
        return { ok: true };
    }
    async addDependency(session, taskId, dto) {
        const t = await this.prisma.task.findFirst({
            where: { id: taskId, deletedAt: null },
            select: { projectId: true },
        });
        if (!t)
            throw new common_1.NotFoundException();
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, t.projectId);
        this.assertPlanningMutableRole(session.role);
        const dep = await this.prisma.task.findFirst({
            where: { id: dto.dependsOnId, deletedAt: null },
            select: { projectId: true },
        });
        if (!dep || dep.projectId !== t.projectId) {
            throw new common_1.BadRequestException('Dependency must be same project');
        }
        const ex = await this.prisma.taskDependency.findFirst({
            where: { taskId, dependsOnId: dto.dependsOnId },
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
                dependsOnId: dto.dependsOnId,
                type: dto.type ?? 'blocks',
            },
        });
    }
    async removeDependency(session, taskId, depId) {
        const d = await this.prisma.taskDependency.findFirst({
            where: { id: depId, taskId, deletedAt: null },
            select: { taskId: true, task: { select: { projectId: true } } },
        });
        if (!d || d.taskId !== taskId)
            throw new common_1.NotFoundException();
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, d.task.projectId);
        this.assertPlanningMutableRole(session.role);
        await this.prisma.taskDependency.update({
            where: { id: depId },
            data: { deletedAt: new Date() },
        });
        return { ok: true };
    }
};
exports.TasksService = TasksService;
exports.TasksService = TasksService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        activity_log_service_1.ActivityLogService,
        notification_service_1.NotificationService])
], TasksService);
//# sourceMappingURL=tasks.service.js.map