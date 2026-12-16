export type Gender = 'L' | 'P';

export interface Siswa {
  id: string;
  no: number;
  nama_siswa: string;
  nipd: string;
  ttl: string; // Tempat Lahir (Tempat, Tanggal Lahir)
  alamat: string;
  jk: Gender;
  jurusan: string;
  rombel: string; // Rombel Saat Ini
  updatedBy?: string;
  updatedAt?: number;
}

export interface Dudi {
  id: string;
  no: number;
  id_dudi: string;
  nama_dudi: string; // du_di
  kota_dudi: string; // KOTA DUDI
  cq_jabatan: string;
  updatedBy?: string;
  updatedAt?: number;
}

export interface CqJabatanItem {
  id: string;
  no: number;
  cq_jabatan: string; // jabatan
  updatedBy?: string;
  updatedAt?: number;
}

export interface ProgramKeahlianItem {
  id: string;
  no: number;
  program_keahlian: string;
  updatedBy?: string;
  updatedAt?: number;
}

export interface SuratKelompokItem {
  id: string;
  jumlah: number;
  tanggal_awal_pkl: string;
  tanggal_akhir_pkl: string;
  program_keahlian: string;
  gel_pkl: string;
  periode_pkl: string;
}

export interface SuratRecord {
  id: string;
  no: number;
  gel_pkl: string;
  tanggal_surat_permohonan: string;
  nomor_surat_permohonan: string;
  tanggal_surat_pengantar: string;
  nomor_surat_pengantar: string;
  tanggal_surat_penarikan?: string;
  nomor_surat_penarikan?: string;
  alamat_dudi?: string;
  cq_jabatan: string;
  dudi: string;
  kota_dudi: string;
  jumlah_siswa_perkelompok: number;
  tanggal_awal_pkl: string;
  tanggal_akhir_pkl: string;
  program_keahlian: string;
  periode_pkl: string;
  jenis_surat?: JenisSurat;
  narasi_pembuka?: string;
  rincian_kelompok?: SuratKelompokItem[];
  updatedBy?: string;
  updatedAt?: number;
}

export interface LampiranRecord {
  id: string;
  no: number;
  gel_pkl: string;
  nama_siswa: string;
  nipd: string;
  ttl: string;
  alamat: string;
  jk: Gender;
  jurusan: string;
  rombel: string;
  dudi: string;
  kota_dudi: string;
  tanggal_awal_pkl: string;
  tanggal_akhir_pkl: string;
  periode_pkl: string;
  jenis_surat?: JenisSurat;
  surat_id?: string;
  updatedBy?: string;
  updatedAt?: number;
}

export interface SchoolSettings {
  provinsi: string;
  dinas: string;
  namaSekolah: string;
  alamat: string;
  kontak: string;
  tempatSurat: string;
  tahunPkl: string;
  lampiranText: string;
  kepalaSekolah: string;
  pangkat: string;
  nip: string;
  logoDataUrl: string;
  logoWidthPx: number;
  logoHeightPx: number;
  logoOffsetX: number;
  logoOffsetY: number;
  logoLockAspect: boolean;
  ttdDataUrl: string;
  stempelDataUrl: string;
  showBuiltInStamp: boolean;
}

export type ChangeLogAction = 'CREATE' | 'UPDATE' | 'DELETE' | 'IMPORT';
export type ChangeLogEntity = 'surat' | 'lampiran' | 'batch' | 'ploting';

export interface ChangeLogEntry {
  id: string;
  timestamp: string;
  entity: ChangeLogEntity;
  action: ChangeLogAction;
  summary: string;
  detail: string;
  source: string;
  updatedBy?: string;
}

export type PlotingStatus =
  | 'rencana'
  | 'permohonan'
  | 'pengantar'
  | 'pindah'
  | 'dibatalkan';

export interface PlotingRecord {
  id: string;
  no: number;
  siswa_id?: string;
  nama_siswa: string;
  nipd: string;
  rombel: string;
  jurusan: string;
  dudi: string;
  kota_dudi: string;
  cq_jabatan?: string;
  program_keahlian?: string;
  tanggal_awal_pkl: string;
  tanggal_akhir_pkl: string;
  periode_pkl?: string;
  gel_pkl?: string;
  status: PlotingStatus;
  surat_id?: string;
  catatan?: string;
  updated_at?: number;
  updatedBy?: string;
  updatedAt?: number;
}

export interface PlotingDraftPrefill {
  nonce: number;
  jenisSurat: JenisSurat;
  dudi: string;
  kotaDudi: string;
  cqJabatan: string;
  programKeahlian: string;
  tanggalAwal: string;
  tanggalAkhir: string;
  periodePkl: string;
  gelPkl: string;
  siswaIds: string[];
  combineSameStartPengantar?: boolean;
}

export type DatasetKey =
  | 'siswa'
  | 'dudi'
  | 'cqList'
  | 'programKeahlianList'
  | 'surat'
  | 'lampiran'
  | 'ploting'
  | 'changeLogs';

export interface LetterPreferences {
  defaultPengantarNarasi: string;
  updatedAt: number;
}

export type SyncSliceKey = DatasetKey | 'settings' | 'assets' | 'letterPrefs';

export type LastUpdatedMap = Partial<Record<SyncSliceKey, number>>;

export interface LastEditInfo {
  updatedBy: string;
  updatedAt: number;
  slice?: SyncSliceKey;
}

export interface AppDatabase {
  siswa: Siswa[];
  dudi: Dudi[];
  cqList: CqJabatanItem[];
  programKeahlianList: ProgramKeahlianItem[];
  surat: SuratRecord[];
  lampiran: LampiranRecord[];
  ploting: PlotingRecord[];
  changeLogs: ChangeLogEntry[];
  settings: SchoolSettings;
  letterPrefs?: LetterPreferences;
  lastUpdatedMap?: LastUpdatedMap;
  lastEditInfo?: LastEditInfo;
}

export type ActiveTab =
  | 'dashboard'
  | 'terpadu'
  | 'ploting'
  | 'database_arsip'
  | 'master'
  | 'cetak';

export type JenisSurat = 'permohonan' | 'pengantar' | 'penarikan';
export type PaperSize = 'F4' | 'A4';
export type LampiranOrientation = 'landscape' | 'portrait';

export interface YearWorkspaceSummary {
  year: string;
  siswaCount: number;
  dudiCount: number;
  suratCount: number;
  plotingCount: number;
  hasData: boolean;
  source: 'cloud' | 'local' | 'empty';
}

