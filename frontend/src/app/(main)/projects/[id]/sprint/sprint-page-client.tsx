"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  BarChart2,
  Kanban,
  LayoutList,
  MoveRight,
  Plus,
  TrendingDown,
  Zap,
} from "lucide-react";
import { api } from "@/lib/api/client";
import {
  FormDraftKeys,
  clearFormDraft,
  loadFormDraftEnvelope,
} from "@/lib/form-draft-storage";
import { useDebouncedFormDraftSave } from "@/lib/hooks/use-debounced-form-draft-save";
import { useSession } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { SprintPlanningBoard } from "@/components/features/sprint/SprintPlanningBoard";
import { SprintBoardTab } from "@/components/features/sprint/SprintBoardTab";
import {
  SprintBurndownChart,
  SprintVelocityChart,
} from "@/components/features/sprint/sprint-charts";
import { toast } from "sonner";
import {
  canCreateSprintInProject,
  isTaskAndPlanningReadOnlyRole,
} from "@/lib/project-detail-permissions";
import {
  canChangeTaskStatus,
  notifyTaskStatusChangeBlocked,
} from "@/lib/task-status-restrictions";

type SprintRow = {
  id: string;
  name: string;
  goal: string | null;
  startDate: string | null;
  endDate: string | null;
  status: string;
  retroNotes: string | null;
  createdAt: string;
  _count: { tasks: number };
};

type TaskRow = {
  id: string;
  taskNumber?: number;
  project?: { id: string; code: string } | null;
  title: string;
  status: string;
  priority: string;
  type: string;
  storyPoints: number | null;
  sprintId: string | null;
  assignees: { user: { id: string; name: string; image: string | null } }[];
};

function SprintRetroEditor({
  initialNotes,
  readOnly,
  isSaving,
  onSave,
}: {
  initialNotes: string;
  readOnly: boolean;
  isSaving: boolean;
  onSave: (notes: string) => void;
}) {
  const [notes, setNotes] = useState(initialNotes);
  return (
    <>
      <Textarea
        rows={5}
        placeholder="Yang berjalan baik? Perbaikan? Action items…"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        readOnly={readOnly}
      />
      {!readOnly ? (
        <Button
          type="button"
          onClick={() => onSave(notes)}
          disabled={isSaving}
        >
          Simpan catatan
        </Button>
      ) : null}
    </>
  );
}

