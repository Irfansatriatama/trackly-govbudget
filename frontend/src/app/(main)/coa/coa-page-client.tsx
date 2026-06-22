"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronRight,
  Info,
  MoreVertical,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useMemo, useState, useEffect } from "react";
import { toast } from "sonner";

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
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/api/client";
import { useSession } from "@/lib/auth-client";
import {
  BUDGET_ACCOUNT_TYPES,
  BUDGET_ACCOUNT_TYPE_GUIDES,
  budgetAccountTypeLabel,
  budgetNormalBalanceLabel,
  type BudgetAccountTreeNode,
} from "@/lib/budget-coa-constants";
import { useBudgetAccountTree } from "@/lib/hooks/use-budget-accounts";
import { cn } from "@/lib/utils";
import { CoaLevelGuideButton } from "@/components/features/budget/coa-level-guide-dialog";

const LEVEL_LABELS: Record<number, string> = {
  1: "Kelompok",
  2: "Golongan",
  3: "Akun",
};

function AccountTypeGuide({ accountType }: { accountType: string }) {
  const guide = BUDGET_ACCOUNT_TYPE_GUIDES[accountType];
  if (!guide) return null;

  return (
    <div className="rounded-lg border border-sky-200 bg-sky-50/80 px-3 py-3 text-sm dark:border-sky-900 dark:bg-sky-950/40">
      <div className="flex gap-2">
        <Info className="mt-0.5 size-4 shrink-0 text-sky-700 dark:text-sky-400" aria-hidden />
        <div className="min-w-0 space-y-2">
          <p className="font-medium text-sky-950 dark:text-sky-100">
            {budgetAccountTypeLabel(accountType)}
          </p>
          <p className="text-sky-900/90 dark:text-sky-100/90">{guide.description}</p>
          <dl className="grid gap-1 text-xs text-sky-800/90 dark:text-sky-200/80">
            <div>
              <dt className="inline font-medium">Kode: </dt>
              <dd className="inline">{guide.codeHint}</dd>
            </div>
            <div>
              <dt className="inline font-medium">Contoh: </dt>
              <dd className="inline">{guide.example}</dd>
            </div>
            <div>
              <dt className="inline font-medium">Digunakan untuk: </dt>
              <dd className="inline">{guide.usedFor}</dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}

function AccountFormDialog({
  open,
  onOpenChange,
  parent,
  editing,
  onSave,
  saving,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  parent: BudgetAccountTreeNode | null;
  editing: BudgetAccountTreeNode | null;
  onSave: (data: {
    code: string;
    name: string;
    parentId?: string | null;
    accountType?: string;
  }) => Promise<void>;
  saving?: boolean;
}) {
  const isEdit = !!editing;
  const level = editing?.level ?? (parent ? parent.level + 1 : 1);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [accountType, setAccountType] = useState("expense");

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setCode(editing.code);
      setName(editing.name);
      setAccountType(editing.accountType);
    } else {
      setCode("");
      setName("");
      setAccountType(parent?.accountType ?? "expense");
    }
  }, [open, editing, parent]);

  const reset = () => {
    if (editing) {
      setCode(editing.code);
      setName(editing.name);
      setAccountType(editing.accountType);
    } else {
      setCode("");
      setName("");
      setAccountType(parent?.accountType ?? "expense");
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v);
        if (v) reset();
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {isEdit
              ? "Edit Akun"
              : parent
                ? `Tambah ${LEVEL_LABELS[level] ?? "Akun"}`
                : "Tambah Kelompok Akun"}
          </DialogTitle>
          <DialogDescription>
            {parent
              ? `Induk: ${parent.code} · ${parent.name}`
              : "Buat kelompok akun level 1 (contoh: 5000 Beban)."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {!isEdit ? (
            <div className="space-y-2">
              <Label>Kode akun (4 digit)</Label>
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))}
                placeholder={level === 1 ? "5000" : "5110"}
                disabled={saving}
              />
            </div>
          ) : (
            <div className="space-y-2">
              <Label>Kode</Label>
              <Input value={code} disabled />
            </div>
          )}
          <div className="space-y-2">
            <Label>Nama akun</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nama akun"
              disabled={saving}
            />
          </div>
          {!parent && !isEdit ? (
            <div className="space-y-3">
              <div className="space-y-2">
                <Label>Tipe akun</Label>
                <Select
                  value={accountType}
                  onValueChange={(v) => v && setAccountType(v)}
                  items={[...BUDGET_ACCOUNT_TYPES]}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {BUDGET_ACCOUNT_TYPES.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-muted-foreground text-xs">
                  Tipe menentukan klasifikasi akun. Sub-akun (L2/L3) otomatis mengikuti
                  tipe kelompok ini.
                </p>
              </div>
              <AccountTypeGuide accountType={accountType} />
            </div>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>
            Batal
          </Button>
          <Button
            disabled={saving}
            onClick={() =>
              void onSave({
                code,
                name,
                parentId: parent?.id ?? null,
                accountType: !parent && !isEdit ? accountType : undefined,
              })
            }
          >
            {saving ? "Menyimpan…" : "Simpan"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TreeRow({
  node,
  depth,
  expanded,
  onToggle,
  isAdmin,
  onAddChild,
  onEdit,
  onToggleActive,
  onDelete,
}: {
  node: BudgetAccountTreeNode;
  depth: number;
  expanded: Set<string>;
  onToggle: (id: string) => void;
  isAdmin: boolean;
  onAddChild: (node: BudgetAccountTreeNode) => void;
  onEdit: (node: BudgetAccountTreeNode) => void;
  onToggleActive: (node: BudgetAccountTreeNode) => void;
  onDelete: (node: BudgetAccountTreeNode) => void;
}) {
  const hasChildren = node.children.length > 0;
  const isOpen = expanded.has(node.id);

  return (
    <>
      <TableRow
        className={cn(
          !node.isActive && "opacity-50",
          hasChildren && "cursor-pointer",
        )}
        aria-expanded={hasChildren ? isOpen : undefined}
        onClick={hasChildren ? () => onToggle(node.id) : undefined}
      >
        <TableCell>
          <div
            className="flex items-center gap-1"
            style={{ paddingLeft: `${depth * 1.25}rem` }}
          >
            {hasChildren ? (
              <span className="text-muted-foreground" aria-hidden>
                {isOpen ? (
                  <ChevronDown className="size-4" />
                ) : (
                  <ChevronRight className="size-4" />
                )}
              </span>
            ) : (
              <span className="inline-block w-5" />
            )}
            <span className="font-mono text-sm">{node.code}</span>
          </div>
        </TableCell>
        <TableCell className="font-medium">{node.name}</TableCell>
        <TableCell>{LEVEL_LABELS[node.level] ?? node.level}</TableCell>
        <TableCell>{budgetAccountTypeLabel(node.accountType)}</TableCell>
        <TableCell>{budgetNormalBalanceLabel(node.normalBalance)}</TableCell>
        <TableCell>
          <span
            className={cn(
              "inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
              node.isActive
                ? "bg-emerald-100 text-emerald-800 ring-emerald-200"
                : "bg-zinc-100 text-zinc-600 ring-zinc-200",
            )}
          >
            {node.isActive ? "Aktif" : "Nonaktif"}
          </span>
        </TableCell>
        {isAdmin ? (
          <TableCell onClick={(e) => e.stopPropagation()}>
            <DropdownMenu>
              <DropdownMenuTrigger
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label="Aksi"
              >
                <MoreVertical className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                {node.level < 3 ? (
                  <DropdownMenuItem onClick={() => onAddChild(node)}>
                    <Plus className="mr-2 size-3.5" />
                    Tambah sub-akun
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem onClick={() => onEdit(node)}>
                  <Pencil className="mr-2 size-3.5" />
                  Edit
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onToggleActive(node)}>
                  {node.isActive ? "Nonaktifkan" : "Aktifkan"}
                </DropdownMenuItem>
                {!node.isSystem ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-destructive"
                      onClick={() => onDelete(node)}
                    >
                      <Trash2 className="mr-2 size-3.5" />
                      Hapus
                    </DropdownMenuItem>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </TableCell>
        ) : null}
      </TableRow>
      {hasChildren && isOpen
        ? node.children.map((child) => (
            <TreeRow
              key={child.id}
              node={child}
              depth={depth + 1}
              expanded={expanded}
              onToggle={onToggle}
              isAdmin={isAdmin}
              onAddChild={onAddChild}
              onEdit={onEdit}
              onToggleActive={onToggleActive}
              onDelete={onDelete}
            />
          ))
        : null}
    </>
  );
}

export function CoaPageClient() {
  const qc = useQueryClient();
  const { data: session } = useSession();
  const isAdmin = (session?.user as { role?: string } | undefined)?.role === "admin";

  const { data: tree = [], isLoading } = useBudgetAccountTree();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [formOpen, setFormOpen] = useState(false);
  const [formParent, setFormParent] = useState<BudgetAccountTreeNode | null>(null);
  const [editing, setEditing] = useState<BudgetAccountTreeNode | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BudgetAccountTreeNode | null>(null);

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["budget", "accounts"] });
  };

  const createMut = useMutation({
    mutationFn: async (data: {
      code: string;
      name: string;
      parentId?: string | null;
      accountType?: string;
    }) => {
      await api.post("/api/budget/accounts", data);
    },
    onSuccess: () => {
      toast.success("Akun berhasil ditambahkan.");
      setFormOpen(false);
      setFormParent(null);
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message || "Gagal menambah akun."),
  });

  const updateMut = useMutation({
    mutationFn: async ({
      id,
      data,
    }: {
      id: string;
      data: { name?: string; isActive?: boolean };
    }) => {
      await api.patch(`/api/budget/accounts/${id}`, data);
    },
    onSuccess: () => {
      toast.success("Akun berhasil diperbarui.");
      setFormOpen(false);
      setEditing(null);
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message || "Gagal memperbarui akun."),
  });

  const deleteMut = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/api/budget/accounts/${id}`);
    },
    onSuccess: () => {
      toast.success("Akun berhasil dihapus.");
      setDeleteTarget(null);
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message || "Gagal menghapus akun."),
  });

  const allIds = useMemo(() => {
    const ids: string[] = [];
    const walk = (nodes: BudgetAccountTreeNode[]) => {
      for (const n of nodes) {
        ids.push(n.id);
        if (n.children.length) walk(n.children);
      }
    };
    walk(tree);
    return ids;
  }, [tree]);

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const expandAll = () => setExpanded(new Set(allIds));
  const collapseAll = () => setExpanded(new Set());

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Chart of Accounts (COA)</h1>
          <p className="text-muted-foreground mt-0.5 text-sm">
            Master akun anggaran hierarki 3 level — kelompok, golongan, dan akun posting.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <CoaLevelGuideButton />
          <Button type="button" variant="outline" size="sm" onClick={expandAll}>
            Perluas semua
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={collapseAll}>
            Ciutkan semua
          </Button>
          {isAdmin ? (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setEditing(null);
                setFormParent(null);
                setFormOpen(true);
              }}
            >
              <Plus className="mr-1.5 size-4" />
              Kelompok Akun
            </Button>
          ) : null}
        </div>
      </div>

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-36">Kode</TableHead>
              <TableHead>Nama</TableHead>
              <TableHead>Level</TableHead>
              <TableHead>Tipe</TableHead>
              <TableHead>Saldo Normal</TableHead>
              <TableHead>Status</TableHead>
              {isAdmin ? <TableHead className="w-12" /> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              Array.from({ length: 8 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={isAdmin ? 7 : 6}>
                    <Skeleton className="h-5 w-full" />
                  </TableCell>
                </TableRow>
              ))
            ) : tree.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={isAdmin ? 7 : 6}
                  className="text-muted-foreground text-center"
                >
                  Belum ada akun COA.
                </TableCell>
              </TableRow>
            ) : (
              tree.map((node) => (
                <TreeRow
                  key={node.id}
                  node={node}
                  depth={0}
                  expanded={expanded}
                  onToggle={toggleExpand}
                  isAdmin={isAdmin}
                  onAddChild={(n) => {
                    setEditing(null);
                    setFormParent(n);
                    setFormOpen(true);
                  }}
                  onEdit={(n) => {
                    setFormParent(null);
                    setEditing(n);
                    setFormOpen(true);
                  }}
                  onToggleActive={(n) =>
                    updateMut.mutate({
                      id: n.id,
                      data: { isActive: !n.isActive },
                    })
                  }
                  onDelete={(n) => setDeleteTarget(n)}
                />
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <AccountFormDialog
        open={formOpen}
        onOpenChange={(v) => {
          setFormOpen(v);
          if (!v) {
            setFormParent(null);
            setEditing(null);
          }
        }}
        parent={formParent}
        editing={editing}
        saving={createMut.isPending || updateMut.isPending}
        onSave={async (data) => {
          if (editing) {
            await updateMut.mutateAsync({
              id: editing.id,
              data: { name: data.name },
            });
          } else {
            await createMut.mutateAsync(data);
          }
        }}
      />

      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(v) => !v && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus akun {deleteTarget?.code}?</AlertDialogTitle>
            <AlertDialogDescription>
              Akun ini akan dihapus permanen. Pastikan tidak memiliki sub-akun atau transaksi.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
            >
              Hapus
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
