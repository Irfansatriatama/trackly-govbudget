/** Default 3-level Chart of Accounts seed data. */
export type CoaSeedRow = {
  code: string;
  name: string;
  parentCode?: string;
  accountType: string;
  normalBalance: string;
  sortOrder: number;
};

export const DEFAULT_COA: CoaSeedRow[] = [
  // Level 1 — Kelompok
  { code: '1000', name: 'Aset', accountType: 'asset', normalBalance: 'debit', sortOrder: 1000 },
  { code: '2000', name: 'Kewajiban', accountType: 'liability', normalBalance: 'credit', sortOrder: 2000 },
  { code: '3000', name: 'Modal', accountType: 'equity', normalBalance: 'credit', sortOrder: 3000 },
  { code: '4000', name: 'Pendapatan', accountType: 'income', normalBalance: 'credit', sortOrder: 4000 },
  { code: '5000', name: 'Beban', accountType: 'expense', normalBalance: 'debit', sortOrder: 5000 },

  // Level 2 — Golongan (Aset)
  { code: '1100', name: 'Aset Lancar', parentCode: '1000', accountType: 'asset', normalBalance: 'debit', sortOrder: 1100 },
  { code: '1200', name: 'Aset Tetap', parentCode: '1000', accountType: 'asset', normalBalance: 'debit', sortOrder: 1200 },

  // Level 3 — Akun (Aset)
  { code: '1110', name: 'Kas', parentCode: '1100', accountType: 'asset', normalBalance: 'debit', sortOrder: 1110 },
  { code: '1120', name: 'Bank', parentCode: '1100', accountType: 'asset', normalBalance: 'debit', sortOrder: 1120 },
  { code: '1210', name: 'Peralatan & Inventaris', parentCode: '1200', accountType: 'asset', normalBalance: 'debit', sortOrder: 1210 },

  // Level 2 — Kewajiban
  { code: '2100', name: 'Kewajiban Lancar', parentCode: '2000', accountType: 'liability', normalBalance: 'credit', sortOrder: 2100 },
  { code: '2110', name: 'Utang Usaha', parentCode: '2100', accountType: 'liability', normalBalance: 'credit', sortOrder: 2110 },

  // Level 2 — Modal
  { code: '3100', name: 'Modal Disetor', parentCode: '3000', accountType: 'equity', normalBalance: 'credit', sortOrder: 3100 },
  { code: '3110', name: 'Modal Awal', parentCode: '3100', accountType: 'equity', normalBalance: 'credit', sortOrder: 3110 },

  // Level 2 — Pendapatan
  { code: '4100', name: 'Pendapatan Operasional', parentCode: '4000', accountType: 'income', normalBalance: 'credit', sortOrder: 4100 },
  { code: '4200', name: 'Pendapatan Lain-lain', parentCode: '4000', accountType: 'income', normalBalance: 'credit', sortOrder: 4200 },

  // Level 3 — Pendapatan
  { code: '4110', name: 'Pendapatan Jasa', parentCode: '4100', accountType: 'income', normalBalance: 'credit', sortOrder: 4110 },
  { code: '4210', name: 'Pendapatan Lain-lain', parentCode: '4200', accountType: 'income', normalBalance: 'credit', sortOrder: 4210 },

  // Level 2 — Beban
  { code: '5100', name: 'Beban Operasional', parentCode: '5000', accountType: 'expense', normalBalance: 'debit', sortOrder: 5100 },
  { code: '5200', name: 'Beban SDM', parentCode: '5000', accountType: 'expense', normalBalance: 'debit', sortOrder: 5200 },
  { code: '5300', name: 'Beban Perjalanan Dinas', parentCode: '5000', accountType: 'expense', normalBalance: 'debit', sortOrder: 5300 },
  { code: '5400', name: 'Beban Aset & Inventaris', parentCode: '5000', accountType: 'expense', normalBalance: 'debit', sortOrder: 5400 },
  { code: '5900', name: 'Beban Lain-lain', parentCode: '5000', accountType: 'expense', normalBalance: 'debit', sortOrder: 5900 },

  // Level 3 — Beban
  { code: '5110', name: 'Beban Listrik & Air', parentCode: '5100', accountType: 'expense', normalBalance: 'debit', sortOrder: 5110 },
  { code: '5120', name: 'Beban Sewa Kantor', parentCode: '5100', accountType: 'expense', normalBalance: 'debit', sortOrder: 5120 },
  { code: '5130', name: 'Beban ATK & Supplies', parentCode: '5100', accountType: 'expense', normalBalance: 'debit', sortOrder: 5130 },
  { code: '5210', name: 'Gaji & Tunjangan', parentCode: '5200', accountType: 'expense', normalBalance: 'debit', sortOrder: 5210 },
  { code: '5220', name: 'Training & Pengembangan', parentCode: '5200', accountType: 'expense', normalBalance: 'debit', sortOrder: 5220 },
  { code: '5310', name: 'Transport & Akomodasi', parentCode: '5300', accountType: 'expense', normalBalance: 'debit', sortOrder: 5310 },
  { code: '5410', name: 'Pembelian Aset', parentCode: '5400', accountType: 'expense', normalBalance: 'debit', sortOrder: 5410 },
  { code: '5910', name: 'Beban Lain-lain', parentCode: '5900', accountType: 'expense', normalBalance: 'debit', sortOrder: 5910 },
];
