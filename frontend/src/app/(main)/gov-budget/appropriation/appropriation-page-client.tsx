"use client";

import { useState } from "react";
import {
  Plus,
  MoreVertical,
  Pencil,
  Trash2,
  FileText,
  CheckCircle,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { ListPaginationBar } from "@/components/ui/list-pagination-bar";
import { FormattedNumberInput } from "@/components/ui/formatted-number-input";
import {
  useFiscalYears,
  useOrgUnits,
  usePrograms,
  useGovernmentBudgets,
  useCreateGovernmentBudget,
  useUpdateGovernmentBudget,
  useDeleteGovernmentBudget,
  useAmendments,
  useCreateAmendment,
  useApproveAmendment,
  useRejectAmendment,
} from "@/lib/gov-budget-hooks";
import type {
  GovernmentBudget,
  BudgetAmendment,
  GovProgram,
} from "@/lib/gov-budget-types";
import {
  ECONOMIC_CATEGORIES,
  COFOG_FUNCTIONS,
  AMENDMENT_STATUS_LABELS,
} from "@/lib/gov-budget-types";
import { DEFAULT_LIST_PAGE_SIZE } from "@/lib/list-pagination";
import { useSession } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

// ─── Formatters ───────────────────────────────────────────────────────────────

function fmtMoney(v: unknown) {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? 0));
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(n) ? n : 0);
}

function fmtDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "—";
  }
}

function AbsorptionBadge({ pct }: { pct: number }) {
  const color =
    pct >= 80
      ? "border-emerald-300 bg-emerald-50 text-emerald-700"
      : pct >= 50
        ? "border-yellow-300 bg-yellow-50 text-yellow-700"
        : "border-red-300 bg-red-50 text-red-700";
  return (
    <Badge variant="outline" className={cn("tabular-nums text-xs", color)}>
      {pct.toFixed(1)}%
    </Badge>
  );
}

function AmendmentStatusBadge({ status }: { status: string }) {
  const color =
    status === "approved"
      ? "border-emerald-300 bg-emerald-50 text-emerald-700"
      : status === "rejected"
        ? "border-red-300 bg-red-50 text-red-700"
        : "border-blue-300 bg-blue-50 text-blue-700";
  return (
    <Badge variant="outline" className={cn("text-xs", color)}>
      {AMENDMENT_STATUS_LABELS[status as keyof typeof AMENDMENT_STATUS_LABELS] ??
        status}
    </Badge>
  );
}

// ─── Amendment Sheet ───────────────────────────────────────────────────────────

