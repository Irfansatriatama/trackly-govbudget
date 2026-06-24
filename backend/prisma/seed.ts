import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { auth } from '../src/auth/auth';
import { DEFAULT_COA } from './seed-coa';

const prisma = new PrismaClient();

async function seedCoa() {  const idByCode = new Map<string, string>();

  const level1 = DEFAULT_COA.filter((r) => !r.parentCode);
  const level2 = DEFAULT_COA.filter((r) => r.parentCode && level1.some((l) => l.code === r.parentCode));
  const level3 = DEFAULT_COA.filter((r) => r.parentCode && level2.some((l) => l.code === r.parentCode));

  for (const row of level1) {
    const acc = await prisma.budgetAccount.upsert({
      where: { code: row.code },
      create: {
        code: row.code,
        name: row.name,
        level: 1,
        accountType: row.accountType,
        normalBalance: row.normalBalance,
        sortOrder: row.sortOrder,
        isSystem: true,
        isActive: true,
      },
      update: { name: row.name },
    });
    idByCode.set(row.code, acc.id);
  }

  for (const row of level2) {
    const parentId = idByCode.get(row.parentCode!);
    if (!parentId) continue;
    const acc = await prisma.budgetAccount.upsert({
      where: { code: row.code },
      create: {
        code: row.code,
        name: row.name,
        parentId,
        level: 2,
        accountType: row.accountType,
        normalBalance: row.normalBalance,
        sortOrder: row.sortOrder,
        isSystem: true,
        isActive: true,
      },
      update: { name: row.name, parentId },
    });
    idByCode.set(row.code, acc.id);
  }

  for (const row of level3) {
    const parentId = idByCode.get(row.parentCode!);
    if (!parentId) continue;
    await prisma.budgetAccount.upsert({
      where: { code: row.code },
      create: {
        code: row.code,
        name: row.name,
        parentId,
        level: 3,
        accountType: row.accountType,
        normalBalance: row.normalBalance,
        sortOrder: row.sortOrder,
        isSystem: true,
        isActive: true,
      },
      update: { name: row.name, parentId },
    });
  }
}

async function main() {
  const existing = await prisma.user.findFirst({
    where: { username: 'admin' },
    select: { id: true },
  });
  if (!existing) {
    await auth.api.signUpEmail({
      body: {
        email: 'admin@simpro.id',
        name: 'Administrator',
        password: 'Admin@123',
        username: 'admin',
        role: 'admin',
        status: 'active',
      },
    });
  }

  const defaults: [string, string][] = [
    ['system_name', 'SIMPRO'],
    ['currency', 'IDR'],
    ['currency_symbol', 'Rp'],
    ['timezone', 'Asia/Jakarta'],
    ['date_format', 'DD/MM/YYYY'],
    ['hourly_rate', '0'],
    ['tax_rate', '11'],
  ];
  for (const [key, value] of defaults) {
    await prisma.setting.upsert({
      where: { key },
      create: { key, value },
      update: {},
    });
  }

  await seedCoa();
  await seedFiscalYears();
  await seedPrograms();
  await seedOrgUnits();
  await seedEconomicCategoryCoa();

  const existingCompanies = await prisma.company.findMany({
    where: { deletedAt: null },
    select: { name: true },
  });
  const seen = new Set(
    existingCompanies.map((c) => c.name.trim().toLowerCase()),
  );
  const userCompanies = await prisma.user.findMany({
    where: {
      deletedAt: null,
      role: { not: 'client' },
      company: { not: null },
    },
    select: { company: true },
    distinct: ['company'],
  });
  for (const row of userCompanies) {
    const name = row.company?.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    await prisma.company.create({ data: { name } });
  }
}

// ─── Gov Budget seed helpers ────────────────────────────────────────────────

async function seedFiscalYears() {
  const years: { year: number; status: string }[] = [
    { year: 2024, status: 'closed' },
    { year: 2025, status: 'active' },
    { year: 2026, status: 'draft' },
  ];
  for (const row of years) {
    await prisma.fiscalYear.upsert({
      where: { year: row.year },
      create: {
        year: row.year,
        status: row.status,
        startDate: new Date(`${row.year}-01-01`),
        endDate: new Date(`${row.year}-12-31`),
      },
      update: { status: row.status },
    });
  }
}

async function seedPrograms() {
  const programs: {
    code: string;
    name: string;
    subPrograms?: { code: string; name: string }[];
  }[] = [
    { code: '026', name: 'Roads / ESTRADA (Jalan)' },
    { code: '028', name: 'Housing & Urban / PERUMAHAN' },
    {
      code: '510',
      name: 'General Services / SERVIÇOS GERAIS',
      subPrograms: [
        { code: '510-BV', name: 'Sub-Program BV' },
        { code: '510-JI', name: 'Sub-Program JI' },
      ],
    },
    { code: '798', name: 'Water Supply / ABASTECIMENTO DE ÁGUA' },
    { code: '802', name: 'Sanitation / SANEAMENTO' },
    { code: 'A25', name: 'Laboratory / LABORATÓRIO' },
  ];

  for (const prog of programs) {
    const record = await prisma.govProgram.upsert({
      where: { code: prog.code },
      create: { code: prog.code, name: prog.name },
      update: { name: prog.name },
    });
    if (prog.subPrograms) {
      for (const sub of prog.subPrograms) {
        await prisma.govSubProgram.upsert({
          where: { code: sub.code },
          create: { programId: record.id, code: sub.code, name: sub.name },
          update: { name: sub.name, programId: record.id },
        });
      }
    }
  }
}

