import { Injectable } from '@nestjs/common';
import type { MessageEvent } from '@nestjs/common';
import { Observable, Subject } from 'rxjs';
import { finalize, map } from 'rxjs/operators';

export type NotificationStreamPayload = {
  type: 'new_notification';
  count: number;
  data?: Record<string, unknown>;
};

type UserStream = {
  subject: Subject<NotificationStreamPayload>;
  refs: number;
};

@Injectable()
export class NotificationStreamService {
  private readonly streams = new Map<string, UserStream>();

  subscribe(userId: string): Observable<MessageEvent> {
    const entry = this.getOrCreate(userId);
    entry.refs += 1;
    return entry.subject.pipe(
      map(
        (payload): MessageEvent => ({
          type: payload.type,
          data: payload,
        }),
      ),
      finalize(() => this.release(userId)),
    );
  }

  emit(userId: string, payload: NotificationStreamPayload) {
    this.streams.get(userId)?.subject.next(payload);
  }

  unsubscribe(userId: string) {
    const entry = this.streams.get(userId);
    if (!entry) return;
    entry.subject.complete();
    this.streams.delete(userId);
  }

  private getOrCreate(userId: string): UserStream {
    let entry = this.streams.get(userId);
    if (!entry) {
      entry = { subject: new Subject(), refs: 0 };
      this.streams.set(userId, entry);
    }
    return entry;
  }

  private release(userId: string) {
    const entry = this.streams.get(userId);
    if (!entry) return;
    entry.refs -= 1;
    if (entry.refs <= 0) {
      entry.subject.complete();
      this.streams.delete(userId);
    }
  }
}
