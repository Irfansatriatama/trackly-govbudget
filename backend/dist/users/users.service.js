"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.UsersService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../prisma/prisma.service");
const list_pagination_1 = require("../common/list-pagination");
const auth_1 = require("../auth/auth");
const crypto_1 = require("better-auth/crypto");
const user_import_util_1 = require("./user-import.util");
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
};
let UsersService = class UsersService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    assertAdmin(role) {
        if (role !== 'admin')
            throw new common_1.ForbiddenException();
    }
    assertAdminOrPm(role) {
        if (role !== 'admin' && role !== 'pm')
            throw new common_1.ForbiddenException();
    }
    async syncClientUserToProjects(userId, clientId) {
        if (!clientId)
            return;
        const u = await this.prisma.user.findUnique({
            where: { id: userId },
            select: { role: true },
        });
        if (u?.role !== 'client')
            return;
        const projects = await this.prisma.project.findMany({
            where: { clientId, deletedAt: null },
            select: { id: true },
        });
        if (projects.length === 0)
            return;
        const existing = new Set((await this.prisma.projectMember.findMany({
            where: { userId },
            select: { projectId: true },
        })).map((r) => r.projectId));
        const rows = projects
            .filter((p) => !existing.has(p.id))
            .map((p) => ({
            projectId: p.id,
            userId,
            projectRole: client_1.ProjectRole.CLIENT,
        }));
        if (rows.length === 0)
            return;
        await this.prisma.projectMember.createMany({
            data: rows,
            skipDuplicates: true,
        });
    }
    async list(actorRole) {
        this.assertAdminOrPm(actorRole);
        return this.prisma.user.findMany({
            where: { deletedAt: null },
            select: userSelect,
            orderBy: { name: 'asc' },
        });
    }
    async distinctCompanyNames(actorRole) {
        this.assertAdminOrPm(actorRole);
        const rows = await this.prisma.user.findMany({
            where: {
                deletedAt: null,
                company: { not: null },
            },
            select: { company: true },
            distinct: ['company'],
            orderBy: { company: 'asc' },
        });
        const out = [];
        const seen = new Set();
        for (const r of rows) {
            const c = r.company?.trim();
            if (!c || seen.has(c.toLowerCase()))
                continue;
            seen.add(c.toLowerCase());
            out.push(c);
        }
        return out;
    }
    buildUserListOrderBy(sortBy, sortDir) {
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
            return { [sortBy]: dir };
        }
        return { name: 'asc' };
    }
    async listPaged(actorRole, q) {
        this.assertAdminOrPm(actorRole);
        const page = (0, list_pagination_1.parseListPage)(q.page);
        const take = (0, list_pagination_1.parseListPageSize)(q.take);
        const parts = [{ deletedAt: null }];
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
        const where = parts.length === 1 ? parts[0] : { AND: parts };
        const orderBy = this.buildUserListOrderBy(q.sortBy, q.sortDir);
        const [total, data] = await this.prisma.$transaction([
            this.prisma.user.count({ where }),
            this.prisma.user.findMany({
                where,
                select: userSelect,
                orderBy,
                skip: (page - 1) * take,
                take,
            }),
        ]);
        return { data, meta: (0, list_pagination_1.buildListMeta)(total, page, take) };
    }
    async listByClientId(actorRole, clientId) {
        this.assertAdminOrPm(actorRole);
        const cl = await this.prisma.client.findUnique({
            where: { id: clientId },
            select: { id: true },
        });
        if (!cl)
            throw new common_1.NotFoundException('Client not found');
        return this.prisma.user.findMany({
            where: { clientId, deletedAt: null },
            select: userSelect,
            orderBy: { name: 'asc' },
        });
    }
    async create(actorRole, dto) {
        this.assertAdmin(actorRole);
        let companyForAuth = dto.company;
        let linkedClientId;
        if (dto.role === 'client') {
            if (!dto.clientId?.trim()) {
                throw new common_1.BadRequestException('Client company is required for users with the client role');
            }
            const cl = await this.prisma.client.findUnique({
                where: { id: dto.clientId },
                select: { companyName: true },
            });
            if (!cl)
                throw new common_1.BadRequestException('Client company not found');
            companyForAuth = cl.companyName;
            linkedClientId = dto.clientId;
        }
        await auth_1.auth.api.signUpEmail({
            body: {
                email: dto.email,
                name: dto.name,
                password: dto.password,
                username: dto.username,
                role: dto.role,
                status: dto.status ?? 'active',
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
        if (!u)
            throw new common_1.NotFoundException('User not found after create');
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
    async getById(actorRole, actorId, id) {
        if (actorRole !== 'admin' && actorId !== id) {
            throw new common_1.ForbiddenException();
        }
        const u = await this.prisma.user.findFirst({
            where: { id, deletedAt: null },
            select: { ...userSelect, bio: true, linkedin: true, github: true, timezone: true },
        });
        if (!u)
            throw new common_1.NotFoundException();
        return u;
    }
    async update(actorRole, actorId, id, dto) {
        if (actorRole !== 'admin' && actorId !== id) {
            throw new common_1.ForbiddenException();
        }
        if (dto.role && actorRole !== 'admin') {
            delete dto.role;
        }
        if (dto.status !== undefined && actorRole !== 'admin') {
            delete dto.status;
        }
        if (dto.clientId !== undefined && actorRole !== 'admin') {
            delete dto.clientId;
        }
        const existing = await this.prisma.user.findFirst({
            where: { id, deletedAt: null },
            select: { role: true, clientId: true },
        });
        if (!existing)
            throw new common_1.NotFoundException();
        let nextUsername = undefined;
        if (dto.username !== undefined) {
            const un = dto.username.trim().toLowerCase();
            if (!un) {
                throw new common_1.BadRequestException('Username cannot be empty');
            }
            const taken = await this.prisma.user.findFirst({
                where: { username: un, id: { not: id }, deletedAt: null },
                select: { id: true },
            });
            if (taken) {
                throw new common_1.BadRequestException('Username already taken');
            }
            nextUsername = un;
        }
        const nextRole = actorRole === 'admin' && dto.role !== undefined
            ? dto.role
            : existing.role;
        let resolvedClientId = undefined;
        let resolvedCompany = undefined;
        if (nextRole === 'client') {
            const cid = dto.clientId !== undefined && dto.clientId !== ''
                ? dto.clientId
                : existing.clientId ?? '';
            if (!cid) {
                throw new common_1.BadRequestException('Client company is required for users with the client role');
            }
            const cl = await this.prisma.client.findUnique({
                where: { id: cid },
                select: { companyName: true },
            });
            if (!cl)
                throw new common_1.BadRequestException('Client company not found');
            resolvedClientId = cid;
            resolvedCompany = cl.companyName;
        }
        else if (actorRole === 'admin' &&
            dto.role !== undefined &&
            dto.role !== 'client') {
            resolvedClientId = null;
        }
        const u = await this.prisma.user.update({
            where: { id },
            data: {
                email: dto.email,
                name: dto.name,
                ...(nextUsername !== undefined ? { username: nextUsername } : {}),
                phoneNumber: dto.phoneNumber,
                company: resolvedCompany !== undefined
                    ? resolvedCompany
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
            },
            select: userSelect,
        });
        if (u.clientId) {
            await this.syncClientUserToProjects(u.id, u.clientId);
        }
        return u;
    }
    async setPassword(actorRole, actorId, userId, password) {
        if (actorRole !== 'admin' && actorId !== userId) {
            throw new common_1.ForbiddenException();
        }
        const hashed = await (0, crypto_1.hashPassword)(password);
        const acc = await this.prisma.account.findFirst({
            where: { userId, providerId: 'credential' },
        });
        if (!acc)
            throw new common_1.NotFoundException('Credential account not found');
        await this.prisma.account.update({
            where: { id: acc.id },
            data: { password: hashed },
        });
        return { ok: true };
    }
    async updateStatus(actorRole, id, body) {
        this.assertAdmin(actorRole);
        const row = await this.prisma.user.findFirst({
            where: { id, deletedAt: null },
            select: { id: true },
        });
        if (!row)
            throw new common_1.NotFoundException();
        return this.prisma.user.update({
            where: { id },
            data: { status: body.status },
            select: userSelect,
        });
    }
    async remove(actorRole, id) {
        this.assertAdmin(actorRole);
        const row = await this.prisma.user.findFirst({
            where: { id, deletedAt: null },
            select: { id: true },
        });
        if (!row)
            throw new common_1.NotFoundException();
        await this.prisma.$transaction([
            this.prisma.session.deleteMany({ where: { userId: id } }),
            this.prisma.user.update({
                where: { id },
                data: { deletedAt: new Date() },
            }),
        ]);
        return { ok: true };
    }
    getImportTemplateXlsx() {
        return (0, user_import_util_1.buildUserImportTemplateXlsx)();
    }
    async importFromXlsx(actorRole, file) {
        this.assertAdmin(actorRole);
        const table = (0, user_import_util_1.parseXlsxToTable)(file);
        if (table.length < 2) {
            throw new common_1.BadRequestException('Berkas Excel (.xlsx) wajib memuat baris header dan minimal satu baris data (sheet pertama).');
        }
        const headers = table[0] ?? [];
        const colMap = (0, user_import_util_1.mapHeaderToKeys)(headers);
        if (colMap.size === 0) {
            throw new common_1.BadRequestException('Header lembar tidak dikenali. Gunakan baris header seperti template: Full_Name, Email, … (sheet pertama).');
        }
        const failed = [];
        let created = 0;
        for (let i = 1; i < table.length; i += 1) {
            const lineNo = i + 1;
            const cells = table[i] ?? [];
            const o = (0, user_import_util_1.rowToObject)(cells, colMap);
            const built = (0, user_import_util_1.buildValidatedImportRow)(o, lineNo);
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
                    password: user_import_util_1.DEFAULT_IMPORT_PASSWORD,
                    role: row.role,
                    status: row.status,
                    phoneNumber: row.phoneNumber,
                    company: row.company,
                    department: row.department,
                    position: row.position,
                    yearsOfExperience: row.yearsOfExperience,
                    campus: row.campus,
                    faculty: row.faculty,
                    major: row.major,
                    angkatan: row.angkatan,
                });
                created += 1;
            }
            catch (e) {
                let msg = 'Gagal membuat user';
                if (e instanceof common_1.HttpException) {
                    const res = e.getResponse();
                    if (typeof res === 'string') {
                        msg = res;
                    }
                    else if (res && typeof res === 'object' && 'message' in res) {
                        const m = res.message;
                        msg = Array.isArray(m) ? m.join(', ') : String(m);
                    }
                    else {
                        msg = e.message;
                    }
                }
                else if (e instanceof Error) {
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
};
exports.UsersService = UsersService;
exports.UsersService = UsersService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], UsersService);
//# sourceMappingURL=users.service.js.map