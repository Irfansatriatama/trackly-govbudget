import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  CreateGovProgramDto,
  CreateGovSubProgramDto,
  UpdateGovProgramDto,
  UpdateGovSubProgramDto,
} from './program.dto';

type Actor = { id: string; name: string; role: string };

@Injectable()
export class ProgramService {
  constructor(private readonly prisma: PrismaService) {}

  findAllPrograms() {
    return this.prisma.govProgram.findMany({
      orderBy: { code: 'asc' },
      include: {
        subPrograms: { orderBy: { code: 'asc' } },
        _count: { select: { govBudgets: true, transactions: true } },
      },
    });
  }

  async findOne(id: string) {
    const program = await this.prisma.govProgram.findUnique({
      where: { id },
      include: {
        subPrograms: { orderBy: { code: 'asc' } },
        _count: { select: { govBudgets: true, transactions: true } },
      },
    });
    if (!program) throw new NotFoundException(`GovProgram ${id} not found`);
    return program;
  }

  async createProgram(dto: CreateGovProgramDto, actor: Actor) {
    if (actor.role !== 'admin') {
      throw new ForbiddenException('Only admins can create programs');
    }
    const exists = await this.prisma.govProgram.findUnique({
      where: { code: dto.code },
    });
    if (exists) {
      throw new BadRequestException(`Program code "${dto.code}" already exists`);
    }
    return this.prisma.govProgram.create({
      data: {
        code: dto.code,
        name: dto.name,
        description: dto.description,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async updateProgram(id: string, dto: UpdateGovProgramDto, actor: Actor) {
    if (actor.role !== 'admin') {
      throw new ForbiddenException('Only admins can update programs');
    }
    await this.findOne(id);
    return this.prisma.govProgram.update({
      where: { id },
      data: {
        ...(dto.code !== undefined && { code: dto.code }),
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
    });
  }

  async deleteProgram(id: string, actor: Actor) {
    if (actor.role !== 'admin') {
      throw new ForbiddenException('Only admins can delete programs');
    }
    const program = await this.findOne(id);
    if (
      (program._count?.govBudgets ?? 0) > 0 ||
      (program._count?.transactions ?? 0) > 0
    ) {
      throw new BadRequestException(
        'Cannot delete program with linked budgets or transactions',
      );
    }
    return this.prisma.govProgram.delete({ where: { id } });
  }

  // ── Sub-programs ──────────────────────────────────────────────────────────

  async createSubProgram(
    programId: string,
    dto: CreateGovSubProgramDto,
    actor: Actor,
  ) {
    if (actor.role !== 'admin') {
      throw new ForbiddenException('Only admins can create sub-programs');
    }
    await this.findOne(programId);
    const exists = await this.prisma.govSubProgram.findUnique({
      where: { code: dto.code },
    });
    if (exists) {
      throw new BadRequestException(
        `Sub-program code "${dto.code}" already exists`,
      );
    }
    return this.prisma.govSubProgram.create({
      data: {
        programId,
        code: dto.code,
        name: dto.name,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async updateSubProgram(
    id: string,
    dto: UpdateGovSubProgramDto,
    actor: Actor,
  ) {
    if (actor.role !== 'admin') {
      throw new ForbiddenException('Only admins can update sub-programs');
    }
    const sub = await this.prisma.govSubProgram.findUnique({ where: { id } });
    if (!sub) throw new NotFoundException(`GovSubProgram ${id} not found`);
    return this.prisma.govSubProgram.update({
      where: { id },
      data: {
        ...(dto.code !== undefined && { code: dto.code }),
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
    });
  }

  async deleteSubProgram(id: string, actor: Actor) {
    if (actor.role !== 'admin') {
      throw new ForbiddenException('Only admins can delete sub-programs');
    }
    const sub = await this.prisma.govSubProgram.findUnique({
      where: { id },
      include: {
        _count: { select: { govBudgets: true, transactions: true } },
      },
    });
    if (!sub) throw new NotFoundException(`GovSubProgram ${id} not found`);
    if (
      (sub._count?.govBudgets ?? 0) > 0 ||
      (sub._count?.transactions ?? 0) > 0
    ) {
      throw new BadRequestException(
        'Cannot delete sub-program with linked budgets or transactions',
      );
    }
    return this.prisma.govSubProgram.delete({ where: { id } });
  }
}
