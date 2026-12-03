import {
  CqJabatanItem,
  Dudi,
  PlotingRecord,
  PlotingStatus,
  ProgramKeahlianItem,
  Siswa,
} from '../types';
import { canonicalizeDudiName, matchDudiWithMaster } from './dudiMatching';
import {
  normalizeIndoDateKey,
  normalizeText,
  renumberSequential,
  sortDudiAlphabetical,
} from './formatters';
import {
  matchesCanonicalStudentIdentity,
  normalizeStudentNipd,
  pickAndEnrichPrimarySiswa,
} from './studentDeduplication';

function matchesSameSiswa(
  a: Pick<Siswa, 'nama_siswa' | 'nipd' | 'rombel'>,
  b: Pick<Siswa, 'nama_siswa' | 'nipd' | 'rombel'>
): boolean {
  return matchesCanonicalStudentIdentity(a, b);
}

/**
 * Merge or deduplicate Siswa arrays across manual & Excel sources without creating duplicates,
 * enriching blank fields on existing records while preserving existing IDs.
 */
export function mergeSiswaLists(
  existing: Siswa[],
  incoming: Siswa[],
  mode: 'merge' | 'replace',
  editor?: string,
  timestamp?: number
): Siswa[] {
  const nowTs = timestamp || Date.now();
  const base: Siswa[] = [];

  const upsertIntoBase = (inc: Siswa, markUpdated: boolean) => {
    if (!inc.nama_siswa?.trim()) return;
    const hitIdx = base.findIndex((curr) => matchesSameSiswa(curr, inc));
    if (hitIdx >= 0) {
      const curr = base[hitIdx];
      const merged = pickAndEnrichPrimarySiswa([curr, inc]);
      base[hitIdx] = {
        ...merged,
        id: curr.id,
        updatedBy: markUpdated ? editor || curr.updatedBy || inc.updatedBy : curr.updatedBy,
        updatedAt: markUpdated ? nowTs : curr.updatedAt || nowTs,
      };
    } else {
      base.push({
        ...inc,
        nama_siswa: inc.nama_siswa.trim(),
        updatedBy: inc.updatedBy || editor,
        updatedAt: inc.updatedAt || nowTs,
      });
    }
  };

  if (mode === 'merge') {
    existing.forEach((s) => upsertIntoBase({ ...s }, false));
  }
  incoming.forEach((inc) => upsertIntoBase(inc, true));

  return renumberSequential(base);
}

/**
 * Merge or deduplicate DUDI arrays using exact/canonical company matching,
 * enrich missing kota/CQ fields, and always return A-Z sorted with sequential No 1..N.
 */
export function mergeDudiLists(
  existing: Dudi[],
  incoming: Dudi[],
  mode: 'merge' | 'replace',
  editor?: string,
  timestamp?: number
): Dudi[] {
  const nowTs = timestamp || Date.now();
  const base: Dudi[] = mode === 'replace' ? [] : existing.map((d) => ({ ...d }));

  incoming.forEach((inc) => {
    const cleanName = (inc.nama_dudi || '').trim();
    if (!cleanName) return;

    const normInc = normalizeText(cleanName);
    const canonInc = canonicalizeDudiName(cleanName);

    const hitIdx = base.findIndex((curr) => {
      const normCurr = normalizeText(curr.nama_dudi);
      if (normCurr === normInc) return true;
      const canonCurr = canonicalizeDudiName(curr.nama_dudi);
      return Boolean(canonCurr && canonInc && canonCurr === canonInc);
    });

    if (hitIdx >= 0) {
      const curr = base[hitIdx];
      const incKota = (inc.kota_dudi || '').trim().toUpperCase();
      const incCq = (inc.cq_jabatan || '').trim();
      const currCq = (curr.cq_jabatan || '').trim();
      const shouldReplaceDefaultCq =
        !currCq || (normalizeText(currCq) === 'hrd manager' && incCq && normalizeText(incCq) !== 'hrd manager');

      base[hitIdx] = {
        ...curr,
        id_dudi: curr.id_dudi?.trim() || inc.id_dudi?.trim() || curr.id_dudi,
        kota_dudi: curr.kota_dudi?.trim() || incKota,
        cq_jabatan: shouldReplaceDefaultCq ? incCq || currCq || 'HRD Manager' : currCq,
        updatedBy: editor || curr.updatedBy || inc.updatedBy,
        updatedAt: nowTs,
      };
    } else {
      const nextIdx = base.length + 1;
      base.push({
        ...inc,
        id_dudi: inc.id_dudi?.trim() || `DUDI-${String(nextIdx).padStart(3, '0')}`,
        nama_dudi: cleanName,
        kota_dudi: (inc.kota_dudi || '').trim().toUpperCase(),
        cq_jabatan: (inc.cq_jabatan || '').trim() || 'HRD Manager',
        updatedBy: inc.updatedBy || editor,
        updatedAt: inc.updatedAt || nowTs,
      });
    }
  });

  return sortDudiAlphabetical(base);
}

