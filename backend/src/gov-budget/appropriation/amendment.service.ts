import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AppropriationService } from './appropriation.service';
import { CreateAmendmentDto } from './amendment.dto';

type Actor = { id: string; name: string; role: string };

@Injectable()
export class AmendmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly appropriation: AppropriationService,
  ) {}

  findByBudget(govBudgetId: string) {
    return this.prisma.budgetAmendment.findMany({
      where: { govBudgetId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async create(dto: CreateAmendmentDto, actor: Actor) {
    if (actor.role !== 'admin') {
      throw new ForbiddenException('Only admins can create amendments');
    }

    const budget = await this.prisma.governmentBudget.findUnique({
      where: { id: dto.govBudgetId },
    });
    if (!budget) {
      throw new NotFoundException(`GovernmentBudget ${dto.govBudgetId} not found`);
    }

    // Generate sequential amendmentNumber: AMD-YYYY-NNN
    const year = new Date().getFullYear();
    const prefix = `AMD-${year}-`;
    const last = await this.prisma.budgetAmendment.findFirst({
      where: { amendmentNumber: { startsWith: prefix } },
      orderBy: { amendmentNumber: 'desc' },
    });
    let seq = 1;
    if (last) {
      const parts = last.amendmentNumber.split('-');
      seq = (parseInt(parts[2] ?? '0', 10) || 0) + 1;
    }
    const amendmentNumber = `${prefix}${String(seq).padStart(3, '0')}`;

    return this.prisma.budgetAmendment.create({
      data: {
        govBudgetId: dto.govBudgetId,
        amendmentNumber,
        amount: dto.amount,
        justification: dto.justification,
        referenceDoc: dto.referenceDoc,
        status: 'draft',
        createdById: actor.id,
      },
    });
  }

  async approve(id: string, actor: Actor) {
    if (actor.role !== 'admin') {
      throw new ForbiddenException('Only admins can approve amendments');
    }
    const amendment = await this.prisma.budgetAmendment.findUnique({ where: { id } });
    if (!amendment) throw new NotFoundException(`BudgetAmendment ${id} not found`);
    if (amendment.status !== 'draft') {
      throw new BadRequestException(
        `Amendment is already ${amendment.status} and cannot be approved`,
      );
    }

    const updated = await this.prisma.budgetAmendment.update({
      where: { id },
      data: {
        status: 'approved',
        approvedById: actor.id,
        approvedAt: new Date(),
      },
    });

    await this.appropriation.recalcFinalAppropriation(amendment.govBudgetId);

    return updated;
  }

  async reject(id: string, actor: Actor) {
    if (actor.role !== 'admin') {
      throw new ForbiddenException('Only admins can reject amendments');
    }
    const amendment = await this.prisma.budgetAmendment.findUnique({ where: { id } });
    if (!amendment) throw new NotFoundException(`BudgetAmendment ${id} not found`);
    if (amendment.status !== 'draft') {
      throw new BadRequestException(
        `Amendment is already ${amendment.status} and cannot be rejected`,
      );
    }

    return this.prisma.budgetAmendment.update({
      where: { id },
      data: { status: 'rejected' },
    });
  }

  async delete(id: string, actor: Actor) {
    if (actor.role !== 'admin') {
      throw new ForbiddenException('Only admins can delete amendments');
    }
    const amendment = await this.prisma.budgetAmendment.findUnique({ where: { id } });
    if (!amendment) throw new NotFoundException(`BudgetAmendment ${id} not found`);
    if (amendment.status !== 'draft') {
      throw new BadRequestException('Only draft amendments can be deleted');
    }
    return this.prisma.budgetAmendment.delete({ where: { id } });
  }
}
