"use client";

import { useQuery } from "@tanstack/react-query";
import { Paperclip, Plus, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FileDropZone } from "@/components/ui/file-drop-zone";
import { FormattedNumberInput } from "@/components/ui/formatted-number-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api/client";
import { useSession } from "@/lib/auth-client";
import {
  BUDGET_TRANSACTION_TYPES,
} from "@/lib/budget-constants";
import { coaAccountTypesForTransaction } from "@/lib/budget-coa-constants";
import type { BudgetAccountRow } from "@/lib/budget-coa-constants";
import { useBudgetAccounts } from "@/lib/hooks/use-budget-accounts";
import type {
  BudgetAvailableApprover,
  BudgetItemRow,
  BudgetMeMeta,
  BudgetTransactionRow,
} from "@/lib/budget-types";
import { uploadFile, uploadFiles } from "@/lib/upload";
import { memberRoleLabel } from "@/lib/user-status-badge";

type ItemForm = BudgetItemRow;

type InvoiceForm = {
  title: string;
  number: string;
  date: string;
  documentUrl: string;
  taxNumber: string;
  receiptNumber: string;
  notes: string;
};

const emptyItem = (): ItemForm => ({
  name: "",
  quantity: 1,
  unit: "pcs",
  unitPrice: 0,
  subtotal: 0,
});

const emptyInvoice = (): InvoiceForm => ({
  title: "",
  number: "",
  date: "",
  documentUrl: "",
  taxNumber: "",
  receiptNumber: "",
  notes: "",
});

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

const EMPTY_ACCOUNTS: BudgetAccountRow[] = [];

