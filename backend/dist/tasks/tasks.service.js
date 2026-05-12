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
const client_1 = require("@prisma/client");
const node_crypto_1 = require("node:crypto");
const task_types_1 = require("./task-types");
const list_pagination_1 = require("../common/list-pagination");
const prisma_service_1 = require("../prisma/prisma.service");
const activity_log_service_1 = require("../common/services/activity-log.service");
const notification_service_1 = require("../common/services/notification.service");
const project_access_1 = require("../lib/project-access");
const task_developer_scope_1 = require("../lib/task-developer-scope");
const project_progress_1 = require("../lib/project-progress");
const kanban_column_1 = require("./kanban-column");
function normalizeExternalTaskAttachmentUrl(raw) {
    const t = raw.trim();
    const withProto = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(t) ? t : `https://${t}`;
    const u = new URL(withProto);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
        throw new common_1.BadRequestException('Hanya URL http(s) yang diperbolehkan');
    }
    return u.toString();
}
function assertAndNormalizeTaskAttachmentUrl(url) {
    const t = url.trim();
    if (!t)
        throw new common_1.BadRequestException('URL wajib diisi');
    if (t.startsWith('/')) {
        if (!t.startsWith('/uploads/')) {
            throw new common_1.BadRequestException('Path lampiran tidak valid');
        }
        return t;
    }
    try {
        return normalizeExternalTaskAttachmentUrl(t);
    }
    catch (e) {
        if (e instanceof common_1.BadRequestException)
            throw e;
        throw new common_1.BadRequestException('URL tidak valid');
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
            checklistItems: { where: { deletedAt: null } },
        },
    },
    dependsOn: {
        where: {
            deletedAt: null,
            dependsOn: { deletedAt: null },
        },
        select: { dependsOnId: true },
    },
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
    clipCommentAuditPreview(raw, max = 100) {
        const t = (raw ?? '').replace(/\s+/g, ' ').trim();
        if (!t)
            return '(tanpa teks)';
        return t.length > max ? `${t.slice(0, max)}…` : t;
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
    async assertCollaborativeTaskMutation(session, taskId, resolvedRole) {
        const role = resolvedRole ?? session.role;
        if (role === 'viewer' || role === 'client') {
            throw new common_1.ForbiddenException();
        }
        if (role === 'developer') {
            await this.assertDeveloperAssignee(taskId, session.id);
            return;
        }
        this.assertPlanningMutableRole(role);
    }
    async assertTaskCommentCollaboration(session, taskId, resolvedRole) {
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
            'dependsOnIds',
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
    async resolveDependsOnLookupKeysInProject(projectId, lookupKeys) {
        const uniqueInputs = [...new Set(lookupKeys)];
        const out = [];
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
                throw new common_1.BadRequestException('Dependensi tidak valid atau task terkait telah dihapus');
            }
            out.push(row.id);
        }
        return [...new Set(out)];
    }
    async replaceTaskDependencies(tx, params) {
        const { taskId, projectId, dependsOnTaskIds } = params;
        const unique = [...new Set(dependsOnTaskIds)];
        if (unique.includes(taskId)) {
            throw new common_1.BadRequestException('Task tidak boleh bergantung pada dirinya sendiri');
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
                throw new common_1.BadRequestException('Dependensi tidak valid atau task terkait telah dihapus');
            }
        }
        const removedAt = new Date();
        if (unique.length === 0) {
            await tx.taskDependency.updateMany({
                where: { taskId, deletedAt: null },
                data: { deletedAt: removedAt },
            });
        }
        else {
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
            }
            else {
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
    buildTaskWhere(q, opts) {
        const where = { projectId: q.projectId, deletedAt: null };
        if (q.sprintId)
            where.sprintId = q.sprintId;
        if (opts?.backlogTodoPlanning) {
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
            return {
                ...where,
                OR: [
                    (0, kanban_column_1.prismaWhereStatusMatchesKanbanColumn)('backlog'),
                    (0, kanban_column_1.prismaWhereStatusMatchesKanbanColumn)('todo'),
                ],
            };
        }
        if (q.statuses?.length) {
            where.status = { in: q.statuses, mode: client_1.Prisma.QueryMode.insensitive };
        }
        else if (q.status) {
            where.status = {
                equals: q.status,
                mode: client_1.Prisma.QueryMode.insensitive,
            };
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
            status: {
                notIn: ['completed', 'cancelled', 'canceled', 'done'],
                mode: client_1.Prisma.QueryMode.insensitive,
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
        const effectiveRole = await (0, project_access_1.assertProjectAccess)(this.prisma, userId, role, q.projectId);
        const backlogTodoPlanning = q.backlogTodoBand === '1' || q.backlogTodoBand === 'true';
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
        const parsedStatuses = backlogTodoPlanning
            ? undefined
            : q.statuses
                ? q.statuses.split(',').map((s) => s.trim()).filter(Boolean)
                : undefined;
        const qForWhere = forGantt && effectiveRole === 'developer'
            ? {
                ...q,
                assigneeId: undefined,
                statuses: parsedStatuses,
            }
            : { ...q, statuses: parsedStatuses };
        const scopedWhere = this.scopeTaskWhereForRole(effectiveRole, userId, this.buildTaskWhere(qForWhere, {
            backlogTodoPlanning,
        }), forGantt);
        let where = q.stalePreset?.trim()
            ? this.mergeStalePresetIntoWhere(scopedWhere, q.stalePreset)
            : scopedWhere;
        if (kanbanColumnMode && kanbanColumn) {
            where = {
                AND: [where, (0, kanban_column_1.prismaWhereStatusMatchesKanbanColumn)(kanbanColumn)],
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
        const effectiveRole = await (0, project_access_1.resolveEffectiveRole)(this.prisma, userId, role);
        let projectIn = null;
        if (effectiveRole !== 'admin') {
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
            where.status = {
                in: parsedStatuses,
                mode: client_1.Prisma.QueryMode.insensitive,
            };
        }
        else if (q.status) {
            where.status = {
                equals: q.status,
                mode: client_1.Prisma.QueryMode.insensitive,
            };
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
        const adminAssignee = effectiveRole === 'admin' && q.assigneeId?.trim()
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
                    (0, kanban_column_1.prismaWhereStatusMatchesKanbanColumn)(kanbanColumn),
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
                    shareToken: (0, node_crypto_1.randomUUID)(),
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
                const dependsOnTaskIds = await this.resolveDependsOnLookupKeysInProject(dto.projectId, dto.dependsOnIds);
                await this.replaceTaskDependencies(tx, {
                    taskId: t.id,
                    projectId: dto.projectId,
                    dependsOnTaskIds,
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
    async ensureTaskShareToken(taskId) {
        const cur = await this.prisma.task.findUnique({
            where: { id: taskId },
            select: { shareToken: true },
        });
        if (cur?.shareToken)
            return cur.shareToken;
        for (let attempt = 0; attempt < 8; attempt++) {
            const token = (0, node_crypto_1.randomUUID)();
            const updated = await this.prisma.task.updateMany({
                where: { id: taskId, shareToken: null },
                data: { shareToken: token },
            });
            if (updated.count > 0)
                return token;
            const again = await this.prisma.task.findUnique({
                where: { id: taskId },
                select: { shareToken: true },
            });
            if (again?.shareToken)
                return again.shareToken;
        }
        throw new common_1.ServiceUnavailableException('Could not allocate task share token');
    }
    async getById(userId, role, id) {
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
            },
        });
        if (!t)
            throw new common_1.NotFoundException();
        await (0, project_access_1.assertProjectAccess)(this.prisma, userId, role, t.projectId);
        const shareToken = t.shareToken ?? (await this.ensureTaskShareToken(t.id));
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
    async update(session, id, dto) {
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
                assignees: { select: { userId: true } },
                dependsOn: {
                    where: { deletedAt: null, dependsOn: { deletedAt: null } },
                    select: { dependsOnId: true },
                },
            },
        });
        if (!existing)
            throw new common_1.NotFoundException();
        const internalTaskId = existing.id;
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, existing.projectId);
        if (session.role === 'developer') {
            await this.assertDeveloperAssignee(internalTaskId, session.id);
            this.assertDeveloperTaskPatchAllowed(dto);
        }
        else {
            this.assertPlanningMutableRole(session.role);
        }
        let resolvedDependsOnTaskIds;
        if (dto.dependsOnIds !== undefined) {
            resolvedDependsOnTaskIds = await this.resolveDependsOnLookupKeysInProject(existing.projectId, dto.dependsOnIds);
        }
        const progressStatuses = ['in_progress', 'awaiting_approval', 'on_check', 'need_revision', 'completed'];
        if (dto.status &&
            progressStatuses.includes(dto.status) &&
            (0, kanban_column_1.taskStatusToKanbanColumn)(existing.status) !== (0, kanban_column_1.taskStatusToKanbanColumn)(dto.status)) {
            const depIdsForBlockerCheck = resolvedDependsOnTaskIds ??
                existing.dependsOn.map((d) => d.dependsOnId);
            if (depIdsForBlockerCheck.length > 0) {
                const depTasks = await this.prisma.task.findMany({
                    where: { id: { in: depIdsForBlockerCheck }, deletedAt: null },
                    select: { title: true, status: true },
                });
                const blockers = depTasks.filter((tk) => !['completed', 'done'].includes(tk.status));
                if (blockers.length > 0) {
                    const titles = blockers.map((d) => `"${d.title}"`).join(', ');
                    throw new common_1.BadRequestException(`Task ini diblokir oleh: ${titles}. Selesaikan dependensi terlebih dahulu.`);
                }
            }
        }
        return this.prisma.$transaction(async (tx) => {
            if (dto.assigneeIds !== undefined) {
                await this.assertAssigneesInProject(tx, existing.projectId, dto.assigneeIds);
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
        const lookupKey = id.trim();
        const existing = await this.prisma.task.findFirst({
            where: {
                deletedAt: null,
                OR: [{ id: lookupKey }, { shareToken: lookupKey }],
            },
            select: { id: true, projectId: true, title: true },
        });
        if (!existing)
            throw new common_1.NotFoundException();
        const internalTaskId = existing.id;
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, existing.projectId);
        this.assertPlanningMutableRole(session.role);
        await this.prisma.$transaction(async (tx) => {
            const subtreeIds = await this.collectActiveSubtreeIds(tx, internalTaskId);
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
        const effectiveRole = await (0, project_access_1.assertProjectAccess)(this.prisma, userId, role, projectId);
        if (effectiveRole === 'viewer' ||
            effectiveRole === 'client' ||
            effectiveRole === 'developer') {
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
    async resolveTaskForScopedRoutes(lookupKey) {
        const key = lookupKey.trim();
        if (!key)
            return null;
        return this.prisma.task.findFirst({
            where: {
                deletedAt: null,
                OR: [{ id: key }, { shareToken: key }],
            },
            select: { id: true, projectId: true },
        });
    }
    async addComment(session, taskLookup, dto) {
        const t = await this.resolveTaskForScopedRoutes(taskLookup);
        if (!t)
            throw new common_1.NotFoundException();
        const effectiveRole = await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, t.projectId);
        await this.assertTaskCommentCollaboration(session, t.id, effectiveRole);
        const text = (dto.content ?? '').trim();
        const attIn = dto.attachments ?? [];
        if (!text && attIn.length === 0) {
            throw new common_1.BadRequestException('Komentar harus berisi teks atau setidaknya satu lampiran');
        }
        const previewLabel = text.length > 0
            ? this.clipCommentAuditPreview(text)
            : attIn.length > 0
                ? '(hanya lampiran)'
                : '(tanpa teks)';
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
            return created;
        });
    }
    async listComments(userId, role, taskLookup) {
        const t = await this.resolveTaskForScopedRoutes(taskLookup);
        if (!t)
            throw new common_1.NotFoundException();
        await (0, project_access_1.assertProjectAccess)(this.prisma, userId, role, t.projectId);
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
    async listCommentAudit(userId, role, taskLookup) {
        const r = role.trim().toLowerCase();
        if (r !== 'admin' && r !== 'administrator') {
            throw new common_1.ForbiddenException();
        }
        const resolved = await this.resolveTaskForScopedRoutes(taskLookup);
        if (!resolved)
            throw new common_1.NotFoundException();
        await (0, project_access_1.assertProjectAccess)(this.prisma, userId, role, resolved.projectId);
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
    async updateComment(session, taskLookup, commentId, dto) {
        const resolved = await this.resolveTaskForScopedRoutes(taskLookup);
        if (!resolved)
            throw new common_1.NotFoundException();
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
        if (!c || c.taskId !== taskId)
            throw new common_1.NotFoundException();
        const effectiveRole = await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, c.task.projectId);
        await this.assertTaskCommentCollaboration(session, taskId, effectiveRole);
        if (c.authorId !== session.id)
            throw new common_1.ForbiddenException();
        const trimmed = (dto.content ?? '').trim();
        if (!trimmed && c._count.attachments === 0) {
            throw new common_1.BadRequestException('Komentar harus berisi teks atau setidaknya satu lampiran');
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
        const changes = {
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
                changes: changes,
                metadata: { commentId },
            });
            return updated;
        });
    }
    async removeComment(session, taskLookup, commentId) {
        const resolved = await this.resolveTaskForScopedRoutes(taskLookup);
        if (!resolved)
            throw new common_1.NotFoundException();
        const taskId = resolved.id;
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
        const effectiveRole = await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, c.task.projectId);
        await this.assertTaskCommentCollaboration(session, taskId, effectiveRole);
        if (c.authorId !== session.id) {
            throw new common_1.ForbiddenException();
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
    async addChecklistGroup(session, taskLookup, dto) {
        const t = await this.resolveTaskForScopedRoutes(taskLookup);
        if (!t)
            throw new common_1.NotFoundException();
        const taskId = t.id;
        const effectiveRole = await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, t.projectId);
        await this.assertCollaborativeTaskMutation(session, taskId, effectiveRole);
        const maxOrder = await this.prisma.taskChecklistGroup.aggregate({
            where: { taskId, deletedAt: null },
            _max: { order: true },
        });
        const order = dto.order ?? (maxOrder._max.order ?? -1) + 1;
        const title = dto.title?.trim() ||
            `Checklist ${(await this.prisma.taskChecklistGroup.count({ where: { taskId, deletedAt: null } })) + 1}`;
        return this.prisma.taskChecklistGroup.create({
            data: { taskId, title, order },
        });
    }
    async updateChecklistGroup(session, taskLookup, groupId, dto) {
        const resolved = await this.resolveTaskForScopedRoutes(taskLookup);
        if (!resolved)
            throw new common_1.NotFoundException();
        const taskId = resolved.id;
        const row = await this.prisma.taskChecklistGroup.findFirst({
            where: { id: groupId, taskId, deletedAt: null },
            select: { task: { select: { projectId: true } } },
        });
        if (!row)
            throw new common_1.NotFoundException();
        const effectiveRole = await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, row.task.projectId);
        await this.assertCollaborativeTaskMutation(session, taskId, effectiveRole);
        if (dto.title === undefined && dto.order === undefined) {
            throw new common_1.BadRequestException('Tidak ada field untuk diperbarui.');
        }
        return this.prisma.taskChecklistGroup.update({
            where: { id: groupId },
            data: {
                ...(dto.title !== undefined && { title: dto.title.trim() }),
                ...(dto.order !== undefined && { order: dto.order }),
            },
        });
    }
    async removeChecklistGroup(session, taskLookup, groupId) {
        const resolved = await this.resolveTaskForScopedRoutes(taskLookup);
        if (!resolved)
            throw new common_1.NotFoundException();
        const taskId = resolved.id;
        const row = await this.prisma.taskChecklistGroup.findFirst({
            where: { id: groupId, taskId, deletedAt: null },
            select: { task: { select: { projectId: true } } },
        });
        if (!row)
            throw new common_1.NotFoundException();
        const effectiveRole = await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, row.task.projectId);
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
    async addChecklist(session, taskLookup, dto) {
        const t = await this.resolveTaskForScopedRoutes(taskLookup);
        if (!t)
            throw new common_1.NotFoundException();
        const taskId = t.id;
        const effectiveRole = await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, t.projectId);
        await this.assertCollaborativeTaskMutation(session, taskId, effectiveRole);
        const g = await this.prisma.taskChecklistGroup.findFirst({
            where: { id: dto.groupId, taskId, deletedAt: null },
            select: { id: true },
        });
        if (!g)
            throw new common_1.NotFoundException();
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
    async updateChecklist(session, taskLookup, checklistId, dto) {
        const resolved = await this.resolveTaskForScopedRoutes(taskLookup);
        if (!resolved)
            throw new common_1.NotFoundException();
        const taskId = resolved.id;
        const row = await this.prisma.taskChecklistItem.findFirst({
            where: { id: checklistId, taskId, deletedAt: null },
            select: { taskId: true, task: { select: { projectId: true } } },
        });
        if (!row || row.taskId !== taskId)
            throw new common_1.NotFoundException();
        const effectiveRole = await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, row.task.projectId);
        await this.assertCollaborativeTaskMutation(session, taskId, effectiveRole);
        if (dto.text === undefined &&
            dto.done === undefined &&
            dto.order === undefined) {
            throw new common_1.BadRequestException('Tidak ada field untuk diperbarui.');
        }
        const data = {
            ...(dto.text !== undefined && { text: dto.text }),
            ...(dto.done !== undefined && { done: dto.done }),
            ...(dto.order !== undefined && { order: dto.order }),
        };
        return this.prisma.taskChecklistItem.update({
            where: { id: checklistId },
            data,
        });
    }
    async removeChecklist(session, taskLookup, checklistId) {
        const resolved = await this.resolveTaskForScopedRoutes(taskLookup);
        if (!resolved)
            throw new common_1.NotFoundException();
        const taskId = resolved.id;
        const row = await this.prisma.taskChecklistItem.findFirst({
            where: { id: checklistId, taskId, deletedAt: null },
            select: { taskId: true, task: { select: { projectId: true } } },
        });
        if (!row || row.taskId !== taskId)
            throw new common_1.NotFoundException();
        const effectiveRole = await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, row.task.projectId);
        await this.assertCollaborativeTaskMutation(session, taskId, effectiveRole);
        await this.prisma.taskChecklistItem.update({
            where: { id: checklistId },
            data: { deletedAt: new Date() },
        });
        return { ok: true };
    }
    async logTime(session, taskLookup, dto) {
        const key = taskLookup.trim();
        const t = await this.prisma.task.findFirst({
            where: {
                deletedAt: null,
                OR: [{ id: key }, { shareToken: key }],
            },
            select: { id: true, projectId: true, timeLogged: true },
        });
        if (!t)
            throw new common_1.NotFoundException();
        const taskId = t.id;
        const effectiveRole = await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, t.projectId);
        await this.assertCollaborativeTaskMutation(session, taskId, effectiveRole);
        return this.prisma.task.update({
            where: { id: taskId },
            data: { timeLogged: (t.timeLogged ?? 0) + dto.hours },
            select: { id: true, timeLogged: true },
        });
    }
    async addAttachment(session, taskLookup, body) {
        const t = await this.resolveTaskForScopedRoutes(taskLookup);
        if (!t)
            throw new common_1.NotFoundException();
        const taskId = t.id;
        const effectiveRole = await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, t.projectId);
        await this.assertCollaborativeTaskMutation(session, taskId, effectiveRole);
        const name = body.name.trim();
        if (!name)
            throw new common_1.BadRequestException('Nama lampiran wajib diisi');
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
    async updateAttachment(session, taskLookup, attachmentId, dto) {
        if (dto.url === undefined && dto.name === undefined) {
            throw new common_1.BadRequestException('Tidak ada perubahan');
        }
        const resolved = await this.resolveTaskForScopedRoutes(taskLookup);
        if (!resolved)
            throw new common_1.NotFoundException();
        const taskId = resolved.id;
        const a = await this.prisma.taskAttachment.findFirst({
            where: { id: attachmentId, taskId, deletedAt: null },
            select: { taskId: true, task: { select: { projectId: true } } },
        });
        if (!a || a.taskId !== taskId)
            throw new common_1.NotFoundException();
        const effectiveRole = await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, a.task.projectId);
        await this.assertCollaborativeTaskMutation(session, taskId, effectiveRole);
        const data = {};
        if (dto.url !== undefined) {
            data.url = assertAndNormalizeTaskAttachmentUrl(dto.url);
            data.mimeType = null;
            data.size = null;
        }
        if (dto.name !== undefined) {
            const name = dto.name.trim();
            if (!name)
                throw new common_1.BadRequestException('Nama lampiran tidak boleh kosong');
            data.name = name;
        }
        return this.prisma.taskAttachment.update({
            where: { id: attachmentId },
            data,
        });
    }
    async removeAttachment(session, taskLookup, attachmentId) {
        const resolved = await this.resolveTaskForScopedRoutes(taskLookup);
        if (!resolved)
            throw new common_1.NotFoundException();
        const taskId = resolved.id;
        const a = await this.prisma.taskAttachment.findFirst({
            where: { id: attachmentId, taskId, deletedAt: null },
            select: { taskId: true, task: { select: { projectId: true } } },
        });
        if (!a || a.taskId !== taskId)
            throw new common_1.NotFoundException();
        const effectiveRole = await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, a.task.projectId);
        await this.assertCollaborativeTaskMutation(session, taskId, effectiveRole);
        await this.prisma.taskAttachment.update({
            where: { id: attachmentId },
            data: { deletedAt: new Date() },
        });
        return { ok: true };
    }
    async addDependency(session, taskLookup, dto) {
        const t = await this.resolveTaskForScopedRoutes(taskLookup);
        if (!t)
            throw new common_1.NotFoundException();
        const taskId = t.id;
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, t.projectId);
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
            throw new common_1.BadRequestException('Dependensi tidak valid atau task terkait telah dihapus');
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
    async removeDependency(session, taskLookup, depId) {
        const resolved = await this.resolveTaskForScopedRoutes(taskLookup);
        if (!resolved)
            throw new common_1.NotFoundException();
        const taskId = resolved.id;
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