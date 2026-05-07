import type { Prisma } from '@prisma/client';

/**
 * Gantt / timeline untuk role developer: task yang di-assign, dibuat sebagai reporter,
 * atau yang punya komentar aktif dari user ini.
 */
export function taskWhereDeveloperGanttInvolved(
  userId: string,
): Prisma.TaskWhereInput {
  return {
    OR: [
      { assignees: { some: { userId } } },
      { reporterId: userId },
      {
        comments: {
          some: { authorId: userId, deletedAt: null },
        },
      },
    ],
  };
}

/** KPI, distribusi, deadline dashboard developer: hanya task yang di-assign ke user. */
export function taskWhereDeveloperAssignedOnly(
  userId: string,
): Prisma.TaskWhereInput {
  return { assignees: { some: { userId } } };
}
