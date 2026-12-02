import html2pdf from 'html2pdf.js';
import { LampiranOrientation, PaperSize } from '../types';
import { isoDateToIndo } from './formatters';

interface ExportPdfParams {
  containerEl: HTMLElement;
  filename: string;
  paperSize: PaperSize;
  lampiranOrientation: LampiranOrientation;
}

function getTodayIndoSlug(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return isoDateToIndo(`${y}-${m}-${d}`).replace(/\s+/g, '_');
}

export function buildPdfFilename(
  prefix: string,
  namaDudi: string,
  tanggalSuratFull: string
): string {
  const cleanDudi = (namaDudi || 'DUDI')
    .trim()
    .replace(/[^a-zA-Z0-9\s-]/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 40);

  const datePartRaw = (tanggalSuratFull || '').includes(',')
    ? tanggalSuratFull.split(',').slice(1).join(',').trim()
    : tanggalSuratFull.trim();

  const cleanDate = datePartRaw
    ? datePartRaw.replace(/[^a-zA-Z0-9\s-]/g, '').replace(/\s+/g, '_')
    : getTodayIndoSlug();

  return `${prefix}_${cleanDudi || 'DUDI'}_${cleanDate}.pdf`;
}

const PDF_TABLE_CELL_CSS = `
  .official-data-table {
    border-collapse: collapse !important;
  }
  .official-data-table th,
  .official-data-table td {
    vertical-align: middle !important;
    line-height: 1.28 !important;
    padding-top: 5.5px !important;
    padding-bottom: 6.5px !important;
  }
`;

/**
 * Replace Tailwind CSS v4 oklch/oklab/color-mix tokens in cloned stylesheets so html2canvas
 * renders cleanly without throwing color parser errors, and match screen Live Preview layout.
 */
