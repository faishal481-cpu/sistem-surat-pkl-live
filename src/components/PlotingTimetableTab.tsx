import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CalendarRange,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Download,
  Edit2,
  FileCheck2,
  FilePlus2,
  FileSpreadsheet,
  FilterX,
  GitMerge,
  GripVertical,
  Maximize2,
  Minimize2,
  Plus,
  PlusCircle,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  CqJabatanItem,
  Dudi,
  JenisSurat,
  PlotingDraftPrefill,
  PlotingRecord,
  PlotingStatus,
  ProgramKeahlianItem,
  SchoolSettings,
  Siswa,
  SuratRecord,
} from '../types';
import { mergePlotingLists } from '../utils/dataMerge';
import {
  canonicalizeDudiName,
  findUnregisteredPlotingDudis,
  matchDudiWithMaster,
  UnregisteredPlotingDudiSummary,
} from '../utils/dudiMatching';
import {
  downloadPlotingTemplateExcel,
  exportPlotingMatrixToExcel,
  parsePlotingExcelFile,
  PlotingExcelAutoCorrection,
} from '../utils/excel';
import {
  compareIndoAlpha,
  computeChronologicalGelombang,
  detectOfficialJurusansFromStudents,
  estimatePeriodeFromDates,
  formatProgramKeahlianSelections,
  generateUid,
  getNextNumber,
  isStandardGelombangLabel,
  isoDateToIndo,
  mapStudentJurusanToOfficial,
  normalizeIndoDateKey,
  normalizeText,
  parseIndoDate,
  PERIODE_PKL_OPTIONS,
  renumberSequential,
} from '../utils/formatters';
import {
  auditAllPlotingConflicts,
  findPlotingConflicts,
  isPlotingActiveStatus,
  matchesStudentIdentity,
  PlotingAuditIssue,
  PlotingConflictDetail,
} from '../utils/overlapValidation';
import {
  assignPlotingLanesForYear,
  formatShortIndoRange,
  getPlotingMonthSpanForYear,
  getPlotingStatusMeta,
  getPlotingYears,
  MONTH_FULL_LABELS,
  MONTH_SHORT_LABELS,
  recalculateChronologicalGelombangForDudi,
  shiftPlotingDatesToMonth,
} from '../utils/plotingSync';
import {
  analyzeDuplicateStudents,
  consolidateStudentMatrixGroups,
  matchesCanonicalStudentIdentity,
} from '../utils/studentDeduplication';
import { ConfirmDialog } from './ConfirmDialog';
import { CqCombobox } from './CqCombobox';
import { GelombangInput } from './GelombangInput';
import { IndoDateInput } from './IndoDateInput';
import { ProgramKeahlianCombobox } from './ProgramKeahlianCombobox';
import { SearchableFilterOption, SearchableFilterSelect } from './SearchableFilterSelect';

