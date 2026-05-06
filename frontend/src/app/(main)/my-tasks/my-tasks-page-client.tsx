"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LayoutGrid, List, Rows } from "lucide-react";
import { api } from "@/lib/api/client";
import { useSession } from "@/lib/auth-client";
import { ActiveFilterChips } from "@/components/features/crud/active-filter-chips";
import { ResourceListToolbar } from "@/components/features/crud/resource-list-toolbar";
import {
  KanbanBoard,
  type KanbanTask,
} from "@/components/features/board/KanbanBoard";
import { BoardTaskListView } from "@/components/features/board/BoardTaskListView";
import { TaskDetailSheet } from "@/components/features/tasks/TaskDetailSheet";
import { TaskFormSheet } from "@/components/features/tasks/TaskFormSheet";
import { type ListSortKey, type StalePreset } from "@/components/features/board/board-task-utils";
import { Button } from "@/components/ui/button";
import { ListPaginationBar } from "@/components/ui/list-pagination-bar";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Input } from "@/components/ui/input";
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
  canOpenTaskFormEditor,
  isReadOnlyProjectRole,
} from "@/lib/project-detail-permissions";
import {
  DEFAULT_LIST_PAGE_SIZE,
  type ListPageSize,
} from "@/lib/list-pagination";

type ProjectRow = { id: string; name: string; code: string };

type UserRow = { id: string; name: string };

type MyTasksListResponse = {
  data: KanbanTask[];
  meta: { total: number; page: number; take: number; pages: number };
};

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

