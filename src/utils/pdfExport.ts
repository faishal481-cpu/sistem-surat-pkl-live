import { toPng } from 'html-to-image';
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
const MIN_VALID_PDF_BYTES = 5120; // > 5 KB integrity threshold

function getTodayIndoLabel(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return isoDateToIndo(`${y}-${m}-${d}`);
}

export function sanitizeFilenameSegment(value: string): string {
  return value
    .replace(/[\\/:*?"<>|\u0000-\u001F]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/-{2,}/g, '-')
    .trim()
    .replace(/^-+|-+$/g, '')
    .trim();
}

export function sanitizePdfFilename(filename: string): string {
  const raw = (filename || '').trim();
  const withoutExt = raw.toLowerCase().endsWith('.pdf') ? raw.slice(0, -4) : raw;
  const cleaned = sanitizeFilenameSegment(withoutExt) || 'Dokumen_PKL';
  return `${cleaned}.pdf`;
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

  return sanitizePdfFilename(`${prefix}_${cleanDudi}_${cleanDate}.pdf`);
}

function getPaperDimensionsMm(paperSize: PaperSize): { wMm: number; hMm: number } {
  return paperSize === 'F4' ? { wMm: 215, hMm: 330 } : { wMm: 210, hMm: 297 };
}

function getPagePaddingCss(
  paperSize: PaperSize,
  orientation: 'portrait' | 'landscape'
): string {
  if (orientation === 'landscape') {
    return '12mm 14mm 14mm 14mm';
  }
  return paperSize === 'A4' ? '12mm 15mm 14mm 15mm' : '14mm 16mm 16mm 18mm';
}

/**
 * Convert external or blob image URLs into Base64 Data URLs so `html-to-image`
 * (<foreignObject> SVG serializer) never drops or blanks out logos, signatures, or stamps.
 */
async function imageUrlToDataUrl(url: string): Promise<string> {
  if (!url || url.startsWith('data:')) return url;

  try {
    const response = await fetch(url, { mode: 'cors', cache: 'no-store' });
    if (response.ok) {
      const blob = await response.blob();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          if (typeof reader.result === 'string') {
            resolve(reader.result);
          } else {
            reject(new Error('Gagal membaca data gambar sebagai Base64.'));
          }
        };
        reader.onerror = () => reject(new Error('Gagal mengonversi gambar ke Base64.'));
        reader.readAsDataURL(blob);
      });
      if (dataUrl.startsWith('data:')) return dataUrl;
    }
  } catch {
    // Fallback to canvas-based conversion below
  }

  return new Promise<string>((resolve, reject) => {
    const loader = new Image();
    loader.crossOrigin = 'anonymous';
    loader.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, loader.naturalWidth || loader.width);
        canvas.height = Math.max(1, loader.naturalHeight || loader.height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas 2D tidak tersedia untuk memproses gambar surat.'));
          return;
        }
        ctx.drawImage(loader, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch (err) {
        reject(
          err instanceof Error
            ? err
            : new Error('Aset gambar surat terblokir kebijakan CORS.')
        );
      }
    };
    loader.onerror = () => {
      reject(new Error(`Gagal memuat gambar surat: ${url}`));
    };
    loader.src = url;
  });
}

async function ensureImagesReadyAndInlined(rootEl: HTMLElement): Promise<void> {
  const imgs = Array.from(rootEl.querySelectorAll<HTMLImageElement>('img'));
  await Promise.all(
    imgs.map(async (img) => {
      const src = img.getAttribute('src') || img.src || '';
      if (!src) return;

      if (!img.complete) {
        await new Promise<void>((resolve, reject) => {
          const timer = window.setTimeout(() => {
            reject(new Error('Waktu muat gambar Kop/TTD/Stempel habis.'));
          }, 8000);
          img.addEventListener(
            'load',
            () => {
              window.clearTimeout(timer);
              resolve();
            },
            { once: true }
          );
          img.addEventListener(
            'error',
            () => {
              window.clearTimeout(timer);
              reject(new Error('Gagal memuat gambar Kop Surat, TTD, atau Stempel.'));
            },
            { once: true }
          );
        });
      }

      if (!src.startsWith('data:')) {
        const inlined = await imageUrlToDataUrl(src);
        if (inlined && inlined !== src) {
          img.src = inlined;
        }
      }

      if (typeof img.decode === 'function') {
        try {
          await img.decode();
        } catch {
          // Ignore decode error for SVG data URLs
        }
      }
    })
  );
}