async function seedOrgUnits() {
  // Helper: upsert a unit and return its id
  async function upsertUnit(params: {
    name: string;
    code: string;
    level: string;
    parentId?: string;
    sortOrder?: number;
  }): Promise<string> {
    const rec = await prisma.unit.upsert({
      where: { name: params.name },
      create: {
        name: params.name,
        code: params.code,
        level: params.level,
        parentId: params.parentId,
        sortOrder: params.sortOrder ?? 0,
        isActive: true,
      },
      update: {
        code: params.code,
        level: params.level,
        parentId: params.parentId,
      },
    });
    return rec.id;
  }

  // Ministry
  const mopId = await upsertUnit({
    name: 'Ministry of Public Works',
    code: 'MOP',
    level: 'ministry',
    sortOrder: 1,
  });

  // DG: DGAF
  const dgafId = await upsertUnit({
    name: 'Direktorat Jenderal Administrasi & Keuangan',
    code: 'DGAF',
    level: 'dg',
    parentId: mopId,
    sortOrder: 10,
  });
  await upsertUnit({
    name: 'Direcção Nacional de Administração Geral e Património',
    code: 'DNAGP',
    level: 'directorate',
    parentId: dgafId,
    sortOrder: 11,
  });
  await upsertUnit({
    name: 'Direcção Nacional de Recursos Humanos',
    code: 'DNRH',
    level: 'directorate',
    parentId: dgafId,
    sortOrder: 12,
  });
  await upsertUnit({
    name: 'Direcção Nacional de Aprovisionamento',
    code: 'DNA',
    level: 'directorate',
    parentId: dgafId,
    sortOrder: 13,
  });

  // DG: DGHU
  const dghuId = await upsertUnit({
    name: 'Direktorat Jenderal Perumahan & Urbanisme',
    code: 'DGHU',
    level: 'dg',
    parentId: mopId,
    sortOrder: 20,
  });
  await upsertUnit({
    name: 'Direcção Nacional de Habitação',
    code: 'DNH',
    level: 'directorate',
    parentId: dghuId,
    sortOrder: 21,
  });
  await upsertUnit({
    name: 'Direcção Nacional de Urbanismo',
    code: 'DNU',
    level: 'directorate',
    parentId: dghuId,
    sortOrder: 22,
  });

  // DG: DGEPPCC
  const dgeppccId = await upsertUnit({
    name: 'Direktorat Jenderal Estradas, Pontes, Portos, Comunicações e Construção',
    code: 'DGEPPCC',
    level: 'dg',
    parentId: mopId,
    sortOrder: 30,
  });
  await upsertUnit({
    name: 'Direcção Nacional de Construção e Vias Rurais',
    code: 'DNCVR',
    level: 'directorate',
    parentId: dgeppccId,
    sortOrder: 31,
  });
  await upsertUnit({
    name: 'Direcção Nacional de Planeamento e Projectos de Desenvolvimento',
    code: 'DNPPD',
    level: 'directorate',
    parentId: dgeppccId,
    sortOrder: 32,
  });

  // DG: DGREAS
  const dgreasId = await upsertUnit({
    name: 'Direktorat Jenderal Recursos de Água e Saneamento',
    code: 'DGREAS',
    level: 'dg',
    parentId: mopId,
    sortOrder: 40,
  });
  await upsertUnit({
    name: 'Direcção Nacional de Recursos de Água',
    code: 'DNRE',
    level: 'directorate',
    parentId: dgreasId,
    sortOrder: 41,
  });
  await upsertUnit({
    name: 'Direcção Nacional de Recursos de Água e Saneamento',
    code: 'DNRAS',
    level: 'directorate',
    parentId: dgreasId,
    sortOrder: 42,
  });
}

async function seedEconomicCategoryCoa() {
  const entries: {
    code: string;
    name: string;
    accountType: string;
    normalBalance: string;
  }[] = [
    {
      code: '1100',
      name: 'Gaji & Tunjangan (Kat. 11)',
      accountType: 'expense',
      normalBalance: 'debit',
    },
    {
      code: '1200',
      name: 'Barang & Jasa (Kat. 12)',
      accountType: 'expense',
      normalBalance: 'debit',
    },
    {
      code: '1310',
      name: 'Modal Kecil (Kat. 13.1)',
      accountType: 'asset',
      normalBalance: 'debit',
    },
    {
      code: '1320',
      name: 'Modal Pembangunan (Kat. 13.2)',
      accountType: 'asset',
      normalBalance: 'debit',
    },
    {
      code: '1421',
      name: 'Transfer Publik (Kat. 14-21)',
      accountType: 'expense',
      normalBalance: 'debit',
    },
  ];

  for (const row of entries) {
    await prisma.budgetAccount.upsert({
      where: { code: row.code },
      create: {
        code: row.code,
        name: row.name,
        level: 1,
        accountType: row.accountType,
        normalBalance: row.normalBalance,
        isSystem: true,
        isActive: true,
        sortOrder: 0,
      },
      update: { name: row.name },
    });
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
