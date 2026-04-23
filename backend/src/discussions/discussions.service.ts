import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { assertProjectAccess } from '../lib/project-access';

function assertDiscussionRole(role: string) {
  if (
    !['admin', 'pm', 'developer', 'viewer', 'client'].includes(role)
  ) {
    throw new ForbiddenException('Discussion is not available for this role.');
  }
}

@Injectable()
export class DiscussionsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, role: string, projectId: string, expanded = false) {
    assertDiscussionRole(role);
    await assertProjectAccess(this.prisma, userId, role, projectId);
    if (expanded) {
      return this.prisma.discussion.findMany({
        where: { projectId },
        orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }],
        include: {
          author: { select: { id: true, name: true, image: true } },
          replies: {
            orderBy: { createdAt: 'asc' },
            include: {
              author: { select: { id: true, name: true, image: true } },
              attachments: { orderBy: { createdAt: 'asc' } },
            },
          },
          attachments: { where: { replyId: null }, orderBy: { createdAt: 'asc' } },
        },
      });
    }
    return this.prisma.discussion.findMany({
      where: { projectId },
      orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        title: true,
        type: true,
        pinned: true,
        createdAt: true,
        author: { select: { id: true, name: true, image: true } },
        _count: { select: { replies: true } },
      },
    });
  }

  async create(
    session: { id: string; role: string },
    body: { projectId: string; title: string; content: string; type?: string },
  ) {
    assertDiscussionRole(session.role);
    if (session.role !== 'admin' && session.role !== 'pm') {
      throw new ForbiddenException();
    }
    await assertProjectAccess(this.prisma, session.id, session.role, body.projectId);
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

  async getById(userId: string, role: string, id: string) {
    assertDiscussionRole(role);
    const d = await this.prisma.discussion.findUnique({
      where: { id },
      include: {
        author: { select: { id: true, name: true, image: true } },
        replies: {
          orderBy: { createdAt: 'asc' },
          include: {
            author: { select: { id: true, name: true, image: true } },
            attachments: { orderBy: { createdAt: 'asc' } },
          },
        },
        attachments: { where: { replyId: null }, orderBy: { createdAt: 'asc' } },
      },
    });
    if (!d) throw new NotFoundException();
    await assertProjectAccess(this.prisma, userId, role, d.projectId);
    return d;
  }

  async update(
    session: { id: string; role: string },
    id: string,
    body: { title?: string; content?: string; type?: string },
  ) {
    assertDiscussionRole(session.role);
    if (session.role === 'viewer' || session.role === 'client') {
      throw new ForbiddenException();
    }
    const d = await this.prisma.discussion.findUnique({
      where: { id },
      select: { projectId: true, authorId: true },
    });
    if (!d) throw new NotFoundException();
    await assertProjectAccess(this.prisma, session.id, session.role, d.projectId);
    if (d.authorId !== session.id && session.role !== 'admin' && session.role !== 'pm') {
      throw new ForbiddenException();
    }
    return this.prisma.discussion.update({ where: { id }, data: body });
  }

  async remove(session: { id: string; role: string }, id: string) {
    assertDiscussionRole(session.role);
    if (session.role === 'viewer' || session.role === 'client') {
      throw new ForbiddenException();
    }
    const d = await this.prisma.discussion.findUnique({
      where: { id },
      select: { projectId: true, authorId: true },
    });
    if (!d) throw new NotFoundException();
    await assertProjectAccess(this.prisma, session.id, session.role, d.projectId);
    if (d.authorId !== session.id && session.role !== 'admin' && session.role !== 'pm') {
      throw new ForbiddenException();
    }
    await this.prisma.discussion.delete({ where: { id } });
    return { ok: true };
  }

  async addReply(
    session: { id: string; role: string },
    id: string,
    body: {
      content: string;
      attachments?: { url: string; name: string; mimeType?: string; size?: number }[];
    },
  ) {
    assertDiscussionRole(session.role);
    if (session.role === 'viewer' || session.role === 'client') {
      throw new ForbiddenException();
    }
    await this.getById(session.id, session.role, id);
    const text = (body.content ?? '').trim();
    const attIn = body.attachments ?? [];
    if (!text && attIn.length === 0) {
      throw new BadRequestException('Reply must include text or at least one attachment');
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
          attachments: { orderBy: { createdAt: 'asc' } },
        },
      });
    });
  }

  async patchReply(
    session: { id: string; role: string },
    discussionId: string,
    replyId: string,
    content: string,
  ) {
    assertDiscussionRole(session.role);
    if (session.role === 'viewer' || session.role === 'client') {
      throw new ForbiddenException();
    }
    const r = await this.prisma.discussionReply.findUnique({
      where: { id: replyId },
      select: { discussionId: true, authorId: true },
    });
    if (!r || r.discussionId !== discussionId) throw new NotFoundException();
    await assertProjectAccess(
      this.prisma,
      session.id,
      session.role,
      (await this.prisma.discussion.findUnique({
        where: { id: discussionId },
        select: { projectId: true },
      }))!.projectId,
    );
    if (r.authorId !== session.id && session.role !== 'admin') {
      throw new ForbiddenException();
    }
    return this.prisma.discussionReply.update({
      where: { id: replyId },
      data: { content },
    });
  }

  async removeReply(
    session: { id: string; role: string },
    discussionId: string,
    replyId: string,
  ) {
    assertDiscussionRole(session.role);
    if (session.role === 'viewer' || session.role === 'client') {
      throw new ForbiddenException();
    }
    const d = await this.prisma.discussion.findUnique({
      where: { id: discussionId },
      select: { projectId: true },
    });
    if (!d) throw new NotFoundException();
    await assertProjectAccess(this.prisma, session.id, session.role, d.projectId);
    const r = await this.prisma.discussionReply.findUnique({
      where: { id: replyId },
      select: { discussionId: true, authorId: true },
    });
    if (!r || r.discussionId !== discussionId) throw new NotFoundException();
    if (r.authorId !== session.id && session.role !== 'admin' && session.role !== 'pm') {
      throw new ForbiddenException();
    }
    await this.prisma.discussionReply.delete({ where: { id: replyId } });
    return { ok: true };
  }

  async pin(session: { id: string; role: string }, id: string) {
    assertDiscussionRole(session.role);
    const d = await this.prisma.discussion.findUnique({
      where: { id },
      select: { projectId: true, pinned: true },
    });
    if (!d) throw new NotFoundException();
    await assertProjectAccess(this.prisma, session.id, session.role, d.projectId);
    if (session.role !== 'admin' && session.role !== 'pm') {
      throw new ForbiddenException();
    }
    return this.prisma.discussion.update({
      where: { id },
      data: { pinned: !d.pinned },
    });
  }

  async addAttachment(
    session: { id: string; role: string },
    discussionId: string,
    body: { url: string; name: string; mimeType?: string; size?: number; replyId?: string },
  ) {
    assertDiscussionRole(session.role);
    if (session.role === 'viewer' || session.role === 'client') {
      throw new ForbiddenException();
    }
    await this.getById(session.id, session.role, discussionId);
    if (body.replyId) {
      const r = await this.prisma.discussionReply.findFirst({
        where: { id: body.replyId, discussionId },
        select: { id: true, authorId: true },
      });
      if (!r) throw new NotFoundException();
      if (r.authorId !== session.id && session.role !== 'admin' && session.role !== 'pm') {
        throw new ForbiddenException();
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

  async removeAttachment(
    session: { id: string; role: string },
    discussionId: string,
    attachmentId: string,
  ) {
    assertDiscussionRole(session.role);
    const att = await this.prisma.discussionAttachment.findUnique({
      where: { id: attachmentId },
      include: {
        discussion: { select: { projectId: true, authorId: true } },
        reply: { select: { authorId: true } },
      },
    });
    if (!att || att.discussionId !== discussionId) {
      throw new NotFoundException();
    }
    await assertProjectAccess(
      this.prisma,
      session.id,
      session.role,
      att.discussion.projectId,
    );
    if (att.replyId && att.reply) {
      const canReply =
        att.reply.authorId === session.id || session.role === 'admin' || session.role === 'pm';
      if (!canReply) {
        throw new ForbiddenException();
      }
    } else {
      const can =
        att.discussion.authorId === session.id || session.role === 'admin' || session.role === 'pm';
      if (!can) {
        throw new ForbiddenException();
      }
    }
    await this.prisma.discussionAttachment.delete({
      where: { id: attachmentId },
    });
    return { ok: true };
  }
}