function AmendmentSheet({
  budget,
  isAdmin,
  onClose,
}: {
  budget: GovernmentBudget | null;
  isAdmin: boolean;
  onClose: () => void;
}) {
  const { data: amendments = [], isLoading } = useAmendments(
    budget?.id ?? undefined,
  );
  const createMut = useCreateAmendment();
  const approveMut = useApproveAmendment();
  const rejectMut = useRejectAmendment();

  const [amount, setAmount] = useState(0);
  const [justification, setJustification] = useState("");
  const [referenceDoc, setReferenceDoc] = useState("");

  async function handleCreate() {
    if (!budget || !justification.trim() || amount === 0) {
      toast.error("Jumlah dan justifikasi wajib diisi.");
      return;
    }
    try {
      await createMut.mutateAsync({
        govBudgetId: budget.id,
        amount,
        justification: justification.trim(),
        referenceDoc: referenceDoc.trim() || null,
      });
      toast.success("Amandemen diajukan.");
      setAmount(0);
      setJustification("");
      setReferenceDoc("");
    } catch {
      toast.error("Gagal mengajukan amandemen.");
    }
  }

  async function handleApprove(amendment: BudgetAmendment) {
    if (!budget) return;
    try {
      await approveMut.mutateAsync({
        govBudgetId: budget.id,
        amendmentId: amendment.id,
      });
      toast.success("Amandemen disetujui.");
    } catch {
      toast.error("Gagal menyetujui amandemen.");
    }
  }

  async function handleReject(amendment: BudgetAmendment) {
    if (!budget) return;
    try {
      await rejectMut.mutateAsync({
        govBudgetId: budget.id,
        amendmentId: amendment.id,
      });
      toast.success("Amandemen ditolak.");
    } catch {
      toast.error("Gagal menolak amandemen.");
    }
  }

  return (
    <Sheet open={!!budget} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        className="flex w-[min(96vw,480px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-none"
        side="right"
      >
        <SheetHeader className="border-b px-5 py-4">
          <SheetTitle>Amandemen Pagu</SheetTitle>
          <SheetDescription>
            {budget?.orgUnit?.name} · {budget?.program?.code}
          </SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
          {/* Create form */}
          <div className="rounded-md border p-4 space-y-3">
            <p className="text-sm font-medium">Ajukan amandemen baru</p>
            <div className="space-y-2">
              <Label className="text-xs">Jumlah amandemen</Label>
              <FormattedNumberInput
                value={amount}
                onValueChange={setAmount}
                placeholder="0"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Justifikasi</Label>
              <Textarea
                rows={2}
                value={justification}
                onChange={(e) => setJustification(e.target.value)}
                placeholder="Alasan perubahan pagu..."
              />
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Dokumen referensi (opsional)</Label>
              <Input
                value={referenceDoc}
                onChange={(e) => setReferenceDoc(e.target.value)}
                placeholder="Nomor surat / URL dokumen"
              />
            </div>
            <Button
              size="sm"
              className="w-full"
              disabled={createMut.isPending}
              onClick={handleCreate}
            >
              Ajukan amandemen
            </Button>
          </div>

          {/* List */}
          <div className="space-y-2">
            <p className="text-sm font-medium text-muted-foreground">
              Riwayat amandemen
            </p>
            {isLoading ? (
              <div className="space-y-2">
                {Array.from({ length: 2 }).map((_, i) => (
                  <Skeleton key={i} className="h-16 w-full rounded-md" />
                ))}
              </div>
            ) : amendments.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Belum ada amandemen.
              </p>
            ) : (
              amendments.map((am) => (
                <div
                  key={am.id}
                  className="rounded-md border bg-card p-3 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <p className="text-sm font-semibold tabular-nums">
                        {fmtMoney(am.amount)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {fmtDate(am.createdAt)} ·{" "}
                        {am.createdBy?.name ?? "—"}
                      </p>
                    </div>
                    <AmendmentStatusBadge status={am.status} />
                  </div>
                  <p className="text-sm">{am.justification}</p>
                  {am.referenceDoc && (
                    <p className="text-xs text-muted-foreground">
                      Ref: {am.referenceDoc}
                    </p>
                  )}
                  {isAdmin && am.status === "pending" && (
                    <div className="flex gap-2 pt-1">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs text-emerald-700 border-emerald-300 hover:bg-emerald-50"
                        disabled={approveMut.isPending}
                        onClick={() => handleApprove(am)}
                      >
                        <CheckCircle className="mr-1 size-3" />
                        Setuju
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs text-red-700 border-red-300 hover:bg-red-50"
                        disabled={rejectMut.isPending}
                        onClick={() => handleReject(am)}
                      >
                        <XCircle className="mr-1 size-3" />
                        Tolak
                      </Button>
                    </div>
                  )}
                  {am.reviewNote && (
                    <p className="text-xs text-muted-foreground">
                      Catatan: {am.reviewNote}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ─── Create / Edit Dialog ─────────────────────────────────────────────────────

type CreateFormState = {
  fiscalYearId: string;
  orgUnitId: string;
  programId: string;
  subProgramId: string;
  functionalCode: string;
  economicCategory: string;
  initialAppropriation: number;
};

const EMPTY_CREATE: CreateFormState = {
  fiscalYearId: "",
  orgUnitId: "",
  programId: "",
  subProgramId: "",
  functionalCode: "",
  economicCategory: "",
  initialAppropriation: 0,
};

function AppropriationDialog({
  open,
  editTarget,
  onClose,
  onSaved,
}: {
  open: boolean;
  editTarget: GovernmentBudget | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { data: fiscalYears = [] } = useFiscalYears();
  const { data: orgUnits = [] } = useOrgUnits();
  const { data: programs = [] } = usePrograms();
  const createMut = useCreateGovernmentBudget();
  const updateMut = useUpdateGovernmentBudget();

  const [form, setForm] = useState<CreateFormState>(
    editTarget
      ? {
          fiscalYearId: editTarget.fiscalYearId,
          orgUnitId: editTarget.orgUnitId,
          programId: editTarget.programId,
          subProgramId: editTarget.subProgramId ?? "",
          functionalCode: editTarget.functionalCode,
          economicCategory: editTarget.economicCategory,
          initialAppropriation: editTarget.initialAppropriation,
        }
      : EMPTY_CREATE,
  );

  function setField<K extends keyof CreateFormState>(
    k: K,
    v: CreateFormState[K],
  ) {
    setForm((prev) => ({ ...prev, [k]: v }));
  }

  const selectedProgram = programs.find((p) => p.id === form.programId);
  const subPrograms = selectedProgram?.subPrograms ?? [];

  async function handleSave() {
    if (
      !form.fiscalYearId ||
      !form.orgUnitId ||
      !form.programId ||
      !form.functionalCode ||
      !form.economicCategory
    ) {
      toast.error("Semua field wajib diisi.");
      return;
    }
    try {
      if (editTarget) {
        await updateMut.mutateAsync({
          id: editTarget.id,
          functionalCode: form.functionalCode,
          economicCategory: form.economicCategory,
          initialAppropriation: form.initialAppropriation,
        });
        toast.success("Pagu diperbarui.");
      } else {
        await createMut.mutateAsync({
          fiscalYearId: form.fiscalYearId,
          orgUnitId: form.orgUnitId,
          programId: form.programId,
          subProgramId: form.subProgramId || null,
          functionalCode: form.functionalCode,
          economicCategory: form.economicCategory,
          initialAppropriation: form.initialAppropriation,
        });
        toast.success("Pagu dibuat.");
      }
      onSaved();
    } catch {
      toast.error("Gagal menyimpan pagu.");
    }
  }

  const isSaving = createMut.isPending || updateMut.isPending;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {editTarget ? "Edit Pagu Anggaran" : "Tambah Pagu Anggaran"}
          </DialogTitle>
          <DialogDescription>
            Isi seluruh detail pagu anggaran.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
          {!editTarget && (
            <>
              <div className="space-y-2">
                <Label>Tahun anggaran</Label>
                <Select
                  value={form.fiscalYearId}
                  onValueChange={(v) => v && setField("fiscalYearId", v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Pilih tahun anggaran" />
                  </SelectTrigger>
                  <SelectContent>
                    {fiscalYears.map((fy) => (
                      <SelectItem key={fy.id} value={fy.id}>
                        {fy.year} —{" "}
                        {fy.status === "open"
                          ? "Aktif"
                          : fy.status === "closed"
                            ? "Ditutup"
                            : "Draft"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Unit kerja</Label>
                <Select
                  value={form.orgUnitId}
                  onValueChange={(v) => v && setField("orgUnitId", v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Pilih unit kerja" />
                  </SelectTrigger>
                  <SelectContent>
                    {orgUnits.map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.code} · {u.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label>Program</Label>
                  <Select
                    value={form.programId}
                    onValueChange={(v) => {
                      if (v) {
                        setField("programId", v);
                        setField("subProgramId", "");
                      }
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Pilih program" />
                    </SelectTrigger>
                    <SelectContent>
                      {programs.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.code} · {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Sub-program (opsional)</Label>
                  <Select
                    value={form.subProgramId}
                    onValueChange={(v) => v && setField("subProgramId", v)}
                    disabled={subPrograms.length === 0}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="—" />
                    </SelectTrigger>
                    <SelectContent>
                      {subPrograms.map((sp) => (
                        <SelectItem key={sp.id} value={sp.id}>
                          {sp.code} · {sp.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Fungsi (COFOG)</Label>
              <Select
                value={form.functionalCode}
                onValueChange={(v) => v && setField("functionalCode", v)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Pilih fungsi" />
                </SelectTrigger>
                <SelectContent>
                  {COFOG_FUNCTIONS.map((f) => (
                    <SelectItem key={f.code} value={f.code}>
                      {f.code} · {f.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Kategori ekonomi</Label>
              <Select
                value={form.economicCategory}
                onValueChange={(v) => v && setField("economicCategory", v)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Pilih kategori" />
                </SelectTrigger>
                <SelectContent>
                  {ECONOMIC_CATEGORIES.map((c) => (
                    <SelectItem key={c.code} value={c.code}>
                      {c.code} · {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label>Pagu awal (Rp)</Label>
            <FormattedNumberInput
              value={form.initialAppropriation}
              onValueChange={(v) => setField("initialAppropriation", v)}
              placeholder="0"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button disabled={isSaving} onClick={handleSave}>
            Simpan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Main Page ─────────────────────────────────────────────────────────────────

export function AppropriationPageClient() {
  const { data: session } = useSession();
  const isAdmin =
    (session?.user as { role?: string } | undefined)?.role === "admin";

  const { data: fiscalYears = [] } = useFiscalYears();
  const { data: orgUnits = [] } = useOrgUnits();

  // Default active fiscal year
  const activeFY = fiscalYears.find((fy) => fy.status === "open");

  const [filters, setFilters] = useState<{
    fiscalYearId: string;
    orgUnitId: string;
    economicCategory: string;
    page: number;
  }>({
    fiscalYearId: "",
    orgUnitId: "",
    economicCategory: "",
    page: 1,
  });

  // Set default fiscal year once loaded
  const effectiveFiscalYearId =
    filters.fiscalYearId || activeFY?.id || "";

  const { data: budgetData, isLoading } = useGovernmentBudgets({
    fiscalYearId: effectiveFiscalYearId,
    orgUnitId: filters.orgUnitId || undefined,
    economicCategory: filters.economicCategory || undefined,
    page: filters.page,
    take: DEFAULT_LIST_PAGE_SIZE,
  });

  const deleteMut = useDeleteGovernmentBudget();

  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<GovernmentBudget | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GovernmentBudget | null>(
    null,
  );
  const [amendmentTarget, setAmendmentTarget] =
    useState<GovernmentBudget | null>(null);

  function setFilter<K extends keyof typeof filters>(
    k: K,
    v: (typeof filters)[K],
  ) {
    setFilters((prev) => ({ ...prev, [k]: v, page: 1 }));
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    try {
      await deleteMut.mutateAsync(deleteTarget.id);
      toast.success("Pagu dihapus.");
      setDeleteTarget(null);
    } catch {
      toast.error("Gagal menghapus pagu.");
    }
  }

  const budgets = budgetData?.items ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Pagu Anggaran
          </h1>
          <p className="text-muted-foreground text-sm">
            Daftar pagu anggaran per unit kerja, program, dan kategori.
          </p>
        </div>
        <Button type="button" onClick={() => setCreateOpen(true)}>
          <Plus className="mr-1 size-4" />
          Tambah pagu
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <div className="w-44">
          <Select
            value={effectiveFiscalYearId}
            onValueChange={(v) => v && setFilter("fiscalYearId", v)}
          >
            <SelectTrigger>
              <SelectValue placeholder="Tahun anggaran" />
            </SelectTrigger>
            <SelectContent>
              {fiscalYears.map((fy) => (
                <SelectItem key={fy.id} value={fy.id}>
                  {fy.year}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-52">
          <Select
            value={filters.orgUnitId || "all"}
            onValueChange={(v) => setFilter("orgUnitId", v === "all" ? "" : v)}
          >
            <SelectTrigger>
              <SelectValue placeholder="Semua unit kerja" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Semua unit kerja</SelectItem>
              {orgUnits.map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {u.code} · {u.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-48">
          <Select
            value={filters.economicCategory || "all"}
            onValueChange={(v) =>
              setFilter("economicCategory", v === "all" ? "" : v)
            }
          >
            <SelectTrigger>
              <SelectValue placeholder="Kategori ekonomi" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Semua kategori</SelectItem>
              {ECONOMIC_CATEGORIES.map((c) => (
                <SelectItem key={c.code} value={c.code}>
                  {c.code} · {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Unit Kerja</TableHead>
              <TableHead>Program</TableHead>
              <TableHead>Fungsi</TableHead>
              <TableHead>Kategori</TableHead>
              <TableHead className="text-right">Pagu Awal</TableHead>
              <TableHead className="text-right">Amandemen</TableHead>
              <TableHead className="text-right">Pagu Final</TableHead>
              <TableHead className="text-right">Realisasi</TableHead>
              <TableHead className="text-right">Sisa</TableHead>
              <TableHead className="text-right">Serapan</TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading
              ? Array.from({ length: 4 }).map((_, i) => (
                  <TableRow key={i}>
                    {Array.from({ length: 11 }).map((__, j) => (
                      <TableCell key={j}>
                        <Skeleton className="h-4 w-full" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              : !effectiveFiscalYearId
                ? (
                  <TableRow>
                    <TableCell
                      colSpan={11}
                      className="text-muted-foreground text-sm"
                    >
                      Pilih tahun anggaran untuk melihat data.
                    </TableCell>
                  </TableRow>
                )
                : budgets.length === 0
                  ? (
                    <TableRow>
                      <TableCell
                        colSpan={11}
                        className="text-muted-foreground text-sm"
                      >
                        Belum ada data pagu.
                      </TableCell>
                    </TableRow>
                  )
                  : budgets.map((b) => {
                      const cofog = COFOG_FUNCTIONS.find(
                        (f) => f.code === b.functionalCode,
                      );
                      const econ = ECONOMIC_CATEGORIES.find(
                        (c) => c.code === b.economicCategory,
                      );
                      return (
                        <TableRow key={b.id}>
                          <TableCell>
                            <div className="text-sm font-medium">
                              {b.orgUnit?.name ?? "—"}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {b.orgUnit?.code}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="text-sm">
                              {b.program?.code} · {b.program?.name}
                            </div>
                            {b.subProgram && (
                              <div className="text-xs text-muted-foreground">
                                {b.subProgram.code} · {b.subProgram.name}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {cofog
                              ? `${cofog.code} · ${cofog.label}`
                              : b.functionalCode}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {econ
                              ? `${econ.code} · ${econ.label}`
                              : b.economicCategory}
                          </TableCell>
                          <TableCell className="text-right text-sm tabular-nums">
                            {fmtMoney(b.initialAppropriation)}
                          </TableCell>
                          <TableCell className="text-right text-sm tabular-nums">
                            {fmtMoney(b.totalAmendments)}
                          </TableCell>
                          <TableCell className="text-right text-sm tabular-nums font-medium">
                            {fmtMoney(b.finalAppropriation)}
                          </TableCell>
                          <TableCell className="text-right text-sm tabular-nums">
                            {fmtMoney(b.realization)}
                          </TableCell>
                          <TableCell className="text-right text-sm tabular-nums">
                            {fmtMoney(b.remaining)}
                          </TableCell>
                          <TableCell className="text-right">
                            <AbsorptionBadge pct={b.absorptionPct} />
                          </TableCell>
                          <TableCell>
                            <div className="flex justify-end">
                              <DropdownMenu>
                                <DropdownMenuTrigger
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                  aria-label="Aksi"
                                >
                                  <MoreVertical className="size-4" />
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-44">
                                  <DropdownMenuItem
                                    onClick={() => setAmendmentTarget(b)}
                                  >
                                    <FileText className="mr-2 size-3.5" />
                                    Amandemen
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    onClick={() => setEditTarget(b)}
                                  >
                                    <Pencil className="mr-2 size-3.5" />
                                    Edit
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    className="text-destructive focus:text-destructive"
                                    onClick={() => setDeleteTarget(b)}
                                  >
                                    <Trash2 className="mr-2 size-3.5" />
                                    Hapus
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
          </TableBody>
        </Table>
      </div>

      {budgetData?.meta ? (
        <ListPaginationBar
          page={budgetData.meta.page}
          total={budgetData.meta.total}
          pageSize={DEFAULT_LIST_PAGE_SIZE}
          onPageChange={(p) => setFilters((prev) => ({ ...prev, page: p }))}
          onPageSizeChange={() => {}}
        />
      ) : null}

      {/* Create / Edit dialog */}
      <AppropriationDialog
        open={createOpen || !!editTarget}
        editTarget={editTarget}
        onClose={() => {
          setCreateOpen(false);
          setEditTarget(null);
        }}
        onSaved={() => {
          setCreateOpen(false);
          setEditTarget(null);
        }}
      />

      {/* Delete dialog */}
      <Dialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Hapus Pagu</DialogTitle>
            <DialogDescription>
              Yakin ingin menghapus pagu ini? Tindakan tidak dapat dibatalkan.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Batal
            </Button>
            <Button
              variant="destructive"
              disabled={deleteMut.isPending}
              onClick={handleDelete}
            >
              Hapus
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Amendment side sheet */}
      <AmendmentSheet
        budget={amendmentTarget}
        isAdmin={isAdmin}
        onClose={() => setAmendmentTarget(null)}
      />
    </div>
  );
}
