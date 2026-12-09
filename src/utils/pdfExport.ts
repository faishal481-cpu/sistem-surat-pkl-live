import { JenisSurat, LampiranOrientation, PaperSize } from '../types';
import { isoDateToIndo, parseIndoDate } from './formatters';

function getTodayIndoLabel(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return isoDateToIndo(`${y}-${m}-${d}`);
}

export function sanitizeFilenameSegment(value: string): string {
  return (value || '')
    .replace(/[\\/:*?"<>|\u0000-\u001F]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/-{2,}/g, '-')
    .trim()
    .replace(/^-+|-+$/g, '')
    .trim();
}

/**
 * Picks the earliest valid Indonesian start date (`tanggal_awal_pkl`) among the active
 * waves/rows in a letter. Falls back to `fallbackStartDate`, then `tanggalSuratFull`,
 * then today's date.
 */
export function getEarliestStartDateFromRows(params: {
  rows?: Array<{ tanggal_awal_pkl?: string }>;
  fallbackStartDate?: string;
  tanggalSuratFull?: string;
}): string {
  const { rows = [], fallbackStartDate, tanggalSuratFull } = params;

  const candidates = rows
    .map((r) => (r.tanggal_awal_pkl || '').trim())
    .filter((v) => Boolean(v) && v !== '-');

  if (candidates.length === 0 && fallbackStartDate?.trim() && fallbackStartDate.trim() !== '-') {
    candidates.push(fallbackStartDate.trim());
  }

  let bestLabel = '';
  let bestTime = Number.POSITIVE_INFINITY;

  for (const raw of candidates) {
    const parsed = parseIndoDate(raw);
    if (parsed) {
      const ts = parsed.getTime();
      if (ts < bestTime) {
        bestTime = ts;
        bestLabel = raw;
      }
    }
  }

  if (bestLabel) return bestLabel;
  if (candidates.length > 0) return candidates[0];

  const rawTanggal = (tanggalSuratFull || '').trim();
  const datePartRaw = rawTanggal.includes(',')
    ? rawTanggal.split(',').slice(1).join(',').trim()
    : rawTanggal;
  if (datePartRaw && datePartRaw !== '-') return datePartRaw;

  return getTodayIndoLabel();
}

/**
 * Builds the exact official `document.title` suggested filename for native vector PDF export:
 * - Surat Pengantar: `Surat Pengantar_[Nama DUDI]_[Tanggal Awal Mulai PKL]`
 * - Surat Permohonan: `Surat Permohonan_[Nama DUDI]_[Tanggal Awal Mulai PKL]`
 * - Surat Penarikan: `Surat Penarikan_[Nama DUDI]`
 */
export function buildVectorPrintTitle(params: {
  jenisSurat: JenisSurat;
  namaDudi: string;
  suratRows?: Array<{ tanggal_awal_pkl?: string }>;
  fallbackStartDate?: string;
  tanggalSuratFull?: string;
}): string {
  const { jenisSurat, namaDudi, suratRows, fallbackStartDate, tanggalSuratFull } = params;

  const rawDudi = (namaDudi || '').trim();
  const cleanDudi =
    (rawDudi && rawDudi !== '-' ? sanitizeFilenameSegment(rawDudi) : '') || 'DUDI';

  if (jenisSurat === 'penarikan') {
    return sanitizeFilenameSegment(`Surat Penarikan_${cleanDudi}`);
  }

  const prefix = jenisSurat === 'permohonan' ? 'Surat Permohonan' : 'Surat Pengantar';
  const earliestStart = getEarliestStartDateFromRows({
    rows: suratRows,
    fallbackStartDate,
    tanggalSuratFull,
  });
  const cleanStart = sanitizeFilenameSegment(earliestStart) || getTodayIndoLabel();

  return sanitizeFilenameSegment(`${prefix}_${cleanDudi}_${cleanStart}`);
}

export function buildDynamicPrintPageCss(
  paperSize: PaperSize,
  orientation: LampiranOrientation
): string {
  const baseSize =
    paperSize === 'F4'
      ? orientation === 'landscape'
        ? '330mm 215mm'
        : '215mm 330mm'
      : orientation === 'landscape'
        ? 'A4 landscape'
        : 'A4 portrait';

  const portraitSize = paperSize === 'F4' ? '215mm 330mm' : 'A4 portrait';
  const suratMaxWidth = paperSize === 'F4' ? '185mm' : '180mm';
  const landscapeMinWidth = paperSize === 'F4' ? '298mm' : '265mm';

  return `
    @media print {
      @page {
        size: ${baseSize};
        margin: 12mm 15mm;
      }
      @page surat-portrait {
        size: ${portraitSize};
        margin: 12mm 15mm;
      }
      @page lampiran-page {
        size: ${baseSize};
        margin: 12mm 15mm;
      }
      .page-surat-portrait {
        page: surat-portrait;
        width: 100% !important;
        max-width: ${suratMaxWidth} !important;
      }
      .page-lampiran-section {
        page: lampiran-page;
        width: 100% !important;
        ${
          orientation === 'landscape'
            ? `min-width: ${landscapeMinWidth} !important; max-width: none !important;`
            : `max-width: ${suratMaxWidth} !important;`
        }
      }
      ${
        orientation === 'landscape'
          ? `
      .print-sheet-landscape-f4,
      .print-sheet-landscape-a4 {
        width: 100% !important;
        min-width: ${landscapeMinWidth} !important;
        max-width: none !important;
      }
      .page-lampiran-section .lampiran-table {
        width: 100% !important;
        table-layout: fixed !important;
      }
      `
          : ''
      }
    }
  `;
}

/**
 * Triggers native browser `@media print` with dynamic F4/A4 & Portrait/Landscape `@page`
 * CSS rules and a sanitized `document.title` so "Save as PDF" produces crisp vector text,
 * proper horizontal Landscape paper layout, and the exact official suggested filename.
 */
export async function triggerNativeVectorPrint(params: {
  containerEl: HTMLElement | null;
  suggestedTitle: string;
  paperSize?: PaperSize;
  orientation?: LampiranOrientation;
}): Promise<void> {
  const {
    containerEl,
    suggestedTitle,
    paperSize = 'F4',
    orientation = 'portrait',
  } = params;

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }
  if (containerEl) {
    const imgs = Array.from(containerEl.querySelectorAll<HTMLImageElement>('img'));
    await Promise.all(
      imgs.map(async (img) => {
        if (!img.complete) {
          await new Promise<void>((resolve) => {
            const t = window.setTimeout(resolve, 4000);
            img.addEventListener(
              'load',
              () => {
                window.clearTimeout(t);
                resolve();
              },
              { once: true }
            );
            img.addEventListener(
              'error',
              () => {
                window.clearTimeout(t);
                resolve();
              },
              { once: true }
            );
          });
        }
      })
    );
  }

  const prevTitle = document.title;
  const cleanTitle =
    sanitizeFilenameSegment(suggestedTitle).replace(/\.pdf$/i, '') || 'Dokumen_PKL';
  document.title = cleanTitle;

  const existingDynamic = document.getElementById('dynamic-vector-print-page-rules');
  if (existingDynamic) {
    existingDynamic.remove();
  }

  const dynamicStyleEl = document.createElement('style');
  dynamicStyleEl.id = 'dynamic-vector-print-page-rules';
  dynamicStyleEl.textContent = buildDynamicPrintPageCss(paperSize, orientation);
  document.head.appendChild(dynamicStyleEl);

  let cleanedUp = false;
  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    document.title = prevTitle;
    dynamicStyleEl.remove();
    window.removeEventListener('afterprint', cleanup);
  };

  window.addEventListener('afterprint', cleanup, { once: true });

  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

  try {
    window.print();
  } finally {
    window.setTimeout(cleanup, 3000);
  }
}
