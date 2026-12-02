import { LampiranRecord, SuratRecord } from '../types';

const BULAN_INDO = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

/**
 * Convert HTML date input value (YYYY-MM-DD) to Indonesian format (e.g., "4 Januari 2027")
 */
export function isoDateToIndo(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const year = parts[0];
  const monthIdx = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);
  if (isNaN(monthIdx) || isNaN(day) || monthIdx < 0 || monthIdx > 11) {
    return isoDate;
  }
  return `${day} ${BULAN_INDO[monthIdx]} ${year}`;
}

/**
 * Parse Indonesian date string (e.g. "4 Januari 2027" or "01 April 2027") into Date
 */
export function parseIndoDate(indoDate: string): Date | null {
  if (!indoDate) return null;
  const cleaned = indoDate.trim().replace(/^Madiun,\s*/i, '');
  const parts = cleaned.split(/\s+/);
  if (parts.length < 3) return null;
  const day = parseInt(parts[0], 10);
  const monthName = parts[1].toLowerCase();
  const year = parseInt(parts[2], 10);
  const monthIdx = BULAN_INDO.findIndex((b) => b.toLowerCase() === monthName);
  if (isNaN(day) || isNaN(year) || monthIdx === -1) return null;
  return new Date(year, monthIdx, day);
}

/**
 * Normalize Indonesian date string for reliable comparison ("01 April 2027" == "1 April 2027")
 */
export function normalizeIndoDateKey(dateStr: string): string {
  const parsed = parseIndoDate(dateStr);
  if (!parsed) return (dateStr || '').trim().toLowerCase();
  return `${parsed.getFullYear()}-${parsed.getMonth() + 1}-${parsed.getDate()}`;
}

/**
 * Estimate periode PKL text from start and end Indonesian date strings
 */
export function estimatePeriodeFromDates(startIndo: string, endIndo: string): string {
  const start = parseIndoDate(startIndo);
  const end = parseIndoDate(endIndo);
  if (!start || !end) return '';
  const diffDays = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  const months = Math.max(1, Math.round(diffDays / 30));
  const terbilang: Record<number, string> = {
    1: 'satu',
    2: 'dua',
    3: 'tiga',
    4: 'empat',
    5: 'lima',
    6: 'enam',
    7: 'tujuh',
    8: 'delapan',
    9: 'sembilan',
    10: 'sepuluh',
    11: 'sebelas',
    12: 'dua belas',
  };
  const word = terbilang[months] ? ` (${terbilang[months]})` : '';
  return `Periode ${months}${word} bulan`;
}

export function normalizeText(val: string | undefined | null): string {
  return (val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Count matching participants in Database_Lampiran for a given Database_Surat row
 */
export function countMatchingLampiran(
  surat: Pick<SuratRecord, 'dudi' | 'gel_pkl' | 'tanggal_awal_pkl' | 'tanggal_akhir_pkl'>,
  lampiranList: LampiranRecord[]
): number {
  const targetDudi = normalizeText(surat.dudi);
  const targetGel = normalizeText(surat.gel_pkl);
  const targetStart = normalizeIndoDateKey(surat.tanggal_awal_pkl);
  const targetEnd = normalizeIndoDateKey(surat.tanggal_akhir_pkl);

  if (!targetDudi) return 0;

  return lampiranList.filter((item) => {
    const sameDudi = normalizeText(item.dudi) === targetDudi;
    const sameGel = !targetGel || normalizeText(item.gel_pkl) === targetGel;
    const sameStart = !targetStart || normalizeIndoDateKey(item.tanggal_awal_pkl) === targetStart;
    const sameEnd = !targetEnd || normalizeIndoDateKey(item.tanggal_akhir_pkl) === targetEnd;
    return sameDudi && sameGel && sameStart && sameEnd;
  }).length;
}

export function generateUid(prefix = 'id'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function getNextNumber(items: Array<{ no?: number }>): number {
  if (items.length === 0) return 1;
  return Math.max(...items.map((i) => Number(i.no) || 0)) + 1;
}

export function renumberSequential<T extends { no: number }>(
  items: T[],
  startAt = 1
): T[] {
  return items.map((item, idx) => ({
    ...item,
    no: startAt + idx,
  }));
}
