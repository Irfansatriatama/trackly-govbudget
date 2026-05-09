/**
 * Raw `Task.status` values grouped by Kanban column (mirrors frontend `statusToBoardColumn` / board-constants).
 */
export const KANBAN_COLUMN_DB_STATUSES: Record<string, string[]> = {
  backlog: ['backlog'],
  todo: ['todo'],
  in_progress: ['in_progress'],
  awaiting_approval: ['awaiting_approval', 'in_review', 'review', 'testing'],
  on_check: ['on_check'],
  need_revision: ['need_revision'],
  completed: ['completed', 'done'],
  on_hold: ['on_hold', 'blocked'],
  cancelled: ['cancelled', 'canceled'],
};

const ALLOWED = new Set(Object.keys(KANBAN_COLUMN_DB_STATUSES));

/** Canonical column key, or `null` if missing / unknown. */
export function parseKanbanColumnKey(raw: string | undefined): string | null {
  const c = (raw ?? '').trim().toLowerCase();
  if (!c || !ALLOWED.has(c)) return null;
  return c;
}
