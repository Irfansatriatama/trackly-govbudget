import { Prisma } from '@prisma/client';

/** PostgreSQL string compare is case-sensitive; DB may contain `Todo`, `In Progress`, etc. */
const insensitiveMode = Prisma.QueryMode.insensitive;

/**
 * Raw `Task.status` values grouped by Kanban column (mirrors frontend `statusToBoardColumn` / board-constants).
 */
export const KANBAN_COLUMN_DB_STATUSES: Record<string, string[]> = {
  backlog: ['backlog'],
  todo: ['todo', 'to do', 'to_do'],
  in_progress: ['in_progress', 'in progress'],
  awaiting_approval: [
    'awaiting_approval',
    'awaiting approval',
    'in_review',
    'review',
    'testing',
  ],
  on_check: ['on_check', 'on check'],
  need_revision: ['need_revision', 'need revision'],
  completed: ['completed', 'done'],
  on_hold: ['on_hold', 'on hold', 'blocked'],
  cancelled: ['cancelled', 'canceled'],
};

/** Status DB yang sudah dipetakan ke kolom selain default `todo` (disetarakan `taskStatusToKanbanColumn`). */
export function rawTaskStatusesMappedOutsideTodoColumn(): string[] {
  return [
    ...new Set(
      Object.entries(KANBAN_COLUMN_DB_STATUSES)
        .filter(([column]) => column !== 'todo')
        .flatMap(([, statuses]) => statuses),
    ),
  ];
}

/**
 * WHERE untuk memfilter baris task agar sama dengan grouping kolom Kanban:
 * frontend memetakan status asing / legacy ke kolom `todo`, jangan pecahkan dengan `IN ('todo')` saja.
 */
export function prismaWhereStatusMatchesKanbanColumn(
  canonicalColumn: string,
): Prisma.TaskWhereInput {
  const statuses = KANBAN_COLUMN_DB_STATUSES[canonicalColumn];
  if (!statuses) {
    throw new Error(`Unknown kanban column: ${canonicalColumn}`);
  }
  if (canonicalColumn === 'todo') {
    const outsideTodo = rawTaskStatusesMappedOutsideTodoColumn();
    return {
      OR: [
        { status: { in: statuses, mode: insensitiveMode } },
        {
          NOT: {
            status: {
              in: outsideTodo,
              mode: insensitiveMode,
            },
          },
        },
      ],
    };
  }
  return { status: { in: statuses, mode: insensitiveMode } };
}

const ALLOWED = new Set(Object.keys(KANBAN_COLUMN_DB_STATUSES));

/** Map raw DB `Task.status` ke kunci kolom kanban (sama dengan `statusToBoardColumn` di frontend). */
export function taskStatusToKanbanColumn(raw: string | undefined): string {
  const s = (raw ?? '').trim().toLowerCase();
  if (!s) return 'todo';
  for (const [column, statuses] of Object.entries(KANBAN_COLUMN_DB_STATUSES)) {
    if (statuses.includes(s)) return column;
  }
  return 'todo';
}

/** Canonical column key, or `null` if missing / unknown. */
export function parseKanbanColumnKey(raw: string | undefined): string | null {
  const c = (raw ?? '').trim().toLowerCase();
  if (!c || !ALLOWED.has(c)) return null;
  return c;
}

const PARKING_LOT_COLUMNS = new Set(['on_hold', 'cancelled']);

/** Parking lot = On Hold atau Cancelled (tidak masuk progress bar pipeline). */
export function isParkingLotKanbanColumn(column: string): boolean {
  return PARKING_LOT_COLUMNS.has(column);
}
