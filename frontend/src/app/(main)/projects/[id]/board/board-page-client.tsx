"use client";

import { useCallback, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LayoutGrid, List, Plus, Rows } from "lucide-react";
import { api } from "@/lib/api/client";
import { useSession } from "@/lib/auth-client";
import { useProjectDetail } from "../project-detail-context";
import { ActiveFilterChips } from "@/components/features/crud/active-filter-chips";
import { ResourceListToolbar } from "@/components/features/crud/resource-list-toolbar";
import {
  KanbanBoard,
  type KanbanTask,
} from "@/components/features/board/KanbanBoard";
import { BoardTaskListView } from "@/components/features/board/BoardTaskListView";
import { TaskFormSheet } from "@/components/features/tasks/TaskFormSheet";
import {
  compareTasksForList,
  passesStalePreset,
  type ListSortKey,
  type StalePreset,
} from "@/components/features/board/board-task-utils";
import { TaskDetailSheet } from "@/components/features/tasks/TaskDetailSheet";
import { Button } from "@/components/ui/button";
import {
  FilterSheetBody,
  filterSheetContentClassName,
  filterSheetDescriptionClassName,
  filterSheetFieldClassName,
  filterSheetFooterClassName,
  filterSheetHeaderClassName,
  filterSheetLabelClassName,
  filterSheetTitleClassName,
} from "@/components/ui/filter-sheet";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import {
  canCreateInProjectContext,
  canOpenTaskFormEditor,
  isReadOnlyProjectRole,
} from "@/lib/project-detail-permissions";

type MemberRow = {
  user: { id: string; name: string; role: string };
};

type SprintRow = { id: string; name: string; status: string };

const PRIORITY_OPTIONS = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "critical", label: "Critical" },
];

const BOARD_LIST_SORT_KEY_ITEMS = [
  { value: "updatedAt", label: "Last updated" },
  { value: "createdAt", label: "Created" },
  { value: "dueDate", label: "Due date" },
  { value: "title", label: "Title" },
  { value: "status", label: "Status" },
];

const BOARD_LIST_SORT_DIR_ITEMS = [
  { value: "desc", label: "Newest / Z→A" },
  { value: "asc", label: "Oldest / A→Z" },
];

const BOARD_STALE_PRESET_ITEMS = [
  { value: "none", label: "All tasks" },
  { value: "no_update_7d", label: "No update 7+ days (active)" },
  { value: "no_update_14d", label: "No update 14+ days (active)" },
  { value: "open_30d", label: "Open 30+ days (active)" },
];

const BOARD_PRIORITY_FILTER_ITEMS = [
  { value: "__all__", label: "All priorities" },
  ...PRIORITY_OPTIONS.map((p) => ({ value: p.value, label: p.label })),
];

