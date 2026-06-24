"use client";

import { useState } from "react";
import { Plus, MoreVertical, Pencil, Trash2, ToggleLeft } from "lucide-react";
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
import {
  useFiscalYears,
  useCreateFiscalYear,
  useUpdateFiscalYear,
  useSetFiscalYearStatus,
  useDeleteFiscalYear,
} from "@/lib/gov-budget-hooks";
import type { FiscalYear } from "@/lib/gov-budget-types";
import {
  FISCAL_YEAR_STATUSES,
  FISCAL_YEAR_STATUS_LABELS,
} from "@/lib/gov-budget-types";
import { cn } from "@/lib/utils";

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

function StatusBadge({ status }: { status: string }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "text-xs font-medium",
        status === "open" && "border-emerald-300 bg-emerald-50 text-emerald-700",
        status === "closed" && "border-zinc-300 bg-zinc-100 text-zinc-600",
        status === "draft" && "border-blue-300 bg-blue-50 text-blue-700",
      )}
    >
      {FISCAL_YEAR_STATUS_LABELS[status as keyof typeof FISCAL_YEAR_STATUS_LABELS] ?? status}
    </Badge>
  );
}

type FormState = {
  year: string;
  status: string;
  startDate: string;
  endDate: string;
};

const EMPTY_FORM: FormState = {
  year: String(new Date().getFullYear()),
  status: "draft",
  startDate: "",
  endDate: "",
};