async function waitForSourceReady(rootEl: HTMLElement): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }
  const imgs = Array.from(rootEl.querySelectorAll<HTMLImageElement>('img'));
  await Promise.all(
    imgs.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete) {
            resolve();
            return;
          }
          const timer = window.setTimeout(resolve, 6000);
          img.addEventListener(
            'load',
            () => {
              window.clearTimeout(timer);
              resolve();
            },
            { once: true }
          );
          img.addEventListener(
            'error',
            () => {
              window.clearTimeout(timer);
              resolve();
            },
            { once: true }
          );
        })
    )
  );
}

function buildExportStageStyles(): string {
  return `
    .pdf-render-stage,
    .pdf-render-stage * {
      box-sizing: border-box !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .pdf-render-stage .official-document,
    .pdf-render-stage .official-document * {
      font-family: "Times New Roman", Times, serif !important;
      color: #000000;
      letter-spacing: normal !important;
      word-spacing: normal !important;
      overflow: visible !important;
      text-overflow: clip !important;
      box-shadow: none !important;
    }
    .pdf-render-stage .official-document {
      background-color: #ffffff !important;
      border: none !important;
      margin: 0 !important;
      zoom: 1 !important;
      transform: none !important;
    }
    .pdf-render-stage .official-data-table {
      border-collapse: collapse !important;
      width: 100% !important;
    }
    .pdf-render-stage .official-data-table th,
    .pdf-render-stage .official-data-table td,
    .pdf-render-stage .lampiran-table th,
    .pdf-render-stage .lampiran-table td {
      border: 1px solid #000000 !important;
      vertical-align: middle !important;
      word-wrap: break-word !important;
      overflow-wrap: break-word !important;
      white-space: normal !important;
      line-height: 1.35 !important;
      padding: 5px 6px !important;
    }
    .pdf-render-stage tr,
    .pdf-render-stage .surat-signature-block {
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }
    .pdf-render-stage .truncate {
      white-space: normal !important;
      overflow: visible !important;
      text-overflow: clip !important;
    }
  `;
}

function applyFullPageBoxStyles(
  el: HTMLElement,
  widthMm: number,
  heightMm: number | null,
  paddingCss: string
) {
  el.style.position = 'static';
  el.style.width = `${widthMm}mm`;
  el.style.minWidth = `${widthMm}mm`;
  el.style.maxWidth = `${widthMm}mm`;
  if (heightMm !== null) {
    el.style.height = `${heightMm}mm`;
    el.style.minHeight = `${heightMm}mm`;
    el.style.maxHeight = 'none';
  } else {
    el.style.height = 'auto';
    el.style.minHeight = '0';
    el.style.maxHeight = 'none';
  }
  el.style.padding = paddingCss;
  el.style.margin = '0';
  el.style.border = 'none';
  el.style.boxShadow = 'none';
  el.style.backgroundColor = '#ffffff';
  el.style.color = '#000000';
  el.style.overflow = 'visible';
  el.style.boxSizing = 'border-box';
  el.style.zoom = '1';
  el.style.transform = 'none';
}

interface ExtractedLampiranGroup {
  headerEl: HTMLElement | null;
  tableEl: HTMLTableElement;
  colWidths: number[];
  rows: HTMLTableRowElement[];
}

/**
 * Splits `.page-lampiran-section` into exact A4/F4 full-page containers so:
 * - No student `<tr>` row is ever sliced mid-row across pages.
 * - Group headers never sit orphaned at the bottom of a page without row 1.
 * - `<thead>` repeats cleanly at the top of continuation pages.
 */
