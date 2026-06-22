"use client";

import { useState } from "react";
import { Bell, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import type { BudgetPendingApprovalRow } from "@/lib/budget-types";
import { budgetTypeLabel } from "@/lib/budget-constants";
import { cn } from "@/lib/utils";

const SNOOZE_OPTIONS = [
  { value: "1", label: "1 jam" },
  { value: "2", label: "2 jam" },
  { value: "4", label: "4 jam" },
  { value: "8", label: "8 jam" },
  { value: "12", label: "12 jam" },
] as const;

function fmtMoney(n: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(n);
}

export type BudgetApprovalReminderModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onSnooze: (durationHours: number) => void;
  items: BudgetPendingApprovalRow[];
  isLoading?: boolean;
  onApproveNow: (item: BudgetPendingApprovalRow) => void;
};

function PendingApprovalRow({
  item,
  onApproveNow,
}: {
  item: BudgetPendingApprovalRow;
  onApproveNow: (item: BudgetPendingApprovalRow) => void;
}) {
  return (
    <li className="flex flex-col gap-3 border-b border-zinc-100 px-4 py-4 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-zinc-900">{item.title}</p>
        <p className="mt-0.5 text-xs text-zinc-500">
          {item.transactionNumber} · {item.requesterName}
          {item.unit?.name ? ` · ${item.unit.name}` : ""}
        </p>
        <p className="mt-1 text-sm font-medium text-zinc-800">
          {fmtMoney(item.totalAmount)}{" "}
          <span className="text-xs font-normal text-zinc-500">
            ({budgetTypeLabel(item.type)})
          </span>
        </p>
      </div>
      <Button
        type="button"
        size="sm"
        className="shrink-0 gap-1.5"
        onClick={() => onApproveNow(item)}
      >
        <CheckCircle2 className="size-4" />
        Approve / Tolak
      </Button>
    </li>
  );
}

export function BudgetApprovalReminderModal({
  isOpen,
  onClose,
  onSnooze,
  items,
  isLoading,
  onApproveNow,
}: BudgetApprovalReminderModalProps) {
  const [snoozeHours, setSnoozeHours] = useState("1");

  if (!isOpen && !isLoading) return null;

  const showModal = isOpen && !isLoading;
  const hasItems = items.length > 0;

  return (
    <Dialog
      open={showModal && hasItems}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent
        className="flex max-h-[min(90vh,640px)] w-full max-w-2xl flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
        showCloseButton
      >
        <DialogHeader className="shrink-0 border-b border-zinc-100 px-5 py-4">
          <div className="flex items-center gap-2 pr-8">
            <div className="flex size-9 items-center justify-center rounded-lg bg-sky-100 text-sky-800">
              <Bell className="size-4" aria-hidden />
            </div>
            <div>
              <DialogTitle className="text-left text-lg">
                Pengingat Approval Budget
              </DialogTitle>
              <p className="text-muted-foreground mt-0.5 text-left text-sm">
                {items.length} transaksi menunggu persetujuan Anda
              </p>
            </div>
          </div>
        </DialogHeader>

        {isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-20 w-full rounded-lg" />
            ))}
          </div>
        ) : (
          <ul
            className={cn(
              "min-h-0 flex-1 overflow-y-auto",
              !hasItems && "p-8 text-center text-sm text-zinc-500",
            )}
          >
            {hasItems ? (
              items.map((item) => (
                <PendingApprovalRow
                  key={item.id}
                  item={item}
                  onApproveNow={onApproveNow}
                />
              ))
            ) : (
              <li>Tidak ada transaksi yang menunggu approval.</li>
            )}
          </ul>
        )}

        <DialogFooter className="shrink-0 flex-col gap-3 border-t border-zinc-100 px-5 py-5 pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <span className="text-muted-foreground text-xs">Ingatkan lagi:</span>
            <Select
              value={snoozeHours}
              onValueChange={(v) => setSnoozeHours(v ?? "1")}
            >
              <SelectTrigger className="h-8 w-[7.5rem]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SNOOZE_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onSnooze(Number(snoozeHours))}
            >
              Snooze
            </Button>
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Nanti saja
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
