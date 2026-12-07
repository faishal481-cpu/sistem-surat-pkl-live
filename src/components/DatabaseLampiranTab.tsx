import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Eraser, Plus, Save, Search, Sparkles, Trash2 } from 'lucide-react';
import {
  Dudi,
  Gender,
  LampiranRecord,
  PlotingRecord,
  ProgramKeahlianItem,
  Siswa,
  SuratRecord,
} from '../types';
import { matchDudiWithMaster } from '../utils/dudiMatching';
import {
  compareIndoAlpha,
  computeChronologicalGelombang,
  estimatePeriodeFromDates,
  generateUid,
  getNextNumber,
  isStandardGelombangLabel,
  mapStudentJurusanToOfficial,
  normalizeIndoDateKey,
  normalizeText,
  parseIndoDate,
  PERIODE_PKL_OPTIONS,
  renumberSequential,
} from '../utils/formatters';
import { findScheduleConflicts, ScheduleConflictItem } from '../utils/overlapValidation';
import { ConfirmDialog } from './ConfirmDialog';
import { GelombangInput } from './GelombangInput';
import { IndoDateInput } from './IndoDateInput';
import { ProgramKeahlianCombobox } from './ProgramKeahlianCombobox';
import { ScheduleConflictModal } from './ScheduleConflictModal';

