import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  buildListMeta,
  parseListPage,
  parseListPageSize,
} from '../common/list-pagination';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ClientsService {
  constructor(private readonly prisma: PrismaService) {}

  list() {
    return this.prisma.client.findMany({
      where: { deletedAt: null },
      orderBy: { companyName: 'asc' },
    });
  }

  private buildClientListOrderBy(
    sortBy?: string,
    sortDir?: string,
  ): Prisma.ClientOrderByWithRelationInput {
    const dir = sortDir === 'desc' ? 'desc' : 'asc';
    const allowed = new Set([
      'companyName',
      'contactPerson',
      'contactEmail',
      'industry',
      'status',
      'createdAt',
    ]);
    if (sortBy && allowed.has(sortBy)) {
      return { [sortBy]: dir } as Prisma.ClientOrderByWithRelationInput;
    }
    return { companyName: 'asc' };
  }

  async listPaged(q: {
    page?: string;
    take?: string;
    search?: string;
    status?: string;
    industry?: string;
    sortBy?: string;
    sortDir?: string;
  }) {
    const page = parseListPage(q.page);
    const take = parseListPageSize(q.take);
    const where: Prisma.ClientWhereInput = { deletedAt: null };
    if (q.status?.trim()) where.status = q.status.trim();
    if (q.industry?.trim()) where.industry = q.industry.trim();
    const s = q.search?.trim();
    if (s) {
      where.OR = [
        { companyName: { contains: s, mode: 'insensitive' } },
        { contactPerson: { contains: s, mode: 'insensitive' } },
        { contactEmail: { contains: s, mode: 'insensitive' } },
      ];
    }
    const orderBy = this.buildClientListOrderBy(q.sortBy, q.sortDir);
    const [total, data] = await this.prisma.$transaction([
      this.prisma.client.count({ where }),
      this.prisma.client.findMany({
        where,
        orderBy,
        skip: (page - 1) * take,
        take,
      }),
    ]);
    return { data, meta: buildListMeta(total, page, take) };
  }

  create(body: Record<string, unknown>) {
    return this.prisma.client.create({
      data: {
        companyName: body.companyName as string,
        industry: body.industry as string | undefined,
        contactPerson: body.contactPerson as string | undefined,
        contactEmail: body.contactEmail as string | undefined,
        contactPhone: body.contactPhone as string | undefined,
        address: body.address as string | undefined,
        website: body.website as string | undefined,
        notes: body.notes as string | undefined,
        logo: body.logo as string | undefined,
        status: (body.status as string) ?? 'active',
      },
    });
  }

  get(id: string) {
    return this.prisma.client.findFirstOrThrow({
      where: { id, deletedAt: null },
    });
  }

  update(id: string, body: Record<string, unknown>) {
    const data: Record<string, unknown> = { ...body };
    if (data.logo === '') {
      data.logo = null;
    }
    return this.prisma.client.update({
      where: { id },
      data: data as object,
    });
  }

  async remove(id: string) {
    await this.prisma.client.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    return { ok: true };
  }
}