export function BoardPageClient() {
  const { id: projectId } = useParams<{ id: string }>();
  const { project } = useProjectDetail();
  const qc = useQueryClient();
  const { data: session } = useSession();
  const role = (session?.user as { role?: string } | undefined)?.role ?? "";
  const readOnly = isReadOnlyProjectRole(role);
  const canCreateTask = canCreateInProjectContext(role);
  const canOpenTaskEditor = canOpenTaskFormEditor(role);

  const [search, setSearch] = useState("");
  const [boardView, setBoardView] = useState<"board" | "list">("board");
  const [swimlaneMode, setSwimlaneMode] = useState(false);
  const [listSortKey, setListSortKey] = useState<ListSortKey>("updatedAt");
  const [listSortDir, setListSortDir] = useState<"asc" | "desc">("desc");
  const [listStale, setListStale] = useState<StalePreset>("none");
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftAssignee, setDraftAssignee] = useState("");
  const [draftPriority, setDraftPriority] = useState("");
  const [draftTag, setDraftTag] = useState("");
  const [draftSprint, setDraftSprint] = useState("");
  const [appliedAssignee, setAppliedAssignee] = useState("");
  const [appliedPriority, setAppliedPriority] = useState("");
  const [appliedTag, setAppliedTag] = useState("");
  const [appliedSprint, setAppliedSprint] = useState("");

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [formDefaultStatus, setFormDefaultStatus] = useState<string>("backlog");
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editTaskId, setEditTaskId] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailTaskId, setDetailTaskId] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["tasks", projectId, "board"],
    queryFn: async () => {
      const res = await api.get<{ data: KanbanTask[] }>("/api/tasks", {
        params: { projectId, page: "1", take: "200" },
      });
      return res.data.data;
    },
  });

  const membersQ = useQuery({
    queryKey: ["project-members", projectId],
    queryFn: async () => {
      const res = await api.get<MemberRow[]>(
        `/api/projects/${projectId}/members`,
      );
      return res.data;
    },
  });

  const sprintsQ = useQuery({
    queryKey: ["sprints", projectId, "board"],
    queryFn: async () => {
      const res = await api.get<SprintRow[]>("/api/sprints", {
        params: { projectId },
      });
      return res.data;
    },
  });

  const allTags = useMemo(() => {
    const s = new Set<string>();
    for (const t of q.data ?? []) {
      for (const tag of t.tags ?? []) s.add(tag);
    }
    return [...s].sort();
  }, [q.data]);

  const boardAssigneeFilterItems = useMemo(
    () => [
      { value: "__all__", label: "All assignees" },
      ...(membersQ.data ?? []).map((m) => ({
        value: m.user.id,
        label: m.user.name,
      })),
    ],
    [membersQ.data],
  );
  const boardTagFilterItems = useMemo(
    () => [
      { value: "__all__", label: "All labels" },
      ...allTags.map((tag) => ({ value: tag, label: tag })),
    ],
    [allTags],
  );
  const boardSprintFilterItems = useMemo(
    () => [
      { value: "__all__", label: "All sprints" },
      ...(sprintsQ.data ?? []).map((s) => ({
        value: s.id,
        label: s.name,
      })),
    ],
    [sprintsQ.data],
  );

  const openFilter = useCallback(() => {
    setDraftAssignee(appliedAssignee);
    setDraftPriority(appliedPriority);
    setDraftTag(appliedTag);
    setDraftSprint(appliedSprint);
    setFilterOpen(true);
  }, [appliedAssignee, appliedPriority, appliedTag, appliedSprint]);

  const applyFilters = useCallback(() => {
    setAppliedAssignee(draftAssignee);
    setAppliedPriority(draftPriority);
    setAppliedTag(draftTag);
    setAppliedSprint(draftSprint);
    setFilterOpen(false);
  }, [draftAssignee, draftPriority, draftTag, draftSprint]);

  const clearFilters = useCallback(() => {
    setDraftAssignee("");
    setDraftPriority("");
    setDraftTag("");
    setDraftSprint("");
    setAppliedAssignee("");
    setAppliedPriority("");
    setAppliedTag("");
    setAppliedSprint("");
    setSearch("");
  }, []);

  const filterCount =
    (appliedAssignee ? 1 : 0) +
    (appliedPriority ? 1 : 0) +
    (appliedTag ? 1 : 0) +
    (appliedSprint ? 1 : 0);

  const chipItems = useMemo(() => {
    const items: { id: string; label: string }[] = [];
    if (appliedAssignee) {
      const m = membersQ.data?.find((x) => x.user.id === appliedAssignee);
      items.push({
        id: "assignee",
        label: `Assignee: ${m?.user.name ?? appliedAssignee}`,
      });
    }
    if (appliedPriority) {
      items.push({
        id: "priority",
        label: `Priority: ${appliedPriority}`,
      });
    }
    if (appliedTag) {
      items.push({ id: "tag", label: `Label: ${appliedTag}` });
    }
    if (appliedSprint) {
      const sp = sprintsQ.data?.find((s) => s.id === appliedSprint);
      items.push({
        id: "sprint",
        label: `Sprint: ${sp?.name ?? appliedSprint}`,
      });
    }
    return items;
  }, [
    appliedAssignee,
    appliedPriority,
    appliedTag,
    appliedSprint,
    membersQ.data,
    sprintsQ.data,
  ]);

  function removeChip(id: string) {
    if (id === "assignee") setAppliedAssignee("");
    if (id === "priority") setAppliedPriority("");
    if (id === "tag") setAppliedTag("");
    if (id === "sprint") setAppliedSprint("");
  }

  const filteredTasks = useMemo(() => {
    let rows = q.data ?? [];
    const qry = search.trim().toLowerCase();
    if (qry) {
      rows = rows.filter(
        (t) =>
          t.title.toLowerCase().includes(qry) ||
          t.id.toLowerCase().includes(qry) ||
          (t.tags ?? []).some((tag) => tag.toLowerCase().includes(qry)),
      );
    }
    if (appliedAssignee) {
      rows = rows.filter((t) =>
        (t.assignees ?? []).some((a) => a.user.id === appliedAssignee),
      );
    }
    if (appliedPriority) {
      rows = rows.filter((t) => t.priority === appliedPriority);
    }
    if (appliedTag) {
      rows = rows.filter((t) => (t.tags ?? []).includes(appliedTag));
    }
    if (appliedSprint) {
      rows = rows.filter((t) => t.sprintId === appliedSprint);
    }
    return rows;
  }, [
    q.data,
    search,
    appliedAssignee,
    appliedPriority,
    appliedTag,
    appliedSprint,
  ]);

  const listDisplayTasks = useMemo(() => {
    let rows = filteredTasks.map((t) => ({
      ...t,
      updatedAt: t.updatedAt ?? t.createdAt,
    }));
    if (boardView === "list") {
      rows = rows.filter((t) =>
        passesStalePreset(listStale, {
          status: t.status,
          createdAt: t.createdAt,
          updatedAt: t.updatedAt,
        }),
      );
      rows = [...rows].sort((a, b) =>
        compareTasksForList(a, b, listSortKey, listSortDir),
      );
    }
    return rows;
  }, [filteredTasks, boardView, listStale, listSortKey, listSortDir]);

  const mutate = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      await api.patch(`/api/tasks/${id}`, { status });
    },
    onMutate: async ({ id, status }) => {
      await qc.cancelQueries({ queryKey: ["tasks", projectId, "board"] });
      const prev = qc.getQueryData<KanbanTask[]>([
        "tasks",
        projectId,
        "board",
      ]);
      qc.setQueryData<KanbanTask[]>(
        ["tasks", projectId, "board"],
        (old) =>
          (old ?? []).map((t) => (t.id === id ? { ...t, status } : t)),
      );
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) {
        qc.setQueryData(["tasks", projectId, "board"], ctx.prev);
      }
      toast.error("Could not update status");
    },
    onSuccess: () => {
      toast.success("Status updated");
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["tasks", projectId] });
    },
  });

  function openNewTask() {
    setFormDefaultStatus("backlog");
    setCreateModalOpen(true);
  }

  function openTaskDetail(id: string) {
    setDetailTaskId(id);
    setDetailOpen(true);
  }

  function openEditFromDetail() {
    const id = detailTaskId;
    setDetailOpen(false);
    if (id) {
      setEditTaskId(id);
      setEditModalOpen(true);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-zinc-900">Board</h2>
          <p className="text-sm text-zinc-600">
            {project.name} — Kanban with run-in pipeline and parking lot
            (Trackly-style).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-zinc-200 bg-white p-0.5">
            <Button
              type="button"
              variant={boardView === "board" ? "secondary" : "ghost"}
              size="sm"
              className="gap-1 px-2"
              onClick={() => setBoardView("board")}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Board
            </Button>
            <Button
              type="button"
              variant={boardView === "list" ? "secondary" : "ghost"}
              size="sm"
              className="gap-1 px-2"
              onClick={() => setBoardView("list")}
            >
              <List className="h-3.5 w-3.5" />
              List
            </Button>
          </div>
          {boardView === "board" ? (
            <Button
              type="button"
              variant={swimlaneMode ? "default" : "outline"}
              size="sm"
              className="gap-1"
              onClick={() => setSwimlaneMode((v) => !v)}
            >
              <Rows className="h-3.5 w-3.5" />
              Swimlane
            </Button>
          ) : null}
          {canCreateTask ? (
            <Button
              type="button"
              size="sm"
              className="gap-1"
              onClick={openNewTask}
            >
              <Plus className="h-3.5 w-3.5" />
              New task
            </Button>
          ) : null}
        </div>
      </div>

      <ResourceListToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search tasks, id, tags…"
        filterActiveCount={filterCount}
        onOpenFilter={openFilter}
        filterLabel="Board filters"
      />

      <ActiveFilterChips items={chipItems} onRemove={removeChip} />

      {boardView === "list" ? (
        <div className="flex flex-col gap-3 rounded-lg border border-zinc-200 bg-zinc-50/50 px-3 py-3 sm:flex-row sm:flex-wrap sm:items-end">
          <div className="space-y-1.5">
            <Label className="text-xs text-zinc-600">Sort by</Label>
            <Select
              value={listSortKey}
              onValueChange={(v) => setListSortKey(v as ListSortKey)}
              items={BOARD_LIST_SORT_KEY_ITEMS}
            >
              <SelectTrigger className="h-9 w-full min-w-[140px] sm:w-[160px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {BOARD_LIST_SORT_KEY_ITEMS.map((it) => (
                  <SelectItem key={it.value} value={it.value}>
                    {it.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-zinc-600">Direction</Label>
            <Select
              value={listSortDir}
              onValueChange={(v) => setListSortDir(v as "asc" | "desc")}
              items={BOARD_LIST_SORT_DIR_ITEMS}
            >
              <SelectTrigger className="h-9 w-full min-w-[120px] sm:w-[130px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {BOARD_LIST_SORT_DIR_ITEMS.map((it) => (
                  <SelectItem key={it.value} value={it.value}>
                    {it.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-zinc-600">Stale &amp; aging</Label>
            <Select
              value={listStale}
              onValueChange={(v) => setListStale(v as StalePreset)}
              items={BOARD_STALE_PRESET_ITEMS}
            >
              <SelectTrigger className="h-9 w-full min-w-[200px] sm:w-[220px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {BOARD_STALE_PRESET_ITEMS.map((it) => (
                  <SelectItem key={it.value} value={it.value}>
                    {it.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      ) : null}

      <Sheet open={filterOpen} onOpenChange={setFilterOpen}>
        <SheetContent side="right" className={filterSheetContentClassName}>
          <SheetHeader className={filterSheetHeaderClassName}>
            <SheetTitle className={filterSheetTitleClassName}>
              Filter board
            </SheetTitle>
            <SheetDescription className={filterSheetDescriptionClassName}>
              Saring kartu di papan tanpa mengubah data tugas.
            </SheetDescription>
          </SheetHeader>
          <FilterSheetBody>
            <div className={filterSheetFieldClassName}>
              <Label className={filterSheetLabelClassName}>Assignee</Label>
              <Select
                value={draftAssignee || "__all__"}
                onValueChange={(v) =>
                  setDraftAssignee(v === "__all__" ? "" : (v ?? ""))
                }
                items={boardAssigneeFilterItems}
              >
                <SelectTrigger className="w-full min-w-0">
                  <SelectValue placeholder="All" />
                </SelectTrigger>
                <SelectContent>
                  {boardAssigneeFilterItems.map((it) => (
                    <SelectItem key={it.value} value={it.value}>
                      {it.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className={filterSheetFieldClassName}>
              <Label className={filterSheetLabelClassName}>Prioritas</Label>
              <Select
                value={draftPriority || "__all__"}
                onValueChange={(v) =>
                  setDraftPriority(v === "__all__" ? "" : (v ?? ""))
                }
                items={BOARD_PRIORITY_FILTER_ITEMS}
              >
                <SelectTrigger className="w-full min-w-0">
                  <SelectValue placeholder="All" />
                </SelectTrigger>
                <SelectContent>
                  {BOARD_PRIORITY_FILTER_ITEMS.map((p) => (
                    <SelectItem key={p.value} value={p.value}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {allTags.length > 0 ? (
              <div className={filterSheetFieldClassName}>
                <Label className={filterSheetLabelClassName}>Label</Label>
                <Select
                  value={draftTag || "__all__"}
                  onValueChange={(v) =>
                    setDraftTag(v === "__all__" ? "" : (v ?? ""))
                  }
                  items={boardTagFilterItems}
                >
                  <SelectTrigger className="w-full min-w-0">
                    <SelectValue placeholder="All labels" />
                  </SelectTrigger>
                  <SelectContent>
                    {boardTagFilterItems.map((it) => (
                      <SelectItem key={it.value} value={it.value}>
                        {it.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            {(sprintsQ.data ?? []).length > 0 ? (
              <div className={filterSheetFieldClassName}>
                <Label className={filterSheetLabelClassName}>Sprint</Label>
                <Select
                  value={draftSprint || "__all__"}
                  onValueChange={(v) =>
                    setDraftSprint(v === "__all__" ? "" : (v ?? ""))
                  }
                  items={boardSprintFilterItems}
                >
                  <SelectTrigger className="w-full min-w-0">
                    <SelectValue placeholder="All sprints" />
                  </SelectTrigger>
                  <SelectContent>
                    {boardSprintFilterItems.map((it) => (
                      <SelectItem key={it.value} value={it.value}>
                        {it.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
          </FilterSheetBody>
          <SheetFooter
            className={cn(
              filterSheetFooterClassName,
              "flex-col sm:flex-row sm:justify-between",
            )}
          >
            <Button type="button" variant="ghost" onClick={clearFilters}>
              Clear all
            </Button>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setFilterOpen(false)}
              >
                Cancel
              </Button>
              <Button type="button" onClick={applyFilters}>
                Apply
              </Button>
            </div>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <TaskFormSheet
        mode="create"
        open={createModalOpen}
        onOpenChange={setCreateModalOpen}
        projectId={projectId}
        defaultValues={{ status: formDefaultStatus }}
        onSuccess={() => void q.refetch()}
      />

      {editTaskId && canOpenTaskEditor ? (
        <TaskFormSheet
          mode="edit"
          open={editModalOpen}
          onOpenChange={(o) => {
            setEditModalOpen(o);
            if (!o) setEditTaskId(null);
          }}
          projectId={projectId}
          taskId={editTaskId}
          onSuccess={() => void q.refetch()}
        />
      ) : null}

      <TaskDetailSheet
        taskId={detailTaskId}
        projectId={projectId}
        open={detailOpen}
        onOpenChange={(o) => {
          setDetailOpen(o);
          if (!o) setDetailTaskId(null);
        }}
        onUpdated={() => void q.refetch()}
        presentation="trackly"
        onRequestEdit={
          canOpenTaskEditor ? openEditFromDetail : undefined
        }
      />

      {q.isPending ? (
        <Skeleton className="h-[420px] w-full rounded-lg" />
      ) : boardView === "list" ? (
        listDisplayTasks.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-200 bg-zinc-50/60 py-16 text-center">
            <p className="text-sm font-medium text-zinc-700">
              No tasks match list filters
            </p>
            <p className="mt-1 max-w-sm text-xs text-zinc-500">
              Adjust stale filters, toolbar search, or board filters.
            </p>
          </div>
        ) : (
          <BoardTaskListView
            tasks={listDisplayTasks}
            readOnly={readOnly}
            onOpenTask={openTaskDetail}
          />
        )
      ) : filteredTasks.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-200 bg-zinc-50/60 py-16 text-center">
          <p className="text-sm font-medium text-zinc-700">No tasks to show</p>
          <p className="mt-1 max-w-sm text-xs text-zinc-500">
            Adjust filters or create a task. Parking-lot statuses (on hold,
            cancelled) appear in the lower section.
          </p>
          {canCreateTask ? (
            <Button
              type="button"
              size="sm"
              className="mt-4"
              onClick={openNewTask}
            >
              New task
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="overflow-x-auto pb-2">
          <KanbanBoard
            tasks={filteredTasks}
            readOnly={readOnly}
            swimlaneMode={swimlaneMode}
            onOpenTask={openTaskDetail}
            onMove={(taskId, newStatus) =>
              mutate.mutate({ id: taskId, status: newStatus })
            }
          />
        </div>
      )}
    </div>
  );
}
