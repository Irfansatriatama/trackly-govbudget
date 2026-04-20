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
exports.ReportsService = void 0;
const common_1 = require("@nestjs/common");
const nestjs_pdf_1 = require("@gboutte/nestjs-pdf");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../prisma/prisma.service");
const project_access_1 = require("../lib/project-access");
const project_task_counts_1 = require("../lib/project-task-counts");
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
let ReportsService = class ReportsService {
    prisma;
    pdf;
    constructor(prisma, pdf) {
        this.prisma = prisma;
        this.pdf = pdf;
    }
    activeProjectWhere() {
        return { status: { notIn: [...NON_TERMINAL_PROJECT_STATUSES] } };
    }
    projectWhereForDashboard(userId, role) {
        const active = this.activeProjectWhere();
        if (role === 'admin' || role === 'pm') {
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
        if (role === 'pm') {
            const p = await this.prisma.project.findFirst({
                where: {
                    id: projectId,
                    status: { notIn: [...NON_TERMINAL_PROJECT_STATUSES] },
                },
                select: { id: true },
            });
            if (!p)
                throw new common_1.NotFoundException();
            return;
        }
        await (0, project_access_1.assertProjectAccess)(this.prisma, userId, role, projectId);
    }
    async taskWhereForDashboardScope(userId, role, projectIdParam) {
        const all = !projectIdParam || projectIdParam === 'all';
        if (!all) {
            await this.assertDashboardProjectRead(userId, role, projectIdParam);
            return { projectId: projectIdParam };
        }
        const ids = await this.accessibleProjectIds(userId, role);
        if (ids.length === 0) {
            return { projectId: '__no_access__' };
        }
        return { projectId: { in: ids } };
    }
    async dashboardTaskDistribution(userId, role, projectIdParam) {
        const base = await this.taskWhereForDashboardScope(userId, role, projectIdParam);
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
        const base = await this.taskWhereForDashboardScope(userId, role, projectIdParam);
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
        const base = await this.taskWhereForDashboardScope(userId, role, projectIdParam);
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
        const byStatus = await this.prisma.task.groupBy({
            by: ['status'],
            where: { projectId },
            _count: { id: true },
        });
        return { byStatus };
    }
    async workload(userId, role, projectId) {
        await (0, project_access_1.assertProjectAccess)(this.prisma, userId, role, projectId);
        if (role !== 'admin' && role !== 'pm')
            throw new common_1.ForbiddenException();
        const rows = await this.prisma.taskAssignee.groupBy({
            by: ['userId'],
            where: { task: { projectId } },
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
            where: { id: sprintId, projectId },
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
            where: { projectId, sprintId },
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
            where: { OR: [{ projectId }, { projectId: null }] },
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
            ? { projectId: '__no_access__' }
            : { projectId: { in: ids } };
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
    async dashboard(userId, role) {
        const projectFilter = this.projectWhereForDashboard(userId, role);
        const notDone = { notIn: [...DONE_STATUSES, ...CANCEL_STATUSES] };
        const openTaskWhere = {
            status: notDone,
            project: projectFilter,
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
        const base = await this.taskWhereForDashboardScope(userId, role, projectIdParam);
        if ('projectId' in base &&
            base.projectId === '__no_access__') {
            return { tasks: [], sprints: [] };
        }
        let projectIds = [];
        if ('projectId' in base && typeof base.projectId === 'string') {
            projectIds = [base.projectId];
        }
        else if (base.projectId &&
            typeof base.projectId === 'object' &&
            'in' in base.projectId) {
            projectIds = base.projectId.in;
        }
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
                    dependsOn: { select: { dependsOnId: true } },
                    project: { select: { id: true, name: true, code: true } },
                    sprint: { select: { id: true, name: true } },
                },
                orderBy: [{ dueDate: 'asc' }, { title: 'asc' }],
                take: 2000,
            }),
            this.prisma.sprint.findMany({
                where: { projectId: { in: sprintProjectFilter } },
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
        const where = { projectId };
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
                    select: {
                        taskNumber: true,
                        title: true,
                        project: { select: { code: true } },
                    },
                },
                assignees: {
                    select: { user: { select: { name: true } } },
                },
                sprint: { select: { name: true } },
            },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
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
        const projectName = escapeHtml(projectMeta?.name ?? 'Proyek');
        const projectCode = escapeHtml(projectMeta?.code ?? '');
        const now = new Date();
        const printedAt = fmtDateTimeDdMmYyyy(now);
        const fmtDate = fmtDateDdMmYyyy;
        const formatTaskPublicId = (code, taskNumber) => `${code}-${String(taskNumber).padStart(4, '0')}`;
        const parentRefLabel = (p) => {
            if (!p?.project?.code || !p.taskNumber)
                return '—';
            const id = formatTaskPublicId(p.project.code, p.taskNumber);
            return p.title ? `${id} — ${escapeHtml(p.title)}` : id;
        };
        const tableBody = rows
            .map((t) => {
            const code = t.project.code;
            const idStr = t.taskNumber > 0 ? formatTaskPublicId(code, t.taskNumber) : '—';
            const pm = t.pmReporterId
                ? escapeHtml(userMap.get(t.pmReporterId) ?? '—')
                : '—';
            const clientR = t.clientUserId
                ? escapeHtml(userMap.get(t.clientUserId) ?? '—')
                : '—';
            const assignees = escapeHtml(t.assignees.map((a) => a.user.name).join(', ') || '—');
            return `<tr>
  <td>${idStr}</td>
  <td>${parentRefLabel(t.parentTask)}</td>
  <td>${escapeHtml(t.title)}</td>
  <td class="desc">${escapeHtml(t.description)}</td>
  <td>${escapeHtml(t.status)}</td>
  <td>${escapeHtml(t.priority)}</td>
  <td>${escapeHtml(t.type)}</td>
  <td>${assignees}</td>
  <td>${escapeHtml(t.sprint?.name)}</td>
  <td>${fmtDate(t.startDate)}</td>
  <td>${fmtDate(t.dueDate)}</td>
  <td>${pm}</td>
  <td>${clientR}</td>
</tr>`;
        })
            .join('\n');
        const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <style>
    body { font-family: DejaVu Sans, Arial, Helvetica, sans-serif; font-size: 8px; color: #111; }
    h1 { font-size: 14px; margin: 0 0 4px 0; }
    .meta { font-size: 9px; color: #444; margin-bottom: 10px; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    th, td { border: 1px solid #bbb; padding: 3px 4px; vertical-align: top; word-wrap: break-word; }
    th { background: #eee; font-size: 7px; text-align: left; }
    td.desc { white-space: pre-wrap; font-size: 7px; }
    tr:nth-child(even) td { background: #fafafa; }
  </style>
</head>
<body>
  <h1>Laporan task</h1>
  <div class="meta"><strong>${projectName}</strong> (${projectCode}) · ${rows.length} task · dicetak: ${printedAt}</div>
  <table>
    <thead>
      <tr>
        <th style="width:6%">ID</th>
        <th style="width:9%">Referensi</th>
        <th style="width:11%">Judul</th>
        <th style="width:14%">Deskripsi</th>
        <th style="width:6%">Status</th>
        <th style="width:5%">Prioritas</th>
        <th style="width:5%">Tipe</th>
        <th style="width:8%">Assignees</th>
        <th style="width:7%">Sprint</th>
        <th style="width:6%">Mulai</th>
        <th style="width:6%">Tenggat</th>
        <th style="width:7%">PM reporter</th>
        <th style="width:8%">Client reporter</th>
      </tr>
    </thead>
    <tbody>
${tableBody || '<tr><td colspan="13">Tidak ada task.</td></tr>'}
    </tbody>
  </table>
</body>
</html>`;
        return this.pdf.generatePdfFromHtml(html);
    }
};
exports.ReportsService = ReportsService;
exports.ReportsService = ReportsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        nestjs_pdf_1.PdfService])
], ReportsService);
function escapeHtml(s) {
    if (s == null || s === '')
        return '—';
    return s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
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