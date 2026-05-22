import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCompanyDto } from './dto/create-company.dto';
import { UpdateCompanyDto } from './dto/update-company.dto';

const companySelect = {
  id: true,
  name: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class CompaniesService {
  constructor(private readonly prisma: PrismaService) {}

  private assertAdmin(role: string) {
    if (role !== 'admin') throw new ForbiddenException();
  }

  private normalizeName(name: string): string {
    return name.trim().replace(/\s+/g, ' ');
  }

  private async findActiveByNameInsensitive(name: string, excludeId?: string) {
    const normalized = this.normalizeName(name);
    const rows = await this.prisma.company.findMany({
      where: { deletedAt: null, ...(excludeId ? { id: { not: excludeId } } : {}) },
      select: { id: true, name: true },
    });
    return rows.find(
      (r) => r.name.trim().toLowerCase() === normalized.toLowerCase(),
    );
  }

  async list(actorRole: string) {
    this.assertAdmin(actorRole);
    return this.prisma.company.findMany({
      where: { deletedAt: null },
      select: companySelect,
      orderBy: { name: 'asc' },
    });
  }

  /** Active company names for non-client member dropdown. */
  async listActiveNames(actorRole: string): Promise<string[]> {
    this.assertAdmin(actorRole);
    const rows = await this.prisma.company.findMany({
      where: { deletedAt: null },
      select: { name: true },
      orderBy: { name: 'asc' },
    });
    return rows.map((r) => r.name.trim()).filter(Boolean);
  }

  /** Company master + Client.companyName for import template & filters. */
  async listMergedImportCompanyNames(): Promise<string[]> {
    const [companies, clients] = await Promise.all([
      this.prisma.company.findMany({
        where: { deletedAt: null },
        select: { name: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.client.findMany({
        where: { deletedAt: null },
        select: { companyName: true },
        orderBy: { companyName: 'asc' },
      }),
    ]);
    const out: string[] = [];
    const seen = new Set<string>();
    for (const source of [
      ...companies.map((r) => r.name),
      ...clients.map((r) => r.companyName),
    ]) {
      const c = source?.trim();
      if (!c) continue;
      const key = c.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(c);
    }
    return out.sort((a, b) => a.localeCompare(b, 'id'));
  }

  /** Case-insensitive lookup for import / validation (non-client). */
  async buildActiveCompanyNameLookup(): Promise<Map<string, string>> {
    const rows = await this.prisma.company.findMany({
      where: { deletedAt: null },
      select: { name: true },
    });
    const map = new Map<string, string>();
    for (const row of rows) {
      const name = row.name.trim();
      if (name) map.set(name.toLowerCase(), name);
    }
    return map;
  }

  async assertCompanyAllowedForNonClient(
    company: string | undefined | null,
  ): Promise<string | undefined> {
    const trimmed = company?.trim();
    if (!trimmed) return undefined;
    const lookup = await this.buildActiveCompanyNameLookup();
    const canonical = lookup.get(trimmed.toLowerCase());
    if (!canonical) {
      throw new BadRequestException(
        `Company "${trimmed}" tidak ditemukan. Kelola daftar company terlebih dahulu.`,
      );
    }
    return canonical;
  }

  async create(actorRole: string, dto: CreateCompanyDto) {
    this.assertAdmin(actorRole);
    const name = this.normalizeName(dto.name);
    if (!name) throw new BadRequestException('Nama company wajib diisi');
    const dup = await this.findActiveByNameInsensitive(name);
    if (dup) {
      throw new ConflictException('Company dengan nama tersebut sudah ada');
    }
    return this.prisma.company.create({
      data: { name },
      select: companySelect,
    });
  }

  async update(actorRole: string, id: string, dto: UpdateCompanyDto) {
    this.assertAdmin(actorRole);
    const name = this.normalizeName(dto.name);
    if (!name) throw new BadRequestException('Nama company wajib diisi');
    const existing = await this.prisma.company.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, name: true },
    });
    if (!existing) throw new NotFoundException();
    const dup = await this.findActiveByNameInsensitive(name, id);
    if (dup) {
      throw new ConflictException('Company dengan nama tersebut sudah ada');
    }
    const oldName = existing.name.trim();
    return this.prisma.$transaction(async (tx) => {
      if (oldName.toLowerCase() !== name.toLowerCase()) {
        await tx.user.updateMany({
          where: {
            deletedAt: null,
            role: { not: 'client' },
            company: { equals: oldName, mode: 'insensitive' },
          },
          data: { company: name },
        });
      }
      return tx.company.update({
        where: { id },
        data: { name },
        select: companySelect,
      });
    });
  }

  async remove(actorRole: string, id: string) {
    this.assertAdmin(actorRole);
    const existing = await this.prisma.company.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, name: true },
    });
    if (!existing) throw new NotFoundException();
    const inUse = await this.prisma.user.count({
      where: {
        deletedAt: null,
        role: { not: 'client' },
        company: { equals: existing.name.trim(), mode: 'insensitive' },
      },
    });
    if (inUse > 0) {
      throw new BadRequestException(
        `Company masih dipakai oleh ${inUse} member. Pindahkan member terlebih dahulu.`,
      );
    }
    await this.prisma.company.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    return { ok: true };
  }

  /** Seed from distinct non-client user.company values. */
  async seedFromExistingUsers(): Promise<number> {
    const rows = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        role: { not: 'client' },
        company: { not: null },
      },
      select: { company: true },
      distinct: ['company'],
    });
    let created = 0;
    for (const row of rows) {
      const name = row.company?.trim();
      if (!name) continue;
      const dup = await this.findActiveByNameInsensitive(name);
      if (dup) continue;
      await this.prisma.company.create({ data: { name } });
      created += 1;
    }
    return created;
  }
}
