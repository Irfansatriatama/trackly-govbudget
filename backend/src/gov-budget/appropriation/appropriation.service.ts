import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  CreateGovernmentBudgetDto,
  UpdateGovernmentBudgetDto,
} from './appropriation.dto';

type Actor = { id: string; name: string; role: string };

@Injectable()
export class AppropriationService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(filters: {
    fiscalYearId?: string;
    orgUnitId?: string;
    programId?: string;
    economicCategory?: string;
  }) {
    const where: Prisma.GovernmentBudgetWhereInput = {
      ...(filters.fiscalYearId && { fiscalYearId: filters.fiscalYearId }),
      ...(filters.orgUnitId && { orgUnitId: filters.orgUnitId }),
      ...(filters.programId && { programId: filters.programId }),
      ...(filters.economicCategory && { economicCategory: filters.economicCategory }),
    };

    const budgets = await this.prisma.governmentBudget.findMany({
      where,
      include: {
        fiscalYear: { select: { id: true, year: true, status: true } },
        orgUnit: { select: { id: true, name: true, code: true, level: true } },
        program: { select: { id: true, code: true, name: true } },
        subProgram: { select: { id: true, code: true, name: true } },
        _count: { select: { amendments: true } },
      },
      orderBy: [{ fiscalYear: { year: 'desc' } }, { economicCategory: 'asc' }],
    });

    // Compute realization per budget from approved expense transactions
    const results = await Promise.all(
      budgets.map(async (b) => {
        const agg = await this.prisma.budgetTransaction.aggregate({
          where: {
            status: 'approved',
            type: 'expense',
            fiscalYearId: b.fiscalYearId,
            unitId: b.orgUnitId,
            ...(b.economicCategory && { economicCategory: b.economicCategory }),
            deletedAt: null,
          },
          _sum: { totalAmount: true },
        });
        const realization = Number(agg._sum.totalAmount ?? 0);
        const finalAppropriation = Number(b.finalAppropriation);
        const absorptionPct =
          finalAppropriation > 0
            ? Math.round((realization / finalAppropriation) * 10000) / 100
            : 0;
        return {
          ...b,
          initialAppropriation: Number(b.initialAppropriation),
          finalAppropriation,
          realization,
          absorptionPct,
          amendmentsCount: b._count.amendments,
        };
      }),
    );

    return results;
  }

  async findOne(id: string) {
    const b = await this.prisma.governmentBudget.findUnique({
      where: { id },
      include: {
        fiscalYear: { select: { id: true, year: true, status: true } },
        orgUnit: { select: { id: true, name: true, code: true, level: true } },
        program: { select: { id: true, code: true, name: true } },
        subProgram: { select: { id: true, code: true, name: true } },
        amendments: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!b) throw new NotFoundException(`GovernmentBudget ${id} not found`);

    const agg = await this.prisma.budgetTransaction.aggregate({
      where: {
        status: 'approved',
        type: 'expense',
        fiscalYearId: b.fiscalYearId,
        unitId: b.orgUnitId,
        ...(b.economicCategory && { economicCategory: b.economicCategory }),
        deletedAt: null,
      },
      _sum: { totalAmount: true },
    });
    const realization = Number(agg._sum.totalAmount ?? 0);
    const finalAppropriation = Number(b.finalAppropriation);
    const absorptionPct =
      finalAppropriation > 0
        ? Math.round((realization / finalAppropriation) * 10000) / 100
        : 0;

    return {
      ...b,
      initialAppropriation: Number(b.initialAppropriation),
      finalAppropriation,
      realization,
      absorptionPct,
    };
  }

  async create(dto: CreateGovernmentBudgetDto, actor: Actor) {
    if (actor.role !== 'admin') {
      throw new ForbiddenException('Only admins can create budget appropriations');
    }

    // Validate unique key
    const existing = await this.prisma.governmentBudget.findFirst({
      where: {
        fiscalYearId: dto.fiscalYearId,
        orgUnitId: dto.orgUnitId,
        economicCategory: dto.economicCategory,
        programId: dto.programId ?? null,
        subProgramId: dto.subProgramId ?? null,
        functionalCode: dto.functionalCode ?? null,
      },
    });
    if (existing) {
      throw new BadRequestException(
        'A budget appropriation with these same dimensions already exists',
      );
    }

    const amount = new Prisma.Decimal(dto.initialAppropriation);
    return this.prisma.governmentBudget.create({
      data: {
        fiscalYearId: dto.fiscalYearId,
        orgUnitId: dto.orgUnitId,
        programId: dto.programId,
        subProgramId: dto.subProgramId,
        functionalCode: dto.functionalCode,
        economicCategory: dto.economicCategory,
        description: dto.description,
        initialAppropriation: amount,
        finalAppropriation: amount,
        createdById: actor.id,
      },
    });
  }

  async update(id: string, dto: UpdateGovernmentBudgetDto, actor: Actor) {
    if (actor.role !== 'admin') {
      throw new ForbiddenException('Only admins can update budget appropriations');
    }
    await this.findOne(id);
    // Only description is patchable; amounts are changed via amendments
    return this.prisma.governmentBudget.update({
      where: { id },
      data: {
        ...(dto.description !== undefined && { description: dto.description }),
      },
    });
  }

  async delete(id: string, actor: Actor) {
    if (actor.role !== 'admin') {
      throw new ForbiddenException('Only admins can delete budget appropriations');
    }
    const b = await this.prisma.governmentBudget.findUnique({
      where: { id },
      include: { _count: { select: { amendments: true } } },
    });
    if (!b) throw new NotFoundException(`GovernmentBudget ${id} not found`);

    // Check linked transactions
    const txCount = await this.prisma.budgetTransaction.count({
      where: {
        fiscalYearId: b.fiscalYearId,
        unitId: b.orgUnitId,
        economicCategory: b.economicCategory,
        deletedAt: null,
      },
    });

    if ((b._count?.amendments ?? 0) > 0) {
      throw new BadRequestException(
        'Cannot delete appropriation with existing amendments',
      );
    }
    if (txCount > 0) {
      throw new BadRequestException(
        'Cannot delete appropriation with linked transactions',
      );
    }
    return this.prisma.governmentBudget.delete({ where: { id } });
  }

  async recalcFinalAppropriation(govBudgetId: string) {
    const budget = await this.prisma.governmentBudget.findUnique({
      where: { id: govBudgetId },
    });
    if (!budget) throw new NotFoundException(`GovernmentBudget ${govBudgetId} not found`);

    const agg = await this.prisma.budgetAmendment.aggregate({
      where: { govBudgetId, status: 'approved' },
      _sum: { amount: true },
    });
    const approvedSum = Number(agg._sum.amount ?? 0);
    const finalAppropriation = new Prisma.Decimal(
      Number(budget.initialAppropriation) + approvedSum,
    );

    return this.prisma.governmentBudget.update({
      where: { id: govBudgetId },
      data: { finalAppropriation },
    });
  }
}