function formatFileSize(bytes: number) {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function addAttachmentFiles(prev: File[], incoming: File[]) {
  const accepted: File[] = [];
  for (const file of incoming) {
    if (file.size > MAX_ATTACHMENT_BYTES) {
      toast.warning(`"${file.name}" melebihi 10 MB dan dilewati.`);
      continue;
    }
    accepted.push(file);
  }
  if (!accepted.length) return prev;
  return [...prev, ...accepted];
}

export function BudgetTransactionFormDialog({
  open,
  onOpenChange,
  editing,
  onSave,
  saving,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  editing?: BudgetTransactionRow | null;
  onSave: (payload: Record<string, unknown>) => Promise<void>;
  saving?: boolean;
}) {
  const { data: session } = useSession();

  const { data: meMeta } = useQuery({
    queryKey: ["budget", "me"],
    queryFn: async () => {
      const res = await api.get<BudgetMeMeta>("/api/budget/meta/me");
      return res.data;
    },
    enabled: open,
  });

  const { data: availableApprovers = [] } = useQuery({
    queryKey: ["budget", "available-approvers"],
    queryFn: async () => {
      const res = await api.get<BudgetAvailableApprover[]>(
        "/api/budget/available-approvers",
      );
      return res.data;
    },
    enabled: open,
  });

  const [title, setTitle] = useState("");
  const [type, setType] = useState("expense");
  const [accountId, setAccountId] = useState("");
  const [transactionDate, setTransactionDate] = useState("");
  const [notes, setNotes] = useState("");
  const [unitId, setUnitId] = useState("");
  const [approverIds, setApproverIds] = useState<string[]>([]);
  const [approverPick, setApproverPick] = useState("");
  const [invoice, setInvoice] = useState<InvoiceForm>(emptyInvoice());
  const [items, setItems] = useState<ItemForm[]>([emptyItem()]);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [pendingInvoiceFile, setPendingInvoiceFile] = useState<File | null>(
    null,
  );
  const [existingAttachments, setExistingAttachments] = useState<
    { url: string; name: string }[]
  >([]);

  const approversReadonly =
    editing?.status === "awaiting_approval" ||
    editing?.status === "pending_approval";

  const accountTypes = coaAccountTypesForTransaction(type);
  const {
    data: postableAccountsData,
    isPending: accountsPending,
    isFetching: accountsFetching,
    isError: accountsError,
  } = useBudgetAccounts({
    postableOnly: true,
    accountType: accountTypes[0],
    enabled: open,
  });
  const postableAccounts = postableAccountsData ?? EMPTY_ACCOUNTS;
  const accountsLoading = accountsPending || accountsFetching;

  const accountItems = useMemo(
    () =>
      postableAccounts.map((a) => ({
        value: a.id,
        label: `${a.code} · ${a.name}`,
      })),
    [postableAccounts],
  );

  const { data: nextNumberData, isLoading: nextNumberLoading } = useQuery({
    queryKey: ["budget", "transactions", "next-number"],
    queryFn: async () => {
      const res = await api.get<{ transactionNumber: string }>(
        "/api/budget/transactions/next-number",
      );
      return res.data;
    },
    enabled: open && !editing,
    staleTime: 0,
  });

  const displayedTransactionNumber =
    editing?.transactionNumber ??
    nextNumberData?.transactionNumber ??
    (nextNumberLoading ? "Memuat…" : "—");

  const unitOptions = meMeta?.unitAccess ?? [];

  const requesterName =
    editing?.requesterName ??
    editing?.requester?.name ??
    session?.user?.name ??
    "—";

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setTitle(editing.title);
      setType(editing.type);
      setAccountId(editing.accountId ?? "");
      setTransactionDate(editing.transactionDate.slice(0, 10));
      setNotes(editing.notes ?? "");
      setUnitId(editing.unitId ?? editing.unit?.id ?? "");
      setApproverIds(
        editing.transactionApprovers?.map((a) => a.userId) ?? [],
      );
      setInvoice({
        title: editing.invoiceTitle ?? "",
        number: editing.invoiceNumber ?? "",
        date: editing.invoiceDate?.slice(0, 10) ?? "",
        documentUrl: editing.invoiceDocumentUrl ?? "",
        taxNumber: editing.taxInvoiceNumber ?? "",
        receiptNumber: editing.receiptNumber ?? "",
        notes: editing.invoiceNotes ?? "",
      });
      setItems(
        editing.items?.length
          ? editing.items.map((it) => ({
              name: it.name,
              quantity: Number(it.quantity),
              unit: it.unit,
              unitPrice: Number(it.unitPrice),
              subtotal: Number(it.subtotal),
            }))
          : [emptyItem()],
      );
      setExistingAttachments(
        (editing.attachments ?? []).map((a) => ({ url: a.url, name: a.name })),
      );
      setPendingFiles([]);
      setPendingInvoiceFile(null);
      setApproverPick("");
    } else {
      setTitle("");
      setType("expense");
      setAccountId("");
      setTransactionDate(new Date().toISOString().slice(0, 10));
      setNotes("");
      setUnitId("");
      setApproverIds([]);
      setInvoice(emptyInvoice());
      setItems([emptyItem()]);
      setExistingAttachments([]);
      setPendingFiles([]);
      setPendingInvoiceFile(null);
      setApproverPick("");
    }
  }, [open, editing?.id]);

  useEffect(() => {
    if (!open || !editing || editing.accountId || !postableAccounts.length) return;
    const match = postableAccounts.find((a) => a.code === editing.category);
    if (match) setAccountId(match.id);
  }, [open, editing?.id, editing?.accountId, editing?.category, postableAccounts]);

  useEffect(() => {
    if (!open) return;
    setAccountId("");
  }, [type]);

  useEffect(() => {
    if (!open || !accountsError) return;
    toast.error("Gagal memuat daftar akun COA.");
  }, [open, accountsError]);

  useEffect(() => {
    if (!open || editing || accountsLoading || !postableAccounts.length) return;
    if (accountId && postableAccounts.some((a) => a.id === accountId)) return;
    setAccountId(postableAccounts[0]!.id);
  }, [open, editing?.id, type, postableAccounts, accountsLoading, accountId]);

  useEffect(() => {
    if (!open || editing) return;
    if (unitId) return;
    const defaultUnit =
      meMeta?.primaryUnitId ??
      meMeta?.unitAccess?.find((u) => u.isPrimary)?.unitId ??
      meMeta?.unitAccess?.[0]?.unitId;
    if (defaultUnit) setUnitId(defaultUnit);
  }, [open, editing, unitId, meMeta?.primaryUnitId, meMeta?.unitAccess]);

  const total = useMemo(
    () =>
      items.reduce(
        (s, it) => s + Number(it.quantity || 0) * Number(it.unitPrice || 0),
        0,
      ),
    [items],
  );

  const selectedApprovers = useMemo(() => {
    const byId = new Map<string, { id: string; name: string }>();
    for (const a of availableApprovers) {
      byId.set(a.id, { id: a.id, name: a.name });
    }
    for (const ta of editing?.transactionApprovers ?? []) {
      if (!byId.has(ta.userId)) {
        byId.set(ta.userId, { id: ta.userId, name: ta.user.name });
      }
    }
    return approverIds.map((id) => byId.get(id) ?? { id, name: id });
  }, [approverIds, availableApprovers, editing?.transactionApprovers]);

  const approverSelectOptions = useMemo(
    () => availableApprovers.filter((a) => !approverIds.includes(a.id)),
    [availableApprovers, approverIds],
  );

  const updateItem = (idx: number, patch: Partial<ItemForm>) => {
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        const next = { ...it, ...patch };
        next.subtotal = Number(next.quantity) * Number(next.unitPrice);
        return next;
      }),
    );
  };

  const addApprover = (id: string) => {
    if (!id || approverIds.includes(id)) return;
    setApproverIds((prev) => [...prev, id]);
    setApproverPick("");
  };

  const handleSubmit = async () => {
    if (!title.trim()) {
      toast.error("Judul wajib diisi.");
      return;
    }
    if (!unitId) {
      toast.error("Unit pemohon wajib dipilih.");
      return;
    }
    if (!approversReadonly && approverIds.length < 1) {
      toast.error("Minimal 1 approver wajib dipilih.");
      return;
    }
    if (!accountId) {
      toast.error("Akun COA wajib dipilih.");
      return;
    }

    let attachments = [...existingAttachments];
    if (pendingFiles.length) {
      const uploaded = await uploadFiles(pendingFiles, "budget");
      attachments = [
        ...attachments,
        ...uploaded.map((u) => ({
          url: u.url,
          name: u.name,
          mimeType: u.mimeType,
          size: u.size,
        })),
      ];
    }

    let invoiceDocumentUrl = invoice.documentUrl.trim() || undefined;
    if (pendingInvoiceFile) {
      const uploaded = await uploadFile(pendingInvoiceFile, "invoice");
      invoiceDocumentUrl = uploaded.url;
    }

    const hasInvoiceData =
      invoice.title.trim() ||
      invoice.number.trim() ||
      invoice.date ||
      invoiceDocumentUrl ||
      invoice.taxNumber.trim() ||
      invoice.receiptNumber.trim() ||
      invoice.notes.trim();

    await onSave({
      title: title.trim(),
      type,
      accountId,
      transactionDate,
      notes: notes.trim() || undefined,
      unitId,
      approverIds,
      totalAmount: total,
      items: items
        .filter((it) => it.name.trim())
        .map((it) => ({
          name: it.name.trim(),
          quantity: Number(it.quantity),
          unit: it.unit.trim() || "pcs",
          unitPrice: Number(it.unitPrice),
          subtotal: Number(it.quantity) * Number(it.unitPrice),
        })),
      attachments,
      ...(hasInvoiceData
        ? {
            invoiceTitle: invoice.title.trim() || undefined,
            invoiceNumber: invoice.number.trim() || undefined,
            invoiceDate: invoice.date || undefined,
            invoiceDocumentUrl,
            taxInvoiceNumber: invoice.taxNumber.trim() || undefined,
            receiptNumber: invoice.receiptNumber.trim() || undefined,
            invoiceNotes: invoice.notes.trim() || undefined,
          }
        : {}),
    });
  };

  const approverRoleLabel = memberRoleLabel("pm");

  return (
    <Dialog open={open} onOpenChange={onOpenChange} modal="trap-focus">
      <DialogContent className="flex max-h-[90vh] max-w-2xl flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle>
            {editing ? "Edit transaksi budget" : "Tambah transaksi budget"}
          </DialogTitle>
          <DialogDescription>
            Isi detail pengajuan pemasukan atau pengeluaran anggaran.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
          <div className="space-y-2">
            <Label>Nomor transaksi</Label>
            <Input
              readOnly
              value={displayedTransactionNumber}
              className="bg-muted/50 font-mono"
            />
          </div>

          <div className="space-y-2">
            <Label>Judul / nama pengajuan</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Nama pemohon</Label>
              <Input
                readOnly
                value={requesterName}
                className="bg-muted/50"
              />
            </div>
            <div className="space-y-2">
              <Label>Unit pemohon</Label>
              <Select
                value={unitId}
                onValueChange={(v) => v && setUnitId(v)}
                items={unitOptions.map((u) => ({
                  value: u.unitId,
                  label: u.unit.name,
                }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Pilih unit" />
                </SelectTrigger>
                <SelectContent>
                  {unitOptions.map((u) => (
                    <SelectItem key={u.unitId} value={u.unitId}>
                      {u.unit.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Jenis transaksi</Label>
              <Select
                value={type}
                onValueChange={(v) => v && setType(v)}
                items={[...BUDGET_TRANSACTION_TYPES]}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BUDGET_TRANSACTION_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Akun COA</Label>
              <SearchableSelect
                value={accountId || undefined}
                onValueChange={setAccountId}
                items={accountItems}
                placeholder="Pilih akun"
                searchPlaceholder="Cari kode atau nama akun…"
                loading={accountsLoading}
                loadingMessage="Memuat akun…"
                emptyMessage="Belum ada akun posting"
                noResultsMessage="Akun tidak ditemukan"
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Tanggal transaksi</Label>
            <Input
              type="date"
              value={transactionDate}
              onChange={(e) => setTransactionDate(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Daftar item</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setItems((p) => [...p, emptyItem()])}
              >
                <Plus className="mr-1 size-3.5" />
                Item
              </Button>
            </div>
            <div className="space-y-2">
              {items.map((it, idx) => (
                <div
                  key={idx}
                  className="grid gap-2 rounded-lg border p-2 sm:grid-cols-12"
                >
                  <Input
                    className="sm:col-span-4"
                    placeholder="Nama barang"
                    value={it.name}
                    onChange={(e) => updateItem(idx, { name: e.target.value })}
                  />
                  <FormattedNumberInput
                    className="sm:col-span-2"
                    placeholder="Qty"
                    value={it.quantity}
                    showZero
                    onValueChange={(quantity) => updateItem(idx, { quantity })}
                  />
                  <Input
                    className="sm:col-span-2"
                    placeholder="Satuan"
                    value={it.unit}
                    onChange={(e) => updateItem(idx, { unit: e.target.value })}
                  />
                  <FormattedNumberInput
                    className="sm:col-span-3"
                    placeholder="Harga satuan"
                    value={it.unitPrice}
                    onValueChange={(unitPrice) => updateItem(idx, { unitPrice })}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="sm:col-span-1"
                    disabled={items.length <= 1}
                    onClick={() =>
                      setItems((p) => p.filter((_, i) => i !== idx))
                    }
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
            </div>
            <p className="text-muted-foreground text-right text-sm tabular-nums">
              Total:{" "}
              {new Intl.NumberFormat("id-ID", {
                style: "currency",
                currency: "IDR",
                maximumFractionDigits: 0,
              }).format(total)}
            </p>
          </div>

          <div className="space-y-2">
            <Label>Lampiran</Label>
            <FileDropZone
              busy={saving}
              onFiles={(files) =>
                setPendingFiles((prev) => addAttachmentFiles(prev, files))
              }
              accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.zip"
              label="Seret file ke sini atau klik untuk memilih"
              hint="PDF, gambar, dokumen, arsip — maks 10 MB per file, bisa beberapa sekaligus"
            />
            {existingAttachments.length > 0 ? (
              <div className="space-y-1">
                <p className="text-muted-foreground text-xs">Lampiran tersimpan</p>
                {existingAttachments.map((a) => (
                  <div
                    key={a.url}
                    className="flex items-center justify-between rounded-lg border bg-muted/30 px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Paperclip className="text-muted-foreground size-3.5 shrink-0" />
                      <span className="truncate text-sm">{a.name}</span>
                    </div>
                    <button
                      type="button"
                      className="text-muted-foreground hover:text-destructive ml-2 shrink-0 rounded p-0.5"
                      aria-label={`Hapus lampiran ${a.name}`}
                      onClick={() =>
                        setExistingAttachments((prev) =>
                          prev.filter((item) => item.url !== a.url),
                        )
                      }
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
            {pendingFiles.length > 0 ? (
              <div className="space-y-1">
                <p className="text-muted-foreground text-xs">
                  {pendingFiles.length} file siap diunggah
                </p>
                {pendingFiles.map((file, idx) => (
                  <div
                    key={`${file.name}-${file.size}-${idx}`}
                    className="flex items-center justify-between rounded-lg border px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Paperclip className="text-muted-foreground size-3.5 shrink-0" />
                      <span className="truncate text-sm">{file.name}</span>
                      <span className="text-muted-foreground shrink-0 text-[11px]">
                        {formatFileSize(file.size)}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="text-muted-foreground hover:text-destructive ml-2 shrink-0 rounded p-0.5"
                      aria-label={`Hapus ${file.name}`}
                      onClick={() =>
                        setPendingFiles((prev) => prev.filter((_, i) => i !== idx))
                      }
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <div className="space-y-3 border-t pt-4">
            <p className="text-sm font-medium">Informasi invoice (opsional)</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label>Judul invoice</Label>
                <Input
                  value={invoice.title}
                  onChange={(e) =>
                    setInvoice((prev) => ({ ...prev, title: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>Nomor invoice</Label>
                <Input
                  value={invoice.number}
                  onChange={(e) =>
                    setInvoice((prev) => ({ ...prev, number: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>Tanggal invoice</Label>
                <Input
                  type="date"
                  value={invoice.date}
                  onChange={(e) =>
                    setInvoice((prev) => ({ ...prev, date: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>Dokumen invoice</Label>
                <FileDropZone
                  busy={saving}
                  onFiles={(files) => {
                    const file = files[0];
                    if (!file) return;
                    if (file.size > MAX_ATTACHMENT_BYTES) {
                      toast.warning(`"${file.name}" melebihi 10 MB.`);
                      return;
                    }
                    setPendingInvoiceFile(file);
                    setInvoice((prev) => ({ ...prev, documentUrl: "" }));
                  }}
                  accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.zip"
                  label="Seret file ke sini atau klik untuk memilih"
                  hint="PDF, gambar, dokumen — maks 10 MB"
                />
                {invoice.documentUrl && !pendingInvoiceFile ? (
                  <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-3 py-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <Paperclip className="text-muted-foreground size-3.5 shrink-0" />
                      <span className="truncate text-sm">
                        {invoice.documentUrl.split("/").pop() ?? "Dokumen"}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="text-muted-foreground hover:text-destructive ml-2 shrink-0 rounded p-0.5"
                      aria-label="Hapus dokumen invoice"
                      onClick={() =>
                        setInvoice((prev) => ({ ...prev, documentUrl: "" }))
                      }
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ) : null}
                {pendingInvoiceFile ? (
                  <div className="flex items-center justify-between rounded-lg border px-3 py-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <Paperclip className="text-muted-foreground size-3.5 shrink-0" />
                      <span className="truncate text-sm">
                        {pendingInvoiceFile.name}
                      </span>
                      <span className="text-muted-foreground shrink-0 text-[11px]">
                        {formatFileSize(pendingInvoiceFile.size)}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="text-muted-foreground hover:text-destructive ml-2 shrink-0 rounded p-0.5"
                      aria-label={`Hapus ${pendingInvoiceFile.name}`}
                      onClick={() => setPendingInvoiceFile(null)}
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ) : null}
              </div>
              <div className="space-y-2">
                <Label>Nomor faktur pajak</Label>
                <Input
                  value={invoice.taxNumber}
                  onChange={(e) =>
                    setInvoice((prev) => ({
                      ...prev,
                      taxNumber: e.target.value,
                    }))
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>Nomor kwitansi</Label>
                <Input
                  value={invoice.receiptNumber}
                  onChange={(e) =>
                    setInvoice((prev) => ({
                      ...prev,
                      receiptNumber: e.target.value,
                    }))
                  }
                />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>Catatan invoice</Label>
                <Textarea
                  rows={2}
                  value={invoice.notes}
                  onChange={(e) =>
                    setInvoice((prev) => ({ ...prev, notes: e.target.value }))
                  }
                />
              </div>
            </div>
          </div>

          <div className="space-y-3 border-t pt-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium">Approver</p>
              {!approversReadonly ? (
                <p className="text-muted-foreground text-xs">Minimal 1 approver</p>
              ) : null}
            </div>
            {!approversReadonly ? (
              <div className="space-y-2">
                <Label>Pilih approver</Label>
                <Select
                  value={approverPick}
                  onValueChange={(v) => {
                    if (v) addApprover(v);
                  }}
                  items={approverSelectOptions.map((a) => ({
                    value: a.id,
                    label: `${a.name} (${approverRoleLabel})`,
                  }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Cari nama manager…" />
                  </SelectTrigger>
                  <SelectContent>
                    {approverSelectOptions.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name} ({approverRoleLabel})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            {selectedApprovers.length > 0 ? (
              <ul className="space-y-1">
                {selectedApprovers.map((a) => (
                  <li
                    key={a.id}
                    className="flex items-center justify-between rounded-lg border px-3 py-2"
                  >
                    <span className="text-sm">
                      {a.name}{" "}
                      <span className="text-muted-foreground">
                        ({approverRoleLabel})
                      </span>
                    </span>
                    {!approversReadonly ? (
                      <button
                        type="button"
                        className="text-muted-foreground hover:text-destructive shrink-0 rounded p-0.5"
                        aria-label={`Hapus approver ${a.name}`}
                        onClick={() =>
                          setApproverIds((prev) =>
                            prev.filter((id) => id !== a.id),
                          )
                        }
                      >
                        <X className="size-3.5" />
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-sm">
                Belum ada approver dipilih.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label>Keterangan</Label>
            <Textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>

        <DialogFooter className="border-t bg-transparent px-6 py-4">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button type="button" disabled={saving} onClick={() => void handleSubmit()}>
            {saving ? "Menyimpan…" : "Simpan"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
