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

main()
  .then(() => prisma.$disconnect())
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
