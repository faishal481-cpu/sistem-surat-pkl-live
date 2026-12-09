import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, Edit3, Eraser, Plus, Printer, RefreshCw, Save, Search, Trash2 } from 'lucide-react';
import {
  CqJabatanItem,
  Dudi,
  JenisSurat,
  LampiranRecord,
  PlotingRecord,
  ProgramKeahlianItem,
  SuratRecord,
} from '../types';
import { matchDudiWithMaster } from '../utils/dudiMatching';
import {
  buildDefaultPenarikanNarasi,
  buildDefaultPengantarNarasi,
  buildPenarikanDudiLocation,
  buildPengantarNarasiPreset,
  compareIndoAlpha,
  computeChronologicalGelombang,
  countMatchingLampiran,
  detectOfficialJurusansFromStudents,
  estimatePeriodeFromDates,
  formatProgramKeahlianSelections,
  generateUid,
  getLampiranForSuratRow,
  getNextNumber,
  inferSuratStage,
  isStandardGelombangLabel,
  normalizeIndoDateKey,
  normalizeText,
  OFFICIAL_JURUSAN_OPTIONS,
  OfficialJurusan,
  parseIndoDate,
  parseProgramKeahlianSelections,
  PengantarNarasiPresetKey,
  PERIODE_PKL_OPTIONS,
  renumberSequential,
} from '../utils/formatters';
import { ConfirmDialog } from './ConfirmDialog';
import { CqCombobox } from './CqCombobox';
import { GelombangInput } from './GelombangInput';
import { IndoDateInput } from './IndoDateInput';
import { ProgramKeahlianCombobox } from './ProgramKeahlianCombobox';

