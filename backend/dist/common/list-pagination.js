"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LIST_PAGE_SIZES = void 0;
exports.parseListPage = parseListPage;
exports.parseListPageSize = parseListPageSize;
exports.buildListMeta = buildListMeta;
exports.LIST_PAGE_SIZES = [10, 25, 50, 100];
function parseListPage(raw) {
    return Math.max(1, parseInt(raw || '1', 10) || 1);
}
function parseListPageSize(raw, fallback = 25) {
    const n = parseInt(raw ?? '', 10);
    return exports.LIST_PAGE_SIZES.includes(n)
        ? n
        : fallback;
}
function buildListMeta(total, page, take) {
    return {
        total,
        page,
        take,
        pages: Math.ceil(total / take) || 1,
    };
}
//# sourceMappingURL=list-pagination.js.map