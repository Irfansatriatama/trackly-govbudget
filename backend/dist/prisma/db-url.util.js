"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.withConnectionLimit = withConnectionLimit;
function withConnectionLimit(url, limit) {
    if (!url?.trim())
        return url;
    if (/[?&]connection_limit=\d+/.test(url))
        return url;
    const sep = url.includes('?') ? '&' : '?';
    return `${url}${sep}connection_limit=${limit}`;
}
//# sourceMappingURL=db-url.util.js.map