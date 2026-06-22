import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ProjectRole } from '../common/prisma-enums';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  buildListMeta,
  parseListPage,
  parseListPageSize,
} from '../common/list-pagination';
import { CompaniesService } from '../companies/companies.service';
import {
  filterAdditionalUnitIds,
} from './user-units.util';
import { auth } from '../auth/auth';
import { isAdminRole } from '../lib/project-access';
import { hashPassword } from 'better-auth/crypto';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateStatusDto } from './dto/update-status.dto';
import {
  buildValidatedImportRow,
  buildUserImportTemplateXlsx,
  DEFAULT_IMPORT_PASSWORD,
  mapHeaderToKeys,
  parseXlsxToTable,
  rowToObject,
  USER_IMPORT_ROLES,
  type ClientCompanyLookup,
  type ImportUserRow,
} from './user-import.util';

/** Read-only profile fields visible to any authenticated user. */
const userPublicProfileSelect = {
  id: true,
  name: true,
  username: true,
  email: true,
  phoneNumber: true,
  company: true,
  bio: true,
  linkedin: true,
  github: true,
  image: true,
} as const;

const userSelect = {
  id: true,
  name: true,
  email: true,
  username: true,
  role: true,
  status: true,
  image: true,
  phoneNumber: true,
  company: true,
  department: true,
  position: true,
  yearsOfExperience: true,
  campus: true,
  faculty: true,
  major: true,
  angkatan: true,
  createdAt: true,
  updatedAt: true,
  bio: true,
  linkedin: true,
  github: true,
  timezone: true,
  lastLogin: true,
  clientId: true,
  primaryUnitId: true,
  primaryUnit: { select: { id: true, name: true, code: true } },
} as const;

