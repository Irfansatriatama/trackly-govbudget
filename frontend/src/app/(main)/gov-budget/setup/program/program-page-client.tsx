"use client";

import { useState } from "react";
import {
  Plus,
  MoreVertical,
  Pencil,
  Trash2,
  ChevronRight,
  ChevronDown,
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  usePrograms,
  useCreateProgram,
  useUpdateProgram,
  useDeleteProgram,
  useCreateSubProgram,
  useDeleteSubProgram,
} from "@/lib/gov-budget-hooks";
import type { GovProgram, GovSubProgram } from "@/lib/gov-budget-types";
import { cn } from "@/lib/utils";

// ─── Sub-program inline row ────────────────────────────────────────────────────

function SubProgramRow({
  sub,
  programId,
  onDelete,
}: {
  sub: GovSubProgram;
  programId: string;
  onDelete: (sub: GovSubProgram) => void;
}) {
  return (
    <TableRow className="bg-muted/20">
      <TableCell className="py-2 pl-12">
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground tabular-nums">
            {sub.code}
          </span>
          <span className="text-sm">{sub.name}</span>
        </div>
      </TableCell>
      <TableCell className="py-2">
        <Badge
          variant="outline"
          className="text-xs border-zinc-300 bg-zinc-50 text-zinc-600"
        >
          Sub-program
        </Badge>
      </TableCell>
      <TableCell className="py-2" />
      <TableCell className="py-2 text-right">
        <Button
          size="icon"
          variant="ghost"
          className="h-7 w-7 text-muted-foreground hover:text-destructive"
          onClick={() => onDelete(sub)}
          aria-label="Hapus sub-program"
        >
          <Trash2 className="size-3.5" />
        </Button>
      </TableCell>
    </TableRow>
  );
}

// ─── Add Sub-program inline form ───────────────────────────────────────────────

function AddSubProgramRow({ programId }: { programId: string }) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const createSub = useCreateSubProgram(programId);

  async function handleAdd() {
    if (!code.trim() || !name.trim()) {
      toast.error("Kode dan nama wajib diisi.");
      return;
    }
    try {
      await createSub.mutateAsync({ code: code.trim(), name: name.trim() });
      toast.success("Sub-program ditambahkan.");
      setCode("");
      setName("");
    } catch {
      toast.error("Gagal menambahkan sub-program.");
    }
  }

  return (
    <TableRow className="bg-muted/10">
      <TableCell className="py-1.5 pl-12" colSpan={2}>
        <div className="flex items-center gap-2">
          <Input
            className="h-7 w-24 text-xs"
            placeholder="Kode"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <Input
            className="h-7 flex-1 text-xs"
            placeholder="Nama sub-program"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleAdd();
            }}
          />
        </div>
      </TableCell>
      <TableCell className="py-1.5" colSpan={2}>
        <Button
          size="sm"
          variant="outline"
          className="h-7 text-xs"
          disabled={createSub.isPending}
          onClick={handleAdd}
        >
          <Plus className="mr-1 size-3" />
          Tambah
        </Button>
      </TableCell>
    </TableRow>
  );
}

// ─── Program row with expandable sub-programs ─────────────────────────────────

