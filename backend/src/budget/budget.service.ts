import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as XLSX from 'xlsx';
import {
  BudgetAllocationLogType,
  BudgetApprovalDecision,
  BudgetAccountType,
  BudgetNormalBalance,
  BudgetTransactionStatus,
  BudgetTransactionType,
} from '../common/prisma-enums';
import {
  buildListMeta,
  parseListPage,
  parseListPageSize,
} from '../common/list-pagination';
import {
  fmtDateDdMmYyyy,
  fmtDateTimeDdMmYyyy,
  pdfPlain,
  renderTablePdfWithPdfKit,
} from '../common/pdf-table-kit';
import { NotificationService } from '../common/services/notification.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  buildEffectiveUnitAccess,
  findSameUnitUserIds,
  getEffectiveUnitIds,
} from '../users/user-units.util';

type Actor = {
  id: string;
  name: string;
  role: string;
};

type ListFilters = {
  page?: string;
  take?: string;
  status?: string;
  category?: string;
  type?: string;
  from?: string;
  to?: string;
  q?: string;
};

const BUDGET_TYPE_LABELS: Record<string, string> = {
  expense: 'Pengeluaran',
  income: 'Pemasukan',
};

const BUDGET_CATEGORY_LABELS: Record<string, string> = {
  operational: 'Operasional',
  assets: 'Aset & Inventaris',
  sdm: 'SDM',
  travel: 'Perjalanan Dinas',
  other: 'Lain-lain',
};

const BUDGET_STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  pending_approval: 'Awaiting Approval',
  awaiting_approval: 'Menunggu Persetujuan',
  approved: 'Approved',
  rejected: 'Rejected',
};

function budgetExportLabel(map: Record<string, string>, value: string) {
  return map[value] ?? value;
}

function fmtIdrPdf(n: number) {
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(n);
}

function budgetPdfFilename() {
  const now = new Date();
  const y = String(now.getFullYear());
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `budget-transactions_${y}${m}${d}-${hh}${mm}`;
}

function budgetAllocationExportLabel(
  budget?: { name: string; period?: string | null } | null,
) {
  if (!budget?.name) return '';
  return budget.period ? `${budget.name} (${budget.period})` : budget.name;
}

type DashboardFilters = {
  from?: string;
  to?: string;
  category?: string;
  unitId?: string;
};

type BudgetItemInput = {
  name: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  subtotal?: number;
};

type AttachmentInput = {
  url: string;
  name: string;
  mimeType?: string;
  size?: number;
};

const txInclude = {
  requester: { select: { id: true, name: true, email: true } },
  unit: { select: { id: true, name: true, code: true } },
  budget: { select: { id: true, name: true, period: true } },
  items: { orderBy: { order: 'asc' as const } },
  attachments: true,
  transactionApprovers: {
    orderBy: { createdAt: 'asc' as const },
    include: {
      user: { select: { id: true, name: true, email: true, image: true } },
      budget: { select: { id: true, name: true, period: true } },
    },
  },
  approvalLogs: {
    orderBy: { createdAt: 'desc' as const },
    include: {
      approver: { select: { id: true, name: true, email: true } },
    },
  },
};

const allocationInclude = {
  createdBy: { select: { id: true, name: true } },
  _count: { select: { transactions: true, logs: true } },
};