/**
 * Ensure a DUDI name used in Surat/Ploting is registered in Master DUDI (sorted A-Z) if not already present.
 */
export function ensureMasterDudiEntry(params: {
  dudiList: Dudi[];
  namaDudi: string;
  kotaDudi?: string;
  cqJabatan?: string;
  editor?: string;
  timestamp?: number;
}): { nextDudiList: Dudi[]; added: boolean; canonicalName: string } {
  const { dudiList, namaDudi, kotaDudi = '', cqJabatan = 'HRD Manager', editor, timestamp } = params;
  const cleanName = (namaDudi || '').trim();
  if (!cleanName) {
    return { nextDudiList: sortDudiAlphabetical(dudiList), added: false, canonicalName: '' };
  }

  const matchRes = matchDudiWithMaster(cleanName, dudiList);
  if (matchRes.dudi && (matchRes.matchType === 'exact' || matchRes.matchType === 'normalized')) {
    return {
      nextDudiList: sortDudiAlphabetical(dudiList),
      added: false,
      canonicalName: matchRes.dudi.nama_dudi,
    };
  }

  const nowTs = timestamp || Date.now();
  const nextNo = dudiList.length + 1;
  const newDudi: Dudi = {
    id: `dudi_${nowTs}_${Math.random().toString(36).slice(2, 7)}`,
    no: nextNo,
    id_dudi: `DUDI-${String(nextNo).padStart(3, '0')}`,
    nama_dudi: cleanName,
    kota_dudi: kotaDudi.trim().toUpperCase(),
    cq_jabatan: cqJabatan.trim() || 'HRD Manager',
    updatedBy: editor,
    updatedAt: nowTs,
  };

  return {
    nextDudiList: sortDudiAlphabetical([...dudiList, newDudi]),
    added: true,
    canonicalName: cleanName,
  };
}

export function mergeCqLists(
  existing: CqJabatanItem[],
  incoming: CqJabatanItem[],
  mode: 'merge' | 'replace',
  editor?: string,
  timestamp?: number
): CqJabatanItem[] {
  const nowTs = timestamp || Date.now();
  const base: CqJabatanItem[] = mode === 'replace' ? [] : existing.map((c) => ({ ...c }));
  const seen = new Set(base.map((c) => normalizeText(c.cq_jabatan)));

  incoming.forEach((inc) => {
    const val = (inc.cq_jabatan || '').trim();
    const key = normalizeText(val);
    if (!key || seen.has(key)) return;
    seen.add(key);
    base.push({
      ...inc,
      cq_jabatan: val,
      updatedBy: inc.updatedBy || editor,
      updatedAt: inc.updatedAt || nowTs,
    });
  });

  return renumberSequential(base);
}

export function mergeProgramKeahlianLists(
  existing: ProgramKeahlianItem[],
  incoming: ProgramKeahlianItem[],
  mode: 'merge' | 'replace',
  editor?: string,
  timestamp?: number
): ProgramKeahlianItem[] {
  const nowTs = timestamp || Date.now();
  const base: ProgramKeahlianItem[] = mode === 'replace' ? [] : existing.map((p) => ({ ...p }));
  const seen = new Set(base.map((p) => normalizeText(p.program_keahlian)));

  incoming.forEach((inc) => {
    const val = (inc.program_keahlian || '').trim();
    const key = normalizeText(val);
    if (!key || seen.has(key)) return;
    seen.add(key);
    base.push({
      ...inc,
      program_keahlian: val,
      updatedBy: inc.updatedBy || editor,
      updatedAt: inc.updatedAt || nowTs,
    });
  });

  return renumberSequential(base);
}

const STATUS_RANK: Record<PlotingStatus, number> = {
  dibatalkan: 0,
  pindah: 1,
  rencana: 2,
  permohonan: 3,
  pengantar: 4,
};

function matchesSamePlotingPlacement(
  a: Pick<PlotingRecord, 'siswa_id' | 'nama_siswa' | 'nipd' | 'rombel' | 'dudi' | 'tanggal_awal_pkl' | 'tanggal_akhir_pkl'>,
  b: Pick<PlotingRecord, 'siswa_id' | 'nama_siswa' | 'nipd' | 'rombel' | 'dudi' | 'tanggal_awal_pkl' | 'tanggal_akhir_pkl'>
): boolean {
  const sameDudi =
    (canonicalizeDudiName(a.dudi) || normalizeText(a.dudi)) ===
    (canonicalizeDudiName(b.dudi) || normalizeText(b.dudi));
  if (!sameDudi) return false;
  if (
    normalizeIndoDateKey(a.tanggal_awal_pkl) !== normalizeIndoDateKey(b.tanggal_awal_pkl) ||
    normalizeIndoDateKey(a.tanggal_akhir_pkl) !== normalizeIndoDateKey(b.tanggal_akhir_pkl)
  ) {
    return false;
  }
  if (a.siswa_id && b.siswa_id && a.siswa_id === b.siswa_id) return true;
  return matchesCanonicalStudentIdentity(a, b);
}

