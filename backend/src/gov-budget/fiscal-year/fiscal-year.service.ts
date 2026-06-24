import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  CreateFiscalYearDto,
  FiscalYearStatus,
  UpdateFiscalYearDto,
} from './fiscal-year.dto';

type Actor = { id: string; name: string; role: string };

@Injectable()
export class FiscalYearService {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.fiscalYear.findMany({
      orderBy: { year: 'desc' },
      include: { _count: { select: { governmentBudgets: true } } },
    });
  }

  async findOne(id: string) {
    const fy = await this.prisma.fiscalYear.findUnique({
      where: { id },
      include: { _count: { select: { governmentBudgets: true } } },
    });
    if (!fy) throw new NotFoundException(`FiscalYear ${id} not found`);
    return fy;
  }

  async create(dto: CreateFiscalYearDto, actor: Actor) {
    if (actor.role !== 'admin') {
      throw new ForbiddenException('Only admins can create fiscal years');
    }
    const exists = await this.prisma.fiscalYear.findUnique({
      where: { year: dto.year },
    });
    if (exists) {
      throw new BadRequestException(`Fiscal year ${dto.year} already exists`);
    }
    return this.prisma.fiscalYear.create({
      data: {
        year: dto.year,
        status: dto.status ?? 'draft',
        startDate: dto.startDate ? new Date(dto.startDate) : undefined,
        endDate: dto.endDate ? new Date(dto.endDate) : undefined,
      },
    });
  }

  async update(id: string, dto: UpdateFiscalYearDto, actor: Actor) {
    if (actor.role !== 'admin') {
      throw new ForbiddenException('Only admins can update fiscal years');
    }
    await this.findOne(id);
    return this.prisma.fiscalYear.update({
      where: { id },
      data: {
        ...(dto.year !== undefined && { year: dto.year }),
        ...(dto.status !== undefined && { status: dto.status }),
        ...(dto.startDate !== undefined && {
          startDate: dto.startDate ? new Date(dto.startDate) : null,
        }),
        ...(dto.endDate !== undefined && {
          endDate: dto.endDate ? new Date(dto.endDate) : null,
        }),
      },
    });
  }

  async setStatus(id: string, status: FiscalYearStatus, actor: Actor) {
    if (actor.role !== 'admin') {
      throw new ForbiddenException('Only admins can change fiscal year status');
    }
    await this.findOne(id);
    return this.prisma.fiscalYear.update({
      where: { id },
      data: { status },
    });
  }

  async delete(id: string, actor: Actor) {
    if (actor.role !== 'admin') {
      throw new ForbiddenException('Only admins can delete fiscal years');
    }
    const fy = await this.findOne(id);
    if ((fy._count?.governmentBudgets ?? 0) > 0) {
      throw new BadRequestException(
        'Cannot delete fiscal year with linked budget appropriations',
      );
    }
    return this.prisma.fiscalYear.delete({ where: { id } });
  }
}
