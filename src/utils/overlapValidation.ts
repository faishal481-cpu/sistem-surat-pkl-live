import { JenisSurat, LampiranRecord, SuratRecord } from '../types';
import { getWaveKey, inferSuratStage, normalizeText, parseIndoDate } from './formatters';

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
 * Filter LampiranRecord items to only those representing active placements for conflict checks:
 * 1. If a DUDI wave already has a Surat Pengantar (`jenis_surat === 'pengantar'`), its earlier
 *    Surat Permohonan archive (`jenis_surat === 'permohonan'`) is superseded and excluded—so a
 *    student removed during Surat Pengantar (e.g., moving to DUDI B) is never blocked by DUDI A's
 *    Permohonan archive.
 * 2. When creating/editing Surat Pengantar for `targetDudi`, same-DUDI Permohonan records are
 *    excluded so the DUDI's own Permohonan students do not self-conflict with its Pengantar.
 */
export function getEffectivePlacementRecords(params: {
  existingLampiran: LampiranRecord[];
  suratList?: SuratRecord[];
  targetJenisSurat?: JenisSurat;
  targetDudi?: string;
  targetGelPkl?: string;
  excludeLampiranIds?: Set<string>;
}): LampiranRecord[] {
  const {
    existingLampiran,
    suratList = [],
    targetJenisSurat,
    targetDudi,
    targetGelPkl,
    excludeLampiranIds,
  } = params;

  // Waves (dudi|gel|start|end) that already have a finalized/saved Surat Pengantar stage
  const pengantarWaveKeys = new Set<string>();
  const pengantarDudiGelKeys = new Set<string>();

  existingLampiran.forEach((l) => {
    if (l.jenis_surat === 'pengantar') {
      pengantarWaveKeys.add(getWaveKey(l));
      pengantarDudiGelKeys.add(`${normalizeText(l.dudi)}|${normalizeText(l.gel_pkl)}`);
    }
  });

  suratList.forEach((s) => {
    if (inferSuratStage(s) === 'pengantar') {
      pengantarWaveKeys.add(getWaveKey(s));
      pengantarDudiGelKeys.add(`${normalizeText(s.dudi)}|${normalizeText(s.gel_pkl)}`);
    }
  });

  const normTargetDudi = normalizeText(targetDudi);
  const normTargetGel = normalizeText(targetGelPkl);

  return existingLampiran.filter((existing) => {
    if (excludeLampiranIds?.has(existing.id)) return false;

    if (existing.jenis_surat === 'permohonan') {
      const waveKey = getWaveKey(existing);
      const dudiGelKey = `${normalizeText(existing.dudi)}|${normalizeText(existing.gel_pkl)}`;

      // Superseded by an active Surat Pengantar for that same DUDI + Gelombang/Wave
      if (pengantarWaveKeys.has(waveKey) || pengantarDudiGelKeys.has(dudiGelKey)) {
        return false;
      }

      // Creating a Surat Pengantar for the same DUDI + Gelombang should not conflict with its own Permohonan
      if (
        targetJenisSurat === 'pengantar' &&
        normTargetDudi &&
        normalizeText(existing.dudi) === normTargetDudi &&
        (!normTargetGel || normalizeText(existing.gel_pkl) === normTargetGel)
      ) {
        return false;
      }
    }

    // Creating a Surat Permohonan for the same DUDI + Gelombang should not conflict with its own Permohonan when re-saving
    if (
      targetJenisSurat === 'permohonan' &&
      existing.jenis_surat === 'permohonan' &&
      normTargetDudi &&
      normalizeText(existing.dudi) === normTargetDudi &&
      (!normTargetGel || normalizeText(existing.gel_pkl) === normTargetGel)
    ) {
      return false;
    }

    return true;
  });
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
  suratList?: SuratRecord[];
  targetJenisSurat?: JenisSurat;
  targetDudi?: string;
  targetGelPkl?: string;
  excludeLampiranIds?: Set<string>;
}): ScheduleConflictItem[] {
  const {
    candidates,
    startDate,
    endDate,
    existingLampiran,
    suratList,
    targetJenisSurat,
    targetDudi,
    targetGelPkl,
    excludeLampiranIds,
  } = params;
  if (!toDayRange(startDate, endDate)) return [];

  const effectiveRecords = getEffectivePlacementRecords({
    existingLampiran,
    suratList,
    targetJenisSurat,
    targetDudi,
    targetGelPkl,
    excludeLampiranIds,
  });

  const conflicts: ScheduleConflictItem[] = [];

  candidates.forEach((student) => {
    if (!normalizeText(student.nama_siswa) && !normalizeText(student.nipd)) return;

    for (const existing of effectiveRecords) {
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
 * overlapping PKL assignment in active/effective placements.
 */
export function buildStudentConflictMap(params: {
  siswaList: Array<{ id: string; nama_siswa: string; nipd: string }>;
  startDate: string;
  endDate: string;
  existingLampiran: LampiranRecord[];
  suratList?: SuratRecord[];
  targetJenisSurat?: JenisSurat;
  targetDudi?: string;
  targetGelPkl?: string;
  excludeLampiranIds?: Set<string>;
}): Map<string, LampiranRecord[]> {
  const map = new Map<string, LampiranRecord[]>();
  const {
    siswaList,
    startDate,
    endDate,
    existingLampiran,
    suratList,
    targetJenisSurat,
    targetDudi,
    targetGelPkl,
    excludeLampiranIds,
  } = params;
  if (!toDayRange(startDate, endDate)) return map;

  const effectiveRecords = getEffectivePlacementRecords({
    existingLampiran,
    suratList,
    targetJenisSurat,
    targetDudi,
    targetGelPkl,
    excludeLampiranIds,
  });

  siswaList.forEach((s) => {
    const hits = effectiveRecords.filter((existing) => {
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
