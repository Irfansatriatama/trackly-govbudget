/**
 * Task board columns.
 * Pipeline = active work flow; parking lot = paused / cancelled.
 *
 * Statuses: backlog → todo → in_progress → awaiting_approval → on_check → need_revision → completed
 * Parking lot: on_hold, cancelled
 */

export const BOARD_MAIN_PIPELINE = [
  { value: "backlog", label: "Backlog" },
  { value: "todo", label: "To Do" },
  { value: "in_progress", label: "In Progress" },
  { value: "awaiting_approval", label: "Awaiting Approval" },
  { value: "on_check", label: "On Check" },
  { value: "need_revision", label: "Need Revision" },
  { value: "completed", label: "Completed" },
] as const;

export const BOARD_PARKING_LOT = [
  { value: "on_hold", label: "On Hold" },
  { value: "cancelled", label: "Cancelled" },
] as const;

export type BoardPipelineStatus = (typeof BOARD_MAIN_PIPELINE)[number]["value"];
export type BoardParkingStatus = (typeof BOARD_PARKING_LOT)[number]["value"];
export type BoardColumnStatus = BoardPipelineStatus | BoardParkingStatus;

const PIPELINE_SET = new Set<string>(
  BOARD_MAIN_PIPELINE.map((s) => s.value),
);
const PARKING_SET = new Set<string>(
  BOARD_PARKING_LOT.map((s) => s.value),
);
const ALL_BOARD = new Set<string>([...PIPELINE_SET, ...PARKING_SET]);

/** Map DB / legacy status into a board column (canonical column status). */
export function statusToBoardColumn(status: string): BoardColumnStatus {
  const s = status.toLowerCase();
  if (ALL_BOARD.has(s)) return s as BoardColumnStatus;
  // Legacy status mappings
  if (s === "in_review" || s === "review" || s === "testing") return "awaiting_approval";
  if (s === "done") return "completed";
  if (s === "canceled") return "cancelled";
  if (s === "blocked") return "on_hold";
  return "todo";
}

/** Human-readable label for any task status value. */
export const TASK_STATUS_LABELS: Record<string, string> = {
  backlog: "Backlog",
  todo: "To Do",
  in_progress: "In Progress",
  awaiting_approval: "Awaiting Approval",
  on_check: "On Check",
  need_revision: "Need Revision",
  completed: "Completed",
  on_hold: "On Hold",
  cancelled: "Cancelled",
  // legacy
  in_review: "Awaiting Approval",
  review: "Awaiting Approval",
  done: "Completed",
};

export function isParkingColumn(status: BoardColumnStatus): boolean {
  return PARKING_SET.has(status);
}

export function colDroppableId(status: BoardColumnStatus): string {
  return `task-col-${status}`;
}

export function swimlaneCellDroppableId(
  rowKey: string,
  status: BoardColumnStatus,
): string {
  return `task-swl::${rowKey}::${status}`;
}

export function parseBoardDropTarget(
  overId: string,
): { status: BoardColumnStatus } | null {
  if (overId.startsWith("task-col-")) {
    const st = overId.slice("task-col-".length);
    if (ALL_BOARD.has(st)) return { status: st as BoardColumnStatus };
    return null;
  }
  if (overId.startsWith("task-swl::")) {
    const parts = overId.split("::");
    if (parts.length === 3 && parts[0] === "task-swl") {
      const st = parts[2];
      if (ALL_BOARD.has(st)) return { status: st as BoardColumnStatus };
    }
  }
  return null;
}
