import * as XLSX from 'xlsx';
import {
  AppDatabase,
  CqJabatanItem,
  Dudi,
  Gender,
  LampiranRecord,
  ProgramKeahlianItem,
  Siswa,
  SuratRecord,
} from '../types';
import { generateUid } from './formatters';

function pickField(row: Record<string, unknown>, candidates: string[]): string {
  const keys = Object.keys(row);
  for (const candidate of candidates) {
    const normCandidate = candidate.toLowerCase().replace(/[^a-z0-9]/g, '');
    const matchedKey = keys.find(
      (k) => k.toLowerCase().replace(/[^a-z0-9]/g, '') === normCandidate
    );
    if (matchedKey !== undefined && row[matchedKey] !== undefined && row[matchedKey] !== null) {
      return String(row[matchedKey]).trim();
    }
  }
  return '';
}

function parseGender(val: string): Gender {
  const upper = val.trim().toUpperCase();
  return upper.startsWith('P') || upper.includes('PEREMPUAN') ? 'P' : 'L';
}

function findSheet(workbook: XLSX.WorkBook, targetNames: string[]): XLSX.WorkSheet | null {
  for (const name of targetNames) {
    const found = workbook.SheetNames.find(
      (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '') === name.toLowerCase().replace(/[^a-z0-9]/g, '')
    );
    if (found) return workbook.Sheets[found];
  }
  return null;
}

async function readWorkbookRows(
  file: File,
  sheetCandidates: string[]
): Promise<Record<string, unknown>[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const ws = findSheet(wb, sheetCandidates) || wb.Sheets[wb.SheetNames[0]];
  if (!ws) return [];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
}

// =========================================================================
// INDIVIDUAL TEMPLATE DOWNLOADS (.xlsx)
// =========================================================================

