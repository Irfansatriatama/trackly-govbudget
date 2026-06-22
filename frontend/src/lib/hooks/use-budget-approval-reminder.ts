"use client";

import { useCallback, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import type { BudgetPendingApprovalRow } from "@/lib/budget-types";
import { useBudgetApprovalReminderSnooze } from "@/lib/hooks/use-budget-approval-reminder-snooze";

export function useBudgetApprovalReminder(opts?: { enabled?: boolean }) {
  const { isSnoozed, snooze: persistSnooze } =
    useBudgetApprovalReminderSnooze();
  const [isOpen, setIsOpen] = useState(false);
  const [hasAutoOpened, setHasAutoOpened] = useState(false);

  const q = useQuery({
    queryKey: ["budget", "pending-approvals"],
    queryFn: async () => {
      const res = await api.get<BudgetPendingApprovalRow[]>(
        "/api/budget/pending-approvals",
      );
      return res.data;
    },
    enabled: opts?.enabled !== false,
  });

  const items = q.data ?? [];
  const hasItems = items.length > 0;

  useEffect(() => {
    if (!q.isSuccess || hasAutoOpened || isSnoozed() || !hasItems) return;
    setIsOpen(true);
    setHasAutoOpened(true);
  }, [q.isSuccess, hasAutoOpened, isSnoozed, hasItems]);

  const onClose = useCallback(() => {
    setIsOpen(false);
  }, []);

  const onSnooze = useCallback(
    (durationHours: number) => {
      persistSnooze(durationHours);
      setIsOpen(false);
    },
    [persistSnooze],
  );

  return {
    isOpen,
    onClose,
    onSnooze,
    items,
    isLoading: q.isLoading,
    refetch: q.refetch,
  };
}
