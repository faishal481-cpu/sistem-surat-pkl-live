import { Dudi, JenisSurat, LampiranRecord, PlotingRecord, Siswa, SuratRecord } from '../types';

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
 * Convert Indonesian date string to numeric year-month index (year * 12 + monthIdx)
 * for chronological ordering across months/years.
 */
export function getMonthKey(dateStr: string | undefined | null): number | null {
  const parsed = parseIndoDate(dateStr || '');
  if (!parsed) return null;
  return parsed.getFullYear() * 12 + parsed.getMonth();
}

export function isStandardGelombangLabel(gel: string | undefined | null): boolean {
  const trimmed = (gel || '').trim();
  if (!trimmed) return true;
  return /^gel(?:ombang)?\s*\d+$/i.test(trimmed);
}

/**
 * Compute automatic chronological Gelombang label ("Gel 1", "Gel 2", ...)
 * based on existing active placements/letters for the target DUDI (or global year if DUDI empty).
 */
export function computeChronologicalGelombang(params: {
  dudi?: string;
  tanggalAwal: string;
  plotingList?: PlotingRecord[];
  suratList?: SuratRecord[];
  excludePlotingIds?: Set<string>;
  excludeSuratIds?: Set<string>;
}): string {
  const {
    dudi,
    tanggalAwal,
    plotingList = [],
    suratList = [],
    excludePlotingIds,
    excludeSuratIds,
  } = params;

  const targetMonthKey = getMonthKey(tanggalAwal);
  if (targetMonthKey === null) return 'Gel 1';

  const targetDudiKey = normalizeText(dudi);
  const targetYear = Math.floor(targetMonthKey / 12);
  const monthKeys = new Set<number>([targetMonthKey]);

  plotingList.forEach((p) => {
    if (excludePlotingIds?.has(p.id)) return;
    if (p.status === 'pindah' || p.status === 'dibatalkan') return;
    if (targetDudiKey) {
      if (normalizeText(p.dudi) !== targetDudiKey) return;
    } else {
      const mk = getMonthKey(p.tanggal_awal_pkl);
      if (mk === null || Math.floor(mk / 12) !== targetYear) return;
    }
    const mk = getMonthKey(p.tanggal_awal_pkl);
    if (mk !== null) monthKeys.add(mk);
  });

  suratList.forEach((s) => {
    if (excludeSuratIds?.has(s.id)) return;
    if (targetDudiKey) {
      if (normalizeText(s.dudi) !== targetDudiKey) return;
    } else {
      const mk = getMonthKey(s.tanggal_awal_pkl);
      if (mk === null || Math.floor(mk / 12) !== targetYear) return;
    }
    const mk = getMonthKey(s.tanggal_awal_pkl);
    if (mk !== null) monthKeys.add(mk);
  });

  const sortedKeys = Array.from(monthKeys).sort((a, b) => a - b);
  const rank = sortedKeys.indexOf(targetMonthKey);
  return `Gel ${rank >= 0 ? rank + 1 : 1}`;
}

export const PERIODE_PKL_OPTIONS = [
  'Periode 1 (satu) bulan',
  'Periode 2 (dua) bulan',
  'Periode 3 (tiga) bulan',
  'Periode 4 (empat) bulan',
  'Periode 5 (lima) bulan',
  'Periode 6 (enam) bulan',
  'Periode 7 (tujuh) bulan',
  'Periode 8 (delapan) bulan',
] as const;

/**
 * Estimate periode PKL text from start and end Indonesian date strings
 * using inclusive month count across years with adjustment when end day <= start day
 * (e.g. 4 Jan - 30 Jun -> 6 bulan; 15 Jan - 15 Apr -> 3 bulan).
 */
