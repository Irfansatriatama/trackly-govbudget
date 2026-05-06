"use client";

import {
  BookOpen,
  Bug,
  CheckSquare,
  Layers,
  MessageSquare,
  Zap,
  Sparkles,
  SlidersHorizontal,
  LifeBuoy,
  Database,
  RefreshCw,
} from "lucide-react";
import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { KanbanTask } from "./KanbanBoard";
import {
  formatKanbanTaskPublicId,
  formatLastUpdated,
  formatTaskOpenDuration,
} from "./board-task-utils";
import { TASK_STATUS_OPTIONS } from "./BoardTaskModal";

function typeIcon(type: string) {
  switch (type) {
    case "story":
      return BookOpen;
    case "bug":
      return Bug;
    case "enhancement":
      return Zap;
    case "epic":
      return Layers;
    case "new_feature":
      return Sparkles;
    case "adjustment":
      return SlidersHorizontal;
    case "troubleshooting":
      return LifeBuoy;
    case "inject_data":
      return Database;
    case "data_update":
      return RefreshCw;
    default:
      return CheckSquare;
  }
}

function statusLabel(status: string) {
  return TASK_STATUS_OPTIONS.find((s) => s.value === status)?.label ?? status;
}

type Props = {
  tasks: KanbanTask[];
  readOnly?: boolean;
  onOpenTask: (id: string) => void;
};

export function BoardTaskListView({ tasks, readOnly: _readOnly, onOpenTask }: Props) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white shadow-sm">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-[108px]">No. task</TableHead>
            <TableHead>Task</TableHead>
            <TableHead className="w-[120px]">Status</TableHead>
            <TableHead className="w-[100px]">Priority</TableHead>
            <TableHead className="min-w-[120px]">Assignees</TableHead>
            <TableHead className="w-[110px] text-right">Open for</TableHead>
            <TableHead className="w-[110px] text-right">Last update</TableHead>
            <TableHead className="w-[110px] whitespace-nowrap">Mulai</TableHead>
            <TableHead className="w-[110px]">Due</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tasks.map((t) => {
            const TypeIc = typeIcon(t.type);
            const assigneeNames = (t.assignees ?? [])
              .map((a) => a.user.name)
              .join(", ");
            const openFor = formatTaskOpenDuration(t.createdAt, t.status);
            const updatedAt = t.updatedAt ?? t.createdAt;
            const lastUp = formatLastUpdated(updatedAt);
            const comments = t._count?.comments ?? 0;

            return (
              <TableRow
                key={t.id}
                className={cn(
                  "cursor-pointer",
                  "hover:bg-zinc-50/90",
                )}
                onClick={() => onOpenTask(t.id)}
              >
                <TableCell className="align-top font-mono text-xs font-medium text-zinc-600">
                  {formatKanbanTaskPublicId(t)}
                </TableCell>
                <TableCell className="align-top">
                  <div className="flex items-start gap-2">
                    <TypeIc
                      className="mt-0.5 size-4 shrink-0 text-zinc-500"
                      aria-hidden
                    />
                    <div className="min-w-0">
                      <p className="font-medium text-zinc-900">{t.title}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {(t.tags ?? []).slice(0, 4).map((tag) => (
                          <Badge
                            key={tag}
                            variant="outline"
                            className="text-[10px] font-normal"
                          >
                            {tag}
                          </Badge>
                        ))}
                        {comments > 0 ? (
                          <span className="inline-flex items-center gap-0.5 text-[11px] text-zinc-500">
                            <MessageSquare className="size-3" />
                            {comments}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="align-top">
                  <Badge variant="secondary" className="font-normal">
                    {statusLabel(t.status)}
                  </Badge>
                </TableCell>
                <TableCell className="align-top text-sm capitalize text-zinc-700">
                  {t.priority}
                </TableCell>
                <TableCell className="align-top text-sm text-zinc-600">
                  <span className="line-clamp-2">
                    {assigneeNames || (
                      <span className="text-zinc-400">Unassigned</span>
                    )}
                  </span>
                </TableCell>
                <TableCell className="align-top text-right text-xs text-zinc-600">
                  {openFor}
                </TableCell>
                <TableCell className="align-top text-right text-xs text-zinc-600">
                  {lastUp}
                </TableCell>
                <TableCell className="align-top text-xs text-zinc-600 whitespace-nowrap">
                  {t.startDate
                    ? format(new Date(t.startDate), "MMM d, yyyy")
                    : "—"}
                </TableCell>
                <TableCell className="align-top text-xs text-zinc-600">
                  {t.dueDate
                    ? format(new Date(t.dueDate), "MMM d, yyyy")
                    : "—"}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
