"use client";

import { useState } from "react";
import {
  Plus,
  MoreVertical,
  Pencil,
  Trash2,
  ChevronRight,
  ChevronDown,
  Building2,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  useOrgUnitTree,
  useCreateOrgUnit,
  useUpdateOrgUnit,
  useDeleteOrgUnit,
} from "@/lib/gov-budget-hooks";
import type { OrgUnit, UnitLevel } from "@/lib/gov-budget-types";
import { UNIT_LEVELS, UNIT_LEVEL_LABELS } from "@/lib/gov-budget-types";
import { cn } from "@/lib/utils";

const LEVEL_COLORS: Record<UnitLevel, string> = {
  MINISTRY: "border-violet-300 bg-violet-50 text-violet-700",
  DG: "border-blue-300 bg-blue-50 text-blue-700",
  DIRECTORATE: "border-teal-300 bg-teal-50 text-teal-700",
  UNIT: "border-zinc-300 bg-zinc-100 text-zinc-600",
};

const NEXT_LEVEL: Record<UnitLevel, UnitLevel | null> = {
  MINISTRY: "DG",
  DG: "DIRECTORATE",
  DIRECTORATE: "UNIT",
  UNIT: null,
};

function LevelBadge({ level }: { level: string }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "text-xs",
        LEVEL_COLORS[level as UnitLevel] ?? "border-zinc-300",
      )}
    >
      {UNIT_LEVEL_LABELS[level as UnitLevel] ?? level}
    </Badge>
  );
}

type FormState = {
  name: string;
  code: string;
  level: UnitLevel;
  parentId: string;
};

