"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  useParams,
  usePathname,
  useRouter,
  useSearchParams,
} from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import { useSession } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { ActiveFilterChips } from "@/components/features/crud/active-filter-chips";
import { ResourceListToolbar } from "@/components/features/crud/resource-list-toolbar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TaskFormSheet } from "@/components/features/tasks/TaskFormSheet";
import { TaskDetailSheet } from "@/components/features/tasks/TaskDetailSheet";
import {
  TaskTable,
  type BacklogTaskRow,
  type TaskSortKey,
} from "@/components/features/tasks/TaskTable";
import { ListPaginationBar } from "@/components/ui/list-pagination-bar";
import { toast } from "sonner";
import {
  canCreateInProjectContext,
  canRunFullTaskListOpsInProject,
} from "@/lib/project-detail-permissions";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  coerceListPageSize,
  DEFAULT_LIST_PAGE_SIZE,
  LIST_PAGE_SIZES,
  type ListPageSize,
} from "@/lib/list-pagination";
import { cmpOptionalStringDir } from "@/lib/column-sort";
import { statusToBoardColumn } from "@/components/features/board/board-constants";

type ListMetaOffset = {
  mode: "offset";
  total: number;
  page: number;
  take: number;
  pages: number;
};

type ListMetaCursor = {
  mode: "cursor";
  total: number;
  take: number;
  nextCursor: string | null;
  hasMore: boolean;
};

type ListResponse = {
  data: BacklogTaskRow[];
  meta: ListMetaOffset | ListMetaCursor;
};

type SprintRow = { id: string; name: string; status: string };

const BACKLOG_FILTER_STATUS_ITEMS = [
  { value: "__backlog_view__", label: "Backlog + To Do (default)" },
  { value: "__all__", label: "Semua status" },
  { value: "backlog", label: "Backlog saja" },
  { value: "todo", label: "To Do saja" },
];
const BACKLOG_FILTER_PRIORITY_ITEMS = [
  { value: "__all__", label: "All priorities" },
  { value: "low", label: "low" },
  { value: "medium", label: "medium" },
  { value: "high", label: "high" },
  { value: "critical", label: "critical" },
];
const BACKLOG_PAGINATION_MODE_ITEMS = [
  { value: "offset", label: "Offset + column sort" },
  { value: "cursor", label: "Cursor (newest first)" },
];
const BULK_STATUS_ITEMS = [
  { value: "__noop__", label: "Set status…" },
  { value: "backlog", label: "Backlog" },
  { value: "todo", label: "To Do" },
  { value: "in_progress", label: "In Progress" },
  { value: "awaiting_approval", label: "Awaiting Approval" },
  { value: "on_check", label: "On Check" },
  { value: "need_revision", label: "Need Revision" },
  { value: "completed", label: "Completed" },
  { value: "on_hold", label: "On Hold" },
  { value: "cancelled", label: "Cancelled" },
];
const BULK_PRIORITY_ITEMS = [
  { value: "__noop__", label: "Set prioritas…" },
  { value: "low", label: "low" },
  { value: "medium", label: "medium" },
  { value: "high", label: "high" },
];

