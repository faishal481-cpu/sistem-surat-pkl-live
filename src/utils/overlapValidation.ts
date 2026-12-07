import { JenisSurat, LampiranRecord, PlotingRecord, PlotingStatus, SuratRecord } from '../types';
import { getWaveKey, inferSuratStage, normalizeText, parseIndoDate } from './formatters';
import {
  matchesCanonicalStudentIdentity,
  normalizeStudentClass,
  normalizeStudentName,
  normalizeStudentNipd,
} from './studentDeduplication';

export interface ScheduleConflictItem {
  siswaName: string;
  nipd: string;
  existingRecord: LampiranRecord;
}

export interface PlotingConflictDetail {
  siswaId?: string;
  siswaName: string;
  nipd: string;
  existingRecord: PlotingRecord;
  overlapRangeText: string;
}

export interface PlotingAuditIssue {
  studentKey: string;
  siswaName: string;
  nipd: string;
  rombel: string;
  recordA: PlotingRecord;
  recordB: PlotingRecord;
  overlapRangeText: string;
}

const MONTH_ID_FULL = [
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

const MONTH_ID_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

export function isPlotingActiveStatus(status: PlotingStatus | string | undefined): boolean {
  return status !== 'pindah' && status !== 'dibatalkan';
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

export function getOverlapRangeIndo(
  startA: string,
  endA: string,
  startB: string,
  endB: string
): string | null {
  const rangeA = toDayRange(startA, endA);
  const rangeB = toDayRange(startB, endB);
  if (!rangeA || !rangeB) return null;
  const start = Math.max(rangeA[0], rangeB[0]);
  const end = Math.min(rangeA[1], rangeB[1]);
  if (start > end) return null;

  const d1 = new Date(start);
  const d2 = new Date(end);
  const sameYear = d1.getFullYear() === d2.getFullYear();
  const sameDay = sameYear && d1.getMonth() === d2.getMonth() && d1.getDate() === d2.getDate();

  const fmt1 = sameYear
    ? `${d1.getDate()} ${MONTH_ID_SHORT[d1.getMonth()]}`
    : `${d1.getDate()} ${MONTH_ID_SHORT[d1.getMonth()]} ${d1.getFullYear()}`;
  const fmt2 = `${d2.getDate()} ${MONTH_ID_FULL[d2.getMonth()]} ${d2.getFullYear()}`;

  return sameDay ? fmt2 : `${fmt1} – ${fmt2}`;
}

export function matchesStudentIdentity(
  student: { nama_siswa: string; nipd?: string; rombel?: string },
  record: { nama_siswa: string; nipd?: string; rombel?: string }
): boolean {
  return matchesCanonicalStudentIdentity(student, record);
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
      if (Array.isArray(s.rincian_kelompok)) {
        s.rincian_kelompok.forEach((rk) => {
          pengantarWaveKeys.add(
            getWaveKey({
              dudi: s.dudi,
              gel_pkl: rk.gel_pkl,
              tanggal_awal_pkl: rk.tanggal_awal_pkl,
              tanggal_akhir_pkl: rk.tanggal_akhir_pkl,
            })
          );
          pengantarDudiGelKeys.add(`${normalizeText(s.dudi)}|${normalizeText(rk.gel_pkl)}`);
        });
      }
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

/**
 * Strict date-range overlap check against active PlotingRecord entries.
 * Inactive records ('pindah', 'dibatalkan') are ignored so transferred students
 * can be plotted to a new DUDI without false conflicts.
 */
export function findPlotingConflicts(params: {
  candidates: Array<{ id?: string; nama_siswa: string; nipd?: string }>;
  startDate: string;
  endDate: string;
  plotingList: PlotingRecord[];
  excludePlotingIds?: Set<string>;
}): PlotingConflictDetail[] {
  const { candidates, startDate, endDate, plotingList, excludePlotingIds } = params;
  if (!toDayRange(startDate, endDate)) return [];

  const activeRecords = plotingList.filter(
    (p) => isPlotingActiveStatus(p.status) && !excludePlotingIds?.has(p.id)
  );

  const conflicts: PlotingConflictDetail[] = [];

  candidates.forEach((student) => {
    if (!normalizeText(student.nama_siswa) && !normalizeText(student.nipd)) return;

    for (const existing of activeRecords) {
      const idMatch = student.id && existing.siswa_id && student.id === existing.siswa_id;
      if (!idMatch && !matchesStudentIdentity(student, existing)) continue;

      const overlapRangeText = getOverlapRangeIndo(
        startDate,
        endDate,
        existing.tanggal_awal_pkl,
        existing.tanggal_akhir_pkl
      );
      if (overlapRangeText) {
        conflicts.push({
          siswaId: student.id || existing.siswa_id,
          siswaName: student.nama_siswa || existing.nama_siswa,
          nipd: student.nipd || existing.nipd,
          existingRecord: existing,
          overlapRangeText,
        });
      }
    }
  });

  return conflicts;
}

/**
 * Audit all active PlotingRecord rows across the entire timetable and return any
 * overlapping placement pairs per student.
 */
export function auditAllPlotingConflicts(plotingList: PlotingRecord[]): PlotingAuditIssue[] {
  const active = plotingList.filter((p) => isPlotingActiveStatus(p.status));
  const studentGroups: Array<{ records: PlotingRecord[]; rep: PlotingRecord }> = [];

  active.forEach((p) => {
    const hit = studentGroups.find(
      (g) =>
        g.records.some(
          (r) =>
            (p.siswa_id && r.siswa_id && p.siswa_id === r.siswa_id) ||
            matchesCanonicalStudentIdentity(r, p)
        ) || matchesCanonicalStudentIdentity(g.rep, p)
    );
    if (hit) {
      hit.records.push(p);
      if (!normalizeStudentNipd(hit.rep.nipd) && normalizeStudentNipd(p.nipd)) {
        hit.rep = { ...hit.rep, nipd: p.nipd };
      }
    } else {
      studentGroups.push({ records: [p], rep: p });
    }
  });

  const issues: PlotingAuditIssue[] = [];

  studentGroups.forEach(({ records, rep }) => {
    if (records.length < 2) return;
    const studentKey =
      normalizeStudentNipd(rep.nipd) ||
      `${normalizeStudentName(rep.nama_siswa)}_${normalizeStudentClass(rep.rombel)}` ||
      rep.id;
    for (let i = 0; i < records.length; i++) {
      for (let j = i + 1; j < records.length; j++) {
        const a = records[i];
        const b = records[j];
        const overlapRangeText = getOverlapRangeIndo(
          a.tanggal_awal_pkl,
          a.tanggal_akhir_pkl,
          b.tanggal_awal_pkl,
          b.tanggal_akhir_pkl
        );
        if (overlapRangeText) {
          issues.push({
            studentKey,
            siswaName: a.nama_siswa || b.nama_siswa,
            nipd: a.nipd || b.nipd,
            rombel: a.rombel || b.rombel,
            recordA: a,
            recordB: b,
            overlapRangeText,
          });
        }
      }
    }
  });

  return issues;
}