export function FiscalYearPageClient() {
  const { data: fiscalYears = [], isLoading } = useFiscalYears();
  const createMut = useCreateFiscalYear();
  const updateMut = useUpdateFiscalYear();
  const setStatusMut = useSetFiscalYearStatus();
  const deleteMut = useDeleteFiscalYear();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<FiscalYear | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);

  const [statusDialogTarget, setStatusDialogTarget] =
    useState<FiscalYear | null>(null);
  const [newStatus, setNewStatus] = useState("open");

  const [deleteTarget, setDeleteTarget] = useState<FiscalYear | null>(null);

  function openCreate() {
    setEditTarget(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  }

  function openEdit(fy: FiscalYear) {
    setEditTarget(fy);
    setForm({
      year: String(fy.year),
      status: fy.status,
      startDate: fy.startDate?.slice(0, 10) ?? "",
      endDate: fy.endDate?.slice(0, 10) ?? "",
    });
    setDialogOpen(true);
  }

  function setField<K extends keyof FormState>(k: K, v: FormState[K]) {
    setForm((prev) => ({ ...prev, [k]: v }));
  }

  async function handleSave() {
    const year = parseInt(form.year, 10);
    if (!year || !form.startDate || !form.endDate) {
      toast.error("Tahun, tanggal mulai, dan tanggal akhir wajib diisi.");
      return;
    }
    try {
      if (editTarget) {
        await updateMut.mutateAsync({
          id: editTarget.id,
          year,
          startDate: form.startDate,
          endDate: form.endDate,
        });
        toast.success("Tahun anggaran diperbarui.");
      } else {
        await createMut.mutateAsync({
          year,
          status: form.status,
          startDate: form.startDate,
          endDate: form.endDate,
        });
        toast.success("Tahun anggaran dibuat.");
      }
      setDialogOpen(false);
    } catch {
      toast.error("Gagal menyimpan tahun anggaran.");
    }
  }

  async function handleSetStatus() {
    if (!statusDialogTarget) return;
    try {
      await setStatusMut.mutateAsync({
        id: statusDialogTarget.id,
        status: newStatus,
      });
      toast.success("Status diperbarui.");
      setStatusDialogTarget(null);
    } catch {
      toast.error("Gagal memperbarui status.");
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    try {
      await deleteMut.mutateAsync(deleteTarget.id);
      toast.success("Tahun anggaran dihapus.");
      setDeleteTarget(null);
    } catch {
      toast.error("Gagal menghapus. Pastikan tidak ada pagu terkait.");
    }
  }

  const isSaving = createMut.isPending || updateMut.isPending;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Tahun Anggaran
          </h1>
          <p className="text-muted-foreground text-sm">
            Kelola tahun fiskal dan statusnya (draft / aktif / ditutup).
          </p>
        </div>
        <Button type="button" onClick={openCreate}>
          <Plus className="mr-1 size-4" />
          Tambah tahun anggaran
        </Button>
      </div>

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tahun</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Mulai</TableHead>
              <TableHead>Selesai</TableHead>
              <TableHead className="text-right"># Pagu</TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading
              ? Array.from({ length: 3 }).map((_, i) => (
                  <TableRow key={i}>
                    {Array.from({ length: 6 }).map((__, j) => (
                      <TableCell key={j}>
                        <Skeleton className="h-4 w-full" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              : fiscalYears.length === 0
                ? (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="text-muted-foreground text-sm"
                    >
                      Belum ada tahun anggaran.
                    </TableCell>
                  </TableRow>
                )
                : fiscalYears.map((fy) => (
                    <TableRow key={fy.id}>
                      <TableCell className="font-semibold tabular-nums">
                        {fy.year}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={fy.status} />
                      </TableCell>
                      <TableCell className="text-sm">
                        {fmtDate(fy.startDate)}
                      </TableCell>
                      <TableCell className="text-sm">
                        {fmtDate(fy.endDate)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-sm">
                        {fy._count?.appropriations ?? 0}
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
                            <DropdownMenuContent
                              align="end"
                              className="w-44"
                            >
                              <DropdownMenuItem onClick={() => openEdit(fy)}>
                                <Pencil className="mr-2 size-3.5" />
                                Edit
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => {
                                  setStatusDialogTarget(fy);
                                  setNewStatus(fy.status);
                                }}
                              >
                                <ToggleLeft className="mr-2 size-3.5" />
                                Ubah status
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                onClick={() => setDeleteTarget(fy)}
                                disabled={
                                  (fy._count?.appropriations ?? 0) > 0
                                }
                              >
                                <Trash2 className="mr-2 size-3.5" />
                                Hapus
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
          </TableBody>
        </Table>
      </div>

      {/* Create / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editTarget ? "Edit Tahun Anggaran" : "Tambah Tahun Anggaran"}
            </DialogTitle>
            <DialogDescription>
              {editTarget
                ? `Ubah data tahun anggaran ${editTarget.year}.`
                : "Buat tahun fiskal baru."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Tahun</Label>
                <Input
                  type="number"
                  min={2000}
                  max={2099}
                  value={form.year}
                  onChange={(e) => setField("year", e.target.value)}
                  placeholder="2026"
                />
              </div>
              {!editTarget && (
                <div className="space-y-2">
                  <Label>Status awal</Label>
                  <Select
                    value={form.status}
                    onValueChange={(v) => v && setField("status", v)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {FISCAL_YEAR_STATUSES.map((s) => (
                        <SelectItem key={s} value={s}>
                          {FISCAL_YEAR_STATUS_LABELS[s]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Tanggal mulai</Label>
                <Input
                  type="date"
                  value={form.startDate}
                  onChange={(e) => setField("startDate", e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label>Tanggal selesai</Label>
                <Input
                  type="date"
                  value={form.endDate}
                  onChange={(e) => setField("endDate", e.target.value)}
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              Batal
            </Button>
            <Button disabled={isSaving} onClick={handleSave}>
              Simpan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Set Status Dialog */}
      <Dialog
        open={!!statusDialogTarget}
        onOpenChange={(open) => !open && setStatusDialogTarget(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Ubah Status</DialogTitle>
            <DialogDescription>
              Tahun anggaran {statusDialogTarget?.year}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Status baru</Label>
            <Select
              value={newStatus}
              onValueChange={(v) => v && setNewStatus(v)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FISCAL_YEAR_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {FISCAL_YEAR_STATUS_LABELS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setStatusDialogTarget(null)}
            >
              Batal
            </Button>
            <Button
              disabled={setStatusMut.isPending}
              onClick={handleSetStatus}
            >
              Simpan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirm Dialog */}
      <Dialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Hapus Tahun Anggaran</DialogTitle>
            <DialogDescription>
              Yakin ingin menghapus tahun anggaran{" "}
              <strong>{deleteTarget?.year}</strong>? Tindakan ini tidak dapat
              dibatalkan.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeleteTarget(null)}
            >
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
    </div>
  );
}
