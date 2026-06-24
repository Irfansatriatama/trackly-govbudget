import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import type {
  BudgetAmendment,
  FiscalYear,
  GovernmentBudget,
  GovBudgetFilters,
  GovProgram,
  GovSubProgram,
  OrgUnit,
  PaginatedResponse,
} from "@/lib/gov-budget-types";

// ─── Query key roots ──────────────────────────────────────────────────────────

const QK = {
  fiscalYears: () => ["gov-budget", "fiscal-years"] as const,
  fiscalYear: (id: string) => ["gov-budget", "fiscal-years", id] as const,
  orgUnitTree: () => ["gov-budget", "org-units", "tree"] as const,
  orgUnits: (level?: string) =>
    ["gov-budget", "org-units", level ?? "all"] as const,
  programs: () => ["gov-budget", "programs"] as const,
  appropriations: (filters: GovBudgetFilters) =>
    ["gov-budget", "appropriations", filters] as const,
  amendments: (govBudgetId: string) =>
    ["gov-budget", "appropriations", govBudgetId, "amendments"] as const,
};

// ─── Fiscal Years ─────────────────────────────────────────────────────────────

export function useFiscalYears() {
  return useQuery({
    queryKey: QK.fiscalYears(),
    queryFn: async () => {
      const res = await api.get<FiscalYear[]>("/api/gov-budget/fiscal-years");
      return res.data;
    },
    staleTime: 30_000,
  });
}

export function useFiscalYear(id: string | undefined) {
  return useQuery({
    queryKey: QK.fiscalYear(id ?? ""),
    queryFn: async () => {
      const res = await api.get<FiscalYear>(
        `/api/gov-budget/fiscal-years/${id}`,
      );
      return res.data;
    },
    enabled: !!id,
  });
}

export function useCreateFiscalYear() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      year: number;
      status?: string;
      startDate: string;
      endDate: string;
    }) => {
      const res = await api.post<FiscalYear>(
        "/api/gov-budget/fiscal-years",
        data,
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: QK.fiscalYears() });
    },
  });
}

export function useUpdateFiscalYear() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ...data
    }: {
      id: string;
      year?: number;
      startDate?: string;
      endDate?: string;
    }) => {
      const res = await api.patch<FiscalYear>(
        `/api/gov-budget/fiscal-years/${id}`,
        data,
      );
      return res.data;
    },
    onSuccess: (_, { id }) => {
      void qc.invalidateQueries({ queryKey: QK.fiscalYears() });
      void qc.invalidateQueries({ queryKey: QK.fiscalYear(id) });
    },
  });
}

export function useSetFiscalYearStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const res = await api.patch<FiscalYear>(
        `/api/gov-budget/fiscal-years/${id}/status`,
        { status },
      );
      return res.data;
    },
    onSuccess: (_, { id }) => {
      void qc.invalidateQueries({ queryKey: QK.fiscalYears() });
      void qc.invalidateQueries({ queryKey: QK.fiscalYear(id) });
    },
  });
}

export function useDeleteFiscalYear() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/api/gov-budget/fiscal-years/${id}`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: QK.fiscalYears() });
    },
  });
}

// ─── Org Units ────────────────────────────────────────────────────────────────

export function useOrgUnitTree() {
  return useQuery({
    queryKey: QK.orgUnitTree(),
    queryFn: async () => {
      const res = await api.get<OrgUnit[]>("/api/gov-budget/org-units/tree");
      return res.data;
    },
    staleTime: 60_000,
  });
}

export function useOrgUnits(level?: string) {
  return useQuery({
    queryKey: QK.orgUnits(level),
    queryFn: async () => {
      const qs = level ? `?level=${level}` : "";
      const res = await api.get<OrgUnit[]>(
        `/api/gov-budget/org-units${qs}`,
      );
      return res.data;
    },
    staleTime: 60_000,
  });
}

export function useCreateOrgUnit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      name: string;
      code: string;
      level: string;
      parentId?: string | null;
    }) => {
      const res = await api.post<OrgUnit>("/api/gov-budget/org-units", data);
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["gov-budget", "org-units"] });
    },
  });
}

export function useUpdateOrgUnit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ...data
    }: {
      id: string;
      name?: string;
      code?: string;
    }) => {
      const res = await api.patch<OrgUnit>(
        `/api/gov-budget/org-units/${id}`,
        data,
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["gov-budget", "org-units"] });
    },
  });
}

export function useDeleteOrgUnit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/api/gov-budget/org-units/${id}`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["gov-budget", "org-units"] });
    },
  });
}

// ─── Programs ─────────────────────────────────────────────────────────────────

export function usePrograms() {
  return useQuery({
    queryKey: QK.programs(),
    queryFn: async () => {
      const res = await api.get<GovProgram[]>("/api/gov-budget/programs");
      return res.data;
    },
    staleTime: 30_000,
  });
}

export function useCreateProgram() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      code: string;
      name: string;
      isActive?: boolean;
    }) => {
      const res = await api.post<GovProgram>(
        "/api/gov-budget/programs",
        data,
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: QK.programs() });
    },
  });
}

