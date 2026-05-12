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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ReportsService = void 0;
const common_1 = require("@nestjs/common");
const pdfkit_1 = __importDefault(require("pdfkit"));
const client_1 = require("@prisma/client");
const task_types_1 = require("../tasks/task-types");
const prisma_service_1 = require("../prisma/prisma.service");
const project_access_1 = require("../lib/project-access");
const project_task_counts_1 = require("../lib/project-task-counts");
const task_developer_scope_1 = require("../lib/task-developer-scope");
const DONE_STATUSES = ['done', 'completed'];
const CANCEL_STATUSES = ['cancelled', 'canceled'];
function taskDistributionBucket(status) {
    const s = status.toLowerCase();
    if (s === 'done' || s === 'completed')
        return 'done';
    if (s === 'backlog')
        return 'backlog';
    if (s === 'todo')
        return 'todo';
    if (s === 'in_progress')
        return 'in_progress';
    if (s === 'awaiting_approval')
        return 'awaiting_approval';
    if (s === 'on_check')
        return 'on_check';
    if (s === 'need_revision')
        return 'need_revision';
    if (s === 'in_review' || s === 'review' || s === 'testing')
        return 'in_review';
    return 'other';
}
function eachDayInclusive(start, end, maxDays = 90) {
    const out = [];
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
const NON_TERMINAL_PROJECT_STATUSES = ['completed', 'cancelled', 'archived'];
function taskDashboardScopeParts(where) {
    if (!('AND' in where) || !Array.isArray(where.AND)) {
        return { blocked: false, projectIds: [] };
    }
    for (const part of where.AND) {
        if (!part || typeof part !== 'object' || !('projectId' in part))
            continue;
        const pid = part.projectId;
        if (pid === '__no_access__')
            return { blocked: true, projectIds: [] };
        if (typeof pid === 'string')
            return { blocked: false, projectIds: [pid] };
        if (pid &&
            typeof pid === 'object' &&
            'in' in pid &&
            Array.isArray(pid.in)) {
            return { blocked: false, projectIds: pid.in };
        }
    }
    return { blocked: false, projectIds: [] };
}
let ReportsService = class ReportsService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    activeProjectWhere() {
        return {
            status: { notIn: [...NON_TERMINAL_PROJECT_STATUSES] },
            deletedAt: null,
        };
    }
    projectWhereForDashboard(userId, role) {
        const active = this.activeProjectWhere();
        if (role === 'admin') {
            return active;
        }
        return {
            AND: [active, { members: { some: { userId } } }],
        };
    }
    async accessibleProjectIds(userId, role) {
        const rows = await this.prisma.project.findMany({
            where: this.projectWhereForDashboard(userId, role),
            select: { id: true },
        });
        return rows.map((r) => r.id);
    }
    async assertDashboardProjectRead(userId, role, projectId) {
        if (role === 'admin')
            return;
        await (0, project_access_1.assertProjectAccess)(this.prisma, userId, role, projectId);
    }
    mergeDeveloperAssignedReportsScope(role, userId, base) {
        if (role.toLowerCase() !== 'developer')
            return base;
        const a = (0, task_developer_scope_1.taskWhereDeveloperAssignedOnly)(userId);
        if ('AND' in base && Array.isArray(base.AND)) {
            return { AND: [...base.AND, a] };
        }
        return { AND: [base, a] };
    }
    mergeDeveloperGanttDashboardScope(role, userId, base) {
        if (role.toLowerCase() !== 'developer')
            return base;
        const g = (0, task_developer_scope_1.taskWhereDeveloperGanttInvolved)(userId);
        if ('AND' in base && Array.isArray(base.AND)) {
            return { AND: [...base.AND, g] };
        }
        return { AND: [base, g] };
    }
    async taskWhereForDashboardScope(userId, role, projectIdParam) {
        const activeTask = { deletedAt: null };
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
    async dashboardTaskDistribution(userId, role, projectIdParam) {
        const base = this.mergeDeveloperAssignedReportsScope(role, userId, await this.taskWhereForDashboardScope(userId, role, projectIdParam));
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
        const order = [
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
    async dashboardProgressOverview(userId, role, projectIdParam) {
        const base = this.mergeDeveloperAssignedReportsScope(role, userId, await this.taskWhereForDashboardScope(userId, role, projectIdParam));
        const tasks = await this.prisma.task.findMany({
            where: base,
            select: { status: true, priority: true, dueDate: true },
        });
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        let completed = 0;
        let inProgress = 0;
        let overdue = 0;
        const priMap = {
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
            if (isCancel)
                continue;
            inProgress += 1;
            const p = (t.priority || 'medium').toLowerCase();
            if (p in priMap)
                priMap[p] += 1;
            else
                priMap.medium += 1;
            if (t.dueDate) {
                const d = new Date(t.dueDate);
                d.setHours(0, 0, 0, 0);
                if (d < today)
                    overdue += 1;
            }
        }
        const total = tasks.length;
        const completionPercent = total > 0 ? Math.round((completed / total) * 100) : 0;
        const byPriority = ['critical', 'high', 'medium', 'low'].map((priority) => ({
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
    async dashboardUpcomingDeadlines(userId, role, projectIdParam) {
        const base = this.mergeDeveloperAssignedReportsScope(role, userId, await this.taskWhereForDashboardScope(userId, role, projectIdParam));
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const tasks = await this.prisma.task.findMany({
            where: {
                ...base,
                dueDate: { not: null },
                status: { notIn: [...DONE_STATUSES, ...CANCEL_STATUSES] },
            },
            select: {
                id: true,
                title: true,
                dueDate: true,
                project: { select: { id: true, name: true } },
            },
            orderBy: { dueDate: 'asc' },
            take: 20,
        });
        const items = tasks.map((t) => {
            const due = t.dueDate ? new Date(t.dueDate) : null;
            let overdueDays = null;
            if (due) {
                due.setHours(0, 0, 0, 0);
                if (due < today) {
                    overdueDays = Math.ceil((today.getTime() - due.getTime()) / (24 * 60 * 60 * 1000));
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
        return { items };
    }
    async progress(userId, role, projectId) {
        await (0, project_access_1.assertProjectAccess)(this.prisma, userId, role, projectId);
        if (role !== 'admin' && role !== 'pm')
            throw new common_1.ForbiddenException();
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
        return { byStatus, byPriority };
    }
    async workload(userId, role, projectId) {
        await (0, project_access_1.assertProjectAccess)(this.prisma, userId, role, projectId);
        if (role !== 'admin' && role !== 'pm')
            throw new common_1.ForbiddenException();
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
    async burndown(userId, role, projectId, sprintId) {
        await (0, project_access_1.assertProjectAccess)(this.prisma, userId, role, projectId);
        if (role !== 'admin' && role !== 'pm')
            throw new common_1.ForbiddenException();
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
        if (!sprint)
            throw new common_1.NotFoundException();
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
        const points = (t) => t.storyPoints ?? 1;
        const totalPoints = tasks.reduce((s, t) => s + points(t), 0);
        function remainingOnDay(day) {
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
    async maintenanceSummary(userId, role, projectId, from, to) {
        await (0, project_access_1.assertProjectAccess)(this.prisma, userId, role, projectId);
        if (role !== 'admin' && role !== 'pm')
            throw new common_1.ForbiddenException();
        const where = { projectId };
        if (from || to) {
            where.createdAt = {};
            if (from)
                where.createdAt.gte = new Date(from);
            if (to)
                where.createdAt.lte = new Date(to);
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
    async assetsReport(userId, role, projectId) {
        await (0, project_access_1.assertProjectAccess)(this.prisma, userId, role, projectId);
        if (role !== 'admin' && role !== 'pm')
            throw new common_1.ForbiddenException();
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
    async dashboardKpiCards(userId, role) {
        const r = role.toLowerCase();
        const projectFilter = this.projectWhereForDashboard(userId, role);
        const ids = await this.accessibleProjectIds(userId, role);
        const noAccess = ids.length === 0;
        const taskInScope = noAccess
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
                        projectRole: { in: [client_1.ProjectRole.PM, client_1.ProjectRole.DEVELOPER] },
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
            const memberScope = {
                members: { some: { userId } },
                deletedAt: null,
            };
            const [totalProjects, activeProjects, memberProjectRows, totalTasks, inProgress] = await this.prisma.$transaction([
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
                        projectRole: client_1.ProjectRole.CLIENT,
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
            const [totalTasks, openTasks, needRevision, completed] = await this.prisma.$transaction([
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
        const devAssigned = {
            AND: [taskInScope, (0, task_developer_scope_1.taskWhereDeveloperAssignedOnly)(userId)],
        };
        const devTotalWhere = {
            AND: [
                taskInScope,
                (0, task_developer_scope_1.taskWhereDeveloperAssignedOnly)(userId),
                { status: { notIn: [...CANCEL_STATUSES] } },
            ],
        };
        const [totalTasks, openTasks, inProgress, needRevision, completed] = await this.prisma.$transaction([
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
    async dashboard(userId, role) {
        const r = role.toLowerCase();
        const projectFilter = this.projectWhereForDashboard(userId, role);
        const notDone = { notIn: [...DONE_STATUSES, ...CANCEL_STATUSES] };
        const openTaskWhere = {
            status: notDone,
            project: projectFilter,
            deletedAt: null,
            ...(r === 'developer' ? { assignees: { some: { userId } } } : {}),
        };
        const [projectCount, clientCount, userCount, openTasksCount, myTasks, accessibleProjects, recentProjects, assigneeRows,] = await this.prisma.$transaction([
            this.prisma.project.count({ where: projectFilter }),
            this.prisma.client.count({
                where: { projects: { some: projectFilter } },
            }),
            this.prisma.user.count({ where: { status: 'active' } }),
            this.prisma.task.count({ where: openTaskWhere }),
            this.prisma.task.findMany({
                where: {
                    project: projectFilter,
                    deletedAt: null,
                    status: notDone,
                    assignees: { some: { userId } },
                },
                select: {
                    id: true,
                    title: true,
                    status: true,
                    priority: true,
                    dueDate: true,
                    project: { select: { id: true, name: true } },
                },
                orderBy: [{ dueDate: 'asc' }, { title: 'asc' }],
                take: 20,
            }),
            this.prisma.project.findMany({
                where: projectFilter,
                select: { id: true, name: true },
                orderBy: { name: 'asc' },
            }),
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
                take: 8,
            }),
            this.prisma.taskAssignee.findMany({
                where: {
                    task: {
                        ...openTaskWhere,
                    },
                },
                select: { userId: true },
            }),
        ]);
        const wlCount = new Map();
        for (const row of assigneeRows) {
            wlCount.set(row.userId, (wlCount.get(row.userId) ?? 0) + 1);
        }
        const teamWorkloadRows = [...wlCount.entries()].map(([uid, n]) => ({
            userId: uid,
            n,
        }));
        const wlIds = teamWorkloadRows.map((r) => r.userId);
        const wlUsers = wlIds.length > 0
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
        }))
            .sort((a, b) => b.taskCount - a.taskCount)
            .slice(0, 12);
        const kpiCards = await this.dashboardKpiCards(userId, role);
        const recentIds = recentProjects.map((p) => p.id);
        const recentStats = await (0, project_task_counts_1.taskCountsByProjectId)(this.prisma, recentIds);
        const recentProjectsWithTasks = recentProjects.map((p) => {
            const t = recentStats.get(p.id) ?? { taskDone: 0, taskTotal: 0 };
            return { ...p, taskDone: t.taskDone, taskTotal: t.taskTotal };
        });
        return {
            stats: {
                projects: projectCount,
                clients: clientCount,
                users: userCount,
                openTasks: openTasksCount,
            },
            kpiCards,
            accessibleProjects,
            recentProjects: recentProjectsWithTasks,
            teamWorkload,
            myTasks,
        };
    }
    async dashboardGanttBundle(userId, role, projectIdParam) {
        const baseRaw = await this.taskWhereForDashboardScope(userId, role, projectIdParam);
        const base = this.mergeDeveloperGanttDashboardScope(role, userId, baseRaw);
        const { blocked, projectIds: scopeProjectIds } = taskDashboardScopeParts(base);
        if (blocked) {
            return {
                tasks: [],
                sprints: [],
            };
        }
        const projectIds = scopeProjectIds.length > 0
            ? [...scopeProjectIds]
            : [];
        const sprintProjectFilter = projectIds.length > 0 ? projectIds : ['__no_sprint_match__'];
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
    async tasksTablePdf(userId, role, projectId, filters) {
        await (0, project_access_1.assertProjectAccess)(this.prisma, userId, role, projectId);
        if (role !== 'admin' && role !== 'pm')
            throw new common_1.ForbiddenException();
        const where = {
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
                parentTask: {
                    where: { deletedAt: null },
                    select: {
                        taskNumber: true,
                        title: true,
                        project: { select: { code: true } },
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
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            take: 2000,
        });
        const userIds = [
            ...new Set(rows
                .flatMap((r) => [r.pmReporterId, r.clientUserId])
                .filter((x) => Boolean(x))),
        ];
        const users = userIds.length > 0
            ? await this.prisma.user.findMany({
                where: { id: { in: userIds } },
                select: { id: true, name: true },
            })
            : [];
        const userMap = new Map(users.map((u) => [u.id, u.name]));
        const projectMeta = rows[0]?.project ??
            (await this.prisma.project.findUnique({
                where: { id: projectId },
                select: { code: true, name: true },
            }));
        const printedAt = fmtDateTimeDdMmYyyy(new Date());
        const fmtDate = fmtDateDdMmYyyy;
        const pdfPlain = (s, max) => {
            if (s == null || s === '')
                return '—';
            const t = String(s).replace(/\s+/g, ' ').trim();
            if (t.length <= max)
                return t;
            return `${t.slice(0, Math.max(0, max - 1))}…`;
        };
        const formatTaskPublicId = (code, taskNumber) => `${code}-${String(taskNumber).padStart(4, '0')}`;
        const parentRefPlain = (p) => {
            if (!p?.project?.code || !p.taskNumber)
                return '—';
            const id = formatTaskPublicId(p.project.code, p.taskNumber);
            return p.title ? `${id} — ${pdfPlain(p.title, 90)}` : id;
        };
        const headers = [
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
        const dataRows = rows.map((t) => {
            const code = t.project.code;
            const idStr = t.taskNumber > 0 ? formatTaskPublicId(code, t.taskNumber) : '—';
            const pm = t.pmReporterId
                ? pdfPlain(userMap.get(t.pmReporterId), 48)
                : '—';
            const clientR = t.clientUserId
                ? pdfPlain(userMap.get(t.clientUserId), 48)
                : '—';
            const assignees = pdfPlain(t.assignees.map((a) => a.user.name).join(', ') || '', 70);
            return [
                idStr,
                parentRefPlain(t.parentTask),
                pdfPlain(t.title, 70),
                pdfPlain(t.description, 260),
                pdfPlain(t.status, 22),
                pdfPlain(t.priority, 18),
                pdfPlain((0, task_types_1.formatTaskTypeLabel)(t.type), 16),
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
        return renderTasksPdfWithPdfKit({
            headers,
            dataRows,
            title: 'Laporan task',
            subtitle: `${metaProjectName} (${metaProjectCode}) · ${rows.length} task · dicetak: ${printedAt}`,
        });
    }
};
exports.ReportsService = ReportsService;
exports.ReportsService = ReportsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], ReportsService);
function renderTasksPdfWithPdfKit(opts) {
    const { title, subtitle, headers, dataRows } = opts;
    return new Promise((resolve, reject) => {
        const doc = new pdfkit_1.default({
            size: 'A4',
            layout: 'landscape',
            margins: { top: 32, bottom: 32, left: 24, right: 24 },
        });
        const chunks = [];
        doc.on('data', (chunk) => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);
        const margins = doc.page.margins;
        const innerWidth = doc.page.width - margins.left - margins.right;
        const bottomLimit = () => doc.page.height - margins.bottom;
        const fracRaw = [
            0.055, 0.085, 0.095, 0.195, 0.055, 0.045, 0.045, 0.085, 0.065, 0.055,
            0.055, 0.065, 0.065,
        ];
        const sumFrac = fracRaw.reduce((a, b) => a + b, 0);
        const colWidths = fracRaw.map((f) => Math.floor((f / sumFrac) * innerWidth));
        const widthAdjust = innerWidth - colWidths.reduce((a, b) => a + b, 0);
        colWidths[colWidths.length - 1] += widthAdjust;
        doc.font('Helvetica-Bold').fontSize(14).fillColor('#111111');
        doc.text(title, margins.left, margins.top, { width: innerWidth });
        doc.font('Helvetica').fontSize(9).fillColor('#444444');
        doc.text(subtitle, margins.left, doc.y + 4, {
            width: innerWidth,
            lineGap: 2,
        });
        doc.fillColor('#111111');
        const headerRowH = 20;
        const dataRowH = 26;
        doc.lineWidth(0.35);
        let y = doc.y + 8;
        function drawHeader(yy) {
            let x = margins.left;
            doc.font('Helvetica-Bold').fontSize(5.5).fillColor('#111111');
            for (let i = 0; i < headers.length; i++) {
                doc.save();
                doc.rect(x, yy, colWidths[i], headerRowH).fill('#eeeeee');
                doc.rect(x, yy, colWidths[i], headerRowH).stroke('#bbbbbb');
                doc.fillColor('#111111');
                doc.text(headers[i], x + 2, yy + 5, {
                    width: Math.max(4, colWidths[i] - 4),
                    height: headerRowH - 8,
                    ellipsis: true,
                });
                doc.restore();
                x += colWidths[i];
            }
            doc.font('Helvetica').fillColor('#111111');
            return yy + headerRowH;
        }
        function ensureTableSpace(needed) {
            if (y + needed <= bottomLimit())
                return;
            doc.addPage();
            y = margins.top;
            y = drawHeader(y);
        }
        if (dataRows.length === 0) {
            doc.font('Helvetica').fontSize(9).text('Tidak ada task.', margins.left, y);
            doc.end();
            return;
        }
        y = drawHeader(y);
        for (let ri = 0; ri < dataRows.length; ri++) {
            ensureTableSpace(dataRowH);
            let x = margins.left;
            const fillBg = ri % 2 === 0 ? '#fafafa' : '#ffffff';
            const cells = dataRows[ri];
            for (let ci = 0; ci < headers.length; ci++) {
                const cell = cells[ci] ?? '—';
                doc.save();
                doc.rect(x, y, colWidths[ci], dataRowH).fill(fillBg);
                doc.rect(x, y, colWidths[ci], dataRowH).stroke('#bbbbbb');
                doc.fillColor('#111111');
                doc.fontSize(5);
                doc.text(cell, x + 2, y + 3, {
                    width: Math.max(4, colWidths[ci] - 4),
                    height: dataRowH - 6,
                    ellipsis: true,
                });
                doc.restore();
                x += colWidths[ci];
            }
            y += dataRowH;
        }
        doc.end();
    });
}
function fmtDateDdMmYyyy(d) {
    if (!d)
        return '—';
    const x = new Date(d);
    if (Number.isNaN(x.getTime()))
        return '—';
    const dd = String(x.getDate()).padStart(2, '0');
    const mm = String(x.getMonth() + 1).padStart(2, '0');
    const yyyy = String(x.getFullYear());
    return `${dd}-${mm}-${yyyy}`;
}
function fmtDateTimeDdMmYyyy(d) {
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = String(d.getFullYear());
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${dd}-${mm}-${yyyy} ${hh}:${min}`;
}
//# sourceMappingURL=reports.service.js.map