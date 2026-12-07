import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { JenisSurat, LampiranOrientation, PaperSize } from '../types';
import { isoDateToIndo } from './formatters';

interface ExportPdfParams {
  containerEl: HTMLElement;
  filename: string;
  paperSize: PaperSize;
  lampiranOrientation: LampiranOrientation;
}

const PDF_STAGE_ATTR = 'data-pdf-render-stage';

function getTodayIndoLabel(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return isoDateToIndo(`${y}-${m}-${d}`);
}

function sanitizeFilenameSegment(value: string): string {
  return value
    .replace(/[\\/:*?"<>|\u0000-\u001F]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/-{2,}/g, '-')
    .trim()
    .replace(/^-+|-+$/g, '')
    .trim();
}

export function buildPdfFilename(
  jenisSurat: JenisSurat,
  namaDudi: string,
  tanggalSuratFull: string
): string {
  const prefix =
    jenisSurat === 'permohonan'
      ? 'Surat Permohonan'
      : jenisSurat === 'penarikan'
        ? 'Surat Penarikan'
        : 'Surat Pengantar';

  const rawDudi = (namaDudi || '').trim();
  const sanitizedDudi = rawDudi && rawDudi !== '-' ? sanitizeFilenameSegment(rawDudi) : '';
  const cleanDudi = (sanitizedDudi || 'DUDI').slice(0, 80).trim();

  const rawTanggal = (tanggalSuratFull || '').trim();
  const datePartRaw = rawTanggal.includes(',')
    ? rawTanggal.split(',').slice(1).join(',').trim()
    : rawTanggal;
  const sanitizedDate = datePartRaw
    ? sanitizeFilenameSegment(datePartRaw).replace(/\.+$/, '').trim()
    : '';
  const cleanDate =
    sanitizedDate && !/^[.\-\s]+$/.test(sanitizedDate) ? sanitizedDate : getTodayIndoLabel();

  return `${prefix}_${cleanDudi}_${cleanDate}.pdf`;
}

const PDF_TABLE_AND_LAYOUT_CSS = `
  .official-data-table {
    border-collapse: collapse !important;
  }
  .official-data-table th,
  .official-data-table td {
    vertical-align: middle !important;
    line-height: 1.2 !important;
    padding-top: 2.5px !important;
    padding-bottom: 9.5px !important;
    overflow-wrap: break-word !important;
    word-wrap: break-word !important;
  }
  .lampiran-table {
    border-collapse: collapse !important;
    border: 1px solid #000000 !important;
  }
  .lampiran-table th,
  .lampiran-table td {
    border: 1px solid #000000 !important;
    vertical-align: middle !important;
    line-height: 1.25 !important;
    padding-top: 4px !important;
    padding-bottom: 6px !important;
  }
  .kop-header {
    padding-bottom: 10px !important;
    overflow: visible !important;
  }
  .kop-header-text {
    padding-bottom: 4px !important;
    overflow: visible !important;
  }
  .kop-kontak-line {
    line-height: 1.4 !important;
    padding-bottom: 4px !important;
  }
  .kop-divider {
    margin-top: 8px !important;
  }
  .page-surat-portrait,
  .page-lampiran-section {
    width: 100% !important;
    height: auto !important;
    max-height: none !important;
    min-height: auto !important;
    padding: 0 0 28px 0 !important;
    margin: 0 !important;
    overflow: visible !important;
  }
  .surat-signature-block {
    padding-bottom: 20px !important;
    overflow: visible !important;
  }
  .surat-nip-line {
    line-height: 1.5 !important;
    padding-bottom: 8px !important;
    overflow: visible !important;
  }
`;

/**
 * Neutralize Tailwind v4 oklch/oklab/color-mix styles in the cloned document, lock the
 * isolated PDF stage to the exact F4/A4 inner pixel width at (0,0) so content never
 * expands past the canvas or clips horizontally/vertically, and enforce Times New Roman.
 */
function sanitizeClonedDocumentForPdf(clonedDoc: Document, stageWidthPx: number) {
  const styleTags = Array.from(clonedDoc.querySelectorAll('style'));
  styleTags.forEach((styleEl) => {
    const css = styleEl.textContent || '';
    if (css.includes('oklch') || css.includes('oklab') || css.includes('color-mix')) {
      styleEl.textContent = css
        .replace(/oklch\([^()]*\)/gi, '#0f172a')
        .replace(/oklab\([^()]*\)/gi, '#0f172a')
        .replace(/color-mix\([^;{}]*\)/gi, '#0f172a');
    }
  });

  const overrideStyle = clonedDoc.createElement('style');
  overrideStyle.textContent = `
    *, *::before, *::after {
      --tw-shadow: 0 0 #0000 !important;
      --tw-ring-shadow: 0 0 #0000 !important;
      --tw-inset-shadow: 0 0 #0000 !important;
      --tw-inset-ring-shadow: 0 0 #0000 !important;
      box-shadow: none !important;
      text-shadow: none !important;
      outline-color: #000000 !important;
      text-decoration-color: #000000 !important;
      caret-color: #000000 !important;
      accent-color: #000000 !important;
      column-rule-color: #000000 !important;
    }
    html, body {
      background: #ffffff !important;
      color: #000000 !important;
      margin: 0 !important;
      padding: 0 !important;
      width: ${stageWidthPx}px !important;
      height: auto !important;
      min-height: 0 !important;
      max-height: none !important;
      overflow: visible !important;
      zoom: 1 !important;
      transform: none !important;
    }
    body > *:not([${PDF_STAGE_ATTR}="true"]) {
      display: none !important;
    }
    [${PDF_STAGE_ATTR}="true"] {
      position: absolute !important;
      left: 0 !important;
      top: 0 !important;
      width: ${stageWidthPx}px !important;
      min-width: ${stageWidthPx}px !important;
      max-width: ${stageWidthPx}px !important;
      height: auto !important;
      max-height: none !important;
      margin: 0 !important;
      padding: 0 !important;
      overflow: visible !important;
      background: #ffffff !important;
      box-sizing: border-box !important;
      z-index: 1 !important;
      zoom: 1 !important;
      transform: none !important;
    }
    .no-print {
      display: none !important;
    }
    .preview-zoom-wrapper {
      zoom: 1 !important;
      transform: none !important;
    }
    .official-document {
      width: 100% !important;
      max-width: 100% !important;
      height: auto !important;
      max-height: none !important;
      min-height: auto !important;
      margin: 0 !important;
      border: none !important;
      box-shadow: none !important;
      background: #ffffff !important;
      color: #000000 !important;
      overflow: visible !important;
      box-sizing: border-box !important;
      zoom: 1 !important;
      transform: none !important;
    }
    .official-document, .official-document * {
      font-family: "Times New Roman", Times, serif !important;
      box-sizing: border-box !important;
    }
    ${PDF_TABLE_AND_LAYOUT_CSS}
  `;
  clonedDoc.head.appendChild(overrideStyle);

  const stageEl = clonedDoc.querySelector<HTMLElement>(`[${PDF_STAGE_ATTR}="true"]`);
  if (stageEl) {
    stageEl.style.position = 'absolute';
    stageEl.style.left = '0';
    stageEl.style.top = '0';
    stageEl.style.width = `${stageWidthPx}px`;
    stageEl.style.minWidth = `${stageWidthPx}px`;
    stageEl.style.maxWidth = `${stageWidthPx}px`;
    stageEl.style.height = 'auto';
    stageEl.style.maxHeight = 'none';
    stageEl.style.overflow = 'visible';

    // Ensure no computed color function (e.g. oklch from external CSS) crashes html2canvas
    const view = clonedDoc.defaultView;
    if (view) {
      const descendants = [stageEl, ...Array.from(stageEl.querySelectorAll<HTMLElement>('*'))];
      descendants.forEach((el) => {
        const cs = view.getComputedStyle(el);
        if (cs.color.includes('oklch') || cs.color.includes('oklab')) {
          el.style.color = '#000000';
        }
        if (cs.backgroundColor.includes('oklch') || cs.backgroundColor.includes('oklab')) {
          el.style.backgroundColor = 'transparent';
        }
        if (
          cs.borderTopColor.includes('oklch') ||
          cs.borderRightColor.includes('oklch') ||
          cs.borderBottomColor.includes('oklch') ||
          cs.borderLeftColor.includes('oklch')
        ) {
          el.style.borderColor = '#000000';
        }
      });
    }
  }
}

async function waitForImagesAndLayout(rootEl: HTMLElement): Promise<void> {
  const imgs = Array.from(rootEl.querySelectorAll<HTMLImageElement>('img'));
  await Promise.all(
    imgs.map(async (img) => {
      if (!img.complete) {
        await new Promise<void>((resolve) => {
          img.addEventListener('load', () => resolve(), { once: true });
          img.addEventListener('error', () => resolve(), { once: true });
        });
      }
      if (typeof img.decode === 'function') {
        try {
          await img.decode();
        } catch {
          // Ignore decode failures for inline SVGs or broken external assets
        }
      }
    })
  );

  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve, 24));
  });
}