interface DatabaseSuratTabProps {
  suratList: SuratRecord[];
  dudiList: Dudi[];
  cqList?: CqJabatanItem[];
  programKeahlianList?: ProgramKeahlianItem[];
  plotingList?: PlotingRecord[];
  lampiranList: LampiranRecord[];
  tempatSurat: string;
  namaSekolah?: string;
  tahunPkl?: string;
  onAdd: (record: SuratRecord) => void;
  onUpdate: (record: SuratRecord) => void;
  onSaveAll: (nextList: SuratRecord[]) => void;
  onDeleteArchives?: (suratIds: string[]) => void;
  onOpenInUnifiedForm: (surat: SuratRecord) => void;
  onPreviewPrintSurat?: (surat: SuratRecord) => void;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const GELOMBANG_OPTIONS = ['Gel 1', 'Gel 2', 'Gel 3', 'Gel 4', 'Gel 5', 'Gel 6', 'Khusus'];

function createEmptySuratForm(nextNo: number, tempatSurat: string): Omit<SuratRecord, 'id'> {
  return {
    no: nextNo,
    jenis_surat: 'pengantar',
    gel_pkl: 'Gel 1',
    tanggal_surat_permohonan: `${tempatSurat}, 2 Juli 2026`,
    nomor_surat_permohonan: '400.14.5/.../101.6.16.9/2026',
    tanggal_surat_pengantar: `${tempatSurat}, 30 November 2026`,
    nomor_surat_pengantar: '400.14.5/.../101.6.16.9/2026',
    tanggal_surat_penarikan: `${tempatSurat}, 10 Desember 2026`,
    nomor_surat_penarikan: '400.14.5.3/001/101.6.16.9/2026',
    alamat_dudi: '',
    cq_jabatan: 'HRD Manager',
    dudi: '',
    kota_dudi: '',
    jumlah_siswa_perkelompok: 0,
    tanggal_awal_pkl: '',
    tanggal_akhir_pkl: '',
    program_keahlian: '',
    periode_pkl: 'Periode 3 (tiga) bulan',
  };
}

export const DatabaseSuratTab: React.FC<DatabaseSuratTabProps> = ({
  suratList,
  dudiList,
  cqList = [],
  programKeahlianList = [],
  plotingList = [],
  lampiranList,
  tempatSurat,
  namaSekolah = 'SMK Negeri 3 Kota Madiun',
  tahunPkl = '2027',
  onAdd,
  onUpdate,
  onSaveAll,
  onDeleteArchives,
  onOpenInUnifiedForm,
  onPreviewPrintSurat,
  onNotify,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [deleteTargets, setDeleteTargets] = useState<SuratRecord[]>([]);

  const [form, setForm] = useState<Omit<SuratRecord, 'id'>>(() =>
    createEmptySuratForm(getNextNumber(suratList), tempatSurat)
  );
  const [manualCountOverride, setManualCountOverride] = useState(false);
  const [gelManualOverride, setGelManualOverride] = useState(false);

  const [searchCriteria, setSearchCriteria] = useState<
    'semua' | 'dudi' | 'kota_dudi' | 'gel_pkl' | 'program_keahlian' | 'nomor'
  >('semua');
  const [jenisFilter, setJenisFilter] = useState<
    'semua' | 'permohonan' | 'pengantar' | 'penarikan'
  >('semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [filterDate, setFilterDate] = useState('');

  const autoGelPkl = useMemo(() => {
    return computeChronologicalGelombang({
      dudi: form.dudi,
      tanggalAwal: form.tanggal_awal_pkl,
      plotingList,
      suratList,
      excludeSuratIds: selectedId ? new Set([selectedId]) : undefined,
    });
  }, [form.dudi, form.tanggal_awal_pkl, plotingList, suratList, selectedId]);

  useEffect(() => {
    if (gelManualOverride) return;
    setForm((prev) => (prev.gel_pkl === autoGelPkl ? prev : { ...prev, gel_pkl: autoGelPkl }));
  }, [gelManualOverride, autoGelPkl]);

  const programKeahlianExtraOptions = useMemo(() => {
    const set = new Set<string>();
    suratList.forEach((s) => s.program_keahlian && set.add(s.program_keahlian));
    return Array.from(set).sort(compareIndoAlpha);
  }, [suratList]);

  const autoMatchedCount = useMemo(() => {
    const stage = form.jenis_surat;
    if (stage === 'penarikan') return 0;
    return countMatchingLampiran(
      {
        id: selectedId || undefined,
        dudi: form.dudi,
        gel_pkl: form.gel_pkl,
        tanggal_awal_pkl: form.tanggal_awal_pkl,
        tanggal_akhir_pkl: form.tanggal_akhir_pkl,
        jenis_surat: stage,
      },
      lampiranList,
      stage
    );
  }, [
    selectedId,
    form.dudi,
    form.gel_pkl,
    form.tanggal_awal_pkl,
    form.tanggal_akhir_pkl,
    form.jenis_surat,
    lampiranList,
  ]);

  const displayedCount =
    form.jenis_surat === 'penarikan'
      ? 0
      : manualCountOverride
        ? form.jumlah_siswa_perkelompok
        : autoMatchedCount > 0
          ? autoMatchedCount
          : form.jumlah_siswa_perkelompok;

  const handleDudiChange = (namaDudi: string) => {
    const matchRes = matchDudiWithMaster(namaDudi, dudiList);
    const matched =
      matchRes.matchType === 'exact' || matchRes.matchType === 'normalized'
        ? matchRes.dudi
        : null;
    setForm((prev) => ({
      ...prev,
      dudi: matched ? matched.nama_dudi : namaDudi,
      kota_dudi: matched ? matched.kota_dudi : prev.kota_dudi,
      cq_jabatan: matched ? matched.cq_jabatan : prev.cq_jabatan,
    }));
  };

  const checkedJurusans = useMemo(
    () => parseProgramKeahlianSelections(form.program_keahlian),
    [form.program_keahlian]
  );

  const handleToggleJurusan = (jur: OfficialJurusan) => {
    const next = checkedJurusans.includes(jur)
      ? checkedJurusans.filter((j) => j !== jur)
      : [...checkedJurusans, jur];
    setForm((prev) => ({
      ...prev,
      program_keahlian: formatProgramKeahlianSelections(next),
    }));
  };

  const handleDetectJurusanFromLampiran = () => {
    const linked = getLampiranForSuratRow(
      {
        id: selectedId || undefined,
        dudi: form.dudi,
        gel_pkl: form.gel_pkl,
        tanggal_awal_pkl: form.tanggal_awal_pkl,
        tanggal_akhir_pkl: form.tanggal_akhir_pkl,
        jenis_surat: form.jenis_surat,
      },
      lampiranList,
      form.jenis_surat
    );
    if (linked.length === 0) {
      onNotify('Belum ditemukan data siswa di Lampiran untuk DUDI & gelombang ini.', 'info');
      return;
    }
    const detected = detectOfficialJurusansFromStudents(linked);
    if (detected.length === 0) {
      onNotify('Jurusan siswa di lampiran belum terpetakan ke daftar resmi.', 'info');
      return;
    }
    setForm((prev) => ({
      ...prev,
      program_keahlian: formatProgramKeahlianSelections(detected),
    }));
    onNotify(`Program Keahlian terdeteksi otomatis: ${detected.join(', ')}`, 'success');
  };

  const handleDateChange = (field: 'tanggal_awal_pkl' | 'tanggal_akhir_pkl', val: string) => {
    setForm((prev) => {
      const next = { ...prev, [field]: val };
      const estimated = estimatePeriodeFromDates(next.tanggal_awal_pkl, next.tanggal_akhir_pkl);
      if (estimated) {
        next.periode_pkl = estimated;
      }
      return next;
    });
  };

  const handleSelectRow = (row: SuratRecord) => {
    setSelectedId(row.id);
    setManualCountOverride(true);
    const expectedAuto = computeChronologicalGelombang({
      dudi: row.dudi,
      tanggalAwal: row.tanggal_awal_pkl,
      plotingList,
      suratList,
      excludeSuratIds: new Set([row.id]),
    });
    const loadedGel = (row.gel_pkl || '').trim();
    const isManual =
      Boolean(loadedGel) && (!isStandardGelombangLabel(loadedGel) || loadedGel !== expectedAuto);
    setGelManualOverride(isManual);
    setForm({
      no: row.no,
      gel_pkl: loadedGel || expectedAuto,
      tanggal_surat_permohonan: row.tanggal_surat_permohonan,
      nomor_surat_permohonan: row.nomor_surat_permohonan,
      tanggal_surat_pengantar: row.tanggal_surat_pengantar,
      nomor_surat_pengantar: row.nomor_surat_pengantar,
      tanggal_surat_penarikan: row.tanggal_surat_penarikan || `${tempatSurat}, 10 Desember 2026`,
      nomor_surat_penarikan: row.nomor_surat_penarikan || '400.14.5.3/001/101.6.16.9/2026',
      alamat_dudi: row.alamat_dudi || '',
      cq_jabatan: row.cq_jabatan,
      dudi: row.dudi,
      kota_dudi: row.kota_dudi,
      jumlah_siswa_perkelompok: row.jumlah_siswa_perkelompok,
      tanggal_awal_pkl: row.tanggal_awal_pkl,
      tanggal_akhir_pkl: row.tanggal_akhir_pkl,
      program_keahlian: row.program_keahlian,
      periode_pkl: row.periode_pkl,
      ...(row.jenis_surat ? { jenis_surat: row.jenis_surat } : {}),
      ...(row.narasi_pembuka !== undefined ? { narasi_pembuka: row.narasi_pembuka } : {}),
      ...(row.rincian_kelompok ? { rincian_kelompok: row.rincian_kelompok } : {}),
    });
  };

  const handleApplyNarasiPreset = (preset: PengantarNarasiPresetKey) => {
    const nextNarasi = buildPengantarNarasiPreset(preset, {
      namaSekolah,
      tahunPkl,
      namaDudi: form.dudi,
    });
    setForm((p) => ({ ...p, narasi_pembuka: nextNarasi }));
  };

  const handleClear = () => {
    setSelectedId(null);
    setManualCountOverride(false);
    setGelManualOverride(false);
    setForm(createEmptySuratForm(getNextNumber(suratList), tempatSurat));
  };

  const handleAdd = () => {
    if (!form.dudi.trim()) {
      onNotify('Nama DUDI wajib diisi sebelum menambah data surat.', 'error');
      return;
    }
    const nextNo = getNextNumber(suratList);
    const cleanForm = { ...form };
    if (cleanForm.jenis_surat === undefined) delete cleanForm.jenis_surat;
    if (cleanForm.narasi_pembuka === undefined) delete cleanForm.narasi_pembuka;
    if (cleanForm.rincian_kelompok === undefined) delete cleanForm.rincian_kelompok;
    if (cleanForm.tanggal_surat_penarikan === undefined) delete cleanForm.tanggal_surat_penarikan;
    if (cleanForm.nomor_surat_penarikan === undefined) delete cleanForm.nomor_surat_penarikan;
    if (cleanForm.alamat_dudi === undefined) delete cleanForm.alamat_dudi;
    if (cleanForm.jenis_surat === 'penarikan') {
      cleanForm.gel_pkl = '-';
      cleanForm.tanggal_awal_pkl = '';
      cleanForm.tanggal_akhir_pkl = '';
      cleanForm.program_keahlian = '';
      cleanForm.periode_pkl = '';
    }
    const newRecord: SuratRecord = {
      id: generateUid('surat'),
      ...cleanForm,
      no: nextNo,
      jumlah_siswa_perkelompok: displayedCount,
    };
    onAdd(newRecord);
    onNotify(`Data surat No. ${nextNo} (${newRecord.dudi}) berhasil ditambahkan.`, 'success');
    setSelectedId(null);
    setManualCountOverride(false);
    setGelManualOverride(false);
    setForm(createEmptySuratForm(nextNo + 1, tempatSurat));
  };

  const handleSave = () => {
    if (!selectedId) {
      onNotify('Pilih baris pada tabel terlebih dahulu untuk menyimpan perubahan.', 'info');
      return;
    }
    if (!form.dudi.trim()) {
      onNotify('Nama DUDI tidak boleh kosong.', 'error');
      return;
    }
    const cleanForm = { ...form };
    if (cleanForm.jenis_surat === undefined) delete cleanForm.jenis_surat;
    if (cleanForm.narasi_pembuka === undefined) delete cleanForm.narasi_pembuka;
    if (cleanForm.rincian_kelompok === undefined) delete cleanForm.rincian_kelompok;
    if (cleanForm.tanggal_surat_penarikan === undefined) delete cleanForm.tanggal_surat_penarikan;
    if (cleanForm.nomor_surat_penarikan === undefined) delete cleanForm.nomor_surat_penarikan;
    if (cleanForm.alamat_dudi === undefined) delete cleanForm.alamat_dudi;
    if (cleanForm.jenis_surat === 'penarikan') {
      cleanForm.gel_pkl = '-';
    }
    const updated: SuratRecord = {
      id: selectedId,
      ...cleanForm,
      no: Number(form.no) || 1,
      jumlah_siswa_perkelompok: displayedCount,
    };
    onUpdate(updated);
    onNotify(`Perubahan data surat No. ${updated.no} (${updated.dudi}) disimpan.`, 'success');
  };

  const getArchiveMeta = (row: SuratRecord) => {
    const inferred = inferSuratStage(row);
    const jenisLabel =
      inferred === 'penarikan'
        ? 'Surat Penarikan'
        : inferred === 'permohonan'
          ? 'Surat Permohonan'
          : inferred === 'pengantar'
            ? 'Surat Pengantar'
            : 'Permohonan & Pengantar';
    const nomor =
      inferred === 'penarikan'
        ? row.nomor_surat_penarikan || '-'
        : inferred === 'permohonan'
          ? row.nomor_surat_permohonan || row.nomor_surat_pengantar || '-'
          : row.nomor_surat_pengantar || row.nomor_surat_permohonan || '-';
    const periodeLabel =
      inferred === 'penarikan'
        ? 'Penarikan Peserta PKL (1 Halaman Resmi)'
        : Array.isArray(row.rincian_kelompok) && row.rincian_kelompok.length > 1
          ? row.rincian_kelompok
              .map((rk) => `${rk.gel_pkl} (${rk.tanggal_awal_pkl} s/d ${rk.tanggal_akhir_pkl})`)
              .join(' · ')
          : `${row.gel_pkl || '-'} · ${row.tanggal_awal_pkl || '-'} s/d ${row.tanggal_akhir_pkl || '-'}`;
    return { inferred, jenisLabel, nomor, periodeLabel };
  };

  const executeDeleteTargets = (targets: SuratRecord[]) => {
    if (targets.length === 0) return;
    const delSet = new Set(targets.map((t) => t.id));
    if (onDeleteArchives) {
      onDeleteArchives(targets.map((t) => t.id));
    } else {
      const remaining = renumberSequential(suratList.filter((s) => !delSet.has(s.id)));
      onSaveAll(remaining);
    }
    setCheckedIds((prev) => prev.filter((id) => !delSet.has(id)));
    if (selectedId && delSet.has(selectedId)) {
      handleClear();
    }
    setDeleteTargets([]);
    onNotify('Arsip surat berhasil dihapus', 'success');
  };

  const handleDeleteSingle = () => {
    if (!selectedId) return;
    const target = suratList.find((s) => s.id === selectedId);
    if (!target) return;
    setDeleteTargets([target]);
  };

  const handleBulkDelete = () => {
    if (checkedIds.length === 0) return;
    const delSet = new Set(checkedIds);
    const targets = suratList.filter((s) => delSet.has(s.id));
    if (targets.length > 0) setDeleteTargets(targets);
  };

  const jenisCounts = useMemo(() => {
    let permohonan = 0;
    let pengantar = 0;
    let penarikan = 0;
    suratList.forEach((item) => {
      const stage = inferSuratStage(item);
      if (stage === 'permohonan') permohonan += 1;
      else if (stage === 'pengantar') pengantar += 1;
      else if (stage === 'penarikan') penarikan += 1;
      else if (stage === 'keduanya') {
        permohonan += 1;
        pengantar += 1;
      }
    });
    return {
      semua: suratList.length,
      permohonan,
      pengantar,
      penarikan,
    };
  }, [suratList]);

  const filteredSurat = useMemo(() => {
    const q = normalizeText(appliedQuery || searchQuery);
    const targetDateObj = filterDate ? parseIndoDate(filterDate) : null;
    const targetDateKey = filterDate ? normalizeIndoDateKey(filterDate) : '';

    return suratList.filter((item) => {
      const stage = inferSuratStage(item);
      if (jenisFilter === 'permohonan' && stage !== 'permohonan' && stage !== 'keduanya') {
        return false;
      }
      if (jenisFilter === 'pengantar' && stage !== 'pengantar' && stage !== 'keduanya') {
        return false;
      }
      if (jenisFilter === 'penarikan' && stage !== 'penarikan') {
        return false;
      }

      if (filterDate) {
        const matchExactDate =
          normalizeIndoDateKey(item.tanggal_awal_pkl) === targetDateKey ||
          normalizeIndoDateKey(item.tanggal_akhir_pkl) === targetDateKey ||
          normalizeIndoDateKey(item.tanggal_surat_pengantar) === targetDateKey ||
          normalizeIndoDateKey(item.tanggal_surat_permohonan) === targetDateKey ||
          normalizeIndoDateKey(item.tanggal_surat_penarikan || '') === targetDateKey;

        let inPklRange = false;
        if (targetDateObj) {
          const s = parseIndoDate(item.tanggal_awal_pkl);
          const e = parseIndoDate(item.tanggal_akhir_pkl);
          if (s && e) {
            const t = new Date(
              targetDateObj.getFullYear(),
              targetDateObj.getMonth(),
              targetDateObj.getDate()
            ).getTime();
            const ts = new Date(s.getFullYear(), s.getMonth(), s.getDate()).getTime();
            const te = new Date(e.getFullYear(), e.getMonth(), e.getDate()).getTime();
            inPklRange = t >= Math.min(ts, te) && t <= Math.max(ts, te);
          }
        }
        if (!matchExactDate && !inPklRange) return false;
      }

      if (!q) return true;
      if (searchCriteria === 'dudi') return normalizeText(item.dudi).includes(q);
      if (searchCriteria === 'kota_dudi') return normalizeText(item.kota_dudi).includes(q);
      if (searchCriteria === 'gel_pkl') return normalizeText(item.gel_pkl).includes(q);
      if (searchCriteria === 'program_keahlian') return normalizeText(item.program_keahlian).includes(q);
      if (searchCriteria === 'nomor') {
        return (
          normalizeText(item.nomor_surat_permohonan).includes(q) ||
          normalizeText(item.nomor_surat_pengantar).includes(q) ||
          normalizeText(item.nomor_surat_penarikan).includes(q)
        );
      }
      return (
        normalizeText(item.dudi).includes(q) ||
        normalizeText(item.alamat_dudi).includes(q) ||
        normalizeText(item.kota_dudi).includes(q) ||
        normalizeText(item.gel_pkl).includes(q) ||
        normalizeText(item.program_keahlian).includes(q) ||
        normalizeText(item.nomor_surat_permohonan).includes(q) ||
        normalizeText(item.nomor_surat_pengantar).includes(q) ||
        normalizeText(item.nomor_surat_penarikan).includes(q)
      );
    });
  }, [suratList, jenisFilter, searchCriteria, searchQuery, appliedQuery, filterDate]);

  const dudiOptions = useMemo(() => {
    const map = new Map<string, string>();
    dudiList.forEach((d) => {
      const k = normalizeText(d.nama_dudi);
      if (k && !map.has(k)) map.set(k, d.nama_dudi);
    });
    suratList.forEach((s) => {
      const k = normalizeText(s.dudi);
      if (k && !map.has(k)) map.set(k, s.dudi);
    });
    return Array.from(map.values()).sort(compareIndoAlpha);
  }, [dudiList, suratList]);

  const toggleCheck = (id: string) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleAllVisible = () => {
    const visIds = filteredSurat.map((s) => s.id);
    const allChecked = visIds.length > 0 && visIds.every((id) => checkedIds.includes(id));
    if (allChecked) {
      const visSet = new Set(visIds);
      setCheckedIds((prev) => prev.filter((id) => !visSet.has(id)));
    } else {
      setCheckedIds((prev) => Array.from(new Set([...prev, ...visIds])));
    }
  };

  return (
    <div className="space-y-6">
      {/* Form Section */}
      <section className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl p-5 soft-shadow">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 mb-5 border-b border-[#E4ECF7]">
          <div>
            <h2 className="text-base font-semibold text-[#1E293B]">
              Riwayat &amp; Edit Manual Database Surat
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              {selectedId
                ? `Mode Edit Baris No. ${form.no} — ubah kolom di bawah lalu klik SAVE, atau klik "Edit di Form Terpadu"`
                : 'Klik salah satu baris tabel di bawah untuk mengedit, atau tambah data baru'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleAdd}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#6C63FF] to-[#7B74FF] hover:from-[#5A52E8] hover:to-[#6C63FF] rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer soft-cta-shadow"
            >
              <Plus className="w-3.5 h-3.5" />
              ADD
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={!selectedId}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#15803D] bg-[#DCFCE7] hover:bg-[#BBF7D0] border border-[#BBF7D0] disabled:bg-[#F8FBFF] disabled:text-[#64748B] disabled:border-[#E2EBF8] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              <Save className="w-3.5 h-3.5" />
              SAVE
            </button>
            <button
              type="button"
              onClick={handleDeleteSingle}
              disabled={!selectedId}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#BE185D] bg-[#FCE7F3] hover:bg-[#FBCFE8] border border-[#FBCFE8] disabled:bg-[#F8FBFF] disabled:text-[#64748B] disabled:border-[#E2EBF8] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              <Trash2 className="w-3.5 h-3.5" />
              DELETE
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#1E293B] bg-[#F8FBFF] hover:bg-[#EEF4FC] border border-[#E2EBF8] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Eraser className="w-3.5 h-3.5" />
              CLEAR
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-1">
            <label className="block text-xs font-medium text-[#1E293B] mb-1">No</label>
            <input
              type="number"
              min={1}
              value={selectedId ? form.no : getNextNumber(suratList)}
              readOnly={!selectedId}
              onChange={(e) => setForm((p) => ({ ...p, no: parseInt(e.target.value, 10) || 1 }))}
              className={`w-full px-3 py-2 text-sm border border-[#E2EBF8] rounded-xl font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF] ${
                selectedId ? 'bg-[#FFFFFF] text-[#1E293B]' : 'bg-[#F8FBFF] text-[#64748B]'
              }`}
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-[#1E293B] mb-1">Jenis Surat</label>
            <select
              value={form.jenis_surat || 'pengantar'}
              onChange={(e) => {
                const nextJenis = e.target.value as JenisSurat;
                setForm((p) => ({
                  ...p,
                  jenis_surat: nextJenis,
                  ...(nextJenis === 'penarikan' && (!p.cq_jabatan || p.cq_jabatan === 'HRD Manager')
                    ? { cq_jabatan: 'Pimpinan' }
                    : {}),
                }));
              }}
              className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
            >
              <option value="pengantar">Pengantar PKL</option>
              <option value="permohonan">Permohonan PKL</option>
              <option value="penarikan">Surat Penarikan</option>
            </select>
          </div>

          {form.jenis_surat === 'penarikan' ? (
            <>
              <div className="md:col-span-4">
                <IndoDateInput
                  label="Tanggal Surat Penarikan"
                  value={form.tanggal_surat_penarikan || ''}
                  onChange={(val) => setForm((p) => ({ ...p, tanggal_surat_penarikan: val }))}
                  placeholder="Madiun, 10 Desember 2026"
                  prefixCity={tempatSurat}
                />
              </div>
              <div className="md:col-span-5">
                <label className="block text-xs font-medium text-[#1E293B] mb-1">
                  Nomor Surat Penarikan
                </label>
                <input
                  type="text"
                  value={form.nomor_surat_penarikan || ''}
                  onChange={(e) => setForm((p) => ({ ...p, nomor_surat_penarikan: e.target.value }))}
                  placeholder="400.14.5.3/001/101.6.16.9/2026"
                  className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                />
              </div>
            </>
          ) : (
            <>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#1E293B] mb-1">Gel PKL</label>
                <GelombangInput
                  value={form.gel_pkl}
                  onChange={(val) => {
                    setGelManualOverride(true);
                    setForm((p) => ({ ...p, gel_pkl: val }));
                  }}
                  autoValue={autoGelPkl}
                  isManualOverride={gelManualOverride}
                  onResetToAuto={() => {
                    setGelManualOverride(false);
                    setForm((p) => ({ ...p, gel_pkl: autoGelPkl }));
                  }}
                  options={GELOMBANG_OPTIONS}
                />
              </div>

              <div className="md:col-span-2">
                <IndoDateInput
                  label="Tanggal Surat Permohonan"
                  value={form.tanggal_surat_permohonan}
                  onChange={(val) => setForm((p) => ({ ...p, tanggal_surat_permohonan: val }))}
                  placeholder="Madiun, 2 Juli 2026"
                  prefixCity={tempatSurat}
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#1E293B] mb-1">
                  Nomor Surat Permohonan
                </label>
                <input
                  type="text"
                  value={form.nomor_surat_permohonan}
                  onChange={(e) => setForm((p) => ({ ...p, nomor_surat_permohonan: e.target.value }))}
                  placeholder="400.14.5/.../101.6.16.9/2026"
                  className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                />
              </div>

              <div className="md:col-span-2">
                <IndoDateInput
                  label="Tanggal Surat Pengantar"
                  value={form.tanggal_surat_pengantar}
                  onChange={(val) => setForm((p) => ({ ...p, tanggal_surat_pengantar: val }))}
                  placeholder="Madiun, 30 November 2026"
                  prefixCity={tempatSurat}
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#1E293B] mb-1">
                  Nomor Surat Pengantar
                </label>
                <input
                  type="text"
                  value={form.nomor_surat_pengantar}
                  onChange={(e) => setForm((p) => ({ ...p, nomor_surat_pengantar: e.target.value }))}
                  placeholder="400.14.5/.../101.6.16.9/2026"
                  className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                />
              </div>
            </>
          )}

          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-[#1E293B] mb-1">
              CQ / Jabatan Pimpinan
            </label>
            <CqCombobox
              value={form.cq_jabatan}
              onChange={(val) => setForm((p) => ({ ...p, cq_jabatan: val }))}
              cqList={cqList}
              placeholder="Pilih / ketik CQ..."
            />
          </div>

          <div className="md:col-span-5">
            <label className="block text-xs font-medium text-[#1E293B] mb-1">DUDI (Industri)</label>
            <input
              list="dudi-options-list"
              type="text"
              value={form.dudi}
              onChange={(e) => handleDudiChange(e.target.value)}
              placeholder="Pilih atau ketik nama DUDI..."
              className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
            />
            <datalist id="dudi-options-list">
              {dudiOptions.map((opt) => (
                <option key={opt} value={opt} />
              ))}
            </datalist>
          </div>

          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-[#1E293B] mb-1">KOTA DUDI</label>
            <input
              type="text"
              value={form.kota_dudi}
              onChange={(e) => setForm((p) => ({ ...p, kota_dudi: e.target.value.toUpperCase() }))}
              className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl uppercase focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
            />
          </div>

          {form.jenis_surat === 'penarikan' ? (
            <>
              <div className="md:col-span-12">
                <label className="block text-xs font-medium text-[#1E293B] mb-1">
                  Alamat / Lokasi Singkat DUDI (Opsional)
                </label>
                <input
                  type="text"
                  value={form.alamat_dudi || ''}
                  onChange={(e) => setForm((p) => ({ ...p, alamat_dudi: e.target.value }))}
                  placeholder="Contoh: Kertosari atau Jl. Raya Ngawi No. 12"
                  className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                />
              </div>

              <div className="md:col-span-12 pt-2 border-t border-[#E4ECF7] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-[#1E293B]">
                    Narasi Surat Penarikan Peserta PKL (Dapat Diedit Manual)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        narasi_pembuka: buildDefaultPenarikanNarasi(
                          buildPenarikanDudiLocation(p.dudi, p.alamat_dudi, p.kota_dudi),
                          namaSekolah
                        ),
                      }))
                    }
                    className="px-2.5 py-1 text-[10.5px] font-medium text-[#15803D] bg-[#DCFCE7] hover:bg-[#BBF7D0] border border-[#BBF7D0] rounded-xl cursor-pointer"
                  >
                    Reset Teks Standar Penarikan
                  </button>
                </div>
                <textarea
                  rows={5}
                  value={
                    form.narasi_pembuka !== undefined
                      ? form.narasi_pembuka
                      : buildDefaultPenarikanNarasi(
                          buildPenarikanDudiLocation(form.dudi, form.alamat_dudi, form.kota_dudi),
                          namaSekolah
                        )
                  }
                  onChange={(e) => setForm((p) => ({ ...p, narasi_pembuka: e.target.value }))}
                  placeholder="Isi narasi Surat Penarikan PKL..."
                  className="w-full px-3 py-2 text-xs leading-relaxed bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                />
              </div>
            </>
          ) : (
            <>
              <div className="md:col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-[#1E293B]">Jumlah Siswa</label>
                  <button
                    type="button"
                    onClick={() => {
                      setManualCountOverride(false);
                      setForm((p) => ({ ...p, jumlah_siswa_perkelompok: autoMatchedCount }));
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6C63FF] hover:text-[#5A52E8] cursor-pointer"
                  >
                    <Calculator className="w-3 h-3" />
                    Auto ({autoMatchedCount})
                  </button>
                </div>
                <input
                  type="number"
                  min={0}
                  value={displayedCount}
                  onChange={(e) => {
                    setManualCountOverride(true);
                    setForm((p) => ({
                      ...p,
                      jumlah_siswa_perkelompok: parseInt(e.target.value, 10) || 0,
                    }));
                  }}
                  className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                />
              </div>

              <div className="md:col-span-2">
                <IndoDateInput
                  label="Tanggal Awal PKL"
                  value={form.tanggal_awal_pkl}
                  onChange={(val) => handleDateChange('tanggal_awal_pkl', val)}
                />
              </div>

              <div className="md:col-span-2">
                <IndoDateInput
                  label="Tanggal Akhir PKL"
                  value={form.tanggal_akhir_pkl}
                  onChange={(val) => handleDateChange('tanggal_akhir_pkl', val)}
                />
              </div>

              <div className="md:col-span-6">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-medium text-[#1E293B]">
                    Program Keahlian (Multi-Jurusan)
                  </label>
                  <button
                    type="button"
                    onClick={handleDetectJurusanFromLampiran}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6C63FF] hover:text-[#5A52E8] cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Auto dari Lampiran
                  </button>
                </div>
                <div className="mb-2">
                  <ProgramKeahlianCombobox
                    value={form.program_keahlian}
                    onChange={(val) => setForm((p) => ({ ...p, program_keahlian: val }))}
                    programKeahlianList={programKeahlianList}
                    extraOptions={programKeahlianExtraOptions}
                    placeholder="Pilih dari daftar, centang jurusan di bawah, atau ketik manual..."
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {OFFICIAL_JURUSAN_OPTIONS.map((jur) => {
                    const active = checkedJurusans.includes(jur);
                    return (
                      <label
                        key={jur}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] rounded-xl border cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#EDE9FE] text-[#6D28D9] border-[#DDD6FE] font-semibold'
                            : 'bg-[#F8FBFF] text-[#64748B] border-[#E2EBF8] hover:bg-[#EDE9FE]/50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={active}
                          onChange={() => handleToggleJurusan(jur)}
                          className="rounded border-[#E2EBF8] accent-[#6C63FF] cursor-pointer"
                        />
                        <span>{jur}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-[#1E293B] mb-1">Periode PKL</label>
                <select
                  value={form.periode_pkl}
                  onChange={(e) => setForm((p) => ({ ...p, periode_pkl: e.target.value }))}
                  className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                >
                  {!PERIODE_PKL_OPTIONS.includes(
                    form.periode_pkl as (typeof PERIODE_PKL_OPTIONS)[number]
                  ) &&
                    form.periode_pkl && (
                      <option value={form.periode_pkl}>{form.periode_pkl}</option>
                    )}
                  {PERIODE_PKL_OPTIONS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              {form.jenis_surat !== 'permohonan' && (
                <div className="md:col-span-12 pt-2 border-t border-[#E4ECF7] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-xs font-medium text-[#1E293B]">
                      Narasi Pembuka Surat Pengantar (Dasar Surat / Email Balasan — Opsional)
                    </label>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleApplyNarasiPreset('default')}
                        className="px-2.5 py-0.5 text-[10.5px] font-medium text-[#1E293B] bg-[#F8FBFF] hover:bg-[#EEF4FC] border border-[#E2EBF8] rounded-lg cursor-pointer"
                      >
                        Default (Umum)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApplyNarasiPreset('surat_balasan')}
                        className="px-2.5 py-0.5 text-[10.5px] font-medium text-[#6D28D9] bg-[#EDE9FE] hover:bg-[#DDD6FE] border border-[#DDD6FE] rounded-lg cursor-pointer"
                      >
                        Dasar Surat Balasan
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApplyNarasiPreset('balasan_email')}
                        className="px-2.5 py-0.5 text-[10.5px] font-medium text-[#15803D] bg-[#DCFCE7] hover:bg-[#BBF7D0] border border-[#BBF7D0] rounded-lg cursor-pointer"
                      >
                        Dasar Balasan Email
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={3}
                    value={
                      form.narasi_pembuka !== undefined
                        ? form.narasi_pembuka
                        : buildDefaultPengantarNarasi(namaSekolah, tahunPkl)
                    }
                    onChange={(e) => setForm((p) => ({ ...p, narasi_pembuka: e.target.value }))}
                    placeholder="Kosongkan atau isi narasi pembuka khusus untuk Surat Pengantar ini..."
                    className="w-full px-3 py-2 text-xs leading-relaxed bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                  />
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {/* Search, Quick Filter Tabs, Bulk Actions & Table Section */}
      <section className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl overflow-hidden soft-shadow">
        {/* 4 Quick Filter Tabs per Jenis Surat */}
        <div className="px-4 py-3 border-b border-[#E4ECF7] bg-[#F8FBFF] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter Jenis Surat">
            {(
              [
                {
                  id: 'semua' as const,
                  label: 'Semua Surat',
                  count: jenisCounts.semua,
                  activeCls: 'bg-[#6C63FF] text-white border-[#6C63FF] soft-cta-shadow',
                  badgeCls: 'bg-white/25 text-white',
                },
                {
                  id: 'permohonan' as const,
                  label: 'Surat Permohonan',
                  count: jenisCounts.permohonan,
                  activeCls: 'bg-[#FEF9C3] text-[#A16207] border-[#FDE047] shadow-xs',
                  badgeCls: 'bg-[#FDE047]/60 text-[#854D0E]',
                },
                {
                  id: 'pengantar' as const,
                  label: 'Surat Pengantar',
                  count: jenisCounts.pengantar,
                  activeCls: 'bg-[#EDE9FE] text-[#6D28D9] border-[#C4B5FD] shadow-xs',
                  badgeCls: 'bg-[#DDD6FE] text-[#5B21B6]',
                },
                {
                  id: 'penarikan' as const,
                  label: 'Surat Penarikan / Pamitan',
                  count: jenisCounts.penarikan,
                  activeCls: 'bg-[#DCFCE7] text-[#15803D] border-[#86EFAC] shadow-xs',
                  badgeCls: 'bg-[#BBF7D0] text-[#166534]',
                },
              ] as const
            ).map((tab) => {
              const isActive = jenisFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setJenisFilter(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border rounded-xl transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? tab.activeCls
                      : 'bg-[#FFFFFF] text-[#64748B] border-[#E2EBF8] hover:bg-[#EEF4FC] hover:text-[#1E293B]'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.5 text-[10.5px] font-mono-tabular rounded-md ${
                      isActive ? tab.badgeCls : 'bg-[#EEF4FC] text-[#1E293B]'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
          <span className="text-[11px] text-[#64748B]">
            Centang kotak di kiri lalu klik <strong>Hapus Terpilih</strong> di kanan bila ingin menghapus arsip.
          </span>
        </div>

        <div className="p-4 border-b border-[#E4ECF7] bg-[#F8FBFF]/80 flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-2.5 flex-1">
            <div className="w-full sm:w-44">
              <label className="block text-xs font-medium text-[#1E293B] mb-1">
                Kriteria Pencarian
              </label>
              <select
                value={searchCriteria}
                onChange={(e) =>
                  setSearchCriteria(
                    e.target.value as
                      | 'semua'
                      | 'dudi'
                      | 'kota_dudi'
                      | 'gel_pkl'
                      | 'program_keahlian'
                      | 'nomor'
                  )
                }
                className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
              >
                <option value="semua">Semua Kriteria</option>
                <option value="dudi">Nama DUDI</option>
                <option value="kota_dudi">Kota DUDI</option>
                <option value="gel_pkl">Gelombang PKL</option>
                <option value="program_keahlian">Program Keahlian</option>
                <option value="nomor">Nomor Surat</option>
              </select>
            </div>

            <div className="flex-1 min-w-[200px]">
              <label className="block text-xs font-medium text-[#1E293B] mb-1">Pencarian</label>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setAppliedQuery(e.target.value);
                }}
                placeholder="Cari DUDI, kota, gelombang, atau nomor..."
                className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
              />
            </div>

            <div className="w-full sm:w-56">
              <IndoDateInput
                label="Filter Tanggal Surat / PKL"
                value={filterDate}
                onChange={setFilterDate}
                placeholder="Pilih tanggal kalender..."
                allowClear
                compact
              />
            </div>

            <button
              type="button"
              onClick={() => setAppliedQuery(searchQuery)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#6C63FF] to-[#7B74FF] hover:from-[#5A52E8] hover:to-[#6C63FF] rounded-xl cursor-pointer soft-cta-shadow transition-all"
            >
              <Search className="w-3.5 h-3.5" />
              CARI
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {checkedIds.length > 0 && (
              <button
                type="button"
                onClick={handleBulkDelete}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#BE185D] bg-[#FCE7F3] hover:bg-[#FBCFE8] border border-[#FBCFE8] rounded-xl cursor-pointer whitespace-nowrap transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Hapus Terpilih ({checkedIds.length})
              </button>
            )}
            {suratList.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#BE185D] bg-[#FCE7F3]/75 hover:bg-[#FCE7F3] border border-[#FBCFE8] rounded-xl cursor-pointer whitespace-nowrap transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Hapus Semua
              </button>
            )}
            <span className="text-xs text-[#64748B] font-mono-tabular py-2">
              {filteredSurat.length} / {suratList.length}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E2EBF8] bg-[#EBF2FC] text-[#1E293B] font-semibold">
                <th className="py-2.5 px-3 w-10 text-center">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua surat tampil"
                    checked={
                      filteredSurat.length > 0 &&
                      filteredSurat.every((s) => checkedIds.includes(s.id))
                    }
                    onChange={toggleAllVisible}
                    className="rounded border-[#E2EBF8] accent-[#6C63FF] cursor-pointer"
                  />
                </th>
                <th className="py-2.5 px-3 w-12 text-right">NO</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Aksi</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Gelombang</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Jenis Surat</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Nomor Surat</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Tanggal Surat</th>
                <th className="py-2.5 px-3 whitespace-nowrap">CQ / Jabatan</th>
                <th className="py-2.5 px-3 min-w-[190px]">DUDI &amp; Kota</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Jml</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Pelaksanaan PKL</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Program Keahlian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4ECF7]">
              {filteredSurat.length === 0 ? (
                <tr>
                  <td colSpan={12} className="py-10 text-center text-[#64748B]">
                    {suratList.length === 0
                      ? 'Riwayat Database Surat kosong.'
                      : 'Tidak ada data surat yang sesuai dengan filter jenis surat atau pencarian saat ini.'}
                  </td>
                </tr>
              ) : (
                filteredSurat.map((row, idx) => {
                  const isSelected = row.id === selectedId;
                  const inferred = inferSuratStage(row);
                  const stageArg =
                    inferred === 'keduanya' || inferred === 'penarikan' ? undefined : inferred;
                  const liveCount =
                    inferred === 'penarikan'
                      ? 0
                      : countMatchingLampiran(row, lampiranList, stageArg);
                  const displayCount =
                    inferred === 'penarikan'
                      ? 0
                      : liveCount > 0
                        ? liveCount
                        : row.jumlah_siswa_perkelompok;
                  return (
                    <tr
                      key={row.id}
                      onClick={() => handleSelectRow(row)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[#EDE9FE]/55 text-[#1E293B]'
                          : idx % 2 === 1
                            ? 'bg-[#F8FBFF]/60 hover:bg-[#F4F8FE] text-[#1E293B]'
                            : 'bg-[#FFFFFF] hover:bg-[#F4F8FE] text-[#1E293B]'
                      }`}
                    >
                      <td
                        className="py-2.5 px-3 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={checkedIds.includes(row.id)}
                          onChange={() => toggleCheck(row.id)}
                          className="rounded border-[#E2EBF8] accent-[#6C63FF] cursor-pointer"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular font-medium">
                        {row.no}
                      </td>
                      <td
                        className="py-2.5 px-3 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenInUnifiedForm(row)}
                            title="Edit surat di Input Terpadu & Preview"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#6D28D9] bg-[#EDE9FE] hover:bg-[#DDD6FE] border border-[#DDD6FE] rounded-lg cursor-pointer transition-colors"
                          >
                            <Edit3 className="w-3 h-3" />
                            Edit
                          </button>
                          {onPreviewPrintSurat && (
                            <button
                              type="button"
                              onClick={() => onPreviewPrintSurat(row)}
                              title="Buka Pratinjau untuk Cetak / Simpan PDF (Mode Cetak Vektor Asli)"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#15803D] bg-[#DCFCE7] hover:bg-[#BBF7D0] border border-[#BBF7D0] rounded-lg cursor-pointer transition-colors"
                            >
                              <Printer className="w-3 h-3" />
                              Cetak / PDF
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap font-medium">
                        <div>{inferred === 'penarikan' ? '-' : row.gel_pkl}</div>
                        {Array.isArray(row.rincian_kelompok) &&
                          row.rincian_kelompok.length > 1 && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.5 text-[9.5px] font-semibold bg-[#E0F2FE] text-[#0369A1] border border-[#BAE6FD] rounded-md">
                              Gabungan {row.rincian_kelompok.length} Kelompok
                            </span>
                          )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10.5px] font-semibold border ${
                            inferred === 'penarikan'
                              ? 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]'
                              : inferred === 'permohonan'
                                ? 'bg-[#FEF9C3] text-[#A16207] border-[#FEF08A]'
                                : inferred === 'pengantar'
                                  ? 'bg-[#EDE9FE] text-[#6D28D9] border-[#DDD6FE]'
                                  : 'bg-[#E0F2FE] text-[#0369A1] border-[#BAE6FD]'
                          }`}
                        >
                          {inferred === 'penarikan'
                            ? 'Surat Penarikan'
                            : inferred === 'permohonan'
                              ? 'Surat Permohonan'
                              : inferred === 'pengantar'
                                ? 'Surat Pengantar'
                                : 'Permohonan & Pengantar'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono-tabular text-[#1E293B]">
                        {inferred === 'penarikan'
                          ? row.nomor_surat_penarikan || '-'
                          : inferred === 'permohonan'
                            ? row.nomor_surat_permohonan || row.nomor_surat_pengantar
                            : row.nomor_surat_pengantar || row.nomor_surat_permohonan}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {inferred === 'penarikan'
                          ? row.tanggal_surat_penarikan || '-'
                          : inferred === 'permohonan'
                            ? row.tanggal_surat_permohonan || row.tanggal_surat_pengantar
                            : row.tanggal_surat_pengantar || row.tanggal_surat_permohonan}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">{row.cq_jabatan}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-[#1E293B]">{row.dudi}</div>
                        <div className="text-[11px] text-[#64748B]">
                          {row.alamat_dudi ? `${row.alamat_dudi} · ` : ''}
                          {row.kota_dudi}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular whitespace-nowrap">
                        {inferred === 'penarikan' ? (
                          <span className="font-semibold text-[#15803D]">1 Hal</span>
                        ) : (
                          <>
                            <span className="font-semibold text-[#1E293B]">{displayCount}</span> Siswa
                          </>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {inferred === 'penarikan' ? (
                          <span className="inline-block px-1.5 py-0.5 text-[10px] font-semibold bg-[#DCFCE7] text-[#15803D] border border-[#BBF7D0] rounded-md">
                            Penarikan Peserta PKL
                          </span>
                        ) : Array.isArray(row.rincian_kelompok) &&
                          row.rincian_kelompok.length > 1 ? (
                          <div className="space-y-0.5 text-[11px]">
                            {row.rincian_kelompok.map((rk, rkIdx) => (
                              <div key={rk.id || rkIdx} className="font-mono-tabular">
                                <span className="font-semibold text-[#6D28D9]">{rk.gel_pkl}:</span>{' '}
                                {rk.tanggal_awal_pkl} s/d {rk.tanggal_akhir_pkl} ({rk.jumlah})
                              </div>
                            ))}
                          </div>
                        ) : (
                          <>
                            {row.tanggal_awal_pkl} s/d {row.tanggal_akhir_pkl}
                          </>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {inferred === 'penarikan'
                          ? row.alamat_dudi || 'Tanpa Lampiran'
                          : row.program_keahlian}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <ConfirmDialog
        isOpen={deleteTargets.length > 0}
        title={
          deleteTargets.length > 1
            ? `Hapus ${deleteTargets.length} Arsip Surat Terpilih`
            : 'Hapus Arsip Surat Permanen'
        }
        message={
          deleteTargets.length === 1
            ? (() => {
                const target = deleteTargets[0];
                const meta = getArchiveMeta(target);
                return (
                  <div className="space-y-2.5">
                    <div className="bg-[#F8FBFF] border border-[#E2EBF8] rounded-xl p-2.5 text-xs space-y-1">
                      <div>
                        <span className="text-[#64748B]">Nomor Surat:</span>{' '}
                        <span className="font-mono-tabular font-semibold text-[#1E293B]">
                          {meta.nomor}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#64748B]">Jenis Surat:</span>{' '}
                        <span className="font-semibold text-[#1E293B]">{meta.jenisLabel}</span>
                      </div>
                      <div>
                        <span className="text-[#64748B]">Nama DUDI:</span>{' '}
                        <span className="font-semibold text-[#1E293B]">{target.dudi}</span>
                      </div>
                      <div>
                        <span className="text-[#64748B]">Gelombang/Periode:</span>{' '}
                        <span className="font-medium text-[#1E293B]">{meta.periodeLabel}</span>
                      </div>
                    </div>
                    <p>
                      Apakah Anda yakin ingin menghapus arsip surat{' '}
                      <strong className="text-[#1E293B]">{meta.nomor}</strong> untuk{' '}
                      <strong className="text-[#1E293B]">{target.dudi}</strong>? Data penyimpanan
                      surat ini akan dihapus permanen dari database sehingga Anda dapat menggantinya
                      dengan surat baru.
                    </p>
                    <p className="text-xs text-[#64748B]">
                      Master Siswa, Master DUDI, dan jadwal Ploting PKL tetap aman dan tidak akan
                      terhapus.
                    </p>
                  </div>
                );
              })()
            : (
              <div className="space-y-2.5">
                <p>
                  Apakah Anda yakin ingin menghapus{' '}
                  <strong className="text-[#1E293B]">{deleteTargets.length} arsip surat</strong>{' '}
                  berikut secara permanen dari database agar dapat diganti dengan surat baru?
                </p>
                <ul className="max-h-40 overflow-y-auto bg-[#F8FBFF] border border-[#E2EBF8] rounded-xl p-2.5 space-y-1.5 text-xs">
                  {deleteTargets.map((t) => {
                    const meta = getArchiveMeta(t);
                    return (
                      <li key={t.id} className="text-[#64748B]">
                        <span className="font-semibold text-[#1E293B]">{meta.jenisLabel}</span> ·{' '}
                        <span className="font-mono-tabular font-semibold">{meta.nomor}</span> —{' '}
                        {t.dudi} ({t.gel_pkl})
                      </li>
                    );
                  })}
                </ul>
                <p className="text-xs text-[#64748B]">
                  Master Siswa, Master DUDI, dan jadwal Ploting PKL tetap aman dan tidak akan
                  terhapus.
                </p>
              </div>
            )
        }
        confirmLabel="Ya, Hapus Arsip"
        onConfirm={() => executeDeleteTargets(deleteTargets)}
        onCancel={() => setDeleteTargets([])}
      />

      <ConfirmDialog
        isOpen={confirmClearAll}
        title="Hapus Semua Riwayat Database Surat"
        message={
          <div className="space-y-2">
            <p>
              Apakah Anda yakin ingin menghapus seluruh{' '}
              <strong className="text-[#1E293B]">{suratList.length} arsip surat</strong> dari
              database? Data penyimpanan seluruh surat ini akan dihapus permanen sehingga Anda dapat
              menggantinya dengan surat baru.
            </p>
            <p className="text-xs text-[#64748B]">
              Master Siswa, Master DUDI, dan jadwal Ploting PKL tetap aman dan tidak akan terhapus.
            </p>
          </div>
        }
        confirmLabel="Ya, Hapus Semua"
        onConfirm={() => {
          if (onDeleteArchives) {
            onDeleteArchives(suratList.map((s) => s.id));
          } else {
            onSaveAll([]);
          }
          setCheckedIds([]);
          handleClear();
          setConfirmClearAll(false);
          onNotify('Arsip surat berhasil dihapus', 'success');
        }}
        onCancel={() => setConfirmClearAll(false)}
      />
    </div>
  );
};
