import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Session } from '@thallesp/nestjs-better-auth';
import type { UserSession } from '@thallesp/nestjs-better-auth';
import { auth } from '../auth/auth';
import { MeetingsService, type MeetingsListFilters } from './meetings.service';

type MeetingListQuery = {
  from?: string;
  to?: string;
  order?: string;
  q?: string;
  status?: string;
  type?: string;
  projectId?: string;
  past?: string;
  upcoming?: string;
  limit?: string;
  offset?: string;
};

function meetingListFiltersFromQuery(raw: MeetingListQuery): MeetingsListFilters {
  const orderNorm =
    raw.order === 'desc' ? ('desc' as const) : ('asc' as const);
  const pastOnly = raw.past === '1' || raw.past === 'true';
  const upcomingOnly = raw.upcoming === '1' || raw.upcoming === 'true';
  const limit = raw.limit != null ? parseInt(raw.limit, 10) : undefined;
  const offset = raw.offset != null ? parseInt(raw.offset, 10) : undefined;

  return {
    from: raw.from,
    to: raw.to,
    order: orderNorm,
    search: raw.q,
    statusCsv: raw.status,
    type: raw.type,
    projectId: raw.projectId,
    pastOnly,
    upcomingOnly,
    limit:
      typeof limit === 'number' && !Number.isNaN(limit) ? limit : undefined,
    offset:
      typeof offset === 'number' && !Number.isNaN(offset)
        ? Math.max(0, offset)
        : undefined,
  };
}

@Controller('meetings')
export class MeetingsController {
  constructor(private readonly meetings: MeetingsService) {}

  @Get()
  list(
    @Session() session: UserSession<typeof auth>,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('order') order?: string,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('type') type?: string,
    @Query('projectId') projectId?: string,
    @Query('past') past?: string,
    @Query('upcoming') upcoming?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    const filters = meetingListFiltersFromQuery({
      from,
      to,
      order,
      q,
      status,
      type,
      projectId,
      past,
      upcoming,
      limit,
      offset,
    });
    return this.meetings.list(
      session.user.id,
      session.user.role as string,
      filters,
    );
  }

  @Get('count')
  listCount(
    @Session() session: UserSession<typeof auth>,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('type') type?: string,
    @Query('projectId') projectId?: string,
    @Query('past') past?: string,
    @Query('upcoming') upcoming?: string,
  ) {
    const filters = meetingListFiltersFromQuery({
      from,
      to,
      q,
      status,
      type,
      projectId,
      past,
      upcoming,
    });
    return this.meetings
      .countList(session.user.id, session.user.role as string, filters)
      .then((total) => ({ total }));
  }

  @Post()
  create(
    @Session() session: UserSession<typeof auth>,
    @Body()
    body: {
      title: string;
      description?: string;
      type: string;
      date: string;
      startTime: string;
      endTime: string;
      location?: string;
      status?: string;
      projectIds?: string[];
      attendeeIds?: string[];
    },
  ) {
    return this.meetings.create(
      { id: session.user.id, name: session.user.name, role: session.user.role as string },
      body,
    );
  }

  @Post(':id/notulensi/attachments')
  addNotulensiAttachment(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
    @Body()
    body: { url: string; name: string; mimeType?: string; size?: number },
  ) {
    return this.meetings.addNotulensiAttachment(
      { id: session.user.id, role: session.user.role as string },
      id,
      body,
    );
  }

  @Delete(':id/notulensi/attachments/:attachmentId')
  removeNotulensiAttachment(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
  ) {
    return this.meetings.removeNotulensiAttachment(
      {
        id: session.user.id,
        name: session.user.name,
        role: session.user.role as string,
      },
      id,
      attachmentId,
    );
  }

  @Get(':id')
  get(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
  ) {
    return this.meetings.getById(
      session.user.id,
      session.user.role as string,
      id,
    );
  }

  @Patch(':id')
  patch(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.meetings.update(
      {
        id: session.user.id,
        name: session.user.name,
        role: session.user.role as string,
      },
      id,
      body,
    );
  }

  @Delete(':id')
  remove(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
  ) {
    return this.meetings.remove(
      {
        id: session.user.id,
        name: session.user.name,
        role: session.user.role as string,
      },
      id,
    );
  }

  @Patch(':id/notulensi')
  notulensi(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
    @Body() body: { content: string },
  ) {
    return this.meetings.patchNotulensi(
      { id: session.user.id, role: session.user.role as string },
      id,
      body,
    );
  }

  @Post(':id/agenda')
  addAgenda(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
    @Body() body: { text: string },
  ) {
    return this.meetings.addAgenda(
      { id: session.user.id, role: session.user.role as string },
      id,
      body.text,
    );
  }

  @Patch(':id/agenda/:itemId')
  patchAgenda(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
    @Param('itemId') itemId: string,
    @Body() body: { text?: string; done?: boolean; order?: number },
  ) {
    return this.meetings.patchAgenda(
      { id: session.user.id, role: session.user.role as string },
      id,
      itemId,
      body,
    );
  }

  @Delete(':id/agenda/:itemId')
  deleteAgenda(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
    @Param('itemId') itemId: string,
  ) {
    return this.meetings.deleteAgendaItem(
      {
        id: session.user.id,
        name: session.user.name,
        role: session.user.role as string,
      },
      id,
      itemId,
    );
  }

  @Post(':id/action-items')
  addAction(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
    @Body() body: { title: string; assigneeId?: string; dueDate?: string },
  ) {
    return this.meetings.addActionItem(
      { id: session.user.id, role: session.user.role as string },
      id,
      body,
    );
  }

  @Patch(':id/action-items/:itemId')
  patchAction(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
    @Param('itemId') itemId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.meetings.patchActionItem(
      { id: session.user.id, role: session.user.role as string },
      id,
      itemId,
      body,
    );
  }

  @Post(':id/action-items/:itemId/convert-to-task')
  convert(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
    @Param('itemId') itemId: string,
    @Body() body: { projectId: string },
  ) {
    return this.meetings.convertActionToTask(
      { id: session.user.id, name: session.user.name, role: session.user.role as string },
      id,
      itemId,
      body.projectId,
    );
  }
}