function buildPaginatedLampiranPages(params: {
  lampiranEl: HTMLElement;
  stage: HTMLElement;
  pageWMm: number;
  pageHMm: number;
  paddingCss: string;
}): HTMLElement[] {
  const { lampiranEl, stage, pageWMm, pageHMm, paddingCss } = params;

  stage.innerHTML = '';
  const fullClone = lampiranEl.cloneNode(true) as HTMLElement;
  applyFullPageBoxStyles(fullClone, pageWMm, null, paddingCss);

  Array.from(fullClone.querySelectorAll<HTMLTableElement>('table')).forEach((tbl) => {
    tbl.style.width = '100%';
    tbl.style.tableLayout = 'fixed';
    tbl.style.borderCollapse = 'collapse';
  });

  stage.appendChild(fullClone);

  // Measure the exact pixel height of a single nominal page sheet
  const probePage = document.createElement('div');
  applyFullPageBoxStyles(probePage, pageWMm, pageHMm, paddingCss);
  stage.appendChild(probePage);
  const nominalPageHeightPx = Math.max(200, Math.floor(probePage.getBoundingClientRect().height));
  stage.removeChild(probePage);

  // Leave a small 4px safety buffer above bottom padding edge
  const maxContentHeightPx = nominalPageHeightPx - 4;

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
    applyFullPageBoxStyles(article, pageWMm, null, paddingCss);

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
    applyFullPageBoxStyles(page1.article, pageWMm, pageHMm, paddingCss);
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

  const finalizeAndPushPage = (article: HTMLElement) => {
    applyFullPageBoxStyles(article, pageWMm, pageHMm, paddingCss);
    completedPages.push(article);
  };

  const startFreshPage = () => {
    finalizeAndPushPage(currentPage.article);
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

    if (
      hasAnyContentOnPage &&
      currentPage.article.getBoundingClientRect().height > maxContentHeightPx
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

      if (currentPage.article.getBoundingClientRect().height > maxContentHeightPx) {
        activeTbody.removeChild(rowClone);
        startFreshPage();

        const continuationChunk = buildGroupChunk(group, false);
        continuationChunk.tbodyEl.appendChild(rowClone);
        currentPage.groupsHost.appendChild(continuationChunk.sectionEl);
        activeTbody = continuationChunk.tbodyEl;
        hasAnyContentOnPage = true;
      }
    }
  }

  if (hasAnyContentOnPage || completedPages.length === 0) {
    finalizeAndPushPage(currentPage.article);
  }

  stage.innerHTML = '';
  return completedPages;
}

/**
 * Splits Page 1 surat into multiple pages ONLY if a very long table overflows the sheet,
 * keeping `<tr>` rows and `.surat-signature-block` intact without ever slicing mid-text.
 */
