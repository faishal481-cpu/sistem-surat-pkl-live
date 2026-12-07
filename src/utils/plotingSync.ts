import {
  Dudi,
  LampiranRecord,
  PlotingRecord,
  PlotingStatus,
  Siswa,
  SuratRecord,
} from '../types';
import {
  computeChronologicalGelombang,
  estimatePeriodeFromDates,
  generateUid,
  getMonthKey,
  inferSuratStage,
  isStandardGelombangLabel,
  isoDateToIndo,
  normalizeIndoDateKey,
  normalizeText,
  parseIndoDate,
  renumberSequential,
} from './formatters';
import { isPlotingActiveStatus, matchesStudentIdentity } from './overlapValidation';

export const MONTH_SHORT_LABELS = [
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

export const MONTH_FULL_LABELS = [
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

export interface PlotingMonthSpan {
  startMonthIdx: number; // 0..11
  endMonthIdx: number; // 0..11
  spanMonths: number;
  clippedStart: boolean;
  clippedEnd: boolean;
}

export function formatShortIndoRange(
  startIndo: string,
  endIndo: string,
  referenceYear?: number
): string {
  const s = parseIndoDate(startIndo);
  const e = parseIndoDate(endIndo);
  if (!s && !e) return '-';
  if (s && !e) return `${s.getDate()} ${MONTH_SHORT_LABELS[s.getMonth()]}`;
  if (!s && e) return `${e.getDate()} ${MONTH_SHORT_LABELS[e.getMonth()]}`;
  if (!s || !e) return '-';

  const showYearS = referenceYear !== undefined && s.getFullYear() !== referenceYear;
  const showYearE = referenceYear !== undefined && e.getFullYear() !== referenceYear;
  const sPart = `${s.getDate()} ${MONTH_SHORT_LABELS[s.getMonth()]}${
    showYearS ? ` '${String(s.getFullYear()).slice(-2)}` : ''
  }`;
  const ePart = `${e.getDate()} ${MONTH_SHORT_LABELS[e.getMonth()]}${
    showYearE ? ` '${String(e.getFullYear()).slice(-2)}` : ''
  }`;
  return `${sPart} – ${ePart}`;
}

export function getPlotingMonthSpanForYear(
  startIndo: string,
  endIndo: string,
  year: number
): PlotingMonthSpan | null {
  const sRaw = parseIndoDate(startIndo);
  const eRaw = parseIndoDate(endIndo);
  if (!sRaw || !eRaw) return null;

  const s = sRaw <= eRaw ? sRaw : eRaw;
  const e = sRaw <= eRaw ? eRaw : sRaw;

  const yearStart = new Date(year, 0, 1);
  const yearEnd = new Date(year, 11, 31, 23, 59, 59, 999);

  if (e < yearStart || s > yearEnd) return null;

  const clippedStart = s < yearStart;
  const clippedEnd = e > yearEnd;

  const startMonthIdx = clippedStart ? 0 : s.getMonth();
  const endMonthIdx = clippedEnd ? 11 : e.getMonth();

  return {
    startMonthIdx,
    endMonthIdx,
    spanMonths: Math.max(1, endMonthIdx - startMonthIdx + 1),
    clippedStart,
    clippedEnd,
  };
}

export function getPlotingYears(
  plotingList: PlotingRecord[],
  defaultYearStr?: string
): number[] {
  const yearSet = new Set<number>();
  const defYear = parseInt(String(defaultYearStr || ''), 10);
  if (!isNaN(defYear) && defYear >= 2020 && defYear <= 2040) {
    yearSet.add(defYear);
  } else {
    yearSet.add(2027);
  }

  plotingList.forEach((p) => {
    const s = parseIndoDate(p.tanggal_awal_pkl);
    const e = parseIndoDate(p.tanggal_akhir_pkl);
    if (s) yearSet.add(s.getFullYear());
    if (e) yearSet.add(e.getFullYear());
  });

  return Array.from(yearSet).sort((a, b) => a - b);
}

export function getPlotingStatusMeta(status: PlotingStatus): {
  label: string;
  shortLabel: string;
  containerClass: string;
  badgeClass: string;
  dotColor: string;
} {
  switch (status) {
    case 'pengantar':
      return {
        label: 'Aktif / Pengantar',
        shortLabel: 'Aktif / Pengantar',
        containerClass:
          'bg-emerald-50/95 border-emerald-300 text-emerald-950 hover:bg-emerald-100/90',
        badgeClass: 'bg-emerald-600 text-white',
        dotColor: '#16A34A',
      };
    case 'permohonan':
      return {
        label: 'Permohonan',
        shortLabel: 'Permohonan',
        containerClass:
          'bg-amber-50/95 border-amber-300 text-amber-950 hover:bg-amber-100/90',
        badgeClass: 'bg-amber-600 text-white',
        dotColor: '#D97706',
      };
    case 'rencana':
      return {
        label: 'Rencana',
        shortLabel: 'Rencana',
        containerClass:
          'bg-blue-50/95 border-blue-300 text-blue-950 hover:bg-blue-100/90',
        badgeClass: 'bg-blue-600 text-white',
        dotColor: '#2563EB',
      };
    case 'pindah':
      return {
        label: 'Pindah Tempat',
        shortLabel: 'Pindah',
        containerClass:
          'bg-slate-100 border-slate-300 text-slate-500 line-through opacity-80 hover:opacity-100',
        badgeClass: 'bg-slate-500 text-white',
        dotColor: '#64748B',
      };
    case 'dibatalkan':
    default:
      return {
        label: 'Dibatalkan',
        shortLabel: 'Batal',
        containerClass:
          'bg-slate-100 border-slate-300 text-slate-500 line-through opacity-75 hover:opacity-100',
        badgeClass: 'bg-slate-400 text-white',
        dotColor: '#94A3B8',
      };
  }
}

function findMatchingSiswa(
  record: { nama_siswa: string; nipd?: string },
  siswaList: Siswa[]
): Siswa | undefined {
  return siswaList.find((s) => matchesStudentIdentity(s, record));
}

function findMatchingDudi(namaDudi: string, dudiList: Dudi[]): Dudi | undefined {
  const key = normalizeText(namaDudi);
  if (!key) return undefined;
  return dudiList.find((d) => normalizeText(d.nama_dudi) === key);
}

/**
 * Bootstrap PlotingRecord[] from existing Surat + Lampiran data when no ploting data exists yet.
 * Deduplicates Permohonan + Pengantar pairs for the same student/DUDI/wave so Pengantar supersedes Permohonan cleanly.
 */
export function deriveInitialPlotingFromDatabase(params: {
  siswaList: Siswa[];
  dudiList: Dudi[];
  suratList: SuratRecord[];
  lampiranList: LampiranRecord[];
}): PlotingRecord[] {
  const { siswaList, dudiList, suratList, lampiranList } = params;
  const now = Date.now();
  const byKey = new Map<string, PlotingRecord>();

  // Identify DUDI + Gelombang waves that already have a Pengantar stage
  const pengantarWaveKeys = new Set<string>();
  suratList.forEach((s) => {
    if (inferSuratStage(s) === 'pengantar') {
      pengantarWaveKeys.add(`${normalizeText(s.dudi)}|${normalizeText(s.gel_pkl)}`);
    }
  });
  lampiranList.forEach((l) => {
    if (l.jenis_surat === 'pengantar') {
      pengantarWaveKeys.add(`${normalizeText(l.dudi)}|${normalizeText(l.gel_pkl)}`);
    }
  });

  lampiranList.forEach((l) => {
    if (!l.dudi || !l.tanggal_awal_pkl || !l.tanggal_akhir_pkl) return;
    const matchedSiswa = findMatchingSiswa(l, siswaList);
    const matchedDudi = findMatchingDudi(l.dudi, dudiList);
    const matchedSurat =
      suratList.find((s) => s.id === l.surat_id) ||
      suratList.find(
        (s) =>
          normalizeText(s.dudi) === normalizeText(l.dudi) &&
          normalizeText(s.gel_pkl) === normalizeText(l.gel_pkl)
      );

    let status: PlotingStatus = 'pengantar';
    if (l.jenis_surat === 'permohonan') {
      const dudiGelKey = `${normalizeText(l.dudi)}|${normalizeText(l.gel_pkl)}`;
      status = pengantarWaveKeys.has(dudiGelKey) ? 'pindah' : 'permohonan';
    } else if (l.jenis_surat === 'pengantar') {
      status = 'pengantar';
    } else if (matchedSurat) {
      status = inferSuratStage(matchedSurat) === 'permohonan' ? 'permohonan' : 'pengantar';
    }

    const studentKey = normalizeText(l.nipd) || normalizeText(l.nama_siswa);
    const dedupeKey = `${studentKey}|${normalizeText(l.dudi)}|${normalizeIndoDateKey(
      l.tanggal_awal_pkl
    )}|${normalizeIndoDateKey(l.tanggal_akhir_pkl)}`;

    const existing = byKey.get(dedupeKey);
    const candidate: PlotingRecord = {
      id: generateUid('plot'),
      no: 1,
      siswa_id: matchedSiswa?.id,
      nama_siswa: l.nama_siswa || matchedSiswa?.nama_siswa || '',
      nipd: l.nipd || matchedSiswa?.nipd || '',
      rombel: l.rombel || matchedSiswa?.rombel || '',
      jurusan: l.jurusan || matchedSiswa?.jurusan || '',
      dudi: l.dudi,
      kota_dudi: l.kota_dudi || matchedDudi?.kota_dudi || '',
      cq_jabatan: matchedSurat?.cq_jabatan || matchedDudi?.cq_jabatan || 'HRD Manager',
      program_keahlian: matchedSurat?.program_keahlian || l.jurusan || '',
      tanggal_awal_pkl: l.tanggal_awal_pkl,
      tanggal_akhir_pkl: l.tanggal_akhir_pkl,
      periode_pkl:
        l.periode_pkl || estimatePeriodeFromDates(l.tanggal_awal_pkl, l.tanggal_akhir_pkl) || '',
      gel_pkl: l.gel_pkl || 'Gel 1',
      status,
      surat_id: matchedSurat?.id || l.surat_id,
      updated_at: now,
    };

    if (!existing) {
      byKey.set(dedupeKey, candidate);
    } else if (
      (l.jenis_surat === 'pengantar' || status === 'pengantar') &&
      existing.status !== 'pengantar'
    ) {
      byKey.set(dedupeKey, {
        ...existing,
        ...candidate,
        id: existing.id,
        status: 'pengantar',
      });
    }
  });

  // Remove stale 'pindah' duplicates if the student already has an active 'pengantar' in the exact same wave
  const activeStudentDudiKeys = new Set<string>();
  byKey.forEach((p) => {
    if (isPlotingActiveStatus(p.status)) {
      const sk = normalizeText(p.nipd) || normalizeText(p.nama_siswa);
      activeStudentDudiKeys.add(`${sk}|${normalizeText(p.dudi)}`);
    }
  });

  const filtered = Array.from(byKey.values()).filter((p) => {
    if (p.status === 'pindah') {
      const sk = normalizeText(p.nipd) || normalizeText(p.nama_siswa);
      if (activeStudentDudiKeys.has(`${sk}|${normalizeText(p.dudi)}`)) {
        return false;
      }
    }
    return true;
  });

  return renumberSequential(filtered);
}

/**
 * Two-way sync (Surat -> Ploting):
 * Whenever a Surat + Lampiran batch is created or updated, synchronize corresponding PlotingRecord items.
 */
export function syncPlotingFromSuratBatch(params: {
  currentPloting: PlotingRecord[];
  suratRecord: SuratRecord;
  lampiranRecords: LampiranRecord[];
  siswaList: Siswa[];
  dudiList: Dudi[];
  oldSurat?: SuratRecord | null;
}): PlotingRecord[] {
  const { currentPloting, suratRecord, lampiranRecords, siswaList, dudiList, oldSurat } = params;
  const stage = inferSuratStage(suratRecord);
  if (stage === 'penarikan') return currentPloting;
  const targetStatus: PlotingStatus = stage === 'permohonan' ? 'permohonan' : 'pengantar';
  const matchedDudi = findMatchingDudi(suratRecord.dudi, dudiList);
  const now = Date.now();

  let next = [...currentPloting];

  // If editing an existing Surat, remove stale Ploting entries exclusively bound to oldSurat.id
  // that are no longer in the updated lampiranRecords
  if (oldSurat) {
    next = next.filter((p) => {
      if (p.surat_id !== oldSurat.id) return true;
      return lampiranRecords.some((l) => matchesStudentIdentity(l, p));
    });
  }

  // If publishing Surat Pengantar, any earlier 'permohonan' ploting for same DUDI + Gelombang
  // for students NOT included in this Pengantar should be marked 'pindah' so they can be re-plotted freely
  if (targetStatus === 'pengantar') {
    const normDudi = normalizeText(suratRecord.dudi);
    const targetGels = new Set<string>();
    if (Array.isArray(suratRecord.rincian_kelompok) && suratRecord.rincian_kelompok.length > 0) {
      suratRecord.rincian_kelompok.forEach((rk) => {
        const g = normalizeText(rk.gel_pkl);
        if (g) targetGels.add(g);
      });
    } else {
      const g = normalizeText(suratRecord.gel_pkl);
      if (g) targetGels.add(g);
    }

    next = next.map((p) => {
      if (
        p.status === 'permohonan' &&
        normalizeText(p.dudi) === normDudi &&
        (targetGels.size === 0 || targetGels.has(normalizeText(p.gel_pkl))) &&
        !lampiranRecords.some((l) => matchesStudentIdentity(l, p))
      ) {
        return {
          ...p,
          status: 'pindah' as PlotingStatus,
          catatan: p.catatan || 'Tidak berlanjut saat penerbitan Surat Pengantar',
          updated_at: now,
        };
      }
      return p;
    });
  }

  lampiranRecords.forEach((lamp) => {
    const matchedSiswa = findMatchingSiswa(lamp, siswaList);
    const normDudi = normalizeText(lamp.dudi || suratRecord.dudi);
    const normGel = normalizeText(lamp.gel_pkl || suratRecord.gel_pkl);
    const startKey = normalizeIndoDateKey(lamp.tanggal_awal_pkl || suratRecord.tanggal_awal_pkl);
    const endKey = normalizeIndoDateKey(lamp.tanggal_akhir_pkl || suratRecord.tanggal_akhir_pkl);

    const matchedSubGroup = Array.isArray(suratRecord.rincian_kelompok)
      ? suratRecord.rincian_kelompok.find(
          (rk) =>
            normalizeText(rk.gel_pkl) === normGel &&
            normalizeIndoDateKey(rk.tanggal_awal_pkl) === startKey &&
            normalizeIndoDateKey(rk.tanggal_akhir_pkl) === endKey
        )
      : undefined;

    // Find best existing PlotingRecord to update
    let targetIdx = next.findIndex(
      (p) =>
        (p.surat_id === suratRecord.id || (oldSurat && p.surat_id === oldSurat.id)) &&
        matchesStudentIdentity(lamp, p)
    );

    if (targetIdx === -1) {
      targetIdx = next.findIndex(
        (p) =>
          isPlotingActiveStatus(p.status) &&
          matchesStudentIdentity(lamp, p) &&
          normalizeText(p.dudi) === normDudi &&
          ((normalizeIndoDateKey(p.tanggal_awal_pkl) === startKey &&
            normalizeIndoDateKey(p.tanggal_akhir_pkl) === endKey) ||
            (normGel && normalizeText(p.gel_pkl) === normGel) ||
            p.status === 'rencana' ||
            p.status === 'permohonan')
      );
    }

    const updatedFields: Omit<PlotingRecord, 'id' | 'no'> = {
      siswa_id: matchedSiswa?.id,
      nama_siswa: lamp.nama_siswa || matchedSiswa?.nama_siswa || '',
      nipd: lamp.nipd || matchedSiswa?.nipd || '',
      rombel: lamp.rombel || matchedSiswa?.rombel || '',
      jurusan: lamp.jurusan || matchedSiswa?.jurusan || '',
      dudi: lamp.dudi || suratRecord.dudi,
      kota_dudi: lamp.kota_dudi || suratRecord.kota_dudi || matchedDudi?.kota_dudi || '',
      cq_jabatan: suratRecord.cq_jabatan || matchedDudi?.cq_jabatan || 'HRD Manager',
      program_keahlian:
        matchedSubGroup?.program_keahlian || suratRecord.program_keahlian || lamp.jurusan || '',
      tanggal_awal_pkl: lamp.tanggal_awal_pkl || suratRecord.tanggal_awal_pkl,
      tanggal_akhir_pkl: lamp.tanggal_akhir_pkl || suratRecord.tanggal_akhir_pkl,
      periode_pkl:
        lamp.periode_pkl ||
        matchedSubGroup?.periode_pkl ||
        suratRecord.periode_pkl ||
        estimatePeriodeFromDates(
          lamp.tanggal_awal_pkl || suratRecord.tanggal_awal_pkl,
          lamp.tanggal_akhir_pkl || suratRecord.tanggal_akhir_pkl
        ) ||
        '',
      gel_pkl: lamp.gel_pkl || suratRecord.gel_pkl || 'Gel 1',
      status: targetStatus,
      surat_id: suratRecord.id,
      updated_at: now,
    };

    if (targetIdx >= 0) {
      const existing = next[targetIdx];
      // Do not downgrade an active Pengantar back to Permohonan unless explicitly editing that same Surat
      const finalStatus: PlotingStatus =
        existing.status === 'pengantar' &&
        targetStatus === 'permohonan' &&
        existing.surat_id !== suratRecord.id
          ? 'pengantar'
          : targetStatus;

      next[targetIdx] = {
        ...existing,
        ...updatedFields,
        status: finalStatus,
      };
    } else {
      next.push({
        id: generateUid('plot'),
        no: next.length + 1,
        ...updatedFields,
      });
    }
  });

  return renumberSequential(next);
}

/**
 * Assign sequential 1..N lanes to a student's PlotingRecords within a given year
 * so overlapping or multiple placements stack cleanly without colliding visually.
 */
export function assignPlotingLanesForYear(
  items: Array<{ record: PlotingRecord; span: PlotingMonthSpan }>
): Array<{ record: PlotingRecord; span: PlotingMonthSpan; lane: number }> {
  const sorted = [...items].sort((a, b) => {
    if (a.span.startMonthIdx !== b.span.startMonthIdx) {
      return a.span.startMonthIdx - b.span.startMonthIdx;
    }
    return b.span.endMonthIdx - a.span.endMonthIdx;
  });

  const laneEndMonths: number[] = [];
  return sorted.map((item) => {
    let assignedLane = laneEndMonths.findIndex((endIdx) => endIdx < item.span.startMonthIdx);
    if (assignedLane === -1) {
      assignedLane = laneEndMonths.length;
      laneEndMonths.push(item.span.endMonthIdx);
    } else {
      laneEndMonths[assignedLane] = item.span.endMonthIdx;
    }
    return { ...item, lane: assignedLane };
  });
}

function formatDateObjToIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Shift a placement's start and end dates to a target (year, monthIdx)
 * while preserving the exact inclusive month duration.
 */
export function shiftPlotingDatesToMonth(
  startIndo: string,
  endIndo: string,
  targetYear: number,
  targetMonthIdx: number
): { tanggalAwal: string; tanggalAkhir: string; periodePkl: string } | null {
  const sRaw = parseIndoDate(startIndo);
  const eRaw = parseIndoDate(endIndo);
  if (!sRaw || !eRaw) return null;

  const s = sRaw <= eRaw ? sRaw : eRaw;
  const e = sRaw <= eRaw ? eRaw : sRaw;

  const lastDayOfOrigEndMonth = new Date(e.getFullYear(), e.getMonth() + 1, 0).getDate();
  const isMonthBoundaryAligned = s.getDate() <= 5 && e.getDate() >= lastDayOfOrigEndMonth - 3;

  let durationMonths =
    (e.getFullYear() - s.getFullYear()) * 12 + (e.getMonth() - s.getMonth()) + 1;
  if (durationMonths > 1 && e.getDate() <= s.getDate()) {
    durationMonths -= 1;
  }
  durationMonths = Math.max(1, durationMonths);

  let newStart: Date;
  let newEnd: Date;

  if (isMonthBoundaryAligned) {
    newStart = new Date(targetYear, targetMonthIdx, 1);
    newEnd = new Date(targetYear, targetMonthIdx + durationMonths, 0);
  } else {
    const startMaxDay = new Date(targetYear, targetMonthIdx + 1, 0).getDate();
    newStart = new Date(targetYear, targetMonthIdx, Math.min(s.getDate(), startMaxDay));

    const monthDiff = (e.getFullYear() - s.getFullYear()) * 12 + (e.getMonth() - s.getMonth());
    const rawEndMonthDate = new Date(targetYear, targetMonthIdx + monthDiff, 1);
    const endMaxDay = new Date(
      rawEndMonthDate.getFullYear(),
      rawEndMonthDate.getMonth() + 1,
      0
    ).getDate();
    newEnd = new Date(
      rawEndMonthDate.getFullYear(),
      rawEndMonthDate.getMonth(),
      Math.min(e.getDate(), endMaxDay)
    );
  }

  const tanggalAwal = isoDateToIndo(formatDateObjToIso(newStart));
  const tanggalAkhir = isoDateToIndo(formatDateObjToIso(newEnd));
  const periodePkl =
    estimatePeriodeFromDates(tanggalAwal, tanggalAkhir) ||
    `Periode ${durationMonths} bulan`;

  return { tanggalAwal, tanggalAkhir, periodePkl };
}

/**
 * Recompute chronological Gelombang ("Gel 1", "Gel 2", ...) for placements of a given DUDI.
 * Always updates `targetRecordId` if its label is standard/empty, and keeps planning ('rencana')
 * items in chronological order while respecting custom manual labels (e.g., "Khusus").
 */
export function recalculateChronologicalGelombangForDudi(params: {
  plotingList: PlotingRecord[];
  suratList?: SuratRecord[];
  dudi: string;
  targetRecordIds?: Set<string>;
  updatedAt?: number;
}): PlotingRecord[] {
  const { plotingList, suratList = [], dudi, targetRecordIds, updatedAt } = params;
  const dudiKey = normalizeText(dudi);
  if (!dudiKey) return plotingList;

  const monthKeys = new Set<number>();
  plotingList.forEach((p) => {
    if (!isPlotingActiveStatus(p.status)) return;
    if (normalizeText(p.dudi) !== dudiKey) return;
    const mk = getMonthKey(p.tanggal_awal_pkl);
    if (mk !== null) monthKeys.add(mk);
  });
  suratList.forEach((s) => {
    if (normalizeText(s.dudi) !== dudiKey) return;
    const mk = getMonthKey(s.tanggal_awal_pkl);
    if (mk !== null) monthKeys.add(mk);
  });

  const sortedMonthKeys = Array.from(monthKeys).sort((a, b) => a - b);
  if (sortedMonthKeys.length === 0) return plotingList;

  return plotingList.map((p) => {
    if (normalizeText(p.dudi) !== dudiKey) return p;
    if (!isPlotingActiveStatus(p.status)) return p;
    if (!isStandardGelombangLabel(p.gel_pkl)) return p;

    const isTarget = Boolean(targetRecordIds?.has(p.id));
    if (!isTarget && p.status !== 'rencana' && (p.gel_pkl || '').trim()) {
      return p;
    }

    const mk = getMonthKey(p.tanggal_awal_pkl);
    const nextGel =
      mk !== null
        ? `Gel ${Math.max(1, sortedMonthKeys.indexOf(mk) + 1)}`
        : computeChronologicalGelombang({
            dudi: p.dudi,
            tanggalAwal: p.tanggal_awal_pkl,
            plotingList,
            suratList,
          });

    if (p.gel_pkl === nextGel) return p;
    return {
      ...p,
      gel_pkl: nextGel,
      updated_at: updatedAt ?? p.updated_at,
    };
  });
}
