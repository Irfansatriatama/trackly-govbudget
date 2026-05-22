import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { withConnectionLimit } from './db-url.util';

function parsePositiveInt(
  env: string | undefined,
  fallback: number,
  min = 1,
): number {
  const n = Number(env);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.floor(n));
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    const raw = process.env.DATABASE_URL;
    const limit = Math.min(
      20,
      parsePositiveInt(process.env.PRISMA_CONNECTION_LIMIT, 5),
    );
    const poolTimeout = parsePositiveInt(process.env.PRISMA_POOL_TIMEOUT, 30);
    const url = withConnectionLimit(raw, limit, poolTimeout) ?? raw;
    super({
      ...(url && url !== raw ? { datasources: { db: { url } } } : {}),
      transactionOptions: {
        maxWait: parsePositiveInt(process.env.PRISMA_TRANSACTION_MAX_WAIT, 10_000),
        timeout: parsePositiveInt(process.env.PRISMA_TRANSACTION_TIMEOUT, 30_000),
      },
    });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