interface PlotingTimetableTabProps {
  siswaList: Siswa[];
  dudiList: Dudi[];
  cqList: CqJabatanItem[];
  programKeahlianList: ProgramKeahlianItem[];
  plotingList: PlotingRecord[];
  suratList?: SuratRecord[];
  settings: SchoolSettings;
  onSavePlotingList: (
    nextList: PlotingRecord[],
    logSummary?: string,
    logDetail?: string,
    action?: 'CREATE' | 'UPDATE' | 'DELETE' | 'IMPORT'
  ) => void;
  onAddMasterDudiFromPloting: (payload: {
    nama_dudi: string;
    kota_dudi: string;
    cq_jabatan: string;
  }) => void;
  onRemapPlotingDudiToMaster: (rawDudiName: string, targetMasterDudi: Dudi) => void;
  onDeleteStudentCascade: (siswa: Siswa) => void;
  onDeduplicateStudents: () => void;
  onCreateLetterFromPloting: (prefill: Omit<PlotingDraftPrefill, 'nonce'>) => void;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

interface PlotingDragState {
  record: PlotingRecord;
  originRowKey: string;
  spanMonths: number;
  origStartMonthIdx: number;
}

interface PlotingDragHover {
  rowKey: string;
  targetMonthIdx: number;
  previewRangeText: string;
  shiftedStart: string;
  shiftedEnd: string;
  shiftedPeriode: string;
  peerCount: number;
  hasConflict: boolean;
  conflictMsg: string;
}

type PlotingFilterStatus =
  | 'semua'
  | 'sudah'
  | 'belum'
  | 'rencana'
  | 'permohonan'
  | 'pengantar'
  | 'pindah'
  | 'dibatalkan';

const MATRIX_ZOOM_LEVELS = [70, 80, 90, 100, 110, 125] as const;

function findGroupPeerPlotingRecords(
  sourceRecord: PlotingRecord,
  list: PlotingRecord[]
): PlotingRecord[] {
  if (!isPlotingActiveStatus(sourceRecord.status)) {
    return [sourceRecord];
  }
  const targetDudi = normalizeText(sourceRecord.dudi);
  const targetGel = normalizeText(sourceRecord.gel_pkl || 'Gel 1');
  const targetStart = normalizeIndoDateKey(sourceRecord.tanggal_awal_pkl);
  const targetEnd = normalizeIndoDateKey(sourceRecord.tanggal_akhir_pkl);

  const peers = list.filter(
    (p) =>
      isPlotingActiveStatus(p.status) &&
      normalizeText(p.dudi) === targetDudi &&
      normalizeText(p.gel_pkl || 'Gel 1') === targetGel &&
      normalizeIndoDateKey(p.tanggal_awal_pkl) === targetStart &&
      normalizeIndoDateKey(p.tanggal_akhir_pkl) === targetEnd
  );

  if (!peers.some((p) => p.id === sourceRecord.id)) {
    return [sourceRecord, ...peers];
  }
  return peers;
}

interface DudiDateGroupSummary {
  key: string;
  dudi: string;
  kotaDudi: string;
  cqJabatan: string;
  programKeahlian: string;
  tanggalAwal: string;
  tanggalAkhir: string;
  periodePkl: string;
  gelPkl: string;
  records: PlotingRecord[];
  siswaIds: string[];
  hasPengantar: boolean;
  hasPermohonan: boolean;
  hasRencana: boolean;
}

const STATUS_OPTIONS: Array<{ value: PlotingStatus; label: string }> = [
  { value: 'rencana', label: 'Rencana (Draft Ploting)' },
  { value: 'permohonan', label: 'Permohonan (Sudah Diajukan)' },
  { value: 'pengantar', label: 'Aktif / Pengantar (Penempatan Sah)' },
  { value: 'pindah', label: 'Pindah Tempat (Nonaktif)' },
  { value: 'dibatalkan', label: 'Dibatalkan (Nonaktif)' },
];

const GELOMBANG_OPTIONS = ['Gel 1', 'Gel 2', 'Gel 3', 'Gel 4', 'Khusus'];

function getDefaultDatesForMonth(year: number, monthIdx: number): { start: string; end: string } {
  const startDate = new Date(year, monthIdx, 1);
  const endDate = new Date(year, monthIdx + 3, 0);
  const fmtIso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
  return {
    start: isoDateToIndo(fmtIso(startDate)),
    end: isoDateToIndo(fmtIso(endDate)),
  };
}

export const PlotingTimetableTab: React.FC<PlotingTimetableTabProps> = ({
  siswaList,
  dudiList,
  cqList,
  programKeahlianList,
  plotingList,
  suratList = [],
  settings,
  onSavePlotingList,
  onAddMasterDudiFromPloting,
  onRemapPlotingDudiToMaster,
  onDeleteStudentCascade,
  onDeduplicateStudents,
  onCreateLetterFromPloting,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const justDraggedRef = useRef<boolean>(false);

  const availableYears = useMemo(
    () => getPlotingYears(plotingList, settings.tahunPkl),
    [plotingList, settings.tahunPkl]
  );

  const [selectedYear, setSelectedYear] = useState<number>(() => {
    const parsed = parseInt(settings.tahunPkl || '2027', 10);
    return !isNaN(parsed) ? parsed : 2027;
  });

  // Drag-and-Drop State for Matrix Placement Blocks
  const [dragState, setDragState] = useState<PlotingDragState | null>(null);
  const [dragHover, setDragHover] = useState<PlotingDragHover | null>(null);

  // Multi-Criteria Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterSiswaRowKey, setFilterSiswaRowKey] = useState('SEMUA');
  const [filterKelas, setFilterKelas] = useState('SEMUA');
  const [filterJurusan, setFilterJurusan] = useState('SEMUA');
  const [filterDudi, setFilterDudi] = useState('SEMUA');
  const [filterKota, setFilterKota] = useState('SEMUA');
  const [filterBulan, setFilterBulan] = useState<string>('SEMUA');
  const [filterStatus, setFilterStatus] = useState<PlotingFilterStatus>('semua');
  const [showInactiveHistory, setShowInactiveHistory] = useState(true);
  const [showDudiRekap, setShowDudiRekap] = useState(true);
  const [rekapDudiSearch, setRekapDudiSearch] = useState('');

  // Fullscreen & Zoom Controls State
  const [isMatrixFullscreen, setIsMatrixFullscreen] = useState(false);
  const [matrixZoom, setMatrixZoom] = useState<number>(100);

  // Audit Conflict Panel State
  const [auditIssues, setAuditIssues] = useState<PlotingAuditIssue[] | null>(null);

  // Add / Edit Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<PlotingRecord | null>(null);
  const [modalSyncGroupDates, setModalSyncGroupDates] = useState(true);
  const [modalSiswaIds, setModalSiswaIds] = useState<string[]>([]);
  const [modalSiswaSearch, setModalSiswaSearch] = useState('');
  const [modalSiswaKelas, setModalSiswaKelas] = useState('SEMUA');
  const [modalDudi, setModalDudi] = useState('');
  const [modalKotaDudi, setModalKotaDudi] = useState('');
  const [modalCqJabatan, setModalCqJabatan] = useState('HRD Manager');
  const [modalProgramKeahlian, setModalProgramKeahlian] = useState('');
  const [modalPkManualOverride, setModalPkManualOverride] = useState(false);
  const [modalGelPkl, setModalGelPkl] = useState('Gel 1');
  const [modalGelManualOverride, setModalGelManualOverride] = useState(false);
  const [modalTanggalAwal, setModalTanggalAwal] = useState('4 Januari 2027');
  const [modalTanggalAkhir, setModalTanggalAkhir] = useState('30 Maret 2027');
  const [modalPeriodePkl, setModalPeriodePkl] = useState('Periode 3 (tiga) bulan');
  const [modalStatus, setModalStatus] = useState<PlotingStatus>('rencana');
  const [modalCatatan, setModalCatatan] = useState('');
  const [showModalDudiDropdown, setShowModalDudiDropdown] = useState(false);

  // Delete Confirmation State
  const [deleteTarget, setDeleteTarget] = useState<PlotingRecord | null>(null);
  const [deleteStudentTarget, setDeleteStudentTarget] = useState<{
    rowKey: string;
    siswa: Siswa;
    totalPlacements: number;
    activePlacements: number;
  } | null>(null);

  // Import Excel Preview Modal State
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importRows, setImportRows] = useState<PlotingRecord[]>([]);
  const [importAutoCorrections, setImportAutoCorrections] = useState<PlotingExcelAutoCorrection[]>([]);
  const [importUnregisteredDudis, setImportUnregisteredDudis] = useState<string[]>([]);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');

  // Unregistered DUDI Mapping Modal State
  const [remapTarget, setRemapTarget] = useState<UnregisteredPlotingDudiSummary | null>(null);
  const [remapMasterDudiId, setRemapMasterDudiId] = useState<string>('');
  const [remapSearchQuery, setRemapSearchQuery] = useState<string>('');
  const [remapDropdownOpen, setRemapDropdownOpen] = useState<boolean>(false);
  const [remapHighlightedIdx, setRemapHighlightedIdx] = useState<number>(0);
  const remapComboboxRef = useRef<HTMLDivElement | null>(null);

  // Copy & Paste Kotak Penempatan DUDI State
  const [copiedPloting, setCopiedPloting] = useState<PlotingRecord | null>(null);
  const [selectedPlotingId, setSelectedPlotingId] = useState<string | null>(null);
  const [hoveredPlotingRecord, setHoveredPlotingRecord] = useState<PlotingRecord | null>(null);
  const [hoveredRowKey, setHoveredRowKey] = useState<string | null>(null);
  const [selectedPasteRowKeys, setSelectedPasteRowKeys] = useState<string[]>([]);
  const [bulkPasteModalOpen, setBulkPasteModalOpen] = useState(false);
  const [bulkPasteSearch, setBulkPasteSearch] = useState('');
  const [bulkPasteKelas, setBulkPasteKelas] = useState('SEMUA');
  const [pasteConflictReport, setPasteConflictReport] = useState<{
    dudi: string;
    rangeText: string;
    savedCount: number;
    conflicts: Array<{
      siswaName: string;
      rombel: string;
      existingDudi: string;
      overlapRangeText: string;
    }>;
  } | null>(null);
  const [blockContextMenu, setBlockContextMenu] = useState<{
    x: number;
    y: number;
    record: PlotingRecord;
  } | null>(null);

  const unregisteredPlotingDudis = useMemo(
    () => findUnregisteredPlotingDudis(plotingList, dudiList),
    [plotingList, dudiList]
  );

  // Option lists for filters (always sorted A-Z)
  const kelasOptions = useMemo(() => {
    const set = new Set<string>();
    siswaList.forEach((s) => s.rombel && set.add(s.rombel));
    plotingList.forEach((p) => p.rombel && set.add(p.rombel));
    return Array.from(set).sort(compareIndoAlpha);
  }, [siswaList, plotingList]);

  const jurusanOptions = useMemo(() => {
    const set = new Set<string>();
    siswaList.forEach((s) => s.jurusan && set.add(s.jurusan));
    plotingList.forEach((p) => p.jurusan && set.add(p.jurusan));
    return Array.from(set).sort(compareIndoAlpha);
  }, [siswaList, plotingList]);

  const sortedMasterDudiList = useMemo(
    () => [...dudiList].sort((a, b) => compareIndoAlpha(a.nama_dudi, b.nama_dudi)),
    [dudiList]
  );

  const filteredRemapDudiList = useMemo(() => {
    const q = normalizeText(remapSearchQuery);
    if (!q) return sortedMasterDudiList;
    return sortedMasterDudiList.filter(
      (d) =>
        normalizeText(d.nama_dudi).includes(q) ||
        normalizeText(d.kota_dudi).includes(q) ||
        normalizeText(d.id_dudi).includes(q) ||
        normalizeText(d.cq_jabatan).includes(q)
    );
  }, [sortedMasterDudiList, remapSearchQuery]);

  const selectedRemapDudi = useMemo(
    () => sortedMasterDudiList.find((d) => d.id === remapMasterDudiId) || null,
    [sortedMasterDudiList, remapMasterDudiId]
  );

  useEffect(() => {
    setRemapHighlightedIdx(0);
  }, [remapSearchQuery, remapDropdownOpen]);

  useEffect(() => {
    if (!remapDropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (remapComboboxRef.current && !remapComboboxRef.current.contains(e.target as Node)) {
        setRemapDropdownOpen(false);
        setRemapSearchQuery('');
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [remapDropdownOpen]);

  const dudiFilterOptions = useMemo(() => {
    const map = new Map<string, string>();
    sortedMasterDudiList.forEach((d) => {
      const k = normalizeText(d.nama_dudi);
      if (k && !map.has(k)) map.set(k, d.nama_dudi);
    });
    plotingList.forEach((p) => {
      const k = normalizeText(p.dudi);
      if (k && !map.has(k)) map.set(k, p.dudi);
    });
    return Array.from(map.values()).sort(compareIndoAlpha);
  }, [sortedMasterDudiList, plotingList]);

  const masterDudiKotaMap = useMemo(() => {
    const map = new Map<string, string>();
    sortedMasterDudiList.forEach((d) => {
      const k = normalizeText(d.nama_dudi);
      if (k && d.kota_dudi?.trim() && !map.has(k)) {
        map.set(k, d.kota_dudi.trim());
      }
    });
    return map;
  }, [sortedMasterDudiList]);

  const resolvePlotingKota = (p: PlotingRecord): string => {
    if (p.kota_dudi?.trim()) return p.kota_dudi.trim();
    return masterDudiKotaMap.get(normalizeText(p.dudi)) || '';
  };

  const getFilteredMonthIdx = (val: string): number | null => {
    if (!val || val === 'SEMUA') return null;
    if (val.startsWith('BULAN:')) {
      const num = Number(val.slice(6));
      return !isNaN(num) ? num : null;
    }
    if (!val.startsWith('GEL:') && !val.startsWith('PERIODE:')) {
      const num = Number(val);
      return !isNaN(num) ? num : null;
    }
    return null;
  };

  const matchesGelPeriodeBulan = (p: PlotingRecord, val: string): boolean => {
    if (!val || val === 'SEMUA') return true;
    if (val.startsWith('GEL:')) {
      const targetGel = normalizeText(val.slice(4));
      return normalizeText(p.gel_pkl || '') === targetGel;
    }
    if (val.startsWith('PERIODE:')) {
      const targetPeriode = normalizeText(val.slice(8));
      const pPeriode =
        p.periode_pkl ||
        estimatePeriodeFromDates(p.tanggal_awal_pkl, p.tanggal_akhir_pkl) ||
        '';
      return normalizeText(pPeriode) === targetPeriode;
    }
    const mIdx = getFilteredMonthIdx(val);
    if (mIdx !== null) {
      const span = getPlotingMonthSpanForYear(
        p.tanggal_awal_pkl,
        p.tanggal_akhir_pkl,
        selectedYear
      );
      return span ? mIdx >= span.startMonthIdx && mIdx <= span.endMonthIdx : false;
    }
    return true;
  };

  const kelasSelectOptions = useMemo<SearchableFilterOption[]>(
    () => kelasOptions.map((k) => ({ value: k, label: k })),
    [kelasOptions]
  );

  const jurusanSelectOptions = useMemo<SearchableFilterOption[]>(
    () => jurusanOptions.map((j) => ({ value: j, label: j })),
    [jurusanOptions]
  );

  const dudiSelectOptions = useMemo<SearchableFilterOption[]>(
    () =>
      dudiFilterOptions.map((d) => {
        const kota = masterDudiKotaMap.get(normalizeText(d));
        return {
          value: d,
          label: d,
          sublabel: kota || undefined,
          keywords: kota || undefined,
        };
      }),
    [dudiFilterOptions, masterDudiKotaMap]
  );

  const kotaSelectOptions = useMemo<SearchableFilterOption[]>(() => {
    const map = new Map<string, string>();
    sortedMasterDudiList.forEach((d) => {
      const trimmed = (d.kota_dudi || '').trim();
      const key = normalizeText(trimmed);
      if (key && !map.has(key)) map.set(key, trimmed);
    });
    plotingList.forEach((p) => {
      const trimmed = (p.kota_dudi || '').trim();
      const key = normalizeText(trimmed);
      if (key && !map.has(key)) map.set(key, trimmed);
    });
    return Array.from(map.values())
      .sort(compareIndoAlpha)
      .map((kota) => ({ value: kota, label: kota }));
  }, [sortedMasterDudiList, plotingList]);

  const gelBulanSelectOptions = useMemo<SearchableFilterOption[]>(() => {
    const gelMap = new Map<string, string>();
    const periodeMap = new Map<string, string>();

    plotingList.forEach((p) => {
      const gel = (p.gel_pkl || '').trim();
      if (gel) {
        const gk = normalizeText(gel);
        if (!gelMap.has(gk)) gelMap.set(gk, gel);
      }
      const per = (
        p.periode_pkl ||
        estimatePeriodeFromDates(p.tanggal_awal_pkl, p.tanggal_akhir_pkl) ||
        ''
      ).trim();
      if (per) {
        const pk = normalizeText(per);
        if (!periodeMap.has(pk)) periodeMap.set(pk, per);
      }
    });

    const gelOpts: SearchableFilterOption[] = Array.from(gelMap.values())
      .sort((a, b) => a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' }))
      .map((g) => ({
        value: `GEL:${g}`,
        label: g,
        sublabel: 'Gelombang PKL',
        keywords: `gelombang ${g}`,
      }));

    const periodeOpts: SearchableFilterOption[] = Array.from(periodeMap.values())
      .sort(compareIndoAlpha)
      .map((per) => ({
        value: `PERIODE:${per}`,
        label: per,
        sublabel: 'Periode / Durasi PKL',
        keywords: `periode durasi ${per}`,
      }));

    const monthOpts: SearchableFilterOption[] = MONTH_FULL_LABELS.map((m, idx) => ({
      value: `BULAN:${idx}`,
      label: `Bulan ${m} (${selectedYear})`,
      sublabel: 'Bulan Pelaksanaan',
      keywords: `${m} ${MONTH_SHORT_LABELS[idx]} ${selectedYear}`,
    }));

    return [...gelOpts, ...periodeOpts, ...monthOpts];
  }, [plotingList, selectedYear]);

  const statusSelectOptions = useMemo<SearchableFilterOption[]>(
    () => [
      { value: 'sudah', label: 'Sudah Terplot (Aktif)', keywords: 'terplot aktif' },
      { value: 'belum', label: 'Belum Terplot', keywords: 'kosong belum' },
      { value: 'rencana', label: 'Status: Rencana', keywords: 'rencana' },
      { value: 'permohonan', label: 'Status: Permohonan', keywords: 'permohonan' },
      { value: 'pengantar', label: 'Status: Aktif / Pengantar', keywords: 'aktif pengantar' },
      { value: 'pindah', label: 'Status: Pindah Tempat', keywords: 'pindah' },
      { value: 'dibatalkan', label: 'Status: Dibatalkan', keywords: 'batal dibatalkan' },
    ],
    []
  );

  // Global active conflict detection across plotingList for instant row highlighting
  const allActiveAuditIssues = useMemo(
    () => auditAllPlotingConflicts(plotingList),
    [plotingList]
  );

  const conflictingPlotingIds = useMemo(() => {
    const set = new Set<string>();
    allActiveAuditIssues.forEach((issue) => {
      set.add(issue.recordA.id);
      set.add(issue.recordB.id);
    });
    return set;
  }, [allActiveAuditIssues]);

  // Detect duplicate student entries across Master Siswa & Ploting PKL
  const duplicateStudentAnalysis = useMemo(
    () => analyzeDuplicateStudents(siswaList, plotingList),
    [siswaList, plotingList]
  );

  // Build unified student roster rows (automatically consolidates duplicate students into 1 row without losing schedules)
  const unifiedStudentRows = useMemo(() => {
    const groups = consolidateStudentMatrixGroups(siswaList, plotingList);
    return groups.map((group) => {
      const activePlacements = group.allPlacements.filter((p) =>
        isPlotingActiveStatus(p.status)
      );
      const hasConflict = group.allPlacements.some((p) =>
        conflictingPlotingIds.has(p.id)
      );
      return {
        rowKey: group.rowKey,
        siswa: group.primarySiswa,
        allPlacements: group.allPlacements,
        activePlacements,
        hasConflict,
      };
    });
  }, [siswaList, plotingList, conflictingPlotingIds]);

  const siswaSelectOptions = useMemo<SearchableFilterOption[]>(
    () =>
      unifiedStudentRows.map((row) => ({
        value: row.rowKey,
        label: row.siswa.nama_siswa,
        sublabel: `${row.siswa.nipd || '-'} · ${row.siswa.rombel || '-'}`,
        keywords: `${row.siswa.nama_siswa} ${row.siswa.nipd || ''} ${row.siswa.rombel || ''} ${row.siswa.jurusan || ''}`,
      })),
    [unifiedStudentRows]
  );

  const dedupedMasterSiswaList = useMemo(
    () => unifiedStudentRows.filter((r) => !r.rowKey.startsWith('extra_')).map((r) => r.siswa),
    [unifiedStudentRows]
  );

  // Apply Multi-Criteria Filters
  const filteredStudentRows = useMemo(() => {
    const q = normalizeText(searchQuery);

    return unifiedStudentRows.filter((row) => {
      const { siswa, allPlacements, activePlacements } = row;

      if (filterSiswaRowKey !== 'SEMUA') {
        if (row.rowKey !== filterSiswaRowKey) return false;
      } else if (q) {
        const matchQuery =
          normalizeText(siswa.nama_siswa).includes(q) ||
          normalizeText(siswa.nipd).includes(q) ||
          normalizeText(siswa.rombel).includes(q);
        if (!matchQuery) return false;
      }

      if (filterKelas !== 'SEMUA' && normalizeText(siswa.rombel) !== normalizeText(filterKelas)) {
        return false;
      }

      if (
        filterJurusan !== 'SEMUA' &&
        normalizeText(siswa.jurusan) !== normalizeText(filterJurusan)
      ) {
        return false;
      }

      if (filterStatus === 'sudah' && activePlacements.length === 0) return false;
      if (filterStatus === 'belum' && activePlacements.length > 0) return false;

      const isSpecificPlotingStatus =
        filterStatus === 'rencana' ||
        filterStatus === 'permohonan' ||
        filterStatus === 'pengantar' ||
        filterStatus === 'pindah' ||
        filterStatus === 'dibatalkan';

      const relevantPlacements = isSpecificPlotingStatus
        ? allPlacements.filter((p) => p.status === filterStatus)
        : showInactiveHistory
          ? allPlacements
          : activePlacements;

      if (isSpecificPlotingStatus && relevantPlacements.length === 0) {
        return false;
      }

      if (filterDudi !== 'SEMUA') {
        const hasDudi = relevantPlacements.some(
          (p) => normalizeText(p.dudi) === normalizeText(filterDudi)
        );
        if (!hasDudi) return false;
      }

      if (filterKota !== 'SEMUA') {
        const hasKota = relevantPlacements.some(
          (p) => normalizeText(resolvePlotingKota(p)) === normalizeText(filterKota)
        );
        if (!hasKota) return false;
      }

      if (filterBulan !== 'SEMUA') {
        const matchesGelOrMonth = relevantPlacements.some((p) =>
          matchesGelPeriodeBulan(p, filterBulan)
        );
        if (!matchesGelOrMonth) return false;
      }

      return true;
    });
  }, [
    unifiedStudentRows,
    filterSiswaRowKey,
    searchQuery,
    filterKelas,
    filterJurusan,
    filterDudi,
    filterKota,
    filterBulan,
    filterStatus,
    selectedYear,
    showInactiveHistory,
    masterDudiKotaMap,
  ]);

  // Real-time Summary Stats derived from currently filtered view
  const summaryStats = useMemo(() => {
    const totalSiswa = filteredStudentRows.length;
    const sudahTerplot = filteredStudentRows.filter((r) => r.activePlacements.length > 0).length;
    const belumTerplot = totalSiswa - sudahTerplot;

    const dudiGroupMap = new Map<string, DudiDateGroupSummary>();

    filteredStudentRows.forEach((row) => {
      row.activePlacements.forEach((p) => {
        if (filterDudi !== 'SEMUA' && normalizeText(p.dudi) !== normalizeText(filterDudi)) {
          return;
        }
        if (
          filterKota !== 'SEMUA' &&
          normalizeText(resolvePlotingKota(p)) !== normalizeText(filterKota)
        ) {
          return;
        }
        if (filterBulan !== 'SEMUA' && !matchesGelPeriodeBulan(p, filterBulan)) {
          return;
        }

        const groupKey = `${normalizeText(p.dudi)}|${normalizeIndoDateKey(
          p.tanggal_awal_pkl
        )}|${normalizeIndoDateKey(p.tanggal_akhir_pkl)}`;

        const existing = dudiGroupMap.get(groupKey);
        const targetSiswaId = row.siswa.id;

        if (!existing) {
          const masterDudi = dudiList.find(
            (d) => normalizeText(d.nama_dudi) === normalizeText(p.dudi)
          );
          const autoGel =
            p.gel_pkl ||
            computeChronologicalGelombang({
              dudi: p.dudi,
              tanggalAwal: p.tanggal_awal_pkl,
              plotingList,
              suratList,
            });
          dudiGroupMap.set(groupKey, {
            key: groupKey,
            dudi: p.dudi,
            kotaDudi: p.kota_dudi || masterDudi?.kota_dudi || '',
            cqJabatan: p.cq_jabatan || masterDudi?.cq_jabatan || 'HRD Manager',
            programKeahlian: p.program_keahlian || p.jurusan || '',
            tanggalAwal: p.tanggal_awal_pkl,
            tanggalAkhir: p.tanggal_akhir_pkl,
            periodePkl:
              p.periode_pkl ||
              estimatePeriodeFromDates(p.tanggal_awal_pkl, p.tanggal_akhir_pkl) ||
              'Periode 3 (tiga) bulan',
            gelPkl: autoGel,
            records: [p],
            siswaIds: siswaList.some((s) => s.id === targetSiswaId) ? [targetSiswaId] : [],
            hasPengantar: p.status === 'pengantar',
            hasPermohonan: p.status === 'permohonan',
            hasRencana: p.status === 'rencana',
          });
        } else {
          existing.records.push(p);
          if (
            siswaList.some((s) => s.id === targetSiswaId) &&
            !existing.siswaIds.includes(targetSiswaId)
          ) {
            existing.siswaIds.push(targetSiswaId);
          }
          if (p.status === 'pengantar') existing.hasPengantar = true;
          if (p.status === 'permohonan') existing.hasPermohonan = true;
          if (p.status === 'rencana') existing.hasRencana = true;
        }
      });
    });

    const dudiGroups = Array.from(dudiGroupMap.values()).sort((a, b) => {
      const dCmp = compareIndoAlpha(a.dudi, b.dudi);
      if (dCmp !== 0) return dCmp;
      const dateA = parseIndoDate(a.tanggalAwal)?.getTime() || 0;
      const dateB = parseIndoDate(b.tanggalAwal)?.getTime() || 0;
      return dateA - dateB;
    });

    const uniqueDudiCount = new Set(dudiGroups.map((g) => normalizeText(g.dudi))).size;

    return {
      totalSiswa,
      sudahTerplot,
      belumTerplot,
      uniqueDudiCount,
      dudiGroups,
    };
  }, [
    filteredStudentRows,
    filterDudi,
    filterKota,
    filterBulan,
    selectedYear,
    dudiList,
    siswaList,
    masterDudiKotaMap,
  ]);

  const filteredRekapDudiGroups = useMemo(() => {
    const q = normalizeText(rekapDudiSearch);
    if (!q) return summaryStats.dudiGroups;
    return summaryStats.dudiGroups.filter(
      (g) =>
        normalizeText(g.dudi).includes(q) ||
        normalizeText(g.kotaDudi).includes(q) ||
        normalizeText(g.gelPkl).includes(q) ||
        normalizeText(g.programKeahlian).includes(q)
    );
  }, [summaryStats.dudiGroups, rekapDudiSearch]);

  const sameStartRekapSummaryMap = useMemo(() => {
    const map = new Map<
      string,
      { groupCount: number; totalSiswa: number; gelLabels: string[] }
    >();
    summaryStats.dudiGroups.forEach((g) => {
      const dKey = canonicalizeDudiName(g.dudi) || normalizeText(g.dudi);
      const startKey = normalizeIndoDateKey(g.tanggalAwal);
      if (!dKey || !startKey) return;
      const key = `${dKey}|${startKey}`;
      const cur = map.get(key) || { groupCount: 0, totalSiswa: 0, gelLabels: [] };
      cur.groupCount += 1;
      cur.totalSiswa += g.records.length;
      if (g.gelPkl && !cur.gelLabels.includes(g.gelPkl)) {
        cur.gelLabels.push(g.gelPkl);
      }
      map.set(key, cur);
    });
    return map;
  }, [summaryStats.dudiGroups]);

  const hasActiveFilters =
    filterSiswaRowKey !== 'SEMUA' ||
    searchQuery.trim() !== '' ||
    filterKelas !== 'SEMUA' ||
    filterJurusan !== 'SEMUA' ||
    filterDudi !== 'SEMUA' ||
    filterKota !== 'SEMUA' ||
    filterBulan !== 'SEMUA' ||
    filterStatus !== 'semua';

  const resetFilters = () => {
    setFilterSiswaRowKey('SEMUA');
    setSearchQuery('');
    setFilterKelas('SEMUA');
    setFilterJurusan('SEMUA');
    setFilterDudi('SEMUA');
    setFilterKota('SEMUA');
    setFilterBulan('SEMUA');
    setFilterStatus('semua');
  };

  // Modal DUDI Autocomplete (always A-Z)
  const filteredModalDudi = useMemo(() => {
    const q = normalizeText(modalDudi);
    if (!q) return sortedMasterDudiList;
    return sortedMasterDudiList.filter(
      (d) => normalizeText(d.nama_dudi).includes(q) || normalizeText(d.kota_dudi).includes(q)
    );
  }, [sortedMasterDudiList, modalDudi]);

  // Modal Student Selector Filter (when creating new ploting)
  const filteredModalSiswa = useMemo(() => {
    const q = normalizeText(modalSiswaSearch);
    return dedupedMasterSiswaList.filter((s) => {
      const matchKelas =
        modalSiswaKelas === 'SEMUA' || normalizeText(s.rombel) === normalizeText(modalSiswaKelas);
      const matchQ =
        !q ||
        normalizeText(s.nama_siswa).includes(q) ||
        normalizeText(s.nipd).includes(q) ||
        normalizeText(s.jurusan).includes(q);
      return matchKelas && matchQ;
    });
  }, [dedupedMasterSiswaList, modalSiswaSearch, modalSiswaKelas]);

  const editingGroupPeers = useMemo(() => {
    if (!editingRecord) return [];
    return findGroupPeerPlotingRecords(editingRecord, plotingList);
  }, [editingRecord, plotingList]);

  const modalDatesChanged = Boolean(
    editingRecord &&
      (normalizeIndoDateKey(modalTanggalAwal) !==
        normalizeIndoDateKey(editingRecord.tanggal_awal_pkl) ||
        normalizeIndoDateKey(modalTanggalAkhir) !==
          normalizeIndoDateKey(editingRecord.tanggal_akhir_pkl))
  );

  const shouldSyncGroupDates = Boolean(
    editingRecord &&
      modalSyncGroupDates &&
      modalDatesChanged &&
      editingGroupPeers.length > 1 &&
      isPlotingActiveStatus(editingRecord.status) &&
      isPlotingActiveStatus(modalStatus)
  );

  // Real-time Anti-Overlap Check inside Add/Edit Modal
  const modalCandidates = useMemo(() => {
    if (editingRecord) {
      if (shouldSyncGroupDates) {
        return editingGroupPeers.map((peer) => ({
          id: peer.siswa_id,
          nama_siswa: peer.nama_siswa,
          nipd: peer.nipd,
        }));
      }
      return [
        {
          id: editingRecord.siswa_id,
          nama_siswa: editingRecord.nama_siswa,
          nipd: editingRecord.nipd,
        },
      ];
    }
    const idSet = new Set(modalSiswaIds);
    return siswaList.filter((s) => idSet.has(s.id));
  }, [editingRecord, shouldSyncGroupDates, editingGroupPeers, modalSiswaIds, siswaList]);

  const modalExcludePlotingIds = useMemo(() => {
    if (!editingRecord) return undefined;
    if (shouldSyncGroupDates) {
      return new Set(editingGroupPeers.map((p) => p.id));
    }
    return new Set([editingRecord.id]);
  }, [editingRecord, shouldSyncGroupDates, editingGroupPeers]);

  const modalConflicts: PlotingConflictDetail[] = useMemo(() => {
    if (!modalOpen || !isPlotingActiveStatus(modalStatus)) return [];
    return findPlotingConflicts({
      candidates: modalCandidates,
      startDate: modalTanggalAwal,
      endDate: modalTanggalAkhir,
      plotingList,
      excludePlotingIds: modalExcludePlotingIds,
    });
  }, [
    modalOpen,
    modalStatus,
    modalCandidates,
    modalTanggalAwal,
    modalTanggalAkhir,
    plotingList,
    modalExcludePlotingIds,
  ]);

  // Conflict map across all siswa in Add Modal so user sees warnings beside checkboxes too
  const modalStudentConflictMap = useMemo(() => {
    if (!modalOpen || editingRecord || !isPlotingActiveStatus(modalStatus)) {
      return new Map<string, PlotingConflictDetail[]>();
    }
    const all = findPlotingConflicts({
      candidates: dedupedMasterSiswaList,
      startDate: modalTanggalAwal,
      endDate: modalTanggalAkhir,
      plotingList,
    });
    const map = new Map<string, PlotingConflictDetail[]>();
    all.forEach((c) => {
      if (!c.siswaId) return;
      const arr = map.get(c.siswaId) || [];
      arr.push(c);
      map.set(c.siswaId, arr);
    });
    return map;
  }, [modalOpen, editingRecord, modalStatus, dedupedMasterSiswaList, modalTanggalAwal, modalTanggalAkhir, plotingList]);

  const programKeahlianExtraOptions = useMemo(() => {
    const set = new Set<string>();
    siswaList.forEach((s) => s.jurusan && set.add(s.jurusan));
    plotingList.forEach((p) => p.program_keahlian && set.add(p.program_keahlian));
    return Array.from(set).sort(compareIndoAlpha);
  }, [siswaList, plotingList]);

  const autoModalGelPkl = useMemo(() => {
    return computeChronologicalGelombang({
      dudi: modalDudi,
      tanggalAwal: modalTanggalAwal,
      plotingList,
      suratList,
      excludePlotingIds: modalExcludePlotingIds,
    });
  }, [modalDudi, modalTanggalAwal, plotingList, suratList, modalExcludePlotingIds]);

  useEffect(() => {
    if (!modalOpen || modalGelManualOverride) return;
    setModalGelPkl(autoModalGelPkl);
  }, [modalOpen, modalGelManualOverride, autoModalGelPkl]);

  useEffect(() => {
    if (!modalOpen || editingRecord || modalPkManualOverride) return;
    if (modalSiswaIds.length > 0) {
      const selected = siswaList.filter((s) => modalSiswaIds.includes(s.id));
      const detected = detectOfficialJurusansFromStudents(selected);
      if (detected.length > 0) {
        setModalProgramKeahlian(detected.join(', '));
        return;
      }
      const rawJur = selected[0]?.jurusan?.trim();
      if (rawJur) {
        setModalProgramKeahlian(rawJur);
        return;
      }
    }
    if (modalSiswaKelas !== 'SEMUA') {
      const classStudents = siswaList.filter(
        (s) => normalizeText(s.rombel) === normalizeText(modalSiswaKelas)
      );
      const detectedFromClass =
        detectOfficialJurusansFromStudents(classStudents)[0] ||
        mapStudentJurusanToOfficial(modalSiswaKelas);
      if (detectedFromClass) {
        setModalProgramKeahlian(detectedFromClass);
      }
    }
  }, [modalOpen, editingRecord, modalPkManualOverride, modalSiswaIds, modalSiswaKelas, siswaList]);

  const computeDragHover = (
    state: PlotingDragState,
    rowKey: string,
    targetMonthIdx: number
  ): PlotingDragHover | null => {
    if (state.originRowKey !== rowKey) return null;
    const shifted = shiftPlotingDatesToMonth(
      state.record.tanggal_awal_pkl,
      state.record.tanggal_akhir_pkl,
      selectedYear,
      targetMonthIdx
    );
    if (!shifted) return null;

    const groupPeers = findGroupPeerPlotingRecords(state.record, plotingList);
    const groupPeerIds = new Set(groupPeers.map((p) => p.id));

    const conflicts = isPlotingActiveStatus(state.record.status)
      ? findPlotingConflicts({
          candidates: groupPeers.map((p) => ({
            id: p.siswa_id,
            nama_siswa: p.nama_siswa,
            nipd: p.nipd,
          })),
          startDate: shifted.tanggalAwal,
          endDate: shifted.tanggalAkhir,
          plotingList,
          excludePlotingIds: groupPeerIds,
        })
      : [];

    return {
      rowKey,
      targetMonthIdx,
      previewRangeText: formatShortIndoRange(
        shifted.tanggalAwal,
        shifted.tanggalAkhir,
        selectedYear
      ),
      shiftedStart: shifted.tanggalAwal,
      shiftedEnd: shifted.tanggalAkhir,
      shiftedPeriode: shifted.periodePkl,
      peerCount: groupPeers.length,
      hasConflict: conflicts.length > 0,
      conflictMsg:
        conflicts.length > 0
          ? `${conflicts[0].siswaName} bentrok dengan ${conflicts[0].existingRecord.dudi} (${conflicts[0].overlapRangeText})`
          : '',
    };
  };

  const handleTrackDragOver = (e: React.DragEvent<HTMLDivElement>, rowKey: string) => {
    if (!dragState || dragState.originRowKey !== rowKey) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = Math.max(0, Math.min(rect.width - 1, e.clientX - rect.left));
    const targetMonthIdx = Math.min(11, Math.max(0, Math.floor((relX / rect.width) * 12)));
    if (dragHover?.rowKey === rowKey && dragHover.targetMonthIdx === targetMonthIdx) return;
    const nextHover = computeDragHover(dragState, rowKey, targetMonthIdx);
    setDragHover(nextHover);
  };

  const handleTrackDrop = (e: React.DragEvent<HTMLDivElement>, rowKey: string) => {
    e.preventDefault();
    const currentDrag = dragState;
    if (!currentDrag || currentDrag.originRowKey !== rowKey) {
      setDragState(null);
      setDragHover(null);
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const relX = rect.width > 0 ? Math.max(0, Math.min(rect.width - 1, e.clientX - rect.left)) : 0;
    const targetMonthIdx =
      rect.width > 0
        ? Math.min(11, Math.max(0, Math.floor((relX / rect.width) * 12)))
        : currentDrag.origStartMonthIdx;

    setDragState(null);
    setDragHover(null);
    justDraggedRef.current = true;
    setTimeout(() => {
      justDraggedRef.current = false;
    }, 220);

    if (targetMonthIdx === currentDrag.origStartMonthIdx) {
      return;
    }

    const hover = computeDragHover(currentDrag, rowKey, targetMonthIdx);
    if (!hover) return;

    if (hover.hasConflict) {
      onNotify(
        `Gagal memindahkan jadwal ${currentDrag.record.dudi}! ${hover.conflictMsg}.`,
        'error'
      );
      return;
    }

    const groupPeers = findGroupPeerPlotingRecords(currentDrag.record, plotingList);
    const peerIdSet = new Set(groupPeers.map((p) => p.id));

    const now = Date.now();
    const updatedList = plotingList.map((p) =>
      peerIdSet.has(p.id)
        ? {
            ...p,
            tanggal_awal_pkl: hover.shiftedStart,
            tanggal_akhir_pkl: hover.shiftedEnd,
            periode_pkl: hover.shiftedPeriode,
            updated_at: now,
            updatedBy: undefined,
            updatedAt: now,
          }
        : p
    );

    const finalList = recalculateChronologicalGelombangForDudi({
      plotingList: updatedList,
      suratList,
      dudi: currentDrag.record.dudi,
      targetRecordIds: peerIdSet,
      updatedAt: now,
    });

    const updatedRec = finalList.find((p) => p.id === currentDrag.record.id);
    const resolvedGel = updatedRec?.gel_pkl || currentDrag.record.gel_pkl || 'Gel 1';
    const isGroupSync = groupPeers.length > 1;

    onSavePlotingList(
      renumberSequential(finalList),
      isGroupSync
        ? `Menggeser serentak jadwal ${groupPeers.length} siswa di ${currentDrag.record.dudi} (${currentDrag.record.gel_pkl || 'Gel 1'}) ke ${MONTH_FULL_LABELS[targetMonthIdx]} ${selectedYear}`
        : `Menggeser jadwal ${currentDrag.record.nama_siswa} (${currentDrag.record.dudi}) ke ${MONTH_FULL_LABELS[targetMonthIdx]} ${selectedYear}`,
      `Rentang baru: ${hover.shiftedStart} s/d ${hover.shiftedEnd} (${resolvedGel}) · ${groupPeers.length} siswa`,
      'UPDATE'
    );
    onNotify(
      isGroupSync
        ? `Jadwal ${groupPeers.length} siswa kelompok ${currentDrag.record.dudi} (${currentDrag.record.gel_pkl || 'Gel 1'}) otomatis dipindah serentak ke ${hover.previewRangeText} (${resolvedGel}).`
        : `Jadwal ${currentDrag.record.nama_siswa} di ${currentDrag.record.dudi} dipindah ke ${hover.previewRangeText} (${resolvedGel}).`,
      'success'
    );
  };

  const openAddModal = (preselectedSiswaId?: string, clickedMonthIdx?: number) => {
    setEditingRecord(null);
    setModalSiswaIds(preselectedSiswaId ? [preselectedSiswaId] : []);
    setModalSiswaSearch('');
    setModalSiswaKelas('SEMUA');

    const defaultDudi =
      filterDudi !== 'SEMUA'
        ? dudiList.find((d) => normalizeText(d.nama_dudi) === normalizeText(filterDudi)) ||
          dudiList[0]
        : dudiList[0];

    const initialDudiName = defaultDudi?.nama_dudi || '';
    setModalDudi(initialDudiName);
    setModalKotaDudi(defaultDudi?.kota_dudi || '');
    setModalCqJabatan(defaultDudi?.cq_jabatan || 'HRD Manager');

    const targetSiswa = preselectedSiswaId
      ? siswaList.find((s) => s.id === preselectedSiswaId)
      : undefined;
    const mappedTargetJur = targetSiswa
      ? detectOfficialJurusansFromStudents([targetSiswa])[0] || targetSiswa.jurusan
      : '';
    setModalPkManualOverride(false);
    setModalProgramKeahlian(
      mappedTargetJur || programKeahlianList[0]?.program_keahlian || 'Teknik Kimia Industri'
    );

    const monthStart = clickedMonthIdx !== undefined ? clickedMonthIdx : 0;
    const { start, end } = getDefaultDatesForMonth(selectedYear, monthStart);
    setModalTanggalAwal(start);
    setModalTanggalAkhir(end);
    setModalPeriodePkl(estimatePeriodeFromDates(start, end) || 'Periode 3 (tiga) bulan');
    setModalGelManualOverride(false);
    setModalGelPkl(
      computeChronologicalGelombang({
        dudi: initialDudiName,
        tanggalAwal: start,
        plotingList,
        suratList,
      })
    );
    setModalStatus('rencana');
    setModalCatatan('');
    setModalOpen(true);
  };

  const openEditModal = (record: PlotingRecord) => {
    setEditingRecord(record);
    setModalSyncGroupDates(true);
    setModalSiswaIds(record.siswa_id ? [record.siswa_id] : []);
    setModalDudi(record.dudi);
    setModalKotaDudi(record.kota_dudi);
    setModalCqJabatan(record.cq_jabatan || 'HRD Manager');
    setModalPkManualOverride(true);
    setModalProgramKeahlian(record.program_keahlian || record.jurusan || '');

    const autoGel = computeChronologicalGelombang({
      dudi: record.dudi,
      tanggalAwal: record.tanggal_awal_pkl,
      plotingList,
      suratList,
      excludePlotingIds: new Set([record.id]),
    });
    const currentGel = (record.gel_pkl || '').trim();
    const isManualGel =
      Boolean(currentGel) && (!isStandardGelombangLabel(currentGel) || currentGel !== autoGel);
    setModalGelManualOverride(isManualGel);
    setModalGelPkl(currentGel || autoGel);

    setModalTanggalAwal(record.tanggal_awal_pkl);
    setModalTanggalAkhir(record.tanggal_akhir_pkl);
    setModalPeriodePkl(
      record.periode_pkl ||
        estimatePeriodeFromDates(record.tanggal_awal_pkl, record.tanggal_akhir_pkl) ||
        'Periode 3 (tiga) bulan'
    );
    setModalStatus(record.status);
    setModalCatatan(record.catatan || '');
    setModalOpen(true);
  };

  const handleModalDateChange = (field: 'awal' | 'akhir', val: string) => {
    const nextAwal = field === 'awal' ? val : modalTanggalAwal;
    const nextAkhir = field === 'akhir' ? val : modalTanggalAkhir;
    if (field === 'awal') setModalTanggalAwal(val);
    else setModalTanggalAkhir(val);
    const est = estimatePeriodeFromDates(nextAwal, nextAkhir);
    if (est) setModalPeriodePkl(est);
  };

  const handleMarkConflictRecordAsPindah = (conflictRecordId: string) => {
    const target = plotingList.find((p) => p.id === conflictRecordId);
    if (!target) return;
    const next = plotingList.map((p) =>
      p.id === conflictRecordId
        ? {
            ...p,
            status: 'pindah' as PlotingStatus,
            catatan: p.catatan || 'Dipindahkan ke penempatan PKL baru',
            updated_at: Date.now(),
          }
        : p
    );
    onSavePlotingList(
      next,
      `Menandai ploting ${target.nama_siswa} (${target.dudi}) sebagai Pindah Tempat`,
      `Jadwal lama ${target.tanggal_awal_pkl} s/d ${target.tanggal_akhir_pkl} dinonaktifkan agar siswa dapat diplot ke tempat baru.`,
      'UPDATE'
    );
    onNotify(`Status jadwal lama ${target.nama_siswa} diubah ke "Pindah Tempat".`, 'success');
  };

  const handleSaveModal = () => {
    if (!modalDudi.trim()) {
      onNotify('Nama DUDI tujuan wajib diisi.', 'error');
      return;
    }
    const startParsed = parseIndoDate(modalTanggalAwal);
    const endParsed = parseIndoDate(modalTanggalAkhir);
    if (!startParsed || !endParsed) {
      onNotify('Tanggal Mulai dan Tanggal Selesai PKL wajib diisi dengan format valid.', 'error');
      return;
    }
    if (endParsed < startParsed) {
      onNotify('Tanggal Selesai PKL tidak boleh lebih awal dari Tanggal Mulai PKL.', 'error');
      return;
    }

    if (!editingRecord && modalSiswaIds.length === 0) {
      onNotify('Pilih minimal 1 siswa untuk diplot ke jadwal ini.', 'error');
      return;
    }

    if (modalConflicts.length > 0) {
      const first = modalConflicts[0];
      onNotify(
        `Gagal menyimpan! ${first.siswaName} bentrok jadwal di ${first.existingRecord.dudi} pada ${first.overlapRangeText}.`,
        'error'
      );
      return;
    }

    const matchedMaster = matchDudiWithMaster(modalDudi, dudiList);
    const resolvedDudiName = matchedMaster.dudi ? matchedMaster.dudi.nama_dudi : modalDudi.trim();
    const resolvedKotaDudi =
      modalKotaDudi.trim().toUpperCase() || matchedMaster.dudi?.kota_dudi || '';
    const resolvedCqJabatan =
      modalCqJabatan.trim() || matchedMaster.dudi?.cq_jabatan || 'HRD Manager';
    const wasAutoCorrected =
      Boolean(matchedMaster.dudi) &&
      (matchedMaster.matchType === 'normalized' || matchedMaster.matchType === 'fuzzy') &&
      modalDudi.trim() !== resolvedDudiName;

    const now = Date.now();
    const resolvedGelInput = modalGelPkl.trim() || autoModalGelPkl || 'Gel 1';

    if (editingRecord) {
      const resolvedPeriode =
        modalPeriodePkl.trim() || estimatePeriodeFromDates(modalTanggalAwal, modalTanggalAkhir);

      const updated: PlotingRecord = {
        ...editingRecord,
        dudi: resolvedDudiName,
        kota_dudi: resolvedKotaDudi,
        cq_jabatan: resolvedCqJabatan,
        program_keahlian: modalProgramKeahlian.trim() || editingRecord.jurusan,
        gel_pkl: resolvedGelInput,
        tanggal_awal_pkl: modalTanggalAwal.trim(),
        tanggal_akhir_pkl: modalTanggalAkhir.trim(),
        periode_pkl: resolvedPeriode,
        status: modalStatus,
        catatan: modalCatatan.trim(),
        updated_at: now,
        updatedBy: undefined,
        updatedAt: now,
      };

      const peerSyncIds = shouldSyncGroupDates
        ? new Set(
            editingGroupPeers.filter((p) => p.id !== editingRecord.id).map((p) => p.id)
          )
        : new Set<string>();

      const rawNext = plotingList.map((p) => {
        if (p.id === editingRecord.id) return updated;
        if (peerSyncIds.has(p.id)) {
          return {
            ...p,
            tanggal_awal_pkl: modalTanggalAwal.trim(),
            tanggal_akhir_pkl: modalTanggalAkhir.trim(),
            periode_pkl: resolvedPeriode,
            updated_at: now,
            updatedBy: undefined,
            updatedAt: now,
          };
        }
        return p;
      });

      const recalcTargetIds = new Set<string>([editingRecord.id, ...peerSyncIds]);

      const finalNext =
        !modalGelManualOverride && isStandardGelombangLabel(resolvedGelInput)
          ? recalculateChronologicalGelombangForDudi({
              plotingList: rawNext,
              suratList,
              dudi: resolvedDudiName,
              targetRecordIds: recalcTargetIds,
              updatedAt: now,
            })
          : rawNext;
      const savedRec = finalNext.find((p) => p.id === editingRecord.id) || updated;
      const syncedTotalCount = 1 + peerSyncIds.size;

      onSavePlotingList(
        renumberSequential(finalNext),
        shouldSyncGroupDates
          ? `Memperbarui tanggal PKL ${syncedTotalCount} siswa kelompok ${savedRec.dudi} (${editingRecord.gel_pkl || savedRec.gel_pkl})`
          : `Memperbarui ploting ${savedRec.nama_siswa} → ${savedRec.dudi}`,
        `Jadwal: ${savedRec.tanggal_awal_pkl} s/d ${savedRec.tanggal_akhir_pkl} (${savedRec.gel_pkl}) · Status: ${getPlotingStatusMeta(savedRec.status).label}`,
        'UPDATE'
      );
      setModalOpen(false);
      onNotify(
        shouldSyncGroupDates
          ? `Tanggal PKL diperbarui serentak untuk ${syncedTotalCount} siswa kelompok ${savedRec.dudi} (${editingRecord.gel_pkl || savedRec.gel_pkl || 'Gel 1'}).`
          : wasAutoCorrected
            ? `Ploting ${savedRec.nama_siswa} diperbarui (DUDI otomatis disamakan ke Master: "${resolvedDudiName}").`
            : `Ploting ${savedRec.nama_siswa} berhasil diperbarui.`,
        'success'
      );
      return;
    }

    const startNo = getNextNumber(plotingList);
    const selectedSiswa = siswaList.filter((s) => modalSiswaIds.includes(s.id));
    const newRecords: PlotingRecord[] = selectedSiswa.map((s, idx) => ({
      id: generateUid('plot'),
      no: startNo + idx,
      siswa_id: s.id,
      nama_siswa: s.nama_siswa,
      nipd: s.nipd,
      rombel: s.rombel,
      jurusan: s.jurusan,
      dudi: resolvedDudiName,
      kota_dudi: resolvedKotaDudi,
      cq_jabatan: resolvedCqJabatan,
      program_keahlian: modalProgramKeahlian.trim() || s.jurusan,
      tanggal_awal_pkl: modalTanggalAwal.trim(),
      tanggal_akhir_pkl: modalTanggalAkhir.trim(),
      periode_pkl:
        modalPeriodePkl.trim() ||
        estimatePeriodeFromDates(modalTanggalAwal, modalTanggalAkhir),
      gel_pkl: resolvedGelInput,
      status: modalStatus,
      catatan: modalCatatan.trim(),
      updated_at: now,
    }));

    const combined = [...plotingList, ...newRecords];
    const finalCombined =
      !modalGelManualOverride && isStandardGelombangLabel(resolvedGelInput)
        ? recalculateChronologicalGelombangForDudi({
            plotingList: combined,
            suratList,
            dudi: resolvedDudiName,
            targetRecordIds: new Set(newRecords.map((r) => r.id)),
            updatedAt: now,
          })
        : combined;

    onSavePlotingList(
      renumberSequential(finalCombined),
      `Menambahkan ${newRecords.length} ploting PKL ke ${resolvedDudiName}`,
      `Jadwal: ${modalTanggalAwal} s/d ${modalTanggalAkhir} (${resolvedGelInput}) · Siswa: ${newRecords
        .map((r) => r.nama_siswa)
        .slice(0, 4)
        .join(', ')}${newRecords.length > 4 ? ` (+${newRecords.length - 4} lainnya)` : ''}`,
      'CREATE'
    );
    setModalOpen(false);
    onNotify(
      `${newRecords.length} siswa berhasil diplot ke ${resolvedDudiName} (${formatShortIndoRange(
        modalTanggalAwal,
        modalTanggalAkhir
      )} · ${resolvedGelInput})${wasAutoCorrected ? ' [DUDI auto-sync ke Master]' : ''}.`,
      'success'
    );
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const next = renumberSequential(plotingList.filter((p) => p.id !== deleteTarget.id));
    onSavePlotingList(
      next,
      `Menghapus ploting ${deleteTarget.nama_siswa} (${deleteTarget.dudi})`,
      `Rentang jadwal: ${deleteTarget.tanggal_awal_pkl} s/d ${deleteTarget.tanggal_akhir_pkl}`,
      'DELETE'
    );
    onNotify(`Ploting ${deleteTarget.nama_siswa} di ${deleteTarget.dudi} dihapus.`, 'success');
    setDeleteTarget(null);
    if (editingRecord?.id === deleteTarget.id) {
      setModalOpen(false);
    }
  };

  const handleRunAudit = () => {
    const issues = auditAllPlotingConflicts(plotingList);
    setAuditIssues(issues);
    if (issues.length === 0) {
      onNotify(
        'Audit Bentrok Jadwal selesai: 0 bentrokan ditemukan. Seluruh jadwal aktif aman.',
        'success'
      );
    } else {
      onNotify(
        `Audit menemukan ${issues.length} jadwal PKL aktif yang saling bertabrakan!`,
        'error'
      );
    }
  };

  const buildSameStartPengantarFields = (params: {
    dudi: string;
    tanggalAwal: string;
    fallbackTanggalAkhir: string;
    fallbackGelPkl: string;
    fallbackPeriodePkl: string;
    fallbackProgramKeahlian: string;
    fallbackSiswaIds: string[];
  }) => {
    const targetCanon = canonicalizeDudiName(params.dudi);
    const targetNorm = normalizeText(params.dudi);
    const targetStartKey = normalizeIndoDateKey(params.tanggalAwal);

    const sameStartRecords = plotingList.filter((p) => {
      if (!isPlotingActiveStatus(p.status)) return false;
      const sameDudi =
        (targetCanon && canonicalizeDudiName(p.dudi) === targetCanon) ||
        normalizeText(p.dudi) === targetNorm;
      if (!sameDudi) return false;
      return normalizeIndoDateKey(p.tanggal_awal_pkl) === targetStartKey;
    });

    if (sameStartRecords.length === 0) {
      return {
        siswaIds: params.fallbackSiswaIds,
        tanggalAkhir: params.fallbackTanggalAkhir,
        gelPkl: params.fallbackGelPkl,
        periodePkl: params.fallbackPeriodePkl,
        programKeahlian: params.fallbackProgramKeahlian,
      };
    }

    const waveBuckets = new Map<
      string,
      { gelPkl: string; tanggalAkhir: string; periodePkl: string }
    >();
    const matchedIds: string[] = [];
    const matchedStudents: Siswa[] = [];

    sameStartRecords.forEach((p) => {
      const gel = (p.gel_pkl || 'Gel 1').trim() || 'Gel 1';
      const wk = `${normalizeText(gel)}|${normalizeIndoDateKey(p.tanggal_akhir_pkl)}`;
      if (!waveBuckets.has(wk)) {
        waveBuckets.set(wk, {
          gelPkl: gel,
          tanggalAkhir: p.tanggal_akhir_pkl,
          periodePkl:
            p.periode_pkl ||
            estimatePeriodeFromDates(p.tanggal_awal_pkl, p.tanggal_akhir_pkl) ||
            params.fallbackPeriodePkl,
        });
      }
      const s = siswaList.find(
        (cand) => cand.id === p.siswa_id || matchesStudentIdentity(cand, p)
      );
      if (s && !matchedIds.includes(s.id)) {
        matchedIds.push(s.id);
        matchedStudents.push(s);
      }
    });

    const sortedWaves = Array.from(waveBuckets.values()).sort((a, b) => {
      const ea = parseIndoDate(a.tanggalAkhir)?.getTime() ?? 0;
      const eb = parseIndoDate(b.tanggalAkhir)?.getTime() ?? 0;
      if (ea !== eb) return ea - eb;
      return compareIndoAlpha(a.gelPkl, b.gelPkl);
    });

    if (sortedWaves.length <= 1) {
      return {
        siswaIds: matchedIds.length > 0 ? matchedIds : params.fallbackSiswaIds,
        tanggalAkhir: sortedWaves[0]?.tanggalAkhir || params.fallbackTanggalAkhir,
        gelPkl: sortedWaves[0]?.gelPkl || params.fallbackGelPkl,
        periodePkl: sortedWaves[0]?.periodePkl || params.fallbackPeriodePkl,
        programKeahlian: params.fallbackProgramKeahlian,
      };
    }

    const detected = detectOfficialJurusansFromStudents(matchedStudents);
    const combinedProgram =
      detected.length > 0
        ? formatProgramKeahlianSelections(detected)
        : params.fallbackProgramKeahlian;
    const combinedGels = Array.from(
      new Set(sortedWaves.map((w) => w.gelPkl).filter(Boolean))
    ).join(', ');
    const maxEnd = sortedWaves[sortedWaves.length - 1]?.tanggalAkhir || params.fallbackTanggalAkhir;

    return {
      siswaIds: matchedIds.length > 0 ? matchedIds : params.fallbackSiswaIds,
      tanggalAkhir: maxEnd,
      gelPkl: combinedGels || params.fallbackGelPkl,
      periodePkl: sortedWaves[0]?.periodePkl || params.fallbackPeriodePkl,
      programKeahlian: combinedProgram,
    };
  };

  const handleTriggerLetterFromGroup = (
    group: DudiDateGroupSummary,
    jenisSurat: JenisSurat
  ) => {
    const matchedIds = group.siswaIds.length
      ? group.siswaIds
      : group.records
          .map(
            (r) =>
              siswaList.find((s) => matchesStudentIdentity(s, r))?.id || ''
          )
          .filter(Boolean);

    if (jenisSurat === 'pengantar') {
      const combined = buildSameStartPengantarFields({
        dudi: group.dudi,
        tanggalAwal: group.tanggalAwal,
        fallbackTanggalAkhir: group.tanggalAkhir,
        fallbackGelPkl: group.gelPkl,
        fallbackPeriodePkl: group.periodePkl,
        fallbackProgramKeahlian: group.programKeahlian,
        fallbackSiswaIds: matchedIds,
      });
      onCreateLetterFromPloting({
        jenisSurat,
        dudi: group.dudi,
        kotaDudi: group.kotaDudi,
        cqJabatan: group.cqJabatan,
        programKeahlian: combined.programKeahlian,
        tanggalAwal: group.tanggalAwal,
        tanggalAkhir: combined.tanggalAkhir,
        periodePkl: combined.periodePkl,
        gelPkl: combined.gelPkl,
        siswaIds: combined.siswaIds,
        combineSameStartPengantar: true,
      });
      return;
    }

    onCreateLetterFromPloting({
      jenisSurat,
      dudi: group.dudi,
      kotaDudi: group.kotaDudi,
      cqJabatan: group.cqJabatan,
      programKeahlian: group.programKeahlian,
      tanggalAwal: group.tanggalAwal,
      tanggalAkhir: group.tanggalAkhir,
      periodePkl: group.periodePkl,
      gelPkl: group.gelPkl,
      siswaIds: matchedIds,
    });
  };

  const handleTriggerLetterFromSingleRecord = (
    record: PlotingRecord,
    jenisSurat: JenisSurat
  ) => {
    // Automatically gather ALL active peers plotted to the exact same DUDI & exact date range
    const peers = plotingList.filter(
      (p) =>
        isPlotingActiveStatus(p.status) &&
        normalizeText(p.dudi) === normalizeText(record.dudi) &&
        normalizeIndoDateKey(p.tanggal_awal_pkl) ===
          normalizeIndoDateKey(record.tanggal_awal_pkl) &&
        normalizeIndoDateKey(p.tanggal_akhir_pkl) ===
          normalizeIndoDateKey(record.tanggal_akhir_pkl)
    );

    const matchedIds: string[] = [];
    peers.forEach((p) => {
      const s = siswaList.find(
        (cand) => cand.id === p.siswa_id || matchesStudentIdentity(cand, p)
      );
      if (s && !matchedIds.includes(s.id)) matchedIds.push(s.id);
    });

    const masterDudi = dudiList.find(
      (d) => normalizeText(d.nama_dudi) === normalizeText(record.dudi)
    );
    const fallbackPeriode =
      record.periode_pkl ||
      estimatePeriodeFromDates(record.tanggal_awal_pkl, record.tanggal_akhir_pkl) ||
      'Periode 3 (tiga) bulan';
    const fallbackProgram = record.program_keahlian || record.jurusan || '';
    const fallbackGel = record.gel_pkl || 'Gel 1';

    if (jenisSurat === 'pengantar') {
      const combined = buildSameStartPengantarFields({
        dudi: record.dudi,
        tanggalAwal: record.tanggal_awal_pkl,
        fallbackTanggalAkhir: record.tanggal_akhir_pkl,
        fallbackGelPkl: fallbackGel,
        fallbackPeriodePkl: fallbackPeriode,
        fallbackProgramKeahlian: fallbackProgram,
        fallbackSiswaIds: matchedIds,
      });
      onCreateLetterFromPloting({
        jenisSurat,
        dudi: record.dudi,
        kotaDudi: record.kota_dudi || masterDudi?.kota_dudi || '',
        cqJabatan: record.cq_jabatan || masterDudi?.cq_jabatan || 'HRD Manager',
        programKeahlian: combined.programKeahlian,
        tanggalAwal: record.tanggal_awal_pkl,
        tanggalAkhir: combined.tanggalAkhir,
        periodePkl: combined.periodePkl,
        gelPkl: combined.gelPkl,
        siswaIds: combined.siswaIds,
        combineSameStartPengantar: true,
      });
      setModalOpen(false);
      return;
    }

    onCreateLetterFromPloting({
      jenisSurat,
      dudi: record.dudi,
      kotaDudi: record.kota_dudi || masterDudi?.kota_dudi || '',
      cqJabatan: record.cq_jabatan || masterDudi?.cq_jabatan || 'HRD Manager',
      programKeahlian: fallbackProgram,
      tanggalAwal: record.tanggal_awal_pkl,
      tanggalAkhir: record.tanggal_akhir_pkl,
      periodePkl: fallbackPeriode,
      gelPkl: fallbackGel,
      siswaIds: matchedIds,
    });
    setModalOpen(false);
  };

  const handlePickImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = await parsePlotingExcelFile(
        file,
        siswaList,
        dudiList,
        getNextNumber(plotingList)
      );
      if (parsed.records.length === 0) {
        onNotify(
          'Tidak ditemukan baris ploting yang valid pada file Excel. Gunakan Template Ploting atau sheet Detail_Ploting.',
          'error'
        );
        return;
      }
      setImportRows(parsed.records);
      setImportAutoCorrections(parsed.autoCorrections);
      setImportUnregisteredDudis(parsed.unregisteredDudis);
      setImportMode('merge');
      setImportModalOpen(true);
    } catch (err) {
      onNotify(
        err instanceof Error
          ? `Gagal membaca file Excel: ${err.message}`
          : 'Gagal membaca file Excel Ploting.',
        'error'
      );
    }
  };

  const importValidation = useMemo(() => {
    if (!importModalOpen || importRows.length === 0) {
      return {
        validRows: [] as PlotingRecord[],
        rejected: [] as Array<{ row: PlotingRecord; reason: string }>,
        matchedExistingSiswaCount: 0,
      };
    }
    const baseList: PlotingRecord[] = importMode === 'replace' ? [] : [...plotingList];
    const validRows: PlotingRecord[] = [];
    const rejected: Array<{ row: PlotingRecord; reason: string }> = [];
    let matchedExistingSiswaCount = 0;

    importRows.forEach((row) => {
      const matchedMasterSiswa = siswaList.some(
        (s) =>
          (row.siswa_id && s.id === row.siswa_id) ||
          matchesCanonicalStudentIdentity(s, row)
      );
      if (matchedMasterSiswa) matchedExistingSiswaCount += 1;

      if (!isPlotingActiveStatus(row.status)) {
        validRows.push(row);
        baseList.push(row);
        return;
      }
      const conflicts = findPlotingConflicts({
        candidates: [{ id: row.siswa_id, nama_siswa: row.nama_siswa, nipd: row.nipd }],
        startDate: row.tanggal_awal_pkl,
        endDate: row.tanggal_akhir_pkl,
        plotingList: baseList,
      });
      if (conflicts.length > 0) {
        rejected.push({
          row,
          reason: `Bentrok dengan ${conflicts[0].existingRecord.dudi} (${conflicts[0].overlapRangeText})`,
        });
      } else {
        validRows.push(row);
        baseList.push(row);
      }
    });

    return { validRows, rejected, matchedExistingSiswaCount };
  }, [importModalOpen, importRows, importMode, plotingList, siswaList]);

  const handleConfirmImport = () => {
    const { validRows, rejected } = importValidation;
    if (validRows.length === 0) {
      onNotify(
        'Seluruh baris pada file import memiliki bentrokan tanggal aktif sehingga tidak ada yang dapat disimpan.',
        'error'
      );
      return;
    }

    const nextList = mergePlotingLists({
      existing: plotingList,
      incoming: validRows,
      mode: importMode,
      dudiList,
      siswaList,
    });

    onSavePlotingList(
      nextList,
      `Import Excel Ploting (${importMode === 'replace' ? 'Ganti Data' : 'Gabung'}): ${validRows.length} jadwal diproses`,
      `Baris valid: ${validRows.length} · Total ploting tersinkron: ${nextList.length} · Ditolak bentrok: ${rejected.length}`,
      'IMPORT'
    );
    setImportModalOpen(false);
    onNotify(
      `Import selesai: ${validRows.length} jadwal valid diproses (${nextList.length} total tersinkron)${
        rejected.length > 0 ? ` · ${rejected.length} baris bentrok dilewati` : ''
      }.`,
      rejected.length > 0 ? 'info' : 'success'
    );
  };

  // --- Copy & Paste Kotak Penempatan DUDI Helpers ---
  const visibleRowKeys = useMemo(
    () => filteredStudentRows.map((r) => r.rowKey),
    [filteredStudentRows]
  );

  const selectedVisiblePasteCount = useMemo(
    () => visibleRowKeys.filter((k) => selectedPasteRowKeys.includes(k)).length,
    [visibleRowKeys, selectedPasteRowKeys]
  );

  const allVisiblePasteSelected =
    visibleRowKeys.length > 0 && selectedVisiblePasteCount === visibleRowKeys.length;

  const toggleSelectPasteRow = (rowKey: string) => {
    setSelectedPasteRowKeys((prev) =>
      prev.includes(rowKey) ? prev.filter((k) => k !== rowKey) : [...prev, rowKey]
    );
  };

  const toggleSelectAllVisiblePasteRows = () => {
    if (allVisiblePasteSelected) {
      const visibleSet = new Set(visibleRowKeys);
      setSelectedPasteRowKeys((prev) => prev.filter((k) => !visibleSet.has(k)));
    } else {
      setSelectedPasteRowKeys((prev) => {
        const nextSet = new Set(prev);
        visibleRowKeys.forEach((k) => nextSet.add(k));
        return Array.from(nextSet);
      });
    }
  };

  const handleCopyPlotingRecord = (record: PlotingRecord) => {
    setCopiedPloting(record);
    setSelectedPlotingId(record.id);
    setBlockContextMenu(null);
    setPasteConflictReport(null);
    onNotify(
      `Jadwal tersalin: ${record.dudi} (${record.tanggal_awal_pkl} – ${record.tanggal_akhir_pkl}, ${
        record.gel_pkl || 'Gel 1'
      }).`,
      'info'
    );
  };

  const handleClearCopiedPloting = () => {
    setCopiedPloting(null);
    setBulkPasteModalOpen(false);
  };

  const handlePasteToTargets = (targetStudents: Siswa[], sourceOverride?: PlotingRecord) => {
    const source = sourceOverride || copiedPloting;
    if (!source || targetStudents.length === 0) return;

    const matchedMaster = matchDudiWithMaster(source.dudi, dudiList);
    const resolvedDudiName = matchedMaster.dudi ? matchedMaster.dudi.nama_dudi : source.dudi.trim();
    const resolvedKotaDudi =
      source.kota_dudi?.trim().toUpperCase() || matchedMaster.dudi?.kota_dudi || '';
    const resolvedCqJabatan =
      source.cq_jabatan?.trim() || matchedMaster.dudi?.cq_jabatan || 'HRD Manager';

    const now = Date.now();
    const startNo = getNextNumber(plotingList);
    const workingList: PlotingRecord[] = [...plotingList];
    const acceptedRecords: PlotingRecord[] = [];
    const skippedConflicts: Array<{
      siswaName: string;
      rombel: string;
      existingDudi: string;
      overlapRangeText: string;
    }> = [];
    const succeededStudentIds = new Set<string>();

    targetStudents.forEach((targetSiswa) => {
      if (isPlotingActiveStatus(source.status)) {
        const conflicts = findPlotingConflicts({
          candidates: [
            {
              id: targetSiswa.id,
              nama_siswa: targetSiswa.nama_siswa,
              nipd: targetSiswa.nipd,
            },
          ],
          startDate: source.tanggal_awal_pkl,
          endDate: source.tanggal_akhir_pkl,
          plotingList: workingList,
        });
        if (conflicts.length > 0) {
          skippedConflicts.push({
            siswaName: targetSiswa.nama_siswa,
            rombel: targetSiswa.rombel || '-',
            existingDudi: conflicts[0].existingRecord.dudi,
            overlapRangeText: conflicts[0].overlapRangeText,
          });
          return;
        }
      }

      const newRec: PlotingRecord = {
        id: generateUid('plot'),
        no: startNo + acceptedRecords.length,
        siswa_id: targetSiswa.id,
        nama_siswa: targetSiswa.nama_siswa,
        nipd: targetSiswa.nipd,
        rombel: targetSiswa.rombel,
        jurusan: targetSiswa.jurusan,
        dudi: resolvedDudiName,
        kota_dudi: resolvedKotaDudi,
        cq_jabatan: resolvedCqJabatan,
        program_keahlian:
          source.program_keahlian ||
          detectOfficialJurusansFromStudents([targetSiswa])[0] ||
          targetSiswa.jurusan,
        tanggal_awal_pkl: source.tanggal_awal_pkl,
        tanggal_akhir_pkl: source.tanggal_akhir_pkl,
        periode_pkl:
          source.periode_pkl ||
          estimatePeriodeFromDates(source.tanggal_awal_pkl, source.tanggal_akhir_pkl),
        gel_pkl: source.gel_pkl || 'Gel 1',
        status: source.status,
        catatan: source.catatan || '',
        updated_at: now,
        updatedBy: undefined,
        updatedAt: now,
      };

      acceptedRecords.push(newRec);
      workingList.push(newRec);
      succeededStudentIds.add(targetSiswa.id);
    });

    if (acceptedRecords.length > 0) {
      onSavePlotingList(
        renumberSequential(workingList),
        `Paste jadwal ${resolvedDudiName} ke ${acceptedRecords.length} siswa`,
        `Jadwal: ${source.tanggal_awal_pkl} s/d ${source.tanggal_akhir_pkl} (${
          source.gel_pkl || 'Gel 1'
        }) · Siswa: ${acceptedRecords
          .map((r) => r.nama_siswa)
          .slice(0, 4)
          .join(', ')}${
          acceptedRecords.length > 4 ? ` (+${acceptedRecords.length - 4} lainnya)` : ''
        }${skippedConflicts.length > 0 ? ` · Dilewati bentrok: ${skippedConflicts.length}` : ''}`,
        'CREATE'
      );

      setSelectedPasteRowKeys((prev) =>
        prev.filter((rowKey) => {
          const matchedRow = unifiedStudentRows.find((r) => r.rowKey === rowKey);
          return matchedRow ? !succeededStudentIds.has(matchedRow.siswa.id) : true;
        })
      );
    }

    if (skippedConflicts.length > 0) {
      setPasteConflictReport({
        dudi: resolvedDudiName,
        rangeText: `${source.tanggal_awal_pkl} – ${source.tanggal_akhir_pkl}`,
        savedCount: acceptedRecords.length,
        conflicts: skippedConflicts,
      });

      const first = skippedConflicts[0];
      const summaryNames = skippedConflicts
        .slice(0, 2)
        .map((c) => `${c.siswaName} (${c.existingDudi})`)
        .join(', ');
      const extraText =
        skippedConflicts.length > 2 ? ` dan ${skippedConflicts.length - 2} lainnya` : '';

      if (acceptedRecords.length > 0) {
        onNotify(
          `${acceptedRecords.length} siswa berhasil di-paste ke ${resolvedDudiName}. ${skippedConflicts.length} siswa dilewati karena bentrok: ${summaryNames}${extraText}.`,
          'info'
        );
      } else {
        onNotify(
          `Paste ditolak! ${first.siswaName} bentrok dengan ${first.existingDudi} (${first.overlapRangeText})${
            skippedConflicts.length > 1 ? ` (+${skippedConflicts.length - 1} siswa lainnya)` : ''
          }.`,
          'error'
        );
      }
    } else if (acceptedRecords.length > 0) {
      setPasteConflictReport(null);
      onNotify(
        `Jadwal ${resolvedDudiName} (${source.gel_pkl || 'Gel 1'}) berhasil di-paste ke ${
          acceptedRecords.length === 1 ? acceptedRecords[0].nama_siswa : `${acceptedRecords.length} siswa`
        } & tersinkron ke Cloud.`,
        'success'
      );
    }
  };

  // Bulk Paste Modal filtered rows & live conflict lookup
  const bulkPasteFilteredRows = useMemo(() => {
    if (!bulkPasteModalOpen) return [];
    const q = normalizeText(bulkPasteSearch);
    return unifiedStudentRows.filter((row) => {
      const matchKelas =
        bulkPasteKelas === 'SEMUA' ||
        normalizeText(row.siswa.rombel) === normalizeText(bulkPasteKelas);
      const matchQ =
        !q ||
        normalizeText(row.siswa.nama_siswa).includes(q) ||
        normalizeText(row.siswa.nipd).includes(q) ||
        normalizeText(row.siswa.jurusan).includes(q);
      return matchKelas && matchQ;
    });
  }, [bulkPasteModalOpen, unifiedStudentRows, bulkPasteSearch, bulkPasteKelas]);

  const bulkPasteConflictMap = useMemo(() => {
    const map = new Map<string, PlotingConflictDetail[]>();
    if (!bulkPasteModalOpen || !copiedPloting || !isPlotingActiveStatus(copiedPloting.status)) {
      return map;
    }
    const candidates = unifiedStudentRows.map((r) => ({
      id: r.siswa.id,
      nama_siswa: r.siswa.nama_siswa,
      nipd: r.siswa.nipd,
    }));
    const conflicts = findPlotingConflicts({
      candidates,
      startDate: copiedPloting.tanggal_awal_pkl,
      endDate: copiedPloting.tanggal_akhir_pkl,
      plotingList,
    });
    conflicts.forEach((c) => {
      if (!c.siswaId) return;
      const arr = map.get(c.siswaId) || [];
      arr.push(c);
      map.set(c.siswaId, arr);
    });
    return map;
  }, [bulkPasteModalOpen, copiedPloting, unifiedStudentRows, plotingList]);

  // Global keyboard shortcuts (Ctrl+C, Ctrl+V, Esc) & close right-click context menu
  useEffect(() => {
    if (!blockContextMenu) return;
    const closeMenu = () => setBlockContextMenu(null);
    window.addEventListener('mousedown', closeMenu);
    window.addEventListener('scroll', closeMenu, true);
    return () => {
      window.removeEventListener('mousedown', closeMenu);
      window.removeEventListener('scroll', closeMenu, true);
    };
  }, [blockContextMenu]);

  const latestCopyPasteRef = useRef({
    copiedPloting,
    selectedPlotingId,
    hoveredPlotingRecord,
    hoveredRowKey,
    selectedPasteRowKeys,
    editingRecord,
    modalOpen,
    importModalOpen,
    bulkPasteModalOpen,
    remapTarget,
    deleteTarget,
    deleteStudentTarget,
    blockContextMenu,
    isMatrixFullscreen,
    plotingList,
    unifiedStudentRows,
    filteredStudentRows,
    handleCopyPlotingRecord,
    handlePasteToTargets,
    onNotify,
  });
  latestCopyPasteRef.current = {
    copiedPloting,
    selectedPlotingId,
    hoveredPlotingRecord,
    hoveredRowKey,
    selectedPasteRowKeys,
    editingRecord,
    modalOpen,
    importModalOpen,
    bulkPasteModalOpen,
    remapTarget,
    deleteTarget,
    deleteStudentTarget,
    blockContextMenu,
    isMatrixFullscreen,
    plotingList,
    unifiedStudentRows,
    filteredStudentRows,
    handleCopyPlotingRecord,
    handlePasteToTargets,
    onNotify,
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const state = latestCopyPasteRef.current;
      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName?.toLowerCase();
      const isTextField =
        (tag === 'input' && (targetEl as HTMLInputElement).type !== 'checkbox') ||
        tag === 'textarea' ||
        tag === 'select' ||
        Boolean(targetEl?.isContentEditable);

      if (e.key === 'Escape') {
        if (state.blockContextMenu) {
          e.preventDefault();
          setBlockContextMenu(null);
          return;
        }
        if (state.deleteStudentTarget) {
          e.preventDefault();
          setDeleteStudentTarget(null);
          return;
        }
        if (state.bulkPasteModalOpen) {
          e.preventDefault();
          setBulkPasteModalOpen(false);
          return;
        }
        if (
          state.copiedPloting &&
          !state.modalOpen &&
          !state.importModalOpen &&
          !state.remapTarget &&
          !state.deleteTarget
        ) {
          e.preventDefault();
          setCopiedPloting(null);
          state.onNotify('Salinan jadwal dibersihkan.', 'info');
          return;
        }
        if (
          state.isMatrixFullscreen &&
          !state.modalOpen &&
          !state.importModalOpen &&
          !state.remapTarget &&
          !state.deleteTarget
        ) {
          e.preventDefault();
          setIsMatrixFullscreen(false);
        }
        return;
      }

      if (isTextField) return;
      if (
        state.importModalOpen ||
        state.remapTarget ||
        state.deleteTarget ||
        state.deleteStudentTarget ||
        state.bulkPasteModalOpen
      ) {
        return;
      }

      const isMod = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;
      if (!isMod) return;

      const keyLower = e.key.toLowerCase();
      if (keyLower === 'c') {
        const selectionText = window.getSelection()?.toString();
        if (selectionText && selectionText.length > 0) return;

        const targetRec =
          (state.modalOpen && state.editingRecord) ||
          (state.selectedPlotingId
            ? state.plotingList.find((p) => p.id === state.selectedPlotingId) || null
            : null) ||
          state.hoveredPlotingRecord;

        if (targetRec) {
          e.preventDefault();
          state.handleCopyPlotingRecord(targetRec);
        }
      } else if (keyLower === 'v') {
        if (!state.copiedPloting || state.modalOpen) return;
        e.preventDefault();

        if (state.selectedPasteRowKeys.length > 0) {
          const keySet = new Set(state.selectedPasteRowKeys);
          const targets = state.unifiedStudentRows
            .filter((r) => keySet.has(r.rowKey))
            .map((r) => r.siswa);
          if (targets.length > 0) {
            state.handlePasteToTargets(targets);
          }
          return;
        }

        if (state.hoveredRowKey) {
          const row =
            state.filteredStudentRows.find((r) => r.rowKey === state.hoveredRowKey) ||
            state.unifiedStudentRows.find((r) => r.rowKey === state.hoveredRowKey);
          if (row) {
            state.handlePasteToTargets([row.siswa]);
            return;
          }
        }

        state.onNotify(
          'Arahkan kursor ke baris siswa tujuan atau centang beberapa siswa, lalu tekan Ctrl + V.',
          'info'
        );
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const stepMatrixZoom = (dir: -1 | 1) => {
    const idx = MATRIX_ZOOM_LEVELS.indexOf(
      matrixZoom as (typeof MATRIX_ZOOM_LEVELS)[number]
    );
    if (dir === -1) {
      if (idx > 0) setMatrixZoom(MATRIX_ZOOM_LEVELS[idx - 1]);
      else setMatrixZoom(MATRIX_ZOOM_LEVELS[0]);
    } else {
      if (idx >= 0 && idx < MATRIX_ZOOM_LEVELS.length - 1) {
        setMatrixZoom(MATRIX_ZOOM_LEVELS[idx + 1]);
      }
    }
  };

  const renderMultiCriteriaFilterBar = (compact = false) => (
    <section
      className={`relative z-50 bg-white border border-slate-200 rounded-lg ${
        compact ? 'px-3.5 py-2.5 space-y-2 shrink-0' : 'p-4 space-y-3'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
            Filter Multi-Kriteria Timetable
          </h3>
          {compact && (
            <span className="text-[11px] font-mono-tabular text-slate-500">
              · {filteredStudentRows.length} / {unifiedStudentRows.length} siswa tampil
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showInactiveHistory}
              onChange={(e) => setShowInactiveHistory(e.target.checked)}
              className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            Tampilkan riwayat Pindah/Batal
          </label>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded cursor-pointer whitespace-nowrap"
            >
              <FilterX className="w-3.5 h-3.5" />
              Reset Semua Filter
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-2">
        <SearchableFilterSelect
          value={filterSiswaRowKey}
          onChange={setFilterSiswaRowKey}
          textFilterValue={searchQuery}
          onTextFilterChange={setSearchQuery}
          options={siswaSelectOptions}
          allLabel="Semua Siswa / NIPD"
          ariaLabel="Filter Nama Siswa atau NIPD"
          compact={compact}
        />

        <SearchableFilterSelect
          value={filterKelas}
          onChange={setFilterKelas}
          options={kelasSelectOptions}
          allLabel="Semua Kelas"
          ariaLabel="Filter Kelas"
          compact={compact}
        />

        <SearchableFilterSelect
          value={filterJurusan}
          onChange={setFilterJurusan}
          options={jurusanSelectOptions}
          allLabel="Semua Program Keahlian"
          ariaLabel="Filter Program Keahlian / Jurusan"
          compact={compact}
        />

        <SearchableFilterSelect
          value={filterDudi}
          onChange={setFilterDudi}
          options={dudiSelectOptions}
          allLabel="Semua Industri / DUDI"
          ariaLabel="Filter Nama DUDI / Industri"
          compact={compact}
        />

        <SearchableFilterSelect
          value={filterKota}
          onChange={setFilterKota}
          options={kotaSelectOptions}
          allLabel="Semua Kota / Wilayah"
          ariaLabel="Filter Kota / Wilayah DUDI"
          compact={compact}
        />

        <SearchableFilterSelect
          value={filterBulan}
          onChange={setFilterBulan}
          options={gelBulanSelectOptions}
          allLabel={`Semua Gelombang / Bulan (${selectedYear})`}
          ariaLabel="Filter Gelombang, Periode, atau Bulan"
          compact={compact}
          alignRight
        />

        <SearchableFilterSelect
          value={filterStatus}
          onChange={(val) => setFilterStatus(val as PlotingFilterStatus)}
          options={statusSelectOptions}
          allValue="semua"
          allLabel="Semua Status Ploting"
          ariaLabel="Filter Status Ploting"
          compact={compact}
          alignRight
        />
      </div>
    </section>
  );

  return (
    <div className="space-y-5 min-w-0 w-full">
      {/* Top Action & Toolbar Header */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-sm sm:text-base font-bold text-slate-900">
              Matriks Ploting &amp; Timetable PKL ({selectedYear})
            </h2>
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <CalendarRange className="w-3.5 h-3.5 text-blue-700" />
              <span>Rentang tanggal eksak lintas bulan · Sinkron 2 arah dengan Surat</span>
            </div>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
              Rencana
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-600 inline-block" />
              Permohonan
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
              Aktif / Pengantar
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-slate-400 inline-block" />
              Pindah / Dibatalkan
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-300 rounded-md px-2.5 py-1.5">
            <span className="text-xs font-medium text-slate-600 whitespace-nowrap">Tahun:</span>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="text-xs font-semibold font-mono-tabular text-slate-900 bg-transparent focus:outline-none cursor-pointer"
            >
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleRunAudit}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              allActiveAuditIssues.length > 0
                ? 'bg-red-50 text-red-800 border-red-300 hover:bg-red-100'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {allActiveAuditIssues.length > 0 ? (
              <ShieldAlert className="w-3.5 h-3.5 text-red-600" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            )}
            Audit Bentrok Jadwal
            {allActiveAuditIssues.length > 0 && (
              <span className="font-mono-tabular text-red-700">
                ({allActiveAuditIssues.length})
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => downloadPlotingTemplateExcel()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Template Excel
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Import Excel Ploting
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls"
            onChange={handlePickImportFile}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => {
              exportPlotingMatrixToExcel({
                siswaList: filteredStudentRows.map((r) => r.siswa),
                plotingList,
                year: selectedYear,
              });
              onNotify(
                `Matriks Ploting ${selectedYear} berhasil diekspor ke Excel (.xlsx).`,
                'success'
              );
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel Ploting
          </button>

          <button
            type="button"
            onClick={() => openAddModal()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Plot Siswa Baru
          </button>
        </div>
      </section>

      {/* Warning Banner: Duplicate Student Records Detected in Master Siswa / Ploting */}
      {duplicateStudentAnalysis.hasIssues && (
        <section className="bg-amber-50 border border-amber-300 rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <h3 className="text-xs font-bold text-amber-950">
                  Peringatan: Terdeteksi Data Siswa Dobel / Jadwal Terpisah ({duplicateStudentAnalysis.groups.length} Siswa)
                </h3>
                <p className="text-[11px] text-amber-900 mt-0.5 leading-relaxed">
                  Pada tabel di bawah, jadwal sudah otomatis digabung agar tampil dalam 1 baris tanpa menghilangkan gelombang PKL.
                  {duplicateStudentAnalysis.extraMasterRowCount > 0 && (
                    <> Ditemukan <strong>{duplicateStudentAnalysis.extraMasterRowCount}</strong> baris duplikat di Master Siswa.</>
                  )}
                  {duplicateStudentAnalysis.unlinkedPlotingCount > 0 && (
                    <> Ditemukan <strong>{duplicateStudentAnalysis.unlinkedPlotingCount}</strong> jadwal ploting yang belum tertaut ke ID siswa utama.</>
                  )}
                  {duplicateStudentAnalysis.exactDuplicatePlotingCount > 0 && (
                    <> Ditemukan <strong>{duplicateStudentAnalysis.exactDuplicatePlotingCount}</strong> jadwal identik ganda.</>
                  )}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onDeduplicateStudents}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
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
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-white border border-amber-200 text-[11px] text-slate-800"
                >
                  <strong className="text-slate-900">{g.namaSiswa}</strong>
                  <span className="text-slate-500 font-mono-tabular">
                    ({g.rombel || '-'}
                    {g.masterRowCount > 1 ? ` · ${g.masterRowCount} data siswa` : ''}
                    {g.plotingCount > 0 ? ` · ${g.plotingCount} jadwal` : ''})
                  </span>
                </span>
              ))}
              {duplicateStudentAnalysis.groups.length > 6 && (
                <span className="inline-flex items-center px-2.5 py-1 text-[11px] font-medium text-amber-900">
                  +{duplicateStudentAnalysis.groups.length - 6} siswa lainnya
                </span>
              )}
            </div>
          )}
        </section>
      )}

      {/* Audit Conflict Banner (Visible when user runs audit or active conflicts exist) */}
      {(auditIssues !== null || allActiveAuditIssues.length > 0) &&
        (auditIssues ?? allActiveAuditIssues).length > 0 && (
          <section className="bg-red-50 border border-red-300 rounded-lg p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-xs font-bold text-red-900">
                    Ditemukan {(auditIssues ?? allActiveAuditIssues).length} Bentrokan Jadwal PKL Aktif
                  </h3>
                  <p className="text-[11px] text-red-800 mt-0.5">
                    Siswa di bawah ini memiliki 2 jadwal PKL aktif yang tanggalnya bertabrakan. Ubah jadwal lama menjadi <strong>Pindah Tempat</strong> atau edit rentang tanggalnya.
                  </p>
                </div>
              </div>
              {auditIssues !== null && (
                <button
                  type="button"
                  onClick={() => setAuditIssues(null)}
                  className="text-red-700 hover:text-red-950 p-1 cursor-pointer"
                  aria-label="Tutup banner audit"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {(auditIssues ?? allActiveAuditIssues).map((issue, idx) => (
                <div
                  key={`${issue.recordA.id}_${issue.recordB.id}_${idx}`}
                  className="bg-white border border-red-200 rounded-md px-3 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900">
                      {issue.siswaName}{' '}
                      <span className="font-normal text-slate-500 font-mono-tabular">
                        ({issue.rombel || '-'} · {issue.nipd || '-'})
                      </span>
                    </div>
                    <div className="text-[11px] text-red-800 mt-0.5">
                      Bentrok tanggal <strong className="font-mono-tabular">{issue.overlapRangeText}</strong> antara{' '}
                      <strong>{issue.recordA.dudi}</strong> ({formatShortIndoRange(issue.recordA.tanggal_awal_pkl, issue.recordA.tanggal_akhir_pkl)}) dan{' '}
                      <strong>{issue.recordB.dudi}</strong> ({formatShortIndoRange(issue.recordB.tanggal_awal_pkl, issue.recordB.tanggal_akhir_pkl)}).
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleMarkConflictRecordAsPindah(issue.recordA.id)}
                      className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded cursor-pointer whitespace-nowrap"
                    >
                      Tandai {issue.recordA.dudi.slice(0, 18)} Pindah
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(issue.recordB)}
                      className="px-2.5 py-1 text-[11px] font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded cursor-pointer whitespace-nowrap"
                    >
                      Edit Jadwal
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

      {/* Warning Banner: Unregistered DUDIs in Ploting Data */}
      {unregisteredPlotingDudis.length > 0 && (
        <section className="bg-amber-50 border border-amber-300 rounded-lg p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-xs font-bold text-amber-950">
                  Peringatan: {unregisteredPlotingDudis.length} Nama Industri / DUDI di Ploting Belum Cocok dengan Master Database DUDI
                </h3>
                <p className="text-[11px] text-amber-900 mt-0.5">
                  Agar sinkron dengan data surat &amp; Master Database, samakan nama industri di bawah ini dengan data resmi di Master DUDI atau tambahkan sebagai DUDI baru.
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-2 max-h-60 overflow-y-auto">
            {unregisteredPlotingDudis.map((item) => (
              <div
                key={item.dudiKey}
                className="bg-white border border-amber-200 rounded-md px-3 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 flex flex-wrap items-center gap-2">
                    <span>{item.rawName}</span>
                    {item.kotaDudi && (
                      <span className="text-[11px] font-normal text-slate-500">
                        ({item.kotaDudi})
                      </span>
                    )}
                    <span className="text-[11px] font-mono-tabular font-semibold text-amber-800">
                      · {item.recordCount} jadwal siswa
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 mt-0.5 truncate">
                    Siswa: {item.studentNames.slice(0, 3).join(', ')}
                    {item.studentNames.length > 3 ? ` (+${item.studentNames.length - 3} lainnya)` : ''}
                    {item.suggestedMaster && (
                      <span className="ml-2 text-blue-700 font-medium">
                        · Kemiripan dengan: <strong>{item.suggestedMaster.nama_dudi}</strong>
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {sortedMasterDudiList.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setRemapTarget(item);
                        setRemapMasterDudiId(
                          item.suggestedMaster?.id || sortedMasterDudiList[0]?.id || ''
                        );
                        setRemapSearchQuery('');
                        setRemapDropdownOpen(false);
                        setRemapHighlightedIdx(0);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded cursor-pointer whitespace-nowrap"
                    >
                      <GitMerge className="w-3 h-3" />
                      Samakan dengan Master DUDI
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onAddMasterDudiFromPloting({
                        nama_dudi: item.rawName,
                        kota_dudi: item.kotaDudi,
                        cq_jabatan: item.cqJabatan,
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded cursor-pointer whitespace-nowrap"
                  >
                    <PlusCircle className="w-3 h-3" />
                    Tambahkan ke Master DUDI
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Real-Time Summary Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Siswa</span>
            <Users className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 font-mono-tabular">
              {summaryStats.totalSiswa}
            </span>
            {hasActiveFilters && (
              <span className="text-xs text-slate-500 font-mono-tabular">
                / {unifiedStudentRows.length} total
              </span>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Sudah Terplot</span>
            <FileCheck2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-emerald-700 font-mono-tabular">
              {summaryStats.sudahTerplot}
            </span>
            <span className="text-xs text-slate-500 font-mono-tabular">
              (
              {summaryStats.totalSiswa > 0
                ? Math.round((summaryStats.sudahTerplot / summaryStats.totalSiswa) * 100)
                : 0}
              %)
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Belum Terplot</span>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-amber-700 font-mono-tabular">
              {summaryStats.belumTerplot}
            </span>
            <span className="text-xs text-slate-500">siswa menunggu plot</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total DUDI Terisi</span>
            <Building2 className="w-4 h-4 text-blue-700" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-blue-800 font-mono-tabular">
              {summaryStats.uniqueDudiCount}
            </span>
            <span className="text-xs text-slate-500 font-mono-tabular">
              {summaryStats.dudiGroups.length} kelompok jadwal
            </span>
          </div>
        </div>
      </section>

      {/* Multi-Criteria Filter Bar */}
      {renderMultiCriteriaFilterBar(false)}

      {/* Rekap per DUDI & Rentang Tanggal with 1-Click Buat / Cetak Surat */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <button
          type="button"
          onClick={() => setShowDudiRekap((v) => !v)}
          className="w-full px-4 py-3 flex items-center justify-between gap-2 bg-slate-50/70 hover:bg-slate-50 border-b border-slate-200 text-left cursor-pointer"
        >
          <div>
            <h3 className="text-xs font-bold text-slate-900">
              Rekap Penempatan per DUDI &amp; Rentang Tanggal ({summaryStats.dudiGroups.length} Kelompok)
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Klik 1 tombol untuk membuat Surat Permohonan atau Surat Pengantar PKL otomatis beserta daftar siswanya.
            </p>
          </div>
          {showDudiRekap ? (
            <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
          )}
        </button>

        {showDudiRekap && (
          <div>
            {summaryStats.dudiGroups.length > 0 && (
              <div className="px-4 py-2.5 bg-slate-50/40 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[220px] max-w-md">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={rekapDudiSearch}
                    onChange={(e) => setRekapDudiSearch(e.target.value)}
                    placeholder="Cari Nama DUDI / Industri, Kota, atau Gelombang..."
                    className="w-full pl-8 pr-8 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                  {rekapDudiSearch && (
                    <button
                      type="button"
                      onClick={() => setRekapDudiSearch('')}
                      aria-label="Hapus pencarian DUDI rekap"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <span className="text-[11px] text-slate-500 font-mono-tabular">
                  Menampilkan {filteredRekapDudiGroups.length} dari {summaryStats.dudiGroups.length} kelompok
                </span>
              </div>
            )}

            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {summaryStats.dudiGroups.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-slate-500">
                  Belum ada kelompok DUDI aktif yang sesuai filter saat ini.
                </div>
              ) : filteredRekapDudiGroups.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-slate-500 space-y-2">
                  <div>
                    Tidak ada kelompok DUDI yang cocok dengan pencarian &ldquo;{rekapDudiSearch}&rdquo;.
                  </div>
                  <button
                    type="button"
                    onClick={() => setRekapDudiSearch('')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                    Reset Pencarian DUDI
                  </button>
                </div>
              ) : (
                filteredRekapDudiGroups.map((group) => {
                  const sameStartKey = `${
                    canonicalizeDudiName(group.dudi) || normalizeText(group.dudi)
                  }|${normalizeIndoDateKey(group.tanggalAwal)}`;
                  const sameStartInfo = sameStartRekapSummaryMap.get(sameStartKey);
                  const hasSameStartPeers = (sameStartInfo?.groupCount || 0) > 1;
                  return (
                    <div
                      key={group.key}
                      className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-slate-900">{group.dudi}</span>
                          {group.kotaDudi && (
                            <span className="text-[11px] text-slate-500">· {group.kotaDudi}</span>
                          )}
                          <span className="text-[11px] font-mono-tabular text-blue-800 font-semibold">
                            · {group.records.length} siswa
                          </span>
                          {hasSameStartPeers && sameStartInfo && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold bg-blue-50 text-blue-800 border border-blue-200 rounded">
                              Berangkat bersama ({sameStartInfo.gelLabels.join(' + ')} ·{' '}
                              {sameStartInfo.totalSiswa} siswa)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-600 mt-0.5 flex flex-wrap items-center gap-2 font-mono-tabular">
                          <span>
                            {group.tanggalAwal} s/d {group.tanggalAkhir}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{group.gelPkl}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              group.hasPengantar
                                ? 'text-emerald-700 font-semibold font-sans'
                                : group.hasPermohonan
                                  ? 'text-amber-700 font-semibold font-sans'
                                  : 'text-blue-700 font-semibold font-sans'
                            }
                          >
                            {group.hasPengantar
                              ? 'Status: Aktif / Pengantar'
                              : group.hasPermohonan
                                ? 'Status: Permohonan'
                                : 'Status: Rencana'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleTriggerLetterFromGroup(group, 'permohonan')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <FilePlus2 className="w-3 h-3" />
                          Buat Surat Permohonan
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTriggerLetterFromGroup(group, 'pengantar')}
                          title={
                            hasSameStartPeers && sameStartInfo
                              ? `Gabung ${sameStartInfo.groupCount} kelompok (${sameStartInfo.totalSiswa} siswa) yang berangkat ${group.tanggalAwal} ke dalam 1 Surat Pengantar & 1 Lampiran`
                              : 'Buat Surat Pengantar PKL'
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <FilePlus2 className="w-3 h-3" />
                          {hasSameStartPeers && sameStartInfo
                            ? `Buat Surat Pengantar (Gabung ${sameStartInfo.totalSiswa})`
                            : 'Buat Surat Pengantar'}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </section>

      {/* Paste Conflict Warning Banner */}
      {pasteConflictReport && pasteConflictReport.conflicts.length > 0 && (
        <section className="bg-red-50 border border-red-300 rounded-lg p-4 space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-xs font-bold text-red-900">
                  Peringatan Anti-Bentrok saat Paste ke {pasteConflictReport.dudi} ({pasteConflictReport.rangeText})
                </h3>
                <p className="text-[11px] text-red-800 mt-0.5">
                  {pasteConflictReport.savedCount > 0 ? (
                    <>
                      <strong>{pasteConflictReport.savedCount} siswa</strong> yang kosong berhasil ditempel.{' '}
                    </>
                  ) : null}
                  <strong>{pasteConflictReport.conflicts.length} siswa</strong> berikut dilewati karena sudah memiliki penempatan PKL aktif pada tanggal yang beririsan:
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPasteConflictReport(null)}
              className="text-red-700 hover:text-red-950 p-1 cursor-pointer"
              aria-label="Tutup peringatan paste bentrok"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="space-y-1.5 max-h-44 overflow-y-auto">
            {pasteConflictReport.conflicts.map((c, idx) => (
              <div
                key={`${c.siswaName}_${idx}`}
                className="bg-white border border-red-200 rounded px-3 py-1.5 text-[11px] text-red-950 flex flex-wrap items-center justify-between gap-2"
              >
                <span>
                  <strong>{c.siswaName}</strong> ({c.rombel})
                </span>
                <span className="text-red-800">
                  Bentrok dengan <strong>{c.existingDudi}</strong> (
                  <span className="font-mono-tabular">{c.overlapRangeText}</span>)
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 12-Month Timetable Matrix Area (Normal + Fullscreen Mode with Zoom & Filters) */}
      <div
        className={
          isMatrixFullscreen
            ? 'fixed inset-0 z-40 bg-slate-100 flex flex-col p-3 sm:p-4 gap-2.5 overflow-hidden'
            : 'space-y-4'
        }
      >
        {isMatrixFullscreen && (
          <>
            {/* Fullscreen Top Header & Action Bar */}
            <section className="bg-white border border-slate-200 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shrink-0 shadow-2xs">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-sm font-bold text-slate-900">
                  Matriks Ploting &amp; Timetable PKL ({selectedYear}) — Layar Penuh
                </h2>
                <div className="hidden md:flex items-center gap-2.5 text-[11px] text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
                    Rencana
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-xs bg-amber-600 inline-block" />
                    Permohonan
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
                    Aktif / Pengantar
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-xs bg-slate-400 inline-block" />
                    Pindah / Batal
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-300 rounded-md px-2 py-1">
                  <span className="text-[11px] font-medium text-slate-600">Tahun:</span>
                  <select
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(Number(e.target.value))}
                    className="text-xs font-semibold font-mono-tabular text-slate-900 bg-transparent focus:outline-none cursor-pointer"
                  >
                    {availableYears.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => openAddModal()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Plot Siswa Baru
                </button>

                <button
                  type="button"
                  onClick={() => setIsMatrixFullscreen(false)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                  Keluar Layar Penuh (Esc)
                </button>
              </div>
            </section>

            {/* Full Multi-Criteria Filter Bar inside Fullscreen */}
            {renderMultiCriteriaFilterBar(true)}
          </>
        )}

        {/* 12-Month Timetable Matrix Table with Sticky Columns */}
        <section
          className={
            isMatrixFullscreen
              ? 'bg-white border border-slate-200 rounded-lg overflow-hidden min-w-0 w-full flex-1 min-h-0 flex flex-col shadow-xs'
              : 'bg-white border border-slate-200 rounded-lg overflow-hidden min-w-0 w-full'
          }
        >
          {/* Zoom & Fullscreen Matrix Controls Bar */}
          <div className="px-3.5 py-2 bg-slate-50/90 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
              <span className="font-semibold text-slate-800">
                Tabel Timetable ({selectedYear})
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                {filteredStudentRows.length} siswa tampil
              </span>
              <span className="hidden sm:inline text-slate-400">
                · Seret kotak jadwal ke bulan lain untuk geser kelompok DUDI &amp; gelombang secara serentak
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {/* Zoom Controls */}
              <div className="inline-flex items-center bg-white border border-slate-300 rounded-md overflow-hidden">
                <button
                  type="button"
                  onClick={() => stepMatrixZoom(-1)}
                  disabled={matrixZoom <= MATRIX_ZOOM_LEVELS[0]}
                  title="Perkecil tampilan tabel (Zoom Out)"
                  aria-label="Zoom Out tabel"
                  className="px-2 py-1 text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed border-r border-slate-200 cursor-pointer inline-flex items-center gap-1 text-xs"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <select
                  value={matrixZoom}
                  onChange={(e) => setMatrixZoom(Number(e.target.value))}
                  aria-label="Pilih skala zoom tabel"
                  className="px-2 py-1 text-[11px] font-semibold font-mono-tabular text-slate-800 bg-white focus:outline-none cursor-pointer"
                >
                  {MATRIX_ZOOM_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}%
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => stepMatrixZoom(1)}
                  disabled={matrixZoom >= MATRIX_ZOOM_LEVELS[MATRIX_ZOOM_LEVELS.length - 1]}
                  title="Perbesar tampilan tabel (Zoom In)"
                  aria-label="Zoom In tabel"
                  className="px-2 py-1 text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed border-l border-slate-200 cursor-pointer inline-flex items-center gap-1 text-xs"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>

              {matrixZoom !== 100 && (
                <button
                  type="button"
                  onClick={() => setMatrixZoom(100)}
                  title="Reset Zoom ke 100%"
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  100%
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsMatrixFullscreen((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                  isMatrixFullscreen
                    ? 'bg-slate-800 text-white border-slate-800 hover:bg-slate-900'
                    : 'bg-white text-blue-800 border-blue-300 hover:bg-blue-50'
                }`}
              >
                {isMatrixFullscreen ? (
                  <>
                    <Minimize2 className="w-3.5 h-3.5" />
                    Keluar Fullscreen
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-3.5 h-3.5" />
                    Layar Penuh
                  </>
                )}
              </button>
            </div>
          </div>

          <div
            className={
              isMatrixFullscreen
                ? 'w-full max-w-full overflow-x-auto overflow-y-auto flex-1 min-h-0'
                : 'w-full max-w-full overflow-x-auto overflow-y-auto max-h-[75vh]'
            }
            style={{ WebkitOverflowScrolling: 'touch' }}
          >
            <table
              className="w-full min-w-[1508px] sm:min-w-[1563px] table-fixed border-separate border-spacing-0 text-left"
              style={{ zoom: matrixZoom / 100 } as React.CSSProperties}
            >
            <thead>
              <tr className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-700">
                <th className="sticky left-0 top-0 z-40 bg-slate-50 w-[48px] min-w-[48px] px-2.5 py-3 text-center border-b border-r border-slate-200">
                  NO
                </th>
                <th className="sticky left-[48px] top-0 z-40 bg-slate-50 w-[165px] min-w-[165px] sm:w-[220px] sm:min-w-[220px] px-3 py-3 border-b border-r border-slate-200">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={toggleSelectAllVisiblePasteRows}
                      title={
                        allVisiblePasteSelected
                          ? 'Batal pilih semua siswa tampil'
                          : 'Pilih semua siswa tampil untuk Paste Massal'
                      }
                      className="text-slate-600 hover:text-blue-700 cursor-pointer shrink-0"
                    >
                      {allVisiblePasteSelected ? (
                        <CheckSquare className="w-4 h-4 text-blue-700" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400" />
                      )}
                    </button>
                    <span className="truncate">NAMA SISWA</span>
                    {selectedVisiblePasteCount > 0 && (
                      <span className="text-[10px] font-mono-tabular text-blue-700 shrink-0">
                        ({selectedVisiblePasteCount})
                      </span>
                    )}
                  </div>
                </th>
                <th className="sticky left-[213px] sm:left-[268px] top-0 z-40 bg-slate-50 w-[95px] min-w-[95px] px-2.5 py-3 border-b border-r border-slate-200 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)]">
                  KELAS
                </th>
                {MONTH_SHORT_LABELS.map((m, mIdx) => {
                  const isHighlighted = getFilteredMonthIdx(filterBulan) === mIdx;
                  return (
                    <th
                      key={m}
                      className={`sticky top-0 z-30 min-w-[100px] px-2 py-3 text-center border-b border-l border-slate-200 ${
                        isHighlighted ? 'bg-blue-100 text-blue-900' : 'bg-slate-50'
                      }`}
                    >
                      {m}
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody className="text-xs">
              {filteredStudentRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={15}
                    className="px-6 py-12 text-left sm:text-center text-sm text-slate-500 border-b border-slate-200"
                  >
                    Tidak ada siswa atau jadwal ploting yang sesuai dengan kriteria filter.
                  </td>
                </tr>
              ) : (
                filteredStudentRows.map((row, idx) => {
                  const isSpecificStatusFilter =
                    filterStatus === 'rencana' ||
                    filterStatus === 'permohonan' ||
                    filterStatus === 'pengantar' ||
                    filterStatus === 'pindah' ||
                    filterStatus === 'dibatalkan';
                  const visiblePlacements = (
                    isSpecificStatusFilter
                      ? row.allPlacements.filter((p) => p.status === filterStatus)
                      : showInactiveHistory
                        ? row.allPlacements
                        : row.activePlacements
                  ).filter((p) => {
                    if (
                      filterDudi !== 'SEMUA' &&
                      normalizeText(p.dudi) !== normalizeText(filterDudi)
                    ) {
                      return false;
                    }
                    if (
                      filterKota !== 'SEMUA' &&
                      normalizeText(resolvePlotingKota(p)) !== normalizeText(filterKota)
                    ) {
                      return false;
                    }
                    if (
                      filterBulan !== 'SEMUA' &&
                      !matchesGelPeriodeBulan(p, filterBulan)
                    ) {
                      return false;
                    }
                    return true;
                  });

                  const yearSpans = visiblePlacements
                    .map((record) => {
                      const span = getPlotingMonthSpanForYear(
                        record.tanggal_awal_pkl,
                        record.tanggal_akhir_pkl,
                        selectedYear
                      );
                      return span ? { record, span } : null;
                    })
                    .filter(
                      (
                        x
                      ): x is {
                        record: PlotingRecord;
                        span: NonNullable<ReturnType<typeof getPlotingMonthSpanForYear>>;
                      } => x !== null
                    );

                  const lanedItems = assignPlotingLanesForYear(yearSpans);
                  const isRowSelectedForPaste = selectedPasteRowKeys.includes(row.rowKey);
                  const stickyRowBg = row.hasConflict
                    ? 'bg-red-50'
                    : isRowSelectedForPaste
                      ? 'bg-blue-50/80'
                      : 'bg-white';
                  const stickyHoverBg = row.hasConflict
                    ? 'group-hover:bg-red-100'
                    : isRowSelectedForPaste
                      ? 'group-hover:bg-blue-100/70'
                      : 'group-hover:bg-slate-50';

                  return (
                    <tr
                      key={row.rowKey}
                      onMouseEnter={() => setHoveredRowKey(row.rowKey)}
                      onMouseLeave={() =>
                        setHoveredRowKey((prev) => (prev === row.rowKey ? null : prev))
                      }
                      className={`group ${
                        isRowSelectedForPaste ? 'bg-blue-50/40' : 'bg-white'
                      } hover:bg-slate-50`}
                    >
                      {/* Sticky Col 1: NO */}
                      <td
                        className={`sticky left-0 z-20 ${stickyRowBg} ${stickyHoverBg} w-[48px] min-w-[48px] px-2.5 py-2.5 text-center font-mono-tabular text-slate-600 border-b border-r border-slate-200 align-top`}
                      >
                        {idx + 1}
                      </td>

                      {/* Sticky Col 2: NAMA SISWA (+ Checkbox Multi-Select) */}
                      <td
                        className={`sticky left-[48px] z-20 ${stickyRowBg} ${stickyHoverBg} w-[165px] min-w-[165px] sm:w-[220px] sm:min-w-[220px] px-3 py-2 border-b border-r border-slate-200 align-top`}
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <div className="flex items-start gap-2 min-w-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleSelectPasteRow(row.rowKey);
                              }}
                              title={
                                isRowSelectedForPaste
                                  ? `Batal pilih ${row.siswa.nama_siswa}`
                                  : `Centang ${row.siswa.nama_siswa} untuk Paste Massal`
                              }
                              className="mt-0.5 text-slate-400 hover:text-blue-700 cursor-pointer shrink-0"
                            >
                              {isRowSelectedForPaste ? (
                                <CheckSquare className="w-4 h-4 text-blue-700" />
                              ) : (
                                <Square className="w-4 h-4 text-slate-300 group-hover:text-slate-400" />
                              )}
                            </button>
                            <div className="min-w-0">
                              <div
                                className="font-semibold text-slate-900 truncate"
                                title={row.siswa.nama_siswa}
                              >
                                {row.siswa.nama_siswa}
                              </div>
                              <div className="text-[10.5px] text-slate-500 font-mono-tabular truncate">
                                {row.siswa.nipd || '-'}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0">
                            {copiedPloting && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handlePasteToTargets([row.siswa]);
                                }}
                                title={`Paste jadwal ${copiedPloting.dudi} ke ${row.siswa.nama_siswa}`}
                                className="opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 px-1.5 py-0.5 text-[10px] font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded transition-opacity cursor-pointer inline-flex items-center gap-0.5"
                              >
                                <ClipboardPaste className="w-3 h-3" />
                                <span className="hidden sm:inline">Paste</span>
                              </button>
                            )}
                            {row.hasConflict ? (
                              <span
                                title="Siswa memiliki bentrok jadwal aktif!"
                                className="shrink-0 text-red-600 mt-0.5"
                              >
                                <AlertTriangle className="w-3.5 h-3.5" />
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openAddModal(row.siswa.id);
                                }}
                                title={`Tambah ploting untuk ${row.siswa.nama_siswa}`}
                                className="opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 p-1 text-blue-700 hover:bg-blue-50 rounded transition-opacity cursor-pointer shrink-0"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeleteStudentTarget({
                                  rowKey: row.rowKey,
                                  siswa: row.siswa,
                                  totalPlacements: row.allPlacements.length,
                                  activePlacements: row.activePlacements.length,
                                });
                              }}
                              title="Hapus Siswa Permanen dari Ploting & Master Database"
                              aria-label={`Hapus siswa ${row.siswa.nama_siswa}`}
                              className="opacity-75 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 p-1 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded transition-opacity cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </td>

                      {/* Sticky Col 3: KELAS */}
                      <td
                        className={`sticky left-[213px] sm:left-[268px] z-20 ${stickyRowBg} ${stickyHoverBg} w-[95px] min-w-[95px] px-2.5 py-2.5 border-b border-r border-slate-200 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)] align-top`}
                      >
                        <div className="font-medium text-slate-800 truncate">
                          {row.siswa.rombel || '-'}
                        </div>
                        <div className="text-[10px] text-slate-500 truncate">
                          {row.siswa.jurusan || ''}
                        </div>
                      </td>

                      {/* 12 Month Timeline Grid Track */}
                      <td colSpan={12} className="p-0 align-middle relative border-b border-slate-200">
                        <div
                          onDragOver={(e) => handleTrackDragOver(e, row.rowKey)}
                          onDragLeave={(e) => {
                            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                              setDragHover((prev) =>
                                prev?.rowKey === row.rowKey ? null : prev
                              );
                            }
                          }}
                          onDrop={(e) => handleTrackDrop(e, row.rowKey)}
                          className="relative w-full min-w-[1200px] min-h-[54px]"
                          style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(12, minmax(100px, 1fr))',
                          }}
                        >
                          {/* Background Month Grid Cells (clickable to Paste when clipboard active, or quick-add otherwise) */}
                          <div
                            className="absolute inset-0 grid pointer-events-auto"
                            style={{ gridTemplateColumns: 'repeat(12, minmax(100px, 1fr))' }}
                          >
                            {MONTH_SHORT_LABELS.map((m, mIdx) => {
                              const isMonthFiltered = getFilteredMonthIdx(filterBulan) === mIdx;
                              const isHoveredRow =
                                dragHover !== null &&
                                dragHover.rowKey === row.rowKey &&
                                dragState !== null;
                              const hoverEndIdx = isHoveredRow
                                ? Math.min(11, dragHover.targetMonthIdx + dragState.spanMonths - 1)
                                : -1;
                              const isDropSpanCell =
                                isHoveredRow &&
                                mIdx >= dragHover.targetMonthIdx &&
                                mIdx <= hoverEndIdx;
                              const isDropAnchorCell =
                                isHoveredRow && mIdx === dragHover.targetMonthIdx;

                              return (
                                <button
                                  key={m}
                                  type="button"
                                  onClick={() => {
                                    if (copiedPloting) {
                                      handlePasteToTargets([row.siswa]);
                                    } else {
                                      openAddModal(row.siswa.id, mIdx);
                                    }
                                  }}
                                  title={
                                    copiedPloting
                                      ? `Klik untuk Paste jadwal ${copiedPloting.dudi} (${copiedPloting.tanggal_awal_pkl} – ${copiedPloting.tanggal_akhir_pkl}) ke ${row.siswa.nama_siswa}`
                                      : `Klik untuk plot ${row.siswa.nama_siswa} mulai bulan ${MONTH_FULL_LABELS[mIdx]} ${selectedYear}`
                                  }
                                  className={`relative h-full border-l border-slate-200/80 transition-colors flex items-center justify-center group/cell cursor-pointer ${
                                    isDropSpanCell
                                      ? dragHover?.hasConflict
                                        ? 'bg-red-100/85 ring-2 ring-inset ring-red-400 border-dashed z-10'
                                        : 'bg-blue-100/80 ring-2 ring-inset ring-blue-500 border-dashed z-10'
                                      : isMonthFiltered
                                        ? 'bg-blue-50/40'
                                        : copiedPloting
                                          ? 'hover:bg-blue-50/80'
                                          : 'hover:bg-blue-50/40'
                                  }`}
                                >
                                  {isDropAnchorCell && dragHover ? (
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold font-mono-tabular shadow-xs whitespace-nowrap z-20 ${
                                        dragHover.hasConflict
                                          ? 'bg-red-600 text-white'
                                          : 'bg-blue-700 text-white'
                                      }`}
                                    >
                                      {dragHover.hasConflict
                                        ? 'Bentrok!'
                                        : `→ ${dragHover.previewRangeText}${
                                            dragHover.peerCount > 1
                                              ? ` (${dragHover.peerCount} siswa)`
                                              : ''
                                          }`}
                                    </span>
                                  ) : copiedPloting ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-700 text-white text-[10px] font-semibold shadow-xs opacity-0 group-hover/cell:opacity-100 transition-opacity whitespace-nowrap">
                                      <ClipboardPaste className="w-3 h-3" />
                                      Paste
                                    </span>
                                  ) : (
                                    <Plus className="w-3.5 h-3.5 text-blue-500 opacity-0 group-hover/cell:opacity-70 transition-opacity" />
                                  )}
                                </button>
                              );
                            })}
                          </div>

                          {/* Foreground Spanning Placement Blocks */}
                          {lanedItems.length > 0 && (
                            <div
                              className="relative z-10 w-full py-1.5 px-1 pointer-events-none"
                              style={{
                                gridColumn: '1 / span 12',
                                display: 'grid',
                                gridTemplateColumns: 'repeat(12, minmax(100px, 1fr))',
                                rowGap: '4px',
                              }}
                            >
                              {lanedItems.map(({ record, span, lane }) => {
                                const meta = getPlotingStatusMeta(record.status);
                                const shortRange = formatShortIndoRange(
                                  record.tanggal_awal_pkl,
                                  record.tanggal_akhir_pkl,
                                  selectedYear
                                );
                                const isBeingDragged = dragState?.record.id === record.id;
                                const isAnyDragging = dragState !== null;
                                const isCopiedSource = copiedPloting?.id === record.id;
                                const isSelectedBlock = selectedPlotingId === record.id;

                                return (
                                  <div
                                    key={record.id}
                                    role="button"
                                    tabIndex={0}
                                    draggable
                                    onMouseEnter={() => setHoveredPlotingRecord(record)}
                                    onMouseLeave={() =>
                                      setHoveredPlotingRecord((prev) =>
                                        prev?.id === record.id ? null : prev
                                      )
                                    }
                                    onFocus={() => setSelectedPlotingId(record.id)}
                                    onContextMenu={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setSelectedPlotingId(record.id);
                                      setBlockContextMenu({
                                        x: e.clientX,
                                        y: e.clientY,
                                        record,
                                      });
                                    }}
                                    onDragStart={(e) => {
                                      e.stopPropagation();
                                      e.dataTransfer.effectAllowed = 'move';
                                      e.dataTransfer.setData('text/plain', record.id);
                                      setDragState({
                                        record,
                                        originRowKey: row.rowKey,
                                        spanMonths: span.spanMonths,
                                        origStartMonthIdx: span.startMonthIdx,
                                      });
                                    }}
                                    onDragEnd={() => {
                                      setDragState(null);
                                      setDragHover(null);
                                      justDraggedRef.current = true;
                                      setTimeout(() => {
                                        justDraggedRef.current = false;
                                      }, 220);
                                    }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (justDraggedRef.current) return;
                                      setSelectedPlotingId(record.id);
                                      openEditModal(record);
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        setSelectedPlotingId(record.id);
                                        openEditModal(record);
                                      }
                                    }}
                                    title={`${record.dudi} (${record.gel_pkl || 'Gel 1'} · ${record.tanggal_awal_pkl} s/d ${record.tanggal_akhir_pkl}) · ${meta.label}. Seret ke kiri/kanan untuk memindah bulan, klik ikon Copy / Ctrl+C untuk menyalin, atau klik untuk edit.`}
                                    style={{
                                      gridColumn: `${span.startMonthIdx + 1} / span ${span.spanMonths}`,
                                      gridRow: lane + 1,
                                    }}
                                    className={`group/block ${
                                      isAnyDragging ? 'pointer-events-none' : 'pointer-events-auto'
                                    } ${
                                      isBeingDragged
                                        ? 'opacity-45 ring-2 ring-blue-500 cursor-grabbing'
                                        : isCopiedSource
                                          ? 'ring-2 ring-blue-600 ring-offset-1 cursor-grab active:cursor-grabbing'
                                          : isSelectedBlock
                                            ? 'ring-1 ring-blue-500 cursor-grab active:cursor-grabbing'
                                            : 'cursor-grab active:cursor-grabbing'
                                    } mx-0.5 px-2 py-1 rounded border text-left transition-all shadow-2xs flex items-center justify-between gap-1.5 min-w-0 select-none ${meta.containerClass}`}
                                  >
                                    <GripVertical className="w-3 h-3 opacity-40 shrink-0" />
                                    <div className="min-w-0 flex-1">
                                      <div className="text-[11px] font-bold truncate leading-tight">
                                        {span.clippedStart ? '← ' : ''}
                                        {record.dudi}
                                        {span.clippedEnd ? ' →' : ''}
                                      </div>
                                      <div className="text-[10px] font-mono-tabular truncate opacity-85 mt-0.5">
                                        {record.gel_pkl || 'Gel 1'} · {shortRange}
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      draggable={false}
                                      onMouseDown={(e) => e.stopPropagation()}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleCopyPlotingRecord(record);
                                      }}
                                      title="Salin jadwal ini (Ctrl+C)"
                                      aria-label={`Salin jadwal ${record.dudi}`}
                                      className="shrink-0 p-1 rounded bg-white/80 hover:bg-white text-blue-700 border border-blue-200/80 shadow-2xs opacity-85 sm:opacity-0 sm:group-hover/block:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                                    >
                                      <Copy className="w-3 h-3" />
                                    </button>
                                    <span
                                      className={`shrink-0 px-1.5 py-0.5 rounded text-[9.5px] font-semibold whitespace-nowrap ${meta.badgeClass}`}
                                    >
                                      {meta.shortLabel}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Sticky Floating Clipboard Banner Bar */}
      {copiedPloting && (
        <section
          className={`${
            isMatrixFullscreen ? 'shrink-0' : 'sticky bottom-3 z-30'
          } bg-blue-50/95 backdrop-blur-xs border-2 border-blue-500 rounded-lg px-4 py-3 shadow-lg flex flex-wrap items-center justify-between gap-3`}
        >
          <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
            <div className="w-8 h-8 rounded-md bg-blue-700 text-white flex items-center justify-center shrink-0">
              <Copy className="w-4 h-4" />
            </div>
            <p className="text-xs text-slate-800 leading-relaxed">
              Jadwal tersalin: <strong>{copiedPloting.dudi}</strong> (
              <strong className="font-mono-tabular">
                {copiedPloting.tanggal_awal_pkl} – {copiedPloting.tanggal_akhir_pkl}
              </strong>
              , <strong>{copiedPloting.gel_pkl || 'Gel 1'}</strong>) — Klik tombol{' '}
              <strong>Paste</strong> pada sel bulan siswa tujuan atau tekan{' '}
              <kbd className="px-1.5 py-0.5 text-[10.5px] font-mono-tabular font-semibold bg-white border border-blue-300 rounded shadow-2xs">
                Ctrl + V
              </kbd>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {selectedPasteRowKeys.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const keySet = new Set(selectedPasteRowKeys);
                    const targets = unifiedStudentRows
                      .filter((r) => keySet.has(r.rowKey))
                      .map((r) => r.siswa);
                    handlePasteToTargets(targets);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md shadow-xs transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  Paste ke Siswa Terpilih ({selectedPasteRowKeys.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPasteRowKeys([])}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md cursor-pointer whitespace-nowrap"
                >
                  Bersihkan Pilihan
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                setBulkPasteSearch('');
                setBulkPasteKelas(filterKelas !== 'SEMUA' ? filterKelas : 'SEMUA');
                setBulkPasteModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-900 bg-white hover:bg-blue-100 border border-blue-300 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <Users className="w-3.5 h-3.5" />
              Paste ke Banyak Siswa
            </button>

            <button
              type="button"
              onClick={handleClearCopiedPloting}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white hover:bg-red-50 border border-red-200 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              Batal / Bersihkan Salinan (Esc)
            </button>
          </div>
        </section>
      )}
      </div>

      {/* ADD / EDIT / TRANSFER PLOTING MODAL */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white border border-slate-200 rounded-lg shadow-xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {editingRecord
                    ? `Edit / Kelola Ploting — ${editingRecord.nama_siswa}`
                    : 'Plot Jadwal PKL Siswa (Tanggal Fleksibel)'}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {editingRecord
                    ? `${editingRecord.rombel || '-'} · NIPD ${editingRecord.nipd || '-'}`
                    : 'Pilih 1 atau banyak siswa sekaligus, tentukan DUDI dan rentang tanggal mulai–selesai.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-4">
              {/* Student Picker (only in Add Mode) */}
              {!editingRecord && (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">
                      Pilih Siswa ({modalSiswaIds.length} Terpilih)
                    </span>
                    <div className="flex items-center gap-2">
                      <select
                        value={modalSiswaKelas}
                        onChange={(e) => setModalSiswaKelas(e.target.value)}
                        className="px-2 py-1 text-xs bg-white border border-slate-300 rounded"
                      >
                        <option value="SEMUA">Semua Kelas</option>
                        {kelasOptions.map((k) => (
                          <option key={k} value={k}>
                            {k}
                          </option>
                        ))}
                      </select>
                      <div className="relative">
                        <Search className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={modalSiswaSearch}
                          onChange={(e) => setModalSiswaSearch(e.target.value)}
                          placeholder="Cari siswa..."
                          className="pl-7 pr-2 py-1 text-xs bg-white border border-slate-300 rounded w-40"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="max-h-44 overflow-y-auto divide-y divide-slate-100">
                    {filteredModalSiswa.map((s) => {
                      const checked = modalSiswaIds.includes(s.id);
                      const rowConflicts = modalStudentConflictMap.get(s.id);
                      return (
                        <label
                          key={s.id}
                          className={`flex items-center gap-2.5 px-3.5 py-2 text-xs cursor-pointer ${
                            checked
                              ? rowConflicts
                                ? 'bg-red-50'
                                : 'bg-blue-50/70'
                              : 'hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setModalSiswaIds((prev) =>
                                prev.includes(s.id)
                                  ? prev.filter((id) => id !== s.id)
                                  : [...prev, s.id]
                              )
                            }
                            className="sr-only"
                          />
                          {checked ? (
                            <CheckSquare className="w-4 h-4 text-blue-700 shrink-0" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-slate-900 truncate flex items-center gap-2">
                              <span className="truncate">{s.nama_siswa}</span>
                              {rowConflicts && rowConflicts.length > 0 && (
                                <span className="text-[10px] font-semibold text-red-700 shrink-0">
                                  Bentrok: {rowConflicts[0].existingRecord.dudi} (
                                  {rowConflicts[0].overlapRangeText})
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono-tabular truncate">
                              {s.rombel} · {s.nipd}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* DUDI & Dates Form */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-8 relative">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Industri / DUDI Tujuan
                  </label>
                  <input
                    type="text"
                    value={modalDudi}
                    onFocus={() => setShowModalDudiDropdown(true)}
                    onBlur={() => setTimeout(() => setShowModalDudiDropdown(false), 180)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setModalDudi(val);
                      setShowModalDudiDropdown(true);
                      const exact = dudiList.find(
                        (d) => normalizeText(d.nama_dudi) === normalizeText(val)
                      );
                      if (exact) {
                        setModalKotaDudi(exact.kota_dudi);
                        if (exact.cq_jabatan) setModalCqJabatan(exact.cq_jabatan);
                      }
                    }}
                    placeholder="Ketik atau pilih nama DUDI..."
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                  {showModalDudiDropdown && filteredModalDudi.length > 0 && (
                    <div className="absolute z-30 left-0 right-0 mt-1 max-h-44 overflow-y-auto bg-white border border-slate-300 rounded-md shadow-lg divide-y divide-slate-100">
                      {filteredModalDudi.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setModalDudi(d.nama_dudi);
                            setModalKotaDudi(d.kota_dudi);
                            if (d.cq_jabatan) setModalCqJabatan(d.cq_jabatan);
                            setShowModalDudiDropdown(false);
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-blue-50 cursor-pointer"
                        >
                          <div className="text-xs font-semibold text-slate-900">
                            {d.nama_dudi}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {d.kota_dudi} · {d.cq_jabatan}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="sm:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Kota DUDI
                  </label>
                  <input
                    type="text"
                    value={modalKotaDudi}
                    onChange={(e) => setModalKotaDudi(e.target.value.toUpperCase())}
                    placeholder="MADIUN / SURABAYA"
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-md uppercase"
                  />
                </div>

                <div className="sm:col-span-6">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    CQ / Jabatan Pimpinan
                  </label>
                  <CqCombobox
                    value={modalCqJabatan}
                    onChange={setModalCqJabatan}
                    cqList={cqList}
                    inputClassName="w-full pl-3 pr-8 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>

                <div className="sm:col-span-6">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Program Keahlian (Pilih / Ketik Manual)
                  </label>
                  <ProgramKeahlianCombobox
                    value={modalProgramKeahlian}
                    onChange={(val) => {
                      setModalPkManualOverride(true);
                      setModalProgramKeahlian(val);
                    }}
                    programKeahlianList={programKeahlianList}
                    extraOptions={programKeahlianExtraOptions}
                    placeholder="Pilih atau ketik Program Keahlian..."
                    inputClassName="w-full pl-3 pr-14 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>

                <div className="sm:col-span-6">
                  <IndoDateInput
                    label="Tanggal Mulai PKL"
                    value={modalTanggalAwal}
                    onChange={(val) => handleModalDateChange('awal', val)}
                  />
                </div>

                <div className="sm:col-span-6">
                  <IndoDateInput
                    label="Tanggal Selesai PKL"
                    value={modalTanggalAkhir}
                    onChange={(val) => handleModalDateChange('akhir', val)}
                  />
                </div>

                {editingRecord &&
                  editingGroupPeers.length > 1 &&
                  isPlotingActiveStatus(editingRecord.status) && (
                    <div className="sm:col-span-12 bg-blue-50/80 border border-blue-200 rounded-md px-3 py-2.5 space-y-1">
                      <label className="flex items-start gap-2 text-xs font-semibold text-blue-950 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={modalSyncGroupDates}
                          onChange={(e) => setModalSyncGroupDates(e.target.checked)}
                          className="mt-0.5 rounded border-blue-400 text-blue-700 focus:ring-blue-600 cursor-pointer"
                        />
                        <span>
                          Terapkan perubahan tanggal ke seluruh siswa dalam kelompok DUDI &amp; gelombang ini ({editingGroupPeers.length} siswa)
                        </span>
                      </label>
                      <p className="text-[11px] text-blue-800 pl-6 leading-snug">
                        Kelompok: <strong>{editingRecord.dudi}</strong> ·{' '}
                        <strong>{editingRecord.gel_pkl || 'Gel 1'}</strong> · Rentang saat ini{' '}
                        <span className="font-mono-tabular">
                          {editingRecord.tanggal_awal_pkl} s/d {editingRecord.tanggal_akhir_pkl}
                        </span>
                      </p>
                    </div>
                  )}

                <div className="sm:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Status Penempatan
                  </label>
                  <select
                    value={modalStatus}
                    onChange={(e) => setModalStatus(e.target.value as PlotingStatus)}
                    className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md font-medium"
                  >
                    {STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Gelombang (Otomatis Kronologis)
                  </label>
                  <GelombangInput
                    value={modalGelPkl}
                    onChange={(val) => {
                      setModalGelManualOverride(true);
                      setModalGelPkl(val);
                    }}
                    autoValue={autoModalGelPkl}
                    isManualOverride={modalGelManualOverride}
                    onResetToAuto={() => {
                      setModalGelManualOverride(false);
                      setModalGelPkl(autoModalGelPkl);
                    }}
                    options={GELOMBANG_OPTIONS}
                    inputClassName="w-full pl-2.5 pr-16 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>

                <div className="sm:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Periode PKL
                  </label>
                  <select
                    value={modalPeriodePkl}
                    onChange={(e) => setModalPeriodePkl(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {!PERIODE_PKL_OPTIONS.includes(
                      modalPeriodePkl as (typeof PERIODE_PKL_OPTIONS)[number]
                    ) &&
                      modalPeriodePkl && (
                        <option value={modalPeriodePkl}>{modalPeriodePkl}</option>
                      )}
                    {PERIODE_PKL_OPTIONS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-12">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Catatan / Alasan Pindah (Opsional)
                  </label>
                  <input
                    type="text"
                    value={modalCatatan}
                    onChange={(e) => setModalCatatan(e.target.value)}
                    placeholder="Contoh: Pindah ke DUDI lain / penyesuaian jadwal industri..."
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              {/* Strict Date-Range Overlap Error Alert */}
              {modalConflicts.length > 0 && (
                <div className="bg-red-50 border border-red-300 rounded-lg p-3.5 space-y-2">
                  <div className="flex items-start gap-2 text-xs font-bold text-red-900">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>
                      Peringatan Bentrok Jadwal Aktif ({modalConflicts.length} konflik terdeteksi)
                    </span>
                  </div>
                  <p className="text-[11px] text-red-800">
                    Penyimpanan diblokir selama jadwal masih beririsan. Ubah tanggal, hapus centang siswa yang bentrok, atau tandai jadwal lama sebagai <strong>Pindah Tempat</strong>.
                  </p>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto">
                    {modalConflicts.map((c, idx) => (
                      <div
                        key={`${c.existingRecord.id}_${idx}`}
                        className="bg-white border border-red-200 rounded px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="text-red-950">
                          <strong>{c.siswaName}</strong> sudah terplot di{' '}
                          <strong>{c.existingRecord.dudi}</strong> (beririsan pada{' '}
                          <strong className="font-mono-tabular">{c.overlapRangeText}</strong>)
                        </div>
                        <button
                          type="button"
                          onClick={() => handleMarkConflictRecordAsPindah(c.existingRecord.id)}
                          className="px-2 py-1 text-[10.5px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded cursor-pointer whitespace-nowrap"
                        >
                          Tandai Jadwal Lama Pindah
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick 1-Click Print/Create Letter from Existing Record */}
              {editingRecord && isPlotingActiveStatus(editingRecord.status) && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-600">
                    Buat / cetak surat untuk seluruh siswa di <strong>{editingRecord.dudi}</strong> ({formatShortIndoRange(editingRecord.tanggal_awal_pkl, editingRecord.tanggal_akhir_pkl)}):
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleTriggerLetterFromSingleRecord(editingRecord, 'permohonan')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded cursor-pointer whitespace-nowrap"
                    >
                      <FilePlus2 className="w-3 h-3" />
                      Buat Permohonan
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTriggerLetterFromSingleRecord(editingRecord, 'pengantar')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded cursor-pointer whitespace-nowrap"
                    >
                      <FilePlus2 className="w-3 h-3" />
                      Buat Pengantar
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {editingRecord && (
                  <>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(editingRecord)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Hapus Jadwal
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleCopyPlotingRecord(editingRecord);
                        setModalOpen(false);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Salin Jadwal (Copy)
                    </button>
                  </>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleSaveModal}
                  disabled={modalConflicts.length > 0}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-md cursor-pointer"
                >
                  {editingRecord ? 'Simpan Perubahan' : 'Simpan Ploting'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* IMPORT EXCEL PREVIEW MODAL */}
      {importModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white border border-slate-200 rounded-lg shadow-xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Konfirmasi Import Excel Ploting ({importRows.length} Baris)
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Otomatis memvalidasi bentrokan tanggal sebelum menyimpan ke Cloud &amp; Lokal.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    checked={importMode === 'merge'}
                    onChange={() => setImportMode('merge')}
                  />
                  <span>Gabungkan dengan ploting yang sudah ada</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    checked={importMode === 'replace'}
                    onChange={() => setImportMode('replace')}
                  />
                  <span>Ganti seluruh data ploting saat ini</span>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="bg-emerald-50 border border-emerald-200 rounded-md p-3">
                  <div className="text-[11px] text-emerald-800">Siap Diimpor (Valid)</div>
                  <div className="text-lg font-bold text-emerald-900 font-mono-tabular">
                    {importValidation.validRows.length} jadwal
                  </div>
                </div>
                <div className="bg-red-50 border border-red-200 rounded-md p-3">
                  <div className="text-[11px] text-red-800">Dilewati (Bentrok Jadwal)</div>
                  <div className="text-lg font-bold text-red-900 font-mono-tabular">
                    {importValidation.rejected.length} jadwal
                  </div>
                </div>
              </div>

              {importValidation.matchedExistingSiswaCount > 0 && (
                <div className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2 text-[11px] text-slate-700">
                  <strong>Anti-Duplikat Aktif:</strong>{' '}
                  {importValidation.matchedExistingSiswaCount} dari {importRows.length} baris Excel otomatis dicocokkan ke baris siswa yang sudah ada di Master Siswa (tanpa membuat baris siswa dobel).
                </div>
              )}

              {importAutoCorrections.length > 0 && (
                <div className="bg-blue-50 border border-blue-200 rounded-md p-3 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-blue-900">
                    <Sparkles className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                    Auto-Correct Nama DUDI ke Master Database ({importAutoCorrections.length} nama disesuaikan)
                  </div>
                  <div className="max-h-28 overflow-y-auto space-y-1">
                    {importAutoCorrections.map((c, idx) => (
                      <div key={idx} className="text-[11px] text-blue-950">
                        <span className="line-through text-slate-500">{c.original}</span>{' '}
                        <span aria-hidden="true">→</span>{' '}
                        <strong className="text-blue-900">{c.corrected}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {importUnregisteredDudis.length > 0 && (
                <div className="bg-amber-50 border border-amber-300 rounded-md p-3 space-y-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-950">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    {importUnregisteredDudis.length} DUDI Belum Terdaftar di Master Database
                  </div>
                  <div className="text-[11px] text-amber-900">
                    {importUnregisteredDudis.join(', ')} — setelah diimpor, Anda dapat menyamakan atau menambahkannya ke Master DUDI dari banner peringatan.
                  </div>
                </div>
              )}

              {importValidation.rejected.length > 0 && (
                <div className="border border-red-200 rounded-md divide-y divide-red-100 max-h-44 overflow-y-auto">
                  {importValidation.rejected.map((item, idx) => (
                    <div key={idx} className="px-3 py-2 bg-red-50/60 text-[11px] text-red-900">
                      <strong>{item.row.nama_siswa}</strong> ({item.row.dudi}) — {item.reason}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={importValidation.validRows.length === 0}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-md cursor-pointer"
              >
                Simpan {importValidation.validRows.length} Jadwal Valid
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REMAP UNREGISTERED DUDI TO MASTER DUDI MODAL */}
      {remapTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white border border-slate-200 rounded-lg shadow-xl max-w-lg w-full overflow-visible">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50 rounded-t-lg">
              <h3 className="text-sm font-bold text-slate-900">Samakan dengan Master DUDI</h3>
              <button
                type="button"
                onClick={() => {
                  setRemapDropdownOpen(false);
                  setRemapSearchQuery('');
                  setRemapTarget(null);
                }}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs">
              <div className="bg-amber-50 border border-amber-200 rounded p-2.5 text-amber-950">
                Nama DUDI saat ini di Ploting: <strong>{remapTarget.rawName}</strong> ({remapTarget.recordCount} jadwal siswa)
              </div>

              <div ref={remapComboboxRef} className="relative">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Cari &amp; Pilih DUDI Resmi dari Master Database (A–Z):
                </label>
                <div className="relative flex items-center">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                  <input
                    type="text"
                    role="combobox"
                    aria-expanded={remapDropdownOpen}
                    aria-autocomplete="list"
                    value={
                      remapDropdownOpen
                        ? remapSearchQuery
                        : selectedRemapDudi
                          ? `${selectedRemapDudi.nama_dudi} (${selectedRemapDudi.kota_dudi || '-'})`
                          : ''
                    }
                    onFocus={() => {
                      setRemapDropdownOpen(true);
                      setRemapSearchQuery('');
                    }}
                    onChange={(e) => {
                      setRemapSearchQuery(e.target.value);
                      if (!remapDropdownOpen) setRemapDropdownOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (!remapDropdownOpen && (e.key === 'ArrowDown' || e.key === 'Enter')) {
                        e.preventDefault();
                        setRemapDropdownOpen(true);
                        return;
                      }
                      if (!remapDropdownOpen) return;
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setRemapHighlightedIdx((i) =>
                          Math.min(Math.max(0, filteredRemapDudiList.length - 1), i + 1)
                        );
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setRemapHighlightedIdx((i) => Math.max(0, i - 1));
                      } else if (e.key === 'Enter') {
                        e.preventDefault();
                        const picked = filteredRemapDudiList[remapHighlightedIdx];
                        if (picked) {
                          setRemapMasterDudiId(picked.id);
                          setRemapDropdownOpen(false);
                          setRemapSearchQuery('');
                        }
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        e.stopPropagation();
                        setRemapDropdownOpen(false);
                        setRemapSearchQuery('');
                      }
                    }}
                    placeholder="Ketik nama DUDI, kota, atau kode (misal: koni, sari, wima)..."
                    className="w-full pl-8 pr-14 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 text-slate-900"
                  />
                  {remapDropdownOpen && remapSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setRemapSearchQuery('')}
                      className="absolute right-7 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label="Hapus pencarian Master DUDI"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (remapDropdownOpen) {
                        setRemapDropdownOpen(false);
                        setRemapSearchQuery('');
                      } else {
                        setRemapDropdownOpen(true);
                        setRemapSearchQuery('');
                      }
                    }}
                    className="absolute right-1.5 p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                    aria-label="Tampilkan daftar Master DUDI"
                  >
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${
                        remapDropdownOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                </div>

                {remapDropdownOpen && (
                  <div className="absolute left-0 right-0 z-50 mt-1 bg-white border border-slate-300 rounded-md shadow-xl overflow-hidden">
                    <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[10.5px] text-slate-500">
                      <span>
                        Menampilkan {filteredRemapDudiList.length} dari {sortedMasterDudiList.length} Master DUDI
                      </span>
                      <span>Urut A–Z</span>
                    </div>
                    <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
                      {filteredRemapDudiList.length === 0 ? (
                        <div className="px-3 py-4 text-xs text-slate-500 text-center">
                          Tidak ada DUDI di Master Database yang cocok dengan &ldquo;{remapSearchQuery}&rdquo;.
                        </div>
                      ) : (
                        filteredRemapDudiList.map((d, idx) => {
                          const isSelected = d.id === remapMasterDudiId;
                          const isHighlighted = idx === remapHighlightedIdx;
                          return (
                            <button
                              key={d.id}
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                setRemapMasterDudiId(d.id);
                                setRemapDropdownOpen(false);
                                setRemapSearchQuery('');
                              }}
                              className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-blue-50 text-blue-950'
                                  : isHighlighted
                                    ? 'bg-slate-100 text-slate-900'
                                    : 'hover:bg-slate-50 text-slate-800'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold truncate">{d.nama_dudi}</div>
                                <div className="text-[11px] text-slate-500 truncate">
                                  {d.kota_dudi || '-'} · {d.cq_jabatan || 'HRD Manager'}
                                  {d.id_dudi ? ` · ${d.id_dudi}` : ''}
                                </div>
                              </div>
                              {isSelected && <Check className="w-3.5 h-3.5 text-blue-700 shrink-0" />}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {selectedRemapDudi && (
                <div className="bg-blue-50/70 border border-blue-200 rounded-md px-3 py-2 text-[11px] text-blue-950">
                  <div className="font-semibold truncate">
                    Target Master DUDI: {selectedRemapDudi.nama_dudi}
                  </div>
                  <div className="text-blue-800 truncate mt-0.5">
                    Kota: {selectedRemapDudi.kota_dudi || '-'} · CQ: {selectedRemapDudi.cq_jabatan || 'HRD Manager'}
                  </div>
                </div>
              )}
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 rounded-b-lg flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setRemapDropdownOpen(false);
                  setRemapSearchQuery('');
                  setRemapTarget(null);
                }}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!selectedRemapDudi}
                onClick={() => {
                  if (!selectedRemapDudi) return;
                  onRemapPlotingDudiToMaster(remapTarget.rawName, selectedRemapDudi);
                  setRemapDropdownOpen(false);
                  setRemapSearchQuery('');
                  setRemapTarget(null);
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-md cursor-pointer"
              >
                Terapkan &amp; Sinkronkan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Right-Click Context Menu on Placement Block */}
      {blockContextMenu && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            left: Math.min(
              blockContextMenu.x,
              typeof window !== 'undefined' ? Math.max(12, window.innerWidth - 230) : blockContextMenu.x
            ),
            top: Math.min(
              blockContextMenu.y,
              typeof window !== 'undefined' ? Math.max(12, window.innerHeight - 190) : blockContextMenu.y
            ),
          }}
          className="fixed z-50 w-56 bg-white border border-slate-200 rounded-lg shadow-xl py-1.5 text-xs"
        >
          <div className="px-3 py-1.5 border-b border-slate-100">
            <div className="font-bold text-slate-900 truncate">{blockContextMenu.record.dudi}</div>
            <div className="text-[10.5px] text-slate-500 truncate">
              {blockContextMenu.record.nama_siswa} · {blockContextMenu.record.gel_pkl || 'Gel 1'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleCopyPlotingRecord(blockContextMenu.record)}
            className="w-full px-3 py-2 text-left text-blue-800 hover:bg-blue-50 font-semibold flex items-center gap-2 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            Salin Jadwal (Ctrl + C)
          </button>
          <button
            type="button"
            onClick={() => {
              const rec = blockContextMenu.record;
              setBlockContextMenu(null);
              openEditModal(rec);
            }}
            className="w-full px-3 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
          >
            <Edit2 className="w-3.5 h-3.5" />
            Edit / Kelola Jadwal
          </button>
          {isPlotingActiveStatus(blockContextMenu.record.status) && (
            <>
              <button
                type="button"
                onClick={() => {
                  const rec = blockContextMenu.record;
                  setBlockContextMenu(null);
                  handleTriggerLetterFromSingleRecord(rec, 'permohonan');
                }}
                className="w-full px-3 py-2 text-left text-amber-800 hover:bg-amber-50 flex items-center gap-2 cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                Buat Surat Permohonan
              </button>
              <button
                type="button"
                onClick={() => {
                  const rec = blockContextMenu.record;
                  setBlockContextMenu(null);
                  handleTriggerLetterFromSingleRecord(rec, 'pengantar');
                }}
                className="w-full px-3 py-2 text-left text-emerald-800 hover:bg-emerald-50 flex items-center gap-2 cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                Buat Surat Pengantar
              </button>
            </>
          )}
        </div>
      )}

      {/* BULK PASTE MULTI-SELECT MODAL */}
      {bulkPasteModalOpen && copiedPloting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white border border-slate-200 rounded-lg shadow-xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Paste Jadwal ke Banyak Siswa ({selectedPasteRowKeys.length} Terpilih)
                </h3>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Sumber: <strong>{copiedPloting.dudi}</strong> ({copiedPloting.tanggal_awal_pkl} –{' '}
                  {copiedPloting.tanggal_akhir_pkl}, {copiedPloting.gel_pkl || 'Gel 1'})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBulkPasteModalOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 border-b border-slate-200 bg-white space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={bulkPasteKelas}
                  onChange={(e) => setBulkPasteKelas(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                >
                  <option value="SEMUA">Semua Kelas</option>
                  {kelasOptions.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
                <div className="relative flex-1 min-w-[160px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={bulkPasteSearch}
                    onChange={(e) => setBulkPasteSearch(e.target.value)}
                    placeholder="Cari nama siswa / NIPD..."
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const safeKeys = bulkPasteFilteredRows
                      .filter((r) => !(bulkPasteConflictMap.get(r.siswa.id)?.length))
                      .map((r) => r.rowKey);
                    setSelectedPasteRowKeys((prev) => {
                      const next = new Set(prev);
                      safeKeys.forEach((k) => next.add(k));
                      return Array.from(next);
                    });
                  }}
                  className="px-2.5 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md cursor-pointer whitespace-nowrap"
                >
                  Pilih Semua Aman
                </button>
                {selectedPasteRowKeys.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedPasteRowKeys([])}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md cursor-pointer whitespace-nowrap"
                  >
                    Reset Pilihan
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {bulkPasteFilteredRows.length === 0 ? (
                <div className="px-5 py-10 text-center text-xs text-slate-500">
                  Tidak ada siswa yang sesuai filter.
                </div>
              ) : (
                bulkPasteFilteredRows.map((row) => {
                  const checked = selectedPasteRowKeys.includes(row.rowKey);
                  const conflicts = bulkPasteConflictMap.get(row.siswa.id);
                  return (
                    <label
                      key={row.rowKey}
                      className={`flex items-center gap-3 px-4 py-2.5 text-xs cursor-pointer ${
                        checked
                          ? conflicts
                            ? 'bg-red-50'
                            : 'bg-blue-50/70'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelectPasteRow(row.rowKey)}
                        className="sr-only"
                      />
                      {checked ? (
                        <CheckSquare className="w-4 h-4 text-blue-700 shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-slate-900 flex flex-wrap items-center gap-2">
                          <span className="truncate">{row.siswa.nama_siswa}</span>
                          {conflicts && conflicts.length > 0 && (
                            <span className="text-[10.5px] font-semibold text-red-700">
                              · Bentrok: {conflicts[0].existingRecord.dudi} ({conflicts[0].overlapRangeText})
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-tabular">
                          {row.siswa.rombel || '-'} · {row.siswa.nipd || '-'}
                        </div>
                      </div>
                    </label>
                  );
                })
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-600">
                Siswa yang bentrok tanggal otomatis ditolak/dilewati saat Paste dijalankan.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBulkPasteModalOpen(false)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  disabled={selectedPasteRowKeys.length === 0}
                  onClick={() => {
                    const keySet = new Set(selectedPasteRowKeys);
                    const targets = unifiedStudentRows
                      .filter((r) => keySet.has(r.rowKey))
                      .map((r) => r.siswa);
                    handlePasteToTargets(targets);
                    setBulkPasteModalOpen(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-md cursor-pointer"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  Paste ke Siswa Terpilih ({selectedPasteRowKeys.length})
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Hapus Jadwal Ploting PKL?"
        message={
          deleteTarget
            ? `Jadwal PKL ${deleteTarget.nama_siswa} di ${deleteTarget.dudi} (${deleteTarget.tanggal_awal_pkl} s/d ${deleteTarget.tanggal_akhir_pkl}) akan dihapus dari Timetable. Gunakan status "Pindah Tempat" jika ingin menyimpan riwayat perpindahan.`
            : ''
        }
        confirmLabel="Hapus Jadwal"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* DELETE STUDENT PERMANENT (CASCADE DELETE TO MASTER SISWA & PLOTING) MODAL */}
      {deleteStudentTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-student-modal-title"
            className="bg-white border border-slate-200 rounded-lg shadow-xl max-w-md w-full overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-red-100 bg-red-50 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-red-100 text-red-700 flex items-center justify-center shrink-0">
                  <Trash2 className="w-4 h-4" />
                </div>
                <h3 id="delete-student-modal-title" className="text-sm font-bold text-red-950">
                  Hapus Siswa Permanen
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDeleteStudentTarget(null)}
                className="p-1 text-red-700 hover:text-red-950 rounded cursor-pointer"
                aria-label="Tutup konfirmasi hapus siswa"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-1">
                <div className="font-bold text-slate-900 text-sm">
                  {deleteStudentTarget.siswa.nama_siswa}
                </div>
                <div className="text-slate-600 font-mono-tabular">
                  NIPD: <strong>{deleteStudentTarget.siswa.nipd || '-'}</strong> · Kelas:{' '}
                  <strong>{deleteStudentTarget.siswa.rombel || '-'}</strong>
                </div>
                {deleteStudentTarget.siswa.jurusan && (
                  <div className="text-[11px] text-slate-500">
                    Jurusan: {deleteStudentTarget.siswa.jurusan}
                  </div>
                )}
                <div className="pt-1 text-[11px] font-semibold text-amber-800">
                  Jadwal Ploting PKL terdaftar: {deleteStudentTarget.totalPlacements} jadwal (
                  {deleteStudentTarget.activePlacements} aktif)
                </div>
              </div>

              <p className="text-slate-700 leading-relaxed">
                Apakah Anda yakin ingin menghapus siswa{' '}
                <strong>
                  {deleteStudentTarget.siswa.nama_siswa} ({deleteStudentTarget.siswa.rombel || '-'})
                </strong>
                ? Tindakan ini akan menghapus data siswa dari{' '}
                <strong>Ploting &amp; Timetable PKL</strong>, seluruh{' '}
                <strong>jadwal penempatan DUDI</strong> siswa tersebut, serta menghapusnya secara
                permanen dari <strong>Master Database Siswa</strong>.
              </p>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteStudentTarget(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = deleteStudentTarget;
                  setSelectedPasteRowKeys((prev) =>
                    prev.filter((key) => key !== target.rowKey)
                  );
                  setDeleteStudentTarget(null);
                  onDeleteStudentCascade(target.siswa);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Hapus Siswa Permanen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
