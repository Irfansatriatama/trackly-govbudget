"use client";

import { useCallback } from "react";

export const BUDGET_APPROVAL_REMINDER_SNOOZE_KEY =
  "budget_approval_reminder_snoozed_until";

export function useBudgetApprovalReminderSnooze() {
  const isSnoozed = useCallback((): boolean => {
    if (typeof window === "undefined") return false;
    const raw = localStorage.getItem(BUDGET_APPROVAL_REMINDER_SNOOZE_KEY);
    if (!raw) return false;
    const until = new Date(raw);
    if (Number.isNaN(until.getTime())) {
      localStorage.removeItem(BUDGET_APPROVAL_REMINDER_SNOOZE_KEY);
      return false;
    }
    return until.getTime() > Date.now();
  }, []);

  const snooze = useCallback((durationHours: number) => {
    const until = new Date(Date.now() + durationHours * 60 * 60 * 1000);
    localStorage.setItem(
      BUDGET_APPROVAL_REMINDER_SNOOZE_KEY,
      until.toISOString(),
    );
  }, []);

  return { isSnoozed, snooze };
}
