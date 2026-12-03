import {
  LampiranRecord,
  PlotingRecord,
  PlotingStatus,
  Siswa,
} from '../types';
import { canonicalizeDudiName } from './dudiMatching';
import {
  normalizeIndoDateKey,
  normalizeText,
  renumberSequential,
} from './formatters';

export interface StudentIdentityLike {
  id?: string;
  siswa_id?: string;
  nama_siswa: string;
  nipd?: string;
  rombel?: string;
}

/**
 * Normalize student full name by lowering case, stripping punctuation
 * (dots, commas, apostrophes, hyphens, etc.), and collapsing extra whitespace.
 */
export function normalizeStudentName(name: string | undefined | null): string {
  return (name || '')
    .toLowerCase()
    .replace(/[.,'"`’“”\-_/()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalize NIPD by trimming, lowering case, and removing inner spaces.
 * Placeholder values like "-" or "0" become "".
 */
export function normalizeStudentNipd(nipd: string | undefined | null): string {
  const cleaned = (nipd || '').trim().toLowerCase().replace(/\s+/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '0') return '';
  return cleaned;
}

/**
 * Normalize class/rombel (e.g. "XI TKI 2", "XI-TKI 2", "XITKI2") into a compact key.
 */
export function normalizeStudentClass(rombel: string | undefined | null): string {
  return (rombel || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

export function areStudentClassesCompatible(
  rombelA: string | undefined | null,
  rombelB: string | undefined | null
): boolean {
  const clsA = normalizeStudentClass(rombelA);
  const clsB = normalizeStudentClass(rombelB);
  if (!clsA || !clsB) return true;
  return clsA === clsB;
}

/**
 * Smart identity comparison between two student-like records:
 * 1. If both have non-empty NIPD -> compare normalized NIPD.
 * 2. Otherwise -> compare punctuation-insensitive normalized full name AND compatible class.
 */
export function matchesCanonicalStudentIdentity(
  a: StudentIdentityLike,
  b: StudentIdentityLike
): boolean {
  const nipdA = normalizeStudentNipd(a.nipd);
  const nipdB = normalizeStudentNipd(b.nipd);
  if (nipdA && nipdB) {
    return nipdA === nipdB;
  }

  const nameA = normalizeStudentName(a.nama_siswa);
  const nameB = normalizeStudentName(b.nama_siswa);
  if (!nameA || !nameB || nameA !== nameB) return false;

  return areStudentClassesCompatible(a.rombel, b.rombel);
}

function scoreSiswaCompleteness(s: Siswa): number {
  let score = 0;
  if (normalizeStudentNipd(s.nipd)) score += 8;
  if ((s.rombel || '').trim()) score += 4;
  if ((s.jurusan || '').trim()) score += 2;
  if ((s.ttl || '').trim()) score += 2;
  if ((s.alamat || '').trim()) score += 2;
  // Prefer cleaner/longer display name (e.g. with proper capitalization)
  if ((s.nama_siswa || '').trim()) score += 1;
  return score;
}

export function pickAndEnrichPrimarySiswa(members: Siswa[]): Siswa {
  const sorted = [...members].sort((a, b) => {
    const diff = scoreSiswaCompleteness(b) - scoreSiswaCompleteness(a);
    if (diff !== 0) return diff;
    return (a.no || Number.MAX_SAFE_INTEGER) - (b.no || Number.MAX_SAFE_INTEGER);
  });

  const primary = { ...sorted[0] };
  for (let i = 1; i < sorted.length; i++) {
    const dup = sorted[i];
    if (!primary.nama_siswa?.trim() && dup.nama_siswa?.trim()) {
      primary.nama_siswa = dup.nama_siswa.trim();
    }
    if (!normalizeStudentNipd(primary.nipd) && normalizeStudentNipd(dup.nipd)) {
      primary.nipd = dup.nipd.trim();
    }
    if (!primary.ttl?.trim() && dup.ttl?.trim()) {
      primary.ttl = dup.ttl.trim();
    }
    if (!primary.alamat?.trim() && dup.alamat?.trim()) {
      primary.alamat = dup.alamat.trim();
    }
    if (!primary.jurusan?.trim() && dup.jurusan?.trim()) {
      primary.jurusan = dup.jurusan.trim();
    }
    if (!primary.rombel?.trim() && dup.rombel?.trim()) {
      primary.rombel = dup.rombel.trim();
    }
    if (!primary.jk && dup.jk) {
      primary.jk = dup.jk;
    }
  }
  return primary;
}

export interface ConsolidatedMatrixStudentGroup {
  rowKey: string;
  primarySiswa: Siswa;
  memberSiswaIds: string[];
  duplicateSiswaCount: number;
  allPlacements: PlotingRecord[];
  isOrphanGroup: boolean;
}

/**
 * Group Master Siswa + PlotingRecord into unique student rows so that:
 * - Duplicate Siswa rows in Master Siswa never render as separate lines
 * - Orphaned/unlinked PlotingRecords matching an existing student attach to that student's single row
 * - Duplicate orphaned PlotingRecords (same person without Master Siswa entry) also consolidate into 1 row
 * All distinct waves (Gelombang 1, Gelombang 2, etc.) stay intact on the unified row.
 */
export function consolidateStudentMatrixGroups(
  siswaList: Siswa[],
  plotingList: PlotingRecord[]
): ConsolidatedMatrixStudentGroup[] {
  interface InternalSiswaGroup {
    members: Siswa[];
    representative: Siswa;
  }

  const masterGroups: InternalSiswaGroup[] = [];

  siswaList.forEach((s) => {
    const hit = masterGroups.find((g) =>
      g.members.some((m) => matchesCanonicalStudentIdentity(m, s)) ||
      matchesCanonicalStudentIdentity(g.representative, s)
    );
    if (hit) {
      hit.members.push(s);
      hit.representative = pickAndEnrichPrimarySiswa(hit.members);
    } else {
      masterGroups.push({
        members: [s],
        representative: { ...s },
      });
    }
  });

  const matchedPlotingIds = new Set<string>();
  const result: ConsolidatedMatrixStudentGroup[] = [];

  masterGroups.forEach((group) => {
    const memberIds = group.members.map((m) => m.id);
    const memberIdSet = new Set(memberIds);

    const placements = plotingList.filter((p) => {
      const hitById = Boolean(p.siswa_id && memberIdSet.has(p.siswa_id));
      const hitByIdentity =
        matchesCanonicalStudentIdentity(group.representative, p) ||
        group.members.some((m) => matchesCanonicalStudentIdentity(m, p));
      if (hitById || hitByIdentity) {
        matchedPlotingIds.add(p.id);
        return true;
      }
      return false;
    });

    result.push({
      rowKey: group.representative.id,
      primarySiswa: group.representative,
      memberSiswaIds: memberIds,
      duplicateSiswaCount: group.members.length,
      allPlacements: placements,
      isOrphanGroup: false,
    });
  });

  // Group remaining orphaned PlotingRecords by canonical identity
  interface InternalOrphanGroup {
    records: PlotingRecord[];
    representative: StudentIdentityLike;
  }
  const orphanGroups: InternalOrphanGroup[] = [];

  plotingList.forEach((p) => {
    if (matchedPlotingIds.has(p.id)) return;
    const hit = orphanGroups.find(
      (g) =>
        g.records.some(
          (r) =>
            (p.siswa_id && r.siswa_id && p.siswa_id === r.siswa_id) ||
            matchesCanonicalStudentIdentity(r, p)
        ) || matchesCanonicalStudentIdentity(g.representative, p)
    );
    if (hit) {
      hit.records.push(p);
      hit.representative = {
        nama_siswa: hit.representative.nama_siswa || p.nama_siswa,
        nipd: normalizeStudentNipd(hit.representative.nipd) ? hit.representative.nipd : p.nipd,
        rombel: hit.representative.rombel || p.rombel,
      };
    } else {
      orphanGroups.push({
        records: [p],
        representative: {
          nama_siswa: p.nama_siswa,
          nipd: p.nipd,
          rombel: p.rombel,
        },
      });
    }
  });

  orphanGroups.forEach((group) => {
    const sample =
      group.records.find((r) => normalizeStudentNipd(r.nipd)) || group.records[0];
    const stableKey =
      normalizeStudentNipd(group.representative.nipd) ||
      `${normalizeStudentName(group.representative.nama_siswa)}_${normalizeStudentClass(
        group.representative.rombel
      )}` ||
      sample.id;

    result.push({
      rowKey: `extra_${stableKey}`,
      primarySiswa: {
        id: sample.siswa_id || `extra_${stableKey}`,
        no: sample.no,
        nama_siswa: sample.nama_siswa,
        nipd: group.representative.nipd || sample.nipd,
        ttl: '',
        alamat: '',
        jk: 'L',
        jurusan:
          group.records.find((r) => r.jurusan?.trim())?.jurusan || sample.jurusan,
        rombel:
          group.records.find((r) => r.rombel?.trim())?.rombel || sample.rombel,
      },
      memberSiswaIds: Array.from(
        new Set(group.records.map((r) => r.siswa_id).filter((id): id is string => Boolean(id)))
      ),
      duplicateSiswaCount: 1,
      allPlacements: group.records,
      isOrphanGroup: true,
    });
  });

  return result;
}

export interface DuplicateStudentGroupSummary {
  namaSiswa: string;
  nipd: string;
  rombel: string;
  masterRowCount: number;
  plotingCount: number;
  unlinkedPlotingCount: number;
  orphanSeparateKeyCount: number;
  exactDuplicatePlotingCount: number;
}

export interface DuplicateStudentAnalysis {
  hasIssues: boolean;
  duplicateMasterGroupCount: number;
  extraMasterRowCount: number;
  unlinkedPlotingCount: number;
  splitOrphanGroupCount: number;
  exactDuplicatePlotingCount: number;
  groups: DuplicateStudentGroupSummary[];
}

const STATUS_PRIORITY: Record<PlotingStatus, number> = {
  dibatalkan: 0,
  pindah: 1,
  rencana: 2,
  permohonan: 3,
  pengantar: 4,
};

function getExactPlacementSignature(p: PlotingRecord): string {
  const dudiKey = canonicalizeDudiName(p.dudi) || normalizeText(p.dudi);
  return `${dudiKey}|${normalizeIndoDateKey(p.tanggal_awal_pkl)}|${normalizeIndoDateKey(
    p.tanggal_akhir_pkl
  )}`;
}

/**
 * Inspect Master Siswa + Ploting PKL for any duplicate student entries,
 * unlinked/mismatched ploting records, split orphan rows, or exact duplicate ploting records.
 */
export function analyzeDuplicateStudents(
  siswaList: Siswa[],
  plotingList: PlotingRecord[]
): DuplicateStudentAnalysis {
  const consolidated = consolidateStudentMatrixGroups(siswaList, plotingList);
  const groups: DuplicateStudentGroupSummary[] = [];

  let duplicateMasterGroupCount = 0;
  let extraMasterRowCount = 0;
  let unlinkedPlotingCount = 0;
  let splitOrphanGroupCount = 0;
  let exactDuplicatePlotingCount = 0;

  consolidated.forEach((item) => {
    const primary = item.primarySiswa;
    const isDuplicateMaster = !item.isOrphanGroup && item.duplicateSiswaCount > 1;

    let groupUnlinkedCount = 0;
    if (!item.isOrphanGroup) {
      item.allPlacements.forEach((p) => {
        const needsRelink =
          p.siswa_id !== primary.id ||
          p.nama_siswa !== primary.nama_siswa ||
          (Boolean(primary.nipd) && normalizeStudentNipd(p.nipd) !== normalizeStudentNipd(primary.nipd));
        if (needsRelink) groupUnlinkedCount += 1;
      });
    }

    let orphanDistinctKeys = 0;
    if (item.isOrphanGroup && item.allPlacements.length > 1) {
      const distinctIds = new Set(
        item.allPlacements.map(
          (p) =>
            p.siswa_id ||
            `${normalizeStudentNipd(p.nipd)}|${normalizeText(p.nama_siswa)}|${normalizeText(
              p.rombel
            )}`
        )
      );
      if (distinctIds.size > 1) {
        orphanDistinctKeys = distinctIds.size;
      }
    }

    // Count exact duplicate placements (same student + same DUDI + same dates)
    const sigCounts = new Map<string, number>();
    item.allPlacements.forEach((p) => {
      const sig = getExactPlacementSignature(p);
      sigCounts.set(sig, (sigCounts.get(sig) || 0) + 1);
    });
    let groupExactDupCount = 0;
    sigCounts.forEach((count) => {
      if (count > 1) groupExactDupCount += count - 1;
    });

    if (isDuplicateMaster) {
      duplicateMasterGroupCount += 1;
      extraMasterRowCount += item.duplicateSiswaCount - 1;
    }
    unlinkedPlotingCount += groupUnlinkedCount;
    if (orphanDistinctKeys > 1) {
      splitOrphanGroupCount += 1;
    }
    exactDuplicatePlotingCount += groupExactDupCount;

    if (
      isDuplicateMaster ||
      groupUnlinkedCount > 0 ||
      orphanDistinctKeys > 1 ||
      groupExactDupCount > 0
    ) {
      groups.push({
        namaSiswa: primary.nama_siswa,
        nipd: primary.nipd,
        rombel: primary.rombel,
        masterRowCount: item.isOrphanGroup ? 0 : item.duplicateSiswaCount,
        plotingCount: item.allPlacements.length,
        unlinkedPlotingCount: groupUnlinkedCount,
        orphanSeparateKeyCount: orphanDistinctKeys,
        exactDuplicatePlotingCount: groupExactDupCount,
      });
    }
  });

  const hasIssues =
    duplicateMasterGroupCount > 0 ||
    unlinkedPlotingCount > 0 ||
    splitOrphanGroupCount > 0 ||
    exactDuplicatePlotingCount > 0;

  return {
    hasIssues,
    duplicateMasterGroupCount,
    extraMasterRowCount,
    unlinkedPlotingCount,
    splitOrphanGroupCount,
    exactDuplicatePlotingCount,
    groups,
  };
}

export interface DeduplicateStudentDatabaseResult {
  nextSiswa: Siswa[];
  nextPloting: PlotingRecord[];
  nextLampiran: LampiranRecord[];
  mergedMasterGroupCount: number;
  removedSiswaCount: number;
  relinkedPlotingCount: number;
  removedExactDuplicatePlotingCount: number;
  affectedStudentNames: string[];
}

/**
 * Permanently merge duplicate Master Siswa rows, re-link all PlotingRecord schedules
 * to the single canonical primary Siswa (preserving all distinct waves like Gel 1 + Gel 2),
 * remove exact duplicate identical placements, and enrich Lampiran metadata.
 */
export function deduplicateStudentDatabase(params: {
  siswaList: Siswa[];
  plotingList: PlotingRecord[];
  lampiranList: LampiranRecord[];
  editor?: string;
  timestamp?: number;
}): DeduplicateStudentDatabaseResult {
  const { siswaList, plotingList, lampiranList, editor, timestamp } = params;
  const nowTs = timestamp || Date.now();
  const consolidated = consolidateStudentMatrixGroups(siswaList, plotingList);

  const nextSiswaRaw: Siswa[] = [];
  const nextPlotingRaw: PlotingRecord[] = [];
  const oldSiswaIdToPrimary = new Map<string, Siswa>();
  const primaryByIdentity: Siswa[] = [];
  const affectedNamesSet = new Set<string>();

  let mergedMasterGroupCount = 0;
  let removedSiswaCount = 0;
  let relinkedPlotingCount = 0;
  let removedExactDuplicatePlotingCount = 0;

  consolidated.forEach((group) => {
    let canonicalId = group.primarySiswa.id;

    if (!group.isOrphanGroup) {
      const enrichedPrimary: Siswa = {
        ...group.primarySiswa,
        ...(group.duplicateSiswaCount > 1
          ? {
              updatedBy: editor || group.primarySiswa.updatedBy,
              updatedAt: nowTs,
            }
          : {}),
      };
      nextSiswaRaw.push(enrichedPrimary);
      primaryByIdentity.push(enrichedPrimary);
      group.memberSiswaIds.forEach((oldId) => {
        oldSiswaIdToPrimary.set(oldId, enrichedPrimary);
      });

      if (group.duplicateSiswaCount > 1) {
        mergedMasterGroupCount += 1;
        removedSiswaCount += group.duplicateSiswaCount - 1;
        affectedNamesSet.add(enrichedPrimary.nama_siswa);
      }
    } else {
      // Unify orphan group's canonical siswa_id so split orphan rows stay 1 row
      canonicalId =
        group.allPlacements.find((p) => p.siswa_id)?.siswa_id ||
        group.primarySiswa.id;
    }

    // Deduplicate exact identical placements (same DUDI + exact same dates) while preserving distinct waves!
    const placementBySig = new Map<string, PlotingRecord>();

    group.allPlacements.forEach((orig) => {
      const targetNama = group.primarySiswa.nama_siswa || orig.nama_siswa;
      const targetNipd = group.primarySiswa.nipd || orig.nipd;
      const targetRombel = group.primarySiswa.rombel || orig.rombel;
      const targetJurusan = group.primarySiswa.jurusan || orig.jurusan;

      const changedLink =
        orig.siswa_id !== canonicalId ||
        orig.nama_siswa !== targetNama ||
        orig.nipd !== targetNipd;

      if (changedLink) {
        relinkedPlotingCount += 1;
        affectedNamesSet.add(targetNama);
      }

      const normalizedRecord: PlotingRecord = {
        ...orig,
        siswa_id: canonicalId,
        nama_siswa: targetNama,
        nipd: targetNipd,
        rombel: targetRombel,
        jurusan: targetJurusan,
        ...(changedLink
          ? {
              updated_at: nowTs,
              updatedBy: editor || orig.updatedBy,
              updatedAt: nowTs,
            }
          : {}),
      };

      const sig = getExactPlacementSignature(normalizedRecord);
      const existing = placementBySig.get(sig);
      if (!existing) {
        placementBySig.set(sig, normalizedRecord);
      } else {
        removedExactDuplicatePlotingCount += 1;
        affectedNamesSet.add(targetNama);
        const keepIncomingStatus =
          STATUS_PRIORITY[normalizedRecord.status] > STATUS_PRIORITY[existing.status];
        placementBySig.set(sig, {
          ...existing,
          status: keepIncomingStatus ? normalizedRecord.status : existing.status,
          surat_id: existing.surat_id || normalizedRecord.surat_id,
          gel_pkl: existing.gel_pkl || normalizedRecord.gel_pkl,
          periode_pkl: existing.periode_pkl || normalizedRecord.periode_pkl,
          program_keahlian:
            existing.program_keahlian || normalizedRecord.program_keahlian,
          catatan: existing.catatan || normalizedRecord.catatan,
          updated_at: nowTs,
          updatedBy: editor || existing.updatedBy,
          updatedAt: nowTs,
        });
      }
    });

    placementBySig.forEach((rec) => nextPlotingRaw.push(rec));
  });

  // Preserve original relative order of plotingList when renumbering
  const origOrder = new Map<string, number>();
  plotingList.forEach((p, idx) => origOrder.set(p.id, idx));
  nextPlotingRaw.sort(
    (a, b) =>
      (origOrder.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
      (origOrder.get(b.id) ?? Number.MAX_SAFE_INTEGER)
  );

  // Enrich missing metadata on Lampiran records linked to merged students
  const nextLampiranRaw = lampiranList.map((l) => {
    const matchedPrimary =
      primaryByIdentity.find((s) => matchesCanonicalStudentIdentity(s, l)) ||
      oldSiswaIdToPrimary.get((l as { siswa_id?: string }).siswa_id || '');
    if (!matchedPrimary) return l;

    const needsUpdate =
      (!l.nipd?.trim() && Boolean(matchedPrimary.nipd?.trim())) ||
      (!l.ttl?.trim() && Boolean(matchedPrimary.ttl?.trim())) ||
      (!l.alamat?.trim() && Boolean(matchedPrimary.alamat?.trim())) ||
      (!l.rombel?.trim() && Boolean(matchedPrimary.rombel?.trim())) ||
      (!l.jurusan?.trim() && Boolean(matchedPrimary.jurusan?.trim()));

    if (!needsUpdate) return l;

    return {
      ...l,
      nipd: l.nipd?.trim() || matchedPrimary.nipd,
      ttl: l.ttl?.trim() || matchedPrimary.ttl,
      alamat: l.alamat?.trim() || matchedPrimary.alamat,
      rombel: l.rombel?.trim() || matchedPrimary.rombel,
      jurusan: l.jurusan?.trim() || matchedPrimary.jurusan,
      updatedBy: editor || l.updatedBy,
      updatedAt: nowTs,
    };
  });

  return {
    nextSiswa: renumberSequential(nextSiswaRaw),
    nextPloting: renumberSequential(nextPlotingRaw),
    nextLampiran: renumberSequential(nextLampiranRaw),
    mergedMasterGroupCount,
    removedSiswaCount,
    relinkedPlotingCount,
    removedExactDuplicatePlotingCount,
    affectedStudentNames: Array.from(affectedNamesSet),
  };
}
