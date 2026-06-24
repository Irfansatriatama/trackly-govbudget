import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api/client";

// --- Types ---

export interface GovDashboardSummary {
  totalPaguFinal: number;
  totalRealisasi: number;
  sisaAnggaran: number;
  pctSerapan: number;
  menungguPersetujuan: number;
}

export interface AbsorptionByCategory {
  categoryCode: string;
  categoryName: string;
  paguFinal: number;
  realisasi: number;
  pctSerapan: number;
}

export interface AbsorptionByProgram {
  programCode: string;
  programName: string;
  paguFinal: number;
  realisasi: number;
  pctSerapan: number;
}

export interface MonthlyTrendPoint {
  month: string; // "2025-01"
  expense: number;
  income: number;
}

export interface FiscalYear {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
}

export interface OrgUnit {
  id: string;
  code: string;
  name: string;
  parentId: string | null;
  level: number;
}

export interface UnitBreakdownRow {
  orgUnitId: string;
  orgUnitCode: string;
  orgUnitName: string;
  paguFinal: number;
  realisasi: number;
  sisaAnggaran: number;
  pctSerapan: number;
}

// --- Hooks ---

export function useGovDashboardSummary(
  fiscalYearId: string,
  orgUnitId?: string,
) {
  return useQuery({
    queryKey: ["gov-budget", "dashboard", "summary", fiscalYearId, orgUnitId],
    queryFn: async () => {
      const params = new URLSearchParams({ fiscalYearId });
      if (orgUnitId) params.set("orgUnitId", orgUnitId);
      const res = await api.get<GovDashboardSummary>(
        `/api/gov-budget/dashboard/summary?${params}`,
      );
      return res.data;
    },
    enabled: !!fiscalYearId,
  });
}

export function useAbsorptionByCategory(
  fiscalYearId: string,
  orgUnitId?: string,
) {
  return useQuery({
    queryKey: ["gov-budget", "dashboard", "by-category", fiscalYearId, orgUnitId],
    queryFn: async () => {
      const params = new URLSearchParams({ fiscalYearId });
      if (orgUnitId) params.set("orgUnitId", orgUnitId);
      const res = await api.get<AbsorptionByCategory[]>(
        `/api/gov-budget/dashboard/by-category?${params}`,
      );
      return res.data;
    },
    enabled: !!fiscalYearId,
  });
}

export function useAbsorptionByProgram(
  fiscalYearId: string,
  orgUnitId?: string,
) {
  return useQuery({
    queryKey: ["gov-budget", "dashboard", "by-program", fiscalYearId, orgUnitId],
    queryFn: async () => {
      const params = new URLSearchParams({ fiscalYearId });
      if (orgUnitId) params.set("orgUnitId", orgUnitId);
      const res = await api.get<AbsorptionByProgram[]>(
        `/api/gov-budget/dashboard/by-program?${params}`,
      );
      return res.data;
    },
    enabled: !!fiscalYearId,
  });
}

export function useMonthlyTrend(fiscalYearId: string, orgUnitId?: string) {
  return useQuery({
    queryKey: ["gov-budget", "dashboard", "monthly-trend", fiscalYearId, orgUnitId],
    queryFn: async () => {
      const params = new URLSearchParams({ fiscalYearId });
      if (orgUnitId) params.set("orgUnitId", orgUnitId);
      const res = await api.get<MonthlyTrendPoint[]>(
        `/api/gov-budget/dashboard/monthly-trend?${params}`,
      );
      return res.data;
    },
    enabled: !!fiscalYearId,
  });
}

export function useFiscalYears() {
  return useQuery({
    queryKey: ["gov-budget", "fiscal-years"],
    queryFn: async () => {
      const res = await api.get<FiscalYear[]>("/api/gov-budget/fiscal-years");
      return res.data;
    },
  });
}

export function useOrgUnits(fiscalYearId?: string) {
  return useQuery({
    queryKey: ["gov-budget", "org-units", fiscalYearId],
    queryFn: async () => {
      const params = fiscalYearId
        ? new URLSearchParams({ fiscalYearId })
        : new URLSearchParams();
      const res = await api.get<OrgUnit[]>(
        `/api/gov-budget/org-units?${params}`,
      );
      return res.data;
    },
  });
}

export function useUnitBreakdown(fiscalYearId: string, orgUnitId?: string) {
  return useQuery({
    queryKey: ["gov-budget", "dashboard", "unit-breakdown", fiscalYearId, orgUnitId],
    queryFn: async () => {
      const params = new URLSearchParams({ fiscalYearId });
      if (orgUnitId) params.set("orgUnitId", orgUnitId);
      const res = await api.get<UnitBreakdownRow[]>(
        `/api/gov-budget/dashboard/unit-breakdown?${params}`,
      );
      return res.data;
    },
    enabled: !!fiscalYearId,
  });
}