async function captureElementToCanvas(
  targetEl: HTMLElement,
  stageEl: HTMLElement
): Promise<HTMLCanvasElement> {
  await waitForImagesAndLayout(targetEl);

  const stageRect = stageEl.getBoundingClientRect();
  const stageWidthPx = Math.max(1, Math.round(stageRect.width));
  const rect = targetEl.getBoundingClientRect();
  const captureHeight =
    Math.ceil(Math.max(targetEl.scrollHeight, targetEl.offsetHeight, rect.height, 1)) + 16;

  return html2canvas(targetEl, {
    scale: 2,
    useCORS: true,
    allowTaint: true,
    backgroundColor: '#ffffff',
    logging: false,
    scrollX: 0,
    scrollY: 0,
    x: 0,
    y: 0,
    width: stageWidthPx,
    height: captureHeight,
    windowWidth: stageWidthPx,
    windowHeight: Math.max(window.innerHeight || 900, captureHeight + 120),
    onclone: (clonedDoc: Document) => sanitizeClonedDocumentForPdf(clonedDoc, stageWidthPx),
  });
}

function renderCanvasIntoPdfPages(params: {
  pdf: jsPDF;
  canvas: HTMLCanvasElement;
  innerWidthMm: number;
  innerHeightMm: number;
  margin: [number, number, number, number];
  wMm: number;
  hMm: number;
  orientation: 'portrait' | 'landscape';
  isFirstDocument: boolean;
  fitSinglePage?: boolean;
}) {
  const {
    pdf,
    canvas,
    innerWidthMm,
    innerHeightMm,
    margin,
    wMm,
    hMm,
    orientation,
    isFirstDocument,
    fitSinglePage = false,
  } = params;

  const pxFullHeight = canvas.height;
  const pageRatio = innerHeightMm / innerWidthMm;
  const pxPageHeight = Math.max(1, Math.floor(canvas.width * pageRatio));
  const singlePageTolerance = fitSinglePage ? 1.22 : 1.04;

  // Keep single-page letter (including full TTD & NIP + bottom buffer) intact on 1 page
  if (pxFullHeight <= pxPageHeight * singlePageTolerance) {
    if (!isFirstDocument) {
      pdf.addPage([wMm, hMm], orientation);
    }
    const naturalDrawH = (pxFullHeight * innerWidthMm) / canvas.width;
    const scale = naturalDrawH > innerHeightMm ? innerHeightMm / naturalDrawH : 1;
    const drawW = innerWidthMm * scale;
    const drawH = naturalDrawH * scale;
    const xOffset = margin[1] + (innerWidthMm - drawW) / 2;

    const imgData = canvas.toDataURL('image/jpeg', 0.98);
    pdf.addImage(imgData, 'JPEG', xOffset, margin[0], drawW, drawH);
    return;
  }

  const nPages = Math.max(1, Math.ceil(pxFullHeight / pxPageHeight));
  const pageCanvas = document.createElement('canvas');
  const pageCtx = pageCanvas.getContext('2d');
  pageCanvas.width = canvas.width;

  for (let page = 0; page < nPages; page++) {
    const remainingPx = pxFullHeight - page * pxPageHeight;
    if (remainingPx <= 4) break;

    const slicePxHeight = Math.min(pxPageHeight, remainingPx);
    pageCanvas.height = slicePxHeight;
    const drawHeightMm = (slicePxHeight * innerWidthMm) / canvas.width;

    if (pageCtx) {
      pageCtx.fillStyle = '#ffffff';
      pageCtx.fillRect(0, 0, pageCanvas.width, slicePxHeight);
      pageCtx.drawImage(
        canvas,
        0,
        page * pxPageHeight,
        canvas.width,
        slicePxHeight,
        0,
        0,
        pageCanvas.width,
        slicePxHeight
      );
    }

    if (!isFirstDocument || page > 0) {
      pdf.addPage([wMm, hMm], orientation);
    }
    const imgData = pageCanvas.toDataURL('image/jpeg', 0.98);
    pdf.addImage(imgData, 'JPEG', margin[1], margin[0], innerWidthMm, drawHeightMm);
  }
}

