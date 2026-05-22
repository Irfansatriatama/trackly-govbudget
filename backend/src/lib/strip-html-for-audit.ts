import { convert } from 'html-to-text';

const HTML_TAG_RE = /<[a-z][\s\S]*>/i;

/** Convert note HTML (TipTap) to readable plain text for audit log storage. */
export function stripHtmlForAudit(raw: string | null | undefined): string {
  const input = raw ?? '';
  if (!input.trim()) return '(kosong)';
  if (!HTML_TAG_RE.test(input)) return input.trim();

  const text = convert(input, {
    wordwrap: false,
    preserveNewlines: true,
    selectors: [
      { selector: 'a', options: { ignoreHref: true } },
      { selector: 'img', format: 'skip' },
    ],
  })
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return text || '(kosong)';
}

/** Clip audit text while keeping a readable suffix when truncated. */
export function clipAuditText(raw: string, max = 1500): string {
  if (raw.length <= max) return raw;
  return `${raw.slice(0, max)}… [${raw.length} karakter total]`;
}
