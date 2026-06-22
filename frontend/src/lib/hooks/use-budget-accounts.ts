import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api/client";
import type { BudgetAccountRow, BudgetAccountTreeNode } from "@/lib/budget-coa-constants";

const EMPTY_ACCOUNTS: BudgetAccountRow[] = [];

export function useBudgetAccounts(opts?: {
  postableOnly?: boolean;
  accountType?: string;
  enabled?: boolean;
}) {
  return useQuery({
    queryKey: ["budget", "accounts", opts?.postableOnly, opts?.accountType],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (opts?.postableOnly) params.set("postableOnly", "true");
      if (opts?.accountType) params.set("accountType", opts.accountType);
      const qs = params.toString();
      const res = await api.get<BudgetAccountRow[]>(
        `/api/budget/accounts${qs ? `?${qs}` : ""}`,
      );
      return res.data;
    },
    enabled: opts?.enabled !== false,
    staleTime: 60_000,
  });
}

export function useBudgetAccountTree(opts?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ["budget", "accounts", "tree"],
    queryFn: async () => {
      const res = await api.get<BudgetAccountTreeNode[]>(
        "/api/budget/accounts/tree",
      );
      return res.data;
    },
    enabled: opts?.enabled !== false,
    staleTime: 60_000,
  });
}

export function buildAccountLabelMap(accounts: BudgetAccountRow[]) {
  return new Map(accounts.map((a) => [a.code, `${a.code} · ${a.name}`]));
}