export function MyTasksPageClient() {
  const qc = useQueryClient();
  const { data: session } = useSession();
  const role = (session?.user as { role?: string } | undefined)?.role ?? "";
  const readOnly = isReadOnlyProjectRole(role);
  const canOpenTaskEditor = canOpenTaskFormEditor(role);
  const isAdmin = role === "admin";

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const t = window.setTimeout(
      () => setDebouncedSearch(searchInput.trim()),
      350,
    );
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const [boardView, setBoardView] = useState<"board" | "list">("board");
  const [swimlaneMode, setSwimlaneMode] = useState(false);
  const [listSortKey, setListSortKey] = useState<ListSortKey>("updatedAt");
  const [listSortDir, setListSortDir] = useState<"asc" | "desc">("desc");
  const [listStale, setListStale] = useState<StalePreset>("none");

  const [filterOpen, setFilterOpen] = useState(false);
  const [draftProjectIds, setDraftProjectIds] = useState<string[]>([]);
  const [draftDueFrom, setDraftDueFrom] = useState("");
  const [draftDueTo, setDraftDueTo] = useState("");
  const [draftAssigneeId, setDraftAssigneeId] = useState("");

  const [appliedProjectIds, setAppliedProjectIds] = useState<string[]>([]);
  const [appliedDueFrom, setAppliedDueFrom] = useState("");
  const [appliedDueTo, setAppliedDueTo] = useState("");
  const [appliedAssigneeId, setAppliedAssigneeId] = useState("");

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editTaskId, setEditTaskId] = useState<string | null>(null);
  const [editProjectId, setEditProjectId] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailTaskId, setDetailTaskId] = useState<string | null>(null);
  const [detailProjectId, setDetailProjectId] = useState<string | null>(null);

  const listFilters = useMemo(
    () => ({
      projectIds: [...appliedProjectIds].sort().join(","),
      dueFrom: appliedDueFrom,
      dueTo: appliedDueTo,
      assigneeId: isAdmin ? appliedAssigneeId : "",
      search: debouncedSearch,
    }),
    [
      appliedProjectIds,
      appliedDueFrom,
      appliedDueTo,
      appliedAssigneeId,
      debouncedSearch,
      isAdmin,
    ],
  );

  const [listPage, setListPage] = useState(1);
  const [listPageSize, setListPageSize] = useState<ListPageSize>(
    DEFAULT_LIST_PAGE_SIZE,
  );

  const boardKanbanParams = useMemo(() => {
    const params: Record<string, string> = {
      kanban: "1",
      page: "1",
      take: "2000",
    };
    if (listFilters.projectIds) params.projectIds = listFilters.projectIds;
    if (listFilters.dueFrom) params.dueFrom = listFilters.dueFrom;
    if (listFilters.dueTo) params.dueTo = listFilters.dueTo;
    if (listFilters.assigneeId) params.assigneeId = listFilters.assigneeId;
    if (listFilters.search) params.search = listFilters.search;
    return params;
  }, [listFilters]);

  const kanbanQ = useQuery({
    queryKey: ["tasks", "my", "kanban", boardKanbanParams],
    queryFn: async () => {
      const res = await api.get<MyTasksListResponse>("/api/tasks/my", {
        params: boardKanbanParams,
      });
      return res.data.data;
    },
    enabled: boardView === "board",
  });

  const listFilterKey = useMemo(
    () => ({
      ...listFilters,
      listPage,
      listPageSize,
      listSortKey,
      listSortDir,
      listStale,
    }),
    [
      listFilters,
      listPage,
      listPageSize,
      listSortKey,
      listSortDir,
      listStale,
    ],
  );

  const listQ = useQuery({
    queryKey: ["tasks", "my", "list", listFilterKey],
    queryFn: async () => {
      const params: Record<string, string> = {
        page: String(listPage),
        take: String(listPageSize),
        sortBy: listSortKey,
        sortDir: listSortDir,
      };
      if (listFilters.projectIds) params.projectIds = listFilters.projectIds;
      if (listFilters.dueFrom) params.dueFrom = listFilters.dueFrom;
      if (listFilters.dueTo) params.dueTo = listFilters.dueTo;
      if (listFilters.assigneeId) params.assigneeId = listFilters.assigneeId;
      if (listFilters.search) params.search = listFilters.search;
      if (listStale !== "none") params.stalePreset = listStale;
      const res = await api.get<MyTasksListResponse>("/api/tasks/my", {
        params,
      });
      return res.data;
    },
    enabled: boardView === "list",
  });

  useEffect(() => {
    setListPage(1);
  }, [
    listFilters.projectIds,
    listFilters.dueFrom,
    listFilters.dueTo,
    listFilters.assigneeId,
    listFilters.search,
    listSortKey,
    listSortDir,
    listStale,
    listPageSize,
    boardView,
  ]);

  useEffect(() => {
    const p = listQ.data?.meta.pages ?? 1;
    setListPage((cur) => (cur > p ? Math.max(1, p) : cur));
  }, [listQ.data?.meta?.pages]);

  const tasksPending =
    boardView === "board" ? kanbanQ.isPending : listQ.isPending;

  const boardTasks = useMemo(
    () =>
      (kanbanQ.data ?? []).map((t) => ({
        ...t,
        updatedAt: t.updatedAt ?? t.createdAt,
      })),
    [kanbanQ.data],
  );

  const listRows = useMemo(
    () =>
      (listQ.data?.data ?? []).map((t) => ({
        ...t,
        updatedAt: t.updatedAt ?? t.createdAt,
      })),
    [listQ.data],
  );

  const tasksForLookup = boardView === "board" ? boardTasks : listRows;

  function refetchTasks() {
    void (boardView === "board" ? kanbanQ.refetch() : listQ.refetch());
  }

  const projectsQ = useQuery({
    queryKey: ["projects", "list"],
    queryFn: async () => {
      const res = await api.get<ProjectRow[]>("/api/projects");
      return res.data;
    },
  });

  const usersQ = useQuery({
    queryKey: ["users", "my-tasks-filter"],
    queryFn: async () => {
      const res = await api.get<UserRow[]>("/api/users");
      return res.data;
    },
    enabled: isAdmin,
  });

  const openFilter = useCallback(() => {
    setDraftProjectIds([...appliedProjectIds]);
    setDraftDueFrom(appliedDueFrom);
    setDraftDueTo(appliedDueTo);
    setDraftAssigneeId(appliedAssigneeId);
    setFilterOpen(true);
  }, [appliedProjectIds, appliedDueFrom, appliedDueTo, appliedAssigneeId]);

  const applyFilters = useCallback(() => {
    setAppliedProjectIds([...draftProjectIds]);
    setAppliedDueFrom(draftDueFrom.trim());
    setAppliedDueTo(draftDueTo.trim());
    setAppliedAssigneeId(isAdmin ? draftAssigneeId : "");
    setFilterOpen(false);
  }, [draftProjectIds, draftDueFrom, draftDueTo, draftAssigneeId, isAdmin]);

  const clearFilters = useCallback(() => {
    setDraftProjectIds([]);
    setDraftDueFrom("");
    setDraftDueTo("");
    setDraftAssigneeId("");
    setAppliedProjectIds([]);
    setAppliedDueFrom("");
    setAppliedDueTo("");
    setAppliedAssigneeId("");
    setSearchInput("");
    setDebouncedSearch("");
  }, []);

  const filterCount =
    appliedProjectIds.length +
    (appliedDueFrom ? 1 : 0) +
    (appliedDueTo ? 1 : 0) +
    (isAdmin && appliedAssigneeId ? 1 : 0);

  const adminAssigneeSelectItems = useMemo(
    () => [
      { value: "__all__", label: "Semua user" },
      ...(usersQ.data ?? []).map((u) => ({ value: u.id, label: u.name })),
    ],
    [usersQ.data],
  );

  const chipItems = useMemo(() => {
    const items: { id: string; label: string }[] = [];
    if (appliedProjectIds.length > 0) {
      const names = appliedProjectIds
        .map(
          (id) => projectsQ.data?.find((p) => p.id === id)?.name ?? id.slice(0, 8),
        )
        .join(", ");
      items.push({
        id: "projects",
        label: `${appliedProjectIds.length} project(s): ${names}`,
      });
    }
    if (appliedDueFrom) {
      items.push({ id: "dueFrom", label: `Due from ${appliedDueFrom}` });
    }
    if (appliedDueTo) {
      items.push({ id: "dueTo", label: `Due to ${appliedDueTo}` });
    }
    if (isAdmin && appliedAssigneeId) {
      const u = usersQ.data?.find((x) => x.id === appliedAssigneeId);
      items.push({
        id: "assignee",
        label: `Assignee: ${u?.name ?? appliedAssigneeId}`,
      });
    }
    return items;
  }, [
    appliedProjectIds,
    appliedDueFrom,
    appliedDueTo,
    appliedAssigneeId,
    isAdmin,
    projectsQ.data,
    usersQ.data,
  ]);

  function removeChip(id: string) {
    if (id === "projects") setAppliedProjectIds([]);
    if (id === "dueFrom") setAppliedDueFrom("");
    if (id === "dueTo") setAppliedDueTo("");
    if (id === "assignee") setAppliedAssigneeId("");
  }

  function toggleDraftProject(pid: string) {
    setDraftProjectIds((prev) =>
      prev.includes(pid) ? prev.filter((x) => x !== pid) : [...prev, pid],
    );
  }

  const mutate = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      await api.patch(`/api/tasks/${id}`, { status });
    },
    onMutate: async ({ id, status }) => {
      await qc.cancelQueries({ queryKey: ["tasks", "my"] });

      qc.setQueriesData<MyTasksListResponse>(
        { queryKey: ["tasks", "my", "list"], exact: false },
        (old) =>
          old && typeof old === "object" && Array.isArray(old.data)
            ? {
                ...old,
                data: old.data.map((t) =>
                  t.id === id ? { ...t, status } : t,
                ),
              }
            : old,
      );

      qc.setQueriesData<KanbanTask[]>(
        { queryKey: ["tasks", "my", "kanban"], exact: false },
        (old) =>
          Array.isArray(old)
            ? old.map((t) => (t.id === id ? { ...t, status } : t))
            : old,
      );

      let projectId: string | undefined;
      const kb = qc.getQueriesData<KanbanTask[]>({
        queryKey: ["tasks", "my", "kanban"],
        exact: false,
      });
      for (const [, data] of kb) {
        const hit = data?.find((t) => t.id === id);
        if (hit?.project?.id) {
          projectId = hit.project.id;
          break;
        }
      }
      if (!projectId) {
        const rows = qc.getQueriesData<MyTasksListResponse>({
          queryKey: ["tasks", "my", "list"],
          exact: false,
        });
        for (const [, wrapped] of rows) {
          const hit = wrapped?.data.find((t) => t.id === id);
          if (hit?.project?.id) {
            projectId = hit.project.id;
            break;
          }
        }
      }

      let prevBoard: KanbanTask[] | undefined;
      if (projectId) {
        await qc.cancelQueries({ queryKey: ["tasks", projectId, "board"] });
        prevBoard = qc.getQueryData<KanbanTask[]>([
          "tasks",
          projectId,
          "board",
        ]);
        qc.setQueryData<KanbanTask[]>(
          ["tasks", projectId, "board"],
          (old) =>
            (old ?? []).map((t) => (t.id === id ? { ...t, status } : t)),
        );
      }

      return { prevBoard, projectId };
    },
    onError: (_err, _vars, ctx) => {
      void qc.invalidateQueries({ queryKey: ["tasks", "my"] });
      if (ctx?.projectId && ctx.prevBoard) {
        qc.setQueryData(
          ["tasks", ctx.projectId, "board"],
          ctx.prevBoard,
        );
      }
      toast.error("Could not update status");
    },
    onSuccess: () => {
      toast.success("Status updated");
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["tasks", "my"] });
      void qc.invalidateQueries({ queryKey: ["tasks"] });
    },
  });

  function openTaskDetail(id: string) {
    const t =
      tasksForLookup.find((x) => x.id === id) ??
      boardTasks.find((x) => x.id === id) ??
      listRows.find((x) => x.id === id);
    setDetailProjectId(t?.project?.id ?? null);
    setDetailTaskId(id);
    setDetailOpen(true);
  }

  function openEditFromDetail() {
    const id = detailTaskId;
    const pid = detailProjectId;
    setDetailOpen(false);
    if (id && pid) {
      setEditTaskId(id);
      setEditProjectId(pid);
      setEditModalOpen(true);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-zinc-900">My tasks</h2>
          <p className="text-sm text-zinc-600">
            {isAdmin
              ? "Semua task (opsional filter user & proyek). Ubah status di sini tercermin di board proyek."
              : "Task yang di-assign ke Anda di proyek yang Anda ikuti. Sinkron dengan board tiap proyek."}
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
        </div>
      </div>

      <ResourceListToolbar
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="Cari judul task…"
        filterActiveCount={filterCount}
        onOpenFilter={openFilter}
        filterLabel="Filter My tasks"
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
              Filter My tasks
            </SheetTitle>
            <SheetDescription className={filterSheetDescriptionClassName}>
              Proyek, rentang due date{isAdmin ? ", dan assignee (admin)" : ""}.
              Kosongkan proyek untuk semua proyek yang Anda ikuti
              {isAdmin ? " atau seluruh sistem (admin)" : ""}.
            </SheetDescription>
          </SheetHeader>
          <FilterSheetBody>
            <div className={filterSheetFieldClassName}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <Label className={filterSheetLabelClassName}>Proyek</Label>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() =>
                      setDraftProjectIds(
                        (projectsQ.data ?? []).map((p) => p.id),
                      )
                    }
                  >
                    Semua
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => setDraftProjectIds([])}
                  >
                    Reset
                  </Button>
                </div>
              </div>
              <div className="max-h-52 space-y-2 overflow-y-auto rounded-md border border-zinc-200 bg-white p-2">
                {(projectsQ.data ?? []).length === 0 ? (
                  <p className="text-muted-foreground text-xs">
                    Tidak ada proyek.
                  </p>
                ) : (
                  (projectsQ.data ?? []).map((p) => (
                    <label
                      key={p.id}
                      className="flex cursor-pointer items-center gap-2 text-sm"
                    >
                      <Checkbox
                        checked={draftProjectIds.includes(p.id)}
                        onCheckedChange={() => toggleDraftProject(p.id)}
                      />
                      <span className="truncate">
                        {p.name}{" "}
                        <span className="text-muted-foreground">({p.code})</span>
                      </span>
                    </label>
                  ))
                )}
              </div>
            </div>
            <div className={cn(filterSheetFieldClassName, "grid gap-3 sm:grid-cols-2")}>
              <div className="space-y-1.5">
                <Label className={filterSheetLabelClassName}>Due from</Label>
                <Input
                  type="date"
                  value={draftDueFrom}
                  onChange={(e) => setDraftDueFrom(e.target.value)}
                  className="h-9"
                />
              </div>
              <div className="space-y-1.5">
                <Label className={filterSheetLabelClassName}>Due to</Label>
                <Input
                  type="date"
                  value={draftDueTo}
                  onChange={(e) => setDraftDueTo(e.target.value)}
                  className="h-9"
                />
              </div>
            </div>
            {isAdmin ? (
              <div className={filterSheetFieldClassName}>
                <Label className={filterSheetLabelClassName}>
                  Assignee (filter)
                </Label>
                <Select
                  value={draftAssigneeId || "__all__"}
                  onValueChange={(v) =>
                    setDraftAssigneeId(v === "__all__" ? "" : (v ?? ""))
                  }
                  items={adminAssigneeSelectItems}
                >
                  <SelectTrigger className="w-full min-w-0">
                    <SelectValue placeholder="Semua user" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">Semua user</SelectItem>
                    {(usersQ.data ?? []).map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.name}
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
                Batal
              </Button>
              <Button type="button" onClick={applyFilters}>
                Terapkan
              </Button>
            </div>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {editTaskId && editProjectId && canOpenTaskEditor ? (
        <TaskFormSheet
          mode="edit"
          open={editModalOpen}
          onOpenChange={(o) => {
            setEditModalOpen(o);
            if (!o) {
              setEditTaskId(null);
              setEditProjectId(null);
            }
          }}
          projectId={editProjectId}
          taskId={editTaskId}
          onSuccess={() => refetchTasks()}
        />
      ) : null}

      {detailTaskId && detailProjectId ? (
        <TaskDetailSheet
          taskId={detailTaskId}
          projectId={detailProjectId}
          open={detailOpen}
          onOpenChange={(o) => {
            setDetailOpen(o);
            if (!o) {
              setDetailTaskId(null);
              setDetailProjectId(null);
            }
          }}
          onUpdated={() => refetchTasks()}
          presentation="trackly"
          onRequestEdit={canOpenTaskEditor ? openEditFromDetail : undefined}
        />
      ) : null}

      {tasksPending ? (
        <Skeleton className="h-[420px] w-full rounded-lg" />
      ) : boardView === "list" ? (
        (listQ.data?.meta.total ?? 0) === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-200 bg-zinc-50/60 py-16 text-center">
            <p className="text-sm font-medium text-zinc-700">
              Tidak ada task untuk filter ini
            </p>
            <p className="mt-1 max-w-sm text-xs text-zinc-500">
              Sesuaikan filter, atau buka{" "}
              <Link href="/projects" className="text-primary underline">
                Projects
              </Link>{" "}
              untuk board per proyek.
            </p>
          </div>
        ) : (
          <>
            <BoardTaskListView
              tasks={listRows}
              readOnly={readOnly}
              onOpenTask={openTaskDetail}
            />
            <ListPaginationBar
              total={listQ.data?.meta.total ?? 0}
              page={listPage}
              pageSize={listPageSize}
              onPageChange={setListPage}
              onPageSizeChange={setListPageSize}
            />
          </>
        )
      ) : boardTasks.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-200 bg-zinc-50/60 py-16 text-center">
          <p className="text-sm font-medium text-zinc-700">Belum ada task</p>
          <p className="mt-1 max-w-sm text-xs text-zinc-500">
            Jika Anda non-admin, pastikan ada penugasan di anggota task. Admin:
            coba longgarkan filter assignee / proyek.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto pb-2">
          <KanbanBoard
            tasks={boardTasks}
            readOnly={readOnly}
            swimlaneMode={swimlaneMode}
            showProjectOnCard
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
