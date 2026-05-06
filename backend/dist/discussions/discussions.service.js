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
exports.DiscussionsService = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../prisma/prisma.service");
const activity_log_service_1 = require("../common/services/activity-log.service");
const project_access_1 = require("../lib/project-access");
function assertDiscussionRole(role) {
    if (!['admin', 'pm', 'developer', 'viewer', 'client'].includes(role)) {
        throw new common_1.ForbiddenException('Discussion is not available for this role.');
    }
}
let DiscussionsService = class DiscussionsService {
    prisma;
    activityLog;
    constructor(prisma, activityLog) {
        this.prisma = prisma;
        this.activityLog = activityLog;
    }
    actor(s) {
        return { id: s.id, name: s.name };
    }
    async list(userId, role, projectId, expanded = false) {
        assertDiscussionRole(role);
        await (0, project_access_1.assertProjectAccess)(this.prisma, userId, role, projectId);
        if (expanded) {
            return this.prisma.discussion.findMany({
                where: { projectId, deletedAt: null },
                orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }],
                include: {
                    author: { select: { id: true, name: true, image: true } },
                    replies: {
                        where: { deletedAt: null },
                        orderBy: { createdAt: 'asc' },
                        include: {
                            author: { select: { id: true, name: true, image: true } },
                            attachments: {
                                where: { deletedAt: null },
                                orderBy: { createdAt: 'asc' },
                            },
                        },
                    },
                    attachments: {
                        where: { replyId: null, deletedAt: null },
                        orderBy: { createdAt: 'asc' },
                    },
                },
            });
        }
        return this.prisma.discussion.findMany({
            where: { projectId, deletedAt: null },
            orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }],
            select: {
                id: true,
                title: true,
                type: true,
                pinned: true,
                createdAt: true,
                author: { select: { id: true, name: true, image: true } },
                _count: {
                    select: {
                        replies: { where: { deletedAt: null } },
                    },
                },
            },
        });
    }
    async create(session, body) {
        assertDiscussionRole(session.role);
        if (session.role !== 'admin' && session.role !== 'pm') {
            throw new common_1.ForbiddenException();
        }
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, body.projectId);
        return this.prisma.discussion.create({
            data: {
                projectId: body.projectId,
                title: body.title,
                content: body.content,
                type: body.type ?? 'general',
                authorId: session.id,
            },
        });
    }
    async getById(userId, role, id) {
        assertDiscussionRole(role);
        const d = await this.prisma.discussion.findFirst({
            where: { id, deletedAt: null },
            include: {
                author: { select: { id: true, name: true, image: true } },
                replies: {
                    where: { deletedAt: null },
                    orderBy: { createdAt: 'asc' },
                    include: {
                        author: { select: { id: true, name: true, image: true } },
                        attachments: {
                            where: { deletedAt: null },
                            orderBy: { createdAt: 'asc' },
                        },
                    },
                },
                attachments: {
                    where: { replyId: null, deletedAt: null },
                    orderBy: { createdAt: 'asc' },
                },
            },
        });
        if (!d)
            throw new common_1.NotFoundException();
        await (0, project_access_1.assertProjectAccess)(this.prisma, userId, role, d.projectId);
        return d;
    }
    async update(session, id, body) {
        assertDiscussionRole(session.role);
        if (session.role === 'viewer' || session.role === 'client') {
            throw new common_1.ForbiddenException();
        }
        const d = await this.prisma.discussion.findFirst({
            where: { id, deletedAt: null },
            select: { projectId: true, authorId: true },
        });
        if (!d)
            throw new common_1.NotFoundException();
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, d.projectId);
        if (d.authorId !== session.id && session.role !== 'admin' && session.role !== 'pm') {
            throw new common_1.ForbiddenException();
        }
        return this.prisma.discussion.update({ where: { id }, data: body });
    }
    async remove(session, id) {
        assertDiscussionRole(session.role);
        if (session.role === 'viewer' || session.role === 'client') {
            throw new common_1.ForbiddenException();
        }
        const d = await this.prisma.discussion.findFirst({
            where: { id, deletedAt: null },
            select: { projectId: true, authorId: true, title: true },
        });
        if (!d)
            throw new common_1.NotFoundException();
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, d.projectId);
        if (d.authorId !== session.id && session.role !== 'admin' && session.role !== 'pm') {
            throw new common_1.ForbiddenException();
        }
        await this.prisma.$transaction(async (tx) => {
            await tx.discussion.update({
                where: { id },
                data: { deletedAt: new Date() },
            });
            await this.activityLog.log(tx, {
                projectId: d.projectId,
                entityType: 'discussion',
                entityId: id,
                entityName: d.title,
                action: 'deleted',
                actor: this.actor(session),
                metadata: { softDelete: true },
            });
        });
        return { ok: true };
    }
    async addReply(session, id, body) {
        assertDiscussionRole(session.role);
        if (session.role === 'viewer' || session.role === 'client') {
            throw new common_1.ForbiddenException();
        }
        await this.getById(session.id, session.role, id);
        const text = (body.content ?? '').trim();
        const attIn = body.attachments ?? [];
        if (!text && attIn.length === 0) {
            throw new common_1.BadRequestException('Reply must include text or at least one attachment');
        }
        return this.prisma.$transaction(async (tx) => {
            const reply = await tx.discussionReply.create({
                data: { discussionId: id, authorId: session.id, content: text },
            });
            if (attIn.length > 0) {
                await tx.discussionAttachment.createMany({
                    data: attIn.map((a) => ({
                        discussionId: id,
                        replyId: reply.id,
                        url: a.url,
                        name: a.name,
                        mimeType: a.mimeType ?? null,
                        size: a.size ?? null,
                    })),
                });
            }
            return tx.discussionReply.findUniqueOrThrow({
                where: { id: reply.id },
                include: {
                    author: { select: { id: true, name: true, image: true } },
                    attachments: {
                        where: { deletedAt: null },
                        orderBy: { createdAt: 'asc' },
                    },
                },
            });
        });
    }
    async patchReply(session, discussionId, replyId, content) {
        assertDiscussionRole(session.role);
        if (session.role === 'viewer' || session.role === 'client') {
            throw new common_1.ForbiddenException();
        }
        const r = await this.prisma.discussionReply.findFirst({
            where: { id: replyId, deletedAt: null },
            select: { discussionId: true, authorId: true },
        });
        if (!r || r.discussionId !== discussionId)
            throw new common_1.NotFoundException();
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, (await this.prisma.discussion.findFirst({
            where: { id: discussionId, deletedAt: null },
            select: { projectId: true },
        })).projectId);
        if (r.authorId !== session.id && session.role !== 'admin') {
            throw new common_1.ForbiddenException();
        }
        return this.prisma.discussionReply.update({
            where: { id: replyId },
            data: { content },
        });
    }
    async removeReply(session, discussionId, replyId) {
        assertDiscussionRole(session.role);
        if (session.role === 'viewer' || session.role === 'client') {
            throw new common_1.ForbiddenException();
        }
        const d = await this.prisma.discussion.findFirst({
            where: { id: discussionId, deletedAt: null },
            select: { projectId: true },
        });
        if (!d)
            throw new common_1.NotFoundException();
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, d.projectId);
        const r = await this.prisma.discussionReply.findFirst({
            where: { id: replyId, discussionId, deletedAt: null },
            select: { discussionId: true, authorId: true, content: true },
        });
        if (!r)
            throw new common_1.NotFoundException();
        if (r.authorId !== session.id) {
            throw new common_1.ForbiddenException();
        }
        const clip = (r.content ?? '').slice(0, 120);
        await this.prisma.$transaction(async (tx) => {
            await tx.discussionReply.update({
                where: { id: replyId },
                data: { deletedAt: new Date() },
            });
            await this.activityLog.log(tx, {
                projectId: d.projectId,
                entityType: 'discussion_reply',
                entityId: replyId,
                entityName: clip || '(balasan)',
                action: 'deleted',
                actor: this.actor(session),
                metadata: { softDelete: true, discussionId },
            });
        });
        return { ok: true };
    }
    async pin(session, id) {
        assertDiscussionRole(session.role);
        const d = await this.prisma.discussion.findFirst({
            where: { id, deletedAt: null },
            select: { projectId: true, pinned: true },
        });
        if (!d)
            throw new common_1.NotFoundException();
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, d.projectId);
        if (session.role !== 'admin' && session.role !== 'pm') {
            throw new common_1.ForbiddenException();
        }
        return this.prisma.discussion.update({
            where: { id },
            data: { pinned: !d.pinned },
        });
    }
    async addAttachment(session, discussionId, body) {
        assertDiscussionRole(session.role);
        if (session.role === 'viewer' || session.role === 'client') {
            throw new common_1.ForbiddenException();
        }
        await this.getById(session.id, session.role, discussionId);
        if (body.replyId) {
            const r = await this.prisma.discussionReply.findFirst({
                where: { id: body.replyId, discussionId, deletedAt: null },
                select: { id: true, authorId: true },
            });
            if (!r)
                throw new common_1.NotFoundException();
            if (r.authorId !== session.id && session.role !== 'admin' && session.role !== 'pm') {
                throw new common_1.ForbiddenException();
            }
        }
        return this.prisma.discussionAttachment.create({
            data: {
                discussionId,
                replyId: body.replyId ?? null,
                url: body.url,
                name: body.name,
                mimeType: body.mimeType,
                size: body.size,
            },
        });
    }
    async removeAttachment(session, discussionId, attachmentId) {
        assertDiscussionRole(session.role);
        const att = await this.prisma.discussionAttachment.findFirst({
            where: { id: attachmentId, discussionId, deletedAt: null },
            include: {
                discussion: { select: { projectId: true, authorId: true } },
                reply: { select: { authorId: true } },
            },
        });
        if (!att) {
            throw new common_1.NotFoundException();
        }
        await (0, project_access_1.assertProjectAccess)(this.prisma, session.id, session.role, att.discussion.projectId);
        if (att.replyId && att.reply) {
            const canReply = att.reply.authorId === session.id || session.role === 'admin' || session.role === 'pm';
            if (!canReply) {
                throw new common_1.ForbiddenException();
            }
        }
        else {
            const can = att.discussion.authorId === session.id || session.role === 'admin' || session.role === 'pm';
            if (!can) {
                throw new common_1.ForbiddenException();
            }
        }
        await this.prisma.$transaction(async (tx) => {
            await tx.discussionAttachment.update({
                where: { id: attachmentId },
                data: { deletedAt: new Date() },
            });
            await this.activityLog.log(tx, {
                projectId: att.discussion.projectId,
                entityType: 'discussion_attachment',
                entityId: attachmentId,
                entityName: att.name,
                action: 'deleted',
                actor: this.actor(session),
                metadata: { softDelete: true, discussionId },
            });
        });
        return { ok: true };
    }
};
exports.DiscussionsService = DiscussionsService;
exports.DiscussionsService = DiscussionsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        activity_log_service_1.ActivityLogService])
], DiscussionsService);
//# sourceMappingURL=discussions.service.js.map