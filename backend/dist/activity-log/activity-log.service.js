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
exports.ActivityLogReadService = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../prisma/prisma.service");
const project_access_1 = require("../lib/project-access");
let ActivityLogReadService = class ActivityLogReadService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async list(userId, role, q) {
        const p = Math.max(1, parseInt(q.page || '1', 10) || 1);
        const t = Math.min(100, Math.max(1, parseInt(q.take || '50', 10) || 50));
        const where = {};
        const projectIdTrim = q.projectId?.trim() || '';
        if (projectIdTrim) {
            await (0, project_access_1.assertProjectAccess)(this.prisma, userId, role, projectIdTrim);
            if (role === 'viewer' || role === 'client' || role === 'developer') {
                throw new common_1.ForbiddenException();
            }
            where.projectId = projectIdTrim;
        }
        else {
            if (role === 'viewer' || role === 'client' || role === 'developer') {
                throw new common_1.ForbiddenException();
            }
            if (role !== 'admin') {
                const memberProjectIds = (await this.prisma.projectMember.findMany({
                    where: { userId },
                    select: { projectId: true },
                })).map((m) => m.projectId);
                if (memberProjectIds.length === 0) {
                    return { data: [], meta: { total: 0, page: p, take: t } };
                }
                where.projectId = { in: memberProjectIds };
            }
        }
        const typesCsv = q.entityTypes?.trim();
        if (typesCsv) {
            const parts = typesCsv
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean);
            if (parts.length)
                where.entityType = { in: parts };
        }
        else if (q.entityType) {
            where.entityType = q.entityType;
        }
        if (q.entityId)
            where.entityId = q.entityId;
        if (q.action)
            where.action = q.action;
        if (q.actorId)
            where.actorId = q.actorId;
        if (q.search)
            where.entityName = { contains: q.search, mode: 'insensitive' };
        if (q.dateFrom || q.dateTo) {
            where.createdAt = {
                ...(q.dateFrom ? { gte: new Date(q.dateFrom) } : {}),
                ...(q.dateTo ? { lte: new Date(q.dateTo + 'T23:59:59Z') } : {}),
            };
        }
        const [total, data] = await this.prisma.$transaction([
            this.prisma.activityLog.count({ where }),
            this.prisma.activityLog.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip: (p - 1) * t,
                take: t,
                select: {
                    id: true,
                    projectId: true,
                    entityType: true,
                    entityId: true,
                    entityName: true,
                    action: true,
                    actorId: true,
                    actorName: true,
                    changes: true,
                    metadata: true,
                    createdAt: true,
                    actor: { select: { id: true, name: true, image: true } },
                    project: { select: { id: true, name: true, code: true } },
                },
            }),
        ]);
        return { data, meta: { total, page: p, take: t } };
    }
};
exports.ActivityLogReadService = ActivityLogReadService;
exports.ActivityLogReadService = ActivityLogReadService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], ActivityLogReadService);
//# sourceMappingURL=activity-log.service.js.map