export default function BacklogPage() {
  const { id: projectId } = useParams<{ id: string }>();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const qc = useQueryClient();
  const { data: session } = useSession();
  const role = (session?.user as { role?: string } | undefined)?.role ?? "";
  const canCreateTask = canCreateInProjectContext(role);
  const canMutateTasksFully = canRunFullTaskListOpsInProject(role);
  const canExportTasks = canMutateTasksFully;

  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState<TaskSortKey>("title");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [paginationMode, setPaginationMode] = useState<"offset" | "cursor">(
    "offset",
  );
  const [cursorNav, setCursorNav] = useState<{
    history: (string | null)[];
    current: string | null;
  }>({ history: [], current: null });

  // Default: show only backlog + todo tasks (pre-work phase)
  const [statusF, setStatusF] = useState("__backlog_view__");
  const [priorityF, setPriorityF] = useState("");
  const [search, setSearch] = useState("");
  const [groupByEpic, setGroupByEpic] = useState(false);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetMode, setSheetMode] = useState<"create" | "edit">("create");
  const [editTaskId, setEditTaskId] = useState<string | undefined>();
  const [followUpReferenceTaskIds, setFollowUpReferenceTaskIds] = useState<
    string[]
  >([]);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailTaskId, setDetailTaskId] = useState<string | null>(null);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkStatus, setBulkStatus] = useState("");
  const [bulkPriority, setBulkPriority] = useState("");
  const [bulkSprintId, setBulkSprintId] = useState<string>("");
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const [pageSize, setPageSize] = useState<ListPageSize>(
    DEFAULT_LIST_PAGE_SIZE,
  );

  const [filterOpen, setFilterOpen] = useState(false);
  const [draftStatus, setDraftStatus] = useState("__backlog_view__");
  const [draftPriority, setDraftPriority] = useState("");
  const [draftPaginationMode, setDraftPaginationMode] = useState<
    "offset" | "cursor"
  >("offset");
  const [draftGroupEpic, setDraftGroupEpic] = useState(false);

  function resetPagination() {
    setPage(1);
    setCursorNav({ history: [], current: null });
  }

  useEffect(() => {
    resetPagination();
  }, [pageSize]);

  useEffect(() => {
    const taskIdFromUrl = searchParams.get("taskId")?.trim();
    if (!taskIdFromUrl) return;

    setDetailTaskId(taskIdFromUrl);
    setDetailOpen(true);

    const params = new URLSearchParams(searchParams.toString());
    params.delete("taskId");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [searchParams, router, pathname]);

  const isClientSort = sortBy === "epic" || sortBy === "assignee";
  const apiSortBy = isClientSort ? "taskNumber" : sortBy;
  const apiSortDir = isClientSort ? "asc" : sortDir;

  const q = useQuery({
    queryKey: [
      "tasks",
      projectId,
      paginationMode,
      pageSize,
      paginationMode === "offset" ? page : cursorNav.current,
      paginationMode === "offset" ? apiSortBy : "cursor",
      paginationMode === "offset" ? apiSortDir : "cursor",
      statusF,
      priorityF,
      search,
    ],
    queryFn: async () => {
      const statusParams =
        statusF === "__backlog_view__"
          ? { backlogTodoBand: "1" }
          : statusF && statusF !== "__all__"
            ? { status: statusF }
            : {};
      const base = {
        projectId,
        take: String(pageSize),
        ...statusParams,
        ...(priorityF ? { priority: priorityF } : {}),
        ...(search.trim() ? { search: search.trim() } : {}),
      };
      if (paginationMode === "cursor") {
        const res = await api.get<ListResponse>("/api/tasks", {
          params: {
            ...base,
            ...(cursorNav.current
              ? { cursor: cursorNav.current }
              : {}),
          },
        });
        return res.data;
      }
      const res = await api.get<ListResponse>("/api/tasks", {
        params: {
          ...base,
          page: String(page),
          sortBy: apiSortBy,
          sortDir: apiSortDir,
        },
      });
      return res.data;
    },
    refetchInterval: 60_000,
  });

  const sprintsQ = useQuery({
    queryKey: ["sprints", projectId],
    queryFn: async () => {
      const res = await api.get<SprintRow[]>("/api/sprints", {
        params: { projectId },
      });
      return res.data;
    },
  });

  const bulkSprintSelectItems = useMemo(
    () => [
      { value: "__pick__", label: "Pilih sprint…" },
      { value: "__clear__", label: "Kosongkan sprint" },
      ...(sprintsQ.data ?? []).map((s) => ({
        value: s.id,
        label: `${s.name} (${s.status})`,
      })),
    ],
    [sprintsQ.data],
  );

  const rowsRaw = q.data?.data ?? [];
  /** Default backlog view: hanya backlog + to do — filter client-side agar konsisten jika ada data menyimpang */
  const rows = useMemo(() => {
    let r = rowsRaw;
    if (statusF === "__backlog_view__") {
      r = r.filter((row) => {
        const col = statusToBoardColumn(row.status);
        return col === "backlog" || col === "todo";
      });
    }
    if (paginationMode !== "offset" || !isClientSort) return r;
    if (sortBy === "epic") {
      return [...r].sort((a, b) =>
        cmpOptionalStringDir(a.epic?.title, b.epic?.title, sortDir),
      );
    }
    if (sortBy === "assignee") {
      const key = (t: BacklogTaskRow) =>
        (t.assignees ?? []).map((x) => x.user.name).join(", ");
      return [...r].sort((a, b) =>
        cmpOptionalStringDir(key(a), key(b), sortDir),
      );
    }
    return r;
  }, [rowsRaw, statusF, paginationMode, isClientSort, sortBy, sortDir]);

  const meta = q.data?.meta;

  const pageIds = useMemo(() => new Set(rows.map((r) => r.id)), [rows]);
  const allPageSelected =
    rows.length > 0 && rows.every((r) => selected.has(r.id));

  function toggleOne(id: string, on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function toggleAllPage(on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of pageIds) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  function openCreate() {
    setSheetMode("create");
    setEditTaskId(undefined);
    setSheetOpen(true);
  }

  function openEdit(taskId: string) {
    setSheetMode("edit");
    setEditTaskId(taskId);
    setSheetOpen(true);
  }

  function openDetail(taskId: string) {
    setDetailTaskId(taskId);
    setDetailOpen(true);
  }

  const openFilterSheet = useCallback(() => {
    setDraftStatus(statusF);
    setDraftPriority(priorityF);
    setDraftPaginationMode(paginationMode);
    setDraftGroupEpic(groupByEpic);
    setFilterOpen(true);
  }, [statusF, priorityF, paginationMode, groupByEpic]);

  const applyFilterSheet = useCallback(() => {
    setStatusF(draftStatus);
    setPriorityF(draftPriority);
    setPaginationMode(draftPaginationMode);
    setGroupByEpic(draftGroupEpic);
    resetPagination();
    setFilterOpen(false);
  }, [draftStatus, draftPriority, draftPaginationMode, draftGroupEpic]);

  const clearBacklogFilters = useCallback(() => {
    setDraftStatus("");
    setDraftPriority("");
    setDraftPaginationMode("offset");
    setDraftGroupEpic(false);
    setStatusF("");
    setPriorityF("");
    setPaginationMode("offset");
    setGroupByEpic(false);
    setSearch("");
    resetPagination();
  }, []);

  const backlogFilterCount =
    (statusF ? 1 : 0) +
    (priorityF ? 1 : 0) +
    (paginationMode === "cursor" ? 1 : 0) +
    (groupByEpic ? 1 : 0);

  const backlogChips = useMemo(() => {
    const items: { id: string; label: string }[] = [];
    if (statusF) items.push({ id: "status", label: `Status: ${statusF}` });
    if (priorityF)
      items.push({ id: "priority", label: `Priority: ${priorityF}` });
    if (paginationMode === "cursor") {
      items.push({
        id: "paging",
        label: "Paging: cursor (newest first)",
      });
    }
    if (groupByEpic) items.push({ id: "epic", label: "Group by epic" });
    return items;
  }, [statusF, priorityF, paginationMode, groupByEpic]);

  function openFollowUpTask(referenceTaskId: string) {
    setFollowUpReferenceTaskIds([referenceTaskId]);
    setSheetMode("create");
    setEditTaskId(undefined);
    setSheetOpen(true);
  }

  function removeBacklogChip(id: string) {
    if (id === "status") {
      setStatusF("");
      resetPagination();
    }
    if (id === "priority") {
      setPriorityF("");
      resetPagination();
    }
    if (id === "paging") {
      setPaginationMode("offset");
      resetPagination();
    }
    if (id === "epic") setGroupByEpic(false);
  }

  function handleSort(key: TaskSortKey) {
    if (paginationMode === "cursor") {
      toast.message("Urutkan kolom hanya untuk mode halaman (offset).");
      return;
    }
    if (sortBy === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(key);
      setSortDir("asc");
    }
    resetPagination();
  }

  const bulkMut = useMutation({
    mutationFn: async (body: {
      ids: string[];
      status?: string;
      priority?: string;
      sprintId?: string | null;
      action?: "delete";
    }) => {
      await api.post("/api/tasks/bulk-update", body);
    },
    onSuccess: () => {
      setSelected(new Set());
      setBulkStatus("");
      setBulkPriority("");
      setBulkSprintId("");
      void qc.invalidateQueries({ queryKey: ["tasks", projectId] });
      toast.success("Bulk update berhasil");
    },
    onError: () => toast.error("Bulk update gagal"),
  });

  const selectedIds = [...selected];
  const hasSelection = selectedIds.length > 0;

  async function exportCsv() {
    try {
      const res = await api.get<Blob>(`/api/tasks/export/csv`, {
        params: { projectId },
        responseType: "blob",
      });
      const blob = res.data;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `tasks-${projectId}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("CSV diunduh");
    } catch {
      toast.error("Gagal mengunduh CSV");
    }
  }

  function goCursorNext() {
    const m = q.data?.meta;
    if (!m || m.mode !== "cursor" || !m.hasMore || !m.nextCursor) return;
    setCursorNav((s) => ({
      history: [...s.history, s.current],
      current: m.nextCursor,
    }));
  }

  function goCursorBack() {
    setCursorNav((s) => {
      if (s.history.length === 0) return s;
      const history = s.history.slice(0, -1);
      const current = s.history[s.history.length - 1];
      return { history, current };
    });
  }

  if (q.isPending) {
    return <Skeleton className="h-64 w-full" />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-zinc-900">Backlog</h2>
          <p className="text-sm text-zinc-500">
            Prioritize work, filter by status and priority, export for reporting.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canExportTasks ? (
            <Button type="button" variant="outline" onClick={() => exportCsv()}>
              Export CSV
            </Button>
          ) : null}
          {canCreateTask ? (
            <Button type="button" onClick={openCreate}>
              New task
            </Button>
          ) : null}
        </div>
      </div>

      <ResourceListToolbar
        searchValue={search}
        onSearchChange={(v) => {
          setSearch(v);
          resetPagination();
        }}
        searchPlaceholder="Search tasks…"
        filterActiveCount={backlogFilterCount}
        onOpenFilter={openFilterSheet}
        filterLabel="Backlog filters"
      />

      <ActiveFilterChips items={backlogChips} onRemove={removeBacklogChip} />

      <Sheet open={filterOpen} onOpenChange={setFilterOpen}>
        <SheetContent side="right" className={filterSheetContentClassName}>
          <SheetHeader className={filterSheetHeaderClassName}>
            <SheetTitle className={filterSheetTitleClassName}>
              Filter backlog
            </SheetTitle>
            <SheetDescription className={filterSheetDescriptionClassName}>
              Saring daftar task sebelum diterapkan ke tabel.
            </SheetDescription>
          </SheetHeader>
          <FilterSheetBody>
            <div className={filterSheetFieldClassName}>
              <Label className={filterSheetLabelClassName}>Status</Label>
              <Select
                value={draftStatus || "__all__"}
                onValueChange={(v) =>
                  setDraftStatus(v === "__all__" ? "" : (v ?? ""))
                }
                items={BACKLOG_FILTER_STATUS_ITEMS}
              >
                <SelectTrigger className="w-full min-w-0">
                  <SelectValue placeholder="All" />
                </SelectTrigger>
                <SelectContent>
                  {BACKLOG_FILTER_STATUS_ITEMS.map((it) => (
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
                items={BACKLOG_FILTER_PRIORITY_ITEMS}
              >
                <SelectTrigger className="w-full min-w-0">
                  <SelectValue placeholder="All" />
                </SelectTrigger>
                <SelectContent>
                  {BACKLOG_FILTER_PRIORITY_ITEMS.map((it) => (
                    <SelectItem key={it.value} value={it.value}>
                      {it.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className={filterSheetFieldClassName}>
              <Label className={filterSheetLabelClassName}>Pagination</Label>
              <Select
                value={draftPaginationMode}
                onValueChange={(v) =>
                  setDraftPaginationMode((v ?? "offset") as "offset" | "cursor")
                }
                items={BACKLOG_PAGINATION_MODE_ITEMS}
              >
                <SelectTrigger className="w-full min-w-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BACKLOG_PAGINATION_MODE_ITEMS.map((it) => (
                    <SelectItem key={it.value} value={it.value}>
                      {it.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-3 rounded-lg border border-zinc-100 bg-zinc-50/80 px-3 py-3">
              <input
                id="bf-epic"
                type="checkbox"
                className="size-4 shrink-0 rounded border-zinc-300"
                checked={draftGroupEpic}
                onChange={(e) => setDraftGroupEpic(e.target.checked)}
              />
              <Label
                htmlFor="bf-epic"
                className="text-sm font-normal leading-snug text-zinc-700"
              >
                Kelompokkan menurut epic
              </Label>
            </div>
          </FilterSheetBody>
          <SheetFooter
            className={cn(
              filterSheetFooterClassName,
              "flex-col sm:flex-row sm:justify-between",
            )}
          >
            <Button type="button" variant="ghost" onClick={clearBacklogFilters}>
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
              <Button type="button" onClick={applyFilterSheet}>
                Apply
              </Button>
            </div>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <p className="text-xs text-zinc-500">
        Daftar diperbarui otomatis setiap 60 detik.{" "}
        {meta && meta.mode === "offset" ? (
          <>
            Total {meta.total} tugas — halaman {meta.page}/{meta.pages}
            ({meta.take} per halaman).
          </>
        ) : null}
        {meta && meta.mode === "cursor" ? (
          <>
            Total {meta.total} tugas ({meta.take} per batch) — cursor: urutan{" "}
            <code className="rounded bg-zinc-100 px-1">createdAt ↓</code>
            {meta.hasMore ? " — masih ada halaman berikutnya" : ""}
          </>
        ) : null}
      </p>

      <TaskFormSheet
        open={sheetOpen && (sheetMode === "create" || canMutateTasksFully)}
        onOpenChange={(open) => {
          setSheetOpen(open);
          if (!open) {
            setEditTaskId(undefined);
            setFollowUpReferenceTaskIds([]);
          }
        }}
        projectId={projectId}
        mode={sheetMode}
        taskId={editTaskId}
        initialReferenceTaskIds={followUpReferenceTaskIds}
        onSuccess={() => void q.refetch()}
      />

      <TaskDetailSheet
        taskId={detailTaskId}
        projectId={projectId}
        open={detailOpen}
        onOpenChange={(o) => {
          setDetailOpen(o);
          if (!o) setDetailTaskId(null);
        }}
        onUpdated={() => void q.refetch()}
        onRequestCreateFollowUp={
          canCreateTask ? openFollowUpTask : undefined
        }
      />

      {hasSelection && canMutateTasksFully ? (
        <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-2 rounded-lg border border-zinc-200 bg-white p-3 shadow-md">
          <span className="text-sm font-medium">
            {selectedIds.length} dipilih
          </span>
          <Select
            value={bulkStatus || "__noop__"}
            onValueChange={(v) => setBulkStatus(v ?? "")}
            items={BULK_STATUS_ITEMS}
          >
            <SelectTrigger className="w-[140px]">
              <SelectValue placeholder="Set status" />
            </SelectTrigger>
            <SelectContent>
              {BULK_STATUS_ITEMS.map((it) => (
                <SelectItem
                  key={it.value}
                  value={it.value}
                  disabled={it.value === "__noop__"}
                >
                  {it.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={bulkPriority || "__noop__"}
            onValueChange={(v) => setBulkPriority(v ?? "")}
            items={BULK_PRIORITY_ITEMS}
          >
            <SelectTrigger className="w-[140px]">
              <SelectValue placeholder="Set prioritas" />
            </SelectTrigger>
            <SelectContent>
              {BULK_PRIORITY_ITEMS.map((it) => (
                <SelectItem
                  key={it.value}
                  value={it.value}
                  disabled={it.value === "__noop__"}
                >
                  {it.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={bulkSprintId || "__pick__"}
            onValueChange={(v) =>
              setBulkSprintId(!v || v === "__pick__" ? "" : v)
            }
            items={bulkSprintSelectItems}
          >
            <SelectTrigger className="w-[180px]">
              <SelectValue placeholder="Sprint" />
            </SelectTrigger>
            <SelectContent>
              {bulkSprintSelectItems.map((it) => (
                <SelectItem
                  key={it.value}
                  value={it.value}
                  disabled={it.value === "__pick__"}
                >
                  {it.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            size="sm"
            disabled={bulkMut.isPending || !bulkStatus}
            onClick={() =>
              bulkMut.mutate({ ids: selectedIds, status: bulkStatus })
            }
          >
            Terapkan status
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={bulkMut.isPending || !bulkPriority}
            onClick={() =>
              bulkMut.mutate({ ids: selectedIds, priority: bulkPriority })
            }
          >
            Terapkan prioritas
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={
              bulkMut.isPending ||
              !bulkSprintId ||
              bulkSprintId === "__pick__"
            }
            onClick={() =>
              bulkMut.mutate({
                ids: selectedIds,
                sprintId: bulkSprintId === "__clear__" ? null : bulkSprintId,
              })
            }
          >
            Terapkan sprint
          </Button>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            onClick={() => setConfirmDeleteOpen(true)}
          >
            Hapus
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setSelected(new Set())}
          >
            Batal pilih
          </Button>
        </div>
      ) : null}

      <AlertDialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus tugas terpilih?</AlertDialogTitle>
            <AlertDialogDescription>
              Tindakan ini tidak bisa dibatalkan. {selectedIds.length} tugas akan
              dihapus.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-600/90"
              onClick={() => {
                bulkMut.mutate(
                  { ids: selectedIds, action: "delete" },
                  {
                    onSettled: () => setConfirmDeleteOpen(false),
                  },
                );
              }}
            >
              Hapus
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {paginationMode === "cursor" ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-2 text-sm">
          <Label className="text-zinc-600">Baris per batch</Label>
          <Select
            value={String(pageSize)}
            onValueChange={(v) =>
              setPageSize(coerceListPageSize(v, DEFAULT_LIST_PAGE_SIZE))
            }
          >
            <SelectTrigger className="h-9 w-[5rem]" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LIST_PAGE_SIZES.map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {n}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}

      <TaskTable
        rows={rows}
        canEdit={canMutateTasksFully}
        selected={selected}
        onToggle={toggleOne}
        onToggleAllPage={toggleAllPage}
        allPageSelected={allPageSelected}
        sortBy={sortBy}
        sortDir={sortDir}
        onSort={handleSort}
        groupByEpic={groupByEpic}
        onOpenDetail={openDetail}
        onOpenEdit={openEdit}
      />

      {meta && meta.mode === "offset" ? (
        <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
          <ListPaginationBar
            total={meta.total}
            page={page}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={(n) => {
              setPageSize(n);
              resetPagination();
            }}
            disabled={q.isFetching}
          />
        </div>
      ) : null}

      {meta && meta.mode === "cursor" ? (
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={cursorNav.history.length === 0}
            onClick={() => goCursorBack()}
          >
            Sebelumnya
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!meta.hasMore}
            onClick={() => goCursorNext()}
          >
            Berikutnya
          </Button>
        </div>
      ) : null}
    </div>
  );
}
