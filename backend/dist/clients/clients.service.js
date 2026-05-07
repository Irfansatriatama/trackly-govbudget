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
exports.ClientsService = void 0;
const common_1 = require("@nestjs/common");
const list_pagination_1 = require("../common/list-pagination");
const prisma_service_1 = require("../prisma/prisma.service");
let ClientsService = class ClientsService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    list() {
        return this.prisma.client.findMany({
            where: { deletedAt: null },
            orderBy: { companyName: 'asc' },
        });
    }
    buildClientListOrderBy(sortBy, sortDir) {
        const dir = sortDir === 'desc' ? 'desc' : 'asc';
        const allowed = new Set([
            'companyName',
            'contactPerson',
            'contactEmail',
            'industry',
            'status',
            'createdAt',
        ]);
        if (sortBy && allowed.has(sortBy)) {
            return { [sortBy]: dir };
        }
        return { companyName: 'asc' };
    }
    async listPaged(q) {
        const page = (0, list_pagination_1.parseListPage)(q.page);
        const take = (0, list_pagination_1.parseListPageSize)(q.take);
        const where = { deletedAt: null };
        if (q.status?.trim())
            where.status = q.status.trim();
        if (q.industry?.trim())
            where.industry = q.industry.trim();
        const s = q.search?.trim();
        if (s) {
            where.OR = [
                { companyName: { contains: s, mode: 'insensitive' } },
                { contactPerson: { contains: s, mode: 'insensitive' } },
                { contactEmail: { contains: s, mode: 'insensitive' } },
            ];
        }
        const orderBy = this.buildClientListOrderBy(q.sortBy, q.sortDir);
        const [total, data] = await this.prisma.$transaction([
            this.prisma.client.count({ where }),
            this.prisma.client.findMany({
                where,
                orderBy,
                skip: (page - 1) * take,
                take,
            }),
        ]);
        return { data, meta: (0, list_pagination_1.buildListMeta)(total, page, take) };
    }
    create(body) {
        return this.prisma.client.create({
            data: {
                companyName: body.companyName,
                industry: body.industry,
                contactPerson: body.contactPerson,
                contactEmail: body.contactEmail,
                contactPhone: body.contactPhone,
                address: body.address,
                website: body.website,
                notes: body.notes,
                logo: body.logo,
                status: body.status ?? 'active',
            },
        });
    }
    get(id) {
        return this.prisma.client.findFirstOrThrow({
            where: { id, deletedAt: null },
        });
    }
    update(id, body) {
        const data = { ...body };
        if (data.logo === '') {
            data.logo = null;
        }
        return this.prisma.client.update({
            where: { id },
            data: data,
        });
    }
    async remove(id) {
        await this.prisma.client.update({
            where: { id },
            data: { deletedAt: new Date() },
        });
        return { ok: true };
    }
};
exports.ClientsService = ClientsService;
exports.ClientsService = ClientsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], ClientsService);
//# sourceMappingURL=clients.service.js.map