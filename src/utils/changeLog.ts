import {
  ChangeLogAction,
  ChangeLogEntity,
  ChangeLogEntry,
  LampiranRecord,
  SuratRecord,
} from '../types';
import { generateUid } from './formatters';

const MAX_CHANGE_LOGS = 500;

export function createChangeLogEntry(params: {
  entity: ChangeLogEntity;
  action: ChangeLogAction;
  summary: string;
  detail: string;
  source: string;
  updatedBy?: string;
}): ChangeLogEntry {
  return {
    id: generateUid('log'),
    timestamp: new Date().toISOString(),
    ...params,
  };
}

export function prependChangeLog(
  existing: ChangeLogEntry[],
  entry: ChangeLogEntry
): ChangeLogEntry[] {
  return [entry, ...existing].slice(0, MAX_CHANGE_LOGS);
}

export function formatLogTimestamp(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(d);
}

export function describeSuratDiff(before: SuratRecord, after: SuratRecord): string {
  const fields: Array<{ key: keyof SuratRecord; label: string }> = [
    { key: 'gel_pkl', label: 'Gelombang' },
    { key: 'dudi', label: 'DUDI' },
    { key: 'kota_dudi', label: 'Kota' },
    { key: 'cq_jabatan', label: 'CQ/Jabatan' },
    { key: 'program_keahlian', label: 'Program Keahlian' },
    { key: 'tanggal_surat_pengantar', label: 'Tgl Pengantar' },
    { key: 'nomor_surat_pengantar', label: 'No. Pengantar' },
    { key: 'tanggal_surat_permohonan', label: 'Tgl Permohonan' },
    { key: 'nomor_surat_permohonan', label: 'No. Permohonan' },
    { key: 'tanggal_surat_penarikan', label: 'Tgl Penarikan' },
    { key: 'nomor_surat_penarikan', label: 'No. Penarikan' },
    { key: 'alamat_dudi', label: 'Alamat DUDI' },
    { key: 'tanggal_awal_pkl', label: 'Tgl Awal' },
    { key: 'tanggal_akhir_pkl', label: 'Tgl Akhir' },
    { key: 'periode_pkl', label: 'Periode' },
    { key: 'jumlah_siswa_perkelompok', label: 'Jml Siswa' },
  ];

  const diffs: string[] = [];
  fields.forEach(({ key, label }) => {
    const prevVal = String(before[key] ?? '');
    const nextVal = String(after[key] ?? '');
    if (prevVal !== nextVal) {
      diffs.push(`${label}: "${prevVal || '-'}" → "${nextVal || '-'}"`);
    }
  });

  if (diffs.length === 0) {
    return `Tidak ada perubahan isi kolom (No. ${after.no} — ${after.dudi}).`;
  }
  return diffs.join('; ');
}

export function describeLampiranDiff(before: LampiranRecord, after: LampiranRecord): string {
  const fields: Array<{ key: keyof LampiranRecord; label: string }> = [
    { key: 'nama_siswa', label: 'Nama Siswa' },
    { key: 'nipd', label: 'NIPD' },
    { key: 'dudi', label: 'DUDI' },
    { key: 'kota_dudi', label: 'Kota' },
    { key: 'gel_pkl', label: 'Gelombang' },
    { key: 'tanggal_awal_pkl', label: 'Tgl Awal' },
    { key: 'tanggal_akhir_pkl', label: 'Tgl Akhir' },
    { key: 'periode_pkl', label: 'Periode' },
    { key: 'jurusan', label: 'Jurusan' },
    { key: 'rombel', label: 'Rombel' },
  ];

  const diffs: string[] = [];
  fields.forEach(({ key, label }) => {
    const prevVal = String(before[key] ?? '');
    const nextVal = String(after[key] ?? '');
    if (prevVal !== nextVal) {
      diffs.push(`${label}: "${prevVal || '-'}" → "${nextVal || '-'}"`);
    }
  });

  if (diffs.length === 0) {
    return `Tidak ada perubahan kolom peserta (${after.nama_siswa}).`;
  }
  return diffs.join('; ');
}
