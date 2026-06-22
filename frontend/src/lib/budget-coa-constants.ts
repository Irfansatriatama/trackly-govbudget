export const BUDGET_ACCOUNT_TYPES = [
  { value: "asset", label: "Aset" },
  { value: "liability", label: "Kewajiban" },
  { value: "equity", label: "Modal" },
  { value: "income", label: "Pendapatan" },
  { value: "expense", label: "Beban" },
] as const;

/** Panduan singkat per tipe — ditampilkan saat tambah kelompok akun (L1). */
export const BUDGET_ACCOUNT_TYPE_GUIDES: Record<
  string,
  {
    description: string;
    codeHint: string;
    example: string;
    usedFor: string;
  }
> = {
  asset: {
    description: "Harta atau sumber daya yang dimiliki organisasi.",
    codeHint: "Biasanya kode 1xxx (contoh: 1000, 1100).",
    example: "Kas, Bank, Peralatan, Inventaris",
    usedFor: "Neraca — bagian aktiva",
  },
  liability: {
    description: "Kewajiban atau utang yang harus dibayar.",
    codeHint: "Biasanya kode 2xxx (contoh: 2000, 2100).",
    example: "Utang usaha, Utang gaji, Utang bank",
    usedFor: "Neraca — bagian pasiva",
  },
  equity: {
    description: "Modal atau kepemilikan pemilik/atase organisasi.",
    codeHint: "Biasanya kode 3xxx (contoh: 3000, 3100).",
    example: "Modal disetor, Modal awal, Laba ditahan",
    usedFor: "Neraca — bagian ekuitas",
  },
  income: {
    description: "Pemasukan dari aktivitas operasional atau lainnya.",
    codeHint: "Biasanya kode 4xxx (contoh: 4000, 4110).",
    example: "Pendapatan jasa, Pendapatan lain-lain",
    usedFor: "Laba Rugi — dipakai transaksi Pemasukan",
  },
  expense: {
    description: "Pengeluaran untuk operasional atau kegiatan organisasi.",
    codeHint: "Biasanya kode 5xxx (contoh: 5000, 5110).",
    example: "Beban listrik, Gaji, Sewa, ATK",
    usedFor: "Laba Rugi — dipakai transaksi Pengeluaran",
  },
};

export const BUDGET_NORMAL_BALANCES = [
  { value: "debit", label: "Debit" },
  { value: "credit", label: "Kredit" },
] as const;

export function budgetAccountTypeLabel(value: string) {
  return BUDGET_ACCOUNT_TYPES.find((t) => t.value === value)?.label ?? value;
}

export function budgetNormalBalanceLabel(value: string) {
  return BUDGET_NORMAL_BALANCES.find((b) => b.value === value)?.label ?? value;
}

export type BudgetAccountRow = {
  id: string;
  code: string;
  name: string;
  parentId: string | null;
  level: number;
  accountType: string;
  normalBalance: string;
  isActive: boolean;
  isSystem: boolean;
  sortOrder: number;
  parent?: { id: string; code: string; name: string } | null;
  children?: BudgetAccountTreeNode[];
};

export type BudgetAccountTreeNode = BudgetAccountRow & {
  children: BudgetAccountTreeNode[];
};

export function budgetAccountDisplayLabel(
  code: string,
  accounts?: Pick<BudgetAccountRow, "code" | "name">[],
) {
  const acc = accounts?.find((a) => a.code === code);
  if (acc) return `${acc.code} · ${acc.name}`;
  return code;
}

/** Map transaction type to COA account types for postable dropdown. */
export function coaAccountTypesForTransaction(type: string) {
  return type === "income" ? ["income"] : ["expense"];
}
