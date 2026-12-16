import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  Building2,
  Copy,
  Download,
  Eraser,
  FileSpreadsheet,
  GitMerge,
  GraduationCap,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import {
  AppDatabase,
  CqJabatanItem,
  Dudi,
  Gender,
  ProgramKeahlianItem,
  Siswa,
} from '../types';
import {
  downloadCqTemplateExcel,
  downloadDudiTemplateExcel,
  downloadMasterTemplateExcel,
  downloadProgramKeahlianTemplateExcel,
  downloadSiswaTemplateExcel,
  exportDatabaseToExcel,
  ImportedExcelResult,
  parseCqExcelFile,
  parseDudiExcelFile,
  parseMasterExcelFile,
  parseProgramKeahlianExcelFile,
  parseSiswaExcelFile,
} from '../utils/excel';
import {
  mergeCqLists,
  mergeDudiLists,
  mergeProgramKeahlianLists,
  mergeSiswaLists,
} from '../utils/dataMerge';
import { matchDudiWithMaster } from '../utils/dudiMatching';
import {
  compareIndoAlpha,
  generateUid,
  getNextNumber,
  mapStudentJurusanToOfficial,
  normalizeText,
  renumberSequential,
  sortDudiAlphabetical,
} from '../utils/formatters';
import {
  analyzeDuplicateStudents,
  matchesCanonicalStudentIdentity,
} from '../utils/studentDeduplication';
import { ConfirmDialog } from './ConfirmDialog';
import { CqCombobox } from './CqCombobox';
import { ProgramKeahlianCombobox } from './ProgramKeahlianCombobox';

interface MasterDataExcelTabProps {
  db: AppDatabase;
  activeYear?: string;
  onSaveSiswaList: (list: Siswa[]) => void;
  onSaveDudiList: (list: Dudi[]) => void;
  onSaveCqList: (list: CqJabatanItem[]) => void;
  onSaveProgramKeahlianList: (list: ProgramKeahlianItem[]) => void;
  onImportExcelResult: (result: ImportedExcelResult, mode: 'replace' | 'merge') => void;
  onDeduplicateStudents?: () => void;
  onCopyMasterFrom2027?: () => Promise<void>;
  isCopyingFrom2027?: boolean;
  onResetToSeed: () => void;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

type MasterSubView = 'siswa' | 'dudi' | 'cq' | 'program_keahlian';

export const MasterDataExcelTab: React.FC<MasterDataExcelTabProps> = ({
  db,
  activeYear = '2027',
  onSaveSiswaList,
  onSaveDudiList,
  onSaveCqList,
  onSaveProgramKeahlianList,
  onImportExcelResult,
  onDeduplicateStudents,
  onCopyMasterFrom2027,
  isCopyingFrom2027 = false,
  onResetToSeed,
  onNotify,
}) => {
  const [subView, setSubView] = useState<MasterSubView>('siswa');
  const [importMode, setImportMode] = useState<'replace' | 'merge'>('merge');
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
  }>({
    open: false,
    title: '',
    message: '',
    confirmLabel: 'Ya, Hapus',
    onConfirm: () => {},
  });

  const masterFileInputRef = useRef<HTMLInputElement>(null);
  const siswaFileInputRef = useRef<HTMLInputElement>(null);
  const dudiFileInputRef = useRef<HTMLInputElement>(null);
  const cqFileInputRef = useRef<HTMLInputElement>(null);
  const pkFileInputRef = useRef<HTMLInputElement>(null);

  // Bulk Selection States
  const [selectedSiswaIds, setSelectedSiswaIds] = useState<string[]>([]);
  const [selectedDudiIds, setSelectedDudiIds] = useState<string[]>([]);
  const [selectedCqIds, setSelectedCqIds] = useState<string[]>([]);
  const [selectedPkIds, setSelectedPkIds] = useState<string[]>([]);

  // Siswa Form State
  const [editingSiswaId, setEditingSiswaId] = useState<string | null>(null);
  const [siswaSearch, setSiswaSearch] = useState('');
  const [siswaJurusanManual, setSiswaJurusanManual] = useState(false);
  const [siswaForm, setSiswaForm] = useState<Omit<Siswa, 'id' | 'no'>>({
    nama_siswa: '',
    nipd: '',
    ttl: '',
    alamat: '',
    jk: 'L',
    jurusan: 'Teknik Kimia Industri',
    rombel: '',
  });

  // DUDI Form State
  const [editingDudiId, setEditingDudiId] = useState<string | null>(null);
  const [dudiSearch, setDudiSearch] = useState('');
  const [dudiForm, setDudiForm] = useState<Omit<Dudi, 'id' | 'no'>>({
    id_dudi: '',
    nama_dudi: '',
    kota_dudi: '',
    cq_jabatan: 'HRD Manager',
  });

  // CQ Form State
  const [editingCqId, setEditingCqId] = useState<string | null>(null);
  const [cqSearch, setCqSearch] = useState('');
  const [cqJabatanInput, setCqJabatanInput] = useState('');

  // Program Keahlian Form State
  const [editingPkId, setEditingPkId] = useState<string | null>(null);
  const [pkSearch, setPkSearch] = useState('');
  const [pkInput, setPkInput] = useState('');

  // Duplicate Student Analysis (shared with Ploting PKL)
  const duplicateStudentAnalysis = useMemo(
    () => analyzeDuplicateStudents(db.siswa, db.ploting),
    [db.siswa, db.ploting]
  );

  // Filtered Lists
  const filteredSiswa = useMemo(() => {
    const q = normalizeText(siswaSearch);
    if (!q) return db.siswa;
    return db.siswa.filter(
      (s) =>
        normalizeText(s.nama_siswa).includes(q) ||
        normalizeText(s.nipd).includes(q) ||
        normalizeText(s.jurusan).includes(q) ||
        normalizeText(s.rombel).includes(q)
    );
  }, [db.siswa, siswaSearch]);

  const filteredDudi = useMemo(() => {
    const sorted = sortDudiAlphabetical(db.dudi);
    const q = normalizeText(dudiSearch);
    if (!q) return sorted;
    return sorted.filter(
      (d) =>
        normalizeText(d.nama_dudi).includes(q) ||
        normalizeText(d.kota_dudi).includes(q) ||
        normalizeText(d.cq_jabatan).includes(q)
    );
  }, [db.dudi, dudiSearch]);

  const filteredCq = useMemo(() => {
    const q = normalizeText(cqSearch);
    if (!q) return db.cqList;
    return db.cqList.filter((c) => normalizeText(c.cq_jabatan).includes(q));
  }, [db.cqList, cqSearch]);

  const filteredPk = useMemo(() => {
    const q = normalizeText(pkSearch);
    if (!q) return db.programKeahlianList;
    return db.programKeahlianList.filter((p) =>
      normalizeText(p.program_keahlian).includes(q)
    );
  }, [db.programKeahlianList, pkSearch]);

