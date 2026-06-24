// ─── Constants ────────────────────────────────────────────────────────────────

export const UNIT_LEVELS = ["MINISTRY", "DG", "DIRECTORATE", "UNIT"] as const;
export type UnitLevel = (typeof UNIT_LEVELS)[number];

export const UNIT_LEVEL_LABELS: Record<UnitLevel, string> = {
  MINISTRY: "Kementerian",
  DG: "Direktorat Jenderal",
  DIRECTORATE: "Direktorat",
  UNIT: "Unit Eselon IV",
};

/** COFOG (Classification of the Functions of Government) — level 1 */
export const COFOG_FUNCTIONS = [
  { code: "01", label: "Pelayanan Umum Pemerintahan" },
  { code: "02", label: "Pertahanan" },
  { code: "03", label: "Ketertiban & Keamanan Umum" },
  { code: "04", label: "Ekonomi" },
  { code: "05", label: "Perlindungan Lingkungan Hidup" },
  { code: "06", label: "Perumahan & Fasilitas Umum" },
  { code: "07", label: "Kesehatan" },
  { code: "08", label: "Rekreasi, Budaya, & Agama" },
  { code: "09", label: "Pendidikan" },
  { code: "10", label: "Perlindungan Sosial" },
] as const;

export type CofogCode = (typeof COFOG_FUNCTIONS)[number]["code"];

export const ECONOMIC_CATEGORIES = [
  { code: "51", label: "Belanja Pegawai" },
  { code: "52", label: "Belanja Barang" },
  { code: "53", label: "Belanja Modal" },
  { code: "54", label: "Pembayaran Bunga Utang" },
  { code: "55", label: "Subsidi" },
  { code: "56", label: "Hibah" },
  { code: "57", label: "Bantuan Sosial" },
  { code: "58", label: "Belanja Lain-lain" },
] as const;

export type EconomicCategoryCode = (typeof ECONOMIC_CATEGORIES)[number]["code"];

export const FISCAL_YEAR_STATUSES = ["draft", "open", "closed"] as const;
export type FiscalYearStatus = (typeof FISCAL_YEAR_STATUSES)[number];

export const FISCAL_YEAR_STATUS_LABELS: Record<FiscalYearStatus, string> = {
  draft: "Draft",
  open: "Aktif",
  closed: "Ditutup",
};

export const AMENDMENT_STATUSES = ["pending", "approved", "rejected"] as const;
export type AmendmentStatus = (typeof AMENDMENT_STATUSES)[number];

export const AMENDMENT_STATUS_LABELS: Record<AmendmentStatus, string> = {
  pending: "Menunggu",
  approved: "Disetujui",
  rejected: "Ditolak",
};

// ─── Entity Types ─────────────────────────────────────────────────────────────

export type FiscalYear = {
  id: string;
  year: number;
  status: FiscalYearStatus;
  startDate: string;
  endDate: string;
  createdAt: string;
  updatedAt: string;
  _count?: { appropriations: number };
};

export type OrgUnit = {
  id: string;
  name: string;
  code: string;
  level: UnitLevel;
  parentId: string | null;
  parent?: { id: string; name: string; code: string } | null;
  children?: OrgUnit[];
  createdAt: string;
  updatedAt: string;
  _count?: { children: number; appropriations: number };
};

export type GovSubProgram = {
  id: string;
  code: string;
  name: string;
  programId: string;
  createdAt: string;
  updatedAt: string;
};

export type GovProgram = {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  subPrograms?: GovSubProgram[];
  _count?: { subPrograms: number; appropriations: number };
};

export type GovernmentBudget = {
  id: string;
  fiscalYearId: string;
  orgUnitId: string;
  programId: string;
  subProgramId: string | null;
  functionalCode: string; // COFOG code
  economicCategory: string;
  initialAppropriation: number;
  totalAmendments: number;
  finalAppropriation: number;
  realization: number;
  remaining: number;
  absorptionPct: number;
  createdAt: string;
  updatedAt: string;
  fiscalYear?: Pick<FiscalYear, "id" | "year" | "status">;
  orgUnit?: Pick<OrgUnit, "id" | "name" | "code" | "level">;
  program?: Pick<GovProgram, "id" | "code" | "name">;
  subProgram?: Pick<GovSubProgram, "id" | "code" | "name"> | null;
  _count?: { amendments: number };
};

export type BudgetAmendment = {
  id: string;
  govBudgetId: string;
  amount: number;
  justification: string;
  referenceDoc: string | null;
  status: AmendmentStatus;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy?: { id: string; name: string } | null;
  reviewedBy?: { id: string; name: string } | null;
  reviewedAt?: string | null;
};

// ─── Filter / Paginated response helpers ──────────────────────────────────────

export type GovBudgetFilters = {
  fiscalYearId?: string;
  orgUnitId?: string;
  economicCategory?: string;
  programId?: string;
  page?: number;
  take?: number;
};

export type PaginatedMeta = {
  total: number;
  page: number;
  take: number;
  pages: number;
};

export type PaginatedResponse<T> = {
  items: T[];
  meta: PaginatedMeta;
};