function buildPaginatedSuratPages(params: {
  suratEl: HTMLElement;
  stage: HTMLElement;
  pageWMm: number;
  pageHMm: number;
  paddingCss: string;
}): HTMLElement[] {
  const { suratEl, stage, pageWMm, pageHMm, paddingCss } = params;

  stage.innerHTML = '';
  const suratClone = suratEl.cloneNode(true) as HTMLElement;
  applyFullPageBoxStyles(suratClone, pageWMm, null, paddingCss);
  stage.appendChild(suratClone);

  const probePage = document.createElement('div');
  applyFullPageBoxStyles(probePage, pageWMm, pageHMm, paddingCss);
  stage.appendChild(probePage);
  const nominalPageHeightPx = Math.max(200, Math.floor(probePage.getBoundingClientRect().height));
  stage.removeChild(probePage);

  const actualHeightPx = Math.ceil(suratClone.getBoundingClientRect().height);

  // If fits within 1 page (or slight <= 5% tolerance where gentle scaling keeps signature on 1 page)
  if (actualHeightPx <= nominalPageHeightPx * 1.05) {
    if (actualHeightPx > nominalPageHeightPx) {
      // Scale content cleanly inside fixed sheet so nothing clips at bottom edge
      const ratio = (nominalPageHeightPx - 8) / actualHeightPx;
      const innerWrap = document.createElement('div');
      while (suratClone.firstChild) {
        innerWrap.appendChild(suratClone.firstChild);
      }
      innerWrap.style.transformOrigin = 'top center';
      innerWrap.style.transform = `scale(${ratio.toFixed(4)})`;
      suratClone.appendChild(innerWrap);
    }
    applyFullPageBoxStyles(suratClone, pageWMm, pageHMm, paddingCss);
    stage.innerHTML = '';
    return [suratClone];
  }

  // Multi-page fallback for letters with very many gelombang rows in `.official-data-table`
  const dataTable = suratClone.querySelector<HTMLTableElement>('.official-data-table');
  const tbody = dataTable?.querySelector('tbody');
  const rows = tbody ? Array.from(tbody.querySelectorAll<HTMLTableRowElement>('tr')) : [];

  if (!dataTable || !tbody || rows.length <= 1) {
    const ratio = (nominalPageHeightPx - 8) / Math.max(1, actualHeightPx);
    const innerWrap = document.createElement('div');
    while (suratClone.firstChild) {
      innerWrap.appendChild(suratClone.firstChild);
    }
    innerWrap.style.transformOrigin = 'top center';
    innerWrap.style.transform = `scale(${Math.max(0.65, ratio).toFixed(4)})`;
    suratClone.appendChild(innerWrap);
    applyFullPageBoxStyles(suratClone, pageWMm, pageHMm, paddingCss);
    stage.innerHTML = '';
    return [suratClone];
  }

  // Split table rows across pages cleanly, keeping closing paragraph + signature block intact on the final page
  const origThead = dataTable.querySelector('thead');
  const colWidths = Array.from(dataTable.querySelectorAll<HTMLElement>('thead th')).map(
    (th) => th.getBoundingClientRect().width
  );
  const tableParent = dataTable.parentElement;
  const nodesAfterTable: Node[] = [];
  if (tableParent) {
    let cursor: ChildNode | null = dataTable.nextSibling;
    while (cursor) {
      nodesAfterTable.push(cursor.cloneNode(true));
      cursor = cursor.nextSibling;
    }
  }

  const maxContentHeightPx = nominalPageHeightPx - 6;
  const pages: HTMLElement[] = [];

  // Build Page 1 starting with empty table body
  tbody.innerHTML = '';
  // Temporarily detach trailing nodes (closing paragraph + signature)
  if (tableParent) {
    while (dataTable.nextSibling) {
      tableParent.removeChild(dataTable.nextSibling);
    }
  }

  let currentArticle = suratClone;
  let currentTbody: HTMLTableSectionElement = tbody;

  const createContinuationArticle = () => {
    const cont = document.createElement('article');
    cont.className = 'official-document page-surat-portrait text-[12pt]';
    applyFullPageBoxStyles(cont, pageWMm, null, paddingCss);

    const tbl = dataTable.cloneNode(false) as HTMLTableElement;
    tbl.style.width = '100%';
    tbl.style.borderCollapse = 'collapse';
    if (origThead) {
      const theadClone = origThead.cloneNode(true) as HTMLTableSectionElement;
      Array.from(theadClone.querySelectorAll<HTMLElement>('th')).forEach((th, idx) => {
        if (colWidths[idx] && colWidths[idx] > 0) {
          th.style.width = `${colWidths[idx]}px`;
        }
      });
      tbl.appendChild(theadClone);
    }
    const nextTbody = document.createElement('tbody');
    tbl.appendChild(nextTbody);
    cont.appendChild(tbl);
    return { cont, nextTbody };
  };

  for (let i = 0; i < rows.length; i++) {
    const rowClone = rows[i].cloneNode(true) as HTMLTableRowElement;
    currentTbody.appendChild(rowClone);
    if (
      i > 0 &&
      currentArticle.getBoundingClientRect().height > maxContentHeightPx
    ) {
      currentTbody.removeChild(rowClone);
      applyFullPageBoxStyles(currentArticle, pageWMm, pageHMm, paddingCss);
      pages.push(currentArticle);

      const next = createContinuationArticle();
      stage.innerHTML = '';
      stage.appendChild(next.cont);
      currentArticle = next.cont;
      currentTbody = next.nextTbody;
      currentTbody.appendChild(rowClone);
    }
  }

  // Append closing paragraph & signature block onto current page or a fresh page if it overflows
  const trailingWrapper = document.createElement('div');
  nodesAfterTable.forEach((n) => trailingWrapper.appendChild(n));
  currentArticle.appendChild(trailingWrapper);

  if (currentArticle.getBoundingClientRect().height > maxContentHeightPx) {
    currentArticle.removeChild(trailingWrapper);
    applyFullPageBoxStyles(currentArticle, pageWMm, pageHMm, paddingCss);
    pages.push(currentArticle);

    const finalPage = document.createElement('article');
    finalPage.className = 'official-document page-surat-portrait text-[12pt]';
    applyFullPageBoxStyles(finalPage, pageWMm, null, paddingCss);
    finalPage.appendChild(trailingWrapper);
    stage.innerHTML = '';
    stage.appendChild(finalPage);
    applyFullPageBoxStyles(finalPage, pageWMm, pageHMm, paddingCss);
    pages.push(finalPage);
  } else {
    applyFullPageBoxStyles(currentArticle, pageWMm, pageHMm, paddingCss);
    pages.push(currentArticle);
  }

  stage.innerHTML = '';
  return pages;
}

