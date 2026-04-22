import * as XLSX from 'xlsx';

export const USER_IMPORT_SHEET_NAME = 'Users';

export const DEFAULT_IMPORT_PASSWORD = '123123123';

/**
 * Baris 1 template — nama kolom persis (urutan) untuk impor.
 * role, status, client_id tidak disertakan: default role=viewer, status=inactive, password=…
 */
export const USER_IMPORT_COLUMN_HEADERS = [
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
] as const;

export function buildUserImportTemplateXlsx(): Buffer {
  const rows: string[][] = [
    [...USER_IMPORT_COLUMN_HEADERS],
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
  XLSX.utils.book_append_sheet(wb, ws, USER_IMPORT_SHEET_NAME);
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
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
  role: 'viewer';
  status: 'inactive';
  phoneNumber?: string;
  company?: string;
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

/**
 * Lolos baris: minimal Full_Name **atau** Email terisi; role=viewer, status=inactive, password di service.
 */
export function buildValidatedImportRow(
  o: ImportUserRow,
  lineNo: number,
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