function OrgUnitRow({
  unit,
  depth,
  onAddChild,
  onEdit,
  onDelete,
}: {
  unit: OrgUnit;
  depth: number;
  onAddChild: (parent: OrgUnit) => void;
  onEdit: (unit: OrgUnit) => void;
  onDelete: (unit: OrgUnit) => void;
}) {
  const [expanded, setExpanded] = useState(depth < 1);
  const hasChildren = (unit.children?.length ?? 0) > 0;
  const nextLevel = NEXT_LEVEL[unit.level];

  return (
    <>
      <tr className="border-b transition-colors hover:bg-muted/30">
        <td className="py-2.5 pr-2">
          <div
            className="flex items-center gap-1"
            style={{ paddingLeft: `${depth * 20}px` }}
          >
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className={cn(
                "flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted-foreground",
                hasChildren ? "hover:bg-muted" : "invisible",
              )}
              aria-label={expanded ? "Tutup" : "Buka"}
            >
              {expanded ? (
                <ChevronDown className="size-3.5" />
              ) : (
                <ChevronRight className="size-3.5" />
              )}
            </button>
            <Building2 className="size-4 shrink-0 text-muted-foreground" />
            <span className="text-sm font-medium">{unit.name}</span>
          </div>
        </td>
        <td className="px-2 py-2.5 text-sm tabular-nums text-muted-foreground">
          {unit.code}
        </td>
        <td className="px-2 py-2.5">
          <LevelBadge level={unit.level} />
        </td>
        <td className="py-2.5 pl-2">
          <div className="flex justify-end">
            <DropdownMenu>
              <DropdownMenuTrigger
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Aksi"
              >
                <MoreVertical className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                {nextLevel && (
                  <DropdownMenuItem onClick={() => onAddChild(unit)}>
                    <Plus className="mr-2 size-3.5" />
                    Tambah unit anak
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => onEdit(unit)}>
                  <Pencil className="mr-2 size-3.5" />
                  Edit
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={() => onDelete(unit)}
                >
                  <Trash2 className="mr-2 size-3.5" />
                  Hapus
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </td>
      </tr>
      {expanded && hasChildren
        ? unit.children!.map((child) => (
            <OrgUnitRow
              key={child.id}
              unit={child}
              depth={depth + 1}
              onAddChild={onAddChild}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ))
        : null}
    </>
  );
}

export function OrgUnitPageClient() {
  const { data: tree = [], isLoading } = useOrgUnitTree();
  const createMut = useCreateOrgUnit();
  const updateMut = useUpdateOrgUnit();
  const deleteMut = useDeleteOrgUnit();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<OrgUnit | null>(null);
  const [parentTarget, setParentTarget] = useState<OrgUnit | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OrgUnit | null>(null);

  const [form, setForm] = useState<FormState>({
    name: "",
    code: "",
    level: "MINISTRY",
    parentId: "",
  });

  function setField<K extends keyof FormState>(k: K, v: FormState[K]) {
    setForm((prev) => ({ ...prev, [k]: v }));
  }

  function openCreate() {
    setEditTarget(null);
    setParentTarget(null);
    setForm({ name: "", code: "", level: "MINISTRY", parentId: "" });
    setDialogOpen(true);
  }

  function openAddChild(parent: OrgUnit) {
    setEditTarget(null);
    setParentTarget(parent);
    const nextLevel = NEXT_LEVEL[parent.level] ?? "UNIT";
    setForm({ name: "", code: "", level: nextLevel, parentId: parent.id });
    setDialogOpen(true);
  }

  function openEdit(unit: OrgUnit) {
    setEditTarget(unit);
    setParentTarget(null);
    setForm({
      name: unit.name,
      code: unit.code,
      level: unit.level,
      parentId: unit.parentId ?? "",
    });
    setDialogOpen(true);
  }

  async function handleSave() {
    if (!form.name.trim() || !form.code.trim()) {
      toast.error("Nama dan kode wajib diisi.");
      return;
    }
    try {
      if (editTarget) {
        await updateMut.mutateAsync({
          id: editTarget.id,
          name: form.name.trim(),
          code: form.code.trim(),
        });
        toast.success("Unit kerja diperbarui.");
      } else {
        await createMut.mutateAsync({
          name: form.name.trim(),
          code: form.code.trim(),
          level: form.level,
          parentId: form.parentId || null,
        });
        toast.success("Unit kerja dibuat.");
      }
      setDialogOpen(false);
    } catch {
      toast.error("Gagal menyimpan unit kerja.");
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    try {
      await deleteMut.mutateAsync(deleteTarget.id);
      toast.success("Unit kerja dihapus.");
      setDeleteTarget(null);
    } catch {
      toast.error("Gagal menghapus. Pastikan tidak ada sub-unit atau pagu terkait.");
    }
  }

  const isSaving = createMut.isPending || updateMut.isPending;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Unit Kerja</h1>
          <p className="text-muted-foreground text-sm">
            Hierarki unit organisasi: Kementerian → Ditjen → Direktorat → Unit.
          </p>
        </div>
        <Button type="button" onClick={openCreate}>
          <Plus className="mr-1 size-4" />
          Tambah unit
        </Button>
      </div>

      <div className="rounded-md border">
        <table className="w-full">
          <thead>
            <tr className="border-b bg-muted/50 text-left text-xs font-medium text-muted-foreground uppercase tracking-wide">
              <th className="px-4 py-2.5">Nama</th>
              <th className="px-2 py-2.5">Kode</th>
              <th className="px-2 py-2.5">Level</th>
              <th className="w-12 py-2.5 pr-4" />
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              Array.from({ length: 4 }).map((_, i) => (
                <tr key={i} className="border-b">
                  {Array.from({ length: 4 }).map((__, j) => (
                    <td key={j} className="px-4 py-2.5">
                      <Skeleton className="h-4 w-full" />
                    </td>
                  ))}
                </tr>
              ))
            ) : tree.length === 0 ? (
              <tr>
                <td
                  colSpan={4}
                  className="px-4 py-6 text-sm text-muted-foreground"
                >
                  Belum ada unit kerja.
                </td>
              </tr>
            ) : (
              tree.map((unit) => (
                <OrgUnitRow
                  key={unit.id}
                  unit={unit}
                  depth={0}
                  onAddChild={openAddChild}
                  onEdit={openEdit}
                  onDelete={setDeleteTarget}
                />
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Create / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editTarget
                ? "Edit Unit Kerja"
                : parentTarget
                  ? `Tambah Unit Anak — ${parentTarget.name}`
                  : "Tambah Unit Kerja"}
            </DialogTitle>
            <DialogDescription>
              {editTarget
                ? "Ubah nama atau kode unit kerja."
                : "Buat unit kerja baru dalam hierarki organisasi."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2 col-span-2">
                <Label>Nama</Label>
                <Input
                  value={form.name}
                  onChange={(e) => setField("name", e.target.value)}
                  placeholder="Sekretariat Jenderal"
                />
              </div>
              <div className="space-y-2">
                <Label>Kode</Label>
                <Input
                  value={form.code}
                  onChange={(e) =>
                    setField("code", e.target.value.toUpperCase())
                  }
                  placeholder="SETJEN"
                />
              </div>
              <div className="space-y-2">
                <Label>Level</Label>
                <Select
                  value={form.level}
                  onValueChange={(v) =>
                    v && setField("level", v as UnitLevel)
                  }
                  disabled={!!editTarget || !!parentTarget}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {UNIT_LEVELS.map((l) => (
                      <SelectItem key={l} value={l}>
                        {UNIT_LEVEL_LABELS[l]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {parentTarget && (
              <div className="rounded-md bg-muted px-3 py-2 text-sm">
                <span className="text-muted-foreground">Unit induk: </span>
                <span className="font-medium">{parentTarget.name}</span>
              </div>
            )}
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

      {/* Delete Confirm Dialog */}
      <Dialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Hapus Unit Kerja</DialogTitle>
            <DialogDescription>
              Yakin ingin menghapus <strong>{deleteTarget?.name}</strong>?
              Seluruh sub-unit dan pagu terkait juga akan terpengaruh.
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
    </div>
  );
}