  // Master Full Workbook Import
  const handleMasterFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const result = await parseMasterExcelFile(file);
      if (result.sheetsFound.length === 0) {
        onNotify(
          'Sheet tidak dikenali. Gunakan sheet Data_Siswa, Data_DUDI, Data_CQ, Data_Program_Keahlian, Database_Surat, atau Database_Lampiran.',
          'error'
        );
        return;
      }
      onImportExcelResult(result, importMode);
      onNotify(
        `Berhasil mengimpor (${importMode === 'replace' ? 'Timpa' : 'Gabung'}): ${result.sheetsFound.join(', ')}`,
        'success'
      );
    } catch (err) {
      onNotify(
        `Gagal membaca file Excel: ${err instanceof Error ? err.message : 'Format tidak valid'}`,
        'error'
      );
    } finally {
      e.target.value = '';
    }
  };

  // Individual Uploads with Automatic Continuing Numbering & Deduplication
  const handleUploadSiswa = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const startNo = importMode === 'replace' ? 1 : getNextNumber(db.siswa);
      const parsed = await parseSiswaExcelFile(file, startNo);
      if (parsed.length === 0) {
        onNotify('Tidak ada data siswa yang valid ditemukan di file tersebut.', 'error');
        return;
      }
      const nextList = mergeSiswaLists(db.siswa, parsed, importMode);
      onSaveSiswaList(nextList);
      setSelectedSiswaIds([]);
      onNotify(
        `Berhasil mengimpor ${parsed.length} baris siswa (total tersinkron: ${nextList.length} siswa tanpa duplikat).`,
        'success'
      );
    } catch (err) {
      onNotify(
        `Gagal membaca file Database Siswa: ${err instanceof Error ? err.message : 'Format error'}`,
        'error'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleUploadDudi = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const startNo = importMode === 'replace' ? 1 : getNextNumber(db.dudi);
      const parsed = await parseDudiExcelFile(file, startNo);
      if (parsed.length === 0) {
        onNotify('Tidak ada data DUDI (kolom du_di / KOTA DUDI) yang valid ditemukan.', 'error');
        return;
      }
      const nextList = mergeDudiLists(db.dudi, parsed, importMode);
      onSaveDudiList(nextList);
      setSelectedDudiIds([]);
      onNotify(
        `Berhasil mengimpor ${parsed.length} baris DUDI (${nextList.length} DUDI terurut A–Z otomatis).`,
        'success'
      );
    } catch (err) {
      onNotify(
        `Gagal membaca file Database DUDI: ${err instanceof Error ? err.message : 'Format error'}`,
        'error'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleUploadCq = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const startNo = importMode === 'replace' ? 1 : getNextNumber(db.cqList);
      const parsed = await parseCqExcelFile(file, startNo);
      if (parsed.length === 0) {
        onNotify('Tidak ada data jabatan (kolom jabatan / cq_jabatan) yang valid ditemukan.', 'error');
        return;
      }
      const nextList = mergeCqLists(db.cqList, parsed, importMode);
      onSaveCqList(nextList);
      setSelectedCqIds([]);
      onNotify(`Berhasil mengimpor ${parsed.length} daftar CQ / Jabatan (penomoran otomatis).`, 'success');
    } catch (err) {
      onNotify(
        `Gagal membaca file Database CQ: ${err instanceof Error ? err.message : 'Format error'}`,
        'error'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleUploadPk = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const startNo = importMode === 'replace' ? 1 : getNextNumber(db.programKeahlianList);
      const parsed = await parseProgramKeahlianExcelFile(file, startNo);
      if (parsed.length === 0) {
        onNotify('Tidak ada data Program Keahlian yang valid ditemukan.', 'error');
        return;
      }
      const nextList = mergeProgramKeahlianLists(db.programKeahlianList, parsed, importMode);
      onSaveProgramKeahlianList(nextList);
      setSelectedPkIds([]);
      onNotify(`Berhasil mengimpor ${parsed.length} Program Keahlian (penomoran otomatis).`, 'success');
    } catch (err) {
      onNotify(
        `Gagal membaca file Program Keahlian: ${err instanceof Error ? err.message : 'Format error'}`,
        'error'
      );
    } finally {
      e.target.value = '';
    }
  };

  // =========================================================================
  // CRUD & BULK DELETE HANDLERS
  // =========================================================================

  // 1. Siswa
  const nextSiswaNo = useMemo(() => {
    if (editingSiswaId) {
      return db.siswa.find((s) => s.id === editingSiswaId)?.no || getNextNumber(db.siswa);
    }
    return getNextNumber(db.siswa);
  }, [db.siswa, editingSiswaId]);

  const siswaJurusanExtraOptions = useMemo(() => {
    const set = new Set<string>();
    db.siswa.forEach((s) => s.jurusan && set.add(s.jurusan));
    return Array.from(set).sort(compareIndoAlpha);
  }, [db.siswa]);

  const clearSiswaForm = () => {
    setEditingSiswaId(null);
    setSiswaJurusanManual(false);
    setSiswaForm({
      nama_siswa: '',
      nipd: '',
      ttl: '',
      alamat: '',
      jk: 'L',
      jurusan: 'Teknik Kimia Industri',
      rombel: '',
    });
  };

  const handleAddSiswa = () => {
    if (!siswaForm.nama_siswa.trim()) {
      onNotify('Nama siswa wajib diisi.', 'error');
      return;
    }
    const dup = db.siswa.find((s) => matchesCanonicalStudentIdentity(s, siswaForm));
    if (dup) {
      onNotify(
        `Siswa "${dup.nama_siswa}" (${dup.rombel || '-'} · NIPD ${dup.nipd || '-'}) sudah ada di Master Siswa (No. ${dup.no}). Klik barisnya untuk mengedit.`,
        'info'
      );
      return;
    }
    const nextList = renumberSequential([
      ...db.siswa,
      {
        id: generateUid('siswa'),
        no: getNextNumber(db.siswa),
        ...siswaForm,
        nama_siswa: siswaForm.nama_siswa.trim(),
      },
    ]);
    onSaveSiswaList(nextList);
    onNotify(`Siswa ${siswaForm.nama_siswa.trim()} ditambahkan (No. ${nextList.length}).`, 'success');
    clearSiswaForm();
  };

  const handleUpdateSiswa = () => {
    if (!editingSiswaId) return;
    onSaveSiswaList(
      db.siswa.map((s) =>
        s.id === editingSiswaId ? { id: editingSiswaId, no: s.no, ...siswaForm } : s
      )
    );
    onNotify(`Data siswa ${siswaForm.nama_siswa} diperbarui.`, 'success');
  };

  const handleDeleteSingleSiswa = () => {
    if (!editingSiswaId) return;
    onSaveSiswaList(renumberSequential(db.siswa.filter((s) => s.id !== editingSiswaId)));
    setSelectedSiswaIds((prev) => prev.filter((id) => id !== editingSiswaId));
    onNotify(`Data siswa ${siswaForm.nama_siswa} dihapus.`, 'success');
    clearSiswaForm();
  };

  const handleBulkDeleteSiswa = () => {
    if (selectedSiswaIds.length === 0) return;
    const delSet = new Set(selectedSiswaIds);
    const remaining = renumberSequential(db.siswa.filter((s) => !delSet.has(s.id)));
    onSaveSiswaList(remaining);
    if (editingSiswaId && delSet.has(editingSiswaId)) clearSiswaForm();
    onNotify(`${selectedSiswaIds.length} data siswa berhasil dihapus.`, 'success');
    setSelectedSiswaIds([]);
  };

  // 2. DUDI (Always sorted A-Z)
  const nextDudiNo = useMemo(() => {
    if (editingDudiId) {
      return db.dudi.find((d) => d.id === editingDudiId)?.no || getNextNumber(db.dudi);
    }
    return getNextNumber(db.dudi);
  }, [db.dudi, editingDudiId]);

  const clearDudiForm = () => {
    setEditingDudiId(null);
    setDudiForm({
      id_dudi: '',
      nama_dudi: '',
      kota_dudi: '',
      cq_jabatan: 'HRD Manager',
    });
  };

  const handleAddDudi = () => {
    const cleanName = dudiForm.nama_dudi.trim();
    if (!cleanName) {
      onNotify('Nama DUDI (du_di) wajib diisi.', 'error');
      return;
    }
    const existingMatch = matchDudiWithMaster(cleanName, db.dudi);
    if (
      existingMatch.dudi &&
      (existingMatch.matchType === 'exact' || existingMatch.matchType === 'normalized')
    ) {
      onNotify(
        `DUDI "${existingMatch.dudi.nama_dudi}" sudah terdaftar di Master Database (No. ${existingMatch.dudi.no}). Klik barisnya untuk mengedit.`,
        'info'
      );
      return;
    }
    const nextNo = getNextNumber(db.dudi);
    const nextList = sortDudiAlphabetical([
      ...db.dudi,
      {
        id: generateUid('dudi'),
        no: nextNo,
        id_dudi: dudiForm.id_dudi.trim() || `DUDI-${String(nextNo).padStart(3, '0')}`,
        nama_dudi: cleanName,
        kota_dudi: dudiForm.kota_dudi.trim().toUpperCase(),
        cq_jabatan: dudiForm.cq_jabatan.trim() || 'HRD Manager',
      },
    ]);
    onSaveDudiList(nextList);
    const inserted = nextList.find((d) => compareIndoAlpha(d.nama_dudi, cleanName) === 0);
    onNotify(
      `DUDI ${cleanName} ditambahkan & otomatis diurutkan A–Z (No. ${inserted?.no ?? nextList.length}).`,
      'success'
    );
    clearDudiForm();
  };

  const handleUpdateDudi = () => {
    if (!editingDudiId) return;
    const cleanName = dudiForm.nama_dudi.trim();
    if (!cleanName) {
      onNotify('Nama DUDI tidak boleh kosong.', 'error');
      return;
    }
    const nextList = sortDudiAlphabetical(
      db.dudi.map((d) =>
        d.id === editingDudiId
          ? {
              id: editingDudiId,
              no: d.no,
              id_dudi: dudiForm.id_dudi || d.id_dudi,
              nama_dudi: cleanName,
              kota_dudi: dudiForm.kota_dudi.trim().toUpperCase(),
              cq_jabatan: dudiForm.cq_jabatan.trim() || 'HRD Manager',
            }
          : d
      )
    );
    onSaveDudiList(nextList);
    onNotify(`Data DUDI ${cleanName} diperbarui & diurutkan A–Z.`, 'success');
  };

  const handleDeleteSingleDudi = () => {
    if (!editingDudiId) return;
    onSaveDudiList(sortDudiAlphabetical(db.dudi.filter((d) => d.id !== editingDudiId)));
    setSelectedDudiIds((prev) => prev.filter((id) => id !== editingDudiId));
    onNotify(`Data DUDI ${dudiForm.nama_dudi} dihapus.`, 'success');
    clearDudiForm();
  };

  const handleBulkDeleteDudi = () => {
    if (selectedDudiIds.length === 0) return;
    const delSet = new Set(selectedDudiIds);
    onSaveDudiList(sortDudiAlphabetical(db.dudi.filter((d) => !delSet.has(d.id))));
    if (editingDudiId && delSet.has(editingDudiId)) clearDudiForm();
    onNotify(`${selectedDudiIds.length} data DUDI berhasil dihapus.`, 'success');
    setSelectedDudiIds([]);
  };

  // 3. CQ / Jabatan
  const nextCqNo = useMemo(() => {
    if (editingCqId) {
      return db.cqList.find((c) => c.id === editingCqId)?.no || getNextNumber(db.cqList);
    }
    return getNextNumber(db.cqList);
  }, [db.cqList, editingCqId]);

  const clearCqForm = () => {
    setEditingCqId(null);
    setCqJabatanInput('');
  };

  const handleAddCq = () => {
    if (!cqJabatanInput.trim()) {
      onNotify('Nama jabatan wajib diisi.', 'error');
      return;
    }
    const nextList = renumberSequential([
      ...db.cqList,
      { id: generateUid('cq'), no: getNextNumber(db.cqList), cq_jabatan: cqJabatanInput.trim() },
    ]);
    onSaveCqList(nextList);
    onNotify(`Jabatan "${cqJabatanInput}" ditambahkan (No. ${nextList.length}).`, 'success');
    clearCqForm();
  };

  const handleUpdateCq = () => {
    if (!editingCqId) return;
    onSaveCqList(
      db.cqList.map((c) =>
        c.id === editingCqId ? { id: editingCqId, no: c.no, cq_jabatan: cqJabatanInput.trim() } : c
      )
    );
    onNotify(`Jabatan "${cqJabatanInput}" diperbarui.`, 'success');
  };

  const handleDeleteSingleCq = () => {
    if (!editingCqId) return;
    onSaveCqList(renumberSequential(db.cqList.filter((c) => c.id !== editingCqId)));
    setSelectedCqIds((prev) => prev.filter((id) => id !== editingCqId));
    onNotify(`Jabatan "${cqJabatanInput}" dihapus.`, 'success');
    clearCqForm();
  };

  const handleBulkDeleteCq = () => {
    if (selectedCqIds.length === 0) return;
    const delSet = new Set(selectedCqIds);
    onSaveCqList(renumberSequential(db.cqList.filter((c) => !delSet.has(c.id))));
    if (editingCqId && delSet.has(editingCqId)) clearCqForm();
    onNotify(`${selectedCqIds.length} daftar jabatan berhasil dihapus.`, 'success');
    setSelectedCqIds([]);
  };

  // 4. Program Keahlian
  const nextPkNo = useMemo(() => {
    if (editingPkId) {
      return (
        db.programKeahlianList.find((p) => p.id === editingPkId)?.no ||
        getNextNumber(db.programKeahlianList)
      );
    }
    return getNextNumber(db.programKeahlianList);
  }, [db.programKeahlianList, editingPkId]);

  const clearPkForm = () => {
    setEditingPkId(null);
    setPkInput('');
  };

  const handleAddPk = () => {
    if (!pkInput.trim()) {
      onNotify('Nama Program Keahlian wajib diisi.', 'error');
      return;
    }
    const nextList = renumberSequential([
      ...db.programKeahlianList,
      {
        id: generateUid('pk'),
        no: getNextNumber(db.programKeahlianList),
        program_keahlian: pkInput.trim(),
      },
    ]);
    onSaveProgramKeahlianList(nextList);
    onNotify(`Program Keahlian "${pkInput}" ditambahkan (No. ${nextList.length}).`, 'success');
    clearPkForm();
  };

  const handleUpdatePk = () => {
    if (!editingPkId) return;
    onSaveProgramKeahlianList(
      db.programKeahlianList.map((p) =>
        p.id === editingPkId ? { id: editingPkId, no: p.no, program_keahlian: pkInput.trim() } : p
      )
    );
    onNotify(`Program Keahlian "${pkInput}" diperbarui.`, 'success');
  };

  const handleDeleteSinglePk = () => {
    if (!editingPkId) return;
    onSaveProgramKeahlianList(
      renumberSequential(db.programKeahlianList.filter((p) => p.id !== editingPkId))
    );
    setSelectedPkIds((prev) => prev.filter((id) => id !== editingPkId));
    onNotify(`Program Keahlian "${pkInput}" dihapus.`, 'success');
    clearPkForm();
  };

  const handleBulkDeletePk = () => {
    if (selectedPkIds.length === 0) return;
    const delSet = new Set(selectedPkIds);
    onSaveProgramKeahlianList(
      renumberSequential(db.programKeahlianList.filter((p) => !delSet.has(p.id)))
    );
    if (editingPkId && delSet.has(editingPkId)) clearPkForm();
    onNotify(`${selectedPkIds.length} Program Keahlian berhasil dihapus.`, 'success');
    setSelectedPkIds([]);
  };

  // Toggle selection helpers
  const toggleSelection = (
    id: string,
    selected: string[],
    setSelected: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    setSelected(
      selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]
    );
  };

  const toggleAllVisible = (
    visibleIds: string[],
    selected: string[],
    setSelected: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    const allSelected =
      visibleIds.length > 0 && visibleIds.every((id) => selected.includes(id));
    if (allSelected) {
      const visSet = new Set(visibleIds);
      setSelected(selected.filter((id) => !visSet.has(id)));
    } else {
      setSelected(Array.from(new Set([...selected, ...visibleIds])));
    }
  };

  return (
    <div className="space-y-6">
      {/* Quick Copy Master DUDI & Jurusan from Year 2027 for New Year Workspaces */}
      {activeYear !== '2027' && onCopyMasterFrom2027 && (
        <section className="bg-gradient-to-r from-[#F5F4FF] via-[#F7FAFF] to-[#EEF8F4] border border-[#D9D6FE] rounded-2xl p-4 sm:p-5 soft-shadow">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#6C63FF]">
                <span>Ruang Data Tahun PKL {activeYear}</span>
                <span aria-hidden="true">·</span>
                <span className="text-[#15803D]">Terpisah dari Tahun 2027</span>
              </div>
              <h3 className="text-sm font-bold text-[#1E293B] mt-0.5">
                Butuh daftar mitra DUDI &amp; Jurusan yang sama dengan Tahun 2027?
              </h3>
              <p className="text-xs text-[#475569] mt-0.5 leading-relaxed">
                Salin otomatis daftar Master DUDI, Program Keahlian, dan CQ/Jabatan dari Tahun 2027
                tanpa menyalin data siswa, ploting, ataupun surat lama.
              </p>
            </div>
            <button
              type="button"
              disabled={isCopyingFrom2027}
              onClick={onCopyMasterFrom2027}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-gradient-to-r from-[#6C63FF] to-[#7B74FF] hover:from-[#5A52E8] hover:to-[#6C63FF] rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer soft-cta-shadow disabled:opacity-60"
            >
              {isCopyingFrom2027 ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
              <span>
                {isCopyingFrom2027
                  ? 'Menyalin Data Tahun 2027...'
                  : 'Salin Master DUDI & Jurusan dari Tahun 2027'}
              </span>
            </button>
          </div>
        </section>
      )}

      {/* Global Workbook Backup / Restore Bar */}
      <section className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl p-5 soft-shadow">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 mb-4 border-b border-[#E4ECF7]">
          <div>
            <h2 className="text-base font-semibold text-[#1E293B]">
              Master Database &amp; Manajemen Excel (.xlsx / .csv)
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Nomor urut (No) berjalan otomatis saat input manual maupun impor Excel. Mendukung centang hapus massal dan hapus semua data.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 text-xs text-[#64748B] font-mono-tabular">
            <span>{db.siswa.length} Siswa</span>
            <span aria-hidden="true">·</span>
            <span>{db.dudi.length} DUDI</span>
            <span aria-hidden="true">·</span>
            <span>{db.cqList.length} CQ</span>
            <span aria-hidden="true">·</span>
            <span>{db.programKeahlianList.length} Jurusan</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <input
              ref={masterFileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleMasterFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => masterFileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#6C63FF] to-[#7B74FF] hover:from-[#5A52E8] hover:to-[#6C63FF] rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer soft-cta-shadow"
            >
              <Upload className="w-4 h-4" />
              Import Master Lengkap (.xlsx)
            </button>

            <button
              type="button"
              onClick={() => {
                exportDatabaseToExcel(db);
                onNotify('Seluruh Master Database (.xlsx) berhasil diekspor.', 'success');
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#15803D] bg-[#DCFCE7] hover:bg-[#BBF7D0] border border-[#BBF7D0] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Export Semua ke Excel (.xlsx)
            </button>

            <button
              type="button"
              onClick={() => {
                downloadMasterTemplateExcel();
                onNotify('Template Master Lengkap (.xlsx) berhasil diunduh.', 'info');
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#1E293B] bg-[#F8FBFF] hover:bg-[#EEF4FC] border border-[#E2EBF8] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Template Lengkap
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#F8FBFF] rounded-xl border border-[#E2EBF8]">
              <button
                type="button"
                onClick={() => setImportMode('merge')}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  importMode === 'merge'
                    ? 'bg-[#FFFFFF] text-[#1E293B] shadow-xs border border-[#E2EBF8]'
                    : 'text-[#64748B] hover:text-[#1E293B]'
                }`}
              >
                Import: Lanjutkan No (Gabung)
              </button>
              <button
                type="button"
                onClick={() => setImportMode('replace')}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  importMode === 'replace'
                    ? 'bg-[#FFFFFF] text-[#1E293B] shadow-xs border border-[#E2EBF8]'
                    : 'text-[#64748B] hover:text-[#1E293B]'
                }`}
              >
                Import: Timpa Sheet (Mulai No 1)
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                setConfirmDialog({
                  open: true,
                  title:
                    activeYear === '2027'
                      ? 'Reset Data Contoh Awal'
                      : `Kosongkan Ruang Data Tahun ${activeYear}`,
                  message:
                    activeYear === '2027'
                      ? 'Seluruh database Tahun 2027 akan dikembalikan ke data awal SMKN 3 Kota Madiun (20 siswa, 4 DUDI, 7 CQ, 8 Program Keahlian, dan contoh PT. KENINDO). Lanjutkan?'
                      : `Seluruh data siswa, DUDI, ploting, surat, dan lampiran di Tahun ${activeYear} akan dikosongkan kembali (data Tahun 2027 tetap aman). Lanjutkan?`,
                  confirmLabel:
                    activeYear === '2027' ? 'Ya, Reset Data Contoh' : `Ya, Kosongkan Tahun ${activeYear}`,
                  onConfirm: () => {
                    onResetToSeed();
                    setSelectedSiswaIds([]);
                    setSelectedDudiIds([]);
                    setSelectedCqIds([]);
                    setSelectedPkIds([]);
                    setConfirmDialog((p) => ({ ...p, open: false }));
                    onNotify('Database dikembalikan ke data awal SMKN 3 Kota Madiun.', 'info');
                  },
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#64748B] hover:text-[#BE185D] bg-[#FFFFFF] hover:bg-[#FCE7F3] border border-[#E2EBF8] hover:border-[#FBCFE8] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Data Contoh
            </button>
          </div>
        </div>
      </section>

      {/* 4 Database Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#E2EBF8] pb-2">
        <button
          type="button"
          onClick={() => setSubView('siswa')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-xl border transition-colors cursor-pointer whitespace-nowrap ${
            subView === 'siswa'
              ? 'bg-[#EDE9FE] text-[#6D28D9] border-[#DDD6FE] font-semibold'
              : 'bg-transparent border-transparent text-[#64748B] hover:text-[#1E293B] hover:bg-[#FFFFFF]/70'
          }`}
        >
          <Users className="w-4 h-4" />
          Database Siswa ({db.siswa.length})
        </button>
        <button
          type="button"
          onClick={() => setSubView('dudi')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-xl border transition-colors cursor-pointer whitespace-nowrap ${
            subView === 'dudi'
              ? 'bg-[#EDE9FE] text-[#6D28D9] border-[#DDD6FE] font-semibold'
              : 'bg-transparent border-transparent text-[#64748B] hover:text-[#1E293B] hover:bg-[#FFFFFF]/70'
          }`}
        >
          <Building2 className="w-4 h-4" />
          Database DUDI ({db.dudi.length})
        </button>
        <button
          type="button"
          onClick={() => setSubView('cq')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-xl border transition-colors cursor-pointer whitespace-nowrap ${
            subView === 'cq'
              ? 'bg-[#EDE9FE] text-[#6D28D9] border-[#DDD6FE] font-semibold'
              : 'bg-transparent border-transparent text-[#64748B] hover:text-[#1E293B] hover:bg-[#FFFFFF]/70'
          }`}
        >
          <Briefcase className="w-4 h-4" />
          Database CQ / Jabatan ({db.cqList.length})
        </button>
        <button
          type="button"
          onClick={() => setSubView('program_keahlian')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-xl border transition-colors cursor-pointer whitespace-nowrap ${
            subView === 'program_keahlian'
              ? 'bg-[#EDE9FE] text-[#6D28D9] border-[#DDD6FE] font-semibold'
              : 'bg-transparent border-transparent text-[#64748B] hover:text-[#1E293B] hover:bg-[#FFFFFF]/70'
          }`}
        >
          <GraduationCap className="w-4 h-4" />
          Database Program Keahlian ({db.programKeahlianList.length})
        </button>
      </div>

      {/* TAB 1: DATABASE SISWA */}
      {subView === 'siswa' && (
        <div className="space-y-5">
          {duplicateStudentAnalysis.hasIssues && onDeduplicateStudents && (
            <section className="bg-[#FEF9C3]/85 border border-[#FEF08A] rounded-2xl p-4 space-y-2.5 soft-shadow">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <AlertTriangle className="w-4 h-4 text-[#A16207] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <h3 className="text-xs font-bold text-[#A16207]">
                      Peringatan: Terdeteksi Data Siswa Dobel ({duplicateStudentAnalysis.groups.length} Siswa)
                    </h3>
                    <p className="text-[11px] text-[#A16207]/90 mt-0.5 leading-relaxed">
                      Ditemukan {duplicateStudentAnalysis.extraMasterRowCount} baris siswa ganda di Master Siswa
                      {duplicateStudentAnalysis.unlinkedPlotingCount > 0
                        ? ` dan ${duplicateStudentAnalysis.unlinkedPlotingCount} jadwal ploting terpisah`
                        : ''}
                      . Gabungkan sekarang agar Master Siswa &amp; Ploting PKL rapi menjadi 1 baris per siswa tanpa menghapus gelombang jadwal PKL.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onDeduplicateStudents}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#A16207] bg-[#FFFFFF] hover:bg-[#FEF08A]/50 border border-[#FDE047] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                >
                  <GitMerge className="w-3.5 h-3.5" />
                  Gabungkan &amp; Rapikan Data Dobel Sekarang
                </button>
              </div>
              {duplicateStudentAnalysis.groups.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {duplicateStudentAnalysis.groups.slice(0, 6).map((g, idx) => (
                    <span
                      key={`${g.namaSiswa}_${idx}`}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FFFFFF] border border-[#FEF08A] text-[11px] text-[#1E293B]"
                    >
                      <strong>{g.namaSiswa}</strong>
                      <span className="text-[#64748B] font-mono-tabular">
                        ({g.rombel || '-'}{g.masterRowCount > 1 ? ` · ${g.masterRowCount} baris` : ''})
                      </span>
                    </span>
                  ))}
                </div>
              )}
            </section>
          )}
          <section className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl p-5 soft-shadow">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b border-[#E4ECF7]">
              <div>
                <h3 className="text-sm font-semibold text-[#1E293B]">
                  {editingSiswaId
                    ? `Edit Data Siswa No. ${nextSiswaNo}: ${siswaForm.nama_siswa}`
                    : 'Tambah / Upload Database Siswa'}
                </h3>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  Kolom Excel: No (otomatis), nama_siswa, NIPD, Tempat Lahir, Alamat, JK, JURUSAN, Rombel Saat Ini
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={siswaFileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleUploadSiswa}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => siswaFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#6D28D9] bg-[#EDE9FE] hover:bg-[#DDD6FE] border border-[#DDD6FE] rounded-xl cursor-pointer whitespace-nowrap transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload Excel/CSV Siswa
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadSiswaTemplateExcel();
                    onNotify('Template Database Siswa diunduh.', 'info');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E293B] bg-[#F8FBFF] hover:bg-[#EEF4FC] border border-[#E2EBF8] rounded-xl cursor-pointer whitespace-nowrap transition-colors"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Download Template Siswa
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-1">
                <label className="block text-xs font-medium text-[#1E293B] mb-1">No (Auto)</label>
                <input
                  type="text"
                  readOnly
                  value={nextSiswaNo}
                  className="w-full px-3 py-2 text-sm bg-[#F8FBFF] text-[#64748B] border border-[#E2EBF8] rounded-xl font-mono-tabular"
                />
              </div>
              <div className="md:col-span-4">
                <label className="block text-xs font-medium text-[#1E293B] mb-1">nama_siswa</label>
                <input
                  type="text"
                  value={siswaForm.nama_siswa}
                  onChange={(e) => setSiswaForm((p) => ({ ...p, nama_siswa: e.target.value }))}
                  placeholder="Nama lengkap siswa"
                  className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-[#1E293B] mb-1">NIPD</label>
                <input
                  type="text"
                  value={siswaForm.nipd}
                  onChange={(e) => setSiswaForm((p) => ({ ...p, nipd: e.target.value }))}
                  placeholder="13791/11749.2.9.1"
                  className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                />
              </div>
              <div className="md:col-span-4">
                <label className="block text-xs font-medium text-[#1E293B] mb-1">Tempat Lahir</label>
                <input
                  type="text"
                  value={siswaForm.ttl}
                  onChange={(e) => setSiswaForm((p) => ({ ...p, ttl: e.target.value }))}
                  placeholder="Madiun, 10 Agustus 2009"
                  className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                />
              </div>

              <div className="md:col-span-5">
                <label className="block text-xs font-medium text-[#1E293B] mb-1">Alamat</label>
                <input
                  type="text"
                  value={siswaForm.alamat}
                  onChange={(e) => setSiswaForm((p) => ({ ...p, alamat: e.target.value }))}
                  placeholder="Alamat lengkap siswa"
                  className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                />
              </div>
              <div className="md:col-span-1">
                <label className="block text-xs font-medium text-[#1E293B] mb-1">JK</label>
                <select
                  value={siswaForm.jk}
                  onChange={(e) => setSiswaForm((p) => ({ ...p, jk: e.target.value as Gender }))}
                  className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                >
                  <option value="L">L</option>
                  <option value="P">P</option>
                </select>
              </div>
              <div className="md:col-span-4">
                <label className="block text-xs font-medium text-[#1E293B] mb-1">
                  JURUSAN / PROGRAM KEAHLIAN
                </label>
                <ProgramKeahlianCombobox
                  value={siswaForm.jurusan}
                  onChange={(val) => {
                    setSiswaJurusanManual(true);
                    setSiswaForm((p) => ({ ...p, jurusan: val }));
                  }}
                  programKeahlianList={db.programKeahlianList}
                  extraOptions={siswaJurusanExtraOptions}
                  placeholder="Pilih atau ketik Jurusan / Program Keahlian..."
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#1E293B] mb-1">Rombel Saat Ini</label>
                <input
                  type="text"
                  value={siswaForm.rombel}
                  onChange={(e) => {
                    const val = e.target.value;
                    const mappedJur = !siswaJurusanManual ? mapStudentJurusanToOfficial(val) : null;
                    setSiswaForm((p) => ({
                      ...p,
                      rombel: val,
                      jurusan: mappedJur || p.jurusan,
                    }));
                  }}
                  placeholder="XI TKI 2"
                  className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 mt-4 pt-4 border-t border-[#E4ECF7]">
              <button
                type="button"
                onClick={handleAddSiswa}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#6C63FF] to-[#7B74FF] hover:from-[#5A52E8] hover:to-[#6C63FF] rounded-xl cursor-pointer transition-all soft-cta-shadow"
              >
                <Plus className="w-3.5 h-3.5" />
                ADD
              </button>
              <button
                type="button"
                onClick={handleUpdateSiswa}
                disabled={!editingSiswaId}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#15803D] bg-[#DCFCE7] hover:bg-[#BBF7D0] border border-[#BBF7D0] disabled:bg-[#F8FBFF] disabled:text-[#94A3B8] disabled:border-[#E2EBF8] rounded-xl cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                <Save className="w-3.5 h-3.5" />
                SAVE
              </button>
              <button
                type="button"
                onClick={handleDeleteSingleSiswa}
                disabled={!editingSiswaId}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#BE185D] bg-[#FCE7F3] hover:bg-[#FBCFE8] border border-[#FBCFE8] disabled:bg-[#F8FBFF] disabled:text-[#94A3B8] disabled:border-[#E2EBF8] rounded-xl cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                DELETE
              </button>
              <button
                type="button"
                onClick={clearSiswaForm}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#1E293B] bg-[#F8FBFF] hover:bg-[#EEF4FC] border border-[#E2EBF8] rounded-xl cursor-pointer transition-colors"
              >
                <Eraser className="w-3.5 h-3.5" />
                CLEAR
              </button>
            </div>
          </section>

          <section className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl overflow-hidden soft-shadow">
            <div className="p-4 border-b border-[#E4ECF7] bg-[#F8FBFF]/80 flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={siswaSearch}
                  onChange={(e) => setSiswaSearch(e.target.value)}
                  placeholder="Cari nama siswa, NIPD, jurusan, atau rombel..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedSiswaIds.length > 0 && (
                  <button
                    type="button"
                    onClick={handleBulkDeleteSiswa}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#BE185D] bg-[#FCE7F3] hover:bg-[#FBCFE8] border border-[#FBCFE8] rounded-xl cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus Terpilih ({selectedSiswaIds.length})
                  </button>
                )}
                {db.siswa.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmDialog({
                        open: true,
                        title: 'Hapus Semua Data Siswa',
                        message: `Apakah Anda yakin ingin mengosongkan seluruh ${db.siswa.length} data di Database Siswa? Tindakan ini tidak dapat dibatalkan.`,
                        confirmLabel: 'Ya, Hapus Semua Data',
                        onConfirm: () => {
                          onSaveSiswaList([]);
                          setSelectedSiswaIds([]);
                          clearSiswaForm();
                          setConfirmDialog((p) => ({ ...p, open: false }));
                          onNotify('Seluruh Database Siswa telah dikosongkan.', 'info');
                        },
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#BE185D] bg-[#FCE7F3]/75 hover:bg-[#FCE7F3] border border-[#FBCFE8] rounded-xl cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus Semua Data
                  </button>
                )}
                <span className="text-xs text-[#64748B] font-mono-tabular ml-1">
                  {filteredSiswa.length} / {db.siswa.length}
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
                        aria-label="Pilih semua siswa tampil"
                        checked={
                          filteredSiswa.length > 0 &&
                          filteredSiswa.every((s) => selectedSiswaIds.includes(s.id))
                        }
                        onChange={() =>
                          toggleAllVisible(
                            filteredSiswa.map((s) => s.id),
                            selectedSiswaIds,
                            setSelectedSiswaIds
                          )
                        }
                        className="rounded border-[#E2EBF8] accent-[#6C63FF] cursor-pointer"
                      />
                    </th>
                    <th className="py-2.5 px-3 w-12 text-right">No</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">nama_siswa</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">NIPD</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Tempat Lahir</th>
                    <th className="py-2.5 px-3 min-w-[220px]">Alamat</th>
                    <th className="py-2.5 px-3">JK</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">JURUSAN</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Rombel Saat Ini</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4ECF7]">
                  {filteredSiswa.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-[#64748B]">
                        Database Siswa kosong. Tambahkan manual atau unggah Excel/CSV.
                      </td>
                    </tr>
                  ) : (
                    filteredSiswa.map((row, idx) => (
                      <tr
                        key={row.id}
                        onClick={() => {
                          setEditingSiswaId(row.id);
                          setSiswaJurusanManual(true);
                          setSiswaForm({
                            nama_siswa: row.nama_siswa,
                            nipd: row.nipd,
                            ttl: row.ttl,
                            alamat: row.alamat,
                            jk: row.jk,
                            jurusan: row.jurusan,
                            rombel: row.rombel,
                          });
                        }}
                        className={`cursor-pointer transition-colors ${
                          row.id === editingSiswaId
                            ? 'bg-[#EDE9FE]/55'
                            : idx % 2 === 1
                              ? 'bg-[#F8FBFF]/60 hover:bg-[#F4F8FE]'
                              : 'bg-[#FFFFFF] hover:bg-[#F4F8FE]'
                        }`}
                      >
                        <td
                          className="py-2.5 px-3 text-center"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={selectedSiswaIds.includes(row.id)}
                            onChange={() =>
                              toggleSelection(row.id, selectedSiswaIds, setSelectedSiswaIds)
                            }
                            className="rounded border-[#E2EBF8] accent-[#6C63FF] cursor-pointer"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-tabular text-[#64748B]">{row.no}</td>
                        <td className="py-2.5 px-3 font-medium text-[#1E293B] whitespace-nowrap">
                          {row.nama_siswa}
                        </td>
                        <td className="py-2.5 px-3 font-mono-tabular text-[#64748B] whitespace-nowrap">
                          {row.nipd}
                        </td>
                        <td className="py-2.5 px-3 text-[#64748B] whitespace-nowrap">{row.ttl}</td>
                        <td className="py-2.5 px-3 text-[#64748B]">{row.alamat}</td>
                        <td className="py-2.5 px-3 font-mono-tabular text-[#64748B]">{row.jk}</td>
                        <td className="py-2.5 px-3 text-[#64748B] whitespace-nowrap">{row.jurusan}</td>
                        <td className="py-2.5 px-3 text-[#64748B] whitespace-nowrap">{row.rombel}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: DATABASE DUDI */}
      {subView === 'dudi' && (
        <div className="space-y-5">
          <section className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl p-5 soft-shadow">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b border-[#E2EBF8]">
              <div>
                <h3 className="text-sm font-semibold text-[#1E293B]">
                  {editingDudiId
                    ? `Edit Database DUDI No. ${nextDudiNo}: ${dudiForm.nama_dudi}`
                    : 'Tambah / Upload Database DUDI'}
                </h3>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  Kolom Excel: No (otomatis), du_di (Nama Perusahaan/Instansi), KOTA DUDI
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={dudiFileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleUploadDudi}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => dudiFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#6D28D9] bg-[#EDE9FE] hover:bg-[#DDD6FE] border border-[#DDD6FE] rounded-xl cursor-pointer whitespace-nowrap transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload Excel/CSV DUDI
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadDudiTemplateExcel();
                    onNotify('Template Database DUDI diunduh.', 'info');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E293B] bg-[#F8FBFF] hover:bg-[#EEF4FC] border border-[#E2EBF8] rounded-xl cursor-pointer whitespace-nowrap transition-colors"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#64748B]" />
                  Download Template DUDI
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-1">
                <label className="block text-xs font-medium text-[#64748B] mb-1">No (Auto)</label>
                <input
                  type="text"
                  readOnly
                  value={nextDudiNo}
                  className="w-full px-3 py-2 text-sm bg-[#F8FBFF] text-[#64748B] border border-[#E2EBF8] rounded-xl font-mono-tabular"
                />
              </div>
              <div className="md:col-span-6">
                <label className="block text-xs font-medium text-[#64748B] mb-1">
                  du_di (Nama Perusahaan/Instansi)
                </label>
                <input
                  type="text"
                  value={dudiForm.nama_dudi}
                  onChange={(e) => setDudiForm((p) => ({ ...p, nama_dudi: e.target.value }))}
                  placeholder="PT. KENINDO GRAND SEJAHTERA"
                  className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#64748B] mb-1">KOTA DUDI</label>
                <input
                  type="text"
                  value={dudiForm.kota_dudi}
                  onChange={(e) =>
                    setDudiForm((p) => ({ ...p, kota_dudi: e.target.value.toUpperCase() }))
                  }
                  placeholder="KARANGANYAR"
                  className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl uppercase focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-[#64748B] mb-1">
                  CQ Default (Opsional)
                </label>
                <CqCombobox
                  value={dudiForm.cq_jabatan}
                  onChange={(val) => setDudiForm((p) => ({ ...p, cq_jabatan: val }))}
                  cqList={db.cqList}
                  placeholder="Pilih / ketik CQ default..."
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 mt-4 pt-4 border-t border-[#E2EBF8]">
              <button
                type="button"
                onClick={handleAddDudi}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#6C63FF] to-[#7B74FF] hover:from-[#5A52E8] hover:to-[#6C63FF] rounded-xl soft-cta-shadow cursor-pointer transition-all"
              >
                <Plus className="w-3.5 h-3.5" />
                ADD
              </button>
              <button
                type="button"
                onClick={handleUpdateDudi}
                disabled={!editingDudiId}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#15803D] bg-[#DCFCE7] hover:bg-[#BBF7D0] border border-[#BBF7D0] disabled:bg-[#F8FBFF] disabled:text-[#94A3B8] disabled:border-[#E2EBF8] rounded-xl cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                <Save className="w-3.5 h-3.5" />
                SAVE
              </button>
              <button
                type="button"
                onClick={handleDeleteSingleDudi}
                disabled={!editingDudiId}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#BE185D] bg-[#FCE7F3] hover:bg-[#FBCFE8] border border-[#FBCFE8] disabled:bg-[#F8FBFF] disabled:text-[#94A3B8] disabled:border-[#E2EBF8] rounded-xl cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                DELETE
              </button>
              <button
                type="button"
                onClick={clearDudiForm}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#1E293B] bg-[#F8FBFF] hover:bg-[#EEF4FC] border border-[#E2EBF8] rounded-xl cursor-pointer transition-colors"
              >
                <Eraser className="w-3.5 h-3.5 text-[#64748B]" />
                CLEAR
              </button>
            </div>
          </section>

          <section className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl overflow-hidden soft-shadow">
            <div className="p-4 border-b border-[#E2EBF8] bg-[#F8FBFF] flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={dudiSearch}
                  onChange={(e) => setDudiSearch(e.target.value)}
                  placeholder="Cari nama DUDI atau kota..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedDudiIds.length > 0 && (
                  <button
                    type="button"
                    onClick={handleBulkDeleteDudi}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#BE185D] bg-[#FCE7F3] hover:bg-[#FBCFE8] border border-[#FBCFE8] rounded-xl cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus Terpilih ({selectedDudiIds.length})
                  </button>
                )}
                {db.dudi.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmDialog({
                        open: true,
                        title: 'Hapus Semua Data DUDI',
                        message: `Apakah Anda yakin ingin mengosongkan seluruh ${db.dudi.length} data di Database DUDI?`,
                        confirmLabel: 'Ya, Hapus Semua Data',
                        onConfirm: () => {
                          onSaveDudiList([]);
                          setSelectedDudiIds([]);
                          clearDudiForm();
                          setConfirmDialog((p) => ({ ...p, open: false }));
                          onNotify('Seluruh Database DUDI telah dikosongkan.', 'info');
                        },
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#BE185D] bg-[#FCE7F3] hover:bg-[#FBCFE8] border border-[#FBCFE8] rounded-xl cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus Semua Data
                  </button>
                )}
                <span className="text-xs text-[#64748B] font-mono-tabular ml-1">
                  {filteredDudi.length} / {db.dudi.length}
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
                        aria-label="Pilih semua DUDI tampil"
                        checked={
                          filteredDudi.length > 0 &&
                          filteredDudi.every((d) => selectedDudiIds.includes(d.id))
                        }
                        onChange={() =>
                          toggleAllVisible(
                            filteredDudi.map((d) => d.id),
                            selectedDudiIds,
                            setSelectedDudiIds
                          )
                        }
                        className="rounded border-[#E2EBF8] accent-[#6C63FF] cursor-pointer"
                      />
                    </th>
                    <th className="py-2.5 px-3 w-12 text-right">No</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">du_di</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">KOTA DUDI</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">CQ Default</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2EBF8]/80">
                  {filteredDudi.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-[#64748B]">
                        Database DUDI kosong. Tambahkan manual atau unggah Excel/CSV.
                      </td>
                    </tr>
                  ) : (
                    filteredDudi.map((row, idx) => (
                      <tr
                        key={row.id}
                        onClick={() => {
                          setEditingDudiId(row.id);
                          setDudiForm({
                            id_dudi: row.id_dudi,
                            nama_dudi: row.nama_dudi,
                            kota_dudi: row.kota_dudi,
                            cq_jabatan: row.cq_jabatan,
                          });
                        }}
                        className={`cursor-pointer transition-colors ${
                          row.id === editingDudiId
                            ? 'bg-[#EDE9FE]/55'
                            : idx % 2 === 1
                              ? 'bg-[#F8FBFF]/60 hover:bg-[#F4F8FE]'
                              : 'bg-[#FFFFFF] hover:bg-[#F4F8FE]'
                        }`}
                      >
                        <td
                          className="py-2.5 px-3 text-center"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={selectedDudiIds.includes(row.id)}
                            onChange={() =>
                              toggleSelection(row.id, selectedDudiIds, setSelectedDudiIds)
                            }
                            className="rounded border-[#E2EBF8] accent-[#6C63FF] cursor-pointer"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-tabular text-[#64748B]">{row.no}</td>
                        <td className="py-2.5 px-3 font-medium text-[#1E293B]">{row.nama_dudi}</td>
                        <td className="py-2.5 px-3 text-[#64748B]">{row.kota_dudi}</td>
                        <td className="py-2.5 px-3 text-[#64748B]">{row.cq_jabatan}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: DATABASE CQ / JABATAN PIMPINAN */}
      {subView === 'cq' && (
        <div className="space-y-5">
          <section className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl p-5 soft-shadow">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b border-[#E2EBF8]">
              <div>
                <h3 className="text-sm font-semibold text-[#1E293B]">
                  {editingCqId
                    ? `Edit Jabatan No. ${nextCqNo}: ${cqJabatanInput}`
                    : 'Tambah / Upload Database CQ / Jabatan Pimpinan'}
                </h3>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  Kolom Excel: No (otomatis), jabatan (contoh: Pimpinan HRD, Kepala Bagian Umum, Direktur)
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={cqFileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleUploadCq}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => cqFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#6D28D9] bg-[#EDE9FE] hover:bg-[#DDD6FE] border border-[#DDD6FE] rounded-xl cursor-pointer whitespace-nowrap transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload Excel/CSV CQ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadCqTemplateExcel();
                    onNotify('Template Database CQ / Jabatan diunduh.', 'info');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E293B] bg-[#F8FBFF] hover:bg-[#EEF4FC] border border-[#E2EBF8] rounded-xl cursor-pointer whitespace-nowrap transition-colors"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#64748B]" />
                  Download Template CQ
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#64748B] mb-1">No (Auto)</label>
                <input
                  type="text"
                  readOnly
                  value={nextCqNo}
                  className="w-full px-3 py-2 text-sm bg-[#F8FBFF] text-[#64748B] border border-[#E2EBF8] rounded-xl font-mono-tabular"
                />
              </div>
              <div className="md:col-span-10">
                <label className="block text-xs font-medium text-[#64748B] mb-1">
                  jabatan (CQ / Jabatan Pimpinan)
                </label>
                <input
                  type="text"
                  value={cqJabatanInput}
                  onChange={(e) => setCqJabatanInput(e.target.value)}
                  placeholder="Contoh: Pimpinan HRD / Kepala Bagian Umum / Direktur"
                  className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 mt-4 pt-4 border-t border-[#E2EBF8]">
              <button
                type="button"
                onClick={handleAddCq}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#6C63FF] to-[#7B74FF] hover:from-[#5A52E8] hover:to-[#6C63FF] rounded-xl soft-cta-shadow cursor-pointer transition-all"
              >
                <Plus className="w-3.5 h-3.5" />
                ADD
              </button>
              <button
                type="button"
                onClick={handleUpdateCq}
                disabled={!editingCqId}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#15803D] bg-[#DCFCE7] hover:bg-[#BBF7D0] border border-[#BBF7D0] disabled:bg-[#F8FBFF] disabled:text-[#94A3B8] disabled:border-[#E2EBF8] rounded-xl cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                <Save className="w-3.5 h-3.5" />
                SAVE
              </button>
              <button
                type="button"
                onClick={handleDeleteSingleCq}
                disabled={!editingCqId}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#BE185D] bg-[#FCE7F3] hover:bg-[#FBCFE8] border border-[#FBCFE8] disabled:bg-[#F8FBFF] disabled:text-[#94A3B8] disabled:border-[#E2EBF8] rounded-xl cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                DELETE
              </button>
              <button
                type="button"
                onClick={clearCqForm}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#1E293B] bg-[#F8FBFF] hover:bg-[#EEF4FC] border border-[#E2EBF8] rounded-xl cursor-pointer transition-colors"
              >
                <Eraser className="w-3.5 h-3.5 text-[#64748B]" />
                CLEAR
              </button>
            </div>
          </section>

          <section className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl overflow-hidden soft-shadow">
            <div className="p-4 border-b border-[#E2EBF8] bg-[#F8FBFF] flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={cqSearch}
                  onChange={(e) => setCqSearch(e.target.value)}
                  placeholder="Cari jabatan pimpinan..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedCqIds.length > 0 && (
                  <button
                    type="button"
                    onClick={handleBulkDeleteCq}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#BE185D] bg-[#FCE7F3] hover:bg-[#FBCFE8] border border-[#FBCFE8] rounded-xl cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus Terpilih ({selectedCqIds.length})
                  </button>
                )}
                {db.cqList.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmDialog({
                        open: true,
                        title: 'Hapus Semua Data CQ / Jabatan',
                        message: `Apakah Anda yakin ingin mengosongkan seluruh ${db.cqList.length} data jabatan di Database CQ?`,
                        confirmLabel: 'Ya, Hapus Semua Data',
                        onConfirm: () => {
                          onSaveCqList([]);
                          setSelectedCqIds([]);
                          clearCqForm();
                          setConfirmDialog((p) => ({ ...p, open: false }));
                          onNotify('Seluruh Database CQ / Jabatan telah dikosongkan.', 'info');
                        },
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#BE185D] bg-[#FCE7F3] hover:bg-[#FBCFE8] border border-[#FBCFE8] rounded-xl cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus Semua Data
                  </button>
                )}
                <span className="text-xs text-[#64748B] font-mono-tabular ml-1">
                  {filteredCq.length} / {db.cqList.length}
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
                        aria-label="Pilih semua jabatan tampil"
                        checked={
                          filteredCq.length > 0 &&
                          filteredCq.every((c) => selectedCqIds.includes(c.id))
                        }
                        onChange={() =>
                          toggleAllVisible(
                            filteredCq.map((c) => c.id),
                            selectedCqIds,
                            setSelectedCqIds
                          )
                        }
                        className="rounded border-[#E2EBF8] accent-[#6C63FF] cursor-pointer"
                      />
                    </th>
                    <th className="py-2.5 px-3 w-16 text-right">No</th>
                    <th className="py-2.5 px-3">jabatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2EBF8]/80">
                  {filteredCq.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-10 text-center text-[#64748B]">
                        Database CQ / Jabatan kosong.
                      </td>
                    </tr>
                  ) : (
                    filteredCq.map((row, idx) => (
                      <tr
                        key={row.id}
                        onClick={() => {
                          setEditingCqId(row.id);
                          setCqJabatanInput(row.cq_jabatan);
                        }}
                        className={`cursor-pointer transition-colors ${
                          row.id === editingCqId
                            ? 'bg-[#EDE9FE]/55'
                            : idx % 2 === 1
                              ? 'bg-[#F8FBFF]/60 hover:bg-[#F4F8FE]'
                              : 'bg-[#FFFFFF] hover:bg-[#F4F8FE]'
                        }`}
                      >
                        <td
                          className="py-2.5 px-3 text-center"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={selectedCqIds.includes(row.id)}
                            onChange={() =>
                              toggleSelection(row.id, selectedCqIds, setSelectedCqIds)
                            }
                            className="rounded border-[#E2EBF8] accent-[#6C63FF] cursor-pointer"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-tabular text-[#64748B]">{row.no}</td>
                        <td className="py-2.5 px-3 font-medium text-[#1E293B]">
                          {row.cq_jabatan}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: DATABASE PROGRAM KEAHLIAN */}
      {subView === 'program_keahlian' && (
        <div className="space-y-5">
          <section className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl p-5 soft-shadow">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b border-[#E2EBF8]">
              <div>
                <h3 className="text-sm font-semibold text-[#1E293B]">
                  {editingPkId
                    ? `Edit Program Keahlian No. ${nextPkNo}: ${pkInput}`
                    : 'Tambah / Upload Database Program Keahlian'}
                </h3>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  Kolom Excel: No (otomatis), program_keahlian (contoh: Teknik Kimia Industri, Kimia Analisis, APL)
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={pkFileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleUploadPk}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => pkFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#6D28D9] bg-[#EDE9FE] hover:bg-[#DDD6FE] border border-[#DDD6FE] rounded-xl cursor-pointer whitespace-nowrap transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload Excel/CSV Jurusan
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadProgramKeahlianTemplateExcel();
                    onNotify('Template Database Program Keahlian diunduh.', 'info');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E293B] bg-[#F8FBFF] hover:bg-[#EEF4FC] border border-[#E2EBF8] rounded-xl cursor-pointer whitespace-nowrap transition-colors"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#64748B]" />
                  Download Template Jurusan
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#64748B] mb-1">No (Auto)</label>
                <input
                  type="text"
                  readOnly
                  value={nextPkNo}
                  className="w-full px-3 py-2 text-sm bg-[#F8FBFF] text-[#64748B] border border-[#E2EBF8] rounded-xl font-mono-tabular"
                />
              </div>
              <div className="md:col-span-10">
                <label className="block text-xs font-medium text-[#64748B] mb-1">
                  program_keahlian (Program Keahlian / Jurusan)
                </label>
                <input
                  type="text"
                  value={pkInput}
                  onChange={(e) => setPkInput(e.target.value)}
                  placeholder="Contoh: Teknik Kimia Industri / Kimia Analisis / APL"
                  className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 mt-4 pt-4 border-t border-[#E2EBF8]">
              <button
                type="button"
                onClick={handleAddPk}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#6C63FF] to-[#7B74FF] hover:from-[#5A52E8] hover:to-[#6C63FF] rounded-xl soft-cta-shadow cursor-pointer transition-all"
              >
                <Plus className="w-3.5 h-3.5" />
                ADD
              </button>
              <button
                type="button"
                onClick={handleUpdatePk}
                disabled={!editingPkId}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#15803D] bg-[#DCFCE7] hover:bg-[#BBF7D0] border border-[#BBF7D0] disabled:bg-[#F8FBFF] disabled:text-[#94A3B8] disabled:border-[#E2EBF8] rounded-xl cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                <Save className="w-3.5 h-3.5" />
                SAVE
              </button>
              <button
                type="button"
                onClick={handleDeleteSinglePk}
                disabled={!editingPkId}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#BE185D] bg-[#FCE7F3] hover:bg-[#FBCFE8] border border-[#FBCFE8] disabled:bg-[#F8FBFF] disabled:text-[#94A3B8] disabled:border-[#E2EBF8] rounded-xl cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                DELETE
              </button>
              <button
                type="button"
                onClick={clearPkForm}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#1E293B] bg-[#F8FBFF] hover:bg-[#EEF4FC] border border-[#E2EBF8] rounded-xl cursor-pointer transition-colors"
              >
                <Eraser className="w-3.5 h-3.5 text-[#64748B]" />
                CLEAR
              </button>
            </div>
          </section>

          <section className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl overflow-hidden soft-shadow">
            <div className="p-4 border-b border-[#E2EBF8] bg-[#F8FBFF] flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={pkSearch}
                  onChange={(e) => setPkSearch(e.target.value)}
                  placeholder="Cari program keahlian..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedPkIds.length > 0 && (
                  <button
                    type="button"
                    onClick={handleBulkDeletePk}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#BE185D] bg-[#FCE7F3] hover:bg-[#FBCFE8] border border-[#FBCFE8] rounded-xl cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus Terpilih ({selectedPkIds.length})
                  </button>
                )}
                {db.programKeahlianList.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmDialog({
                        open: true,
                        title: 'Hapus Semua Data Program Keahlian',
                        message: `Apakah Anda yakin ingin mengosongkan seluruh ${db.programKeahlianList.length} Program Keahlian?`,
                        confirmLabel: 'Ya, Hapus Semua Data',
                        onConfirm: () => {
                          onSaveProgramKeahlianList([]);
                          setSelectedPkIds([]);
                          clearPkForm();
                          setConfirmDialog((p) => ({ ...p, open: false }));
                          onNotify('Seluruh Database Program Keahlian telah dikosongkan.', 'info');
                        },
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#BE185D] bg-[#FCE7F3] hover:bg-[#FBCFE8] border border-[#FBCFE8] rounded-xl cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus Semua Data
                  </button>
                )}
                <span className="text-xs text-[#64748B] font-mono-tabular ml-1">
                  {filteredPk.length} / {db.programKeahlianList.length}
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
                        aria-label="Pilih semua jurusan tampil"
                        checked={
                          filteredPk.length > 0 &&
                          filteredPk.every((p) => selectedPkIds.includes(p.id))
                        }
                        onChange={() =>
                          toggleAllVisible(
                            filteredPk.map((p) => p.id),
                            selectedPkIds,
                            setSelectedPkIds
                          )
                        }
                        className="rounded border-[#E2EBF8] accent-[#6C63FF] cursor-pointer"
                      />
                    </th>
                    <th className="py-2.5 px-3 w-16 text-right">No</th>
                    <th className="py-2.5 px-3">program_keahlian</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2EBF8]/80">
                  {filteredPk.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-10 text-center text-[#64748B]">
                        Database Program Keahlian kosong.
                      </td>
                    </tr>
                  ) : (
                    filteredPk.map((row, idx) => (
                      <tr
                        key={row.id}
                        onClick={() => {
                          setEditingPkId(row.id);
                          setPkInput(row.program_keahlian);
                        }}
                        className={`cursor-pointer transition-colors ${
                          row.id === editingPkId
                            ? 'bg-[#EDE9FE]/55'
                            : idx % 2 === 1
                              ? 'bg-[#F8FBFF]/60 hover:bg-[#F4F8FE]'
                              : 'bg-[#FFFFFF] hover:bg-[#F4F8FE]'
                        }`}
                      >
                        <td
                          className="py-2.5 px-3 text-center"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={selectedPkIds.includes(row.id)}
                            onChange={() =>
                              toggleSelection(row.id, selectedPkIds, setSelectedPkIds)
                            }
                            className="rounded border-[#E2EBF8] accent-[#6C63FF] cursor-pointer"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-tabular text-[#64748B]">{row.no}</td>
                        <td className="py-2.5 px-3 font-medium text-[#1E293B]">
                          {row.program_keahlian}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Confirm Clear All Modal */}
      <ConfirmDialog
        isOpen={confirmDialog.open}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmLabel={confirmDialog.confirmLabel}
        onConfirm={confirmDialog.onConfirm}
        onCancel={() => setConfirmDialog((p) => ({ ...p, open: false }))}
      />
    </div>
  );
};