function ProgramRow({
  program,
  onEdit,
  onDelete,
  onDeleteSub,
}: {
  program: GovProgram;
  onEdit: (p: GovProgram) => void;
  onDelete: (p: GovProgram) => void;
  onDeleteSub: (sub: GovSubProgram, programId: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const subCount = program._count?.subPrograms ?? program.subPrograms?.length ?? 0;

  return (
    <>
      <TableRow>
        <TableCell>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className={cn(
                "flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted-foreground",
                subCount > 0 ? "hover:bg-muted" : "invisible",
              )}
            >
              {expanded ? (
                <ChevronDown className="size-3.5" />
              ) : (
                <ChevronRight className="size-3.5" />
              )}
            </button>
            <span className="text-xs text-muted-foreground tabular-nums">
              {program.code}
            </span>
            <span className="font-medium text-sm">{program.name}</span>
          </div>
        </TableCell>
        <TableCell>
          <Badge
            variant="outline"
            className={cn(
              "text-xs",
              program.isActive
                ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                : "border-zinc-300 bg-zinc-100 text-zinc-500",
            )}
          >
            {program.isActive ? "Aktif" : "Nonaktif"}
          </Badge>
        </TableCell>
        <TableCell className="text-sm tabular-nums text-muted-foreground">
          {subCount} sub-program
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
              <DropdownMenuContent align="end" className="w-40">
                <DropdownMenuItem onClick={() => setExpanded(true)}>
                  <Plus className="mr-2 size-3.5" />
                  Tambah sub-program
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onEdit(program)}>
                  <Pencil className="mr-2 size-3.5" />
                  Edit
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={() => onDelete(program)}
                >
                  <Trash2 className="mr-2 size-3.5" />
                  Hapus
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </TableCell>
      </TableRow>
      {expanded ? (
        <>
          {(program.subPrograms ?? []).map((sub) => (
            <SubProgramRow
              key={sub.id}
              sub={sub}
              programId={program.id}
              onDelete={(s) => onDeleteSub(s, program.id)}
            />
          ))}
          <AddSubProgramRow programId={program.id} />
        </>
      ) : null}
    </>
  );
}

// ─── Main page ─────────────────────────────────────────────────────────────────

export function ProgramPageClient() {
  const { data: programs = [], isLoading } = usePrograms();
  const createMut = useCreateProgram();
  const updateMut = useUpdateProgram();
  const deleteMut = useDeleteProgram();
  const deleteSubMut = useDeleteSubProgram();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<GovProgram | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GovProgram | null>(null);
  const [deleteSubTarget, setDeleteSubTarget] = useState<{
    sub: GovSubProgram;
    programId: string;
  } | null>(null);

  const [form, setForm] = useState({ code: "", name: "", isActive: true });

  function setField<K extends keyof typeof form>(k: K, v: (typeof form)[K]) {
    setForm((prev) => ({ ...prev, [k]: v }));
  }

  function openCreate() {
    setEditTarget(null);
    setForm({ code: "", name: "", isActive: true });
    setDialogOpen(true);
  }

  function openEdit(p: GovProgram) {
    setEditTarget(p);
    setForm({ code: p.code, name: p.name, isActive: p.isActive });
    setDialogOpen(true);
  }

  async function handleSave() {
    if (!form.code.trim() || !form.name.trim()) {
      toast.error("Kode dan nama program wajib diisi.");
      return;
    }
    try {
      if (editTarget) {
        await updateMut.mutateAsync({
          id: editTarget.id,
          code: form.code.trim(),
          name: form.name.trim(),
          isActive: form.isActive,
        });
        toast.success("Program diperbarui.");
      } else {
        await createMut.mutateAsync({
          code: form.code.trim(),
          name: form.name.trim(),
          isActive: form.isActive,
        });
        toast.success("Program dibuat.");
      }
      setDialogOpen(false);
    } catch {
      toast.error("Gagal menyimpan program.");
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    try {
      await deleteMut.mutateAsync(deleteTarget.id);
      toast.success("Program dihapus.");
      setDeleteTarget(null);
    } catch {
      toast.error("Gagal menghapus program.");
    }
  }

  async function handleDeleteSub() {
    if (!deleteSubTarget) return;
    try {
      await deleteSubMut.mutateAsync({
        programId: deleteSubTarget.programId,
        subProgramId: deleteSubTarget.sub.id,
      });
      toast.success("Sub-program dihapus.");
      setDeleteSubTarget(null);
    } catch {
      toast.error("Gagal menghapus sub-program.");
    }
  }

  const isSaving = createMut.isPending || updateMut.isPending;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Program</h1>
          <p className="text-muted-foreground text-sm">
            Master program dan sub-program pemerintah.
          </p>
        </div>
        <Button type="button" onClick={openCreate}>
          <Plus className="mr-1 size-4" />
          Tambah program
        </Button>
      </div>

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Kode / Nama</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Sub-program</TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading
              ? Array.from({ length: 3 }).map((_, i) => (
                  <TableRow key={i}>
                    {Array.from({ length: 4 }).map((__, j) => (
                      <TableCell key={j}>
                        <Skeleton className="h-4 w-full" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              : programs.length === 0
                ? (
                  <TableRow>
                    <TableCell
                      colSpan={4}
                      className="text-muted-foreground text-sm"
                    >
                      Belum ada program.
                    </TableCell>
                  </TableRow>
                )
                : programs.map((p) => (
                    <ProgramRow
                      key={p.id}
                      program={p}
                      onEdit={openEdit}
                      onDelete={setDeleteTarget}
                      onDeleteSub={(sub, programId) =>
                        setDeleteSubTarget({ sub, programId })
                      }
                    />
                  ))}
          </TableBody>
        </Table>
      </div>

      {/* Create / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editTarget ? "Edit Program" : "Tambah Program"}
            </DialogTitle>
            <DialogDescription>
              {editTarget ? `Ubah data program ${editTarget.code}.` : "Buat program baru."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label>Kode</Label>
                <Input
                  value={form.code}
                  onChange={(e) => setField("code", e.target.value)}
                  placeholder="074"
                />
              </div>
              <div className="space-y-2 col-span-2">
                <Label>Nama program</Label>
                <Input
                  value={form.name}
                  onChange={(e) => setField("name", e.target.value)}
                  placeholder="Program Dukungan Manajemen"
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="isActive"
                checked={form.isActive}
                onChange={(e) => setField("isActive", e.target.checked)}
                className="rounded"
              />
              <Label htmlFor="isActive" className="cursor-pointer">
                Program aktif
              </Label>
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

      {/* Delete Program Dialog */}
      <Dialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Hapus Program</DialogTitle>
            <DialogDescription>
              Yakin ingin menghapus program{" "}
              <strong>{deleteTarget?.name}</strong>?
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

      {/* Delete Sub-program Dialog */}
      <Dialog
        open={!!deleteSubTarget}
        onOpenChange={(open) => !open && setDeleteSubTarget(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Hapus Sub-program</DialogTitle>
            <DialogDescription>
              Yakin ingin menghapus sub-program{" "}
              <strong>{deleteSubTarget?.sub.name}</strong>?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeleteSubTarget(null)}
            >
              Batal
            </Button>
            <Button
              variant="destructive"
              disabled={deleteSubMut.isPending}
              onClick={handleDeleteSub}
            >
              Hapus
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
