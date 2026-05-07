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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.UsersController = void 0;
const common_1 = require("@nestjs/common");
const platform_express_1 = require("@nestjs/platform-express");
const nestjs_better_auth_1 = require("@thallesp/nestjs-better-auth");
const users_service_1 = require("./users.service");
const create_user_dto_1 = require("./dto/create-user.dto");
const update_user_dto_1 = require("./dto/update-user.dto");
const update_status_dto_1 = require("./dto/update-status.dto");
const set_password_dto_1 = require("./dto/set-password.dto");
let UsersController = class UsersController {
    users;
    constructor(users) {
        this.users = users;
    }
    memberCompanyOptions(session) {
        return this.users.distinctCompanyNames(session.user.role);
    }
    list(session, page, take, search, role, status, company, sortBy, sortDir) {
        const actorRole = session.user.role;
        if (page !== undefined || take !== undefined) {
            return this.users.listPaged(actorRole, {
                page,
                take,
                search,
                role,
                status,
                company,
                sortBy,
                sortDir,
            });
        }
        return this.users.list(actorRole);
    }
    importTemplate(res) {
        const buf = this.users.getImportTemplateXlsx();
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename="simpro-users-import-template.xlsx"');
        return res.send(buf);
    }
    importXlsx(session, file) {
        if (!file?.buffer?.length) {
            throw new common_1.BadRequestException('Unggah berkas Excel (.xlsx).');
        }
        const name = (file.originalname ?? '').toLowerCase();
        const mime = file.mimetype ?? '';
        const isXlsx = name.endsWith('.xlsx') ||
            mime ===
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
            mime === 'application/octet-stream';
        if (!isXlsx) {
            throw new common_1.BadRequestException('Gunakan file Excel .xlsx (bukan .csv).');
        }
        return this.users.importFromXlsx(session.user.role, file.buffer);
    }
    create(session, dto) {
        return this.users.create(session.user.role, dto);
    }
    get(session, id) {
        return this.users.getById(session.user.role, session.user.id, id);
    }
    patchStatus(session, id, body) {
        return this.users.updateStatus(session.user.role, id, body);
    }
    setPassword(session, id, body) {
        return this.users.setPassword(session.user.role, session.user.id, id, body.password);
    }
    patch(session, id, dto) {
        return this.users.update(session.user.role, session.user.id, id, dto);
    }
    remove(session, id) {
        return this.users.remove(session.user.role, id);
    }
};
exports.UsersController = UsersController;
__decorate([
    (0, common_1.Get)('meta/company-options'),
    __param(0, (0, nestjs_better_auth_1.Session)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "memberCompanyOptions", null);
__decorate([
    (0, common_1.Get)(),
    __param(0, (0, nestjs_better_auth_1.Session)()),
    __param(1, (0, common_1.Query)('page')),
    __param(2, (0, common_1.Query)('take')),
    __param(3, (0, common_1.Query)('search')),
    __param(4, (0, common_1.Query)('role')),
    __param(5, (0, common_1.Query)('status')),
    __param(6, (0, common_1.Query)('company')),
    __param(7, (0, common_1.Query)('sortBy')),
    __param(8, (0, common_1.Query)('sortDir')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String, String, String, String, String, String, String]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "list", null);
__decorate([
    (0, common_1.Get)('import/template'),
    __param(0, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "importTemplate", null);
__decorate([
    (0, common_1.Post)('import'),
    (0, common_1.UseInterceptors)((0, platform_express_1.FileInterceptor)('file')),
    __param(0, (0, nestjs_better_auth_1.Session)()),
    __param(1, (0, common_1.UploadedFile)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "importXlsx", null);
__decorate([
    (0, common_1.Post)(),
    __param(0, (0, nestjs_better_auth_1.Session)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, create_user_dto_1.CreateUserDto]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "create", null);
__decorate([
    (0, common_1.Get)(':id'),
    __param(0, (0, nestjs_better_auth_1.Session)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "get", null);
__decorate([
    (0, common_1.Patch)(':id/status'),
    __param(0, (0, nestjs_better_auth_1.Session)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, update_status_dto_1.UpdateStatusDto]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "patchStatus", null);
__decorate([
    (0, common_1.Patch)(':id/password'),
    __param(0, (0, nestjs_better_auth_1.Session)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, set_password_dto_1.SetPasswordDto]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "setPassword", null);
__decorate([
    (0, common_1.Patch)(':id'),
    __param(0, (0, nestjs_better_auth_1.Session)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, update_user_dto_1.UpdateUserDto]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "patch", null);
__decorate([
    (0, common_1.Delete)(':id'),
    __param(0, (0, nestjs_better_auth_1.Session)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "remove", null);
exports.UsersController = UsersController = __decorate([
    (0, common_1.Controller)('users'),
    __metadata("design:paramtypes", [users_service_1.UsersService])
], UsersController);
//# sourceMappingURL=users.controller.js.map