function sanitizeClonedDocumentForPdf(clonedDoc: Document) {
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
    }
    html, body {
      background: #ffffff !important;
      color: #000000 !important;
      margin: 0 !important;
      padding: 0 !important;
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
      min-height: auto !important;
      padding: 0 !important;
      margin: 0 !important;
      border: none !important;
      box-shadow: none !important;
      background: #ffffff !important;
      color: #000000 !important;
    }
    .official-document, .official-document * {
      font-family: "Times New Roman", Times, serif !important;
    }
    ${PDF_TABLE_CELL_CSS}
  `;
  clonedDoc.head.appendChild(overrideStyle);

  const zoomContainers = Array.from(
    clonedDoc.querySelectorAll<HTMLElement>('.preview-zoom-wrapper, [style*="zoom"]')
  );
  zoomContainers.forEach((el) => {
    el.style.zoom = '1';
  });

  const docs = Array.from(clonedDoc.querySelectorAll<HTMLElement>('.official-document'));
  docs.forEach((docEl) => {
    docEl.style.width = '100%';
    docEl.style.minHeight = 'auto';
    docEl.style.padding = '0';
    docEl.style.margin = '0';
    docEl.style.border = 'none';
    docEl.style.boxShadow = 'none';
    docEl.style.backgroundColor = '#ffffff';
    docEl.style.color = '#000000';
  });
}

function renderCanvasIntoPdfPages(params: {
  pdf: any;
  canvas: HTMLCanvasElement;
  pageSize: { inner: { width: number; height: number; ratio: number } };
  margin: [number, number, number, number];
  wMm: number;
  hMm: number;
  orientation: 'portrait' | 'landscape';
  isFirstDocument: boolean;
}) {
  const { pdf, canvas, pageSize, margin, wMm, hMm, orientation, isFirstDocument } = params;
  const pxFullHeight = canvas.height;
  const pxPageHeight = Math.max(1, Math.floor(canvas.width * pageSize.inner.ratio));

  // If content only exceeds 1 page by minor font metric rounding (<= 4%), fit cleanly onto 1 page
  if (pxFullHeight <= pxPageHeight * 1.04) {
    if (!isFirstDocument) {
      pdf.addPage([wMm, hMm], orientation);
    }
    const drawH = Math.min(
      pageSize.inner.height,
      (pxFullHeight * pageSize.inner.width) / canvas.width
    );
    const imgData = canvas.toDataURL('image/jpeg', 0.98);
    pdf.addImage(imgData, 'JPEG', margin[1], margin[0], pageSize.inner.width, drawH);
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
    const drawHeightMm = (slicePxHeight * pageSize.inner.width) / canvas.width;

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
    pdf.addImage(imgData, 'JPEG', margin[1], margin[0], pageSize.inner.width, drawHeightMm);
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
  fullClone.style.minHeight = 'auto';
  fullClone.style.padding = '0';
  fullClone.style.margin = '0';
  fullClone.style.border = 'none';
  fullClone.style.boxShadow = 'none';
  fullClone.style.backgroundColor = '#ffffff';
  fullClone.style.color = '#000000';
  stage.appendChild(fullClone);

  const stageWidthPx = stage.getBoundingClientRect().width;
  const maxPageHeightPx = Math.max(
    120,
    Math.floor(stageWidthPx * (innerHeightMm / innerWidthMm)) - 4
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
    article.className = 'official-document text-[10.5pt]';
    article.style.width = '100%';
    article.style.minHeight = 'auto';
    article.style.padding = '0';
    article.style.margin = '0';
    article.style.border = 'none';
    article.style.boxShadow = 'none';
    article.style.backgroundColor = '#ffffff';
    article.style.color = '#000000';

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

  // html2pdf margin order: [top, left, bottom, right] matching CSS padding 14mm 16mm 16mm 18mm
  const suratMargin: [number, number, number, number] = [14, 18, 16, 16];
  const lampiranMargin: [number, number, number, number] =
    lampiranOrientation === 'landscape' ? [12, 14, 14, 14] : [14, 18, 16, 16];

  const suratOptions = {
    margin: suratMargin,
    filename,
    image: { type: 'jpeg' as const, quality: 0.98 },
    html2canvas: {
      scale: 2,
      useCORS: true,
      allowTaint: true,
      scrollX: 0,
      scrollY: 0,
      backgroundColor: '#ffffff',
      logging: false,
      onclone: (clonedDoc: Document) => sanitizeClonedDocumentForPdf(clonedDoc),
    },
    jsPDF: {
      unit: 'mm',
      format: [wMm, hMm] as [number, number],
      orientation: 'portrait' as const,
    },
  };

  const suratWorker = html2pdf().set(suratOptions as any).from(suratEl).toPdf().toCanvas();
  const pdf = await suratWorker.get('pdf');
  const suratCanvas: HTMLCanvasElement = await suratWorker.get('canvas');
  const suratPageSize: {
    inner: { width: number; height: number; ratio: number };
  } = await suratWorker.get('pageSize');

  renderCanvasIntoPdfPages({
    pdf,
    canvas: suratCanvas,
    pageSize: suratPageSize,
    margin: suratMargin,
    wMm,
    hMm,
    orientation: 'portrait',
    isFirstDocument: true,
  });

  if (lampiranEl) {
    const lampPageWMm = lampiranOrientation === 'landscape' ? hMm : wMm;
    const lampPageHMm = lampiranOrientation === 'landscape' ? wMm : hMm;
    const lampInnerWMm = lampPageWMm - lampiranMargin[1] - lampiranMargin[3];
    const lampInnerHMm = lampPageHMm - lampiranMargin[0] - lampiranMargin[2];

    const measureStyleEl = document.createElement('style');
    measureStyleEl.textContent = `
      .pdf-measure-stage, .pdf-measure-stage * {
        font-family: "Times New Roman", Times, serif !important;
      }
      ${PDF_TABLE_CELL_CSS}
    `;
    document.head.appendChild(measureStyleEl);

    const stage = document.createElement('div');
    stage.className = 'pdf-measure-stage official-document';
    stage.style.position = 'fixed';
    stage.style.left = '-20000px';
    stage.style.top = '0';
    stage.style.width = `${lampInnerWMm}mm`;
    stage.style.backgroundColor = '#ffffff';
    stage.style.color = '#000000';
    stage.style.zIndex = '-1';
    stage.style.pointerEvents = 'none';
    document.body.appendChild(stage);

    try {
      const paginatedPages = buildPaginatedLampiranPages({
        lampiranEl,
        stage,
        innerWidthMm: lampInnerWMm,
        innerHeightMm: lampInnerHMm,
      });

      const lampiranOptions = {
        margin: lampiranMargin,
        filename,
        image: { type: 'jpeg' as const, quality: 0.98 },
        html2canvas: {
          scale: 2,
          useCORS: true,
          allowTaint: true,
          scrollX: 0,
          scrollY: 0,
          backgroundColor: '#ffffff',
          logging: false,
          onclone: (clonedDoc: Document) => sanitizeClonedDocumentForPdf(clonedDoc),
        },
        jsPDF: {
          unit: 'mm',
          format: [wMm, hMm] as [number, number],
          orientation: lampiranOrientation,
        },
      };

      for (const pageEl of paginatedPages) {
        stage.innerHTML = '';
        stage.appendChild(pageEl);

        const lampiranWorker = html2pdf()
          .set(lampiranOptions as any)
          .from(pageEl)
          .toCanvas();
        const lampiranCanvas: HTMLCanvasElement = await lampiranWorker.get('canvas');
        const lampiranPageSize: {
          inner: { width: number; height: number; ratio: number };
        } = await lampiranWorker.get('pageSize');

        renderCanvasIntoPdfPages({
          pdf,
          canvas: lampiranCanvas,
          pageSize: lampiranPageSize,
          margin: lampiranMargin,
          wMm,
          hMm,
          orientation: lampiranOrientation,
          isFirstDocument: false,
        });
      }
    } finally {
      stage.remove();
      measureStyleEl.remove();
    }
  }

  pdf.save(filename);
}
