import {
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Query,
  Sse,
} from '@nestjs/common';
import type { MessageEvent } from '@nestjs/common';
import { Session } from '@thallesp/nestjs-better-auth';
import type { UserSession } from '@thallesp/nestjs-better-auth';
import type { Observable } from 'rxjs';
import { auth } from '../auth/auth';
import { NotificationStreamService } from './notification-stream.service';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly notificationStream: NotificationStreamService,
  ) {}

  @Get()
  list(
    @Session() session: UserSession<typeof auth>,
    @Query('page') page?: string,
    @Query('take') take?: string,
    @Query('unreadOnly') unreadOnly?: string,
  ) {
    return this.notifications.list(
      session.user.id,
      page,
      take,
      unreadOnly,
    );
  }

  @Get('unread-count')
  async unread(@Session() session: UserSession<typeof auth>) {
    const count = await this.notifications.unreadCount(session.user.id);
    return { count };
  }

  @Sse('stream')
  stream(
    @Session() session: UserSession<typeof auth>,
  ): Observable<MessageEvent> {
    return this.notificationStream.subscribe(session.user.id);
  }

  @Patch('read-all')
  readAll(@Session() session: UserSession<typeof auth>) {
    return this.notifications.markAllRead(session.user.id);
  }

  @Delete('read')
  deleteAllRead(@Session() session: UserSession<typeof auth>) {
    return this.notifications.deleteAllRead(session.user.id);
  }

  @Delete(':id')
  deleteOne(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
  ) {
    return this.notifications.deleteOne(session.user.id, id);
  }

  @Patch(':id/read')
  readOne(
    @Session() session: UserSession<typeof auth>,
    @Param('id') id: string,
  ) {
    return this.notifications.markRead(session.user.id, id);
  }
}
