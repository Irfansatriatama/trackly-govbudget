import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';

export const USER_IMPORT_SHEET_NAME = 'Users';
export const USER_IMPORT_LISTS_SHEET_NAME = '_Lists';

export const DEFAULT_IMPORT_PASSWORD = '123123123';

export const USER_IMPORT_ROLES = [
  'admin',
  'pm',
  'developer',
  'viewer',
  'client',
] as const;

export type UserImportRole = (typeof USER_IMPORT_ROLES)[number];

/**
 * Baris 1 template — nama kolom persis (urutan) untuk impor.
 * status tidak disertakan: default status=inactive, password=…
 */
export const USER_IMPORT_COLUMN_HEADERS = [
  'Full_Name',
  'Email',
  'Username',
  'Phone_Number',
  'Role',
  'Company',
  'Department',
  'Position/Job_Title',
  'Years_of_Experience',
  'Kampus',
  'Fakultas',
  'Jurusan',
  'Angkatan',
] as const;

const TEMPLATE_DATA_ROWS = 500;

type WorksheetWithDataValidations = ExcelJS.Worksheet & {
  dataValidations: {
    add: (
      address: string,
      validation: {
        type: 'list';
        allowBlank: boolean;
        formulae: string[];
        showErrorMessage?: boolean;
        errorTitle?: string;
        error?: string;
      },
    ) => void;
  };
};

function addListValidation(
  ws: ExcelJS.Worksheet,
  range: string,
  listFormula: string,
  errorTitle: string,
  error: string,
): void {
  (ws as WorksheetWithDataValidations).dataValidations.add(range, {
    type: 'list',
    allowBlank: true,
    formulae: [listFormula],
    showErrorMessage: true,
    errorTitle,
    error,
  });
}

export type UserImportTemplateOptions = {
  roles?: readonly string[];
  companies?: readonly string[];
};

export async function buildUserImportTemplateXlsx(
  options: UserImportTemplateOptions = {},
): Promise<Buffer> {
  const roles = [...(options.roles?.length ? options.roles : USER_IMPORT_ROLES)];
  const companies = [...(options.companies ?? [])];

  const workbook = new ExcelJS.Workbook();
  const ws = workbook.addWorksheet(USER_IMPORT_SHEET_NAME);
  const listsWs = workbook.addWorksheet(USER_IMPORT_LISTS_SHEET_NAME);
  listsWs.state = 'veryHidden';

  roles.forEach((role, index) => {
    listsWs.getCell(index + 1, 1).value = role;
  });
  companies.forEach((company, index) => {
    listsWs.getCell(index + 1, 2).value = company;
  });

  ws.addRow([...USER_IMPORT_COLUMN_HEADERS]);
  ws.addRow([
    'Budi Santoso',
    'budi@perusahaan.com',
    'budisantoso',
    '+6281234567890',
    'developer',
    companies[0] ?? 'PT Contoh',
    'Engineering',
    'Backend Developer',
    '3',
    'Universitas Contoh',
    'Fakultas Teknik',
    'Teknik Informatika',
    '2020',
  ]);
  ws.addRow([
    'Sari Aminah',
    '',
    '',
    '',
    'viewer',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
  ]);

  const headerRow = ws.getRow(1);
  headerRow.font = { bold: true };

  const roleRange = `'_Lists'!$A$1:$A$${Math.max(roles.length, 1)}`;
  addListValidation(
    ws,
    `E2:E${TEMPLATE_DATA_ROWS}`,
    roleRange,
    'Role tidak valid',
    'Pilih role dari daftar dropdown.',
  );

  if (companies.length > 0) {
    const companyRange = `'_Lists'!$B$1:$B$${companies.length}`;
    addListValidation(
      ws,
      `F2:F${TEMPLATE_DATA_ROWS}`,
      companyRange,
      'Company tidak valid',
      'Pilih company dari daftar dropdown.',
    );
  }

  const buf = await workbook.xlsx.writeBuffer();
  return Buffer.from(buf);
}

/**
 * Baca lembar pertama workbook → array baris (string), sel kosong = "".
 */
export function parseXlsxToTable(buf: Buffer): string[][] {
  const wb = XLSX.read(buf, { type: 'buffer' });
  const name = wb.SheetNames[0];
  if (!name) {
    return [];
  }
  const ws = wb.Sheets[name];
  if (!ws) {
    return [];
  }
  const aoa: unknown[][] = XLSX.utils.sheet_to_json(ws, {
    header: 1,
    defval: '',
    raw: false,
  }) as unknown[][];
  return aoa.map((row) =>
    row.map((c) => (c == null || c === '' ? '' : String(c).trim())),
  );
}

export type ImportUserRow = {
  fullName?: string;
  email?: string;
  username?: string;
  phoneNumber?: string;
  role?: string;
  company?: string;
  department?: string;
  position?: string;
  yearsOfExperience?: string;
  campus?: string;
  faculty?: string;
  major?: string;
  angkatan?: string;
};