export function estimatePeriodeFromDates(startIndo: string, endIndo: string): string {
  const start = parseIndoDate(startIndo);
  const end = parseIndoDate(endIndo);
  if (!start || !end) return '';
  if (end < start) return '';

  let months =
    (end.getFullYear() - start.getFullYear()) * 12 +
    (end.getMonth() - start.getMonth()) +
    1;

  if (months > 1 && end.getDate() <= start.getDate()) {
    months -= 1;
  }

  months = Math.max(1, months);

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

export const CQ_STANDARD_OPTIONS = [
  'PIMPINAN',
  'HRD Manager',
  'KEPALA',
  'DEKAN',
  'KETUA JURUSAN',
  'KETUA DEPARTEMEN',
] as const;

export const OFFICIAL_JURUSAN_OPTIONS = [
  'Teknik Kimia Industri',
  'Kimia Analisis',
  'APL',
  'PMHP',
  'APHP',
  'Teknik Perminyakan',
  'Teknik Pemboran',
] as const;

export type OfficialJurusan = (typeof OFFICIAL_JURUSAN_OPTIONS)[number];

/**
 * Map free-text student jurusan (e.g. "TEKNIK KIMIA INDUSTRI", "XI TKI 2", "KA")
 * to its canonical official label when applicable.
 */
export function mapStudentJurusanToOfficial(raw: string | undefined | null): OfficialJurusan | null {
  const norm = (raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!norm) return null;

  if (norm.includes('kimia industri') || /\btki\b/.test(norm)) {
    return 'Teknik Kimia Industri';
  }
  if (norm.includes('kimia analisis') || /\bka\b/.test(norm)) {
    return 'Kimia Analisis';
  }
  if (norm.includes('analisis pengujian') || norm.includes('pengujian laboratorium') || /\bapl\b/.test(norm)) {
    return 'APL';
  }
  if (norm.includes('pmhp') || norm.includes('pengolahan hasil perikanan') || norm.includes('mutu hasil perikanan')) {
    return 'PMHP';
  }
  if (norm.includes('aphp') || norm.includes('agribisnis pengolahan hasil pertanian') || norm.includes('pengolahan hasil pertanian')) {
    return 'APHP';
  }
  if (norm.includes('perminyakan') || /\btp\b/.test(norm)) {
    return 'Teknik Perminyakan';
  }
  if (norm.includes('pemboran')) {
    return 'Teknik Pemboran';
  }
  return null;
}

/**
 * Detect unique official majors from a list of students, ordered consistently with OFFICIAL_JURUSAN_OPTIONS.
 */
export function detectOfficialJurusansFromStudents(students: Array<{ jurusan?: string; rombel?: string }>): OfficialJurusan[] {
  const found = new Set<OfficialJurusan>();
  students.forEach((s) => {
    const mapped =
      mapStudentJurusanToOfficial(s.jurusan) || mapStudentJurusanToOfficial(s.rombel);
    if (mapped) found.add(mapped);
  });
  return OFFICIAL_JURUSAN_OPTIONS.filter((opt) => found.has(opt));
}

/**
 * Parse a saved program_keahlian string (e.g., "Teknik Kimia Industri, Kimia Analisis" or "TKI/KA/APL")
 * into checked OfficialJurusan items.
 */
export function parseProgramKeahlianSelections(raw: string | undefined | null): OfficialJurusan[] {
  if (!raw) return [];
  const parts = raw
    .split(/[,;/+&]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const found = new Set<OfficialJurusan>();
  parts.forEach((part) => {
    const mapped = mapStudentJurusanToOfficial(part);
    if (mapped) found.add(mapped);
  });
  if (found.size === 0) {
    const whole = mapStudentJurusanToOfficial(raw);
    if (whole) found.add(whole);
  }
  return OFFICIAL_JURUSAN_OPTIONS.filter((opt) => found.has(opt));
}

export function formatProgramKeahlianSelections(selected: OfficialJurusan[]): string {
  const ordered = OFFICIAL_JURUSAN_OPTIONS.filter((opt) => selected.includes(opt));
  return ordered.join(', ');
}

export function normalizeText(val: string | undefined | null): string {
  return (val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Case-insensitive Indonesian alphabetical comparison.
 */
export function compareIndoAlpha(
  a: string | undefined | null,
  b: string | undefined | null
): number {
  return (a || '').trim().localeCompare((b || '').trim(), 'id', { sensitivity: 'base' });
}

/**
 * Always keep Master DUDI list sorted A-Z by nama_dudi with sequential row numbers 1..N.
 */
export function sortDudiAlphabetical(list: Dudi[]): Dudi[] {
  return [...list]
    .sort((a, b) => compareIndoAlpha(a.nama_dudi, b.nama_dudi))
    .map((item, idx) => ({
      ...item,
      no: idx + 1,
    }));
}

export function buildDefaultPengantarNarasi(
  namaSekolah: string,
  tahunPkl: string
): string {
  const sekolah = (namaSekolah || '').trim() || 'SMK Negeri 3 Kota Madiun';
  const tahun = (tahunPkl || '').trim() || '2027';
  return `Berdasarkan surat persetujuan dan kesediaan instansi/perusahaan yang Bapak/Ibu pimpin untuk menerima siswa kami melaksanakan Praktik Kerja Lapangan (PKL), maka bersama ini kami menyampaikan pengantar bagi siswa ${sekolah} di bawah bimbingan instruktur dari Industri dan guru di sekolah untuk melaksanakan Praktik Kerja Lapangan (PKL) Tahun ${tahun} di`;
}

export type PengantarNarasiPresetKey = 'default' | 'surat_balasan' | 'balasan_email';

export function buildPengantarNarasiPreset(
  preset: PengantarNarasiPresetKey,
  params: {
    namaSekolah: string;
    tahunPkl: string;
    namaDudi?: string;
    nomorBalasan?: string;
    tanggalBalasan?: string;
  }
): string {
  const sekolah = (params.namaSekolah || '').trim() || 'SMK Negeri 3 Kota Madiun';
  const tahun = (params.tahunPkl || '').trim() || '2027';
  const dudi = (params.namaDudi || '').trim() || '[Nama DUDI]';
  const nomor = (params.nomorBalasan || '').trim() || '...';
  const tanggal = (params.tanggalBalasan || '').trim() || '...';

  if (preset === 'surat_balasan') {
    return `Menindaklanjuti surat balasan dari ${dudi} Nomor: ${nomor} tanggal ${tanggal}, perihal persetujuan tempat Praktik Kerja Lapangan (PKL), bersama ini kami menyerahkan/mengantarkan peserta didik ${sekolah} untuk melaksanakan PKL dengan rincian sebagai berikut:`;
  }
  if (preset === 'balasan_email') {
    return `Menindaklanjuti balasan email dari pihak ${dudi} tanggal ${tanggal}, perihal konfirmasi penerimaan peserta Praktik Kerja Lapangan (PKL), bersama ini kami menyerahkan/mengantarkan peserta didik ${sekolah} untuk melaksanakan PKL dengan rincian sebagai berikut:`;
  }
  return buildDefaultPengantarNarasi(sekolah, tahun);
}

export function resolvePengantarNarasiTemplate(params: {
  customTemplate?: string;
  namaSekolah: string;
  tahunPkl: string;
  namaDudi?: string;
}): string {
  const base = (params.customTemplate || '').trim()
    ? params.customTemplate!
    : buildDefaultPengantarNarasi(params.namaSekolah, params.tahunPkl);
  const dudi = (params.namaDudi || '').trim();
  if (dudi && /\[Nama DUDI\]/i.test(base)) {
    return base.replace(/\[Nama DUDI\]/gi, dudi);
  }
  return base;
}

export function formatCityDisplay(city: string | undefined | null): string {
  const trimmed = (city || '').trim();
  if (!trimmed) return '';
  if (trimmed === trimmed.toUpperCase()) {
    return trimmed
      .toLowerCase()
      .replace(/(^|\s|[.,/])([a-z])/g, (_, sep, ch) => `${sep}${ch.toUpperCase()}`);
  }
  return trimmed;
}

export function buildPenarikanDudiLocation(
  namaDudi: string,
  alamatDudi?: string,
  kotaDudi?: string
): string {
  const nama = (namaDudi || '').trim();
  const alamat = (alamatDudi || '').trim();
  const kota = formatCityDisplay(kotaDudi);

  const parts: string[] = [];
  if (nama) parts.push(nama);
  if (alamat) {
    parts.push(alamat);
    if (kota && !normalizeText(alamat).includes(normalizeText(kota))) {
      parts.push(kota);
    }
  } else if (kota) {
    parts.push(kota);
  }
  return parts.join(', ');
}

export function buildDefaultPenarikanNarasi(
  dudiLocation?: string,
  namaSekolah = 'SMK Negeri 3 Kota Madiun'
): string {
  const sekolah = (namaSekolah || '').trim() || 'SMK Negeri 3 Kota Madiun';
  const dudiLabel = (dudiLocation || '').trim() || '[Nama DUDI, Alamat/Kota]';
  return [
    'Dengan hormat,',
    `Sehubungan dengan telah berakhirnya kegiatan Praktik Kerja Lapangan (PKL) siswa ${sekolah} di ${dudiLabel}, maka dengan ini kami mohon ijin untuk menarik siswa kami.`,
    'Selanjutnya kami sampaikan penghargaan dan terima kasih atas kesempatan yang telah diberikan kepada siswa kami untuk praktik di perusahaan ini, sehingga Program Praktik Kerja Lapangan (PKL) dapat terlaksana sebagaimana mestinya. Apabila selama pelaksanaan praktik ada hal-hal yang kurang berkenan kami mohon maaf yang sebesar-besarnya, dan kami juga berharap semoga kerja sama yang telah terjalin dengan baik selama ini dapat terus berlangsung, sehingga untuk tahun-tahun yang akan datang, siswa-siswa kami dapat melaksanakan praktik di tempat ini.',
    'Atas perhatian dan kerja sama Bapak / Ibu / Saudara kami sampaikan terima kasih.',
  ].join('\n\n');
}

export function hasRealNomorSurat(nomor: string | undefined | null): boolean {
  const v = (nomor || '').trim();
  return Boolean(v && !v.includes('...'));
}

export function inferSuratStage(surat: SuratRecord): JenisSurat | 'keduanya' {
  if (
    surat.jenis_surat === 'permohonan' ||
    surat.jenis_surat === 'pengantar' ||
    surat.jenis_surat === 'penarikan'
  ) {
    return surat.jenis_surat;
  }
  const hasPen = hasRealNomorSurat(surat.nomor_surat_penarikan);
  const hasPerm = hasRealNomorSurat(surat.nomor_surat_permohonan);
  const hasPeng = hasRealNomorSurat(surat.nomor_surat_pengantar);
  if (hasPen && !hasPerm && !hasPeng) return 'penarikan';
  if (hasPerm && !hasPeng) return 'permohonan';
  if (hasPeng && !hasPerm) return 'pengantar';
  return 'keduanya';
}

export function getWaveKey(item: {
  dudi: string;
  gel_pkl: string;
  tanggal_awal_pkl: string;
  tanggal_akhir_pkl: string;
}): string {
  return `${normalizeText(item.dudi)}|${normalizeText(item.gel_pkl)}|${normalizeIndoDateKey(
    item.tanggal_awal_pkl
  )}|${normalizeIndoDateKey(item.tanggal_akhir_pkl)}`;
}

export function matchesSameWave(
  a: Pick<SuratRecord, 'dudi' | 'gel_pkl' | 'tanggal_awal_pkl' | 'tanggal_akhir_pkl'>,
  b: Pick<LampiranRecord, 'dudi' | 'gel_pkl' | 'tanggal_awal_pkl' | 'tanggal_akhir_pkl'>
): boolean {
  const targetDudi = normalizeText(a.dudi);
  if (!targetDudi) return false;
  const targetGel = normalizeText(a.gel_pkl);
  const targetStart = normalizeIndoDateKey(a.tanggal_awal_pkl);
  const targetEnd = normalizeIndoDateKey(a.tanggal_akhir_pkl);

  const sameDudi = normalizeText(b.dudi) === targetDudi;
  const sameGel = !targetGel || normalizeText(b.gel_pkl) === targetGel;
  const sameStart = !targetStart || normalizeIndoDateKey(b.tanggal_awal_pkl) === targetStart;
  const sameEnd = !targetEnd || normalizeIndoDateKey(b.tanggal_akhir_pkl) === targetEnd;
  return sameDudi && sameGel && sameStart && sameEnd;
}

/**
 * Filter LampiranRecord items belonging to a specific SuratRecord, keeping
 * Permohonan and Pengantar archives strictly separated while supporting legacy data.
 */
export function getLampiranForSuratRow(
  surat: Pick<
    SuratRecord,
    'dudi' | 'gel_pkl' | 'tanggal_awal_pkl' | 'tanggal_akhir_pkl' | 'jenis_surat'
  > & { id?: string },
  lampiranList: LampiranRecord[],
  explicitStage?: JenisSurat
): LampiranRecord[] {
  if (surat.id) {
    const directLinked = lampiranList.filter((l) => l.surat_id === surat.id);
    if (directLinked.length > 0) {
      return directLinked;
    }
  }

  const waveMatches = lampiranList.filter((l) => matchesSameWave(surat, l));
  if (waveMatches.length === 0) return [];

  const targetStage = explicitStage ?? surat.jenis_surat;
  if (targetStage === 'permohonan') {
    const onlyPerm = waveMatches.filter((l) => !l.surat_id && l.jenis_surat === 'permohonan');
    if (onlyPerm.length > 0) return onlyPerm;
    return waveMatches.filter((l) => !l.surat_id && !l.jenis_surat);
  }

  if (targetStage === 'pengantar') {
    const onlyPeng = waveMatches.filter((l) => !l.surat_id && l.jenis_surat === 'pengantar');
    if (onlyPeng.length > 0) return onlyPeng;
    return waveMatches.filter((l) => !l.surat_id && !l.jenis_surat);
  }

  // Legacy/combined surat row: prefer pengantar if present, else untagged legacy records
  const untagged = waveMatches.filter((l) => !l.jenis_surat);
  if (untagged.length > 0) return untagged;
  const peng = waveMatches.filter((l) => l.jenis_surat === 'pengantar');
  if (peng.length > 0) return peng;
  return waveMatches;
}

/**
 * Count matching participants in Database_Lampiran for a given Database_Surat row
 */
export function countMatchingLampiran(
  surat: Pick<
    SuratRecord,
    'dudi' | 'gel_pkl' | 'tanggal_awal_pkl' | 'tanggal_akhir_pkl' | 'jenis_surat'
  > & { id?: string },
  lampiranList: LampiranRecord[],
  explicitStage?: JenisSurat
): number {
  return getLampiranForSuratRow(surat, lampiranList, explicitStage).length;
}

/**
 * Resolve effective SuratRecord rows and LampiranRecord items for a DUDI & JenisSurat view
 * (used by PrintPreviewTab and Merged Preview mode) so Permohonan & Pengantar stay separate.
 */
export function resolveArchiveViewForDudi(params: {
  dudiKey: string;
  jenisSurat: JenisSurat;
  suratList: SuratRecord[];
  lampiranList: LampiranRecord[];
}): { suratRows: SuratRecord[]; lampiranRows: LampiranRecord[] } {
  const { dudiKey, jenisSurat, suratList, lampiranList } = params;
  if (!dudiKey) return { suratRows: [], lampiranRows: [] };

  if (jenisSurat === 'penarikan') {
    const penarikanRows = suratList
      .filter((s) => normalizeText(s.dudi) === dudiKey && inferSuratStage(s) === 'penarikan')
      .sort((a, b) => a.no - b.no);
    return { suratRows: penarikanRows, lampiranRows: [] };
  }

  const allDudiSurat = suratList
    .filter((s) => normalizeText(s.dudi) === dudiKey && inferSuratStage(s) !== 'penarikan')
    .sort((a, b) => a.no - b.no);
  const allDudiLampiran = lampiranList
    .filter((l) => normalizeText(l.dudi) === dudiKey && l.jenis_surat !== 'penarikan')
    .sort((a, b) => a.no - b.no);

  const coveredWaveKeysByTargetStage = new Set<string>();
  const targetStageSuratIds = new Set<string>();
  allDudiSurat.forEach((s) => {
    if (inferSuratStage(s) === jenisSurat) {
      targetStageSuratIds.add(s.id);
      coveredWaveKeysByTargetStage.add(getWaveKey(s));
      if (Array.isArray(s.rincian_kelompok)) {
        s.rincian_kelompok.forEach((rk) => {
          coveredWaveKeysByTargetStage.add(
            getWaveKey({
              dudi: s.dudi,
              gel_pkl: rk.gel_pkl,
              tanggal_awal_pkl: rk.tanggal_awal_pkl,
              tanggal_akhir_pkl: rk.tanggal_akhir_pkl,
            })
          );
        });
      }
    }
  });
  allDudiLampiran.forEach((l) => {
    if (l.surat_id && targetStageSuratIds.has(l.surat_id)) {
      coveredWaveKeysByTargetStage.add(getWaveKey(l));
    }
  });

  const waveBuckets = new Map<string, SuratRecord[]>();
  allDudiSurat.forEach((s) => {
    const wk = getWaveKey(s);
    const list = waveBuckets.get(wk) || [];
    list.push(s);
    waveBuckets.set(wk, list);
  });

  const resolvedSurat: SuratRecord[] = [];
  waveBuckets.forEach((rows, wk) => {
    const exactStageRows = rows.filter((r) => inferSuratStage(r) === jenisSurat);
    if (exactStageRows.length > 0) {
      // Keep the latest if multiple of the same stage exist
      resolvedSurat.push(exactStageRows[exactStageRows.length - 1]);
      return;
    }
    const combinedRows = rows.filter((r) => inferSuratStage(r) === 'keduanya');
    if (combinedRows.length > 0) {
      resolvedSurat.push(...combinedRows);
      return;
    }
    // Skip fallback Permohonan rows if this wave is already covered by a combined target-stage Surat
    if (coveredWaveKeysByTargetStage.has(wk)) {
      return;
    }
    // Fallback so an archive with only Permohonan can still be previewed if needed
    resolvedSurat.push(...rows);
  });
  const compareChrono = (
    a: { tanggal_awal_pkl: string; tanggal_akhir_pkl: string; no: number },
    b: { tanggal_awal_pkl: string; tanggal_akhir_pkl: string; no: number }
  ) => {
    const startA = parseIndoDate(a.tanggal_awal_pkl)?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const startB = parseIndoDate(b.tanggal_awal_pkl)?.getTime() ?? Number.MAX_SAFE_INTEGER;
    if (startA !== startB) return startA - startB;
    const endA = parseIndoDate(a.tanggal_akhir_pkl)?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const endB = parseIndoDate(b.tanggal_akhir_pkl)?.getTime() ?? Number.MAX_SAFE_INTEGER;
    if (endA !== endB) return endA - endB;
    return a.no - b.no;
  };

  resolvedSurat.sort(compareChrono);

  const lampWaveBuckets = new Map<string, LampiranRecord[]>();
  allDudiLampiran.forEach((l) => {
    const wk = getWaveKey(l);
    const list = lampWaveBuckets.get(wk) || [];
    list.push(l);
    lampWaveBuckets.set(wk, list);
  });

  const resolvedLampiran: LampiranRecord[] = [];
  lampWaveBuckets.forEach((rows, wk) => {
    const waveHasExplicitPengantarSurat = (waveBuckets.get(wk) || []).some(
      (s) => inferSuratStage(s) === 'pengantar'
    );
    const waveHasExplicitPermohonanSurat = (waveBuckets.get(wk) || []).some(
      (s) => inferSuratStage(s) === 'permohonan'
    );

    if (jenisSurat === 'pengantar') {
      const pengRows = rows.filter((r) => r.jenis_surat === 'pengantar');
      if (pengRows.length > 0) {
        resolvedLampiran.push(...pengRows);
        return;
      }
      if (waveHasExplicitPengantarSurat) {
        // Explicit pengantar surat exists for this wave; do not leak permohonan rows into it
        return;
      }
      const untagged = rows.filter((r) => !r.jenis_surat);
      if (untagged.length > 0) {
        resolvedLampiran.push(...untagged);
        return;
      }
      resolvedLampiran.push(...rows);
      return;
    }

    // jenisSurat === 'permohonan'
    const permRows = rows.filter((r) => r.jenis_surat === 'permohonan');
    if (permRows.length > 0) {
      resolvedLampiran.push(...permRows);
      return;
    }
    if (waveHasExplicitPermohonanSurat) {
      return;
    }
    const untagged = rows.filter((r) => !r.jenis_surat);
    if (untagged.length > 0) {
      resolvedLampiran.push(...untagged);
      return;
    }
    resolvedLampiran.push(...rows);
  });
  resolvedLampiran.sort(compareChrono);

  // Auto-fill chronological Gelombang fallback if any row has blank gel_pkl
  const dudiMonthKeys = Array.from(
    new Set(
      [...resolvedSurat, ...resolvedLampiran]
        .map((item) => getMonthKey(item.tanggal_awal_pkl))
        .filter((k): k is number => k !== null)
    )
  ).sort((a, b) => a - b);

  const resolveAutoGel = (tanggalAwal: string, existingGel: string) => {
    if ((existingGel || '').trim()) return existingGel;
    const mk = getMonthKey(tanggalAwal);
    if (mk === null) return 'Gel 1';
    const rank = dudiMonthKeys.indexOf(mk);
    return `Gel ${rank >= 0 ? rank + 1 : 1}`;
  };

  return {
    suratRows: resolvedSurat.map((s) => ({
      ...s,
      gel_pkl: resolveAutoGel(s.tanggal_awal_pkl, s.gel_pkl),
    })),
    lampiranRows: resolvedLampiran.map((l) => ({
      ...l,
      gel_pkl: resolveAutoGel(l.tanggal_awal_pkl, l.gel_pkl),
    })),
  };
}

export interface PermohonanSourceResult {
  sourceSurat: SuratRecord | null;
  matchedLampiran: LampiranRecord[];
  matchedSiswaIds: string[];
}

/**
 * Look up saved Surat Permohonan PKL (and its Lampiran students) for a target DUDI & Gelombang
 * to auto-populate Surat Pengantar PKL.
 */
export function findPermohonanSourceForPengantar(params: {
  dudi: string;
  gelPkl: string;
  tanggalAwal?: string;
  tanggalAkhir?: string;
  suratList: SuratRecord[];
  lampiranList: LampiranRecord[];
  siswaList: Siswa[];
}): PermohonanSourceResult {
  const { dudi, gelPkl, tanggalAwal, tanggalAkhir, suratList, lampiranList, siswaList } = params;
  const targetDudi = normalizeText(dudi);
  const targetGel = normalizeText(gelPkl);
  const targetStart = normalizeIndoDateKey(tanggalAwal || '');
  const targetEnd = normalizeIndoDateKey(tanggalAkhir || '');

  if (!targetDudi) {
    return { sourceSurat: null, matchedLampiran: [], matchedSiswaIds: [] };
  }

  // Find Permohonan (or legacy combined) SuratRecord candidates for DUDI + Gelombang
  const suratCandidates = suratList.filter((s) => {
    if (normalizeText(s.dudi) !== targetDudi) return false;
    if (targetGel && normalizeText(s.gel_pkl) !== targetGel) return false;
    const stage = inferSuratStage(s);
    return stage === 'permohonan' || stage === 'keduanya';
  });

  // Prefer explicit 'permohonan' over legacy 'keduanya', and exact date match if available
  let sourceSurat: SuratRecord | null = null;
  if (suratCandidates.length > 0) {
    const exactDateExplicit = suratCandidates.find(
      (s) =>
        inferSuratStage(s) === 'permohonan' &&
        (!targetStart || normalizeIndoDateKey(s.tanggal_awal_pkl) === targetStart) &&
        (!targetEnd || normalizeIndoDateKey(s.tanggal_akhir_pkl) === targetEnd)
    );
    const anyExplicit = suratCandidates.filter((s) => inferSuratStage(s) === 'permohonan');
    const exactDateCombined = suratCandidates.find(
      (s) =>
        (!targetStart || normalizeIndoDateKey(s.tanggal_awal_pkl) === targetStart) &&
        (!targetEnd || normalizeIndoDateKey(s.tanggal_akhir_pkl) === targetEnd)
    );
    sourceSurat =
      exactDateExplicit ||
      anyExplicit[anyExplicit.length - 1] ||
      exactDateCombined ||
      suratCandidates[suratCandidates.length - 1];
  }

  // Collect Permohonan LampiranRecord items
  let matchedLampiran: LampiranRecord[] = [];
  if (sourceSurat) {
    matchedLampiran = getLampiranForSuratRow(sourceSurat, lampiranList, 'permohonan');
    if (matchedLampiran.length === 0 && inferSuratStage(sourceSurat) === 'keduanya') {
      matchedLampiran = getLampiranForSuratRow(sourceSurat, lampiranList);
    }
  }

  if (matchedLampiran.length === 0) {
    const dudiGelLampiran = lampiranList.filter((l) => {
      if (normalizeText(l.dudi) !== targetDudi) return false;
      if (targetGel && normalizeText(l.gel_pkl) !== targetGel) return false;
      return l.jenis_surat !== 'pengantar';
    });

    const explicitPerm = dudiGelLampiran.filter((l) => l.jenis_surat === 'permohonan');
    const pool = explicitPerm.length > 0 ? explicitPerm : dudiGelLampiran;

    if (targetStart && targetEnd) {
      const exactPool = pool.filter(
        (l) =>
          normalizeIndoDateKey(l.tanggal_awal_pkl) === targetStart &&
          normalizeIndoDateKey(l.tanggal_akhir_pkl) === targetEnd
      );
      matchedLampiran = exactPool.length > 0 ? exactPool : pool;
    } else {
      matchedLampiran = pool;
    }
  }

  const matchedSiswaIds: string[] = [];
  matchedLampiran.forEach((p) => {
    const found = siswaList.find((s) => {
      const pNipd = normalizeText(p.nipd);
      const sNipd = normalizeText(s.nipd);
      if (pNipd && sNipd) return pNipd === sNipd;
      return normalizeText(s.nama_siswa) === normalizeText(p.nama_siswa);
    });
    if (found && !matchedSiswaIds.includes(found.id)) {
      matchedSiswaIds.push(found.id);
    }
  });

  return { sourceSurat, matchedLampiran, matchedSiswaIds };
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