const unitAccessSelect = {
  unitAccess: {
    select: {
      unitId: true,
      unit: { select: { id: true, name: true, code: true } },
    },
  },
} as const;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly companies: CompaniesService,
  ) {}

  private assertAdmin(role: string) {
    if (role !== 'admin') throw new ForbiddenException();
  }

  private assertAdminOrPm(role: string) {
    if (!isAdminRole(role) && role !== 'pm') {
      throw new ForbiddenException();
    }
  }

  /** Undangan rapat: semua role internal kecuali client/viewer. */
  private assertCanListUsersForInvites(role: string) {
    const r = String(role ?? '').trim().toLowerCase();
    if (r === 'client' || r === 'viewer') {
      throw new ForbiddenException();
    }
  }

  /** Add user to every project tied to the same Client org (projectRole CLIENT). */
  private async syncClientUserToProjects(
    userId: string,
    clientId: string | null,
  ) {
    if (!clientId) return;
    const u = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    if (u?.role !== 'client') return;
    const projects = await this.prisma.project.findMany({
      where: { clientId, deletedAt: null },
      select: { id: true },
    });
    if (projects.length === 0) return;
    const existing = new Set(
      (
        await this.prisma.projectMember.findMany({
          where: { userId },
          select: { projectId: true },
        })
      ).map((r) => r.projectId),
    );
    const rows = projects
      .filter((p) => !existing.has(p.id))
      .map((p) => ({
        projectId: p.id,
        userId,
        projectRole: ProjectRole.CLIENT,
      }));
    if (rows.length === 0) return;
    await this.prisma.projectMember.createMany({
      data: rows,
      skipDuplicates: true,
    });
  }

  async list(actorRole: string) {
    this.assertCanListUsersForInvites(actorRole);
    return this.prisma.user.findMany({
      where: { deletedAt: null },
      select: { ...userSelect, ...unitAccessSelect },
      orderBy: { name: 'asc' },
    });
  }

  /** Merged company names for member filters (Company master + Client). */
  async distinctCompanyNames(actorRole: string) {
    this.assertAdminOrPm(actorRole);
    return this.companies.listMergedImportCompanyNames();
  }

  private buildUserListOrderBy(
    sortBy?: string,
    sortDir?: string,
  ): Prisma.UserOrderByWithRelationInput {
    const dir = sortDir === 'desc' ? 'desc' : 'asc';
    const allowed = new Set([
      'name',
      'email',
      'username',
      'role',
      'company',
      'department',
      'position',
      'status',
      'lastLogin',
    ]);
    if (sortBy && allowed.has(sortBy)) {
      return { [sortBy]: dir } as Prisma.UserOrderByWithRelationInput;
    }
    return { name: 'asc' };
  }

  /** Paginated list for /members UI (filters align with searchable columns there). */
  async listPaged(
    actorRole: string,
    q: {
      page?: string;
      take?: string;
      search?: string;
      role?: string;
      status?: string;
      company?: string;
      sortBy?: string;
      sortDir?: string;
    },
  ) {
    this.assertAdminOrPm(actorRole);
    const page = parseListPage(q.page);
    const take = parseListPageSize(q.take);
    const parts: Prisma.UserWhereInput[] = [{ deletedAt: null }];
    if (q.role?.trim()) {
      parts.push({ role: q.role.trim() });
    }
    if (q.status?.trim()) {
      parts.push({ status: q.status.trim() });
    }
    const co = q.company?.trim();
    if (co) {
      parts.push({ company: { equals: co, mode: 'insensitive' } });
    }
    const s = q.search?.trim();
    if (s) {
      parts.push({
        OR: [
          { name: { contains: s, mode: 'insensitive' } },
          { email: { contains: s, mode: 'insensitive' } },
          { username: { contains: s, mode: 'insensitive' } },
          { department: { contains: s, mode: 'insensitive' } },
          { position: { contains: s, mode: 'insensitive' } },
          { campus: { contains: s, mode: 'insensitive' } },
          { faculty: { contains: s, mode: 'insensitive' } },
          { major: { contains: s, mode: 'insensitive' } },
          { angkatan: { contains: s, mode: 'insensitive' } },
          { company: { contains: s, mode: 'insensitive' } },
        ],
      });
    }
    const where: Prisma.UserWhereInput =
      parts.length === 1 ? parts[0]! : { AND: parts };
    const orderBy = this.buildUserListOrderBy(q.sortBy, q.sortDir);
    const [total, data] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        select: { ...userSelect, ...unitAccessSelect },
        orderBy,
        skip: (page - 1) * take,
        take,
      }),
    ]);
    return { data, meta: buildListMeta(total, page, take) };
  }

  /** Portal users linked to a client company (`User.clientId`). Admin & PM only. */
  async listByClientId(actorRole: string, clientId: string) {
    this.assertAdminOrPm(actorRole);
    const cl = await this.prisma.client.findUnique({
      where: { id: clientId },
      select: { id: true },
    });
    if (!cl) throw new NotFoundException('Client not found');
    return this.prisma.user.findMany({
      where: { clientId, deletedAt: null },
      select: userSelect,
      orderBy: { name: 'asc' },
    });
  }

  async create(actorRole: string, dto: CreateUserDto) {
    this.assertAdmin(actorRole);
    let companyForAuth = dto.company;
    let linkedClientId: string | undefined;
    if (dto.role === 'client') {
      if (!dto.clientId?.trim()) {
        throw new BadRequestException(
          'Client company is required for users with the client role',
        );
      }
      const cl = await this.prisma.client.findUnique({
        where: { id: dto.clientId },
        select: { companyName: true },
      });
      if (!cl) throw new BadRequestException('Client company not found');
      companyForAuth = cl.companyName;
      linkedClientId = dto.clientId;
    } else if (dto.company?.trim()) {
      companyForAuth = await this.companies.assertCompanyAllowedForNonClient(
        dto.company,
      );
    }
    await auth.api.signUpEmail({
      body: {
        email: dto.email,
        name: dto.name,
        password: dto.password,
        username: dto.username,
        role: dto.role,
        status: (dto.status as 'active' | 'inactive' | 'invited') ?? 'active',
        phoneNumber: dto.phoneNumber,
        company: companyForAuth,
        clientId: linkedClientId,
        department: dto.department,
        position: dto.position,
        yearsOfExperience: dto.yearsOfExperience,
        campus: dto.campus,
        faculty: dto.faculty,
        major: dto.major,
        angkatan: dto.angkatan,
        bio: dto.bio,
        linkedin: dto.linkedin,
        github: dto.github,
        timezone: dto.timezone ?? 'Asia/Jakarta',
      },
    });
    const u = await this.prisma.user.findFirst({
      where: { username: dto.username },
    });
    if (!u) throw new NotFoundException('User not found after create');
    await this.prisma.user.update({
      where: { id: u.id },
      data: {
        department: dto.department,
        position: dto.position,
        yearsOfExperience: dto.yearsOfExperience,
        campus: dto.campus,
        faculty: dto.faculty,
        major: dto.major,
        angkatan: dto.angkatan,
        bio: dto.bio,
        linkedin: dto.linkedin,
        github: dto.github,
        timezone: dto.timezone ?? 'Asia/Jakarta',
        ...(dto.status ? { status: dto.status } : {}),
        ...(linkedClientId
          ? { clientId: linkedClientId, company: companyForAuth }
          : {}),
      },
    });
    const created = await this.prisma.user.findFirstOrThrow({
      where: { id: u.id },
      select: userSelect,
    });
    if (linkedClientId) {
      await this.syncClientUserToProjects(created.id, linkedClientId);
    }
    return created;
  }

  async getPublicProfile(id: string) {
    const u = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: userPublicProfileSelect,
    });
    if (!u) throw new NotFoundException();
    return u;
  }

  async getById(actorRole: string, actorId: string, id: string) {
    if (actorRole !== 'admin' && actorId !== id) {
      throw new ForbiddenException();
    }
    const u = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: {
        ...userSelect,
        bio: true,
        linkedin: true,
        github: true,
        timezone: true,
        ...unitAccessSelect,
      },
    });
    if (!u) throw new NotFoundException();
    return u;
  }

  async update(actorRole: string, actorId: string, id: string, dto: UpdateUserDto) {
    if (actorRole !== 'admin' && actorId !== id) {
      throw new ForbiddenException();
    }
    if (dto.role && actorRole !== 'admin') {
      delete (dto as { role?: string }).role;
    }
    if (dto.status !== undefined && actorRole !== 'admin') {
      delete (dto as { status?: string }).status;
    }
    if (dto.clientId !== undefined && actorRole !== 'admin') {
      delete (dto as { clientId?: string }).clientId;
    }
    if (actorRole !== 'admin') {
      delete (dto as { company?: string }).company;
      delete (dto as { department?: string }).department;
      delete (dto as { position?: string }).position;
      delete (dto as { yearsOfExperience?: string }).yearsOfExperience;
      delete (dto as { unitIds?: string[] }).unitIds;
      delete (dto as { primaryUnitId?: string | null }).primaryUnitId;
    }

    const existing = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: { role: true, clientId: true, primaryUnitId: true },
    });
    if (!existing) throw new NotFoundException();

    let nextUsername: string | undefined = undefined;
    if (dto.username !== undefined) {
      const un = dto.username.trim().toLowerCase();
      if (!un) {
        throw new BadRequestException('Username cannot be empty');
      }
      const taken = await this.prisma.user.findFirst({
        where: { username: un, id: { not: id }, deletedAt: null },
        select: { id: true },
      });
      if (taken) {
        throw new BadRequestException('Username already taken');
      }
      nextUsername = un;
    }

    const nextRole =
      actorRole === 'admin' && dto.role !== undefined
        ? dto.role
        : existing.role;

    let resolvedClientId: string | null | undefined = undefined;
    let resolvedCompany: string | null | undefined = undefined;

    if (nextRole === 'client') {
      const cid =
        dto.clientId !== undefined && dto.clientId !== ''
          ? dto.clientId
          : existing.clientId ?? '';
      if (!cid) {
        throw new BadRequestException(
          'Client company is required for users with the client role',
        );
      }
      const cl = await this.prisma.client.findUnique({
        where: { id: cid },
        select: { companyName: true },
      });
      if (!cl) throw new BadRequestException('Client company not found');
      resolvedClientId = cid;
      resolvedCompany = cl.companyName;
    } else if (
      actorRole === 'admin' &&
      dto.role !== undefined &&
      dto.role !== 'client'
    ) {
      resolvedClientId = null;
    }

    let validatedNonClientCompany: string | null | undefined = undefined;
    if (nextRole !== 'client' && dto.company !== undefined) {
      if (dto.company.trim()) {
        validatedNonClientCompany =
          await this.companies.assertCompanyAllowedForNonClient(dto.company);
      } else {
        validatedNonClientCompany = null;
      }
    }

    if (dto.primaryUnitId !== undefined) {
      const pid = dto.primaryUnitId?.trim() || null;
      if (pid) {
        const unit = await this.prisma.unit.findUnique({
          where: { id: pid },
          select: { id: true },
        });
        if (!unit) throw new BadRequestException('Unit asal tidak ditemukan.');
      }
    }

    const u = await this.prisma.$transaction(async (tx) => {
      const nextPrimary =
        dto.primaryUnitId !== undefined
          ? dto.primaryUnitId?.trim() || null
          : undefined;

      if (dto.unitIds !== undefined && actorRole === 'admin') {
        const effectivePrimary =
          nextPrimary !== undefined ? nextPrimary : existing.primaryUnitId;
        const additional = filterAdditionalUnitIds(
          dto.unitIds,
          effectivePrimary,
        );
        await tx.userUnit.deleteMany({ where: { userId: id } });
        if (additional.length > 0) {
          await tx.userUnit.createMany({
            data: additional.map((unitId) => ({ userId: id, unitId })),
            skipDuplicates: true,
          });
        }
      }

      if (nextPrimary !== undefined && nextPrimary) {
        await tx.userUnit.deleteMany({
          where: { userId: id, unitId: nextPrimary },
        });
      }

      return tx.user.update({
        where: { id },
        data: {
          email: dto.email,
          name: dto.name,
          ...(nextUsername !== undefined ? { username: nextUsername } : {}),
          phoneNumber: dto.phoneNumber,
          company:
            resolvedCompany !== undefined
              ? resolvedCompany
              : validatedNonClientCompany !== undefined
                ? validatedNonClientCompany
                : dto.company !== undefined
                  ? dto.company
                  : undefined,
          department: dto.department,
          position: dto.position,
          yearsOfExperience: dto.yearsOfExperience,
          campus: dto.campus,
          faculty: dto.faculty,
          major: dto.major,
          angkatan: dto.angkatan,
          bio: dto.bio,
          linkedin: dto.linkedin,
          github: dto.github,
          timezone: dto.timezone,
          ...(dto.image !== undefined
            ? { image: dto.image && dto.image.length > 0 ? dto.image : null }
            : {}),
          ...(resolvedClientId !== undefined ? { clientId: resolvedClientId } : {}),
          ...(actorRole === 'admin' && dto.role !== undefined
            ? { role: dto.role }
            : {}),
          ...(actorRole === 'admin' && dto.status !== undefined
            ? { status: dto.status }
            : {}),
          ...(nextPrimary !== undefined ? { primaryUnitId: nextPrimary } : {}),
        },
        select: { ...userSelect, ...unitAccessSelect },
      });
    });
    if (u.clientId) {
      await this.syncClientUserToProjects(u.id, u.clientId);
    }
    return u;
  }

  async setPassword(
    actorRole: string,
    actorId: string,
    userId: string,
    password: string,
  ) {
    if (actorRole !== 'admin' && actorId !== userId) {
      throw new ForbiddenException();
    }
    const hashed = await hashPassword(password);
    const acc = await this.prisma.account.findFirst({
      where: { userId, providerId: 'credential' },
    });
    if (!acc) throw new NotFoundException('Credential account not found');
    await this.prisma.account.update({
      where: { id: acc.id },
      data: { password: hashed },
    });
    return { ok: true };
  }

  async updateStatus(actorRole: string, id: string, body: UpdateStatusDto) {
    this.assertAdmin(actorRole);
    const row = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: { id: true },
    });
    if (!row) throw new NotFoundException();
    return this.prisma.$transaction(async (tx) => {
      if (body.status === 'inactive') {
        await tx.session.deleteMany({ where: { userId: id } });
      }
      return tx.user.update({
        where: { id },
        data: { status: body.status },
        select: userSelect,
      });
    });
  }

  async remove(actorRole: string, id: string) {
    this.assertAdmin(actorRole);
    const row = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: { id: true },
    });
    if (!row) throw new NotFoundException();
    await this.prisma.$transaction([
      this.prisma.session.deleteMany({ where: { userId: id } }),
      this.prisma.user.update({
        where: { id },
        data: { deletedAt: new Date() },
      }),
    ]);
    return { ok: true };
  }

  /** Distinct company names for import template dropdowns. */
  private async listImportCompanyOptions(): Promise<string[]> {
    return this.companies.listMergedImportCompanyNames();
  }

  private async buildClientCompanyLookup(): Promise<ClientCompanyLookup> {
    const clients = await this.prisma.client.findMany({
      where: { deletedAt: null },
      select: { id: true, companyName: true },
    });
    const map: ClientCompanyLookup = new Map();
    for (const cl of clients) {
      const name = cl.companyName.trim();
      if (name) {
        map.set(name.toLowerCase(), cl.id);
      }
    }
    return map;
  }

  async getImportTemplateXlsx(): Promise<Buffer> {
    const companies = await this.listImportCompanyOptions();
    return buildUserImportTemplateXlsx({
      roles: USER_IMPORT_ROLES,
      companies,
    });
  }

  async importFromXlsx(
    actorRole: string,
    file: Buffer,
  ): Promise<{
    created: number;
    failed: { line: number; email?: string; error: string }[];
  }> {
    this.assertAdmin(actorRole);
    const table = parseXlsxToTable(file);
    if (table.length < 2) {
      throw new BadRequestException(
        'Berkas Excel (.xlsx) wajib memuat baris header dan minimal satu baris data (sheet pertama).',
      );
    }
    const headers = table[0] ?? [];
    const colMap = mapHeaderToKeys(headers);
    if (colMap.size === 0) {
      throw new BadRequestException(
        'Header lembar tidak dikenali. Gunakan baris header seperti template: Full_Name, Email, … (sheet pertama).',
      );
    }
    const failed: { line: number; email?: string; error: string }[] = [];
    let created = 0;
    const clientCompanies = await this.buildClientCompanyLookup();
    const companyMaster = await this.companies.buildActiveCompanyNameLookup();
    for (let i = 1; i < table.length; i += 1) {
      const lineNo = i + 1;
      const cells = table[i] ?? [];
      const o = rowToObject(cells, colMap) as ImportUserRow;
      const built = buildValidatedImportRow(
        o,
        lineNo,
        clientCompanies,
        companyMaster,
      );
      if (built.type === 'skip') {
        continue;
      }
      if (built.type === 'error') {
        failed.push({ line: lineNo, email: o.email, error: built.error });
        continue;
      }
      const row = built.row;
      try {
        await this.create(actorRole, {
          name: row.name,
          email: row.email,
          username: row.username,
          password: DEFAULT_IMPORT_PASSWORD,
          role: row.role,
          status: row.status,
          phoneNumber: row.phoneNumber,
          company: row.company,
          clientId: row.clientId,
          department: row.department,
          position: row.position,
          yearsOfExperience: row.yearsOfExperience,
          campus: row.campus,
          faculty: row.faculty,
          major: row.major,
          angkatan: row.angkatan,
        });
        created += 1;
      } catch (e) {
        let msg = 'Gagal membuat user';
        if (e instanceof HttpException) {
          const res = e.getResponse();
          if (typeof res === 'string') {
            msg = res;
          } else if (res && typeof res === 'object' && 'message' in res) {
            const m = (res as { message: string | string[] }).message;
            msg = Array.isArray(m) ? m.join(', ') : String(m);
          } else {
            msg = e.message;
          }
        } else if (e instanceof Error) {
          msg = e.message;
        }
        failed.push({
          line: lineNo,
          email: row.email,
          error: msg,
        });
      }
    }
    return { created, failed };
  }
}