export function SprintPageClient() {
  const { id: projectId } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const { data: session } = useSession();
  const role = (session?.user as { role?: string } | undefined)?.role ?? "developer";
  const readOnly = isTaskAndPlanningReadOnlyRole(role);
  const canCreateSprint = canCreateSprintInProject(role);

  const [tab, setTab] = useState("list");
  const [planningSprintId, setPlanningSprintId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newGoal, setNewGoal] = useState("");
  const [newStart, setNewStart] = useState("");
  const [newEnd, setNewEnd] = useState("");
  const [completeId, setCompleteId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [retroSprintId, setRetroSprintId] = useState<string | null>(null);

  useEffect(() => {
    if (!newOpen || !projectId) return;
    const env = loadFormDraftEnvelope(FormDraftKeys.sprintCreate(projectId))
      ?.payload;
    if (env && typeof env === "object") {
      const raw = env as {
        name?: string;
        goal?: string;
        start?: string;
        end?: string;
      };
      setNewName(raw.name ?? "");
      setNewGoal(raw.goal ?? "");
      setNewStart(raw.start ?? "");
      setNewEnd(raw.end ?? "");
      return;
    }
    setNewName("");
    setNewGoal("");
    setNewStart("");
    setNewEnd("");
  }, [newOpen, projectId]);

  const sprintDraftKey =
    newOpen && projectId ? FormDraftKeys.sprintCreate(projectId) : null;

  useDebouncedFormDraftSave(Boolean(sprintDraftKey), sprintDraftKey, () => {
    if (
      !newName.trim() &&
      !newGoal.trim() &&
      !newStart.trim() &&
      !newEnd.trim()
    ) {
      return undefined;
    }
    return {
      name: newName,
      goal: newGoal,
      start: newStart,
      end: newEnd,
    };
  }, [newName, newGoal, newStart, newEnd]);

  const sprintsQ = useQuery({
    queryKey: ["sprints", projectId],
    queryFn: async () => {
      const res = await api.get<SprintRow[]>("/api/sprints", {
        params: { projectId },
      });
      return res.data;
    },
  });

  const tasksQ = useQuery({
    queryKey: ["tasks", projectId, "sprint"],
    queryFn: async () => {
      const res = await api.get<{ data: TaskRow[] }>("/api/tasks", {
        params: { projectId, page: "1", take: "2000", kanban: "1" },
      });
      return res.data.data;
    },
  });

  const sprints = sprintsQ.data ?? [];
  const tasks = tasksQ.data ?? [];

  const defaultPlanningId = useMemo(() => {
    if (!sprints.length) return "";
    const active = sprints.find((s) => s.status === "ACTIVE");
    const open = sprints.filter((s) => s.status !== "COMPLETED");
    return active?.id ?? open[0]?.id ?? sprints[0].id;
  }, [sprints]);

  const effectivePlanningId = planningSprintId ?? defaultPlanningId;
  const planningSprint = sprints.find((s) => s.id === effectivePlanningId);
  const planningPool = sprints.filter((s) => s.status !== "COMPLETED");
  const planningSprintSelectItems = useMemo(
    () =>
      planningPool.map((s) => ({
        value: s.id,
        label: `${s.name} (${s.status})`,
      })),
    [planningPool],
  );
  const retroSprintSelectItems = useMemo(
    () =>
      sprints.map((s) => ({
        value: s.id,
        label: `${s.name} (${s.status})`,
      })),
    [sprints],
  );
  const activeSprint = sprints.find((s) => s.status === "ACTIVE");
  const burndownSprint = activeSprint ?? sprints.find((s) => s.status === "COMPLETED");

  const activeBoardTasks = useMemo(
    () => tasks.filter((t) => t.sprintId === activeSprint?.id),
    [tasks, activeSprint?.id],
  );

  const chartTasks = useMemo(
    () =>
      tasks.map((t) => ({
        sprintId: t.sprintId,
        storyPoints: t.storyPoints,
        status: t.status,
      })),
    [tasks],
  );

  const patchTask = useMutation({
    mutationFn: ({
      id,
      body,
    }: {
      id: string;
      body: Record<string, unknown>;
    }) => api.patch(`/api/tasks/${id}`, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["tasks", projectId] });
    },
    onError: () => toast.error("Gagal memperbarui tugas"),
  });

  const createSprint = useMutation({
    mutationFn: () =>
      api.post("/api/sprints", {
        projectId,
        name: newName.trim(),
        goal: newGoal.trim() || undefined,
        startDate: newStart || undefined,
        endDate: newEnd || undefined,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["sprints", projectId] });
      toast.success("Sprint dibuat");
      clearFormDraft(FormDraftKeys.sprintCreate(projectId));
      setNewOpen(false);
      setNewName("");
      setNewGoal("");
      setNewStart("");
      setNewEnd("");
    },
    onError: () => toast.error("Gagal membuat sprint"),
  });

  const activate = useMutation({
    mutationFn: (sprintId: string) =>
      api.post(`/api/sprints/${sprintId}/activate`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["sprints", projectId] });
      toast.success("Sprint diaktifkan");
    },
    onError: () => toast.error("Gagal mengaktifkan sprint"),
  });

  const complete = useMutation({
    mutationFn: (sprintId: string) =>
      api.post(`/api/sprints/${sprintId}/complete`, {
        unfinishedTaskAction: "backlog",
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["sprints", projectId] });
      void qc.invalidateQueries({ queryKey: ["tasks", projectId] });
      toast.success("Sprint diselesaikan");
      setCompleteId(null);
    },
    onError: () => toast.error("Gagal menyelesaikan sprint"),
  });

  const reopen = useMutation({
    mutationFn: (sprintId: string) =>
      api.patch(`/api/sprints/${sprintId}`, { status: "PLANNING" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["sprints", projectId] });
      toast.success("Sprint dibuka kembali");
    },
    onError: () => toast.error("Gagal reopen sprint"),
  });

  const removeSprint = useMutation({
    mutationFn: (sprintId: string) => api.delete(`/api/sprints/${sprintId}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["sprints", projectId] });
      toast.success("Sprint dihapus");
      setDeleteId(null);
    },
    onError: () => toast.error("Gagal menghapus sprint"),
  });

  const saveRetro = useMutation({
    mutationFn: ({ id, notes }: { id: string; notes: string }) =>
      api.patch(`/api/sprints/${id}`, { retroNotes: notes }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["sprints", projectId] });
      toast.success("Catatan retro disimpan");
    },
    onError: () => toast.error("Gagal menyimpan"),
  });

  const lastSprintId = sprints[0]?.id;
  const retroTargetId = retroSprintId ?? lastSprintId;

  function openPlanningFor(sprintId: string) {
    setPlanningSprintId(sprintId);
    setTab("planning");
  }

  if (sprintsQ.isPending || tasksQ.isPending) {
    return <Skeleton className="h-96 w-full" />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold">Sprint management</h2>
          <p className="text-sm text-zinc-600">
            {sprints.length} sprint{sprints.length !== 1 ? "s" : ""} — alur Trackly
          </p>
        </div>
        {canCreateSprint ? (
          <Button type="button" onClick={() => setNewOpen(true)}>
            <Plus className="mr-1 h-4 w-4" />
            Sprint baru
          </Button>
        ) : null}
      </div>

      {activeSprint ? (
        <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <Zap className="mt-0.5 h-5 w-5 text-emerald-700" />
            <div>
              <p className="text-xs font-semibold uppercase text-emerald-800">
                Active sprint
              </p>
              <p className="font-semibold text-emerald-950">{activeSprint.name}</p>
              <p className="text-sm text-emerald-900/80">
                {activeSprint.endDate
                  ? `Berakhir ${format(new Date(activeSprint.endDate), "d MMM yyyy")}`
                  : "Tanpa tanggal selesai"}
                {" · "}
                {
                  activeBoardTasks.filter((t) =>
                    ["done", "completed"].includes(t.status),
                  ).length
                }
                /{activeBoardTasks.length} tugas selesai
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setTab("board")}
            >
              <Kanban className="mr-1 h-4 w-4" />
              Board
            </Button>
            {!readOnly ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => setCompleteId(activeSprint.id)}
              >
                Selesaikan sprint
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList variant="line" className="flex h-auto w-full flex-wrap gap-1">
          <TabsTrigger value="list" className="gap-1">
            <LayoutList className="h-4 w-4" />
            Sprints
          </TabsTrigger>
          <TabsTrigger value="planning" className="gap-1">
            <MoveRight className="h-4 w-4" />
            Planning
          </TabsTrigger>
          <TabsTrigger value="board" className="gap-1">
            <Kanban className="h-4 w-4" />
            Sprint board
          </TabsTrigger>
          <TabsTrigger value="burndown" className="gap-1">
            <TrendingDown className="h-4 w-4" />
            Burndown
          </TabsTrigger>
          <TabsTrigger value="velocity" className="gap-1">
            <BarChart2 className="h-4 w-4" />
            Velocity
          </TabsTrigger>
        </TabsList>

        <TabsContent value="list" className="mt-4 space-y-4">
          {sprints.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center gap-3 py-12">
                <Zap className="h-10 w-10 text-zinc-400" />
                <p className="font-medium">Belum ada sprint</p>
                <p className="text-center text-sm text-zinc-600">
                  Buat sprint pertama untuk planning dan board.
                </p>
                {canCreateSprint ? (
                  <Button type="button" onClick={() => setNewOpen(true)}>
                    Buat sprint
                  </Button>
                ) : null}
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {sprints.map((s) => {
                const st = tasks.filter((t) => t.sprintId === s.id);
                const done = st.filter((t) =>
                  ["done", "completed"].includes(t.status),
                ).length;
                const pct =
                  st.length > 0 ? Math.round((done / st.length) * 100) : 0;
                const canActivate =
                  s.status === "PLANNING" && !activeSprint;
                const canComplete = s.status === "ACTIVE";
                const canReopen = s.status === "COMPLETED";
                const statusLabel =
                  s.status === "PLANNING"
                    ? "Planning"
                    : s.status === "ACTIVE"
                      ? "Active"
                      : "Completed";

                return (
                  <Card key={s.id}>
                    <CardHeader className="pb-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <Badge variant="secondary" className="mb-1">
                            {statusLabel}
                          </Badge>
                          <CardTitle className="text-base">{s.name}</CardTitle>
                          <p className="text-xs text-zinc-500">
                            {s.startDate
                              ? format(new Date(s.startDate), "d MMM yyyy")
                              : "—"}
                            {s.endDate
                              ? ` → ${format(new Date(s.endDate), "d MMM yyyy")}`
                              : ""}
                            {" · "}
                            {st.length} tugas
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {!readOnly && canActivate ? (
                            <Button
                              size="sm"
                              variant="default"
                              type="button"
                              onClick={() => activate.mutate(s.id)}
                            >
                              Start
                            </Button>
                          ) : null}
                          {!readOnly && canComplete ? (
                            <Button
                              size="sm"
                              variant="destructive"
                              type="button"
                              onClick={() => setCompleteId(s.id)}
                            >
                              Complete
                            </Button>
                          ) : null}
                          {!readOnly && canReopen ? (
                            <Button
                              size="sm"
                              variant="outline"
                              type="button"
                              onClick={() => reopen.mutate(s.id)}
                            >
                              Reopen
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            variant="ghost"
                            type="button"
                            onClick={() => openPlanningFor(s.id)}
                          >
                            Planning
                          </Button>
                          {!readOnly ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              type="button"
                              onClick={() => setDeleteId(s.id)}
                            >
                              Hapus
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-2">
                      {s.goal ? (
                        <p className="text-sm text-zinc-700">&ldquo;{s.goal}&rdquo;</p>
                      ) : null}
                      <div className="h-2 overflow-hidden rounded-full bg-zinc-100">
                        <div
                          className="h-full bg-emerald-500 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <p className="text-xs text-zinc-500">{pct}% selesai</p>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="planning" className="mt-4">
          {planningPool.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-zinc-600">
                Tidak ada sprint planning/active. Buat sprint dari tab Sprints.
              </CardContent>
            </Card>
          ) : planningSprint ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <Label className="shrink-0">Planning sprint</Label>
                <Select
                  value={effectivePlanningId}
                  onValueChange={(v) => setPlanningSprintId(v ? v : null)}
                  items={planningSprintSelectItems}
                >
                  <SelectTrigger className="w-[280px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {planningSprintSelectItems.map((s) => (
                      <SelectItem key={s.value} value={s.value}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <span className="text-sm text-zinc-600">
                  {
                    tasks.filter((t) => t.sprintId === effectivePlanningId)
                      .length
                  }{" "}
                  tugas ·{" "}
                  {tasks
                    .filter((t) => t.sprintId === effectivePlanningId)
                    .reduce((a, t) => a + (t.storyPoints ?? 0), 0)}{" "}
                  SP
                </span>
              </div>
              <SprintPlanningBoard
                planningSprintId={effectivePlanningId}
                planningSprintName={planningSprint.name}
                tasks={tasks}
                readOnly={readOnly}
                onAssignToSprint={(taskId, sid) => {
                  patchTask.mutate(
                    { id: taskId, body: { sprintId: sid } },
                    {
                      onSuccess: () => toast.success("Tugas masuk sprint"),
                    },
                  );
                }}
                onRemoveFromSprint={(taskId) => {
                  patchTask.mutate(
                    { id: taskId, body: { sprintId: null } },
                    {
                      onSuccess: () => toast.success("Tugas dikembalikan ke backlog"),
                    },
                  );
                }}
              />
            </div>
          ) : null}
        </TabsContent>

        <TabsContent value="board" className="mt-4">
          {!activeSprint ? (
            <Card>
              <CardContent className="py-12 text-center">
                <Kanban className="mx-auto mb-2 h-10 w-10 text-zinc-400" />
                <p className="font-medium">Tidak ada sprint aktif</p>
                <p className="text-sm text-zinc-600">
                  Aktifkan sprint dari tab Sprints untuk membuka board.
                </p>
              </CardContent>
            </Card>
          ) : (
            <SprintBoardTab
              activeSprintName={activeSprint.name}
              endDate={activeSprint.endDate}
              tasks={activeBoardTasks}
              readOnly={readOnly}
              onMove={(taskId, newStatus) => {
                const currentStatus = activeBoardTasks.find(
                  (t) => t.id === taskId,
                )?.status;
                if (
                  currentStatus &&
                  !canChangeTaskStatus(role, currentStatus, newStatus)
                ) {
                  notifyTaskStatusChangeBlocked(
                    role,
                    currentStatus,
                    newStatus,
                  );
                  return;
                }
                patchTask.mutate(
                  { id: taskId, body: { status: newStatus } },
                  { onSuccess: () => toast.success("Status diperbarui") },
                );
              }}
            />
          )}
        </TabsContent>

        <TabsContent value="burndown" className="mt-4">
          {!burndownSprint ? (
            <p className="text-sm text-zinc-600">Belum ada data sprint.</p>
          ) : (
            <SprintBurndownChart
              sprint={{
                id: burndownSprint.id,
                name: burndownSprint.name,
                status: burndownSprint.status,
                startDate: burndownSprint.startDate,
                endDate: burndownSprint.endDate,
              }}
              tasks={chartTasks}
            />
          )}
        </TabsContent>

        <TabsContent value="velocity" className="mt-4 space-y-6">
          <SprintVelocityChart
            sprints={sprints.map((s) => ({
              id: s.id,
              name: s.name,
              status: s.status,
              startDate: s.startDate,
              endDate: s.endDate,
            }))}
            tasks={chartTasks}
          />
          {sprints.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Retrospective</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-2">
                  <Label>Sprint</Label>
                  <Select
                    value={retroTargetId ?? ""}
                    onValueChange={(v) => {
                      setRetroSprintId(v ?? null);
                    }}
                    items={retroSprintSelectItems}
                  >
                    <SelectTrigger className="max-w-md">
                      <SelectValue placeholder="Pilih sprint" />
                    </SelectTrigger>
                    <SelectContent>
                      {retroSprintSelectItems.map((s) => (
                        <SelectItem key={s.value} value={s.value}>
                          {s.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {retroTargetId ? (
                  <SprintRetroEditor
                    key={retroTargetId}
                    initialNotes={
                      sprints.find((x) => x.id === retroTargetId)?.retroNotes ??
                      ""
                    }
                    readOnly={readOnly}
                    isSaving={saveRetro.isPending}
                    onSave={(notes) =>
                      saveRetro.mutate({ id: retroTargetId, notes })
                    }
                  />
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </TabsContent>
      </Tabs>

      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Sprint baru</DialogTitle>
            <DialogDescription>Nama wajib; tanggal opsional.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 py-2">
            <div className="space-y-2">
              <Label htmlFor="sp-name">Nama</Label>
              <Input
                id="sp-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sp-goal">Goal</Label>
              <Input
                id="sp-goal"
                value={newGoal}
                onChange={(e) => setNewGoal(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-2">
                <Label htmlFor="sp-start">Mulai</Label>
                <Input
                  id="sp-start"
                  type="date"
                  value={newStart}
                  onChange={(e) => setNewStart(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="sp-end">Selesai</Label>
                <Input
                  id="sp-end"
                  type="date"
                  value={newEnd}
                  onChange={(e) => setNewEnd(e.target.value)}
                />
              </div>
            </div>
          </div>
          <DialogFooter showCloseButton={false}>
            <Button type="button" variant="outline" onClick={() => setNewOpen(false)}>
              Batal
            </Button>
            <Button
              type="button"
              disabled={!newName.trim() || createSprint.isPending}
              onClick={() => createSprint.mutate()}
            >
              Buat
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={!!completeId}
        onOpenChange={(o) => !o && setCompleteId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Selesaikan sprint?</AlertDialogTitle>
            <AlertDialogDescription>
              Tugas yang belum selesai akan dikembalikan ke backlog (tanpa sprint).
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => completeId && complete.mutate(completeId)}
            >
              Selesaikan
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!deleteId}
        onOpenChange={(o) => !o && setDeleteId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus sprint?</AlertDialogTitle>
            <AlertDialogDescription>
              Tindakan ini tidak bisa dibatalkan. Pastikan tidak ada ketergantungan.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deleteId && removeSprint.mutate(deleteId)}
            >
              Hapus
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