export type ValidatedImportRow = {
  name: string;
  email: string;
  username: string;
  role: UserImportRole;
  status: 'inactive';
  phoneNumber?: string;
  company?: string;
  clientId?: string;
  department?: string;
  position?: string;
  yearsOfExperience?: string;
  campus?: string;
  faculty?: string;
  major?: string;
  angkatan?: string;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[a-z0-9_.-]{3,50}$/;

const HEADER_ALIASES: Record<string, keyof ImportUserRow> = {
  full_name: 'fullName',
  fullname: 'fullName',
  email: 'email',
  username: 'username',
  phone_number: 'phoneNumber',
  phone: 'phoneNumber',
  role: 'role',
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

function normalizeHeader(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .replace(/^\uFEFF/, '')
    .replace(/[/\s]+/g, '_')
    .replace(/_+/g, '_');
}

export function mapHeaderToKeys(
  headers: string[],
): Map<number, keyof ImportUserRow> {
  const m = new Map<number, keyof ImportUserRow>();
  for (let i = 0; i < headers.length; i += 1) {
    const key = HEADER_ALIASES[normalizeHeader(headers[i] ?? '')];
    if (key) {
      m.set(i, key);
    }
  }
  return m;
}

export function rowToObject(
  cells: string[],
  colMap: Map<number, keyof ImportUserRow>,
): ImportUserRow {
  const o: Record<string, string> = {};
  for (const [i, k] of colMap) {
    const v = cells[i]?.trim() ?? '';
    o[k] = v;
  }
  return o as unknown as ImportUserRow;
}

function deriveNameFromEmail(email: string): string {
  const local = email.split('@')[0]?.trim() ?? '';
  const parts = local.replace(/[._-]+/g, ' ').trim().split(/\s+/);
  if (parts.length === 0) return 'User';
  return parts
    .map(
      (p) =>
        p.length > 0
          ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()
          : '',
    )
    .filter(Boolean)
    .join(' ');
}

function slugifyEmailLocalFromName(name: string): string {
  const s = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '');
  if (s.length > 0) return s.slice(0, 40);
  return 'user';
}

export function defaultEmailFromName(name: string): string {
  return `${slugifyEmailLocalFromName(name)}@example.com`;
}

export function defaultUsernameFromName(name: string, lineNo: number): string {
  const slug = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '');
  if (slug.length >= 3) {
    return slug.slice(0, 50);
  }
  if (slug.length > 0) {
    return (slug + 'usr' + String(lineNo % 10000).padStart(4, '0')).slice(
      0,
      50,
    );
  }
  return `user${lineNo}`.slice(0, 50);
}

function isRowEmpty(o: ImportUserRow): boolean {
  return !Object.values(o).some((v) => v && String(v).trim() !== '');
}

function normalizeRole(raw: string | undefined): UserImportRole {
  const role = raw?.trim().toLowerCase() ?? '';
  if ((USER_IMPORT_ROLES as readonly string[]).includes(role)) {
    return role as UserImportRole;
  }
  return 'viewer';
}

export type ClientCompanyLookup = Map<string, string>;

/**
 * Lolos baris: minimal Full_Name **atau** Email terisi; default role=viewer, status=inactive, password di service.
 */
export function buildValidatedImportRow(
  o: ImportUserRow,
  lineNo: number,
  clientCompanies: ClientCompanyLookup = new Map(),
  companyMaster: Map<string, string> = new Map(),
):
  | { type: 'skip' }
  | { type: 'error'; error: string }
  | { type: 'ok'; row: ValidatedImportRow } {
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

  const roleRaw = o.role?.trim().toLowerCase() ?? '';
  if (roleRaw && !(USER_IMPORT_ROLES as readonly string[]).includes(roleRaw)) {
    return {
      type: 'error',
      error: `Role tidak valid: ${o.role}. Gunakan: ${USER_IMPORT_ROLES.join(', ')}`,
    };
  }
  const role = normalizeRole(o.role);

  const companyRaw = o.company?.trim() || undefined;
  let company = companyRaw;
  let clientId: string | undefined;
  if (role === 'client') {
    if (!companyRaw) {
      return {
        type: 'error',
        error: 'Company wajib diisi untuk role client',
      };
    }
    clientId = clientCompanies.get(companyRaw.toLowerCase());
    if (!clientId) {
      return {
        type: 'error',
        error: `Company "${companyRaw}" tidak ditemukan di master Client`,
      };
    }
  } else if (companyRaw) {
    const canonical = companyMaster.get(companyRaw.toLowerCase());
    if (!canonical) {
      return {
        type: 'error',
        error: `Company "${companyRaw}" tidak ditemukan di master Company`,
      };
    }
    company = canonical;
  }

  const name = fullName || deriveNameFromEmail(emailIn);
  const email = emailIn
    ? emailIn.toLowerCase()
    : defaultEmailFromName(name);

  const usernameIn = o.username?.trim() ?? '';
  const username = USERNAME_RE.test(usernameIn)
    ? usernameIn.toLowerCase()
    : defaultUsernameFromName(name, lineNo);

  const out: ValidatedImportRow = {
    name,
    email,
    username,
    role,
    status: 'inactive',
    phoneNumber: o.phoneNumber?.trim() || undefined,
    company,
    clientId,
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
