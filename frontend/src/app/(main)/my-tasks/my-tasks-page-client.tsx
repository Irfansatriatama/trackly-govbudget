"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, LayoutGrid, List, Rows } from "lucide-react";
import { api } from "@/lib/api/client";
import { useSession } from "@/lib/auth-client";
import { ActiveFilterChips } from "@/components/features/crud/active-filter-chips";
import { ResourceListToolbar } from "@/components/features/crud/resource-list-toolbar";
import {
  KanbanBoard,
  type KanbanTask,
} from "@/components/features/board/KanbanBoard";
import { useMyTasksBoardKanbanInfinite } from "@/components/features/board/use-kanban-board-infinite";
import { BoardTaskListView } from "@/components/features/board/BoardTaskListView";
import { TaskDetailSheet } from "@/components/features/tasks/TaskDetailSheet";
import {
  isParkingLotBoardStatus,
  ParkingLotReasonModal,
} from "@/components/features/tasks/ParkingLotReasonModal";
import { TaskFormSheet } from "@/components/features/tasks/TaskFormSheet";
import { type ListSortKey, type StalePreset } from "@/components/features/board/board-task-utils";
import { Button } from "@/components/ui/button";
import { ListPaginationBar } from "@/components/ui/list-pagination-bar";
import { Checkbox } from "@/components/ui/checkbox";
import {
  FilterSheetBody,
  filterDialogContentClassName,
  filterDialogFooterClassName,
  filterDialogHeaderClassName,
  filterSheetDescriptionClassName,
  filterSheetFieldClassName,
  filterSheetLabelClassName,
  filterSheetTitleClassName,
} from "@/components/ui/filter-sheet";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import {
  canOpenTaskFormEditor,
  isMyTasksBoardReadOnlyRole,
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
  const role = String(
    (session?.user as { role?: string } | undefined)?.role ?? "",
  )
    .trim()
    .toLowerCase();
  const readOnly = isMyTasksBoardReadOnlyRole(role);
  const canOpenTaskEditor = canOpenTaskFormEditor(role);
  const isAdmin = role === "admin";

  /** Deskripsi memakai role dari session; di SSR session kosong sehingga must defer untuk hindari hydration mismatch. */
  const [subtitleReady, setSubtitleReady] = useState(false);
  useEffect(() => {
    setSubtitleReady(true);
  }, []);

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
  const [pendingParkingMove, setPendingParkingMove] = useState<{
    taskId: string;
    status: string;
  } | null>(null);

  const [assigneePickerOpen, setAssigneePickerOpen] = useState(false);
  const [assigneePickerQuery, setAssigneePickerQuery] = useState("");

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

  const myBoardKanbanBaseParams = useMemo(() => {
    const params: Record<string, string> = {};
    if (listFilters.projectIds) params.projectIds = listFilters.projectIds;
    if (listFilters.dueFrom) params.dueFrom = listFilters.dueFrom;
    if (listFilters.dueTo) params.dueTo = listFilters.dueTo;
    if (listFilters.assigneeId) params.assigneeId = listFilters.assigneeId;
    if (listFilters.search) params.search = listFilters.search;
    return params;
  }, [listFilters]);

  const myKanbanBoard = useMyTasksBoardKanbanInfinite({
    baseParams: myBoardKanbanBaseParams,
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
    boardView === "board" ? myKanbanBoard.isInitialLoading : listQ.isPending;

  const boardTasks = useMemo(() => myKanbanBoard.tasks, [myKanbanBoard.tasks]);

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
    if (boardView === "board") {
      void qc.invalidateQueries({
        queryKey: ["tasks", "my", "kanban-col"],
        exact: false,
      });
    } else {
      void listQ.refetch();
    }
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

  useEffect(() => {
    if (!filterOpen) {
      setAssigneePickerOpen(false);
      setAssigneePickerQuery("");
    }
  }, [filterOpen]);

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
    setAssigneePickerOpen(false);
    setAssigneePickerQuery("");
  }, []);

  const filterCount =
    appliedProjectIds.length +
    (appliedDueFrom ? 1 : 0) +
    (appliedDueTo ? 1 : 0) +
    (isAdmin && appliedAssigneeId ? 1 : 0);

  const draftAssigneeLabel = useMemo(() => {
    if (!draftAssigneeId) return "Semua user";
    const u = usersQ.data?.find((x) => x.id === draftAssigneeId);
    return u?.name ?? (draftAssigneeId.length > 10 ? `${draftAssigneeId.slice(0, 8)}…` : draftAssigneeId);
  }, [draftAssigneeId, usersQ.data]);

  const filteredAssigneePickerRows = useMemo(() => {
    const all = usersQ.data ?? [];
    const q = assigneePickerQuery.trim().toLowerCase();
    if (!q) return all;
    return all.filter((u) => u.name.toLowerCase().includes(q));
  }, [usersQ.data, assigneePickerQuery]);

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
    mutationFn: async ({
      id,
      status,
      reason,
    }: {
      id: string;
      status: string;
      reason?: string;
    }) => {
      await api.patch(`/api/tasks/${id}`, {
        status,
        ...(reason ? { reason } : {}),
      });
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
    },
    onError: (err: unknown) => {
      void qc.invalidateQueries({ queryKey: ["tasks", "my"] });
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? "Could not update status";
      toast.error(msg);
    },
    onSuccess: () => {
      toast.success("Status updated");
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["tasks", "my"] });
      void qc.invalidateQueries({ queryKey: ["tasks"] });
    },
  });

  function requestBoardStatusChange(taskId: string, newStatus: string) {
    if (isParkingLotBoardStatus(newStatus)) {
      setPendingParkingMove({ taskId, status: newStatus });
      return;
    }
    mutate.mutate({ id: taskId, status: newStatus });
  }

  function confirmParkingLotMove(reason: string) {
    if (!pendingParkingMove) return;
    mutate.mutate(
      {
        id: pendingParkingMove.taskId,
        status: pendingParkingMove.status,
        reason,
      },
      { onSettled: () => setPendingParkingMove(null) },
    );
  }

  function taskRowByBoardKey(
    key: string,
    lists: typeof tasksForLookup,
  ): (typeof tasksForLookup)[0] | undefined {
    return lists.find(
      (x) => x.id === key || (x.shareToken != null && x.shareToken === key),
    );
  }

  function openTaskDetail(boardKey: string) {
    const t =
      taskRowByBoardKey(boardKey, tasksForLookup) ??
      taskRowByBoardKey(boardKey, boardTasks) ??
      taskRowByBoardKey(boardKey, listRows);
    setDetailProjectId(t?.project?.id ?? null);
    setDetailTaskId(boardKey);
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
          <div className="text-sm text-zinc-600">
            {!subtitleReady ? (
              <Skeleton className="mt-0.5 h-4 w-[min(100%,28rem)]" />
            ) : isAdmin ? (
              "Semua task (opsional filter user & proyek). Ubah status di sini tercermin di board proyek."
            ) : (
              "Task yang di-assign ke Anda di proyek yang Anda ikuti. Sinkron dengan board tiap proyek."
            )}
          </div>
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

      <Dialog open={filterOpen} onOpenChange={setFilterOpen}>
        <DialogContent className={filterDialogContentClassName}>
          <DialogHeader className={filterDialogHeaderClassName}>
            <DialogTitle className={filterSheetTitleClassName}>
              Filter My tasks
            </DialogTitle>
            <DialogDescription className={filterSheetDescriptionClassName}>
              Proyek, rentang due date{isAdmin ? ", dan assignee (admin)" : ""}.
              Kosongkan proyek untuk semua proyek yang Anda ikuti
              {isAdmin ? " atau seluruh sistem (admin)" : ""}.
            </DialogDescription>
          </DialogHeader>
          <FilterSheetBody className="px-6 py-5">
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
              <div className="max-h-[min(16rem,calc(90dvh-20rem))] space-y-2 overflow-y-auto rounded-md border border-zinc-200 bg-zinc-50/40 p-2 sm:max-h-60">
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
                <Popover
                  open={assigneePickerOpen}
                  onOpenChange={(open) => {
                    setAssigneePickerOpen(open);
                    if (!open) setAssigneePickerQuery("");
                  }}
                >
                  <PopoverTrigger
                    type="button"
                    render={
                      <Button
                        type="button"
                        variant="outline"
                        className="h-9 w-full min-w-0 justify-between gap-2 font-normal"
                        disabled={usersQ.isPending}
                      />
                    }
                  >
                    <span
                      className={cn(
                        "truncate text-left text-sm",
                        usersQ.isPending || usersQ.isError
                          ? "text-muted-foreground"
                          : "text-foreground",
                      )}
                    >
                      {usersQ.isPending
                        ? "Memuat…"
                        : usersQ.isError
                          ? "Gagal memuat user"
                          : draftAssigneeLabel}
                    </span>
                    <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
                  </PopoverTrigger>
                  <PopoverContent
                    align="start"
                    className="z-[200] w-[min(100vw-2rem,22rem)] border-zinc-200 p-0 shadow-lg ring-zinc-200/60"
                    sideOffset={4}
                  >
                    <div className="border-b border-zinc-100 p-2">
                      <Input
                        type="search"
                        value={assigneePickerQuery}
                        onChange={(e) =>
                          setAssigneePickerQuery(e.target.value)
                        }
                        placeholder="Cari nama…"
                        className="h-8 text-xs"
                        autoComplete="off"
                        autoFocus
                      />
                    </div>
                    <div
                      className="max-h-56 overflow-y-auto p-1"
                      role="listbox"
                      aria-label="Pilih assignee"
                    >
                      {usersQ.isError ? (
                        <p className="text-destructive px-2 py-3 text-center text-xs">
                          Gagal memuat daftar user.
                        </p>
                      ) : (usersQ.data?.length ?? 0) === 0 ? (
                        <p className="text-muted-foreground px-2 py-3 text-center text-xs">
                          Tidak ada user.
                        </p>
                      ) : filteredAssigneePickerRows.length === 0 ? (
                        <p className="text-muted-foreground px-2 py-3 text-center text-xs">
                          Tidak ada yang cocok.
                        </p>
                      ) : (
                        <ul className="space-y-0.5">
                          <li>
                            <button
                              type="button"
                              role="option"
                              aria-selected={draftAssigneeId === ""}
                              className={cn(
                                "hover:bg-muted/80 flex w-full rounded px-2 py-2 text-left text-sm",
                                draftAssigneeId === "" &&
                                  "bg-muted/70 font-medium text-foreground",
                              )}
                              onClick={() => {
                                setDraftAssigneeId("");
                                setAssigneePickerOpen(false);
                              }}
                            >
                              Semua user
                            </button>
                          </li>
                          {filteredAssigneePickerRows.map((u) => (
                            <li key={u.id}>
                              <button
                                type="button"
                                role="option"
                                aria-selected={draftAssigneeId === u.id}
                                className={cn(
                                  "hover:bg-muted/80 flex w-full rounded px-2 py-2 text-left text-sm",
                                  draftAssigneeId === u.id &&
                                    "bg-muted/70 font-medium text-foreground",
                                )}
                                onClick={() => {
                                  setDraftAssigneeId(u.id);
                                  setAssigneePickerOpen(false);
                                }}
                              >
                                <span className="min-w-0 flex-1 truncate">
                                  {u.name}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
            ) : null}
          </FilterSheetBody>
          <div
            className={cn(
              filterDialogFooterClassName,
              "flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between",
            )}
          >
            <Button type="button" variant="ghost" onClick={clearFilters}>
              Clear all
            </Button>
            <div className="flex flex-wrap justify-end gap-2">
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
          </div>
        </DialogContent>
      </Dialog>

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

      {detailTaskId ? (
        <TaskDetailSheet
          taskId={detailTaskId}
          projectId={detailProjectId ?? ""}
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

      <ParkingLotReasonModal
        open={pendingParkingMove != null}
        targetStatus={
          pendingParkingMove &&
          isParkingLotBoardStatus(pendingParkingMove.status)
            ? pendingParkingMove.status
            : null
        }
        onConfirm={confirmParkingLotMove}
        onCancel={() => {
          if (!mutate.isPending) setPendingParkingMove(null);
        }}
        isPending={mutate.isPending}
      />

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
            columnTotals={myKanbanBoard.columnTotals}
            columnInfinite={myKanbanBoard.columnInfinite}
            onMove={(taskId, newStatus) =>
              requestBoardStatusChange(taskId, newStatus)
            }
          />
        </div>
      )}
    </div>
  );
}
