"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.USER_IMPORT_COLUMN_HEADERS = exports.DEFAULT_IMPORT_PASSWORD = exports.USER_IMPORT_SHEET_NAME = void 0;
exports.buildUserImportTemplateXlsx = buildUserImportTemplateXlsx;
exports.parseXlsxToTable = parseXlsxToTable;
exports.mapHeaderToKeys = mapHeaderToKeys;
exports.rowToObject = rowToObject;
exports.defaultEmailFromName = defaultEmailFromName;
exports.defaultUsernameFromName = defaultUsernameFromName;
exports.buildValidatedImportRow = buildValidatedImportRow;
const XLSX = __importStar(require("xlsx"));
exports.USER_IMPORT_SHEET_NAME = 'Users';
exports.DEFAULT_IMPORT_PASSWORD = '123123123';
exports.USER_IMPORT_COLUMN_HEADERS = [
    'Full_Name',
    'Email',
    'Username',
    'Phone_Number',
    'Company',
    'Department',
    'Position/Job_Title',
    'Years_of_Experience',
    'Kampus',
    'Fakultas',
    'Jurusan',
    'Angkatan',
];
function buildUserImportTemplateXlsx() {
    const rows = [
        [...exports.USER_IMPORT_COLUMN_HEADERS],
        [
            'Budi Santoso',
            'budi@perusahaan.com',
            'budisantoso',
            '+6281234567890',
            'PT Contoh',
            'Engineering',
            'Backend Developer',
            '3',
            'Universitas Contoh',
            'Fakultas Teknik',
            'Teknik Informatika',
            '2020',
        ],
        [
            'Sari Aminah',
            '',
            '',
            '',
            '',
            '',
            '',
            '',
            '',
            '',
            '',
            '',
        ],
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, exports.USER_IMPORT_SHEET_NAME);
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}
function parseXlsxToTable(buf) {
    const wb = XLSX.read(buf, { type: 'buffer' });
    const name = wb.SheetNames[0];
    if (!name) {
        return [];
    }
    const ws = wb.Sheets[name];
    if (!ws) {
        return [];
    }
    const aoa = XLSX.utils.sheet_to_json(ws, {
        header: 1,
        defval: '',
        raw: false,
    });
    return aoa.map((row) => row.map((c) => (c == null || c === '' ? '' : String(c).trim())));
}
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[a-z0-9_.-]{3,50}$/;
const HEADER_ALIASES = {
    full_name: 'fullName',
    fullname: 'fullName',
    email: 'email',
    username: 'username',
    phone_number: 'phoneNumber',
    phone: 'phoneNumber',
    company: 'company',
    department: 'department',
    position: 'position',
    position_job_title: 'position',
    job_title: 'position',
    years_of_experience: 'yearsOfExperience',
    yoe: 'yearsOfExperience',
    years: 'yearsOfExperience',
    kampus: 'campus',
    campus: 'campus',
    fakultas: 'faculty',
    faculty: 'faculty',
    jurusan: 'major',
    major: 'major',
    angkatan: 'angkatan',
};
function normalizeHeader(h) {
    return h
        .trim()
        .toLowerCase()
        .replace(/^\uFEFF/, '')
        .replace(/[/\s]+/g, '_')
        .replace(/_+/g, '_');
}
function mapHeaderToKeys(headers) {
    const m = new Map();
    for (let i = 0; i < headers.length; i += 1) {
        const key = HEADER_ALIASES[normalizeHeader(headers[i] ?? '')];
        if (key) {
            m.set(i, key);
        }
    }
    return m;
}
function rowToObject(cells, colMap) {
    const o = {};
    for (const [i, k] of colMap) {
        const v = cells[i]?.trim() ?? '';
        o[k] = v;
    }
    return o;
}
function deriveNameFromEmail(email) {
    const local = email.split('@')[0]?.trim() ?? '';
    const parts = local.replace(/[._-]+/g, ' ').trim().split(/\s+/);
    if (parts.length === 0)
        return 'User';
    return parts
        .map((p) => p.length > 0
        ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()
        : '')
        .filter(Boolean)
        .join(' ');
}
function slugifyEmailLocalFromName(name) {
    const s = name
        .toLowerCase()
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .replace(/[^a-z0-9]+/g, '');
    if (s.length > 0)
        return s.slice(0, 40);
    return 'user';
}
function defaultEmailFromName(name) {
    return `${slugifyEmailLocalFromName(name)}@example.com`;
}
function defaultUsernameFromName(name, lineNo) {
    const slug = name
        .toLowerCase()
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .replace(/[^a-z0-9]+/g, '');
    if (slug.length >= 3) {
        return slug.slice(0, 50);
    }
    if (slug.length > 0) {
        return (slug + 'usr' + String(lineNo % 10000).padStart(4, '0')).slice(0, 50);
    }
    return `user${lineNo}`.slice(0, 50);
}
function isRowEmpty(o) {
    return !Object.values(o).some((v) => v && String(v).trim() !== '');
}
function buildValidatedImportRow(o, lineNo) {
    if (isRowEmpty(o)) {
        return { type: 'skip' };
    }
    const fullName = o.fullName?.trim() ?? '';
    const emailIn = o.email?.trim() ?? '';
    if (!fullName && !emailIn) {
        return { type: 'error', error: 'Isi setidaknya Full_Name atau Email' };
    }
    if (emailIn && !EMAIL_RE.test(emailIn)) {
        return { type: 'error', error: 'Format email tidak valid' };
    }
    const name = fullName || deriveNameFromEmail(emailIn);
    const email = emailIn
        ? emailIn.toLowerCase()
        : defaultEmailFromName(name);
    const usernameIn = o.username?.trim() ?? '';
    const username = USERNAME_RE.test(usernameIn)
        ? usernameIn.toLowerCase()
        : defaultUsernameFromName(name, lineNo);
    const out = {
        name,
        email,
        username,
        role: 'viewer',
        status: 'inactive',
        phoneNumber: o.phoneNumber?.trim() || undefined,
        company: o.company?.trim() || undefined,
        department: o.department?.trim() || undefined,
        position: o.position?.trim() || undefined,
        yearsOfExperience: o.yearsOfExperience?.trim() || undefined,
        campus: o.campus?.trim() || undefined,
        faculty: o.faculty?.trim() || undefined,
        major: o.major?.trim() || undefined,
        angkatan: o.angkatan?.trim() || undefined,
    };
    return { type: 'ok', row: out };
}
//# sourceMappingURL=user-import.util.js.map