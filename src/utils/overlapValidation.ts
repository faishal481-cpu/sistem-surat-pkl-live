import { LampiranRecord } from '../types';
import { normalizeText, parseIndoDate } from './formatters';

export interface ScheduleConflictItem {
  siswaName: string;
  nipd: string;
  existingRecord: LampiranRecord;
}

function toDayRange(startIndo: string, endIndo: string): [number, number] | null {
  const s = parseIndoDate(startIndo);
  const e = parseIndoDate(endIndo);
  if (!s || !e) return null;
  const t1 = new Date(s.getFullYear(), s.getMonth(), s.getDate()).getTime();
  const t2 = new Date(e.getFullYear(), e.getMonth(), e.getDate()).getTime();
  return t1 <= t2 ? [t1, t2] : [t2, t1];
}

export function dateRangesOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string
): boolean {
  const rangeA = toDayRange(startA, endA);
  const rangeB = toDayRange(startB, endB);
  if (!rangeA || !rangeB) return false;
  return rangeA[0] <= rangeB[1] && rangeA[1] >= rangeB[0];
}

export function matchesStudentIdentity(
  student: { nama_siswa: string; nipd?: string },
  record: { nama_siswa: string; nipd?: string }
): boolean {
  const sNipd = normalizeText(student.nipd);
  const rNipd = normalizeText(record.nipd);
  if (sNipd && rNipd) {
    return sNipd === rNipd;
  }
  const sName = normalizeText(student.nama_siswa);
  const rName = normalizeText(record.nama_siswa);
  return Boolean(sName) && sName === rName;
}

/**
 * Find overlapping PKL schedule placements for a list of candidate students
 * within the target [startDate, endDate] range.
 */
export function findScheduleConflicts(params: {
  candidates: Array<{ nama_siswa: string; nipd?: string }>;
  startDate: string;
  endDate: string;
  existingLampiran: LampiranRecord[];
  excludeLampiranIds?: Set<string>;
}): ScheduleConflictItem[] {
  const { candidates, startDate, endDate, existingLampiran, excludeLampiranIds } = params;
  if (!toDayRange(startDate, endDate)) return [];

  const conflicts: ScheduleConflictItem[] = [];

  candidates.forEach((student) => {
    if (!normalizeText(student.nama_siswa) && !normalizeText(student.nipd)) return;

    for (const existing of existingLampiran) {
      if (excludeLampiranIds?.has(existing.id)) continue;
      if (!matchesStudentIdentity(student, existing)) continue;
      if (
        dateRangesOverlap(
          startDate,
          endDate,
          existing.tanggal_awal_pkl,
          existing.tanggal_akhir_pkl
        )
      ) {
        conflicts.push({
          siswaName: student.nama_siswa || existing.nama_siswa,
          nipd: student.nipd || existing.nipd,
          existingRecord: existing,
        });
      }
    }
  });

  return conflicts;
}

/**
 * Build a map keyed by student ID indicating whether that student already has an
 * overlapping PKL assignment in existingLampiran.
 */
export function buildStudentConflictMap(params: {
  siswaList: Array<{ id: string; nama_siswa: string; nipd: string }>;
  startDate: string;
  endDate: string;
  existingLampiran: LampiranRecord[];
  excludeLampiranIds?: Set<string>;
}): Map<string, LampiranRecord[]> {
  const map = new Map<string, LampiranRecord[]>();
  const { siswaList, startDate, endDate, existingLampiran, excludeLampiranIds } = params;
  if (!toDayRange(startDate, endDate)) return map;

  siswaList.forEach((s) => {
    const hits = existingLampiran.filter((existing) => {
      if (excludeLampiranIds?.has(existing.id)) return false;
      if (!matchesStudentIdentity(s, existing)) return false;
      return dateRangesOverlap(
        startDate,
        endDate,
        existing.tanggal_awal_pkl,
        existing.tanggal_akhir_pkl
      );
    });
    if (hits.length > 0) {
      map.set(s.id, hits);
    }
  });

  return map;
}