export function useUpdateProgram() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ...data
    }: {
      id: string;
      code?: string;
      name?: string;
      isActive?: boolean;
    }) => {
      const res = await api.patch<GovProgram>(
        `/api/gov-budget/programs/${id}`,
        data,
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: QK.programs() });
    },
  });
}

export function useDeleteProgram() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/api/gov-budget/programs/${id}`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: QK.programs() });
    },
  });
}

export function useCreateSubProgram(programId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: { code: string; name: string }) => {
      const res = await api.post<GovSubProgram>(
        `/api/gov-budget/programs/${programId}/sub-programs`,
        data,
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: QK.programs() });
    },
  });
}

export function useDeleteSubProgram() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      programId,
      subProgramId,
    }: {
      programId: string;
      subProgramId: string;
    }) => {
      await api.delete(
        `/api/gov-budget/programs/${programId}/sub-programs/${subProgramId}`,
      );
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: QK.programs() });
    },
  });
}

// ─── Appropriations (Government Budgets) ─────────────────────────────────────

export function useGovernmentBudgets(filters: GovBudgetFilters) {
  return useQuery({
    queryKey: QK.appropriations(filters),
    queryFn: async () => {
      const params = new URLSearchParams();
      if (filters.fiscalYearId) params.set("fiscalYearId", filters.fiscalYearId);
      if (filters.orgUnitId) params.set("orgUnitId", filters.orgUnitId);
      if (filters.economicCategory)
        params.set("economicCategory", filters.economicCategory);
      if (filters.programId) params.set("programId", filters.programId);
      if (filters.page) params.set("page", String(filters.page));
      if (filters.take) params.set("take", String(filters.take));
      const qs = params.toString();
      const res = await api.get<PaginatedResponse<GovernmentBudget>>(
        `/api/gov-budget/appropriations${qs ? `?${qs}` : ""}`,
      );
      return res.data;
    },
    enabled: !!filters.fiscalYearId,
  });
}

export function useCreateGovernmentBudget() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      fiscalYearId: string;
      orgUnitId: string;
      programId: string;
      subProgramId?: string | null;
      functionalCode: string;
      economicCategory: string;
      initialAppropriation: number;
    }) => {
      const res = await api.post<GovernmentBudget>(
        "/api/gov-budget/appropriations",
        data,
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["gov-budget", "appropriations"] });
    },
  });
}

export function useUpdateGovernmentBudget() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ...data
    }: {
      id: string;
      functionalCode?: string;
      economicCategory?: string;
      initialAppropriation?: number;
    }) => {
      const res = await api.patch<GovernmentBudget>(
        `/api/gov-budget/appropriations/${id}`,
        data,
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["gov-budget", "appropriations"] });
    },
  });
}

export function useDeleteGovernmentBudget() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/api/gov-budget/appropriations/${id}`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["gov-budget", "appropriations"] });
    },
  });
}

// ─── Amendments ───────────────────────────────────────────────────────────────

export function useAmendments(govBudgetId: string | undefined) {
  return useQuery({
    queryKey: QK.amendments(govBudgetId ?? ""),
    queryFn: async () => {
      const res = await api.get<BudgetAmendment[]>(
        `/api/gov-budget/appropriations/${govBudgetId}/amendments`,
      );
      return res.data;
    },
    enabled: !!govBudgetId,
  });
}

export function useCreateAmendment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      govBudgetId: string;
      amount: number;
      justification: string;
      referenceDoc?: string | null;
    }) => {
      const { govBudgetId, ...body } = data;
      const res = await api.post<BudgetAmendment>(
        `/api/gov-budget/appropriations/${govBudgetId}/amendments`,
        body,
      );
      return res.data;
    },
    onSuccess: (_, { govBudgetId }) => {
      void qc.invalidateQueries({ queryKey: QK.amendments(govBudgetId) });
      void qc.invalidateQueries({ queryKey: ["gov-budget", "appropriations"] });
    },
  });
}

export function useApproveAmendment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      govBudgetId,
      amendmentId,
      reviewNote,
    }: {
      govBudgetId: string;
      amendmentId: string;
      reviewNote?: string;
    }) => {
      const res = await api.patch<BudgetAmendment>(
        `/api/gov-budget/appropriations/${govBudgetId}/amendments/${amendmentId}/approve`,
        { reviewNote },
      );
      return res.data;
    },
    onSuccess: (_, { govBudgetId }) => {
      void qc.invalidateQueries({ queryKey: QK.amendments(govBudgetId) });
      void qc.invalidateQueries({ queryKey: ["gov-budget", "appropriations"] });
    },
  });
}

export function useRejectAmendment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      govBudgetId,
      amendmentId,
      reviewNote,
    }: {
      govBudgetId: string;
      amendmentId: string;
      reviewNote?: string;
    }) => {
      const res = await api.patch<BudgetAmendment>(
        `/api/gov-budget/appropriations/${govBudgetId}/amendments/${amendmentId}/reject`,
        { reviewNote },
      );
      return res.data;
    },
    onSuccess: (_, { govBudgetId }) => {
      void qc.invalidateQueries({ queryKey: QK.amendments(govBudgetId) });
      void qc.invalidateQueries({ queryKey: ["gov-budget", "appropriations"] });
    },
  });
}
