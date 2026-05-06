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
import { Search, List, Zap } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { formatKanbanTaskPublicId } from "@/components/features/board/board-task-utils";
import { taskTypeLabel } from "@/lib/task-types";

export type SprintPlanTask = {
  id: string;
  taskNumber?: number;
  project?: { id: string; code: string } | null;
  title: string;
  type: string;
  priority: string;
  storyPoints: number | null;
  sprintId: string | null;
  status: string;
};

const BACKLOG_DROP = "sprint-plan-backlog";
function sprintPaneId(sprintId: string) {
  return `sprint-plan-sprint-${sprintId}`;
}

function isBacklogTask(t: SprintPlanTask) {
  return (
    !t.sprintId &&
    !["done", "completed", "cancelled", "canceled"].includes(
      t.status.toLowerCase(),
    )
  );
}

function PlanPane({
  id,
  title,
  icon,
  count,
  children,
}: {
  id: string;
  title: string;
  icon: React.ReactNode;
  count: number;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <Card className="flex min-h-[320px] flex-1 flex-col">
      <CardHeader className="flex flex-row items-center gap-2 space-y-0 py-3">
        {icon}
        <span className="flex-1 text-sm font-semibold">{title}</span>
        <Badge variant="secondary" className="tabular-nums">
          {count}
        </Badge>
      </CardHeader>
      <CardContent
        ref={setNodeRef}
        className={cn(
          "flex flex-1 flex-col gap-2 rounded-md border border-dashed border-transparent p-2 transition-colors",
          isOver && "border-zinc-300 bg-zinc-100/80",
        )}
      >
        {children}
      </CardContent>
    </Card>
  );
}

function PlanCard({
  task,
  disabled,
}: {
  task: SprintPlanTask;
  disabled: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: task.id,
      disabled,
    });
  const style = transform
    ? { transform: CSS.Transform.toString(transform) }
    : undefined;
  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "rounded-lg border border-zinc-200 bg-white p-3 text-sm shadow-sm",
        !disabled && "cursor-grab touch-none active:cursor-grabbing",
        disabled && "opacity-80",
        isDragging && "opacity-40",
      )}
      {...(disabled ? {} : listeners)}
      {...(disabled ? {} : attributes)}
    >
      <p className="font-medium leading-snug">{task.title}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-zinc-500">
        <span className="font-mono font-medium text-zinc-600">
          {formatKanbanTaskPublicId(task)}
        </span>
        <Badge variant="outline" className="text-[10px]">
          {taskTypeLabel(task.type)}
        </Badge>
        <span className="font-medium text-zinc-600">{task.priority}</span>
        {task.storyPoints != null ? (
          <span className="rounded-full border border-zinc-200 px-1.5 py-0 font-semibold">
            {task.storyPoints} SP
          </span>
        ) : null}
      </div>
    </div>
  );
}

type Props = {
  planningSprintId: string;
  planningSprintName: string;
  tasks: SprintPlanTask[];
  readOnly: boolean;
  onAssignToSprint: (taskId: string, sprintId: string) => void;
  onRemoveFromSprint: (taskId: string) => void;
};

export function SprintPlanningBoard({
  planningSprintId,
  planningSprintName,
  tasks,
  readOnly,
  onAssignToSprint,
  onRemoveFromSprint,
}: Props) {
  const [search, setSearch] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );

  const q = search.trim().toLowerCase();
  const backlogTasks = useMemo(() => {
    const base = tasks.filter(isBacklogTask);
    if (!q) return base;
    return base.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q),
    );
  }, [tasks, q]);

  const sprintTasks = useMemo(() => {
    const base = tasks.filter((t) => t.sprintId === planningSprintId);
    if (!q) return base;
    return base.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q),
    );
  }, [tasks, planningSprintId, q]);

  const sprintDropId = sprintPaneId(planningSprintId);
  const activeTask = activeId ? tasks.find((t) => t.id === activeId) : null;

  function paneFromOver(overId: string | undefined): "backlog" | "sprint" | null {
    if (!overId) return null;
    if (overId === BACKLOG_DROP) return "backlog";
    if (overId === sprintDropId) return "sprint";
    const hit = tasks.find((t) => t.id === overId);
    if (!hit) return null;
    if (isBacklogTask(hit)) return "backlog";
    if (hit.sprintId === planningSprintId) return "sprint";
    return null;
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
    const target = paneFromOver(String(over.id));
    if (!target) return;
    if (target === "backlog") {
      if (task.sprintId) onRemoveFromSprint(taskId);
      return;
    }
    if (target === "sprint") {
      if (task.sprintId !== planningSprintId) {
        onAssignToSprint(taskId, planningSprintId);
      }
    }
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      <div className="mb-4">
        <div className="relative max-w-md">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <Input
            className="pl-9"
            placeholder="Cari backlog…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <PlanPane
          id={BACKLOG_DROP}
          title="Backlog (belum sprint)"
          icon={<List className="h-4 w-4 text-zinc-500" />}
          count={backlogTasks.length}
        >
          {backlogTasks.length === 0 ? (
            <p className="py-8 text-center text-sm text-zinc-500">
              {q
                ? "Tidak ada tugas cocok pencarian."
                : "Semua tugas sudah masuk sprint atau selesai."}
            </p>
          ) : (
            backlogTasks.map((t) => (
              <PlanCard key={t.id} task={t} disabled={readOnly} />
            ))
          )}
        </PlanPane>
        <PlanPane
          id={sprintDropId}
          title={planningSprintName}
          icon={<Zap className="h-4 w-4 text-amber-600" />}
          count={sprintTasks.length}
        >
          {sprintTasks.length === 0 ? (
            <p className="py-8 text-center text-sm text-zinc-500">
              Seret tugas ke sini untuk menambahkan ke sprint.
            </p>
          ) : (
            sprintTasks.map((t) => (
              <PlanCard key={t.id} task={t} disabled={readOnly} />
            ))
          )}
        </PlanPane>
      </div>
      <DragOverlay dropAnimation={null}>
        {activeTask ? (
          <div className="w-[260px] rounded-lg border border-zinc-900 bg-white p-3 text-sm shadow-lg">
            <p className="font-medium">{activeTask.title}</p>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
