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
exports.ReportsDashboardController = void 0;
const common_1 = require("@nestjs/common");
const nestjs_better_auth_1 = require("@thallesp/nestjs-better-auth");
const reports_service_1 = require("./reports.service");
let ReportsDashboardController = class ReportsDashboardController {
    reports;
    constructor(reports) {
        this.reports = reports;
    }
    dashboard(session) {
        return this.reports.dashboard(session.user.id, session.user.role);
    }
    dashboardGanttBundle(session, projectId) {
        return this.reports.dashboardGanttBundle(session.user.id, session.user.role, projectId);
    }
    dashboardTaskDistribution(session, projectId) {
        return this.reports.dashboardTaskDistribution(session.user.id, session.user.role, projectId);
    }
    dashboardProgressOverview(session, projectId) {
        return this.reports.dashboardProgressOverview(session.user.id, session.user.role, projectId);
    }
    dashboardUpcomingDeadlines(session, projectId) {
        return this.reports.dashboardUpcomingDeadlines(session.user.id, session.user.role, projectId);
    }
};
exports.ReportsDashboardController = ReportsDashboardController;
__decorate([
    (0, common_1.Get)(),
    __param(0, (0, nestjs_better_auth_1.Session)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], ReportsDashboardController.prototype, "dashboard", null);
__decorate([
    (0, common_1.Get)('gantt-bundle'),
    __param(0, (0, nestjs_better_auth_1.Session)()),
    __param(1, (0, common_1.Query)('projectId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], ReportsDashboardController.prototype, "dashboardGanttBundle", null);
__decorate([
    (0, common_1.Get)('task-distribution'),
    __param(0, (0, nestjs_better_auth_1.Session)()),
    __param(1, (0, common_1.Query)('projectId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], ReportsDashboardController.prototype, "dashboardTaskDistribution", null);
__decorate([
    (0, common_1.Get)('progress-overview'),
    __param(0, (0, nestjs_better_auth_1.Session)()),
    __param(1, (0, common_1.Query)('projectId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], ReportsDashboardController.prototype, "dashboardProgressOverview", null);
__decorate([
    (0, common_1.Get)('upcoming-deadlines'),
    __param(0, (0, nestjs_better_auth_1.Session)()),
    __param(1, (0, common_1.Query)('projectId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], ReportsDashboardController.prototype, "dashboardUpcomingDeadlines", null);
exports.ReportsDashboardController = ReportsDashboardController = __decorate([
    (0, common_1.Controller)('reports/dashboard'),
    __metadata("design:paramtypes", [reports_service_1.ReportsService])
], ReportsDashboardController);
//# sourceMappingURL=reports-dashboard.controller.js.map