interface ExtractedLampiranGroup {
  headerEl: HTMLElement | null;
  tableEl: HTMLTableElement;
  colWidths: number[];
  rows: HTMLTableRowElement[];
}

/**
 * Splits `.page-lampiran-section` cleanly across PDF pages at `<tr>` boundaries:
 * - Prevents `<thead>` or group heading from sitting orphaned at the bottom of a page without row 1.
 * - Prevents any student `<tr>` row from being sliced mid-row across pages.
 * - Automatically repeats `<thead>` at the top of continuation pages when a table spans multiple pages.
 */
function buildPaginatedLampiranPages(params: {
  lampiranEl: HTMLElement;
  stage: HTMLElement;
  innerWidthMm: number;
  innerHeightMm: number;
}): HTMLElement[] {
  const { lampiranEl, stage, innerWidthMm, innerHeightMm } = params;

  stage.innerHTML = '';
  const fullClone = lampiranEl.cloneNode(true) as HTMLElement;
  fullClone.style.width = '100%';
  fullClone.style.height = 'auto';
  fullClone.style.maxHeight = 'none';
  fullClone.style.minHeight = 'auto';
  fullClone.style.padding = '0 0 28px 0';
  fullClone.style.margin = '0';
  fullClone.style.border = 'none';
  fullClone.style.boxShadow = 'none';
  fullClone.style.backgroundColor = '#ffffff';
  fullClone.style.color = '#000000';
  fullClone.style.overflow = 'visible';

  // Enforce fixed table layout before measuring column widths so sum never exceeds stageWidthPx
  Array.from(fullClone.querySelectorAll<HTMLTableElement>('table')).forEach((tbl) => {
    tbl.style.width = '100%';
    tbl.style.tableLayout = 'fixed';
    tbl.style.borderCollapse = 'collapse';
  });

  stage.appendChild(fullClone);

  const stageWidthPx = stage.getBoundingClientRect().width;
  const maxPageHeightPx = Math.max(
    120,
    Math.floor(stageWidthPx * (innerHeightMm / innerWidthMm)) - 24
  );

  const topMetaOrig = fullClone.querySelector<HTMLElement>('.lampiran-top-meta');
  const mainTitleOrig = fullClone.querySelector<HTMLElement>('.lampiran-main-title');
  const emptyBoxOrig = fullClone.querySelector<HTMLElement>('.lampiran-empty-box');
  const groupSections = Array.from(
    fullClone.querySelectorAll<HTMLElement>('.lampiran-group-section')
  );

  const extractedGroups: ExtractedLampiranGroup[] = groupSections
    .map((section) => {
      const headerEl = section.querySelector<HTMLElement>('.lampiran-group-header');
      const tableEl = section.querySelector<HTMLTableElement>('table');
      if (!tableEl) return null;
      const ths = Array.from(tableEl.querySelectorAll<HTMLElement>('thead th'));
      const colWidths = ths.map((th) => th.getBoundingClientRect().width);
      const rows = Array.from(tableEl.querySelectorAll<HTMLTableRowElement>('tbody tr'));
      return { headerEl, tableEl, colWidths, rows };
    })
    .filter((g): g is ExtractedLampiranGroup => g !== null);

  const createPageArticle = (includePageOneHeader: boolean) => {
    const article = document.createElement('article');
    article.className = 'official-document page-lampiran-section text-[10.5pt]';
    article.style.width = '100%';
    article.style.height = 'auto';
    article.style.maxHeight = 'none';
    article.style.minHeight = 'auto';
    article.style.padding = '0 0 28px 0';
    article.style.margin = '0';
    article.style.border = 'none';
    article.style.boxShadow = 'none';
    article.style.backgroundColor = '#ffffff';
    article.style.color = '#000000';
    article.style.overflow = 'visible';

    if (includePageOneHeader) {
      if (topMetaOrig) article.appendChild(topMetaOrig.cloneNode(true));
      if (mainTitleOrig) article.appendChild(mainTitleOrig.cloneNode(true));
    }

    const groupsHost = document.createElement('div');
    groupsHost.className = 'lampiran-groups-list space-y-6';
    article.appendChild(groupsHost);

    return { article, groupsHost };
  };

  if (extractedGroups.length === 0) {
    const page1 = createPageArticle(true);
    if (emptyBoxOrig) {
      page1.article.removeChild(page1.groupsHost);
      page1.article.appendChild(emptyBoxOrig.cloneNode(true));
    }
    stage.innerHTML = '';
    return [page1.article];
  }

  const buildGroupChunk = (group: ExtractedLampiranGroup, includeGroupHeader: boolean) => {
    const sectionEl = document.createElement('section');
    sectionEl.className = 'lampiran-group-section';

    if (includeGroupHeader && group.headerEl) {
      sectionEl.appendChild(group.headerEl.cloneNode(true));
    }

    const tableClone = group.tableEl.cloneNode(false) as HTMLTableElement;
    tableClone.style.width = '100%';
    tableClone.style.tableLayout = 'fixed';
    tableClone.style.borderCollapse = 'collapse';

    const origThead = group.tableEl.querySelector('thead');
    if (origThead) {
      const theadClone = origThead.cloneNode(true) as HTMLTableSectionElement;
      const cloneThs = Array.from(theadClone.querySelectorAll<HTMLElement>('th'));
      cloneThs.forEach((th, idx) => {
        if (group.colWidths[idx] && group.colWidths[idx] > 0) {
          th.style.width = `${group.colWidths[idx]}px`;
        }
      });
      tableClone.appendChild(theadClone);
    }

    const tbodyClone = document.createElement('tbody');
    tableClone.appendChild(tbodyClone);
    sectionEl.appendChild(tableClone);

    return { sectionEl, tbodyEl: tbodyClone };
  };

  const completedPages: HTMLElement[] = [];
  let currentPage = createPageArticle(true);
  let hasAnyContentOnPage = false;

  stage.innerHTML = '';
  stage.appendChild(currentPage.article);

  const startFreshPage = () => {
    completedPages.push(currentPage.article);
    currentPage = createPageArticle(false);
    hasAnyContentOnPage = false;
    stage.innerHTML = '';
    stage.appendChild(currentPage.article);
  };

  for (const group of extractedGroups) {
    if (group.rows.length === 0) continue;

    let chunk = buildGroupChunk(group, true);
    const firstRowClone = group.rows[0].cloneNode(true) as HTMLTableRowElement;
    chunk.tbodyEl.appendChild(firstRowClone);
    currentPage.groupsHost.appendChild(chunk.sectionEl);

    // Prevent group header + thead from being orphaned without at least row 0
    if (
      hasAnyContentOnPage &&
      currentPage.article.getBoundingClientRect().height > maxPageHeightPx
    ) {
      currentPage.groupsHost.removeChild(chunk.sectionEl);
      startFreshPage();
      chunk = buildGroupChunk(group, true);
      chunk.tbodyEl.appendChild(firstRowClone);
      currentPage.groupsHost.appendChild(chunk.sectionEl);
    }

    hasAnyContentOnPage = true;
    let activeTbody = chunk.tbodyEl;

    for (let r = 1; r < group.rows.length; r++) {
      const rowClone = group.rows[r].cloneNode(true) as HTMLTableRowElement;
      activeTbody.appendChild(rowClone);

      if (currentPage.article.getBoundingClientRect().height > maxPageHeightPx) {
        activeTbody.removeChild(rowClone);
        startFreshPage();

        // Repeat <thead> at the top of the continuation page
        const continuationChunk = buildGroupChunk(group, false);
        continuationChunk.tbodyEl.appendChild(rowClone);
        currentPage.groupsHost.appendChild(continuationChunk.sectionEl);
        activeTbody = continuationChunk.tbodyEl;
        hasAnyContentOnPage = true;
      }
    }
  }

  if (hasAnyContentOnPage || completedPages.length === 0) {
    completedPages.push(currentPage.article);
  }

  stage.innerHTML = '';
  return completedPages;
}

