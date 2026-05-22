import PDFDocument from 'pdfkit';

export type TablePdfOptions = {
  title: string;
  subtitle: string;
  headers: string[];
  dataRows: string[][];
  columnFractions?: number[];
  layout?: 'portrait' | 'landscape';
  headerRowH?: number;
  dataRowH?: number;
  headerFontSize?: number;
  cellFontSize?: number;
  emptyMessage?: string;
};

export function pdfPlain(
  s: string | null | undefined,
  max: number,
): string {
  if (s == null || s === '') return '—';
  const t = String(s).replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  return `${t.slice(0, Math.max(0, max - 1))}…`;
}

/** Tanggal Indonesia: DD-MM-YYYY (lokal server). */
export function fmtDateDdMmYyyy(d: Date | null | undefined): string {
  if (!d) return '—';
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) return '—';
  const dd = String(x.getDate()).padStart(2, '0');
  const mm = String(x.getMonth() + 1).padStart(2, '0');
  const yyyy = String(x.getFullYear());
  return `${dd}-${mm}-${yyyy}`;
}

export function fmtDateTimeDdMmYyyy(d: Date): string {
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = String(d.getFullYear());
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}-${mm}-${yyyy} ${hh}:${min}`;
}

export function renderTablePdfWithPdfKit(
  opts: TablePdfOptions,
): Promise<Buffer> {
  const {
    title,
    subtitle,
    headers,
    dataRows,
    columnFractions,
    layout = 'landscape',
    headerRowH = 20,
    dataRowH = 26,
    headerFontSize = 5.5,
    cellFontSize = 5,
    emptyMessage = 'Tidak ada data.',
  } = opts;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout,
      margins: { top: 32, bottom: 32, left: 24, right: 24 },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const margins = doc.page.margins;
    const innerWidth = doc.page.width - margins.left - margins.right;
    const bottomLimit = (): number => doc.page.height - margins.bottom;

    const fracRaw =
      columnFractions && columnFractions.length === headers.length
        ? columnFractions
        : headers.map(() => 1 / headers.length);
    const sumFrac = fracRaw.reduce((a, b) => a + b, 0);
    const colWidths = fracRaw.map((f) =>
      Math.floor((f / sumFrac) * innerWidth),
    );
    const widthAdjust = innerWidth - colWidths.reduce((a, b) => a + b, 0);
    colWidths[colWidths.length - 1] += widthAdjust;

    doc.font('Helvetica-Bold').fontSize(14).fillColor('#111111');
    doc.text(title, margins.left, margins.top, { width: innerWidth });
    doc.font('Helvetica').fontSize(9).fillColor('#444444');
    doc.text(subtitle, margins.left, doc.y + 4, {
      width: innerWidth,
      lineGap: 2,
    });
    doc.fillColor('#111111');

    doc.lineWidth(0.35);

    let y = doc.y + 8;

    function drawHeader(yy: number): number {
      let x = margins.left;
      doc.font('Helvetica-Bold').fontSize(headerFontSize).fillColor('#111111');
      for (let i = 0; i < headers.length; i++) {
        doc.save();
        doc.rect(x, yy, colWidths[i], headerRowH).fill('#eeeeee');
        doc.rect(x, yy, colWidths[i], headerRowH).stroke('#bbbbbb');
        doc.fillColor('#111111');
        doc.text(headers[i], x + 2, yy + 5, {
          width: Math.max(4, colWidths[i] - 4),
          height: headerRowH - 8,
          ellipsis: true,
        });
        doc.restore();
        x += colWidths[i];
      }
      doc.font('Helvetica').fillColor('#111111');
      return yy + headerRowH;
    }

    function ensureTableSpace(needed: number): void {
      if (y + needed <= bottomLimit()) return;
      doc.addPage();
      y = margins.top;
      y = drawHeader(y);
    }

    if (dataRows.length === 0) {
      doc.font('Helvetica').fontSize(9).text(emptyMessage, margins.left, y);
      doc.end();
      return;
    }

    y = drawHeader(y);

    for (let ri = 0; ri < dataRows.length; ri++) {
      ensureTableSpace(dataRowH);
      let x = margins.left;
      const fillBg = ri % 2 === 0 ? '#fafafa' : '#ffffff';
      const cells = dataRows[ri];
      for (let ci = 0; ci < headers.length; ci++) {
        const cell = cells[ci] ?? '—';
        doc.save();
        doc.rect(x, y, colWidths[ci], dataRowH).fill(fillBg);
        doc.rect(x, y, colWidths[ci], dataRowH).stroke('#bbbbbb');
        doc.fillColor('#111111');
        doc.fontSize(cellFontSize);
        doc.text(cell, x + 2, y + 3, {
          width: Math.max(4, colWidths[ci] - 4),
          height: dataRowH - 6,
          ellipsis: true,
        });
        doc.restore();
        x += colWidths[ci];
      }
      y += dataRowH;
    }

    doc.end();
  });
}
