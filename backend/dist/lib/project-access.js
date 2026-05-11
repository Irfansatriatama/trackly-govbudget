"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizeAppRole = normalizeAppRole;
exports.isAdminRole = isAdminRole;
exports.resolveEffectiveRole = resolveEffectiveRole;
exports.assertProjectAccess = assertProjectAccess;
exports.projectIdsForUser = projectIdsForUser;
const common_1 = require("@nestjs/common");
function normalizeAppRole(role) {
    return String(role ?? '')
        .trim()
        .toLowerCase();
}
function isAdminRole(role) {
    return normalizeAppRole(role) === 'admin';
}
async function resolveEffectiveRole(prisma, userId, sessionRole) {
    const n = normalizeAppRole(sessionRole);
    if (n)
        return n;
    const u = await prisma.user.findUnique({
        where: { id: userId },
        select: { role: true },
    });
    return normalizeAppRole(u?.role) || 'developer';
}
async function assertProjectAccess(prisma, userId, role, projectId) {
    const effectiveRole = await resolveEffectiveRole(prisma, userId, role);
    if (isAdminRole(effectiveRole))
        return effectiveRole;
    const m = await prisma.projectMember.findUnique({
        where: { projectId_userId: { projectId, userId } },
        select: { projectId: true },
    });
    if (!m) {
        throw new common_1.ForbiddenException('Not a member of this project');
    }
    return effectiveRole;
}
function projectIdsForUser(role, userId) {
    if (isAdminRole(role)) {
        return null;
    }
    return userId;
}
//# sourceMappingURL=project-access.js.map