export async function exportOfficialDocumentToPdf({
  containerEl,
  filename,
  paperSize,
  lampiranOrientation,
}: ExportPdfParams): Promise<void> {
  const suratEl = containerEl.querySelector<HTMLElement>('.page-surat-portrait');
  const lampiranEl = containerEl.querySelector<HTMLElement>('.page-lampiran-section');

  if (!suratEl) {
    throw new Error('Elemen dokumen surat tidak ditemukan untuk diekspor ke PDF.');
  }

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const wMm = paperSize === 'F4' ? 215 : 210;
  const hMm = paperSize === 'F4' ? 330 : 297;

  // Margin order: [top, left, bottom, right] matching print @page 14mm 16mm 16mm 18mm
  const suratMargin: [number, number, number, number] = [14, 18, 16, 16];
  const lampiranMargin: [number, number, number, number] =
    lampiranOrientation === 'landscape' ? [12, 14, 14, 14] : [14, 18, 16, 16];

  const suratInnerWMm = wMm - suratMargin[1] - suratMargin[3];
  const suratInnerHMm = hMm - suratMargin[0] - suratMargin[2];

  const measureStyleEl = document.createElement('style');
  measureStyleEl.textContent = `
    .pdf-measure-stage, .pdf-measure-stage * {
      font-family: "Times New Roman", Times, serif !important;
      box-sizing: border-box !important;
    }
    .pdf-measure-stage .official-data-table {
      border-collapse: collapse !important;
    }
    .pdf-measure-stage .official-data-table th,
    .pdf-measure-stage .official-data-table td {
      vertical-align: middle !important;
      line-height: 1.2 !important;
      padding-top: 2.5px !important;
      padding-bottom: 9.5px !important;
      overflow-wrap: break-word !important;
      word-wrap: break-word !important;
    }
    .pdf-measure-stage .lampiran-table {
      border-collapse: collapse !important;
      border: 1px solid #000000 !important;
    }
    .pdf-measure-stage .lampiran-table th,
    .pdf-measure-stage .lampiran-table td {
      border: 1px solid #000000 !important;
      vertical-align: middle !important;
      line-height: 1.25 !important;
      padding-top: 4px !important;
      padding-bottom: 6px !important;
    }
    .pdf-measure-stage .page-surat-portrait,
    .pdf-measure-stage .page-lampiran-section {
      width: 100% !important;
      height: auto !important;
      max-height: none !important;
      min-height: auto !important;
      padding: 0 0 28px 0 !important;
      margin: 0 !important;
      overflow: visible !important;
    }
  `;
  document.head.appendChild(measureStyleEl);

  // IMPORTANT: Do NOT give `stage` the `official-document` class so `.official-document { width: 100% }`
  // never overrides `stage`'s explicit F4/A4 inner mm width inside the cloned document.
  const stage = document.createElement('div');
  stage.setAttribute(PDF_STAGE_ATTR, 'true');
  stage.className = 'pdf-measure-stage';
  stage.style.position = 'absolute';
  stage.style.left = '-12000px';
  stage.style.top = '0';
  stage.style.width = `${suratInnerWMm}mm`;
  stage.style.minWidth = `${suratInnerWMm}mm`;
  stage.style.maxWidth = `${suratInnerWMm}mm`;
  stage.style.height = 'auto';
  stage.style.maxHeight = 'none';
  stage.style.backgroundColor = '#ffffff';
  stage.style.color = '#000000';
  stage.style.zIndex = '-1';
  stage.style.pointerEvents = 'none';
  stage.style.overflow = 'visible';
  stage.style.boxSizing = 'border-box';
  document.body.appendChild(stage);

  try {
    // Render Surat Page 1 from an un-zoomed stage with safe bottom clearance for NIP
    const suratClone = suratEl.cloneNode(true) as HTMLElement;
    suratClone.style.width = '100%';
    suratClone.style.maxWidth = '100%';
    suratClone.style.height = 'auto';
    suratClone.style.maxHeight = 'none';
    suratClone.style.minHeight = 'auto';
    suratClone.style.padding = '0 0 28px 0';
    suratClone.style.margin = '0';
    suratClone.style.border = 'none';
    suratClone.style.boxShadow = 'none';
    suratClone.style.backgroundColor = '#ffffff';
    suratClone.style.color = '#000000';
    suratClone.style.overflow = 'visible';

    stage.innerHTML = '';
    stage.appendChild(suratClone);

    const suratCanvas = await captureElementToCanvas(suratClone, stage);

    const pdf = new jsPDF({
      unit: 'mm',
      format: [wMm, hMm],
      orientation: 'portrait',
    });

    renderCanvasIntoPdfPages({
      pdf,
      canvas: suratCanvas,
      innerWidthMm: suratInnerWMm,
      innerHeightMm: suratInnerHMm,
      margin: suratMargin,
      wMm,
      hMm,
      orientation: 'portrait',
      isFirstDocument: true,
      fitSinglePage: true,
    });

    if (lampiranEl) {
      const lampPageWMm = lampiranOrientation === 'landscape' ? hMm : wMm;
      const lampPageHMm = lampiranOrientation === 'landscape' ? wMm : hMm;
      const lampInnerWMm = lampPageWMm - lampiranMargin[1] - lampiranMargin[3];
      const lampInnerHMm = lampPageHMm - lampiranMargin[0] - lampiranMargin[2];

      stage.style.width = `${lampInnerWMm}mm`;
      stage.style.minWidth = `${lampInnerWMm}mm`;
      stage.style.maxWidth = `${lampInnerWMm}mm`;

      const paginatedPages = buildPaginatedLampiranPages({
        lampiranEl,
        stage,
        innerWidthMm: lampInnerWMm,
        innerHeightMm: lampInnerHMm,
      });

      for (const pageEl of paginatedPages) {
        stage.innerHTML = '';
        stage.appendChild(pageEl);

        const lampiranCanvas = await captureElementToCanvas(pageEl, stage);

        renderCanvasIntoPdfPages({
          pdf,
          canvas: lampiranCanvas,
          innerWidthMm: lampInnerWMm,
          innerHeightMm: lampInnerHMm,
          margin: lampiranMargin,
          wMm,
          hMm,
          orientation: lampiranOrientation,
          isFirstDocument: false,
          fitSinglePage: true,
        });
      }
    }

    pdf.save(filename);
  } finally {
    stage.remove();
    measureStyleEl.remove();
  }
}
