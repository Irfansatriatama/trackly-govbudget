"use client";

import { useMemo, useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCorners,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { format } from "date-fns";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { UserProfileTrigger } from "@/components/features/users/UserProfileTrigger";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

/** Trackly sprint board (_reference sprint.js): To Do, In Progress, In Review, Done — API uses `review`. */
const COLUMNS = [
  { key: "todo", label: "To do", apiStatus: "todo" },
  { key: "in_progress", label: "In progress", apiStatus: "in_progress" },
  { key: "review", label: "In review", apiStatus: "review" },
  { key: "done", label: "Done", apiStatus: "done" },
] as const;

export type SprintBoardCol = (typeof COLUMNS)[number]["key"];

export type SprintBoardTask = {
  id: string;
  title: string;
  status: string;
  priority: string;
  storyPoints: number | null;
  assignees: { user: { id: string; name: string; image: string | null } }[];
};

function colDroppableId(col: SprintBoardCol) {
  return `sprint-board-col-${col}`;
}

export function taskStatusToSprintColumn(status: string): SprintBoardCol {
  const s = status.toLowerCase();
  if (s === "done" || s === "completed") return "done";
  if (s === "in_progress") return "in_progress";
  if (s === "review" || s === "in_review") return "review";
  return "todo";
}

export function sprintColumnToApiStatus(col: SprintBoardCol): string {
  const row = COLUMNS.find((c) => c.key === col);
  return row?.apiStatus ?? "todo";
}

const PRIORITY_BORDER: Record<string, string> = {
  low: "#94a3b8",
  medium: "#64748b",
  high: "#d97706",
  critical: "#dc2626",
};

function BoardColumn({
  colKey,
  label,
  count,
  children,
}: {
  colKey: SprintBoardCol;
  label: string;
  count: number;
  children: React.ReactNode;
}) {
  const id = colDroppableId(colKey);
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <Card className="flex w-[240px] shrink-0 flex-col">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 py-3">
        <span className="text-sm font-semibold">{label}</span>
        <Badge variant="secondary" className="text-[10px] tabular-nums">
          {count}
        </Badge>
      </CardHeader>
      <CardContent
        ref={setNodeRef}
        className={cn(
          "flex min-h-[120px] flex-1 flex-col gap-2 rounded-md border border-dashed border-transparent p-2 transition-colors",
          isOver && "border-zinc-300 bg-zinc-100/80",
        )}
      >
        {children}
      </CardContent>
    </Card>
  );
}

function BoardCard({
  task,
  disabled,
}: {
  task: SprintBoardTask;
  disabled: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({ id: task.id, disabled });
  const style = transform
    ? { transform: CSS.Transform.toString(transform) }
    : undefined;
  const border =
    PRIORITY_BORDER[task.priority?.toLowerCase() ?? ""] ?? "#e2e8f0";
  const initials = (name: string) =>
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((n) => n[0]?.toUpperCase())
      .join("") || "?";

  return (
    <div
      ref={setNodeRef}
      style={{ ...style, borderLeftWidth: 3, borderLeftColor: border }}
      className={cn(
        "rounded-md border border-zinc-200 bg-white p-3 text-sm shadow-sm",
        !disabled && "cursor-grab touch-none active:cursor-grabbing",
        isDragging && "opacity-40",
      )}
      {...(disabled ? {} : listeners)}
      {...(disabled ? {} : attributes)}
    >
      <p className="font-mono text-[10px] text-zinc-400">
        {task.id.slice(0, 12)}…
      </p>
      <p className="mt-1 font-medium leading-snug">{task.title}</p>
      <div className="mt-2 flex items-center justify-between gap-2">
        <div className="flex -space-x-1">
          {task.assignees.slice(0, 3).map((a) => (
            <UserProfileTrigger key={a.user.id} userId={a.user.id}>
              <Avatar className="h-6 w-6 border-2 border-white text-[10px]">
                <AvatarFallback className="bg-zinc-200">
                  {initials(a.user.name)}
                </AvatarFallback>
              </Avatar>
            </UserProfileTrigger>
          ))}
        </div>
        {task.storyPoints != null ? (
          <span className="rounded-full border border-zinc-200 px-2 py-0 text-[10px] font-semibold text-zinc-600">
            {task.storyPoints} SP
          </span>
        ) : null}
      </div>
    </div>
  );
}

type Props = {
  activeSprintName: string;
  endDate: string | null;
  tasks: SprintBoardTask[];
  readOnly: boolean;
  onMove: (taskId: string, newStatus: string) => void;
};

export function SprintBoardTab({
  activeSprintName,
  endDate,
  tasks,
  readOnly,
  onMove,
}: Props) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );

  const byCol = useMemo(() => {
    const map: Record<SprintBoardCol, SprintBoardTask[]> = {
      todo: [],
      in_progress: [],
      review: [],
      done: [],
    };
    for (const t of tasks) {
      map[taskStatusToSprintColumn(t.status)].push(t);
    }
    return map;
  }, [tasks]);

  const activeTask = activeId ? tasks.find((t) => t.id === activeId) : null;

  function resolveColumn(overId: string | undefined): SprintBoardCol | null {
    if (!overId) return null;
    if (overId.startsWith("sprint-board-col-")) {
      return overId.replace("sprint-board-col-", "") as SprintBoardCol;
    }
    const t = tasks.find((x) => x.id === overId);
    return t ? taskStatusToSprintColumn(t.status) : null;
  }

  function onDragStart(e: DragStartEvent) {
    setActiveId(String(e.active.id));
  }

  function onDragEnd(e: DragEndEvent) {
    setActiveId(null);
    if (readOnly) return;
    const { active, over } = e;
    if (!over) return;
    const taskId = String(active.id);
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    const col = resolveColumn(String(over.id));
    if (!col) return;
    const next = sprintColumnToApiStatus(col);
    if (task.status === next) return;
    onMove(taskId, next);
  }

  const endLabel = endDate
    ? `Berakhir ${format(new Date(endDate), "d MMM yyyy")}`
    : null;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge>Active</Badge>
        <span className="font-semibold">{activeSprintName}</span>
        {endLabel ? (
          <span className="text-sm text-zinc-500">{endLabel}</span>
        ) : null}
      </div>
      <div className="overflow-x-auto pb-2">
        <div className="flex min-w-max gap-3">
          {COLUMNS.map(({ key, label }) => (
            <BoardColumn
              key={key}
              colKey={key}
              label={label}
              count={byCol[key].length}
            >
              {byCol[key].map((t) => (
                <BoardCard key={t.id} task={t} disabled={readOnly} />
              ))}
            </BoardColumn>
          ))}
        </div>
      </div>
      <DragOverlay dropAnimation={null}>
        {activeTask ? (
          <div className="w-[220px] rounded-md border border-zinc-900 bg-white p-3 text-sm shadow-lg">
            <p className="font-medium">{activeTask.title}</p>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