export function downloadSiswaTemplateExcel(): void {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet([
    {
      No: 1,
      nama_siswa: 'Riyan Diki Saputra',
      NIPD: '13791/11749.2.9.1',
      'Tempat Lahir': 'Wonogiri, 10 Agustus 2009',
      Alamat: 'Jl. Jati Wangi 3 RT 25 RW 10 Demangan Kec. Taman Kota Madiun',
      JK: 'L',
      JURUSAN: 'TEKNIK KIMIA INDUSTRI',
      'Rombel Saat Ini': 'XI TKI 2',
    },
  ]);
  ws['!cols'] = [
    { wch: 6 },
    { wch: 28 },
    { wch: 20 },
    { wch: 26 },
    { wch: 46 },
    { wch: 6 },
    { wch: 24 },
    { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Data_Siswa');
  XLSX.writeFile(wb, 'Template_Database_Siswa.xlsx');
}

export function downloadDudiTemplateExcel(): void {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet([
    {
      No: 1,
      du_di: 'PT. KENINDO GRAND SEJAHTERA',
      'KOTA DUDI': 'KARANGANYAR',
    },
  ]);
  ws['!cols'] = [{ wch: 8 }, { wch: 42 }, { wch: 22 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Data_DUDI');
  XLSX.writeFile(wb, 'Template_Database_DUDI.xlsx');
}

export function downloadCqTemplateExcel(): void {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet([
    { No: 1, jabatan: 'HRD Manager' },
    { No: 2, jabatan: 'Pimpinan HRD' },
    { No: 3, jabatan: 'Kepala Bagian Umum' },
    { No: 4, jabatan: 'Direktur' },
  ]);
  ws['!cols'] = [{ wch: 8 }, { wch: 32 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Data_CQ');
  XLSX.writeFile(wb, 'Template_Database_CQ_Jabatan.xlsx');
}

export function downloadProgramKeahlianTemplateExcel(): void {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet([
    { No: 1, program_keahlian: 'Teknik Kimia Industri' },
    { No: 2, program_keahlian: 'Kimia Analisis' },
    { No: 3, program_keahlian: 'APL' },
    { No: 4, program_keahlian: 'Teknik Perminyakan' },
    { No: 5, program_keahlian: 'APHP' },
  ]);
  ws['!cols'] = [{ wch: 8 }, { wch: 34 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Data_Program_Keahlian');
  XLSX.writeFile(wb, 'Template_Database_Program_Keahlian.xlsx');
}

// =========================================================================
// INDIVIDUAL IMPORT PARSERS (.xlsx / .csv) WITH SEQUENTIAL AUTO-NUMBERING
// =========================================================================

export async function parseSiswaExcelFile(file: File, startNo = 1): Promise<Siswa[]> {
  const rawRows = await readWorkbookRows(file, ['Data_Siswa', 'DataSiswa', 'Siswa', 'Master_Siswa']);
  let seq = startNo;
  return rawRows
    .map((row): Siswa | null => {
      const nama = pickField(row, ['nama_siswa', 'nama', 'Nama Siswa']);
      if (!nama) return null;
      const currentNo = seq++;
      return {
        id: generateUid('siswa'),
        no: currentNo,
        nama_siswa: nama,
        nipd: pickField(row, ['nipd', 'nis', 'nisn']),
        ttl: pickField(row, ['tempat lahir', 'tempat_lahir', 'ttl', 'tempat tanggal lahir']),
        alamat: pickField(row, ['alamat', 'alamat_siswa']),
        jk: parseGender(pickField(row, ['jk', 'lp', 'l/p', 'jenis_kelamin'])),
        jurusan: pickField(row, ['jurusan', 'program_keahlian', 'kompetensi']),
        rombel: pickField(row, ['rombel saat ini', 'rombel_saat_ini', 'rombel', 'kelas']),
      };
    })
    .filter((x): x is Siswa => x !== null);
}

export async function parseDudiExcelFile(file: File, startNo = 1): Promise<Dudi[]> {
  const rawRows = await readWorkbookRows(file, ['Data_DUDI', 'DataDUDI', 'DUDI', 'Master_DUDI']);
  let seq = startNo;
  return rawRows
    .map((row): Dudi | null => {
      const namaDudi = pickField(row, ['du_di', 'dudi', 'nama_dudi', 'nama perusahaan', 'industri']);
      if (!namaDudi) return null;
      const currentNo = seq++;
      return {
        id: generateUid('dudi'),
        no: currentNo,
        id_dudi: pickField(row, ['id_dudi', 'kode_dudi']) || `DUDI-${String(currentNo).padStart(3, '0')}`,
        nama_dudi: namaDudi,
        kota_dudi: pickField(row, ['kota dudi', 'kota_dudi', 'kota']).toUpperCase(),
        cq_jabatan: pickField(row, ['cq_jabatan', 'cq', 'jabatan']) || 'HRD Manager',
      };
    })
    .filter((x): x is Dudi => x !== null);
}

export async function parseCqExcelFile(file: File, startNo = 1): Promise<CqJabatanItem[]> {
  const rawRows = await readWorkbookRows(file, ['Data_CQ', 'CQ', 'Jabatan', 'Database_CQ']);
  let seq = startNo;
  return rawRows
    .map((row): CqJabatanItem | null => {
      const cq = pickField(row, ['jabatan', 'cq_jabatan', 'cq', 'jabatan pimpinan', 'nama jabatan']);
      if (!cq) return null;
      const currentNo = seq++;
      return {
        id: generateUid('cq'),
        no: currentNo,
        cq_jabatan: cq,
      };
    })
    .filter((x): x is CqJabatanItem => x !== null);
}

export async function parseProgramKeahlianExcelFile(
  file: File,
  startNo = 1
): Promise<ProgramKeahlianItem[]> {
  const rawRows = await readWorkbookRows(file, [
    'Data_Program_Keahlian',
    'Program_Keahlian',
    'Jurusan',
  ]);
  let seq = startNo;
  return rawRows
    .map((row): ProgramKeahlianItem | null => {
      const pk = pickField(row, ['program_keahlian', 'program keahlian', 'jurusan', 'kompetensi']);
      if (!pk) return null;
      const currentNo = seq++;
      return {
        id: generateUid('pk'),
        no: currentNo,
        program_keahlian: pk,
      };
    })
    .filter((x): x is ProgramKeahlianItem => x !== null);
}

// =========================================================================
// FULL MULTI-SHEET EXPORT / IMPORT
// =========================================================================

export function exportDatabaseToExcel(db: AppDatabase, filename?: string): void {
  const wb = XLSX.utils.book_new();

  // 1. Data_Siswa
  const siswaRows = db.siswa.map((s, idx) => ({
    No: s.no || idx + 1,
    nama_siswa: s.nama_siswa,
    NIPD: s.nipd,
    'Tempat Lahir': s.ttl,
    Alamat: s.alamat,
    JK: s.jk,
    JURUSAN: s.jurusan,
    'Rombel Saat Ini': s.rombel,
  }));
  const wsSiswa = XLSX.utils.json_to_sheet(
    siswaRows.length > 0
      ? siswaRows
      : [{ No: '', nama_siswa: '', NIPD: '', 'Tempat Lahir': '', Alamat: '', JK: '', JURUSAN: '', 'Rombel Saat Ini': '' }]
  );
  wsSiswa['!cols'] = [
    { wch: 6 },
    { wch: 30 },
    { wch: 20 },
    { wch: 26 },
    { wch: 48 },
    { wch: 6 },
    { wch: 24 },
    { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(wb, wsSiswa, 'Data_Siswa');

  // 2. Data_DUDI
  const dudiRows = db.dudi.map((d, idx) => ({
    No: d.no || idx + 1,
    du_di: d.nama_dudi,
    'KOTA DUDI': d.kota_dudi,
    cq_jabatan: d.cq_jabatan,
  }));
  const wsDudi = XLSX.utils.json_to_sheet(
    dudiRows.length > 0
      ? dudiRows
      : [{ No: '', du_di: '', 'KOTA DUDI': '', cq_jabatan: '' }]
  );
  wsDudi['!cols'] = [{ wch: 8 }, { wch: 42 }, { wch: 20 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, wsDudi, 'Data_DUDI');

  // 3. Data_CQ
  const cqRows = db.cqList.map((c, idx) => ({
    No: c.no || idx + 1,
    jabatan: c.cq_jabatan,
  }));
  const wsCq = XLSX.utils.json_to_sheet(
    cqRows.length > 0 ? cqRows : [{ No: '', jabatan: '' }]
  );
  wsCq['!cols'] = [{ wch: 8 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(wb, wsCq, 'Data_CQ');

  // 4. Data_Program_Keahlian
  const pkRows = db.programKeahlianList.map((p, idx) => ({
    No: p.no || idx + 1,
    program_keahlian: p.program_keahlian,
  }));
  const wsPk = XLSX.utils.json_to_sheet(
    pkRows.length > 0 ? pkRows : [{ No: '', program_keahlian: '' }]
  );
  wsPk['!cols'] = [{ wch: 8 }, { wch: 34 }];
  XLSX.utils.book_append_sheet(wb, wsPk, 'Data_Program_Keahlian');

  // 5. Database_Surat
  const suratRows = db.surat.map((s) => ({
    no: s.no,
    gel_pkl: s.gel_pkl,
    tanggal_surat_permohonan: s.tanggal_surat_permohonan,
    nomor_surat_permohonan: s.nomor_surat_permohonan,
    tanggal_surat_pengantar: s.tanggal_surat_pengantar,
    nomor_surat_pengantar: s.nomor_surat_pengantar,
    cq_jabatan: s.cq_jabatan,
    dudi: s.dudi,
    kota_dudi: s.kota_dudi,
    jumlah_siswa_perkelompok: s.jumlah_siswa_perkelompok,
    tanggal_awal_pkl: s.tanggal_awal_pkl,
    tanggal_akhir_pkl: s.tanggal_akhir_pkl,
    program_keahlian: s.program_keahlian,
    periode_pkl: s.periode_pkl,
    jenis_surat: s.jenis_surat || '',
  }));
  const wsSurat = XLSX.utils.json_to_sheet(
    suratRows.length > 0
      ? suratRows
      : [
          {
            no: '',
            gel_pkl: '',
            tanggal_surat_permohonan: '',
            nomor_surat_permohonan: '',
            tanggal_surat_pengantar: '',
            nomor_surat_pengantar: '',
            cq_jabatan: '',
            dudi: '',
            kota_dudi: '',
            jumlah_siswa_perkelompok: '',
            tanggal_awal_pkl: '',
            tanggal_akhir_pkl: '',
            program_keahlian: '',
            periode_pkl: '',
          },
        ]
  );
  wsSurat['!cols'] = [
    { wch: 6 },
    { wch: 10 },
    { wch: 24 },
    { wch: 28 },
    { wch: 24 },
    { wch: 28 },
    { wch: 18 },
    { wch: 36 },
    { wch: 18 },
    { wch: 12 },
    { wch: 20 },
    { wch: 20 },
    { wch: 24 },
    { wch: 24 },
  ];
  XLSX.utils.book_append_sheet(wb, wsSurat, 'Database_Surat');

  // 6. Database_Lampiran
  const lampiranRows = db.lampiran.map((l) => ({
    no: l.no,
    gel_pkl: l.gel_pkl,
    nama_siswa: l.nama_siswa,
    nipd: l.nipd,
    ttl: l.ttl,
    alamat: l.alamat,
    jk: l.jk,
    jurusan: l.jurusan,
    rombel: l.rombel,
    dudi: l.dudi,
    kota_dudi: l.kota_dudi,
    tanggal_awal_pkl: l.tanggal_awal_pkl,
    tanggal_akhir_pkl: l.tanggal_akhir_pkl,
    periode_pkl: l.periode_pkl,
    jenis_surat: l.jenis_surat || '',
  }));
  const wsLampiran = XLSX.utils.json_to_sheet(
    lampiranRows.length > 0
      ? lampiranRows
      : [
          {
            no: '',
            gel_pkl: '',
            nama_siswa: '',
            nipd: '',
            ttl: '',
            alamat: '',
            jk: '',
            jurusan: '',
            rombel: '',
            dudi: '',
            kota_dudi: '',
            tanggal_awal_pkl: '',
            tanggal_akhir_pkl: '',
            periode_pkl: '',
          },
        ]
  );
  wsLampiran['!cols'] = [
    { wch: 6 },
    { wch: 10 },
    { wch: 28 },
    { wch: 20 },
    { wch: 24 },
    { wch: 44 },
    { wch: 6 },
    { wch: 22 },
    { wch: 12 },
    { wch: 34 },
    { wch: 18 },
    { wch: 20 },
    { wch: 20 },
    { wch: 24 },
  ];
  XLSX.utils.book_append_sheet(wb, wsLampiran, 'Database_Lampiran');

  const dateTag = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, filename || `Master_PKL_SMKN3_Madiun_${dateTag}.xlsx`);
}

export function downloadMasterTemplateExcel(): void {
  const wb = XLSX.utils.book_new();

  const wsSiswa = XLSX.utils.json_to_sheet([
    {
      No: 1,
      nama_siswa: 'Contoh Nama Siswa',
      NIPD: '13791/11749.2.9.1',
      'Tempat Lahir': 'Madiun, 10 Agustus 2009',
      Alamat: 'Jl. Mayjen Panjaitan No. 20A Kota Madiun',
      JK: 'L',
      JURUSAN: 'TEKNIK KIMIA INDUSTRI',
      'Rombel Saat Ini': 'XI TKI 2',
    },
  ]);
  XLSX.utils.book_append_sheet(wb, wsSiswa, 'Data_Siswa');

  const wsDudi = XLSX.utils.json_to_sheet([
    {
      No: 1,
      du_di: 'PT. CONTOH INDUSTRI NUSANTARA',
      'KOTA DUDI': 'SURABAYA',
    },
  ]);
  XLSX.utils.book_append_sheet(wb, wsDudi, 'Data_DUDI');

  const wsCq = XLSX.utils.json_to_sheet([
    { No: 1, jabatan: 'HRD Manager' },
    { No: 2, jabatan: 'Pimpinan HRD' },
    { No: 3, jabatan: 'Kepala Bagian Umum' },
    { No: 4, jabatan: 'Direktur' },
  ]);
  XLSX.utils.book_append_sheet(wb, wsCq, 'Data_CQ');

  const wsPk = XLSX.utils.json_to_sheet([
    { No: 1, program_keahlian: 'Teknik Kimia Industri' },
    { No: 2, program_keahlian: 'Kimia Analisis' },
    { No: 3, program_keahlian: 'APL' },
  ]);
  XLSX.utils.book_append_sheet(wb, wsPk, 'Data_Program_Keahlian');

  const wsSurat = XLSX.utils.json_to_sheet([
    {
      no: 1,
      gel_pkl: 'Gel 1',
      tanggal_surat_permohonan: 'Madiun, 2 Juli 2026',
      nomor_surat_permohonan: '400.14.5/1697/101.6.16.9/2026',
      tanggal_surat_pengantar: 'Madiun, 30 November 2026',
      nomor_surat_pengantar: '400.14.5/2410/101.6.16.9/2026',
      cq_jabatan: 'HRD Manager',
      dudi: 'PT. CONTOH INDUSTRI NUSANTARA',
      kota_dudi: 'SURABAYA',
      jumlah_siswa_perkelompok: 1,
      tanggal_awal_pkl: '4 Januari 2027',
      tanggal_akhir_pkl: '30 Maret 2027',
      program_keahlian: 'Teknik Kimia Industri',
      periode_pkl: 'Periode 3 (tiga) bulan',
    },
  ]);
  XLSX.utils.book_append_sheet(wb, wsSurat, 'Database_Surat');

  const wsLampiran = XLSX.utils.json_to_sheet([
    {
      no: 1,
      gel_pkl: 'Gel 1',
      nama_siswa: 'Contoh Nama Siswa',
      nipd: '13791/11749.2.9.1',
      ttl: 'Madiun, 10 Agustus 2009',
      alamat: 'Jl. Mayjen Panjaitan No. 20A Kota Madiun',
      jk: 'L',
      jurusan: 'TEKNIK KIMIA INDUSTRI',
      rombel: 'XI TKI 2',
      dudi: 'PT. CONTOH INDUSTRI NUSANTARA',
      kota_dudi: 'SURABAYA',
      tanggal_awal_pkl: '4 Januari 2027',
      tanggal_akhir_pkl: '30 Maret 2027',
      periode_pkl: 'Periode 3 (tiga) bulan',
    },
  ]);
  XLSX.utils.book_append_sheet(wb, wsLampiran, 'Database_Lampiran');

  XLSX.writeFile(wb, 'Template_Master_PKL_SMKN3_Madiun.xlsx');
}

export interface ImportedExcelResult {
  siswa: Siswa[];
  dudi: Dudi[];
  cqList: CqJabatanItem[];
  programKeahlianList: ProgramKeahlianItem[];
  surat: SuratRecord[];
  lampiran: LampiranRecord[];
  sheetsFound: string[];
}

export async function parseMasterExcelFile(file: File): Promise<ImportedExcelResult> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });

  const sheetsFound: string[] = [];
  const siswa: Siswa[] = [];
  const dudi: Dudi[] = [];
  const cqList: CqJabatanItem[] = [];
  const programKeahlianList: ProgramKeahlianItem[] = [];
  const surat: SuratRecord[] = [];
  const lampiran: LampiranRecord[] = [];

  // 1. Parse Data_Siswa
  const wsSiswa =
    findSheet(wb, ['Data_Siswa', 'DataSiswa', 'Siswa', 'Master_Siswa']) ||
    (wb.SheetNames.length === 1 ? wb.Sheets[wb.SheetNames[0]] : null);

  if (wsSiswa) {
    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wsSiswa, { defval: '' });
    let seq = 1;
    const parsedSiswa = rawRows
      .map((row): Siswa | null => {
        const nama = pickField(row, ['nama_siswa', 'nama', 'Nama Siswa']);
        if (!nama) return null;
        return {
          id: generateUid('siswa'),
          no: seq++,
          nama_siswa: nama,
          nipd: pickField(row, ['nipd', 'nis', 'nisn']),
          ttl: pickField(row, ['tempat lahir', 'tempat_lahir', 'ttl', 'tempat tanggal lahir']),
          alamat: pickField(row, ['alamat', 'alamat_siswa']),
          jk: parseGender(pickField(row, ['jk', 'lp', 'l/p', 'jenis_kelamin'])),
          jurusan: pickField(row, ['jurusan', 'program_keahlian', 'kompetensi']),
          rombel: pickField(row, ['rombel saat ini', 'rombel_saat_ini', 'rombel', 'kelas']),
        };
      })
      .filter((x): x is Siswa => x !== null);

    if (
      parsedSiswa.length > 0 &&
      (findSheet(wb, ['Data_Siswa', 'DataSiswa', 'Siswa', 'Master_Siswa']) || parsedSiswa[0].nipd)
    ) {
      siswa.push(...parsedSiswa);
      sheetsFound.push(`Data_Siswa (${parsedSiswa.length} baris)`);
    }
  }

  // 2. Parse Data_DUDI
  const wsDudi = findSheet(wb, ['Data_DUDI', 'DataDUDI', 'DUDI', 'Master_DUDI']);
  if (wsDudi) {
    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wsDudi, { defval: '' });
    let seq = 1;
    rawRows.forEach((row) => {
      const namaDudi = pickField(row, ['du_di', 'nama_dudi', 'dudi', 'nama perusahaan', 'industri']);
      if (!namaDudi) return;
      const currentNo = seq++;
      dudi.push({
        id: generateUid('dudi'),
        no: currentNo,
        id_dudi: pickField(row, ['id_dudi', 'kode_dudi']) || `DUDI-${String(currentNo).padStart(3, '0')}`,
        nama_dudi: namaDudi,
        kota_dudi: pickField(row, ['kota dudi', 'kota_dudi', 'kota']).toUpperCase(),
        cq_jabatan: pickField(row, ['cq_jabatan', 'cq', 'jabatan', 'cq / jabatan pimpinan']) || 'HRD Manager',
      });
    });
    if (dudi.length > 0) sheetsFound.push(`Data_DUDI (${dudi.length} baris)`);
  }

  // 3. Parse Data_CQ
  const wsCq = findSheet(wb, ['Data_CQ', 'CQ', 'Jabatan', 'Database_CQ']);
  if (wsCq) {
    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wsCq, { defval: '' });
    let seq = 1;
    rawRows.forEach((row) => {
      const cq = pickField(row, ['jabatan', 'cq_jabatan', 'cq', 'jabatan pimpinan']);
      if (!cq) return;
      cqList.push({
        id: generateUid('cq'),
        no: seq++,
        cq_jabatan: cq,
      });
    });
    if (cqList.length > 0) sheetsFound.push(`Data_CQ (${cqList.length} baris)`);
  }

  // 4. Parse Data_Program_Keahlian
  const wsPk = findSheet(wb, ['Data_Program_Keahlian', 'Program_Keahlian', 'Database_Program_Keahlian']);
  if (wsPk) {
    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wsPk, { defval: '' });
    let seq = 1;
    rawRows.forEach((row) => {
      const pk = pickField(row, ['program_keahlian', 'program keahlian', 'jurusan']);
      if (!pk) return;
      programKeahlianList.push({
        id: generateUid('pk'),
        no: seq++,
        program_keahlian: pk,
      });
    });
    if (programKeahlianList.length > 0) {
      sheetsFound.push(`Data_Program_Keahlian (${programKeahlianList.length} baris)`);
    }
  }

  // 5. Parse Database_Surat
  const wsSurat = findSheet(wb, ['Database_Surat', 'DatabaseSurat', 'Surat']);
  if (wsSurat) {
    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wsSurat, { defval: '' });
    let seq = 1;
    rawRows.forEach((row) => {
      const namaDudi = pickField(row, ['dudi', 'du_di', 'nama_dudi', 'industri']);
      if (!namaDudi) return;
      const rawJenis = pickField(row, ['jenis_surat', 'tahap', 'jenis']).toLowerCase();
      const jenis_surat =
        rawJenis === 'permohonan' || rawJenis === 'pengantar' ? rawJenis : undefined;
      surat.push({
        id: generateUid('surat'),
        no: seq++,
        gel_pkl: pickField(row, ['gel_pkl', 'gel', 'gelombang', 'ket']) || 'Gel 1',
        tanggal_surat_permohonan: pickField(row, ['tanggal_surat_permohonan', 'tgl_permohonan']),
        nomor_surat_permohonan: pickField(row, ['nomor_surat_permohonan', 'no_surat_permohonan']),
        tanggal_surat_pengantar: pickField(row, ['tanggal_surat_pengantar', 'tgl_pengantar']),
        nomor_surat_pengantar: pickField(row, ['nomor_surat_pengantar', 'no_surat_pengantar']),
        cq_jabatan: pickField(row, ['cq_jabatan', 'cq', 'jabatan', 'cq / jabatan pimpinan']) || 'HRD Manager',
        dudi: namaDudi,
        kota_dudi: pickField(row, ['kota_dudi', 'kota']),
        jumlah_siswa_perkelompok:
          parseInt(pickField(row, ['jumlah_siswa_perkelompok', 'jumlah_siswa', 'jumlah_peserta']), 10) || 0,
        tanggal_awal_pkl: pickField(row, ['tanggal_awal_pkl', 'awal', 'tgl_awal']),
        tanggal_akhir_pkl: pickField(row, ['tanggal_akhir_pkl', 'akhir', 'tgl_akhir']),
        program_keahlian: pickField(row, ['program_keahlian', 'jurusan']),
        periode_pkl: pickField(row, ['periode_pkl', 'periode']),
        ...(jenis_surat ? { jenis_surat } : {}),
      });
    });
    if (surat.length > 0) sheetsFound.push(`Database_Surat (${surat.length} baris)`);
  }

  // 6. Parse Database_Lampiran
  const wsLampiran = findSheet(wb, ['Database_Lampiran', 'DatabaseLampiran', 'Lampiran']);
  if (wsLampiran) {
    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wsLampiran, { defval: '' });
    let seq = 1;
    rawRows.forEach((row) => {
      const namaSiswa = pickField(row, ['nama_siswa', 'nama']);
      const namaDudi = pickField(row, ['dudi', 'du_di', 'nama_dudi']);
      if (!namaSiswa && !namaDudi) return;
      const rawJenis = pickField(row, ['jenis_surat', 'tahap', 'jenis']).toLowerCase();
      const jenis_surat =
        rawJenis === 'permohonan' || rawJenis === 'pengantar' ? rawJenis : undefined;
      lampiran.push({
        id: generateUid('lamp'),
        no: seq++,
        gel_pkl: pickField(row, ['gel_pkl', 'gel', 'gelombang']) || 'Gel 1',
        nama_siswa: namaSiswa,
        nipd: pickField(row, ['nipd']),
        ttl: pickField(row, ['ttl', 'tempat_lahir', 'tempat lahir', 'tempat tanggal lahir']),
        alamat: pickField(row, ['alamat']),
        jk: parseGender(pickField(row, ['jk', 'lp', 'l/p'])),
        jurusan: pickField(row, ['jurusan']),
        rombel: pickField(row, ['rombel', 'rombel saat ini', 'kelas']),
        dudi: namaDudi,
        kota_dudi: pickField(row, ['kota_dudi', 'kota']),
        tanggal_awal_pkl: pickField(row, ['tanggal_awal_pkl', 'awal']),
        tanggal_akhir_pkl: pickField(row, ['tanggal_akhir_pkl', 'akhir']),
        periode_pkl: pickField(row, ['periode_pkl', 'periode']),
        ...(jenis_surat ? { jenis_surat } : {}),
      });
    });
    if (lampiran.length > 0) sheetsFound.push(`Database_Lampiran (${lampiran.length} baris)`);
  }

  return { siswa, dudi, cqList, programKeahlianList, surat, lampiran, sheetsFound };
}
