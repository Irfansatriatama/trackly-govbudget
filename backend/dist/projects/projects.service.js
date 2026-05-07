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
exports.ProjectsService = void 0;
const crypto_1 = require("crypto");
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const list_pagination_1 = require("../common/list-pagination");
const prisma_service_1 = require("../prisma/prisma.service");
const activity_log_service_1 = require("../common/services/activity-log.service");
const project_access_1 = require("../lib/project-access");
const project_task_counts_1 = require("../lib/project-task-counts");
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
};
function auditField(changes, key, before, after) {
    const norm = (v) => {
        if (v instanceof Date)
            return v.toISOString();
        if (v === undefined)
            return null;
        if (typeof v === 'object' && v !== null && 'toNumber' in v) {
            try {
                return Number(v.toNumber());
            }
            catch {
                return v;
            }
        }
        return v;
    };
    const b = norm(before);
    const a = norm(after);
    if (JSON.stringify(b) === JSON.stringify(a))
        return;
    changes[key] = { before: b, after: a };
}
let ProjectsService = class ProjectsService {
    prisma;
    activityLog;
    constructor(prisma, activityLog) {
        this.prisma = prisma;
        this.activityLog = activityLog;
    }
    actor(session) {
        return { id: session.id, name: session.name };
    }
    coalescePatchDate(v) {
        if (v === undefined)
            return undefined;
        if (v === null)
            return null;
        const t = String(v).trim();
        if (!t)
            return null;
        const d = new Date(t);
        return Number.isNaN(d.getTime()) ? null : d;
    }
    defaultCreatorProjectRole(sessionRole) {
        return sessionRole === 'pm' ? client_1.ProjectRole.PM : client_1.ProjectRole.DEVELOPER;
    }
    slugPrefixFromName(name) {
        const cleaned = name
            .normalize('NFKD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-zA-Z0-9]+/g, '')
            .toUpperCase();
        if (!cleaned)
            return 'PRJ';
        return cleaned.slice(0, 6);
    }
    async uniqueProjectCodeInTx(tx, name) {
        const base = this.slugPrefixFromName(name);
        for (let attempt = 0; attempt < 40; attempt++) {
            const suffix = attempt === 0 ? '' : `-${(0, crypto_1.randomBytes)(2).toString('hex').toUpperCase()}`;
            const code = `${base}${suffix}`.slice(0, 24);
            const exists = await tx.project.findFirst({
                where: { code },
                select: { id: true },
            });
            if (!exists)
                return code;
        }
        return `P${(0, crypto_1.randomBytes)(4).toString('hex').toUpperCase()}`.slice(0, 20);
    }
    buildMemberCreates(session, assignments) {
        const roleMap = new Map();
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
    async list(userId, role) {
        const where = role === 'admin'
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
        const stats = await (0, project_task_counts_1.taskCountsByProjectId)(this.prisma, ids);
        return rows.map((r) => {
            const t = stats.get(r.id) ?? { taskDone: 0, taskTotal: 0 };
            return { ...r, taskDone: t.taskDone, taskTotal: t.taskTotal };
        });
    }
    async listPaged(userId, role, q) {
        const page = (0, list_pagination_1.parseListPage)(q.page);
        const take = (0, list_pagination_1.parseListPageSize)(q.take);
        const accessible = role === 'admin'
            ? { deletedAt: null }
            : { deletedAt: null, members: { some: { userId } } };
        const clauses = [accessible];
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
        const where = clauses.length === 1 ? clauses[0] : { AND: clauses };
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
        const stats = await (0, project_task_counts_1.taskCountsByProjectId)(this.prisma, ids);
        const data = rows.map((r) => {
            const t = stats.get(r.id) ?? { taskDone: 0, taskTotal: 0 };
            return { ...r, taskDone: t.taskDone, taskTotal: t.taskTotal };
        });
        return { data, meta: (0, list_pagination_1.buildListMeta)(total, page, take) };
    }
    async create(session, dto) {
        if (session.role === 'viewer' ||
            session.role === 'client' ||
            session.role === 'developer') {
            throw new common_1.ForbiddenException();
        }
        return this.prisma.$transaction(async (tx) => {
            const memberCreates = this.buildMemberCreates(session, session.role === 'admin' || session.role === 'pm'
                ? dto.members
                : undefined);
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
    async getById(userId, role, id) {
        await (0, project_access_1.assertProjectAccess)(this.prisma, userId, role, id);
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
        if (!p)
            throw new common_1.NotFoundException();
        const [taskDone, taskTotal, maintenanceOpen] = await Promise.all([
            this.prisma.task.count({
                where: {
                    projectId: id,
                    deletedAt: null,
                    OR: [{ status: 'done' }, { status: 'completed' }],
                },
            }),
            this.prisma.task.count({ where: { projectId: id, deletedAt: null } }),
            this.prisma.maintenance.count({
                where: {
                    projectId: id,
                    status: { notIn: ['completed', 'canceled'] },
                },
            }),
        ]);
        return { ...p, taskDone, taskTotal, maintenanceOpen };
    }
    async update(session, id, dto) {
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, id);
        if (session.role === 'viewer' ||
            session.role === 'client' ||
            session.role === 'developer') {
            throw new common_1.ForbiddenException();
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
        if (!prev)
            throw new common_1.NotFoundException();
        if (dto.members !== undefined && session.role !== 'admin' && session.role !== 'pm') {
            throw new common_1.ForbiddenException();
        }
        const prevMemberCount = dto.members !== undefined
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
                    coverImageUrl: dto.coverImageUrl === undefined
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
            const changedFields = {};
            auditField(changedFields, 'name', prev.name, p.name);
            auditField(changedFields, 'description', prev.description, p.description);
            auditField(changedFields, 'status', prev.status, p.status);
            auditField(changedFields, 'phase', prev.phase, p.phase);
            auditField(changedFields, 'priority', prev.priority, p.priority);
            auditField(changedFields, 'clientId', prev.clientId, p.clientId);
            auditField(changedFields, 'parentId', prev.parentId, p.parentId);
            auditField(changedFields, 'startDate', prev.startDate, p.startDate);
            auditField(changedFields, 'endDate', prev.endDate, p.endDate);
            auditField(changedFields, 'actualEndDate', prev.actualEndDate, p.actualEndDate);
            auditField(changedFields, 'budget', prev.budget, p.budget);
            auditField(changedFields, 'actualCost', prev.actualCost, p.actualCost);
            const prevTags = [...(prev.tags ?? [])].sort().join('|');
            const nextTags = [...(p.tags ?? [])].sort().join('|');
            if (prevTags !== nextTags) {
                changedFields.tags = { before: prev.tags ?? [], after: p.tags ?? [] };
            }
            auditField(changedFields, 'coverColor', prev.coverColor, p.coverColor);
            auditField(changedFields, 'coverImageUrl', prev.coverImageUrl, p.coverImageUrl);
            if (dto.members !== undefined) {
                auditField(changedFields, 'teamMembers', prevMemberCount, dto.members.length);
            }
            await this.activityLog.log(tx, {
                projectId: id,
                entityType: 'project',
                entityId: id,
                entityName: p.name,
                action: 'updated',
                actor: this.actor(session),
                changes: Object.keys(changedFields).length > 0
                    ? changedFields
                    : undefined,
            });
            return p;
        });
    }
    async remove(session, id) {
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, id);
        if (session.role !== 'admin' && session.role !== 'pm') {
            throw new common_1.ForbiddenException();
        }
        await this.prisma.project.update({
            where: { id },
            data: { deletedAt: new Date() },
        });
        return { ok: true };
    }
    async listUsersForTaskAssignees(userId, role, projectId) {
        await (0, project_access_1.assertProjectAccess)(this.prisma, userId, role, projectId);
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
    async listMembers(userId, role, projectId) {
        await (0, project_access_1.assertProjectAccess)(this.prisma, userId, role, projectId);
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
    async listMembersPaged(userId, role, projectId, q) {
        await (0, project_access_1.assertProjectAccess)(this.prisma, userId, role, projectId);
        const page = (0, list_pagination_1.parseListPage)(q.page);
        const take = (0, list_pagination_1.parseListPageSize)(q.take);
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
        return { data: rows, meta: (0, list_pagination_1.buildListMeta)(total, page, take) };
    }
    async addMember(session, projectId, dto) {
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, projectId);
        if (session.role !== 'admin') {
            throw new common_1.ForbiddenException();
        }
        return this.prisma.projectMember.create({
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
    }
    async updateMember(session, projectId, userId, dto) {
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, projectId);
        if (session.role !== 'admin') {
            throw new common_1.ForbiddenException();
        }
        return this.prisma.projectMember.update({
            where: { projectId_userId: { projectId, userId } },
            data: { projectRole: dto.projectRole },
            select: {
                projectRole: true,
                user: { select: { id: true, name: true } },
            },
        });
    }
    async removeMember(session, projectId, userId) {
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, projectId);
        if (session.role !== 'admin') {
            throw new common_1.ForbiddenException();
        }
        await this.prisma.projectMember.delete({
            where: { projectId_userId: { projectId, userId } },
        });
        return { ok: true };
    }
};
exports.ProjectsService = ProjectsService;
exports.ProjectsService = ProjectsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        activity_log_service_1.ActivityLogService])
], ProjectsService);
//# sourceMappingURL=projects.service.js.map