async function capturePageToPngDataUrl(
  pageEl: HTMLElement,
  stage: HTMLElement
): Promise<string> {
  stage.innerHTML = '';
  stage.appendChild(pageEl);

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }
  await ensureImagesReadyAndInlined(pageEl);
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve, 30));
  });

  const rect = pageEl.getBoundingClientRect();
  const widthPx = Math.max(1, Math.round(rect.width));
  const heightPx = Math.max(1, Math.round(rect.height));

  const dataUrl = await toPng(pageEl, {
    width: widthPx,
    height: heightPx,
    pixelRatio: 2.5,
    backgroundColor: '#ffffff',
    cacheBust: true,
    skipAutoScale: true,
    style: {
      margin: '0',
      zoom: '1',
      transform: 'none',
    },
  });

  if (!dataUrl || !dataUrl.startsWith('data:image/png;base64,') || dataUrl.length < 512) {
    throw new Error('Hasil tangkapan halaman PDF kosong atau tidak valid.');
  }

  return dataUrl;
}

export function validatePdfBinaryBuffer(buffer: ArrayBuffer): void {
  if (!buffer || buffer.byteLength <= MIN_VALID_PDF_BYTES) {
    throw new Error(
      `Ukuran file PDF terlalu kecil (${buffer?.byteLength ?? 0} byte) dan berisiko rusak.`
    );
  }
  const head = new Uint8Array(buffer.slice(0, 5));
  const signature = String.fromCharCode(...head);
  if (signature !== '%PDF-') {
    throw new Error('Header biner %PDF- tidak valid. Ekspor dibatalkan untuk mencegah file corrupt.');
  }
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const safeName = sanitizePdfFilename(filename);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 15000);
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

  const { wMm, hMm } = getPaperDimensionsMm(paperSize);
  const suratPaddingCss = getPagePaddingCss(paperSize, 'portrait');
  const lampPageWMm = lampiranOrientation === 'landscape' ? hMm : wMm;
  const lampPageHMm = lampiranOrientation === 'landscape' ? wMm : hMm;
  const lampPaddingCss = getPagePaddingCss(paperSize, lampiranOrientation);

  const stageStyleEl = document.createElement('style');
  stageStyleEl.textContent = buildExportStageStyles();
  document.head.appendChild(stageStyleEl);

  const stage = document.createElement('div');
  stage.setAttribute(PDF_STAGE_ATTR, 'true');
  stage.className = 'pdf-render-stage';
  stage.style.position = 'fixed';
  stage.style.left = '-24000px';
  stage.style.top = '0';
  stage.style.width = `${Math.max(wMm, lampPageWMm)}mm`;
  stage.style.backgroundColor = '#ffffff';
  stage.style.pointerEvents = 'none';
  stage.style.zIndex = '-9999';
  stage.style.overflow = 'visible';
  document.body.appendChild(stage);

  try {
    // 1. Pre-load fonts and wait for source images before cloning/measuring
    await waitForSourceReady(containerEl);

    const suratPages = buildPaginatedSuratPages({
      suratEl,
      stage,
      pageWMm: wMm,
      pageHMm: hMm,
      paddingCss: suratPaddingCss,
    });

    const lampiranPages = lampiranEl
      ? buildPaginatedLampiranPages({
          lampiranEl,
          stage,
          pageWMm: lampPageWMm,
          pageHMm: lampPageHMm,
          paddingCss: lampPaddingCss,
        })
      : [];

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: [wMm, hMm],
      compress: true,
    });

    // 2. Capture & add Page 1 (Surat Utama)
    for (let i = 0; i < suratPages.length; i++) {
      if (i > 0) {
        pdf.addPage([wMm, hMm], 'portrait');
      }
      const pngDataUrl = await capturePageToPngDataUrl(suratPages[i], stage);
      pdf.addImage(pngDataUrl, 'PNG', 0, 0, wMm, hMm, undefined, 'FAST');
    }

    // 3. Capture & add Page 2+ (Lampiran per Gelombang)
    for (let j = 0; j < lampiranPages.length; j++) {
      pdf.addPage([lampPageWMm, lampPageHMm], lampiranOrientation);
      const pngDataUrl = await capturePageToPngDataUrl(lampiranPages[j], stage);
      pdf.addImage(pngDataUrl, 'PNG', 0, 0, lampPageWMm, lampPageHMm, undefined, 'FAST');
    }

    // 4. Strict PDF binary validation (> 5 KB and %PDF- signature) before saving
    const arrayBuffer = pdf.output('arraybuffer');
    validatePdfBinaryBuffer(arrayBuffer);

    const validPdfBlob = new Blob([arrayBuffer], { type: 'application/pdf' });
    triggerBlobDownload(validPdfBlob, filename);
  } finally {
    stage.remove();
    stageStyleEl.remove();
  }
}

