import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateOrgUnitDto, OrgUnitTreeDto, UpdateOrgUnitDto } from './org-unit.dto';

type Actor = { id: string; name: string; role: string };

type RawUnit = {
  id: string;
  name: string;
  code: string | null;
  level: string | null;
  parentId: string | null;
  sortOrder: number;
  isActive: boolean;
  createdAt: Date;
};

function buildTree(units: RawUnit[], parentId: string | null = null): OrgUnitTreeDto[] {
  return units
    .filter((u) => u.parentId === parentId)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
    .map((u) => ({
      ...u,
      children: buildTree(units, u.id),
    }));
}

@Injectable()
export class OrgUnitService {
  constructor(private readonly prisma: PrismaService) {}

  async getTree(): Promise<OrgUnitTreeDto[]> {
    const units = await this.prisma.unit.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        code: true,
        level: true,
        parentId: true,
        sortOrder: true,
        isActive: true,
        createdAt: true,
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return buildTree(units as RawUnit[]);
  }

  findAll(level?: string) {
    return this.prisma.unit.findMany({
      where: {
        ...(level ? { level } : {}),
      },
      select: {
        id: true,
        name: true,
        code: true,
        level: true,
        parentId: true,
        sortOrder: true,
        isActive: true,
        createdAt: true,
        _count: { select: { children: true } },
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async findOne(id: string) {
    const unit = await this.prisma.unit.findUnique({
      where: { id },
      include: {
        parent: { select: { id: true, name: true, level: true } },
        children: {
          select: { id: true, name: true, code: true, level: true, sortOrder: true },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        },
        _count: { select: { children: true, budgetTransactions: true, governmentBudgets: true } },
      },
    });
    if (!unit) throw new NotFoundException(`Unit ${id} not found`);
    return unit;
  }

  async create(dto: CreateOrgUnitDto, actor: Actor) {
    if (actor.role !== 'admin') {
      throw new ForbiddenException('Only admins can create org units');
    }
    if (dto.parentId) {
      const parent = await this.prisma.unit.findUnique({ where: { id: dto.parentId } });
      if (!parent) throw new BadRequestException(`Parent unit ${dto.parentId} not found`);
    }
    return this.prisma.unit.create({
      data: {
        name: dto.name,
        code: dto.code,
        level: dto.level,
        parentId: dto.parentId,
        sortOrder: dto.sortOrder ?? 0,
      },
    });
  }

  async update(id: string, dto: UpdateOrgUnitDto, actor: Actor) {
    if (actor.role !== 'admin') {
      throw new ForbiddenException('Only admins can update org units');
    }
    await this.findOne(id);
    if (dto.parentId) {
      const parent = await this.prisma.unit.findUnique({ where: { id: dto.parentId } });
      if (!parent) throw new BadRequestException(`Parent unit ${dto.parentId} not found`);
      if (dto.parentId === id) {
        throw new BadRequestException('A unit cannot be its own parent');
      }
    }
    return this.prisma.unit.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.code !== undefined && { code: dto.code }),
        ...(dto.level !== undefined && { level: dto.level }),
        ...(dto.parentId !== undefined && { parentId: dto.parentId }),
        ...(dto.sortOrder !== undefined && { sortOrder: dto.sortOrder }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
    });
  }

  async delete(id: string, actor: Actor) {
    if (actor.role !== 'admin') {
      throw new ForbiddenException('Only admins can delete org units');
    }
    const unit = await this.findOne(id);
    if ((unit._count?.children ?? 0) > 0) {
      throw new BadRequestException('Cannot delete unit with child units');
    }
    if (
      (unit._count?.budgetTransactions ?? 0) > 0 ||
      (unit._count?.governmentBudgets ?? 0) > 0
    ) {
      throw new BadRequestException(
        'Cannot delete unit with linked transactions or budget appropriations',
      );
    }
    return this.prisma.unit.delete({ where: { id } });
  }
}