interface DatabaseLampiranTabProps {
  lampiranList: LampiranRecord[];
  siswaList: Siswa[];
  dudiList: Dudi[];
  suratList: SuratRecord[];
  programKeahlianList?: ProgramKeahlianItem[];
  plotingList?: PlotingRecord[];
  onAdd: (record: LampiranRecord) => void;
  onUpdate: (record: LampiranRecord) => void;
  onSaveAll: (nextList: LampiranRecord[]) => void;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const GELOMBANG_OPTIONS = ['Gel 1', 'Gel 2', 'Gel 3', 'Gel 4', 'Gel 5', 'Gel 6', 'Khusus'];

function createEmptyLampiranForm(nextNo: number): Omit<LampiranRecord, 'id'> {
  return {
    no: nextNo,
    gel_pkl: 'Gel 1',
    nama_siswa: '',
    nipd: '',
    ttl: '',
    alamat: '',
    jk: 'L',
    jurusan: '',
    rombel: '',
    dudi: '',
    kota_dudi: '',
    tanggal_awal_pkl: '',
    tanggal_akhir_pkl: '',
    periode_pkl: 'Periode 3 (tiga) bulan',
  };
}

export const DatabaseLampiranTab: React.FC<DatabaseLampiranTabProps> = ({
  lampiranList,
  siswaList,
  dudiList,
  suratList,
  programKeahlianList = [],
  plotingList = [],
  onAdd,
  onUpdate,
  onSaveAll,
  onNotify,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const [form, setForm] = useState<Omit<LampiranRecord, 'id'>>(() =>
    createEmptyLampiranForm(getNextNumber(lampiranList))
  );
  const [gelManualOverride, setGelManualOverride] = useState(false);
  const [jurusanManualOverride, setJurusanManualOverride] = useState(false);
  const [siswaSearchDropdown, setSiswaSearchDropdown] = useState('');
  const [showSiswaDropdown, setShowSiswaDropdown] = useState(false);

  const [searchCriteria, setSearchCriteria] = useState<
    'semua' | 'nama_siswa' | 'dudi' | 'kota_dudi' | 'gel_pkl' | 'jurusan'
  >('semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [pendingAction, setPendingAction] = useState<'add' | 'save' | null>(null);
  const [modalConflicts, setModalConflicts] = useState<ScheduleConflictItem[]>([]);

  const autoGelPkl = useMemo(() => {
    return computeChronologicalGelombang({
      dudi: form.dudi,
      tanggalAwal: form.tanggal_awal_pkl,
      plotingList,
      suratList,
    });
  }, [form.dudi, form.tanggal_awal_pkl, plotingList, suratList]);

  useEffect(() => {
    if (gelManualOverride) return;
    setForm((prev) => (prev.gel_pkl === autoGelPkl ? prev : { ...prev, gel_pkl: autoGelPkl }));
  }, [gelManualOverride, autoGelPkl]);

  const jurusanExtraOptions = useMemo(() => {
    const set = new Set<string>();
    siswaList.forEach((s) => s.jurusan && set.add(s.jurusan));
    lampiranList.forEach((l) => l.jurusan && set.add(l.jurusan));
    return Array.from(set).sort(compareIndoAlpha);
  }, [siswaList, lampiranList]);

  const currentConflicts = useMemo(() => {
    if (!form.nama_siswa.trim() || !form.tanggal_awal_pkl || !form.tanggal_akhir_pkl) {
      return [];
    }
    return findScheduleConflicts({
      candidates: [{ nama_siswa: form.nama_siswa, nipd: form.nipd }],
      startDate: form.tanggal_awal_pkl,
      endDate: form.tanggal_akhir_pkl,
      existingLampiran: lampiranList,
      suratList,
      targetJenisSurat: form.jenis_surat,
      targetDudi: form.dudi,
      targetGelPkl: form.gel_pkl,
      excludeLampiranIds: selectedId ? new Set([selectedId]) : undefined,
    });
  }, [
    form.nama_siswa,
    form.nipd,
    form.tanggal_awal_pkl,
    form.tanggal_akhir_pkl,
    form.jenis_surat,
    form.dudi,
    form.gel_pkl,
    lampiranList,
    suratList,
    selectedId,
  ]);

  const filteredSiswaOptions = useMemo(() => {
    const q = normalizeText(siswaSearchDropdown || form.nama_siswa);
    if (!q) return siswaList.slice(0, 30);
    return siswaList
      .filter(
        (s) =>
          normalizeText(s.nama_siswa).includes(q) ||
          normalizeText(s.nipd).includes(q) ||
          normalizeText(s.rombel).includes(q)
      )
      .slice(0, 30);
  }, [siswaList, siswaSearchDropdown, form.nama_siswa]);

  const matchingSuratTemplates = useMemo(() => {
    if (!form.dudi.trim()) return [];
    return suratList.filter((s) => normalizeText(s.dudi) === normalizeText(form.dudi));
  }, [suratList, form.dudi]);

  const handlePickSiswa = (s: Siswa) => {
    setForm((prev) => ({
      ...prev,
      nama_siswa: s.nama_siswa,
      nipd: s.nipd,
      ttl: s.ttl,
      alamat: s.alamat,
      jk: s.jk,
      jurusan: s.jurusan,
      rombel: s.rombel,
    }));
    setSiswaSearchDropdown(s.nama_siswa);
    setShowSiswaDropdown(false);
  };

  const handleNamaSiswaInput = (val: string) => {
    setSiswaSearchDropdown(val);
    setShowSiswaDropdown(true);
    const exactMatch = siswaList.find((s) => normalizeText(s.nama_siswa) === normalizeText(val));
    if (exactMatch) {
      setForm((prev) => ({
        ...prev,
        nama_siswa: exactMatch.nama_siswa,
        nipd: exactMatch.nipd,
        ttl: exactMatch.ttl,
        alamat: exactMatch.alamat,
        jk: exactMatch.jk,
        jurusan: exactMatch.jurusan,
        rombel: exactMatch.rombel,
      }));
    } else {
      setForm((prev) => ({ ...prev, nama_siswa: val }));
    }
  };

  const handleDudiChange = (namaDudi: string) => {
    const matchRes = matchDudiWithMaster(namaDudi, dudiList);
    const matchedDudi =
      matchRes.matchType === 'exact' || matchRes.matchType === 'normalized'
        ? matchRes.dudi
        : null;
    const targetName = matchedDudi ? matchedDudi.nama_dudi : namaDudi;
    const matchedSurat = suratList.find(
      (s) =>
        normalizeText(s.dudi) === normalizeText(targetName) &&
        normalizeText(s.gel_pkl) === normalizeText(form.gel_pkl)
    );

    setForm((prev) => ({
      ...prev,
      dudi: targetName,
      kota_dudi: matchedDudi ? matchedDudi.kota_dudi : matchedSurat?.kota_dudi || prev.kota_dudi,
      tanggal_awal_pkl: matchedSurat ? matchedSurat.tanggal_awal_pkl : prev.tanggal_awal_pkl,
      tanggal_akhir_pkl: matchedSurat ? matchedSurat.tanggal_akhir_pkl : prev.tanggal_akhir_pkl,
      periode_pkl: matchedSurat ? matchedSurat.periode_pkl : prev.periode_pkl,
    }));
  };

  const handleDateChange = (field: 'tanggal_awal_pkl' | 'tanggal_akhir_pkl', val: string) => {
    setForm((prev) => {
      const next = { ...prev, [field]: val };
      const estimated = estimatePeriodeFromDates(next.tanggal_awal_pkl, next.tanggal_akhir_pkl);
      if (estimated) next.periode_pkl = estimated;
      return next;
    });
  };

  const handleApplySuratTemplate = (tpl: SuratRecord) => {
    setGelManualOverride(
      Boolean(tpl.gel_pkl) && !isStandardGelombangLabel(tpl.gel_pkl)
    );
    setForm((prev) => ({
      ...prev,
      gel_pkl: tpl.gel_pkl,
      dudi: tpl.dudi,
      kota_dudi: tpl.kota_dudi,
      tanggal_awal_pkl: tpl.tanggal_awal_pkl,
      tanggal_akhir_pkl: tpl.tanggal_akhir_pkl,
      periode_pkl: tpl.periode_pkl,
      jenis_surat: tpl.jenis_surat ?? prev.jenis_surat,
      surat_id: tpl.id,
    }));
  };

  const handleSelectRow = (row: LampiranRecord) => {
    setSelectedId(row.id);
    setSiswaSearchDropdown(row.nama_siswa);
    setShowSiswaDropdown(false);
    setJurusanManualOverride(true);
    const expectedAuto = computeChronologicalGelombang({
      dudi: row.dudi,
      tanggalAwal: row.tanggal_awal_pkl,
      plotingList,
      suratList,
    });
    const loadedGel = (row.gel_pkl || '').trim();
    const isManual =
      Boolean(loadedGel) && (!isStandardGelombangLabel(loadedGel) || loadedGel !== expectedAuto);
    setGelManualOverride(isManual);
    setForm({
      no: row.no,
      gel_pkl: loadedGel || expectedAuto,
      nama_siswa: row.nama_siswa,
      nipd: row.nipd,
      ttl: row.ttl,
      alamat: row.alamat,
      jk: row.jk,
      jurusan: row.jurusan,
      rombel: row.rombel,
      dudi: row.dudi,
      kota_dudi: row.kota_dudi,
      tanggal_awal_pkl: row.tanggal_awal_pkl,
      tanggal_akhir_pkl: row.tanggal_akhir_pkl,
      periode_pkl: row.periode_pkl,
      jenis_surat: row.jenis_surat,
      surat_id: row.surat_id,
    });
  };

  const handleClear = () => {
    setSelectedId(null);
    setGelManualOverride(false);
    setJurusanManualOverride(false);
    setSiswaSearchDropdown('');
    setShowSiswaDropdown(false);
    setForm(createEmptyLampiranForm(getNextNumber(lampiranList)));
  };

  const executeAdd = () => {
    const nextNo = getNextNumber(lampiranList);
    const newRecord: LampiranRecord = {
      id: generateUid('lamp'),
      ...form,
      no: nextNo,
    };
    onAdd(newRecord);
    onNotify(
      `${newRecord.nama_siswa} berhasil ditempatkan di ${newRecord.dudi} (${newRecord.gel_pkl}).`,
      'success'
    );
    setSelectedId(null);
    setJurusanManualOverride(false);
    setSiswaSearchDropdown('');
    setForm((prev) => ({
      ...createEmptyLampiranForm(nextNo + 1),
      gel_pkl: prev.gel_pkl,
      dudi: prev.dudi,
      kota_dudi: prev.kota_dudi,
      tanggal_awal_pkl: prev.tanggal_awal_pkl,
      tanggal_akhir_pkl: prev.tanggal_akhir_pkl,
      periode_pkl: prev.periode_pkl,
    }));
  };

  const handleAdd = () => {
    if (!form.nama_siswa.trim() || !form.dudi.trim()) {
      onNotify('Nama Siswa dan DUDI wajib diisi sebelum menambahkan peserta.', 'error');
      return;
    }
    if (currentConflicts.length > 0) {
      setModalConflicts(currentConflicts);
      setPendingAction('add');
      return;
    }
    executeAdd();
  };

  const executeSave = () => {
    if (!selectedId) return;
    const updated: LampiranRecord = {
      id: selectedId,
      ...form,
      no: Number(form.no) || 1,
    };
    onUpdate(updated);
    onNotify(`Data penempatan ${updated.nama_siswa} berhasil diperbarui.`, 'success');
  };

  const handleSave = () => {
    if (!selectedId) {
      onNotify('Pilih baris peserta pada tabel terlebih dahulu untuk menyimpan perubahan.', 'info');
      return;
    }
    if (!form.nama_siswa.trim() || !form.dudi.trim()) {
      onNotify('Nama Siswa dan DUDI tidak boleh kosong.', 'error');
      return;
    }
    if (currentConflicts.length > 0) {
      setModalConflicts(currentConflicts);
      setPendingAction('save');
      return;
    }
    executeSave();
  };

  const handleDeleteSingle = () => {
    if (!selectedId) return;
    const remaining = renumberSequential(lampiranList.filter((l) => l.id !== selectedId));
    onSaveAll(remaining);
    setCheckedIds((prev) => prev.filter((id) => id !== selectedId));
    onNotify(`Peserta ${form.nama_siswa} dihapus dari lampiran.`, 'success');
    setSelectedId(null);
    setSiswaSearchDropdown('');
    setForm(createEmptyLampiranForm(remaining.length + 1));
  };

  const handleBulkDelete = () => {
    if (checkedIds.length === 0) return;
    const delSet = new Set(checkedIds);
    const remaining = renumberSequential(lampiranList.filter((l) => !delSet.has(l.id)));
    onSaveAll(remaining);
    if (selectedId && delSet.has(selectedId)) handleClear();
    onNotify(`${checkedIds.length} peserta lampiran berhasil dihapus.`, 'success');
    setCheckedIds([]);
  };

  const filteredLampiran = useMemo(() => {
    const q = normalizeText(appliedQuery || searchQuery);
    const targetDateObj = filterDate ? parseIndoDate(filterDate) : null;
    const targetDateKey = filterDate ? normalizeIndoDateKey(filterDate) : '';

    return lampiranList.filter((item) => {
      if (filterDate) {
        const matchExact =
          normalizeIndoDateKey(item.tanggal_awal_pkl) === targetDateKey ||
          normalizeIndoDateKey(item.tanggal_akhir_pkl) === targetDateKey;
        let inRange = false;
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
            inRange = t >= Math.min(ts, te) && t <= Math.max(ts, te);
          }
        }
        if (!matchExact && !inRange) return false;
      }

      if (!q) return true;
      if (searchCriteria === 'nama_siswa') return normalizeText(item.nama_siswa).includes(q);
      if (searchCriteria === 'dudi') return normalizeText(item.dudi).includes(q);
      if (searchCriteria === 'kota_dudi') return normalizeText(item.kota_dudi).includes(q);
      if (searchCriteria === 'gel_pkl') return normalizeText(item.gel_pkl).includes(q);
      if (searchCriteria === 'jurusan') return normalizeText(item.jurusan).includes(q);
      return (
        normalizeText(item.nama_siswa).includes(q) ||
        normalizeText(item.nipd).includes(q) ||
        normalizeText(item.dudi).includes(q) ||
        normalizeText(item.kota_dudi).includes(q) ||
        normalizeText(item.gel_pkl).includes(q) ||
        normalizeText(item.jurusan).includes(q) ||
        normalizeText(item.rombel).includes(q)
      );
    });
  }, [lampiranList, searchCriteria, searchQuery, appliedQuery, filterDate]);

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
    const visIds = filteredLampiran.map((l) => l.id);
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
      <section className="bg-[#FBF7F2] border border-[#DFD0BE] rounded-xl p-5 mocha-shadow">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 mb-5 border-b border-[#DFD0BE]">
          <div>
            <h2 className="text-base font-semibold text-[#2B1D14]">
              Riwayat &amp; Edit Manual Database Lampiran (Penempatan Siswa PKL)
            </h2>
            <p className="text-xs text-[#8C7B6B] mt-0.5">
              Pilih nama siswa dari Master Siswa untuk mengisi otomatis data diri siswa, atau klik baris tabel untuk mengedit penempatan.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleAdd}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#F6EFE6] bg-[#A8643A] hover:bg-[#8E512D] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              ADD
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={!selectedId}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-[#E9DCCB] disabled:text-[#8C7B6B] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              <Save className="w-3.5 h-3.5" />
              SAVE
            </button>
            <button
              type="button"
              onClick={handleDeleteSingle}
              disabled={!selectedId}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:bg-[#E9DCCB] disabled:text-[#8C7B6B] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              <Trash2 className="w-3.5 h-3.5" />
              DELETE
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#2B1D14] bg-[#E9DCCB]/60 hover:bg-[#E9DCCB] border border-[#DFD0BE] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Eraser className="w-3.5 h-3.5" />
              CLEAR
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-1">
            <label className="block text-xs font-medium text-[#2B1D14] mb-1">No</label>
            <input
              type="number"
              min={1}
              value={selectedId ? form.no : getNextNumber(lampiranList)}
              readOnly={!selectedId}
              onChange={(e) => setForm((p) => ({ ...p, no: parseInt(e.target.value, 10) || 1 }))}
              className={`w-full px-3 py-2 text-sm border border-[#DFD0BE] rounded-lg font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#A8643A]/20 focus:border-[#A8643A] ${
                selectedId ? 'bg-[#FBF7F2] text-[#2B1D14]' : 'bg-[#E9DCCB]/55 text-[#5C493A]'
              }`}
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-[#2B1D14] mb-1">Gel PKL</label>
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

          <div className="md:col-span-9 relative">
            <label className="block text-xs font-medium text-[#2B1D14] mb-1">
              Nama Siswa (Autocomplete Master Siswa)
            </label>
            <input
              type="text"
              value={form.nama_siswa}
              onFocus={() => setShowSiswaDropdown(true)}
              onBlur={() => setTimeout(() => setShowSiswaDropdown(false), 180)}
              onChange={(e) => handleNamaSiswaInput(e.target.value)}
              placeholder="Ketik atau pilih nama siswa dari Master Siswa..."
              className="w-full px-3 py-2 text-sm bg-[#FBF7F2] text-[#2B1D14] placeholder:text-[#8C7B6B] border border-[#DFD0BE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A8643A]/20 focus:border-[#A8643A]"
            />
            {showSiswaDropdown && filteredSiswaOptions.length > 0 && (
              <div className="absolute z-20 left-0 right-0 mt-1 max-h-60 overflow-y-auto bg-[#FBF7F2] border border-[#DFD0BE] rounded-xl shadow-lg divide-y divide-[#DFD0BE]/60">
                {filteredSiswaOptions.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handlePickSiswa(s);
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-[#EFE4D6] transition-colors flex items-center justify-between gap-4 cursor-pointer"
                  >
                    <div>
                      <div className="text-sm font-medium text-[#2B1D14]">{s.nama_siswa}</div>
                      <div className="text-xs text-[#8C7B6B]">
                        {s.nipd} · {s.jurusan} · {s.rombel}
                      </div>
                    </div>
                    <span className="text-xs font-mono-tabular text-[#8C7B6B] shrink-0">
                      {s.jk}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-[#2B1D14] mb-1">DUDI</label>
            <input
              list="lampiran-dudi-list"
              type="text"
              value={form.dudi}
              onChange={(e) => handleDudiChange(e.target.value)}
              placeholder="Pilih atau ketik nama DUDI..."
              className="w-full px-3 py-2 text-sm bg-[#FBF7F2] text-[#2B1D14] placeholder:text-[#8C7B6B] border border-[#DFD0BE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A8643A]/20 focus:border-[#A8643A]"
            />
            <datalist id="lampiran-dudi-list">
              {dudiOptions.map((opt) => (
                <option key={opt} value={opt} />
              ))}
            </datalist>
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-[#2B1D14] mb-1">KOTA DUDI</label>
            <input
              type="text"
              value={form.kota_dudi}
              onChange={(e) => setForm((p) => ({ ...p, kota_dudi: e.target.value.toUpperCase() }))}
              className="w-full px-3 py-2 text-sm bg-[#FBF7F2] text-[#2B1D14] border border-[#DFD0BE] rounded-lg uppercase focus:outline-none focus:ring-2 focus:ring-[#A8643A]/20 focus:border-[#A8643A]"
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

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-[#2B1D14] mb-1">Periode PKL</label>
            <select
              value={form.periode_pkl}
              onChange={(e) => setForm((p) => ({ ...p, periode_pkl: e.target.value }))}
              className="w-full px-3 py-2 text-sm bg-[#FBF7F2] text-[#2B1D14] border border-[#DFD0BE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A8643A]/20 focus:border-[#A8643A]"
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

          {matchingSuratTemplates.length > 0 && (
            <div className="md:col-span-12 flex flex-wrap items-center gap-2 pt-1 pb-1">
              <span className="inline-flex items-center gap-1 text-xs text-[#5C493A]">
                <Sparkles className="w-3.5 h-3.5 text-[#A8643A]" />
                Salin jadwal dari Database Surat ({form.dudi}):
              </span>
              {matchingSuratTemplates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleApplySuratTemplate(tpl)}
                  className="px-2.5 py-1 text-xs font-medium text-[#8E512D] bg-[#EFE4D6] hover:bg-[#E9DCCB] border border-[#A8643A]/35 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  {tpl.gel_pkl} · {tpl.tanggal_awal_pkl} s/d {tpl.tanggal_akhir_pkl} ({tpl.program_keahlian})
                </button>
              ))}
            </div>
          )}

          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-[#2B1D14] mb-1">NIPD</label>
            <input
              type="text"
              value={form.nipd}
              onChange={(e) => setForm((p) => ({ ...p, nipd: e.target.value }))}
              className="w-full px-3 py-2 text-sm bg-[#F6EFE6]/70 text-[#2B1D14] border border-[#DFD0BE] rounded-lg font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#A8643A]/20 focus:border-[#A8643A]"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-[#2B1D14] mb-1">
              Tempat Lahir (TTL)
            </label>
            <input
              type="text"
              value={form.ttl}
              onChange={(e) => setForm((p) => ({ ...p, ttl: e.target.value }))}
              className="w-full px-3 py-2 text-sm bg-[#F6EFE6]/70 text-[#2B1D14] border border-[#DFD0BE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A8643A]/20 focus:border-[#A8643A]"
            />
          </div>

          <div className="md:col-span-6">
            <label className="block text-xs font-medium text-[#2B1D14] mb-1">Alamat</label>
            <input
              type="text"
              value={form.alamat}
              onChange={(e) => setForm((p) => ({ ...p, alamat: e.target.value }))}
              className="w-full px-3 py-2 text-sm bg-[#F6EFE6]/70 text-[#2B1D14] border border-[#DFD0BE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A8643A]/20 focus:border-[#A8643A]"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-[#2B1D14] mb-1">L / P</label>
            <select
              value={form.jk}
              onChange={(e) => setForm((p) => ({ ...p, jk: e.target.value as Gender }))}
              className="w-full px-3 py-2 text-sm bg-[#F6EFE6]/70 text-[#2B1D14] border border-[#DFD0BE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A8643A]/20 focus:border-[#A8643A]"
            >
              <option value="L">L (Laki-laki)</option>
              <option value="P">P (Perempuan)</option>
            </select>
          </div>

          <div className="md:col-span-6">
            <label className="block text-xs font-medium text-[#2B1D14] mb-1">
              Jurusan / Program Keahlian
            </label>
            <ProgramKeahlianCombobox
              value={form.jurusan}
              onChange={(val) => {
                setJurusanManualOverride(true);
                setForm((p) => ({ ...p, jurusan: val }));
              }}
              programKeahlianList={programKeahlianList}
              extraOptions={jurusanExtraOptions}
              placeholder="Pilih atau ketik Jurusan / Program Keahlian..."
            />
          </div>

          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-[#2B1D14] mb-1">Rombel / Kelas</label>
            <input
              type="text"
              value={form.rombel}
              onChange={(e) => {
                const val = e.target.value;
                const mappedJur = !jurusanManualOverride
                  ? mapStudentJurusanToOfficial(val)
                  : null;
                setForm((p) => ({
                  ...p,
                  rombel: val,
                  jurusan: mappedJur || p.jurusan,
                }));
              }}
              className="w-full px-3 py-2 text-sm bg-[#F6EFE6]/70 text-[#2B1D14] border border-[#DFD0BE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A8643A]/20 focus:border-[#A8643A]"
            />
          </div>

          {currentConflicts.length > 0 && (
            <div className="md:col-span-12 bg-amber-50 border border-amber-300 rounded-lg px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-amber-950">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold">
                  Deteksi Bentrok Jadwal PKL ({currentConflicts.length}):
                </span>{' '}
                {currentConflicts.map((c, i) => (
                  <span key={c.existingRecord.id}>
                    {i > 0 && '; '}
                    Siswa <strong>{c.siswaName}</strong> sudah terdaftar di{' '}
                    <strong>{c.existingRecord.dudi}</strong> ({c.existingRecord.gel_pkl}:{' '}
                    {c.existingRecord.tanggal_awal_pkl} s/d {c.existingRecord.tanggal_akhir_pkl})
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Search, Bulk Actions & Table Section */}
      <section className="bg-[#FBF7F2] border border-[#DFD0BE] rounded-xl overflow-hidden mocha-shadow">
        <div className="p-4 border-b border-[#DFD0BE] bg-[#E9DCCB]/45 flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-2.5 flex-1">
            <div className="w-full sm:w-44">
              <label className="block text-xs font-medium text-[#2B1D14] mb-1">
                Kriteria Pencarian
              </label>
              <select
                value={searchCriteria}
                onChange={(e) =>
                  setSearchCriteria(
                    e.target.value as
                      | 'semua'
                      | 'nama_siswa'
                      | 'dudi'
                      | 'kota_dudi'
                      | 'gel_pkl'
                      | 'jurusan'
                  )
                }
                className="w-full px-3 py-2 text-sm bg-[#FBF7F2] text-[#2B1D14] border border-[#DFD0BE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A8643A]/20 focus:border-[#A8643A]"
              >
                <option value="semua">Semua Kriteria</option>
                <option value="nama_siswa">Nama Siswa</option>
                <option value="dudi">DUDI</option>
                <option value="kota_dudi">Kota DUDI</option>
                <option value="gel_pkl">Gelombang PKL</option>
                <option value="jurusan">Jurusan</option>
              </select>
            </div>

            <div className="flex-1 min-w-[200px]">
              <label className="block text-xs font-medium text-[#2B1D14] mb-1">Pencarian</label>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setAppliedQuery(e.target.value);
                }}
                placeholder="Cari nama siswa, DUDI, kota, gelombang..."
                className="w-full px-3 py-2 text-sm bg-[#FBF7F2] text-[#2B1D14] placeholder:text-[#8C7B6B] border border-[#DFD0BE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A8643A]/20 focus:border-[#A8643A]"
              />
            </div>

            <div className="w-full sm:w-56">
              <IndoDateInput
                label="Filter Tanggal PKL"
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
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#F6EFE6] bg-[#2B1D14] hover:bg-[#432E21] rounded-lg cursor-pointer"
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
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Hapus Terpilih ({checkedIds.length})
              </button>
            )}
            {lampiranList.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Hapus Semua
              </button>
            )}
            <span className="text-xs text-[#8C7B6B] font-mono-tabular py-2">
              {filteredLampiran.length} / {lampiranList.length}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#DFD0BE] bg-[#E9DCCB] text-[#2B1D14] font-semibold">
                <th className="py-2.5 px-3 w-10 text-center">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua peserta tampil"
                    checked={
                      filteredLampiran.length > 0 &&
                      filteredLampiran.every((l) => checkedIds.includes(l.id))
                    }
                    onChange={toggleAllVisible}
                    className="rounded border-[#DFD0BE] accent-[#A8643A] cursor-pointer"
                  />
                </th>
                <th className="py-2.5 px-3 w-12 text-right">NO</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Nama Siswa</th>
                <th className="py-2.5 px-3 whitespace-nowrap">NIPD</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Jurusan / Kelas</th>
                <th className="py-2.5 px-3 whitespace-nowrap">L/P</th>
                <th className="py-2.5 px-3 min-w-[180px]">DUDI &amp; Kota</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Tanggal Awal</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Tanggal Akhir</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Gel</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Periode</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DFD0BE]/80">
              {filteredLampiran.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-10 text-center text-[#8C7B6B]">
                    Riwayat Database Lampiran kosong.
                  </td>
                </tr>
              ) : (
                filteredLampiran.map((row, idx) => {
                  const isSelected = row.id === selectedId;
                  return (
                    <tr
                      key={row.id}
                      onClick={() => handleSelectRow(row)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[#EFE4D6] text-[#2B1D14]'
                          : idx % 2 === 1
                            ? 'bg-[#F6EFE6]/55 hover:bg-[#EFE4D6] text-[#2B1D14]'
                            : 'bg-[#FBF7F2] hover:bg-[#EFE4D6] text-[#2B1D14]'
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
                          className="rounded border-[#DFD0BE] accent-[#A8643A] cursor-pointer"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular font-medium">
                        {row.no}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap font-medium text-[#2B1D14]">
                        {row.nama_siswa}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono-tabular">
                        {row.nipd}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div>{row.jurusan}</div>
                        <div className="text-[11px] text-[#8C7B6B]">{row.rombel}</div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono-tabular">
                        {row.jk}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-[#2B1D14]">{row.dudi}</div>
                        <div className="text-[11px] text-[#8C7B6B]">{row.kota_dudi}</div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">{row.tanggal_awal_pkl}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap">{row.tanggal_akhir_pkl}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap font-medium">
                        <div>{row.gel_pkl}</div>
                        {row.jenis_surat && (
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-[#8C7B6B]">
                            {row.jenis_surat === 'permohonan' ? 'Permohonan' : 'Pengantar'}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-[#5C493A]">
                        {row.periode_pkl}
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
        isOpen={confirmClearAll}
        title="Hapus Semua Riwayat Database Lampiran"
        message={`Apakah Anda yakin ingin menghapus seluruh ${lampiranList.length} data peserta lampiran dari riwayat?`}
        confirmLabel="Ya, Hapus Semua"
        onConfirm={() => {
          onSaveAll([]);
          setCheckedIds([]);
          handleClear();
          setConfirmClearAll(false);
          onNotify('Seluruh riwayat Database Lampiran telah dikosongkan.', 'info');
        }}
        onCancel={() => setConfirmClearAll(false)}
      />

      <ScheduleConflictModal
        isOpen={pendingAction !== null}
        targetDudi={form.dudi}
        targetStart={form.tanggal_awal_pkl}
        targetEnd={form.tanggal_akhir_pkl}
        conflicts={modalConflicts}
        onCancel={() => {
          setPendingAction(null);
          setModalConflicts([]);
        }}
        onProceed={() => {
          const action = pendingAction;
          setPendingAction(null);
          setModalConflicts([]);
          if (action === 'add') executeAdd();
          else if (action === 'save') executeSave();
        }}
      />
    </div>
  );
};