@Injectable()
export class BudgetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationService,
  ) {}

  private isAdmin(role: string) {
    return role === 'admin';
  }

  private isBudgetBlocked(role: string) {
    return role === 'viewer' || role === 'client';
  }

  private assertBudgetAccess(actor: Actor) {
    if (this.isBudgetBlocked(actor.role)) {
      throw new ForbiddenException('Fitur budget tidak tersedia untuk peran Anda.');
    }
  }

  private assertBudgetAdmin(actor: Actor) {
    this.assertBudgetAccess(actor);
    if (!this.isAdmin(actor.role)) {
      throw new ForbiddenException();
    }
  }

  private decimal(n: unknown): Prisma.Decimal {
    return new Prisma.Decimal(String(n ?? 0));
  }

  private toNumber(v: Prisma.Decimal | number | null | undefined): number {
    if (v == null) return 0;
    return typeof v === 'number' ? v : Number(v);
  }

  private parseDate(raw?: string, endOfDay = false): Date | undefined {
    if (!raw) return undefined;
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return undefined;
    if (endOfDay) d.setHours(23, 59, 59, 999);
    else d.setHours(0, 0, 0, 0);
    return d;
  }

  private computeTotalFromItems(items: BudgetItemInput[]): number {
    return items.reduce((sum, it) => {
      const sub =
        it.subtotal != null
          ? Number(it.subtotal)
          : Number(it.quantity) * Number(it.unitPrice);
      return sum + (Number.isFinite(sub) ? sub : 0);
    }, 0);
  }

  private async generateTransactionNumber(): Promise<string> {
    const now = new Date();
    const prefix = `TRX-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
    const last = await this.prisma.budgetTransaction.findFirst({
      where: { transactionNumber: { startsWith: prefix } },
      orderBy: { transactionNumber: 'desc' },
    });
    const seq = last
      ? parseInt(last.transactionNumber.split('-')[2] ?? '0', 10) + 1
      : 1;
    return `${prefix}-${String(seq).padStart(3, '0')}`;
  }

  async previewNextTransactionNumber(actor: Actor) {
    this.assertBudgetAccess(actor);
    const transactionNumber = await this.generateTransactionNumber();
    return { transactionNumber };
  }

  private parseInvoiceFields(body: Record<string, unknown>) {
    const invoiceDateRaw = body.invoiceDate as string | undefined;
    let invoiceDate: Date | null | undefined = undefined;
    if (body.invoiceDate !== undefined) {
      if (!invoiceDateRaw) {
        invoiceDate = null;
      } else {
        const d = new Date(invoiceDateRaw);
        invoiceDate = Number.isNaN(d.getTime()) ? null : d;
      }
    }
    return {
      ...(body.invoiceTitle !== undefined
        ? { invoiceTitle: (body.invoiceTitle as string)?.trim() || null }
        : {}),
      ...(body.invoiceNumber !== undefined
        ? { invoiceNumber: (body.invoiceNumber as string)?.trim() || null }
        : {}),
      ...(invoiceDate !== undefined ? { invoiceDate } : {}),
      ...(body.invoiceDocumentUrl !== undefined
        ? {
            invoiceDocumentUrl:
              (body.invoiceDocumentUrl as string)?.trim() || null,
          }
        : {}),
      ...(body.taxInvoiceNumber !== undefined
        ? {
            taxInvoiceNumber:
              (body.taxInvoiceNumber as string)?.trim() || null,
          }
        : {}),
      ...(body.receiptNumber !== undefined
        ? { receiptNumber: (body.receiptNumber as string)?.trim() || null }
        : {}),
      ...(body.invoiceNotes !== undefined
        ? { invoiceNotes: (body.invoiceNotes as string)?.trim() || null }
        : {}),
    };
  }

  async isRegisteredApprover(userId: string) {
    const row = await this.prisma.budgetApprover.findUnique({
      where: { userId },
    });
    return !!row;
  }

  private async canApprove(actor: Actor, txId: string): Promise<boolean> {
    const row = await this.prisma.budgetTransactionApprover.findUnique({
      where: {
        transactionId_userId: { transactionId: txId, userId: actor.id },
      },
    });
    return !!row && row.decision === null;
  }

  private async visibilityWhere(
    actor: Actor,
  ): Promise<Prisma.BudgetTransactionWhereInput> {
    this.assertBudgetAccess(actor);
    if (this.isAdmin(actor.role)) {
      return { deletedAt: null };
    }

    const myUnitIds = await getEffectiveUnitIds(this.prisma, actor.id);

    if (!myUnitIds.length) {
      return {
        deletedAt: null,
        OR: [
          { requesterId: actor.id },
          {
            transactionApprovers: {
              some: { userId: actor.id },
            },
          },
        ],
      };
    }

    const sameUnitUserIds = await findSameUnitUserIds(this.prisma, myUnitIds);

    return {
      deletedAt: null,
      OR: [
        { requesterId: { in: sameUnitUserIds } },
        {
          transactionApprovers: {
            some: { userId: actor.id },
          },
        },
      ],
    };
  }

  private async buildListWhere(
    actor: Actor,
    filters: ListFilters,
  ): Promise<Prisma.BudgetTransactionWhereInput> {
    const and: Prisma.BudgetTransactionWhereInput[] = [
      await this.visibilityWhere(actor),
    ];
    if (filters.status) and.push({ status: filters.status });
    if (filters.category) and.push({ category: filters.category });
    if (filters.type) and.push({ type: filters.type });
    const from = this.parseDate(filters.from);
    const to = this.parseDate(filters.to, true);
    if (from || to) {
      and.push({
        transactionDate: {
          ...(from ? { gte: from } : {}),
          ...(to ? { lte: to } : {}),
        },
      });
    }
    if (filters.q?.trim()) {
      const q = filters.q.trim();
      and.push({
        OR: [
          { title: { contains: q, mode: 'insensitive' } },
          { notes: { contains: q, mode: 'insensitive' } },
        ],
      });
    }
    return { AND: and };
  }

  async meMeta(actor: Actor) {
    if (this.isBudgetBlocked(actor.role)) {
      return {
        isAdmin: false,
        isApprover: false,
        canAccessBudget: false,
        canAccessDashboard: false,
        canAccessAllocations: false,
        canExport: false,
        canApprove: false,
        pendingApprovalCount: 0,
        showRequesterColumn: false,
        unitAccess: [] as {
          unitId: string;
          unit: { id: string; name: string; code?: string | null };
          isPrimary: boolean;
        }[],
        primaryUnitId: null as string | null,
      };
    }
    const isAdmin = this.isAdmin(actor.role);
    const unitAccess = await buildEffectiveUnitAccess(this.prisma, actor.id);
    const primaryUnitId =
      unitAccess.find((u) => u.isPrimary)?.unitId ?? null;

    const pendingApprovalCount =
      await this.prisma.budgetTransactionApprover.count({
        where: {
          userId: actor.id,
          decision: null,
          transaction: {
            deletedAt: null,
            status: BudgetTransactionStatus.AWAITING_APPROVAL,
          },
        },
      });
    const isRegisteredApprover = await this.isRegisteredApprover(actor.id);

    return {
      isAdmin,
      isApprover: isRegisteredApprover || pendingApprovalCount > 0,
      canAccessBudget: true,
      canAccessDashboard: true,
      canAccessAllocations: isAdmin,
      canExport: isAdmin,
      canApprove: pendingApprovalCount > 0,
      pendingApprovalCount,
      showRequesterColumn: isAdmin || unitAccess.length > 0,
      unitAccess,
      primaryUnitId,
    };
  }

  async listPendingApprovals(actor: Actor) {
    this.assertBudgetAccess(actor);
    const rows = await this.prisma.budgetTransaction.findMany({
      where: {
        deletedAt: null,
        status: BudgetTransactionStatus.AWAITING_APPROVAL,
        transactionApprovers: {
          some: { userId: actor.id, decision: null },
        },
      },
      select: {
        id: true,
        title: true,
        transactionNumber: true,
        requesterName: true,
        totalAmount: true,
        transactionDate: true,
        type: true,
        status: true,
        unit: { select: { id: true, name: true, code: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((tx) => ({
      ...tx,
      totalAmount: this.toNumber(tx.totalAmount),
      canApprove: true,
    }));
  }

  async getAvailableApprovers(actor: Actor) {
    this.assertBudgetAccess(actor);
    const myUnitIds = await getEffectiveUnitIds(this.prisma, actor.id);
    if (!myUnitIds.length) return [];

    return this.prisma.user.findMany({
      where: {
        deletedAt: null,
        status: 'active',
        role: { in: ['pm', 'admin'] },
        id: { not: actor.id },
        OR: [
          { primaryUnitId: { in: myUnitIds } },
          { unitAccess: { some: { unitId: { in: myUnitIds } } } },
        ],
      },
      select: { id: true, name: true, email: true, image: true },
      orderBy: { name: 'asc' },
    });
  }

  private async assertCanListAllocations(actor: Actor) {
    this.assertBudgetAccess(actor);
    if (this.isAdmin(actor.role)) return;
    if (await this.isRegisteredApprover(actor.id)) return;
    const pendingApprovalCount =
      await this.prisma.budgetTransactionApprover.count({
        where: {
          userId: actor.id,
          decision: null,
          transaction: {
            deletedAt: null,
            status: BudgetTransactionStatus.AWAITING_APPROVAL,
          },
        },
      });
    if (pendingApprovalCount > 0) return;
    throw new ForbiddenException();
  }

  assertAdmin(actor: Actor) {
    this.assertBudgetAdmin(actor);
  }

  async listAllocations(
    actor: Actor,
    filters: {
      period?: string;
      activeOnly?: boolean;
      page?: string;
      take?: string;
    },
  ) {
    await this.assertCanListAllocations(actor);
    const page = parseListPage(filters.page);
    const take = parseListPageSize(filters.take);
    const where: Prisma.BudgetWhereInput = {
      deletedAt: null,
      ...(filters.period ? { period: filters.period } : {}),
      ...(filters.activeOnly ? { isActive: true } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.budget.findMany({
        where,
        include: allocationInclude,
        orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
        skip: (page - 1) * take,
        take,
      }),
      this.prisma.budget.count({ where }),
    ]);
    const items = await Promise.all(
      rows.map(async (row) => {
        const stats = await this.getAllocationStats(row.id);
        return { ...row, ...stats };
      }),
    );
    return { items, meta: buildListMeta(total, page, take) };
  }

  async getAllocation(actor: Actor, id: string) {
    await this.assertCanListAllocations(actor);
    const row = await this.prisma.budget.findFirst({
      where: { id, deletedAt: null },
      include: allocationInclude,
    });
    if (!row) throw new NotFoundException();
    const stats = await this.getAllocationStats(id);
    return { ...row, ...stats };
  }

  async listAllocationLogs(
    actor: Actor,
    budgetId: string,
    filters: { page?: string; take?: string },
  ) {
    this.assertAdmin(actor);
    const budget = await this.prisma.budget.findFirst({
      where: { id: budgetId, deletedAt: null },
    });
    if (!budget) throw new NotFoundException();
    const page = parseListPage(filters.page);
    const take = parseListPageSize(filters.take);
    const where = { budgetId };
    const [items, total] = await Promise.all([
      this.prisma.budgetAllocationLog.findMany({
        where,
        include: {
          actor: { select: { id: true, name: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * take,
        take,
      }),
      this.prisma.budgetAllocationLog.count({ where }),
    ]);
    return { items, meta: buildListMeta(total, page, take) };
  }

  private async getAllocationStats(budgetId: string) {
    const [budget, usedAgg, incomeAgg] = await Promise.all([
      this.prisma.budget.findUnique({ where: { id: budgetId } }),
      this.prisma.budgetTransaction.aggregate({
        where: {
          budgetId,
          deletedAt: null,
          status: BudgetTransactionStatus.APPROVED,
          type: BudgetTransactionType.EXPENSE,
        },
        _sum: { totalAmount: true },
      }),
      this.prisma.budgetTransaction.aggregate({
        where: {
          budgetId,
          deletedAt: null,
          status: BudgetTransactionStatus.APPROVED,
          type: BudgetTransactionType.INCOME,
        },
        _sum: { totalAmount: true },
      }),
    ]);
    const allocated = this.toNumber(budget?.currentAmount);
    const usedExpense = this.toNumber(usedAgg._sum.totalAmount);
    const usedIncome = this.toNumber(incomeAgg._sum.totalAmount);
    const remaining = allocated - usedExpense + usedIncome;
    const absorptionPct =
      allocated > 0 ? (usedExpense / allocated) * 100 : 0;
    return {
      allocated,
      usedExpense,
      usedIncome,
      remaining,
      absorptionPct,
    };
  }

  async createAllocation(
    actor: Actor,
    body: {
      name: string;
      period?: string;
      year?: number;
      quarter?: number;
      month?: number;
      description?: string;
      initialAmount?: number;
      initialDescription?: string;
    },
  ) {
    this.assertAdmin(actor);
    const name = body.name?.trim();
    if (!name) throw new BadRequestException('Nama alokasi wajib diisi.');
    const initialAmount = Number(body.initialAmount ?? 0);
    if (!Number.isFinite(initialAmount) || initialAmount < 0) {
      throw new BadRequestException('Nominal awal tidak valid.');
    }
    const initialDescription =
      body.initialDescription?.trim() || 'Saldo awal alokasi';

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.budget.create({
        data: {
          name,
          period: body.period?.trim() || null,
          year: body.year,
          quarter: body.quarter,
          month: body.month,
          description: body.description?.trim() || null,
          currentAmount: this.decimal(initialAmount),
          createdById: actor.id,
        },
        include: allocationInclude,
      });
      if (initialAmount > 0) {
        await tx.budgetAllocationLog.create({
          data: {
            budgetId: created.id,
            actorId: actor.id,
            type: BudgetAllocationLogType.INCREASE,
            amount: this.decimal(initialAmount),
            balanceBefore: this.decimal(0),
            balanceAfter: this.decimal(initialAmount),
            description: initialDescription,
          },
        });
      }
      const stats = await this.getAllocationStats(created.id);
      return { ...created, ...stats };
    });
  }

  async updateAllocation(
    actor: Actor,
    id: string,
    body: {
      name?: string;
      period?: string | null;
      year?: number | null;
      quarter?: number | null;
      month?: number | null;
      description?: string | null;
      isActive?: boolean;
    },
  ) {
    this.assertAdmin(actor);
    const existing = await this.prisma.budget.findFirst({
      where: { id, deletedAt: null },
    });
    if (!existing) throw new NotFoundException();
    const updated = await this.prisma.budget.update({
      where: { id },
      data: {
        ...(body.name != null ? { name: body.name.trim() } : {}),
        ...(body.period !== undefined
          ? { period: body.period?.trim() || null }
          : {}),
        ...(body.year !== undefined ? { year: body.year } : {}),
        ...(body.quarter !== undefined ? { quarter: body.quarter } : {}),
        ...(body.month !== undefined ? { month: body.month } : {}),
        ...(body.description !== undefined
          ? { description: body.description?.trim() || null }
          : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      },
      include: allocationInclude,
    });
    const stats = await this.getAllocationStats(id);
    return { ...updated, ...stats };
  }

  async adjustAllocation(
    actor: Actor,
    id: string,
    body: { type: string; amount: number; description: string },
  ) {
    this.assertAdmin(actor);
    const description = body.description?.trim();
    if (!description) {
      throw new BadRequestException('Keterangan mutasi wajib diisi.');
    }
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('Nominal harus lebih dari 0.');
    }
    const type = body.type as (typeof BudgetAllocationLogType)[keyof typeof BudgetAllocationLogType];
    if (
      type !== BudgetAllocationLogType.INCREASE &&
      type !== BudgetAllocationLogType.DECREASE &&
      type !== BudgetAllocationLogType.ADJUSTMENT
    ) {
      throw new BadRequestException('Jenis mutasi tidak valid.');
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.budget.findFirst({
        where: { id, deletedAt: null },
      });
      if (!existing) throw new NotFoundException();

      const before = this.toNumber(existing.currentAmount);
      let after = before;
      if (type === BudgetAllocationLogType.INCREASE) {
        after = before + amount;
      } else if (type === BudgetAllocationLogType.DECREASE) {
        after = before - amount;
        if (after < 0) {
          throw new BadRequestException(
            'Saldo alokasi tidak cukup untuk pengurangan.',
          );
        }
      } else {
        after = amount;
        if (after < 0) {
          throw new BadRequestException('Saldo hasil koreksi tidak valid.');
        }
      }

      await tx.budgetAllocationLog.create({
        data: {
          budgetId: id,
          actorId: actor.id,
          type,
          amount: this.decimal(
            type === BudgetAllocationLogType.ADJUSTMENT
              ? Math.abs(after - before)
              : amount,
          ),
          balanceBefore: this.decimal(before),
          balanceAfter: this.decimal(after),
          description,
        },
      });

      const updated = await tx.budget.update({
        where: { id },
        data: { currentAmount: this.decimal(after) },
        include: allocationInclude,
      });
      const stats = await this.getAllocationStats(id);
      return { ...updated, ...stats };
    });
  }

  /** @deprecated use createAllocation / adjustAllocation */
  async upsertAllocation(
    actor: Actor,
    body: {
      period: string;
      allocatedAmount: number;
      year?: number;
      quarter?: number;
      month?: number;
      notes?: string;
    },
  ) {
    return this.createAllocation(actor, {
      name: body.period.trim(),
      period: body.period.trim(),
      year: body.year,
      quarter: body.quarter,
      month: body.month,
      description: body.notes,
      initialAmount: body.allocatedAmount,
      initialDescription: body.notes?.trim() || 'Saldo awal alokasi',
    });
  }

  async listApprovers(
    actor: Actor,
    filters: { page?: string; take?: string } = {},
  ) {
    this.assertAdmin(actor);
    const page = parseListPage(filters.page);
    const take = parseListPageSize(filters.take);
    const [items, total] = await Promise.all([
      this.prisma.budgetApprover.findMany({
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, name: true, email: true } },
          createdBy: { select: { id: true, name: true } },
        },
        skip: (page - 1) * take,
        take,
      }),
      this.prisma.budgetApprover.count(),
    ]);
    return { items, meta: buildListMeta(total, page, take) };
  }

  async addApprover(actor: Actor, body: { userId: string }) {
    this.assertAdmin(actor);
    const userId = body.userId?.trim();
    if (!userId) {
      throw new BadRequestException('User approver wajib dipilih.');
    }
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { id: true, role: true },
    });
    if (!user) throw new NotFoundException('User tidak ditemukan.');
    if (user.role !== 'admin') {
      throw new BadRequestException(
        'Approver budget hanya dapat user dengan role admin.',
      );
    }
    try {
      return await this.prisma.budgetApprover.create({
        data: {
          userId: user.id,
          createdById: actor.id,
        },
        include: {
          user: { select: { id: true, name: true, email: true } },
        },
      });
    } catch {
      throw new BadRequestException('User sudah terdaftar sebagai approver.');
    }
  }

  async removeApprover(actor: Actor, id: string) {
    this.assertAdmin(actor);
    await this.prisma.budgetApprover.delete({ where: { id } });
    return { ok: true };
  }

  async listTransactions(actor: Actor, filters: ListFilters) {
    const page = parseListPage(filters.page);
    const take = parseListPageSize(filters.take);
    const where = await this.buildListWhere(actor, filters);
    const [items, total] = await Promise.all([
      this.prisma.budgetTransaction.findMany({
        where,
        include: {
          requester: { select: { id: true, name: true } },
          unit: { select: { id: true, name: true, code: true } },
          budget: { select: { id: true, name: true, period: true } },
          transactionApprovers: {
            orderBy: { createdAt: 'asc' },
            include: {
              user: { select: { id: true, name: true, email: true } },
            },
          },
          _count: { select: { items: true } },
        },
        orderBy: { transactionDate: 'desc' },
        skip: (page - 1) * take,
        take,
      }),
      this.prisma.budgetTransaction.count({ where }),
    ]);
    const enriched = await Promise.all(
      items.map(async (tx) => ({
        ...tx,
        canApprove:
          tx.status === BudgetTransactionStatus.AWAITING_APPROVAL &&
          (await this.canApprove(actor, tx.id)),
      })),
    );
    return { items: enriched, meta: buildListMeta(total, page, take) };
  }

  private parseTransactionBody(body: Record<string, unknown>) {
    const items = (body.items as BudgetItemInput[] | undefined) ?? [];
    const attachments =
      (body.attachments as AttachmentInput[] | undefined) ?? [];
    const totalFromBody = body.totalAmount as number | undefined;
    const computed = this.computeTotalFromItems(items);
    const totalAmount =
      totalFromBody != null && Number.isFinite(Number(totalFromBody))
        ? Number(totalFromBody)
        : computed;
    return { items, attachments, totalAmount };
  }

  async createTransaction(actor: Actor, body: Record<string, unknown>) {
    this.assertBudgetAccess(actor);
    const title = String(body.title ?? '').trim();
    if (!title) throw new BadRequestException('Judul wajib diisi.');
    const type = String(body.type ?? BudgetTransactionType.EXPENSE);
    const { accountId, category } = await this.resolveTransactionAccount(body);
    const transactionDate = body.transactionDate
      ? new Date(body.transactionDate as string)
      : new Date();
    if (Number.isNaN(transactionDate.getTime())) {
      throw new BadRequestException('Tanggal transaksi tidak valid.');
    }
    const { items, attachments, totalAmount } = this.parseTransactionBody(body);
    const status = BudgetTransactionStatus.DRAFT;
    const transactionNumber = await this.generateTransactionNumber();
    const unitId = (body.unitId as string | undefined)?.trim() || null;
    const approverIds = Array.isArray(body.approverIds)
      ? (body.approverIds as string[]).filter(Boolean)
      : [];
    const invoiceFields = this.parseInvoiceFields(body);

    return this.prisma.budgetTransaction.create({
      data: {
        title,
        type,
        category,
        accountId,
        totalAmount: this.decimal(totalAmount),
        transactionDate,
        requesterId: actor.id,
        requesterName: actor.name,
        unitId,
        transactionNumber,
        notes: (body.notes as string) ?? undefined,
        status,
        ...invoiceFields,
        items: {
          create: items.map((it, idx) => ({
            name: it.name,
            quantity: this.decimal(it.quantity),
            unit: it.unit,
            unitPrice: this.decimal(it.unitPrice),
            subtotal: this.decimal(
              it.subtotal ?? Number(it.quantity) * Number(it.unitPrice),
            ),
            order: idx,
          })),
        },
        attachments: {
          create: attachments.map((a) => ({
            url: a.url,
            name: a.name,
            mimeType: a.mimeType,
            size: a.size,
          })),
        },
        ...(approverIds.length
          ? {
              transactionApprovers: {
                create: approverIds.map((userId) => ({ userId })),
              },
            }
          : {}),
      },
      include: txInclude,
    });
  }

  private async getTxOrThrow(id: string) {
    const tx = await this.prisma.budgetTransaction.findFirst({
      where: { id, deletedAt: null },
      include: txInclude,
    });
    if (!tx) throw new NotFoundException();
    return tx;
  }

  private async assertCanView(actor: Actor, txId: string) {
    this.assertBudgetAccess(actor);
    if (this.isAdmin(actor.role)) return;
    const where = await this.visibilityWhere(actor);
    const visible = await this.prisma.budgetTransaction.findFirst({
      where: { id: txId, AND: [where] },
      select: { id: true },
    });
    if (!visible) throw new ForbiddenException();
  }

  async getTransaction(actor: Actor, id: string) {
    const tx = await this.getTxOrThrow(id);
    await this.assertCanView(actor, id);
    return {
      ...tx,
      canApprove:
        tx.status === BudgetTransactionStatus.AWAITING_APPROVAL &&
        (await this.canApprove(actor, id)),
    };
  }

  async updateTransaction(
    actor: Actor,
    id: string,
    body: Record<string, unknown>,
  ) {
    const existing = await this.getTxOrThrow(id);
    if (
      existing.requesterId !== actor.id &&
      !this.isAdmin(actor.role)
    ) {
      throw new ForbiddenException();
    }
    if (
      existing.status !== BudgetTransactionStatus.DRAFT &&
      existing.status !== BudgetTransactionStatus.REJECTED &&
      !this.isAdmin(actor.role)
    ) {
      throw new BadRequestException(
        'Hanya transaksi draft atau ditolak yang dapat diedit.',
      );
    }
    if (
      existing.status === BudgetTransactionStatus.AWAITING_APPROVAL ||
      existing.status === BudgetTransactionStatus.PENDING_APPROVAL
    ) {
      throw new BadRequestException(
        'Transaksi yang menunggu persetujuan tidak dapat diedit.',
      );
    }

    const { items, attachments, totalAmount } = body.items
      ? this.parseTransactionBody(body)
      : {
          items: null as BudgetItemInput[] | null,
          attachments: null as AttachmentInput[] | null,
          totalAmount: existing.totalAmount,
        };

    const approverIds = Array.isArray(body.approverIds)
      ? (body.approverIds as string[]).filter(Boolean)
      : null;
    const invoiceFields = this.parseInvoiceFields(body);
    const unitId =
      body.unitId !== undefined
        ? (body.unitId as string)?.trim() || null
        : undefined;
    const accountPatch =
      body.accountId != null || body.category != null
        ? await this.resolveTransactionAccount(body)
        : null;

    return this.prisma.$transaction(async (tx) => {
      if (items) {
        await tx.budgetItem.deleteMany({ where: { transactionId: id } });
      }
      if (attachments) {
        await tx.budgetTransactionAttachment.deleteMany({
          where: { transactionId: id },
        });
      }
      if (approverIds !== null) {
        await tx.budgetTransactionApprover.deleteMany({
          where: { transactionId: id },
        });
        if (approverIds.length) {
          await tx.budgetTransactionApprover.createMany({
            data: approverIds.map((userId) => ({
              transactionId: id,
              userId,
            })),
          });
        }
      }

      return tx.budgetTransaction.update({
        where: { id },
        data: {
          ...(body.title != null ? { title: String(body.title) } : {}),
          ...(body.type != null ? { type: String(body.type) } : {}),
          ...(accountPatch
            ? { category: accountPatch.category, accountId: accountPatch.accountId }
            : body.category != null
              ? { category: String(body.category) }
              : {}),
          ...(body.notes != null ? { notes: String(body.notes) } : {}),
          ...(unitId !== undefined ? { unitId } : {}),
          ...(body.transactionDate != null
            ? { transactionDate: new Date(body.transactionDate as string) }
            : {}),
          ...invoiceFields,
          ...(items
            ? {
                totalAmount: this.decimal(totalAmount),
                status: BudgetTransactionStatus.DRAFT,
                rejectionNote: null,
                items: {
                  create: items.map((it, idx) => ({
                    name: it.name,
                    quantity: this.decimal(it.quantity),
                    unit: it.unit,
                    unitPrice: this.decimal(it.unitPrice),
                    subtotal: this.decimal(
                      it.subtotal ?? Number(it.quantity) * Number(it.unitPrice),
                    ),
                    order: idx,
                  })),
                },
              }
            : {}),
          ...(attachments
            ? {
                attachments: {
                  create: attachments.map((a) => ({
                    url: a.url,
                    name: a.name,
                    mimeType: a.mimeType,
                    size: a.size,
                  })),
                },
              }
            : {}),
        },
        include: txInclude,
      });
    });
  }

  async removeTransaction(actor: Actor, id: string) {
    const existing = await this.getTxOrThrow(id);
    if (
      existing.requesterId !== actor.id &&
      !this.isAdmin(actor.role)
    ) {
      throw new ForbiddenException();
    }
    if (
      existing.status !== BudgetTransactionStatus.DRAFT &&
      existing.status !== BudgetTransactionStatus.AWAITING_APPROVAL &&
      existing.status !== BudgetTransactionStatus.PENDING_APPROVAL
    ) {
      throw new BadRequestException(
        'Hanya transaksi draft atau pending approval yang dapat dihapus.',
      );
    }
    await this.prisma.budgetTransaction.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    return { ok: true };
  }

  private async resolveActorAvatar(userId: string): Promise<string | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { image: true },
    });
    return user?.image ?? null;
  }

  private async notifyTransactionApprovers(
    tx: { id: string; title: string },
    actor: Actor,
  ) {
    const approverRows = await this.prisma.budgetTransactionApprover.findMany({
      where: { transactionId: tx.id, decision: null },
      select: { userId: true },
    });
    if (!approverRows.length) return;

    const actorAvatar = await this.resolveActorAvatar(actor.id);

    await this.notifications.createMany(
      this.prisma,
      approverRows.map(({ userId }) => ({
        userId,
        actorId: actor.id,
        actorName: actor.name,
        actorAvatar,
        entityType: 'budget',
        entityId: tx.id,
        entityName: tx.title,
        action: 'pending_approval',
        message: `${actor.name} mengajukan transaksi "${tx.title}" untuk persetujuan Anda`,
      })),
    );
  }

  async submitTransaction(actor: Actor, id: string) {
    const existing = await this.getTxOrThrow(id);
    if (existing.requesterId !== actor.id && !this.isAdmin(actor.role)) {
      throw new ForbiddenException();
    }
    if (
      existing.status !== BudgetTransactionStatus.DRAFT &&
      existing.status !== BudgetTransactionStatus.REJECTED
    ) {
      throw new BadRequestException('Transaksi tidak dapat diajukan.');
    }
    const approverCount = await this.prisma.budgetTransactionApprover.count({
      where: { transactionId: id },
    });
    if (approverCount === 0) {
      throw new BadRequestException(
        'Wajib menambahkan minimal 1 approver sebelum mengajukan.',
      );
    }
    const updated = await this.prisma.budgetTransaction.update({
      where: { id },
      data: {
        status: BudgetTransactionStatus.AWAITING_APPROVAL,
        rejectionNote: null,
      },
      include: txInclude,
    });
    await this.notifyTransactionApprovers(updated, actor);
    return updated;
  }

  async approveTransaction(
    actor: Actor,
    id: string,
    body: { note?: string; budgetId?: string },
  ) {
    this.assertBudgetAccess(actor);
    const note = body.note;
    const existing = await this.getTxOrThrow(id);
    if (
      existing.status !== BudgetTransactionStatus.AWAITING_APPROVAL &&
      existing.status !== BudgetTransactionStatus.PENDING_APPROVAL
    ) {
      throw new BadRequestException('Transaksi tidak menunggu persetujuan.');
    }
    if (!(await this.canApprove(actor, id))) {
      throw new ForbiddenException(
        'Anda tidak memiliki akses untuk melakukan approval budget',
      );
    }

    const hasApproved = existing.transactionApprovers.some(
      (a) => a.decision === BudgetApprovalDecision.APPROVED,
    );
    const lockedBudgetId = existing.budgetId;
    let resolvedBudgetId = lockedBudgetId;

    if (!hasApproved && !lockedBudgetId) {
      const budgetId = body.budgetId?.trim();
      if (!budgetId) {
        throw new BadRequestException('Pos alokasi wajib dipilih saat approve.');
      }
      const budget = await this.prisma.budget.findFirst({
        where: { id: budgetId, deletedAt: null, isActive: true },
      });
      if (!budget) {
        throw new BadRequestException(
          'Pos alokasi tidak ditemukan atau tidak aktif.',
        );
      }
      const stats = await this.getAllocationStats(budgetId);
      const txAmount = this.toNumber(existing.totalAmount);
      if (
        existing.type === BudgetTransactionType.EXPENSE &&
        txAmount > stats.remaining
      ) {
        throw new BadRequestException(
          `Sisa alokasi "${budget.name}" tidak cukup (tersisa ${stats.remaining.toLocaleString('id-ID')}).`,
        );
      }
      resolvedBudgetId = budgetId;
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.budgetTransactionApprover.update({
        where: {
          transactionId_userId: { transactionId: id, userId: actor.id },
        },
        data: {
          decision: BudgetApprovalDecision.APPROVED,
          note: note ?? null,
          budgetId: !hasApproved && !lockedBudgetId ? resolvedBudgetId : undefined,
          decidedAt: new Date(),
        },
      });

      await tx.budgetApprovalLog.create({
        data: {
          transactionId: id,
          approverId: actor.id,
          decision: BudgetApprovalDecision.APPROVED,
          note: note ?? null,
        },
      });

      const [approverTotal, approverApproved] = await Promise.all([
        tx.budgetTransactionApprover.count({ where: { transactionId: id } }),
        tx.budgetTransactionApprover.count({
          where: {
            transactionId: id,
            decision: BudgetApprovalDecision.APPROVED,
          },
        }),
      ]);

      const allApproved =
        approverTotal > 0 && approverApproved === approverTotal;
      const txBudgetId =
        !lockedBudgetId && resolvedBudgetId ? resolvedBudgetId : undefined;

      return tx.budgetTransaction.update({
        where: { id },
        data: {
          ...(txBudgetId ? { budgetId: txBudgetId } : {}),
          ...(allApproved
            ? {
                status: BudgetTransactionStatus.APPROVED,
                rejectionNote: null,
              }
            : {}),
        },
        include: txInclude,
      });
    });

    if (updated.status === BudgetTransactionStatus.APPROVED) {
      const actorAvatar = await this.resolveActorAvatar(actor.id);
      await this.notifications.createMany(this.prisma, [
        {
          userId: existing.requesterId,
          actorId: actor.id,
          actorName: actor.name,
          actorAvatar,
          entityType: 'budget',
          entityId: id,
          entityName: existing.title,
          action: 'approved',
          message: `Transaksi "${existing.title}" Anda telah disetujui`,
        },
      ]);
    } else {
      const actorAvatar = await this.resolveActorAvatar(actor.id);
      const remaining = updated.transactionApprovers.filter(
        (a) => a.decision === null,
      );
      if (remaining.length) {
        await this.notifications.createMany(
          this.prisma,
          remaining.map((a) => ({
            userId: a.userId,
            actorId: actor.id,
            actorName: actor.name,
            actorAvatar,
            entityType: 'budget',
            entityId: id,
            entityName: existing.title,
            action: 'pending_approval',
            message: `${actor.name} telah menyetujui — menunggu persetujuan Anda untuk "${existing.title}"`,
          })),
        );
      }
    }
    return updated;
  }

  async rejectTransaction(actor: Actor, id: string, note: string) {
    this.assertBudgetAccess(actor);
    if (!note?.trim()) {
      throw new BadRequestException('Catatan penolakan wajib diisi.');
    }
    const existing = await this.getTxOrThrow(id);
    if (
      existing.status !== BudgetTransactionStatus.AWAITING_APPROVAL &&
      existing.status !== BudgetTransactionStatus.PENDING_APPROVAL
    ) {
      throw new BadRequestException('Transaksi tidak menunggu persetujuan.');
    }
    if (!(await this.canApprove(actor, id))) {
      throw new ForbiddenException(
        'Anda tidak memiliki akses untuk melakukan approval budget',
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.budgetTransactionApprover.update({
        where: {
          transactionId_userId: { transactionId: id, userId: actor.id },
        },
        data: {
          decision: BudgetApprovalDecision.REJECTED,
          note: note.trim(),
          decidedAt: new Date(),
        },
      });
      await tx.budgetApprovalLog.create({
        data: {
          transactionId: id,
          approverId: actor.id,
          decision: BudgetApprovalDecision.REJECTED,
          note: note.trim(),
        },
      });
      return tx.budgetTransaction.update({
        where: { id },
        data: {
          status: BudgetTransactionStatus.REJECTED,
          rejectionNote: note.trim(),
        },
        include: txInclude,
      });
    });

    const actorAvatar = await this.resolveActorAvatar(actor.id);

    await this.notifications.createMany(this.prisma, [
      {
        userId: existing.requesterId,
        actorId: actor.id,
        actorName: actor.name,
        actorAvatar,
        entityType: 'budget',
        entityId: id,
        entityName: existing.title,
        action: 'rejected',
        message: `${actor.name} menolak transaksi "${existing.title}": ${note.trim()}`,
      },
    ]);
    return updated;
  }

  private approvedTxWhere(
    filters: DashboardFilters,
  ): Prisma.BudgetTransactionWhereInput {
    const from = this.parseDate(filters.from);
    const to = this.parseDate(filters.to, true);
    return {
      deletedAt: null,
      status: BudgetTransactionStatus.APPROVED,
      ...(filters.category ? { category: filters.category } : {}),
      ...(from || to
        ? {
            transactionDate: {
              ...(from ? { gte: from } : {}),
              ...(to ? { lte: to } : {}),
            },
          }
        : {}),
    };
  }

  async dashboard(actor: Actor, filters: DashboardFilters) {
    this.assertBudgetAccess(actor);

    const myUnits = await buildEffectiveUnitAccess(this.prisma, actor.id);
    const myUnitIds = myUnits.map((u) => u.unitId);

    const unitFilter: Prisma.BudgetTransactionWhereInput = filters.unitId
      ? { unitId: filters.unitId }
      : this.isAdmin(actor.role)
        ? {}
        : myUnitIds.length
          ? { unitId: { in: myUnitIds } }
          : { unitId: null };

    const txWhere: Prisma.BudgetTransactionWhereInput = {
      ...this.approvedTxWhere(filters),
      ...unitFilter,
    };

    const [allocationRows, approvedTx, pendingCount, recentTx] = await Promise.all([
      this.prisma.budget.findMany({
        where: { deletedAt: null, isActive: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.budgetTransaction.findMany({
        where: txWhere,
        include: {
          requester: { select: { id: true, name: true } },
          budget: { select: { id: true, name: true } },
          unit: { select: { id: true, name: true } },
        },
      }),
      this.prisma.budgetTransaction.count({
        where: {
          deletedAt: null,
          status: BudgetTransactionStatus.AWAITING_APPROVAL,
          ...(filters.category ? { category: filters.category } : {}),
          ...unitFilter,
        },
      }),
      this.prisma.budgetTransaction.findMany({
        where: {
          AND: [await this.visibilityWhere(actor), unitFilter],
          ...(filters.category ? { category: filters.category } : {}),
        },
        include: {
          requester: { select: { id: true, name: true } },
          budget: { select: { id: true, name: true } },
          unit: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);

    const allocationBreakdown = await Promise.all(
      allocationRows.map(async (row) => {
        const stats = await this.getAllocationStats(row.id);
        return {
          id: row.id,
          name: row.name,
          period: row.period,
          description: row.description,
          ...stats,
        };
      }),
    );

    const totalAllocated = allocationBreakdown.reduce(
      (s, b) => s + b.allocated,
      0,
    );
    const expenses = approvedTx.filter(
      (t) => t.type === BudgetTransactionType.EXPENSE,
    );
    const incomes = approvedTx.filter(
      (t) => t.type === BudgetTransactionType.INCOME,
    );
    const totalExpense = expenses.reduce(
      (s, t) => s + this.toNumber(t.totalAmount),
      0,
    );
    const totalIncome = incomes.reduce(
      (s, t) => s + this.toNumber(t.totalAmount),
      0,
    );
    const remaining = totalAllocated - totalExpense + totalIncome;
    const absorptionPct =
      totalAllocated > 0 ? (totalExpense / totalAllocated) * 100 : 0;

    const allocationUsage = allocationBreakdown.map((a) => ({
      name: a.name,
      allocated: a.allocated,
      used: a.usedExpense,
      remaining: a.remaining,
    }));

    const monthMap = new Map<string, { month: string; income: number; expense: number }>();
    for (const t of approvedTx) {
      const d = new Date(t.transactionDate);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('id-ID', {
        month: 'short',
        year: 'numeric',
      });
      const row = monthMap.get(key) ?? { month: label, income: 0, expense: 0 };
      if (t.type === BudgetTransactionType.INCOME) {
        row.income += this.toNumber(t.totalAmount);
      } else {
        row.expense += this.toNumber(t.totalAmount);
      }
      monthMap.set(key, row);
    }
    const monthlyTrend = [...monthMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => v);

    const categoryMap = new Map<string, number>();
    for (const t of expenses) {
      categoryMap.set(
        t.category,
        (categoryMap.get(t.category) ?? 0) + this.toNumber(t.totalAmount),
      );
    }
    const categoryDistribution = [...categoryMap.entries()].map(
      ([category, amount]) => ({ category, amount }),
    );

    const TOP_DASHBOARD = 5;

    const topExpenses = [...expenses]
      .sort((a, b) => this.toNumber(b.totalAmount) - this.toNumber(a.totalAmount))
      .slice(0, TOP_DASHBOARD)
      .map((t) => ({
        id: t.id,
        title: t.title,
        amount: this.toNumber(t.totalAmount),
        category: t.category,
        transactionDate: t.transactionDate,
      }));

    const requesterMap = new Map<
      string,
      { requesterId: string; name: string; total: number; count: number }
    >();
    const allTxForRequesters = await this.prisma.budgetTransaction.findMany({
      where: {
        deletedAt: null,
        ...(filters.from || filters.to
          ? {
              transactionDate: {
                ...(this.parseDate(filters.from)
                  ? { gte: this.parseDate(filters.from) }
                  : {}),
                ...(this.parseDate(filters.to, true)
                  ? { lte: this.parseDate(filters.to, true) }
                  : {}),
              },
            }
          : {}),
      },
      include: { requester: { select: { id: true, name: true } } },
    });
    for (const t of allTxForRequesters) {
      const key = t.requesterId;
      const row = requesterMap.get(key) ?? {
        requesterId: key,
        name: t.requester.name,
        total: 0,
        count: 0,
      };
      row.total += this.toNumber(t.totalAmount);
      row.count += 1;
      requesterMap.set(key, row);
    }
    const topRequesters = [...requesterMap.values()]
      .sort((a, b) => b.count - a.count || b.total - a.total)
      .slice(0, TOP_DASHBOARD);

    return {
      summary: {
        totalAllocated,
        totalExpense,
        totalIncome,
        remaining,
        absorptionPct,
        pendingApprovalCount: pendingCount,
      },
      unitAccess: myUnits,
      allocationBreakdown,
      allocationUsage,
      monthlyTrend,
      categoryDistribution,
      recentTransactions: recentTx,
      topExpenses,
      topRequesters,
    };
  }

  private async listForExport(actor: Actor, filters: ListFilters) {
    const where = await this.buildListWhere(actor, filters);
    return this.prisma.budgetTransaction.findMany({
      where,
      include: {
        requester: { select: { name: true } },
        budget: { select: { name: true, period: true } },
        items: true,
      },
      orderBy: { transactionDate: 'desc' },
    });
  }

  private mapExportRow(r: {
    title: string;
    type: string;
    category: string;
    transactionDate: Date;
    totalAmount: Prisma.Decimal | number;
    status: string;
    notes: string | null;
    requester: { name: string };
    budget: { name: string; period: string | null } | null;
  }) {
    return {
      Tanggal: fmtDateDdMmYyyy(r.transactionDate),
      Judul: r.title,
      Jenis: budgetExportLabel(BUDGET_TYPE_LABELS, r.type),
      Kategori: budgetExportLabel(BUDGET_CATEGORY_LABELS, r.category),
      Pengaju: r.requester.name,
      'Alokasi anggaran': budgetAllocationExportLabel(r.budget),
      Nominal: this.toNumber(r.totalAmount),
      Status: budgetExportLabel(BUDGET_STATUS_LABELS, r.status),
      Keterangan: r.notes ?? '',
    };
  }

  async exportXlsx(actor: Actor, filters: ListFilters) {
    this.assertBudgetAdmin(actor);
    const rows = await this.listForExport(actor, filters);
    const data = rows.map((r) => this.mapExportRow(r));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Budget');
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    return {
      buffer,
      filename: `${budgetPdfFilename()}.xlsx`,
    };
  }

  async exportPdf(actor: Actor, filters: ListFilters) {
    this.assertBudgetAdmin(actor);
    const rows = await this.listForExport(actor, filters);
    const printedAt = fmtDateTimeDdMmYyyy(new Date());

    const headers = [
      'Tanggal',
      'Judul',
      'Jenis',
      'Kategori',
      'Pengaju',
      'Alokasi anggaran',
      'Nominal',
      'Status',
      'Keterangan',
    ];

    const dataRows = rows.map((r) => {
      const mapped = this.mapExportRow(r);
      return [
        mapped.Tanggal,
        pdfPlain(mapped.Judul, 70),
        pdfPlain(mapped.Jenis, 16),
        pdfPlain(mapped.Kategori, 22),
        pdfPlain(mapped.Pengaju, 32),
        pdfPlain(mapped['Alokasi anggaran'], 36),
        fmtIdrPdf(mapped.Nominal),
        pdfPlain(mapped.Status, 20),
        pdfPlain(mapped.Keterangan, 100),
      ];
    });

    const buffer = await renderTablePdfWithPdfKit({
      title: 'Laporan Transaksi Budget',
      subtitle: `${rows.length} transaksi · dicetak: ${printedAt}`,
      headers,
      dataRows,
      columnFractions: [0.08, 0.14, 0.07, 0.08, 0.1, 0.12, 0.09, 0.08, 0.24],
      emptyMessage: 'Tidak ada transaksi.',
    });

    return { buffer, filename: `${budgetPdfFilename()}.pdf` };
  }

  // ─── Chart of Accounts (COA) ─────────────────────────────────────────────

  private readonly COA_MAX_LEVEL = 3;

  private readonly ACCOUNT_TYPE_NORMAL: Record<string, string> = {
    [BudgetAccountType.ASSET]: BudgetNormalBalance.DEBIT,
    [BudgetAccountType.LIABILITY]: BudgetNormalBalance.CREDIT,
    [BudgetAccountType.EQUITY]: BudgetNormalBalance.CREDIT,
    [BudgetAccountType.INCOME]: BudgetNormalBalance.CREDIT,
    [BudgetAccountType.EXPENSE]: BudgetNormalBalance.DEBIT,
  };

  private async resolveTransactionAccount(body: Record<string, unknown>) {
    const accountIdRaw = (body.accountId as string | undefined)?.trim();
    if (accountIdRaw) {
      const acc = await this.prisma.budgetAccount.findUnique({
        where: { id: accountIdRaw },
      });
      if (!acc) throw new BadRequestException('Akun tidak ditemukan.');
      if (!acc.isActive) throw new BadRequestException('Akun tidak aktif.');
      if (acc.level !== this.COA_MAX_LEVEL) {
        throw new BadRequestException('Hanya akun level 3 yang dapat diposting.');
      }
      return { accountId: acc.id, category: acc.code };
    }

    const code = String(body.category ?? '').trim();
    if (code) {
      const acc = await this.prisma.budgetAccount.findUnique({ where: { code } });
      if (acc?.isActive && acc.level === this.COA_MAX_LEVEL) {
        return { accountId: acc.id, category: acc.code };
      }
      return { accountId: null, category: code };
    }

    throw new BadRequestException('Akun wajib dipilih.');
  }

  async listAccounts(actor: Actor, opts?: { postableOnly?: boolean; accountType?: string }) {
    this.assertBudgetAccess(actor);
    const where: Prisma.BudgetAccountWhereInput = {
      ...(opts?.postableOnly
        ? { level: this.COA_MAX_LEVEL, isActive: true }
        : {}),
      ...(opts?.accountType ? { accountType: opts.accountType } : {}),
    };
    return this.prisma.budgetAccount.findMany({
      where,
      orderBy: [{ code: 'asc' }],
      include: { parent: { select: { id: true, code: true, name: true } } },
    });
  }

  async listAccountTree(actor: Actor) {
    this.assertBudgetAccess(actor);
    const rows = await this.prisma.budgetAccount.findMany({
      orderBy: [{ code: 'asc' }],
    });
    type TreeNode = (typeof rows)[number] & { children: TreeNode[] };
    const map = new Map<string, TreeNode>();
    for (const row of rows) {
      map.set(row.id, { ...row, children: [] });
    }
    const roots: TreeNode[] = [];
    for (const node of map.values()) {
      if (node.parentId && map.has(node.parentId)) {
        map.get(node.parentId)!.children.push(node);
      } else {
        roots.push(node);
      }
    }
    return roots;
  }

  async createAccount(
    actor: Actor,
    data: {
      code: string;
      name: string;
      parentId?: string | null;
      accountType?: string;
      sortOrder?: number;
    },
  ) {
    this.assertAdmin(actor);
    const code = data.code.trim();
    const name = data.name.trim();
    if (!/^\d{4}$/.test(code)) {
      throw new BadRequestException('Kode akun harus 4 digit angka.');
    }
    if (!name) throw new BadRequestException('Nama akun wajib diisi.');

    const existing = await this.prisma.budgetAccount.findUnique({ where: { code } });
    if (existing) throw new BadRequestException('Kode akun sudah digunakan.');

    let level = 1;
    let accountType = data.accountType?.trim() ?? '';
    let normalBalance: string = BudgetNormalBalance.DEBIT;

    if (data.parentId) {
      const parent = await this.prisma.budgetAccount.findUnique({
        where: { id: data.parentId },
      });
      if (!parent) throw new NotFoundException('Akun induk tidak ditemukan.');
      if (parent.level >= this.COA_MAX_LEVEL) {
        throw new BadRequestException('Maksimum 3 level hierarki akun.');
      }
      level = parent.level + 1;
      accountType = parent.accountType;
      normalBalance = parent.normalBalance;
    } else {
      if (!accountType || !(accountType in this.ACCOUNT_TYPE_NORMAL)) {
        throw new BadRequestException('Tipe akun level 1 wajib diisi.');
      }
      normalBalance = this.ACCOUNT_TYPE_NORMAL[accountType] ?? BudgetNormalBalance.DEBIT;
    }

    return this.prisma.budgetAccount.create({
      data: {
        code,
        name,
        parentId: data.parentId ?? null,
        level,
        accountType,
        normalBalance,
        sortOrder: data.sortOrder ?? parseInt(code, 10),
        isSystem: false,
        isActive: true,
      },
    });
  }

  async updateAccount(
    actor: Actor,
    id: string,
    data: { name?: string; isActive?: boolean; sortOrder?: number },
  ) {
    this.assertAdmin(actor);
    const acc = await this.prisma.budgetAccount.findUnique({ where: { id } });
    if (!acc) throw new NotFoundException('Akun tidak ditemukan.');
    return this.prisma.budgetAccount.update({
      where: { id },
      data: {
        ...(data.name != null ? { name: data.name.trim() } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
      },
    });
  }

  async deleteAccount(actor: Actor, id: string) {
    this.assertAdmin(actor);
    const acc = await this.prisma.budgetAccount.findUnique({
      where: { id },
      include: { _count: { select: { children: true, transactions: true } } },
    });
    if (!acc) throw new NotFoundException('Akun tidak ditemukan.');
    if (acc.isSystem) {
      throw new BadRequestException('Akun sistem tidak dapat dihapus.');
    }
    if (acc._count.children > 0) {
      throw new BadRequestException('Hapus sub-akun terlebih dahulu.');
    }
    if (acc._count.transactions > 0) {
      throw new BadRequestException('Akun masih digunakan transaksi.');
    }
    await this.prisma.budgetAccount.delete({ where: { id } });
    return { ok: true };
  }

  /** Backend-ready summary grouped by account type (for future Neraca / L/R). */
  async accountReportSummary(actor: Actor) {
    this.assertBudgetAccess(actor);
    const accounts = await this.prisma.budgetAccount.findMany({
      where: { level: this.COA_MAX_LEVEL, isActive: true },
      orderBy: { code: 'asc' },
    });
    const approved = await this.prisma.budgetTransaction.findMany({
      where: {
        deletedAt: null,
        status: BudgetTransactionStatus.APPROVED,
      },
      select: {
        type: true,
        category: true,
        accountId: true,
        totalAmount: true,
      },
    });

    const balanceByCode = new Map<string, number>();
    for (const tx of approved) {
      const code =
        accounts.find((a) => a.id === tx.accountId)?.code ?? tx.category;
      const amount = this.toNumber(tx.totalAmount);
      const signed =
        tx.type === BudgetTransactionType.INCOME ? amount : -amount;
      balanceByCode.set(code, (balanceByCode.get(code) ?? 0) + signed);
    }

    const byType = new Map<
      string,
      { accountType: string; accounts: { code: string; name: string; balance: number }[]; total: number }
    >();

    for (const acc of accounts) {
      const balance = balanceByCode.get(acc.code) ?? 0;
      if (!byType.has(acc.accountType)) {
        byType.set(acc.accountType, {
          accountType: acc.accountType,
          accounts: [],
          total: 0,
        });
      }
      const group = byType.get(acc.accountType)!;
      group.accounts.push({ code: acc.code, name: acc.name, balance });
      group.total += balance;
    }

    return {
      generatedAt: new Date().toISOString(),
      groups: [...byType.values()],
    };
  }
}
