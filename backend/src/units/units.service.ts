import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUnitDto } from './dto/create-unit.dto';
import { UpdateUnitDto } from './dto/update-unit.dto';

const unitSelect = {
  id: true,
  name: true,
  code: true,
  createdAt: true,
  _count: { select: { userUnits: true, primaryUsers: true } },
} as const;

@Injectable()
export class UnitsService {
  constructor(private readonly prisma: PrismaService) {}

  private assertAdmin(role: string) {
    if (role !== 'admin') throw new ForbiddenException();
  }

  private normalizeName(name: string): string {
    return name.trim().replace(/\s+/g, ' ');
  }

  private mapRow(row: {
    id: string;
    name: string;
    code: string | null;
    createdAt: Date;
    _count: { userUnits: number; primaryUsers: number };
  }) {
    return {
      id: row.id,
      name: row.name,
      code: row.code,
      createdAt: row.createdAt,
      memberCount: row._count.userUnits + row._count.primaryUsers,
    };
  }

  async list(_actorRole: string) {
    const rows = await this.prisma.unit.findMany({
      select: unitSelect,
      orderBy: { name: 'asc' },
    });
    return rows.map((r) => this.mapRow(r));
  }

  async create(actorRole: string, dto: CreateUnitDto) {
    this.assertAdmin(actorRole);
    const name = this.normalizeName(dto.name);
    if (!name) throw new BadRequestException('Nama unit wajib diisi.');
    const code = dto.code?.trim() || null;
    try {
      const row = await this.prisma.unit.create({
        data: { name, code },
        select: unitSelect,
      });
      return this.mapRow(row);
    } catch {
      throw new ConflictException('Unit dengan nama tersebut sudah ada.');
    }
  }

  async update(actorRole: string, id: string, dto: UpdateUnitDto) {
    this.assertAdmin(actorRole);
    const existing = await this.prisma.unit.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException();
    const name =
      dto.name !== undefined ? this.normalizeName(dto.name) : undefined;
    if (name !== undefined && !name) {
      throw new BadRequestException('Nama unit wajib diisi.');
    }
    try {
      const row = await this.prisma.unit.update({
        where: { id },
        data: {
          ...(name !== undefined ? { name } : {}),
          ...(dto.code !== undefined ? { code: dto.code?.trim() || null } : {}),
        },
        select: unitSelect,
      });
      return this.mapRow(row);
    } catch {
      throw new ConflictException('Unit dengan nama tersebut sudah ada.');
    }
  }

  async remove(actorRole: string, id: string) {
    this.assertAdmin(actorRole);
    const existing = await this.prisma.unit.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException();
    await this.prisma.unit.delete({ where: { id } });
    return { ok: true };
  }
}
