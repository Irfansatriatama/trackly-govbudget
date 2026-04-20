import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { withConnectionLimit } from './db-url.util';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    const raw = process.env.DATABASE_URL;
    const limit = Math.min(
      20,
      Math.max(1, Number(process.env.PRISMA_CONNECTION_LIMIT ?? 3) || 3),
    );
    const url = withConnectionLimit(raw, limit) ?? raw;
    super(
      url && url !== raw
        ? { datasources: { db: { url } } }
        : undefined,
    );
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