/**
 * Merge PlotingRecord arrays across manual & Excel sources without duplicate placements,
 * linking siswa_id and canonicalizing DUDI names against Master Database.
 */
export function mergePlotingLists(params: {
  existing: PlotingRecord[];
  incoming: PlotingRecord[];
  mode: 'merge' | 'replace';
  dudiList: Dudi[];
  siswaList: Siswa[];
  editor?: string;
  timestamp?: number;
}): PlotingRecord[] {
  const { existing, incoming, mode, dudiList, siswaList, editor, timestamp } = params;
  const nowTs = timestamp || Date.now();
  const base: PlotingRecord[] = mode === 'replace' ? [] : existing.map((p) => ({ ...p }));

  incoming.forEach((inc) => {
    const matchedSiswa = siswaList.find(
      (s) =>
        (inc.siswa_id && s.id === inc.siswa_id) ||
        matchesSameSiswa(s, {
          nama_siswa: inc.nama_siswa,
          nipd: inc.nipd,
          rombel: inc.rombel,
        })
    );
    const dudiMatch = matchDudiWithMaster(inc.dudi, dudiList);
    const canonicalDudi =
      dudiMatch.dudi && (dudiMatch.matchType === 'exact' || dudiMatch.matchType === 'normalized')
        ? dudiMatch.dudi.nama_dudi
        : (inc.dudi || '').trim();

    const resolvedNipd = normalizeStudentNipd(matchedSiswa?.nipd)
      ? matchedSiswa!.nipd
      : inc.nipd || matchedSiswa?.nipd || '';

    const normalizedIncoming: PlotingRecord = {
      ...inc,
      siswa_id: matchedSiswa?.id || inc.siswa_id,
      nama_siswa: matchedSiswa?.nama_siswa || inc.nama_siswa.trim(),
      nipd: resolvedNipd,
      rombel: matchedSiswa?.rombel || inc.rombel || '',
      jurusan: matchedSiswa?.jurusan || inc.jurusan || '',
      dudi: canonicalDudi,
      kota_dudi: inc.kota_dudi || dudiMatch.dudi?.kota_dudi || '',
      cq_jabatan: inc.cq_jabatan || dudiMatch.dudi?.cq_jabatan || 'HRD Manager',
      updated_at: inc.updated_at || nowTs,
      updatedBy: inc.updatedBy || editor,
      updatedAt: inc.updatedAt || nowTs,
    };

    const hitIdx = base.findIndex((curr) => matchesSamePlotingPlacement(curr, normalizedIncoming));

    if (hitIdx >= 0) {
      const curr = base[hitIdx];
      const nextStatus =
        STATUS_RANK[normalizedIncoming.status] >= STATUS_RANK[curr.status]
          ? normalizedIncoming.status
          : curr.status;
      base[hitIdx] = {
        ...curr,
        siswa_id: normalizedIncoming.siswa_id || curr.siswa_id,
        nama_siswa: matchedSiswa?.nama_siswa || curr.nama_siswa || normalizedIncoming.nama_siswa,
        nipd: curr.nipd || normalizedIncoming.nipd,
        rombel: curr.rombel || normalizedIncoming.rombel,
        jurusan: curr.jurusan || normalizedIncoming.jurusan,
        dudi: canonicalDudi || curr.dudi,
        kota_dudi: curr.kota_dudi || normalizedIncoming.kota_dudi,
        cq_jabatan: curr.cq_jabatan || normalizedIncoming.cq_jabatan,
        program_keahlian: curr.program_keahlian || normalizedIncoming.program_keahlian,
        periode_pkl: curr.periode_pkl || normalizedIncoming.periode_pkl,
        gel_pkl: curr.gel_pkl || normalizedIncoming.gel_pkl,
        surat_id: curr.surat_id || normalizedIncoming.surat_id,
        catatan: normalizedIncoming.catatan || curr.catatan,
        status: nextStatus,
        updated_at: nowTs,
        updatedBy: editor || curr.updatedBy,
        updatedAt: nowTs,
      };
    } else {
      base.push(normalizedIncoming);
    }
  });

  return renumberSequential(base);
}
