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

/** Panduan pengisian per level hierarki COA (L1 Kelompok, L2 Golongan, L3 Akun). */
export const COA_LEVEL_GUIDES: Record<
  1 | 2 | 3,
  {
    title: string;
    subtitle: string;
    purpose: string;
    steps: string[];
    codeRules: string[];
    examples: { code: string; name: string; note?: string }[];
    tips: string[];
  }
> = {
  1: {
    title: "Level 1 — Kelompok",
    subtitle: "Klasifikasi utama akun (Aset, Beban, Pendapatan, dll.)",
    purpose:
      "Kelompok adalah akar hierarki COA. Tipe akun (Aset, Kewajiban, Modal, Pendapatan, Beban) ditentukan di level ini dan otomatis diwariskan ke sub-akun.",
    steps: [
      "Klik tombol **Kelompok Akun** di kanan atas halaman.",
      "Isi **kode 4 digit** — biasanya angka bulat ribuan (contoh: 5000).",
      "Isi **nama kelompok** yang mudah dikenali (contoh: Beban).",
      "Pilih **tipe akun** sesuai klasifikasi akuntansi.",
      "Simpan, lalu lanjutkan menambah golongan (L2) di bawah kelompok ini.",
    ],
    codeRules: [
      "Kode harus tepat 4 digit angka.",
      "Aset → 1xxx · Kewajiban → 2xxx · Modal → 3xxx · Pendapatan → 4xxx · Beban → 5xxx.",
      "Kelompok tidak bisa dipakai langsung di transaksi budget.",
    ],
    examples: [
      { code: "1000", name: "Aset" },
      { code: "4000", name: "Pendapatan" },
      { code: "5000", name: "Beban" },
    ],
    tips: [
      "Buat kelompok secukupnya — struktur standar sudah disediakan saat seed database.",
      "Sub-akun level 2 dan 3 otomatis mengikuti tipe kelompok induknya.",
    ],
  },
  2: {
    title: "Level 2 — Golongan",
    subtitle: "Pengelompokan di bawah kelompok (sub-kategori)",
    purpose:
      "Golongan memecah kelompok menjadi kategori yang lebih spesifik. Berguna untuk laporan dan navigasi, tetapi belum bisa diposting ke transaksi.",
    steps: [
      "Pada baris kelompok (L1), buka menu **⋯** → **Tambah sub-akun**.",
      "Isi **kode 4 digit** yang masih satu rumpun dengan induk (contoh: 5100 di bawah 5000).",
      "Isi **nama golongan** (contoh: Beban Operasional).",
      "Tipe akun mengikuti induk — tidak perlu dipilih ulang.",
      "Setelah golongan ada, tambahkan akun detail (L3) di bawahnya.",
    ],
    codeRules: [
      "Kode unik 4 digit; disarankan masih dalam rentang digit induk (5000 → 51xx, 52xx).",
      "Harus ditambahkan di bawah kelompok (L1), bukan langsung dari root.",
      "Golongan tidak muncul di dropdown transaksi budget.",
    ],
    examples: [
      { code: "5100", name: "Beban Operasional", note: "Induk: 5000 Beban" },
      { code: "5200", name: "Beban SDM", note: "Induk: 5000 Beban" },
      { code: "4100", name: "Pendapatan Operasional", note: "Induk: 4000 Pendapatan" },
    ],
    tips: [
      "Satu kelompok bisa punya banyak golongan.",
      "Nonaktifkan golongan jika tidak dipakai — sub-akun di bawahnya ikut tidak bisa diposting.",
    ],
  },
  3: {
    title: "Level 3 — Akun",
    subtitle: "Akun posting — dipakai di transaksi budget",
    purpose:
      "Hanya akun level 3 yang bisa dipilih saat membuat transaksi pemasukan atau pengeluaran. Inilah level paling detail dalam COA.",
    steps: [
      "Pada baris golongan (L2), buka menu **⋯** → **Tambah sub-akun**.",
      "Isi **kode 4 digit** spesifik (contoh: 5110 untuk Beban Listrik).",
      "Isi **nama akun** sesuai kebutuhan operasional.",
      "Pastikan status **Aktif** agar muncul di form transaksi budget.",
      "Saat buat transaksi, pilih akun ini di field **Akun COA**.",
    ],
    codeRules: [
      "Kode unik 4 digit; disarankan turunan langsung dari golongan (5100 → 5110, 5120).",
      "Harus berada di bawah golongan (L2) — maksimum 3 level hierarki.",
      "Transaksi pemasukan hanya menampilkan akun tipe Pendapatan; pengeluaran menampilkan Beban.",
    ],
    examples: [
      { code: "5110", name: "Beban Listrik & Air", note: "Induk: 5100 Beban Operasional" },
      { code: "5210", name: "Gaji & Tunjangan", note: "Induk: 5200 Beban SDM" },
      { code: "4110", name: "Pendapatan Jasa", note: "Induk: 4100 Pendapatan Operasional" },
    ],
    tips: [
      "Gunakan nama yang jelas agar approver mudah memahami transaksi.",
      "Akun yang sudah dipakai transaksi sebaiknya dinonaktifkan, bukan dihapus.",
      "Hapus hanya jika belum punya sub-akun dan belum pernah dipakai transaksi.",
    ],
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