export function buildVectorPrintTitle(params: {
  nomorUrut?: number | string | null;
  namaDudi: string;
  jenisSurat: JenisSurat;
  tahunPkl?: string;
  tanggalSuratFull?: string;
}): string {
  const { nomorUrut, namaDudi, jenisSurat, tahunPkl, tanggalSuratFull } = params;
  const jenisWord =
    jenisSurat === 'permohonan'
      ? 'PERMOHONAN'
      : jenisSurat === 'penarikan'
        ? 'PENARIKAN'
        : 'PENGANTAR';

  const cleanDudi = sanitizeFilenameSegment((namaDudi || '').trim()) || 'DUDI';
  const cleanTahun = sanitizeFilenameSegment((tahunPkl || '').trim());
  const numText =
    nomorUrut !== undefined && nomorUrut !== null && String(nomorUrut).trim() !== ''
      ? `${sanitizeFilenameSegment(String(nomorUrut))}. `
      : '';

  if (cleanTahun) {
    return sanitizeFilenameSegment(`${numText}${cleanDudi} ${jenisWord} PKL ${cleanTahun}`);
  }

  const rawTanggal = (tanggalSuratFull || '').trim();
  const datePartRaw = rawTanggal.includes(',')
    ? rawTanggal.split(',').slice(1).join(',').trim()
    : rawTanggal;
  const cleanDate = sanitizeFilenameSegment(datePartRaw) || getTodayIndoLabel();
  return sanitizeFilenameSegment(`${numText}${cleanDudi} ${jenisWord} PKL ${cleanDate}`);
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
 * proper horizontal Landscape paper layout, and a clean suggested filename.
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
  const cleanTitle = sanitizePdfFilename(suggestedTitle).replace(/\.pdf$/i, '');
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

  // Wait one animation frame so injected @page CSS is parsed before window.print()
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

  try {
    window.print();
  } finally {
    window.setTimeout(cleanup, 3000);
  }
}
