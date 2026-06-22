"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

export type UnitRow = {
  id: string;
  name: string;
  code: string | null;
  createdAt: string;
  memberCount?: number;
};

export function UnitsPageClient() {
  const qc = useQueryClient();
  const { data: session } = useSession();
  const isAdmin = (session?.user as { role?: string } | undefined)?.role === "admin";

  const [formOpen, setFormOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [editing, setEditing] = useState<UnitRow | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");

  const { data: units = [], isLoading } = useQuery({
    queryKey: ["units"],
    queryFn: async () => {
      const res = await api.get<UnitRow[]>("/api/units");
      return res.data;
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: name.trim(),
        code: code.trim() || undefined,
      };
      if (editing) {
        await api.patch(`/api/units/${editing.id}`, payload);
      } else {
        await api.post("/api/units", payload);
      }
    },
    onSuccess: () => {
      toast.success(editing ? "Unit diperbarui" : "Unit ditambahkan");
      void qc.invalidateQueries({ queryKey: ["units"] });
      setFormOpen(false);
      setEditing(null);
    },
    onError: (err: unknown) => {
      const msg =
        err &&
        typeof err === "object" &&
        "response" in err &&
        err.response &&
        typeof err.response === "object" &&
        "data" in err.response &&
        err.response.data &&
        typeof err.response.data === "object" &&
        "message" in err.response.data
          ? String(
              (err.response.data as { message: string | string[] }).message,
            )
          : null;
      toast.error(
        Array.isArray(msg) ? msg.join(", ") : msg || "Gagal menyimpan unit",
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/api/units/${id}`);
    },
    onSuccess: () => {
      toast.success("Unit dihapus");
      void qc.invalidateQueries({ queryKey: ["units"] });
      setDeleteId(null);
    },
    onError: () => toast.error("Gagal menghapus unit"),
  });

  const openCreate = () => {
    setEditing(null);
    setName("");
    setCode("");
    setFormOpen(true);
  };

  const openEdit = (row: UnitRow) => {
    setEditing(row);
    setName(row.name);
    setCode(row.code ?? "");
    setFormOpen(true);
  };

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Unit</h1>
          <p className="text-muted-foreground text-sm">
            Master unit organisasi dan akses member.
          </p>
        </div>
        {isAdmin ? (
          <Button type="button" onClick={openCreate}>
            <Plus className="mr-2 size-4" />
            Tambah Unit
          </Button>
        ) : null}
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nama</TableHead>
              <TableHead>Kode</TableHead>
              <TableHead className="text-right">Jumlah Member</TableHead>
              {isAdmin ? <TableHead className="w-[100px]" /> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={isAdmin ? 4 : 3} className="text-muted-foreground py-8 text-center">
                  Memuat…
                </TableCell>
              </TableRow>
            ) : units.length === 0 ? (
              <TableRow>
                <TableCell colSpan={isAdmin ? 4 : 3} className="text-muted-foreground py-8 text-center">
                  Belum ada unit.
                </TableCell>
              </TableRow>
            ) : (
              units.map((row) => (
                <TableRow
                  key={row.id}
                  className={isAdmin ? "cursor-pointer" : undefined}
                  onClick={isAdmin ? () => openEdit(row) : undefined}
                >
                  <TableCell className="font-medium">
                    <span className="inline-flex items-center gap-2">
                      <Building2 className="text-muted-foreground size-4" />
                      {row.name}
                    </span>
                  </TableCell>
                  <TableCell>{row.code ?? "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.memberCount ?? 0}
                  </TableCell>
                  {isAdmin ? (
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEdit(row);
                          }}
                        >
                          <Pencil className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteId(row.id);
                          }}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Edit unit" : "Tambah unit"}</DialogTitle>
            <DialogDescription>
              Nama unit wajib diisi. Kode opsional.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Nama</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Kode (opsional)</Label>
              <Input value={code} onChange={(e) => setCode(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button
              type="button"
              disabled={!name.trim() || saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
            >
              Simpan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus unit?</AlertDialogTitle>
            <AlertDialogDescription>
              Unit yang dihapus tidak dapat dipulihkan. Pastikan tidak ada member yang masih membutuhkan unit ini.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteId && deleteMutation.mutate(deleteId)}
            >
              Hapus
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
