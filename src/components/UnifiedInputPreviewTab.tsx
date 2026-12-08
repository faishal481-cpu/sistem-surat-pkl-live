import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  Building2,
  Check,
  CheckSquare,
  ChevronDown,
  Columns2,
  Edit3,
  FileDown,
  Layers,
  Loader2,
  Maximize2,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings2,
  Square,
  Stamp,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  CqJabatanItem,
  Dudi,
  JenisSurat,
  LampiranOrientation,
  LampiranRecord,
  PaperSize,
  PlotingDraftPrefill,
  PlotingRecord,
  ProgramKeahlianItem,
  SchoolSettings,
  Siswa,
  SuratKelompokItem,
  SuratRecord,
} from '../types';
import { canonicalizeDudiName, matchDudiWithMaster } from '../utils/dudiMatching';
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
  findPermohonanSourceForPengantar,
  formatProgramKeahlianSelections,
  generateUid,
  getLampiranForSuratRow,
  getNextNumber,
  inferSuratStage,
  isStandardGelombangLabel,
  isoDateToIndo,
  normalizeIndoDateKey,
  normalizeText,
  OFFICIAL_JURUSAN_OPTIONS,
  OfficialJurusan,
  parseIndoDate,
  parseProgramKeahlianSelections,
  PengantarNarasiPresetKey,
  PERIODE_PKL_OPTIONS,
  resolveArchiveViewForDudi,
  resolvePengantarNarasiTemplate,
} from '../utils/formatters';
import {
  buildStudentConflictMap,
  findScheduleConflicts,
  isPlotingActiveStatus,
  matchesStudentIdentity,
  ScheduleConflictItem,
} from '../utils/overlapValidation';
import {
  buildPdfFilename,
  buildVectorPrintTitle,
  exportOfficialDocumentToPdf,
  triggerNativeVectorPrint,
} from '../utils/pdfExport';
import { MONTH_SHORT_LABELS } from '../utils/plotingSync';
import { loadStoredDefaultPengantarNarasi } from '../utils/storage';
import { CqCombobox } from './CqCombobox';
import { GelombangInput } from './GelombangInput';
import { IndoDateInput } from './IndoDateInput';
import {
  OfficialLetterPreview,
  PreviewLampiranGroup,
  PreviewSuratRow,
} from './OfficialLetterPreview';
import { ProgramKeahlianCombobox } from './ProgramKeahlianCombobox';
import { ScheduleConflictModal } from './ScheduleConflictModal';

interface UnifiedInputPreviewTabProps {
  siswaList: Siswa[];
  dudiList: Dudi[];
  cqList: CqJabatanItem[];
  programKeahlianList: ProgramKeahlianItem[];
  suratList: SuratRecord[];
  lampiranList: LampiranRecord[];
  plotingList?: PlotingRecord[];
  settings: SchoolSettings;
  defaultPengantarNarasi?: string;
  editingSurat: SuratRecord | null;
  plotingPrefill?: PlotingDraftPrefill | null;
  onSaveBatch: (suratRecord: SuratRecord, lampiranRecords: LampiranRecord[]) => void;
  onSaveBatchList?: (
    batches: Array<{ suratRecord: SuratRecord; lampiranRecords: LampiranRecord[] }>
  ) => void;
  onUpdateBatch: (
    oldSurat: SuratRecord,
    updatedSurat: SuratRecord,
    newLampiranRecords: LampiranRecord[]
  ) => void;
  onCancelEdit: () => void;
  onClearPlotingPrefill?: () => void;
  onOpenSettings: () => void;
  onGoToPloting?: () => void;
  onUpdateLogoOffset?: (offsetX: number, offsetY: number) => void;
  onSaveDefaultPengantarNarasi?: (template: string) => void;
  onResetDefaultPengantarNarasi?: () => void;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

interface PlotingWaveOption {
  key: string;
  gelPkl: string;
  tanggalAwal: string;
  tanggalAkhir: string;
  periodePkl: string;
  rangeLabel: string;
  siswaIds: string[];
  studentNames: string[];
  programKeahlian: string;
  kotaDudi: string;
}

interface PersistedTerpaduDraft {
  jenisSurat: JenisSurat;
  tempatSurat: string;
  tanggalSuratIndo: string;
  nomorSurat: string;
  narasiPengantar?: string;
  narasiEditedByUser?: boolean;
  narasiPenarikan?: string;
  dudiInput: string;
  alamatDudi?: string;
  kotaDudi: string;
  cqJabatan: string;
  programKeahlian: string;
  gelPkl: string;
  gelManualOverride: boolean;
  tanggalAwal: string;
  tanggalAkhir: string;
  periodePkl: string;
  selectedSiswaIds: string[];
  selectedWaveKey: string;
  selectedWaveKeys?: string[];
  selectedPengantarWaveKeys?: string[];
  previewMode: 'draft' | 'merged';
  layoutView: 'split' | 'full_preview';
  paperSize: PaperSize;
  lampiranOrientation: LampiranOrientation;
  zoom: number;
}

const GELOMBANG_OPTIONS = ['Gel 1', 'Gel 2', 'Gel 3', 'Gel 4', 'Gel 5', 'Gel 6', 'Khusus'];
const TERPADU_DRAFT_STORAGE_KEY = 'pkl_terpadu_draft_v1';
const ALL_WAVES_KEY = 'ALL_WAVES';
const SAME_START_PREFIX = 'SAME_START:';
const MULTI_CHECKED_PREFIX = 'MULTI_CHECKED:';

function buildCanonicalWaveKey(gelPkl: string, tanggalAwal: string, tanggalAkhir: string): string {
  return `${normalizeText(gelPkl || 'Gel 1')}|${normalizeIndoDateKey(
    tanggalAwal
  )}|${normalizeIndoDateKey(tanggalAkhir)}`;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildDefaultPenarikanNomor(suratList: SuratRecord[], tahunPkl: string): string {
  const count = suratList.filter((s) => inferSuratStage(s) === 'penarikan').length + 1;
  const tahun = (tahunPkl || '').trim() || String(new Date().getFullYear());
  return `400.14.5.3/${String(count).padStart(3, '0')}/101.6.16.9/${tahun}`;
}

function formatWaveRangeLabel(startIndo: string, endIndo: string): string {
  const s = parseIndoDate(startIndo);
  const e = parseIndoDate(endIndo);
  if (!s || !e) {
    return [startIndo, endIndo].filter(Boolean).join(' – ') || '-';
  }
  const sameYear = s.getFullYear() === e.getFullYear();
  const startPart = `${s.getDate()} ${MONTH_SHORT_LABELS[s.getMonth()]}${
    sameYear ? '' : ` ${s.getFullYear()}`
  }`;
  const endPart = `${e.getDate()} ${MONTH_SHORT_LABELS[e.getMonth()]} ${e.getFullYear()}`;
  return `${startPart} – ${endPart}`;
}

function buildPlotingWavesForDudi(params: {
  dudiName: string;
  plotingList: PlotingRecord[];
  siswaList: Siswa[];
  dudiList: Dudi[];
}): PlotingWaveOption[] {
  const { dudiName, plotingList, siswaList, dudiList } = params;
  const targetCanon = canonicalizeDudiName(dudiName);
  const targetNorm = normalizeText(dudiName);
  if (!targetCanon && !targetNorm) return [];

  const targetMaster = matchDudiWithMaster(dudiName, dudiList);
  const targetMasterId =
    targetMaster.dudi &&
    (targetMaster.matchType === 'exact' || targetMaster.matchType === 'normalized')
      ? targetMaster.dudi.id
      : '';

  const siswaById = new Map(siswaList.map((s) => [s.id, s]));

  const matchingRecords = plotingList.filter((p) => {
    if (!isPlotingActiveStatus(p.status)) return false;
    const recCanon = canonicalizeDudiName(p.dudi);
    const recNorm = normalizeText(p.dudi);
    if (targetCanon && recCanon === targetCanon) return true;
    if (targetNorm && recNorm === targetNorm) return true;
    if (targetMasterId) {
      const recMaster = matchDudiWithMaster(p.dudi, dudiList);
      if (
        recMaster.dudi?.id === targetMasterId &&
        (recMaster.matchType === 'exact' || recMaster.matchType === 'normalized')
      ) {
        return true;
      }
    }
    return false;
  });

  if (matchingRecords.length === 0) return [];

  const groupMap = new Map<
    string,
    {
      gelPkl: string;
      tanggalAwal: string;
      tanggalAkhir: string;
      periodePkl: string;
      kotaDudi: string;
      siswaIds: string[];
      students: Siswa[];
    }
  >();

  matchingRecords.forEach((p) => {
    const gel = (p.gel_pkl || 'Gel 1').trim() || 'Gel 1';
    const key = `${normalizeText(gel)}|${normalizeIndoDateKey(
      p.tanggal_awal_pkl
    )}|${normalizeIndoDateKey(p.tanggal_akhir_pkl)}`;

    let group = groupMap.get(key);
    if (!group) {
      group = {
        gelPkl: gel,
        tanggalAwal: p.tanggal_awal_pkl,
        tanggalAkhir: p.tanggal_akhir_pkl,
        periodePkl:
          estimatePeriodeFromDates(p.tanggal_awal_pkl, p.tanggal_akhir_pkl) ||
          p.periode_pkl ||
          'Periode 3 (tiga) bulan',
        kotaDudi: p.kota_dudi || '',
        siswaIds: [],
        students: [],
      };
      groupMap.set(key, group);
    }

    const matchedSiswa =
      (p.siswa_id ? siswaById.get(p.siswa_id) : undefined) ||
      siswaList.find((s) => matchesStudentIdentity(s, p));

    if (matchedSiswa && !group.siswaIds.includes(matchedSiswa.id)) {
      group.siswaIds.push(matchedSiswa.id);
      group.students.push(matchedSiswa);
    }
  });

  return Array.from(groupMap.entries())
    .map(([key, g]) => {
      const detected = detectOfficialJurusansFromStudents(g.students);
      return {
        key,
        gelPkl: g.gelPkl,
        tanggalAwal: g.tanggalAwal,
        tanggalAkhir: g.tanggalAkhir,
        periodePkl: g.periodePkl,
        rangeLabel: formatWaveRangeLabel(g.tanggalAwal, g.tanggalAkhir),
        siswaIds: g.siswaIds,
        studentNames: g.students.map((s) => s.nama_siswa),
        programKeahlian: detected.length > 0 ? formatProgramKeahlianSelections(detected) : '',
        kotaDudi: g.kotaDudi,
      };
    })
    .filter((w) => w.siswaIds.length > 0)
    .sort((a, b) => {
      const ta = parseIndoDate(a.tanggalAwal)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const tb = parseIndoDate(b.tanggalAwal)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      if (ta !== tb) return ta - tb;
      return compareIndoAlpha(a.gelPkl, b.gelPkl);
    });
}

function loadStoredTerpaduDraft(): Partial<PersistedTerpaduDraft> | null {
  try {
    const raw = window.sessionStorage.getItem(TERPADU_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as Partial<PersistedTerpaduDraft>;
  } catch {
    return null;
  }
}

export const UnifiedInputPreviewTab: React.FC<UnifiedInputPreviewTabProps> = ({
  siswaList,
  dudiList,
  cqList,
  programKeahlianList,
  suratList,
  lampiranList,
  plotingList = [],
  settings,
  defaultPengantarNarasi,
  editingSurat,
  plotingPrefill,
  onSaveBatch,
  onSaveBatchList,
  onUpdateBatch,
  onCancelEdit,
  onClearPlotingPrefill,
  onOpenSettings,
  onGoToPloting,
  onUpdateLogoOffset,
  onSaveDefaultPengantarNarasi,
  onResetDefaultPengantarNarasi,
  onNotify,
}) => {
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const effectiveDefaultNarasi = useMemo(() => {
    const fromProp = (defaultPengantarNarasi || '').trim();
    if (fromProp) return defaultPengantarNarasi || '';
    const fromStorage = loadStoredDefaultPengantarNarasi().defaultPengantarNarasi;
    return fromStorage || '';
  }, [defaultPengantarNarasi]);

  const initialDraft = useMemo(() => {
    if (editingSurat || plotingPrefill) return null;
    const draft = loadStoredTerpaduDraft();
    if (!draft) return null;
    const validIds = new Set(siswaList.map((s) => s.id));
    if (siswaList.length > 0 && Array.isArray(draft.selectedSiswaIds)) {
      draft.selectedSiswaIds = draft.selectedSiswaIds.filter((id) => validIds.has(id));
    }
    return draft;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const initialDudiName =
    initialDraft?.dudiInput ?? (dudiList[0]?.nama_dudi || 'PT. KENINDO GRAND SEJAHTERA');

  // Unified Form State
  const [jenisSurat, setJenisSurat] = useState<JenisSurat>(
    initialDraft?.jenisSurat || 'pengantar'
  );
  const [tempatSurat, setTempatSurat] = useState<string>(
    initialDraft?.tempatSurat || settings.tempatSurat || 'Madiun'
  );
  const [tanggalSuratIndo, setTanggalSuratIndo] = useState<string>(
    () => initialDraft?.tanggalSuratIndo || isoDateToIndo(getTodayIso())
  );
  const [nomorSurat, setNomorSurat] = useState<string>(
    initialDraft?.nomorSurat || '400.14.5/2410/101.6.16.9/2026'
  );
  const [narasiEditedByUser, setNarasiEditedByUser] = useState<boolean>(
    () => Boolean(initialDraft?.narasiEditedByUser)
  );
  const [narasiPengantar, setNarasiPengantar] = useState<string>(() => {
    if (initialDraft?.narasiEditedByUser && initialDraft?.narasiPengantar) {
      return initialDraft.narasiPengantar;
    }
    return resolvePengantarNarasiTemplate({
      customTemplate: effectiveDefaultNarasi,
      namaSekolah: settings.namaSekolah,
      tahunPkl: settings.tahunPkl,
      namaDudi: initialDudiName,
    });
  });

  const [dudiInput, setDudiInput] = useState<string>(() => initialDudiName);
  const [alamatDudi, setAlamatDudi] = useState<string>(() => initialDraft?.alamatDudi || '');
  const [showDudiDropdown, setShowDudiDropdown] = useState(false);
  const [dudiFilterActive, setDudiFilterActive] = useState(false);
  const [kotaDudi, setKotaDudi] = useState<string>(
    () => initialDraft?.kotaDudi ?? (dudiList[0]?.kota_dudi || 'KARANGANYAR')
  );
  const [cqJabatan, setCqJabatan] = useState<string>(
    () => initialDraft?.cqJabatan ?? (dudiList[0]?.cq_jabatan || cqList[0]?.cq_jabatan || 'HRD Manager')
  );
  const initialPenarikanLocation = buildPenarikanDudiLocation(
    initialDraft?.dudiInput ?? (dudiList[0]?.nama_dudi || 'PT. KENINDO GRAND SEJAHTERA'),
    initialDraft?.alamatDudi || '',
    initialDraft?.kotaDudi ?? (dudiList[0]?.kota_dudi || 'KARANGANYAR')
  );
  const [narasiPenarikan, setNarasiPenarikan] = useState<string>(
    () =>
      initialDraft?.narasiPenarikan ||
      buildDefaultPenarikanNarasi(initialPenarikanLocation, settings.namaSekolah)
  );
  const prevPenarikanLocationRef = useRef<string>(initialPenarikanLocation);
  const [programKeahlian, setProgramKeahlian] = useState<string>(() => {
    if (initialDraft?.programKeahlian !== undefined) return initialDraft.programKeahlian;
    const detected = detectOfficialJurusansFromStudents(siswaList.slice(0, 4));
    if (detected.length > 0) return formatProgramKeahlianSelections(detected);
    return programKeahlianList[0]?.program_keahlian || 'Teknik Kimia Industri';
  });

  const [gelPkl, setGelPkl] = useState<string>(initialDraft?.gelPkl || 'Gel 1');
  const [gelManualOverride, setGelManualOverride] = useState<boolean>(
    initialDraft?.gelManualOverride ?? false
  );
  const [tanggalAwal, setTanggalAwal] = useState<string>(
    initialDraft?.tanggalAwal || '4 Januari 2027'
  );
  const [tanggalAkhir, setTanggalAkhir] = useState<string>(
    initialDraft?.tanggalAkhir || '30 Maret 2027'
  );
  const [periodePkl, setPeriodePkl] = useState<string>(
    initialDraft?.periodePkl || 'Periode 3 (tiga) bulan'
  );
  const [selectedWaveKey, setSelectedWaveKey] = useState<string>(
    initialDraft?.selectedWaveKey || ''
  );
  const [selectedWaveKeys, setSelectedWaveKeys] = useState<string[]>(
    () => initialDraft?.selectedWaveKeys || initialDraft?.selectedPengantarWaveKeys || []
  );
  const [editingSubWaves, setEditingSubWaves] = useState<PlotingWaveOption[]>([]);
  const [showManualSiswaFallback, setShowManualSiswaFallback] = useState<boolean>(false);

  // Multi-Student Selection State (synced from Step 3 multi-wave selection, or optional manual fallback)
  const [selectedSiswaIds, setSelectedSiswaIds] = useState<string[]>(() => {
    if (initialDraft?.selectedSiswaIds) return initialDraft.selectedSiswaIds;
    return siswaList.slice(0, 4).map((s) => s.id);
  });
  const [filterJurusan, setFilterJurusan] = useState<string>('SEMUA');
  const [filterRombel, setFilterRombel] = useState<string>('SEMUA');
  const [siswaSearch, setSiswaSearch] = useState<string>('');
  const [showOnlySelectedSiswa, setShowOnlySelectedSiswa] = useState<boolean>(false);

  // Live Preview Options
  const [previewMode, setPreviewMode] = useState<'draft' | 'merged'>(
    initialDraft?.previewMode || 'draft'
  );
  const [layoutView, setLayoutView] = useState<'split' | 'full_preview'>(
    initialDraft?.layoutView || 'split'
  );
  const [paperSize, setPaperSize] = useState<PaperSize>(initialDraft?.paperSize || 'F4');
  const [lampiranOrientation, setLampiranOrientation] = useState<LampiranOrientation>(
    initialDraft?.lampiranOrientation || 'landscape'
  );
  const [zoom, setZoom] = useState<number>(initialDraft?.zoom || 62);
  const [showStamp, setShowStamp] = useState<boolean>(false);
  const [conflictModalItems, setConflictModalItems] = useState<ScheduleConflictItem[]>([]);
  const [showConflictModal, setShowConflictModal] = useState<boolean>(false);

  const skipNextAutoJurusanRef = useRef<boolean>(Boolean(initialDraft?.programKeahlian));
  const lastAutoJurusanSigRef = useRef<string>('');
  const lastPrefillNonceRef = useRef<number | null>(null);
  const pendingSaveAsRevisionRef = useRef<boolean>(false);
  const userTouchedWaveSelectionRef = useRef<boolean>(
    Boolean(
      initialDraft?.selectedWaveKeys?.length ||
        initialDraft?.selectedPengantarWaveKeys?.length ||
        initialDraft?.selectedWaveKey
    )
  );
  const lastLoadedDudiRef = useRef<string>(
    canonicalizeDudiName(initialDraft?.dudiInput ?? dudiList[0]?.nama_dudi ?? '')
  );

  const activeDudiPlotingWaves = useMemo(
    () =>
      buildPlotingWavesForDudi({
        dudiName: dudiInput,
        plotingList,
        siswaList,
        dudiList,
      }),
    [dudiInput, plotingList, siswaList, dudiList]
  );

  const availablePlotingWaves = useMemo<PlotingWaveOption[]>(() => {
    if (!editingSurat) {
      return activeDudiPlotingWaves;
    }
    const merged = new Map<string, PlotingWaveOption>();
    editingSubWaves.forEach((w) => {
      merged.set(w.key, w);
    });
    activeDudiPlotingWaves.forEach((w) => {
      if (!merged.has(w.key)) {
        merged.set(w.key, w);
      }
    });
    return Array.from(merged.values()).sort((a, b) => {
      const ta = parseIndoDate(a.tanggalAwal)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const tb = parseIndoDate(b.tanggalAwal)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      if (ta !== tb) return ta - tb;
      return compareIndoAlpha(a.gelPkl, b.gelPkl);
    });
  }, [editingSurat, editingSubWaves, activeDudiPlotingWaves]);

  const plotingSummaryByDudiKey = useMemo(() => {
    const map = new Map<string, { studentKeys: Set<string>; waveKeys: Set<string> }>();
    plotingList.forEach((p) => {
      if (!isPlotingActiveStatus(p.status)) return;
      const canon = canonicalizeDudiName(p.dudi);
      if (!canon) return;
      let entry = map.get(canon);
      if (!entry) {
        entry = { studentKeys: new Set(), waveKeys: new Set() };
        map.set(canon, entry);
      }
      const studentKey =
        p.siswa_id ||
        normalizeText(p.nipd) ||
        `${normalizeText(p.nama_siswa)}|${normalizeText(p.rombel)}`;
      entry.studentKeys.add(studentKey);
      entry.waveKeys.add(
        `${normalizeText(p.gel_pkl)}|${normalizeIndoDateKey(
          p.tanggal_awal_pkl
        )}|${normalizeIndoDateKey(p.tanggal_akhir_pkl)}`
      );
    });
    return map;
  }, [plotingList]);

  const autoGelPkl = useMemo(() => {
    return computeChronologicalGelombang({
      dudi: dudiInput,
      tanggalAwal,
      plotingList,
      suratList,
      excludeSuratIds: editingSurat ? new Set([editingSurat.id]) : undefined,
    });
  }, [dudiInput, tanggalAwal, plotingList, suratList, editingSurat]);

  useEffect(() => {
    if (gelManualOverride) return;
    setGelPkl(autoGelPkl);
  }, [gelManualOverride, autoGelPkl]);

  const programKeahlianExtraOptions = useMemo(() => {
    const set = new Set<string>();
    siswaList.forEach((s) => s.jurusan && set.add(s.jurusan));
    suratList.forEach((s) => s.program_keahlian && set.add(s.program_keahlian));
    return Array.from(set).sort(compareIndoAlpha);
  }, [siswaList, suratList]);

  const permohonanSource = useMemo(() => {
    if (jenisSurat !== 'pengantar') return null;
    return findPermohonanSourceForPengantar({
      dudi: dudiInput,
      gelPkl,
      tanggalAwal,
      tanggalAkhir,
      suratList,
      lampiranList,
      siswaList,
    });
  }, [jenisSurat, dudiInput, gelPkl, tanggalAwal, tanggalAkhir, suratList, lampiranList, siswaList]);

  const isEditedFromPermohonan = useMemo(() => {
    if (jenisSurat !== 'pengantar' || !permohonanSource || permohonanSource.matchedSiswaIds.length === 0) {
      return false;
    }
    if (selectedSiswaIds.length !== permohonanSource.matchedSiswaIds.length) return true;
    const permSet = new Set(permohonanSource.matchedSiswaIds);
    return selectedSiswaIds.some((id) => !permSet.has(id));
  }, [jenisSurat, permohonanSource, selectedSiswaIds]);

  // Sync Penarikan narrative dynamically when DUDI name, address, or city changes
  useEffect(() => {
    const nextLoc = buildPenarikanDudiLocation(dudiInput, alamatDudi, kotaDudi);
    const prevLoc = prevPenarikanLocationRef.current;
    if (prevLoc === nextLoc) return;
    prevPenarikanLocationRef.current = nextLoc;

    const replacement = nextLoc || '[Nama DUDI, Alamat/Kota]';
    setNarasiPenarikan((prev) => {
      if (!prev.trim()) {
        return buildDefaultPenarikanNarasi(nextLoc, settings.namaSekolah);
      }
      if (prev.includes('[Nama DUDI, Alamat/Kota]')) {
        return prev.split('[Nama DUDI, Alamat/Kota]').join(replacement);
      }
      if (prevLoc && prev.includes(prevLoc)) {
        return prev.split(prevLoc).join(replacement);
      }
      return prev;
    });
  }, [dudiInput, alamatDudi, kotaDudi, settings.namaSekolah]);

  const prevEditingSuratIdRef = useRef<string | null>(editingSurat?.id || null);

  // Keep narasiPengantar synced with saved custom default whenever not manually edited or editing a saved archive
  useEffect(() => {
    if (editingSurat || narasiEditedByUser) return;
    setNarasiPengantar(
      resolvePengantarNarasiTemplate({
        customTemplate: effectiveDefaultNarasi,
        namaSekolah: settings.namaSekolah,
        tahunPkl: settings.tahunPkl,
        namaDudi: dudiInput,
      })
    );
  }, [
    effectiveDefaultNarasi,
    editingSurat,
    narasiEditedByUser,
    settings.namaSekolah,
    settings.tahunPkl,
    dudiInput,
  ]);

  // Sync form fields when user opens a saved SuratRecord for Unified Editing
  useEffect(() => {
    const prevId = prevEditingSuratIdRef.current;
    prevEditingSuratIdRef.current = editingSurat?.id || null;
    if (!editingSurat) {
      setEditingSubWaves([]);
      if (prevId) {
        setNarasiEditedByUser(false);
        setNarasiPengantar(
          resolvePengantarNarasiTemplate({
            customTemplate: effectiveDefaultNarasi,
            namaSekolah: settings.namaSekolah,
            tahunPkl: settings.tahunPkl,
            namaDudi: dudiInput,
          })
        );
      }
      return;
    }

    const hasRealPenarikan = Boolean(
      editingSurat.nomor_surat_penarikan &&
        !editingSurat.nomor_surat_penarikan.includes('...')
    );
    const hasRealPengantar =
      Boolean(editingSurat.nomor_surat_pengantar) &&
      !editingSurat.nomor_surat_pengantar.includes('...');
    const hasRealPermohonan =
      Boolean(editingSurat.nomor_surat_permohonan) &&
      !editingSurat.nomor_surat_permohonan.includes('...');

    const inferredJenis: JenisSurat =
      editingSurat.jenis_surat ??
      (hasRealPenarikan && !hasRealPengantar && !hasRealPermohonan
        ? 'penarikan'
        : !hasRealPengantar && hasRealPermohonan
          ? 'permohonan'
          : 'pengantar');

    skipNextAutoJurusanRef.current = true;
    lastLoadedDudiRef.current = canonicalizeDudiName(editingSurat.dudi || '');
    setSelectedWaveKey('');

    setJenisSurat(inferredJenis);

    const rawDate =
      inferredJenis === 'penarikan'
        ? editingSurat.tanggal_surat_penarikan ||
          editingSurat.tanggal_surat_pengantar ||
          editingSurat.tanggal_surat_permohonan
        : inferredJenis === 'permohonan'
          ? editingSurat.tanggal_surat_permohonan || editingSurat.tanggal_surat_pengantar
          : editingSurat.tanggal_surat_pengantar || editingSurat.tanggal_surat_permohonan;

    if (rawDate && rawDate.includes(',')) {
      const commaIdx = rawDate.indexOf(',');
      const city = rawDate.slice(0, commaIdx).trim();
      const dateStr = rawDate.slice(commaIdx + 1).trim();
      if (city) setTempatSurat(city);
      if (dateStr) setTanggalSuratIndo(dateStr);
    } else if (rawDate) {
      setTempatSurat(settings.tempatSurat || 'Madiun');
      setTanggalSuratIndo(rawDate.trim());
    }

    const rawNomor =
      inferredJenis === 'penarikan'
        ? editingSurat.nomor_surat_penarikan ||
          buildDefaultPenarikanNomor(suratList, settings.tahunPkl)
        : inferredJenis === 'permohonan'
          ? editingSurat.nomor_surat_permohonan
          : editingSurat.nomor_surat_pengantar;
    setNomorSurat(rawNomor || '400.14.5/.../101.6.16.9/2026');
    setNarasiEditedByUser(false);
    setNarasiPengantar(
      inferredJenis === 'pengantar' && editingSurat.narasi_pembuka
        ? editingSurat.narasi_pembuka
        : resolvePengantarNarasiTemplate({
            customTemplate: effectiveDefaultNarasi,
            namaSekolah: settings.namaSekolah,
            tahunPkl: settings.tahunPkl,
            namaDudi: editingSurat.dudi || '',
          })
    );

    const loadedLoc = buildPenarikanDudiLocation(
      editingSurat.dudi || '',
      editingSurat.alamat_dudi || '',
      editingSurat.kota_dudi || ''
    );
    prevPenarikanLocationRef.current = loadedLoc;
    setAlamatDudi(editingSurat.alamat_dudi || '');
    setNarasiPenarikan(
      inferredJenis === 'penarikan' && editingSurat.narasi_pembuka
        ? editingSurat.narasi_pembuka
        : buildDefaultPenarikanNarasi(loadedLoc, settings.namaSekolah)
    );

    setDudiInput(editingSurat.dudi || '');
    setKotaDudi(editingSurat.kota_dudi || '');
    setCqJabatan(editingSurat.cq_jabatan || (inferredJenis === 'penarikan' ? 'Pimpinan' : ''));
    setProgramKeahlian(editingSurat.program_keahlian || '');

    if (inferredJenis === 'penarikan') {
      setEditingSubWaves([]);
      setSelectedWaveKeys([]);
      setSelectedSiswaIds([]);
      setShowManualSiswaFallback(false);
      setShowStamp(false);
      setPreviewMode('draft');
      setLayoutView('split');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const loadedGel = (editingSurat.gel_pkl || '').trim();
    const expectedAutoGel = computeChronologicalGelombang({
      dudi: editingSurat.dudi || '',
      tanggalAwal: editingSurat.tanggal_awal_pkl || '',
      plotingList,
      suratList,
      excludeSuratIds: new Set([editingSurat.id]),
    });
    const isManualGel =
      Boolean(loadedGel) &&
      (!isStandardGelombangLabel(loadedGel) || loadedGel !== expectedAutoGel);
    setGelManualOverride(isManualGel);
    setGelPkl(loadedGel || expectedAutoGel);

    setTanggalAwal(editingSurat.tanggal_awal_pkl || '');
    setTanggalAkhir(editingSurat.tanggal_akhir_pkl || '');
    setPeriodePkl(editingSurat.periode_pkl || 'Periode 3 (tiga) bulan');

    // Match ONLY stage-specific linked students for this SuratRecord
    const linkedParticipants = getLampiranForSuratRow(editingSurat, lampiranList, inferredJenis);

    const matchedSiswaIds: string[] = [];
    const resolveStudentId = (p: { nipd?: string; nama_siswa?: string }) => {
      const found = siswaList.find(
        (s) =>
          (p.nipd && s.nipd && normalizeText(s.nipd) === normalizeText(p.nipd)) ||
          normalizeText(s.nama_siswa) === normalizeText(p.nama_siswa || '')
      );
      return found?.id || '';
    };

    linkedParticipants.forEach((p) => {
      const sid = resolveStudentId(p);
      if (sid && !matchedSiswaIds.includes(sid)) {
        matchedSiswaIds.push(sid);
      }
    });

    const resolvedStudents = siswaList.filter((s) => matchedSiswaIds.includes(s.id));
    // Preserve sub-waves using canonical keys so checkboxes & multi-group merging stay aligned
    const subWaveMap = new Map<string, PlotingWaveOption>();
    if (Array.isArray(editingSurat.rincian_kelompok) && editingSurat.rincian_kelompok.length > 0) {
      editingSurat.rincian_kelompok.forEach((rk) => {
        const key = buildCanonicalWaveKey(
          rk.gel_pkl || editingSurat.gel_pkl || 'Gel 1',
          rk.tanggal_awal_pkl,
          rk.tanggal_akhir_pkl
        );
        if (!subWaveMap.has(key)) {
          subWaveMap.set(key, {
            key,
            gelPkl: rk.gel_pkl || editingSurat.gel_pkl || 'Gel 1',
            tanggalAwal: rk.tanggal_awal_pkl,
            tanggalAkhir: rk.tanggal_akhir_pkl,
            periodePkl:
              rk.periode_pkl ||
              estimatePeriodeFromDates(rk.tanggal_awal_pkl, rk.tanggal_akhir_pkl) ||
              editingSurat.periode_pkl ||
              'Periode 3 (tiga) bulan',
            rangeLabel: formatWaveRangeLabel(rk.tanggal_awal_pkl, rk.tanggal_akhir_pkl),
            siswaIds: [],
            studentNames: [],
            programKeahlian: rk.program_keahlian || editingSurat.program_keahlian || '',
            kotaDudi: editingSurat.kota_dudi || '',
          });
        }
      });
    }
    linkedParticipants.forEach((p) => {
      const pGel = p.gel_pkl || editingSurat.gel_pkl || 'Gel 1';
      const pStart = p.tanggal_awal_pkl || editingSurat.tanggal_awal_pkl;
      const pEnd = p.tanggal_akhir_pkl || editingSurat.tanggal_akhir_pkl;
      const key = buildCanonicalWaveKey(pGel, pStart, pEnd);
      let sub = subWaveMap.get(key);
      if (!sub) {
        sub = {
          key,
          gelPkl: pGel,
          tanggalAwal: pStart,
          tanggalAkhir: pEnd,
          periodePkl:
            p.periode_pkl ||
            estimatePeriodeFromDates(pStart, pEnd) ||
            editingSurat.periode_pkl ||
            'Periode 3 (tiga) bulan',
          rangeLabel: formatWaveRangeLabel(pStart, pEnd),
          siswaIds: [],
          studentNames: [],
          programKeahlian: '',
          kotaDudi: editingSurat.kota_dudi || '',
        };
        subWaveMap.set(key, sub);
      }
      const sid = resolveStudentId(p);
      if (sid && !sub.siswaIds.includes(sid)) {
        sub.siswaIds.push(sid);
        const sObj = resolvedStudents.find((s) => s.id === sid);
        sub.studentNames.push(sObj?.nama_siswa || p.nama_siswa);
      }
    });
    const builtSubWaves = Array.from(subWaveMap.values());
    userTouchedWaveSelectionRef.current = true;
    setEditingSubWaves(builtSubWaves);
    setSelectedWaveKeys(builtSubWaves.map((w) => w.key));
    setShowManualSiswaFallback(false);

    if (matchedSiswaIds.length === 0 && inferredJenis === 'pengantar') {
      const permFallback = findPermohonanSourceForPengantar({
        dudi: editingSurat.dudi,
        gelPkl: editingSurat.gel_pkl,
        tanggalAwal: editingSurat.tanggal_awal_pkl,
        tanggalAkhir: editingSurat.tanggal_akhir_pkl,
        suratList,
        lampiranList,
        siswaList,
      });
      setSelectedSiswaIds(permFallback.matchedSiswaIds);
    } else {
      setSelectedSiswaIds(matchedSiswaIds);
    }

    setShowStamp(false);
    setPreviewMode('draft');
    setLayoutView('split');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [
    editingSurat,
    lampiranList,
    suratList,
    siswaList,
    plotingList,
    settings.tempatSurat,
    settings.namaSekolah,
    settings.tahunPkl,
  ]);

  // Hydrate form from 1-click "Buat Surat Permohonan / Pengantar" trigger inside Ploting & Timetable PKL
  useEffect(() => {
    if (!plotingPrefill) {
      lastPrefillNonceRef.current = null;
      return;
    }
    if (lastPrefillNonceRef.current === plotingPrefill.nonce) return;
    lastPrefillNonceRef.current = plotingPrefill.nonce;
    lastLoadedDudiRef.current = canonicalizeDudiName(plotingPrefill.dudi || '');

    setJenisSurat(plotingPrefill.jenisSurat);
    setDudiInput(plotingPrefill.dudi || '');
    setKotaDudi(plotingPrefill.kotaDudi || '');
    setCqJabatan(plotingPrefill.cqJabatan || 'HRD Manager');
    if (plotingPrefill.programKeahlian) {
      skipNextAutoJurusanRef.current = true;
      setProgramKeahlian(plotingPrefill.programKeahlian);
    }
    const prefillGel = (plotingPrefill.gelPkl || '').trim();
    const expectedPrefillAuto = computeChronologicalGelombang({
      dudi: plotingPrefill.dudi || '',
      tanggalAwal: plotingPrefill.tanggalAwal || '',
      plotingList,
      suratList,
    });
    const isManualPrefillGel =
      Boolean(prefillGel) &&
      (!isStandardGelombangLabel(prefillGel) || prefillGel !== expectedPrefillAuto);
    setGelManualOverride(isManualPrefillGel);
    setGelPkl(prefillGel || expectedPrefillAuto);

    setTanggalAwal(plotingPrefill.tanggalAwal || '');
    setTanggalAkhir(plotingPrefill.tanggalAkhir || '');
    setPeriodePkl(
      estimatePeriodeFromDates(plotingPrefill.tanggalAwal, plotingPrefill.tanggalAkhir) ||
        plotingPrefill.periodePkl ||
        'Periode 3 (tiga) bulan'
    );
    setSelectedSiswaIds(plotingPrefill.siswaIds || []);

    const wavesForPrefill = buildPlotingWavesForDudi({
      dudiName: plotingPrefill.dudi || '',
      plotingList,
      siswaList,
      dudiList,
    });
    const prefillStartKey = normalizeIndoDateKey(plotingPrefill.tanggalAwal || '');
    const prefillEndKey = normalizeIndoDateKey(plotingPrefill.tanggalAkhir || '');
    const sameStartWaves = wavesForPrefill.filter(
      (w) => normalizeIndoDateKey(w.tanggalAwal) === prefillStartKey
    );

    userTouchedWaveSelectionRef.current = true;
    setShowManualSiswaFallback(false);
    if (
      (plotingPrefill.combineSameStartPengantar || plotingPrefill.jenisSurat === 'pengantar') &&
      sameStartWaves.length > 1
    ) {
      setSelectedWaveKey(`${SAME_START_PREFIX}${prefillStartKey}`);
      setSelectedWaveKeys(sameStartWaves.map((w) => w.key));
    } else {
      const exactKey = buildCanonicalWaveKey(
        prefillGel || expectedPrefillAuto,
        plotingPrefill.tanggalAwal || '',
        plotingPrefill.tanggalAkhir || ''
      );
      const matchedWave =
        wavesForPrefill.find((w) => w.key === exactKey) ||
        wavesForPrefill.find(
          (w) =>
            normalizeIndoDateKey(w.tanggalAwal) === prefillStartKey &&
            normalizeIndoDateKey(w.tanggalAkhir) === prefillEndKey
        ) ||
        wavesForPrefill.find((w) =>
          (plotingPrefill.siswaIds || []).some((sid) => w.siswaIds.includes(sid))
        );
      setSelectedWaveKey(matchedWave?.key || exactKey);
      setSelectedWaveKeys(matchedWave ? [matchedWave.key] : []);
    }

    setNarasiEditedByUser(false);
    setNarasiPengantar(
      resolvePengantarNarasiTemplate({
        customTemplate: effectiveDefaultNarasi,
        namaSekolah: settings.namaSekolah,
        tahunPkl: settings.tahunPkl,
        namaDudi: plotingPrefill.dudi || '',
      })
    );
    setShowStamp(false);
    setPreviewMode('draft');
    setLayoutView('split');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plotingPrefill, plotingList, suratList, siswaList, dudiList]);

  // Persist active draft across tab switches & jenisSurat toggling (when not editing saved Surat)
  useEffect(() => {
    if (editingSurat) return;
    try {
      const payload: PersistedTerpaduDraft = {
        jenisSurat,
        tempatSurat,
        tanggalSuratIndo,
        nomorSurat,
        narasiPengantar,
        narasiEditedByUser,
        narasiPenarikan,
        dudiInput,
        alamatDudi,
        kotaDudi,
        cqJabatan,
        programKeahlian,
        gelPkl,
        gelManualOverride,
        tanggalAwal,
        tanggalAkhir,
        periodePkl,
        selectedSiswaIds,
        selectedWaveKey,
        selectedWaveKeys,
        selectedPengantarWaveKeys: selectedWaveKeys,
        previewMode,
        layoutView,
        paperSize,
        lampiranOrientation,
        zoom,
      };
      window.sessionStorage.setItem(TERPADU_DRAFT_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    editingSurat,
    jenisSurat,
    tempatSurat,
    tanggalSuratIndo,
    nomorSurat,
    narasiPengantar,
    narasiEditedByUser,
    narasiPenarikan,
    dudiInput,
    alamatDudi,
    kotaDudi,
    cqJabatan,
    programKeahlian,
    gelPkl,
    gelManualOverride,
    tanggalAwal,
    tanggalAkhir,
    periodePkl,
    selectedSiswaIds,
    selectedWaveKey,
    selectedWaveKeys,
    previewMode,
    layoutView,
    paperSize,
    lampiranOrientation,
    zoom,
  ]);

  const handleResyncFromPermohonan = () => {
    const source = findPermohonanSourceForPengantar({
      dudi: dudiInput,
      gelPkl,
      suratList,
      lampiranList,
      siswaList,
    });
    if (source.matchedSiswaIds.length === 0) {
      onNotify(
        `Belum ditemukan arsip Surat Permohonan PKL untuk ${dudiInput || 'DUDI ini'} (${gelPkl}).`,
        'info'
      );
      return;
    }
    setSelectedSiswaIds(source.matchedSiswaIds);
    if (source.sourceSurat) {
      const src = source.sourceSurat;
      if (src.kota_dudi) setKotaDudi(src.kota_dudi);
      if (src.cq_jabatan) setCqJabatan(src.cq_jabatan);
      if (src.program_keahlian) {
        skipNextAutoJurusanRef.current = true;
        setProgramKeahlian(src.program_keahlian);
      }
      if (src.tanggal_awal_pkl) setTanggalAwal(src.tanggal_awal_pkl);
      if (src.tanggal_akhir_pkl) setTanggalAkhir(src.tanggal_akhir_pkl);
      const estimated = estimatePeriodeFromDates(
        src.tanggal_awal_pkl,
        src.tanggal_akhir_pkl
      );
      if (estimated) setPeriodePkl(estimated);
      else if (src.periode_pkl) setPeriodePkl(src.periode_pkl);
    }
    onNotify(
      `Daftar siswa (${source.matchedSiswaIds.length} peserta) berhasil ditarik ulang dari Surat Permohonan ${dudiInput} (${gelPkl}).`,
      'success'
    );
  };

  const tanggalSuratFull = useMemo(() => {
    const city = tempatSurat.trim();
    const datePart = tanggalSuratIndo.trim();
    if (!city) return datePart;
    if (!datePart) return city;
    return `${city}, ${datePart}`;
  }, [tempatSurat, tanggalSuratIndo]);

  // Autocomplete DUDI list (always A-Z; only filter when actively typing)
  const filteredDudiOptions = useMemo(() => {
    const sorted = [...dudiList].sort((a, b) => compareIndoAlpha(a.nama_dudi, b.nama_dudi));
    if (!dudiFilterActive) return sorted;
    const q = normalizeText(dudiInput);
    if (!q) return sorted;
    return sorted.filter(
      (d) =>
        normalizeText(d.nama_dudi).includes(q) || normalizeText(d.kota_dudi).includes(q)
    );
  }, [dudiList, dudiInput, dudiFilterActive]);

  const applyPlotingWave = (
    wave: PlotingWaveOption,
    targetDudiName: string = dudiInput
  ) => {
    setSelectedWaveKey(wave.key);
    setSelectedWaveKeys([wave.key]);
    setTanggalAwal(wave.tanggalAwal);
    setTanggalAkhir(wave.tanggalAkhir);
    setPeriodePkl(wave.periodePkl);

    const expectedAutoGel = computeChronologicalGelombang({
      dudi: targetDudiName,
      tanggalAwal: wave.tanggalAwal,
      plotingList,
      suratList,
      excludeSuratIds: editingSurat ? new Set([editingSurat.id]) : undefined,
    });
    const isManual =
      Boolean(wave.gelPkl) &&
      (!isStandardGelombangLabel(wave.gelPkl) || wave.gelPkl !== expectedAutoGel);
    setGelManualOverride(isManual);
    setGelPkl(wave.gelPkl || expectedAutoGel);

    if (wave.programKeahlian) {
      skipNextAutoJurusanRef.current = true;
      setProgramKeahlian(wave.programKeahlian);
    }
    setSelectedSiswaIds(wave.siswaIds);
    if (previewMode === 'merged') setPreviewMode('draft');
  };

  const applyCombinedPlotingWaves = (
    waves: PlotingWaveOption[],
    waveKey: string,
    targetDudiName: string = dudiInput
  ) => {
    if (waves.length === 0) return;
    setSelectedWaveKey(waveKey);
    const sortedByStart = [...waves].sort((a, b) => {
      const sa = parseIndoDate(a.tanggalAwal)?.getTime() ?? 0;
      const sb = parseIndoDate(b.tanggalAwal)?.getTime() ?? 0;
      return sa - sb;
    });
    setSelectedWaveKeys(sortedByStart.map((w) => w.key));
    const combinedIds: string[] = [];
    sortedByStart.forEach((w) => {
      w.siswaIds.forEach((id) => {
        if (!combinedIds.includes(id)) combinedIds.push(id);
      });
    });

    const sortedByEnd = [...sortedByStart].sort((a, b) => {
      const ea = parseIndoDate(a.tanggalAkhir)?.getTime() ?? 0;
      const eb = parseIndoDate(b.tanggalAkhir)?.getTime() ?? 0;
      return ea - eb;
    });
    const combinedStudents = siswaList.filter((s) => combinedIds.includes(s.id));
    const detected = detectOfficialJurusansFromStudents(combinedStudents);
    if (detected.length > 0) {
      skipNextAutoJurusanRef.current = true;
      setProgramKeahlian(formatProgramKeahlianSelections(detected));
    }

    setTanggalAwal(sortedByStart[0].tanggalAwal);
    setTanggalAkhir(
      sortedByEnd[sortedByEnd.length - 1]?.tanggalAkhir ||
        sortedByStart[sortedByStart.length - 1].tanggalAkhir
    );
    setPeriodePkl(sortedByStart[0].periodePkl);
    setGelManualOverride(true);
    setGelPkl(Array.from(new Set(sortedByStart.map((w) => w.gelPkl))).join(', '));
    setSelectedSiswaIds(combinedIds);
    if (previewMode === 'merged') setPreviewMode('draft');
    if (!editingSurat && !narasiEditedByUser) {
      setNarasiPengantar(
        resolvePengantarNarasiTemplate({
          customTemplate: effectiveDefaultNarasi,
          namaSekolah: settings.namaSekolah,
          tahunPkl: settings.tahunPkl,
          namaDudi: targetDudiName,
        })
      );
    } else if (targetDudiName && /\[Nama DUDI\]/i.test(narasiPengantar)) {
      setNarasiPengantar((prev) => prev.replace(/\[Nama DUDI\]/gi, targetDudiName));
    }
  };

  const applyCheckedWaves = (
    nextKeys: string[],
    wavesSource: PlotingWaveOption[],
    targetDudiName: string = dudiInput
  ) => {
    const nextKeySet = new Set(nextKeys);
    const checkedWaves = wavesSource.filter((w) => nextKeySet.has(w.key));
    const orderedKeys = checkedWaves.map((w) => w.key);
    setSelectedWaveKeys(orderedKeys);

    if (checkedWaves.length === 0) {
      setSelectedWaveKey('');
      setSelectedSiswaIds([]);
      if (previewMode === 'merged') setPreviewMode('draft');
      return;
    }

    if (checkedWaves.length === 1) {
      applyPlotingWave(checkedWaves[0], targetDudiName);
      return;
    }

    const allChecked =
      wavesSource.length > 0 && checkedWaves.length === wavesSource.length;
    const uniqueStarts = new Set(
      checkedWaves.map((w) => normalizeIndoDateKey(w.tanggalAwal)).filter(Boolean)
    );
    const combinedKey = allChecked
      ? ALL_WAVES_KEY
      : uniqueStarts.size === 1
      ? `${SAME_START_PREFIX}${Array.from(uniqueStarts)[0]}`
      : `${MULTI_CHECKED_PREFIX}${orderedKeys.join('||')}`;

    applyCombinedPlotingWaves(checkedWaves, combinedKey, targetDudiName);
  };

  // Auto-select default wave on initial load when user has not interacted yet and default DUDI has ploting waves
  useEffect(() => {
    if (editingSurat || plotingPrefill) return;
    if (userTouchedWaveSelectionRef.current) return;
    if (selectedWaveKeys.length > 0 || activeDudiPlotingWaves.length === 0) return;

    userTouchedWaveSelectionRef.current = true;
    if (jenisSurat === 'pengantar' && activeDudiPlotingWaves.length > 1) {
      const byStart = new Map<string, PlotingWaveOption[]>();
      activeDudiPlotingWaves.forEach((w) => {
        const sk = normalizeIndoDateKey(w.tanggalAwal);
        if (!sk) return;
        const list = byStart.get(sk) || [];
        list.push(w);
        byStart.set(sk, list);
      });
      const firstSameStart = Array.from(byStart.values()).find((list) => list.length > 1);
      if (firstSameStart) {
        applyCheckedWaves(
          firstSameStart.map((w) => w.key),
          activeDudiPlotingWaves,
          dudiInput
        );
        return;
      }
    }
    applyCheckedWaves([activeDudiPlotingWaves[0].key], activeDudiPlotingWaves, dudiInput);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDudiPlotingWaves, editingSurat, plotingPrefill]);

  const handleToggleWaveSelection = (waveKey: string) => {
    userTouchedWaveSelectionRef.current = true;
    const exists = selectedWaveKeys.includes(waveKey);
    const nextKeys = exists
      ? selectedWaveKeys.filter((k) => k !== waveKey)
      : [...selectedWaveKeys, waveKey];
    applyCheckedWaves(nextKeys, availablePlotingWaves, dudiInput);
  };

  const handleSelectAllWaves = () => {
    if (availablePlotingWaves.length === 0) return;
    userTouchedWaveSelectionRef.current = true;
    applyCheckedWaves(
      availablePlotingWaves.map((w) => w.key),
      availablePlotingWaves,
      dudiInput
    );
  };

  const handleResetWaveSelection = () => {
    userTouchedWaveSelectionRef.current = true;
    applyCheckedWaves([], availablePlotingWaves, dudiInput);
  };

  const handleChangeJenisSurat = (nextJenis: JenisSurat) => {
    const prevJenis = jenisSurat;
    setJenisSurat(nextJenis);

    if (nextJenis === 'penarikan') {
      setPreviewMode('draft');
      if (!cqJabatan.trim() || cqJabatan === 'HRD Manager') {
        setCqJabatan('Pimpinan');
      }
      if (!nomorSurat.trim() || nomorSurat.startsWith('400.14.5/')) {
        setNomorSurat(buildDefaultPenarikanNomor(suratList, settings.tahunPkl));
      }
      const loc = buildPenarikanDudiLocation(dudiInput, alamatDudi, kotaDudi);
      prevPenarikanLocationRef.current = loc;
      if (!narasiPenarikan.trim()) {
        setNarasiPenarikan(buildDefaultPenarikanNarasi(loc, settings.namaSekolah));
      }
      return;
    }

    if (prevJenis === 'penarikan') {
      if (cqJabatan === 'Pimpinan') {
        const matchRes = matchDudiWithMaster(dudiInput, dudiList);
        const masterCq =
          matchRes.dudi &&
          (matchRes.matchType === 'exact' || matchRes.matchType === 'normalized')
            ? matchRes.dudi.cq_jabatan
            : '';
        setCqJabatan(masterCq || cqList[0]?.cq_jabatan || 'HRD Manager');
      }
      if (!editingSurat && nomorSurat.startsWith('400.14.5.3/')) {
        setNomorSurat('400.14.5/2410/101.6.16.9/2026');
      }
    }

    if (nextJenis === 'pengantar') {
      if (!editingSurat && !narasiEditedByUser) {
        setNarasiPengantar(
          resolvePengantarNarasiTemplate({
            customTemplate: effectiveDefaultNarasi,
            namaSekolah: settings.namaSekolah,
            tahunPkl: settings.tahunPkl,
            namaDudi: dudiInput,
          })
        );
      }
      if (availablePlotingWaves.length > 0 && selectedWaveKeys.length <= 1) {
        const byStart = new Map<string, PlotingWaveOption[]>();
        availablePlotingWaves.forEach((w) => {
          const sk = normalizeIndoDateKey(w.tanggalAwal);
          if (!sk) return;
          const list = byStart.get(sk) || [];
          list.push(w);
          byStart.set(sk, list);
        });
        const firstSameStart = Array.from(byStart.values()).find((list) => list.length > 1);
        if (firstSameStart && selectedWaveKeys.length === 0) {
          applyCheckedWaves(
            firstSameStart.map((w) => w.key),
            availablePlotingWaves,
            dudiInput
          );
        }
      }
    }
  };

  const handleApplyNarasiPreset = (preset: PengantarNarasiPresetKey) => {
    const nextNarasi = buildPengantarNarasiPreset(preset, {
      namaSekolah: settings.namaSekolah,
      tahunPkl: settings.tahunPkl,
      namaDudi: dudiInput,
    });
    setNarasiEditedByUser(true);
    setNarasiPengantar(nextNarasi);
  };

  const handleSaveAsDefaultPengantar = () => {
    if (!narasiPengantar.trim()) {
      onNotify('Isi narasi pengantar terlebih dahulu sebelum disimpan sebagai bawaan.', 'error');
      return;
    }
    onSaveDefaultPengantarNarasi?.(narasiPengantar);
    setNarasiEditedByUser(false);
  };

  const handleResetToSystemPengantar = () => {
    onResetDefaultPengantarNarasi?.();
    setNarasiEditedByUser(false);
    setNarasiPengantar(buildDefaultPengantarNarasi(settings.namaSekolah, settings.tahunPkl));
  };

  const handleResetPenarikanNarasi = () => {
    const loc = buildPenarikanDudiLocation(dudiInput, alamatDudi, kotaDudi);
    prevPenarikanLocationRef.current = loc;
    setNarasiPenarikan(buildDefaultPenarikanNarasi(loc, settings.namaSekolah));
  };

  const loadDudiAndPlotingData = (dudiName: string, masterDudi?: Dudi) => {
    const resolvedName = masterDudi?.nama_dudi || dudiName;
    const prevLoadedCanon = lastLoadedDudiRef.current;
    const nextCanon = canonicalizeDudiName(resolvedName);
    userTouchedWaveSelectionRef.current = true;
    setShowManualSiswaFallback(false);
    setDudiInput(resolvedName);
    lastLoadedDudiRef.current = nextCanon;
    if (nextCanon !== prevLoadedCanon) {
      setAlamatDudi('');
    }
    if (!editingSurat && !narasiEditedByUser) {
      setNarasiPengantar(
        resolvePengantarNarasiTemplate({
          customTemplate: effectiveDefaultNarasi,
          namaSekolah: settings.namaSekolah,
          tahunPkl: settings.tahunPkl,
          namaDudi: resolvedName,
        })
      );
    } else {
      setNarasiPengantar((prev) =>
        /\[Nama DUDI\]/i.test(prev) && resolvedName.trim()
          ? prev.replace(/\[Nama DUDI\]/gi, resolvedName.trim())
          : prev
      );
    }

    if (masterDudi) {
      setKotaDudi(masterDudi.kota_dudi || '');
      if (jenisSurat === 'penarikan') {
        if (!cqJabatan.trim() || cqJabatan === 'HRD Manager' || cqJabatan === masterDudi.cq_jabatan) {
          setCqJabatan('Pimpinan');
        }
      } else if (masterDudi.cq_jabatan) {
        setCqJabatan(masterDudi.cq_jabatan);
      } else {
        setCqJabatan(cqList[0]?.cq_jabatan || 'HRD Manager');
      }
    } else if (jenisSurat === 'penarikan' && !cqJabatan.trim()) {
      setCqJabatan('Pimpinan');
    }

    if (editingSurat) return;

    if (jenisSurat === 'penarikan') {
      onNotify(
        `Tujuan Surat Penarikan diperbarui ke ${resolvedName}${
          masterDudi?.kota_dudi ? ` (${masterDudi.kota_dudi})` : ''
        }.`,
        'success'
      );
      return;
    }

    const waves = buildPlotingWavesForDudi({
      dudiName: resolvedName,
      plotingList,
      siswaList,
      dudiList,
    });

    if (waves.length > 0) {
      if (!masterDudi?.kota_dudi && waves[0].kotaDudi) {
        setKotaDudi(waves[0].kotaDudi);
      }

      if (jenisSurat === 'pengantar' && waves.length > 1) {
        const byStart = new Map<string, PlotingWaveOption[]>();
        waves.forEach((w) => {
          const sk = normalizeIndoDateKey(w.tanggalAwal);
          if (!sk) return;
          const list = byStart.get(sk) || [];
          list.push(w);
          byStart.set(sk, list);
        });
        const firstSameStart = Array.from(byStart.entries()).find(([, list]) => list.length > 1);
        if (firstSameStart) {
          const [startKey, sameStartList] = firstSameStart;
          const combinedKey = `${SAME_START_PREFIX}${startKey}`;
          const totalUnique = new Set(sameStartList.flatMap((w) => w.siswaIds)).size;
          applyCombinedPlotingWaves(sameStartList, combinedKey, resolvedName);
          onNotify(
            `Terdeteksi ${sameStartList.length} kelompok berangkat bersama (${sameStartList[0].tanggalAwal}) di ${resolvedName} (${totalUnique} siswa) — otomatis dicentang & digabung.`,
            'success'
          );
          return;
        }
      }

      applyPlotingWave(waves[0], resolvedName);
      onNotify(
        waves.length > 1
          ? `Dimuat ${waves[0].gelPkl} (${waves[0].siswaIds.length} siswa) untuk ${resolvedName}. Tersedia ${waves.length} gelombang di Langkah 3.`
          : `Data ${resolvedName} (${waves[0].gelPkl} · ${waves[0].siswaIds.length} siswa) otomatis dimuat dari Ploting PKL.`,
        'success'
      );
      return;
    }

    setSelectedWaveKey('');
    setSelectedWaveKeys([]);
    if (jenisSurat === 'pengantar') {
      const source = findPermohonanSourceForPengantar({
        dudi: resolvedName,
        gelPkl,
        suratList,
        lampiranList,
        siswaList,
      });
      if (source.matchedSiswaIds.length > 0) {
        setSelectedSiswaIds(source.matchedSiswaIds);
        if (source.sourceSurat) {
          const src = source.sourceSurat;
          if (!masterDudi?.kota_dudi && src.kota_dudi) setKotaDudi(src.kota_dudi);
          if (!masterDudi?.cq_jabatan && src.cq_jabatan) setCqJabatan(src.cq_jabatan);
          if (src.program_keahlian) {
            skipNextAutoJurusanRef.current = true;
            setProgramKeahlian(src.program_keahlian);
          }
          if (src.tanggal_awal_pkl) setTanggalAwal(src.tanggal_awal_pkl);
          if (src.tanggal_akhir_pkl) setTanggalAkhir(src.tanggal_akhir_pkl);
          const estimated = estimatePeriodeFromDates(
            src.tanggal_awal_pkl,
            src.tanggal_akhir_pkl
          );
          if (estimated) setPeriodePkl(estimated);
          else if (src.periode_pkl) setPeriodePkl(src.periode_pkl);
        }
        onNotify(
          `Daftar siswa (${source.matchedSiswaIds.length} peserta) dimuat dari arsip Surat Permohonan ${resolvedName}.`,
          'info'
        );
        return;
      }
    }

    setSelectedSiswaIds([]);
    onNotify(
      `${resolvedName} belum memiliki data ploting gelombang di Ploting & Timetable PKL.`,
      'info'
    );
  };

  const handlePickDudi = (d: Dudi) => {
    setShowDudiDropdown(false);
    setDudiFilterActive(false);
    loadDudiAndPlotingData(d.nama_dudi, d);
  };

  const handleDudiInputChange = (val: string) => {
    setDudiInput(val);
    setDudiFilterActive(true);
    setShowDudiDropdown(true);
    const matchRes = matchDudiWithMaster(val, dudiList);
    if (
      matchRes.dudi &&
      (matchRes.matchType === 'exact' || matchRes.matchType === 'normalized')
    ) {
      setKotaDudi(matchRes.dudi.kota_dudi);
      if (jenisSurat !== 'penarikan' && matchRes.dudi.cq_jabatan) {
        setCqJabatan(matchRes.dudi.cq_jabatan);
      }
    }
  };

  const handleDudiInputBlur = () => {
    setTimeout(() => {
      setShowDudiDropdown(false);
      setDudiFilterActive(false);
    }, 180);
    const matchRes = matchDudiWithMaster(dudiInput, dudiList);
    if (
      matchRes.dudi &&
      (matchRes.matchType === 'exact' || matchRes.matchType === 'normalized')
    ) {
      const targetCanon = canonicalizeDudiName(matchRes.dudi.nama_dudi);
      if (targetCanon && targetCanon !== lastLoadedDudiRef.current && !editingSurat) {
        loadDudiAndPlotingData(matchRes.dudi.nama_dudi, matchRes.dudi);
      } else {
        if (matchRes.dudi.nama_dudi !== dudiInput) {
          setDudiInput(matchRes.dudi.nama_dudi);
        }
        setKotaDudi(matchRes.dudi.kota_dudi);
        if (jenisSurat !== 'penarikan' && matchRes.dudi.cq_jabatan) {
          setCqJabatan(matchRes.dudi.cq_jabatan);
        }
      }
    }
  };

  const handleClearDudiInput = () => {
    userTouchedWaveSelectionRef.current = true;
    setDudiInput('');
    setAlamatDudi('');
    lastLoadedDudiRef.current = '';
    setSelectedWaveKey('');
    setSelectedWaveKeys([]);
    setSelectedSiswaIds([]);
    setShowManualSiswaFallback(false);
    setDudiFilterActive(false);
    setShowDudiDropdown(true);
  };

  const handlePklDateChange = (field: 'awal' | 'akhir', val: string) => {
    const nextAwal = field === 'awal' ? val : tanggalAwal;
    const nextAkhir = field === 'akhir' ? val : tanggalAkhir;
    if (field === 'awal') setTanggalAwal(val);
    else setTanggalAkhir(val);
    const estimated = estimatePeriodeFromDates(nextAwal, nextAkhir);
    if (estimated) setPeriodePkl(estimated);
  };

  // Dynamic Filter Options for Students
  const jurusanOptions = useMemo(() => {
    const set = new Set<string>();
    siswaList.forEach((s) => {
      if (s.jurusan) set.add(s.jurusan);
    });
    return Array.from(set).sort(compareIndoAlpha);
  }, [siswaList]);

  const rombelOptions = useMemo(() => {
    const set = new Set<string>();
    siswaList.forEach((s) => {
      if (
        s.rombel &&
        (filterJurusan === 'SEMUA' || normalizeText(s.jurusan) === normalizeText(filterJurusan))
      ) {
        set.add(s.rombel);
      }
    });
    return Array.from(set).sort(compareIndoAlpha);
  }, [siswaList, filterJurusan]);

  const selectedSiswaSet = useMemo(() => new Set(selectedSiswaIds), [selectedSiswaIds]);

  const filteredSiswa = useMemo(() => {
    const q = normalizeText(siswaSearch);
    return siswaList.filter((s) => {
      if (showOnlySelectedSiswa && !selectedSiswaSet.has(s.id)) return false;
      const matchJurusan =
        filterJurusan === 'SEMUA' || normalizeText(s.jurusan) === normalizeText(filterJurusan);
      const matchRombel =
        filterRombel === 'SEMUA' || normalizeText(s.rombel) === normalizeText(filterRombel);
      const matchQuery =
        !q ||
        normalizeText(s.nama_siswa).includes(q) ||
        normalizeText(s.nipd).includes(q) ||
        normalizeText(s.rombel).includes(q);
      return matchJurusan && matchRombel && matchQuery;
    });
  }, [siswaList, filterJurusan, filterRombel, siswaSearch, showOnlySelectedSiswa, selectedSiswaSet]);

  const selectedSiswaObjects = useMemo(() => {
    return siswaList.filter((s) => selectedSiswaSet.has(s.id));
  }, [siswaList, selectedSiswaSet]);

  const detectedJurusansFromStudents = useMemo(
    () => detectOfficialJurusansFromStudents(selectedSiswaObjects),
    [selectedSiswaObjects]
  );

  // Auto-detect & sync checked Program Keahlian whenever selected Lampiran students change
  useEffect(() => {
    const sig = selectedSiswaObjects.map((s) => `${s.id}:${s.jurusan}:${s.rombel}`).join('|');
    if (sig === lastAutoJurusanSigRef.current) return;
    lastAutoJurusanSigRef.current = sig;

    if (skipNextAutoJurusanRef.current) {
      skipNextAutoJurusanRef.current = false;
      return;
    }

    if (selectedSiswaObjects.length === 0) {
      setProgramKeahlian('');
      return;
    }

    if (detectedJurusansFromStudents.length > 0) {
      setProgramKeahlian(formatProgramKeahlianSelections(detectedJurusansFromStudents));
    }
  }, [selectedSiswaObjects, detectedJurusansFromStudents]);

  const checkedJurusans = useMemo(
    () => parseProgramKeahlianSelections(programKeahlian),
    [programKeahlian]
  );

  const handleToggleJurusan = (jur: OfficialJurusan) => {
    const next = checkedJurusans.includes(jur)
      ? checkedJurusans.filter((j) => j !== jur)
      : [...checkedJurusans, jur];
    setProgramKeahlian(formatProgramKeahlianSelections(next));
  };

  const handleResetAutoJurusan = () => {
    if (detectedJurusansFromStudents.length === 0) {
      onNotify('Belum ada jurusan siswa terpilih yang dapat dideteksi otomatis.', 'info');
      return;
    }
    setProgramKeahlian(formatProgramKeahlianSelections(detectedJurusansFromStudents));
  };

  const editingLinkedLampiranIds = useMemo(() => {
    if (!editingSurat) return undefined;
    const linked = getLampiranForSuratRow(editingSurat, lampiranList);
    return new Set(linked.map((l) => l.id));
  }, [editingSurat, lampiranList]);

  // Multi-wave payload breakdown for combined waves (Step 3 multi-gelombang checkboxes for both Permohonan & Pengantar)
  const allWavesPayloads = useMemo(() => {
    const checkedSet = new Set(selectedWaveKeys);
    const checkedWaves = availablePlotingWaves.filter((w) => checkedSet.has(w.key));
    let targetWaves: PlotingWaveOption[] = [];
    if (checkedWaves.length > 1) {
      targetWaves = checkedWaves;
    } else if (
      checkedWaves.length === 0 &&
      editingSurat &&
      editingSubWaves.length > 1 &&
      !userTouchedWaveSelectionRef.current
    ) {
      targetWaves = editingSubWaves;
    }

    if (targetWaves.length <= 1) {
      return [];
    }

    const waveAssignedIds = new Set<string>();
    targetWaves.forEach((w) => w.siswaIds.forEach((id) => waveAssignedIds.add(id)));
    const extraManualStudents = selectedSiswaObjects.filter((s) => !waveAssignedIds.has(s.id));

    return targetWaves
      .map((wave, idx) => {
        const waveSet = new Set(wave.siswaIds);
        const studentsInWave = selectedSiswaObjects.filter((s) => waveSet.has(s.id));
        const combinedStudents =
          idx === 0 && extraManualStudents.length > 0
            ? [...studentsInWave, ...extraManualStudents]
            : studentsInWave;
        const detectedJurusans = detectOfficialJurusansFromStudents(combinedStudents);
        const resolvedProgramKeahlian =
          detectedJurusans.length > 0
            ? formatProgramKeahlianSelections(detectedJurusans)
            : wave.programKeahlian || programKeahlian;
        return {
          wave,
          students: combinedStudents,
          programKeahlian: resolvedProgramKeahlian,
        };
      })
      .filter((item) => item.students.length > 0);
  }, [
    selectedWaveKeys,
    availablePlotingWaves,
    editingSurat,
    editingSubWaves,
    selectedSiswaObjects,
    programKeahlian,
  ]);

  const studentConflictMap = useMemo(
    () =>
      buildStudentConflictMap({
        siswaList,
        startDate: tanggalAwal,
        endDate: tanggalAkhir,
        existingLampiran: lampiranList,
        suratList,
        targetJenisSurat: jenisSurat,
        targetDudi: dudiInput,
        targetGelPkl: gelPkl,
        excludeLampiranIds: editingLinkedLampiranIds,
      }),
    [
      siswaList,
      tanggalAwal,
      tanggalAkhir,
      lampiranList,
      suratList,
      jenisSurat,
      dudiInput,
      gelPkl,
      editingLinkedLampiranIds,
    ]
  );

  const selectedConflicts = useMemo(() => {
    if (allWavesPayloads.length > 1) {
      const merged: ScheduleConflictItem[] = [];
      const seen = new Set<string>();
      allWavesPayloads.forEach((wp) => {
        const conflicts = findScheduleConflicts({
          candidates: wp.students,
          startDate: wp.wave.tanggalAwal,
          endDate: wp.wave.tanggalAkhir,
          existingLampiran: lampiranList,
          suratList,
          targetJenisSurat: jenisSurat,
          targetDudi: dudiInput,
          targetGelPkl: wp.wave.gelPkl,
          excludeLampiranIds: editingLinkedLampiranIds,
        });
        conflicts.forEach((c) => {
          const k = `${c.nipd}|${c.siswaName}|${c.existingRecord.id}`;
          if (!seen.has(k)) {
            seen.add(k);
            merged.push(c);
          }
        });
      });
      return merged;
    }

    return findScheduleConflicts({
      candidates: selectedSiswaObjects,
      startDate: tanggalAwal,
      endDate: tanggalAkhir,
      existingLampiran: lampiranList,
      suratList,
      targetJenisSurat: jenisSurat,
      targetDudi: dudiInput,
      targetGelPkl: gelPkl,
      excludeLampiranIds: editingLinkedLampiranIds,
    });
  }, [
    allWavesPayloads,
    selectedSiswaObjects,
    tanggalAwal,
    tanggalAkhir,
    lampiranList,
    suratList,
    jenisSurat,
    dudiInput,
    gelPkl,
    editingLinkedLampiranIds,
  ]);

  const toggleSiswa = (id: string) => {
    setSelectedSiswaIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectAllFiltered = () => {
    const filteredIds = filteredSiswa.map((s) => s.id);
    setSelectedSiswaIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
  };

  const clearFilteredSelection = () => {
    const filteredSet = new Set(filteredSiswa.map((s) => s.id));
    setSelectedSiswaIds((prev) => prev.filter((id) => !filteredSet.has(id)));
  };

  // Build Live Preview Data (either Draft Aktif or Merged with Saved Waves for DUDI)
  const {
    previewSuratRows,
    previewLampiranGroups,
    previewTotalPeserta,
    previewNarasiPengantar,
  } = useMemo(() => {
    if (previewMode === 'draft') {
      if (allWavesPayloads.length > 1) {
        const sRows: PreviewSuratRow[] = allWavesPayloads.map((wp, idx) => ({
          id: `draft_surat_row_${idx}`,
          jumlah: wp.students.length,
          tanggal_awal_pkl: wp.wave.tanggalAwal,
          tanggal_akhir_pkl: wp.wave.tanggalAkhir,
          program_keahlian: wp.programKeahlian,
          gel_pkl: wp.wave.gelPkl,
        }));
        const lGroups: PreviewLampiranGroup[] = allWavesPayloads.map((wp) => ({
          key: wp.wave.key,
          gel_pkl: wp.wave.gelPkl,
          periode_pkl: wp.wave.periodePkl,
          tanggal_awal_pkl: wp.wave.tanggalAwal,
          tanggal_akhir_pkl: wp.wave.tanggalAkhir,
          participants: wp.students.map((s, idx) => ({
            id: `draft_lamp_${wp.wave.key}_${s.id}`,
            no: idx + 1,
            gel_pkl: wp.wave.gelPkl,
            nama_siswa: s.nama_siswa,
            nipd: s.nipd,
            ttl: s.ttl,
            alamat: s.alamat,
            jk: s.jk,
            jurusan: s.jurusan,
            rombel: s.rombel,
            dudi: dudiInput,
            kota_dudi: kotaDudi,
            tanggal_awal_pkl: wp.wave.tanggalAwal,
            tanggal_akhir_pkl: wp.wave.tanggalAkhir,
            periode_pkl: wp.wave.periodePkl,
          })),
        }));
        const nonEmptyGroups = lGroups.filter((g) => g.participants.length > 0);
        return {
          previewSuratRows: sRows,
          previewLampiranGroups: nonEmptyGroups,
          previewTotalPeserta: allWavesPayloads.reduce((acc, w) => acc + w.students.length, 0),
          previewNarasiPengantar: narasiPengantar,
        };
      }

      const draftParticipants: LampiranRecord[] = selectedSiswaObjects.map((s, idx) => ({
        id: `draft_lamp_${s.id}`,
        no: idx + 1,
        gel_pkl: gelPkl,
        nama_siswa: s.nama_siswa,
        nipd: s.nipd,
        ttl: s.ttl,
        alamat: s.alamat,
        jk: s.jk,
        jurusan: s.jurusan,
        rombel: s.rombel,
        dudi: dudiInput,
        kota_dudi: kotaDudi,
        tanggal_awal_pkl: tanggalAwal,
        tanggal_akhir_pkl: tanggalAkhir,
        periode_pkl: periodePkl,
      }));

      const isAllWavesUnchecked =
        availablePlotingWaves.length > 0 &&
        selectedWaveKeys.length === 0 &&
        draftParticipants.length === 0;

      const sRows: PreviewSuratRow[] = isAllWavesUnchecked
        ? []
        : [
            {
              id: 'draft_surat_row',
              jumlah: draftParticipants.length,
              tanggal_awal_pkl: tanggalAwal,
              tanggal_akhir_pkl: tanggalAkhir,
              program_keahlian: programKeahlian,
              gel_pkl: gelPkl,
            },
          ];
      const lGroups: PreviewLampiranGroup[] =
        draftParticipants.length > 0
          ? [
              {
                key: 'draft_group',
                gel_pkl: gelPkl,
                periode_pkl: periodePkl,
                tanggal_awal_pkl: tanggalAwal,
                tanggal_akhir_pkl: tanggalAkhir,
                participants: draftParticipants,
              },
            ]
          : [];
      return {
        previewSuratRows: sRows,
        previewLampiranGroups: lGroups,
        previewTotalPeserta: draftParticipants.length,
        previewNarasiPengantar: narasiPengantar,
      };
    }

    // Merged Mode: pull saved stage-isolated rows for same DUDI (expanding combined rincian_kelompok)
    const targetDudiKey = normalizeText(dudiInput);
    const { suratRows: savedSurat, lampiranRows: savedLampiran } = resolveArchiveViewForDudi({
      dudiKey: targetDudiKey,
      jenisSurat,
      suratList,
      lampiranList,
    });

    const sRows: PreviewSuratRow[] = [];
    const groups: PreviewLampiranGroup[] = [];
    const groupMap = new Map<string, PreviewLampiranGroup>();

    savedSurat.forEach((s) => {
      if (Array.isArray(s.rincian_kelompok) && s.rincian_kelompok.length > 0) {
        s.rincian_kelompok.forEach((rk, idx) => {
          const matchingCount = savedLampiran.filter(
            (l) =>
              (!l.surat_id || l.surat_id === s.id) &&
              normalizeText(l.gel_pkl) === normalizeText(rk.gel_pkl) &&
              normalizeIndoDateKey(l.tanggal_awal_pkl) ===
                normalizeIndoDateKey(rk.tanggal_awal_pkl) &&
              normalizeIndoDateKey(l.tanggal_akhir_pkl) ===
                normalizeIndoDateKey(rk.tanggal_akhir_pkl)
          ).length;
          sRows.push({
            id: `${s.id}_rk_${rk.id || idx}`,
            jumlah: matchingCount > 0 ? matchingCount : rk.jumlah,
            tanggal_awal_pkl: rk.tanggal_awal_pkl,
            tanggal_akhir_pkl: rk.tanggal_akhir_pkl,
            program_keahlian: rk.program_keahlian || s.program_keahlian,
            gel_pkl: rk.gel_pkl,
          });
          const gKey = `${normalizeText(rk.gel_pkl)}|${normalizeIndoDateKey(
            rk.tanggal_awal_pkl
          )}|${normalizeIndoDateKey(rk.tanggal_akhir_pkl)}`;
          if (!groupMap.has(gKey)) {
            const g: PreviewLampiranGroup = {
              key: gKey,
              gel_pkl: rk.gel_pkl,
              periode_pkl:
                rk.periode_pkl ||
                estimatePeriodeFromDates(rk.tanggal_awal_pkl, rk.tanggal_akhir_pkl) ||
                s.periode_pkl,
              tanggal_awal_pkl: rk.tanggal_awal_pkl,
              tanggal_akhir_pkl: rk.tanggal_akhir_pkl,
              participants: [],
            };
            groupMap.set(gKey, g);
            groups.push(g);
          }
        });
        return;
      }

      const count = countMatchingLampiran(s, savedLampiran, jenisSurat);
      sRows.push({
        id: s.id,
        jumlah: count > 0 ? count : s.jumlah_siswa_perkelompok,
        tanggal_awal_pkl: s.tanggal_awal_pkl,
        tanggal_akhir_pkl: s.tanggal_akhir_pkl,
        program_keahlian: s.program_keahlian,
        gel_pkl: s.gel_pkl,
      });

      const key = `${normalizeText(s.gel_pkl)}|${normalizeIndoDateKey(
        s.tanggal_awal_pkl
      )}|${normalizeIndoDateKey(s.tanggal_akhir_pkl)}`;
      if (!groupMap.has(key)) {
        const g: PreviewLampiranGroup = {
          key,
          gel_pkl: s.gel_pkl,
          periode_pkl:
            s.periode_pkl ||
            estimatePeriodeFromDates(s.tanggal_awal_pkl, s.tanggal_akhir_pkl) ||
            'Periode 3 (tiga) bulan',
          tanggal_awal_pkl: s.tanggal_awal_pkl,
          tanggal_akhir_pkl: s.tanggal_akhir_pkl,
          participants: [],
        };
        groupMap.set(key, g);
        groups.push(g);
      }
    });

    savedLampiran.forEach((p) => {
      const key = `${normalizeText(p.gel_pkl)}|${normalizeIndoDateKey(
        p.tanggal_awal_pkl
      )}|${normalizeIndoDateKey(p.tanggal_akhir_pkl)}`;
      let g = groupMap.get(key);
      if (!g) {
        g = {
          key,
          gel_pkl: p.gel_pkl,
          periode_pkl:
            p.periode_pkl ||
            estimatePeriodeFromDates(p.tanggal_awal_pkl, p.tanggal_akhir_pkl) ||
            'Periode 3 (tiga) bulan',
          tanggal_awal_pkl: p.tanggal_awal_pkl,
          tanggal_akhir_pkl: p.tanggal_akhir_pkl,
          participants: [],
        };
        groupMap.set(key, g);
        groups.push(g);
      }
      g.participants.push(p);
    });

    const nonEmptyGroups = groups.filter((g) => g.participants.length > 0);
    const total =
      savedLampiran.length > 0
        ? savedLampiran.length
        : sRows.reduce((acc, r) => acc + (Number(r.jumlah) || 0), 0);
    const savedNarasi = savedSurat.find((s) => Boolean(s.narasi_pembuka?.trim()))?.narasi_pembuka;

    return {
      previewSuratRows: sRows,
      previewLampiranGroups: nonEmptyGroups,
      previewTotalPeserta: total,
      previewNarasiPengantar: narasiEditedByUser
        ? narasiPengantar
        : savedNarasi || narasiPengantar,
    };
  }, [
    allWavesPayloads,
    selectedSiswaObjects,
    availablePlotingWaves.length,
    selectedWaveKeys.length,
    gelPkl,
    dudiInput,
    kotaDudi,
    tanggalAwal,
    tanggalAkhir,
    periodePkl,
    programKeahlian,
    previewMode,
    jenisSurat,
    suratList,
    lampiranList,
    narasiPengantar,
    narasiEditedByUser,
  ]);

  const executeSaveToDatabase = () => {
    if (!dudiInput.trim()) return;

    const saveAsRevision = pendingSaveAsRevisionRef.current;
    pendingSaveAsRevisionRef.current = false;

    if (jenisSurat === 'penarikan') {
      const isCreatingSeparateArchive =
        saveAsRevision ||
        (Boolean(editingSurat) && inferSuratStage(editingSurat!) !== 'penarikan');
      const targetSuratId =
        editingSurat && !isCreatingSeparateArchive
          ? editingSurat.id
          : generateUid('surat');
      const resolvedCq = cqJabatan.trim() || 'Pimpinan';
      const resolvedNomor =
        nomorSurat.trim() || buildDefaultPenarikanNomor(suratList, settings.tahunPkl);

      if (editingSurat && !isCreatingSeparateArchive) {
        const baseEdit = { ...editingSurat };
        delete baseEdit.rincian_kelompok;
        const updatedSurat: SuratRecord = {
          ...baseEdit,
          jenis_surat: 'penarikan',
          gel_pkl: '-',
          tanggal_surat_permohonan: editingSurat.tanggal_surat_permohonan || '',
          nomor_surat_permohonan: editingSurat.nomor_surat_permohonan || '',
          tanggal_surat_pengantar: editingSurat.tanggal_surat_pengantar || '',
          nomor_surat_pengantar: editingSurat.nomor_surat_pengantar || '',
          tanggal_surat_penarikan: tanggalSuratFull,
          nomor_surat_penarikan: resolvedNomor,
          alamat_dudi: alamatDudi.trim(),
          cq_jabatan: resolvedCq,
          dudi: dudiInput.trim(),
          kota_dudi: kotaDudi.trim(),
          jumlah_siswa_perkelompok: 0,
          tanggal_awal_pkl: '',
          tanggal_akhir_pkl: '',
          program_keahlian: '',
          periode_pkl: '',
          narasi_pembuka: narasiPenarikan,
        };
        onUpdateBatch(editingSurat, updatedSurat, []);
        onNotify(
          `Perubahan Surat Penarikan #${editingSurat.no} untuk ${dudiInput} berhasil diperbarui.`,
          'success'
        );
        return;
      }

      const nextSuratNo = getNextNumber(suratList);
      const newPenarikanSurat: SuratRecord = {
        id: targetSuratId,
        no: nextSuratNo,
        jenis_surat: 'penarikan',
        gel_pkl: '-',
        tanggal_surat_permohonan: '',
        nomor_surat_permohonan: '',
        tanggal_surat_pengantar: '',
        nomor_surat_pengantar: '',
        tanggal_surat_penarikan: tanggalSuratFull,
        nomor_surat_penarikan: resolvedNomor,
        alamat_dudi: alamatDudi.trim(),
        cq_jabatan: resolvedCq,
        dudi: dudiInput.trim(),
        kota_dudi: kotaDudi.trim(),
        jumlah_siswa_perkelompok: 0,
        tanggal_awal_pkl: '',
        tanggal_akhir_pkl: '',
        program_keahlian: '',
        periode_pkl: '',
        narasi_pembuka: narasiPenarikan,
      };
      onSaveBatch(newPenarikanSurat, []);
      if (isCreatingSeparateArchive) {
        onCancelEdit();
      }
      onClearPlotingPrefill?.();
      onNotify(
        saveAsRevision
          ? `Revisi baru Surat Penarikan untuk ${dudiInput} berhasil disimpan.`
          : `Surat Penarikan PKL untuk ${dudiInput} berhasil disimpan ke arsip.`,
        'success'
      );
      return;
    }

    if (selectedSiswaObjects.length === 0) return;

    const isPromotingPermohonanToNewPengantar =
      Boolean(editingSurat) &&
      inferSuratStage(editingSurat!) === 'permohonan' &&
      jenisSurat === 'pengantar';
    const isCreatingSeparateArchive = saveAsRevision || isPromotingPermohonanToNewPengantar;

    const shouldCombineIntoSingleSurat = allWavesPayloads.length > 1;

    // Case 1: Combined Multi-Group -> Save as 1 SINGLE SuratRecord + 1 Unified Lampiran batch
    if (shouldCombineIntoSingleSurat) {
      const targetSuratId =
        editingSurat && !isCreatingSeparateArchive
          ? editingSurat.id
          : generateUid('surat');

      let runningLampNo = getNextNumber(lampiranList);
      const unifiedLampiran: LampiranRecord[] = [];
      const rincianKelompok: SuratKelompokItem[] = [];

      allWavesPayloads.forEach((wp, idx) => {
        rincianKelompok.push({
          id: wp.wave.key || `kel_${idx + 1}`,
          jumlah: wp.students.length,
          tanggal_awal_pkl: wp.wave.tanggalAwal,
          tanggal_akhir_pkl: wp.wave.tanggalAkhir,
          program_keahlian: wp.programKeahlian,
          gel_pkl: wp.wave.gelPkl,
          periode_pkl: wp.wave.periodePkl,
        });
        wp.students.forEach((s) => {
          unifiedLampiran.push({
            id: generateUid('lamp'),
            no: runningLampNo++,
            gel_pkl: wp.wave.gelPkl,
            nama_siswa: s.nama_siswa,
            nipd: s.nipd,
            ttl: s.ttl,
            alamat: s.alamat,
            jk: s.jk,
            jurusan: s.jurusan,
            rombel: s.rombel,
            dudi: dudiInput,
            kota_dudi: kotaDudi,
            tanggal_awal_pkl: wp.wave.tanggalAwal,
            tanggal_akhir_pkl: wp.wave.tanggalAkhir,
            periode_pkl: wp.wave.periodePkl,
            jenis_surat: jenisSurat,
            surat_id: targetSuratId,
          });
        });
      });

      const sortedStarts = [...allWavesPayloads].sort((a, b) => {
        const sa = parseIndoDate(a.wave.tanggalAwal)?.getTime() ?? 0;
        const sb = parseIndoDate(b.wave.tanggalAwal)?.getTime() ?? 0;
        return sa - sb;
      });
      const sortedEnds = [...allWavesPayloads].sort((a, b) => {
        const ea = parseIndoDate(a.wave.tanggalAkhir)?.getTime() ?? 0;
        const eb = parseIndoDate(b.wave.tanggalAkhir)?.getTime() ?? 0;
        return ea - eb;
      });
      const earliestStart = sortedStarts[0]?.wave.tanggalAwal || tanggalAwal;
      const latestEnd = sortedEnds[sortedEnds.length - 1]?.wave.tanggalAkhir || tanggalAkhir;
      const combinedGels = Array.from(
        new Set(allWavesPayloads.map((wp) => wp.wave.gelPkl).filter(Boolean))
      ).join(', ');
      const allSelectedJurusans = detectOfficialJurusansFromStudents(
        allWavesPayloads.flatMap((wp) => wp.students)
      );
      const combinedProgramKeahlian =
        allSelectedJurusans.length > 0
          ? formatProgramKeahlianSelections(allSelectedJurusans)
          : programKeahlian;

      const firstPermLookup =
        jenisSurat === 'pengantar'
          ? allWavesPayloads
              .map(
                (wp) =>
                  findPermohonanSourceForPengantar({
                    dudi: dudiInput,
                    gelPkl: wp.wave.gelPkl,
                    tanggalAwal: wp.wave.tanggalAwal,
                    tanggalAkhir: wp.wave.tanggalAkhir,
                    suratList,
                    lampiranList,
                    siswaList,
                  }).sourceSurat
              )
              .find((s) => Boolean(s)) || null
          : null;

      if (editingSurat && !isCreatingSeparateArchive) {
        const updatedSurat: SuratRecord = {
          ...editingSurat,
          jenis_surat: jenisSurat,
          gel_pkl: combinedGels || gelPkl,
          tanggal_surat_permohonan:
            jenisSurat === 'permohonan'
              ? tanggalSuratFull
              : editingSurat.tanggal_surat_permohonan || `${tempatSurat}, 2 Juli 2026`,
          nomor_surat_permohonan:
            jenisSurat === 'permohonan'
              ? nomorSurat
              : editingSurat.nomor_surat_permohonan || '400.14.5/.../101.6.16.9/2026',
          tanggal_surat_pengantar:
            jenisSurat === 'pengantar'
              ? tanggalSuratFull
              : editingSurat.tanggal_surat_pengantar || `${tempatSurat}, 30 November 2026`,
          nomor_surat_pengantar:
            jenisSurat === 'pengantar'
              ? nomorSurat
              : editingSurat.nomor_surat_pengantar || '400.14.5/.../101.6.16.9/2026',
          cq_jabatan: cqJabatan,
          dudi: dudiInput,
          kota_dudi: kotaDudi,
          jumlah_siswa_perkelompok: unifiedLampiran.length,
          tanggal_awal_pkl: earliestStart,
          tanggal_akhir_pkl: latestEnd,
          program_keahlian: combinedProgramKeahlian,
          periode_pkl: allWavesPayloads[0]?.wave.periodePkl || periodePkl,
          rincian_kelompok: rincianKelompok,
          ...(jenisSurat === 'pengantar' ? { narasi_pembuka: narasiPengantar } : {}),
        };
        onUpdateBatch(editingSurat, updatedSurat, unifiedLampiran);
        onNotify(
          `Surat gabungan #${editingSurat.no} (${combinedGels} · ${unifiedLampiran.length} peserta) untuk ${dudiInput} berhasil diperbarui.`,
          'success'
        );
        return;
      }

      const permRef =
        firstPermLookup || (isPromotingPermohonanToNewPengantar ? editingSurat : null);
      const nextSuratNo = getNextNumber(suratList);
      const combinedSurat: SuratRecord = {
        id: targetSuratId,
        no: nextSuratNo,
        jenis_surat: jenisSurat,
        gel_pkl: combinedGels || gelPkl,
        tanggal_surat_permohonan:
          jenisSurat === 'permohonan'
            ? tanggalSuratFull
            : permRef?.tanggal_surat_permohonan || `${tempatSurat}, 2 Juli 2026`,
        nomor_surat_permohonan:
          jenisSurat === 'permohonan'
            ? nomorSurat
            : permRef?.nomor_surat_permohonan || '400.14.5/.../101.6.16.9/2026',
        tanggal_surat_pengantar:
          jenisSurat === 'pengantar' ? tanggalSuratFull : `${tempatSurat}, 30 November 2026`,
        nomor_surat_pengantar:
          jenisSurat === 'pengantar' ? nomorSurat : '400.14.5/.../101.6.16.9/2026',
        cq_jabatan: cqJabatan,
        dudi: dudiInput,
        kota_dudi: kotaDudi,
        jumlah_siswa_perkelompok: unifiedLampiran.length,
        tanggal_awal_pkl: earliestStart,
        tanggal_akhir_pkl: latestEnd,
        program_keahlian: combinedProgramKeahlian,
        periode_pkl: allWavesPayloads[0]?.wave.periodePkl || periodePkl,
        rincian_kelompok: rincianKelompok,
        ...(jenisSurat === 'pengantar' ? { narasi_pembuka: narasiPengantar } : {}),
      };

      onSaveBatch(combinedSurat, unifiedLampiran);
      if (isCreatingSeparateArchive) {
        onCancelEdit();
      }
      onClearPlotingPrefill?.();
      onNotify(
        saveAsRevision
          ? `Revisi baru arsip surat (${rincianKelompok.length} kelompok · ${unifiedLampiran.length} peserta) untuk ${dudiInput} berhasil disimpan.`
          : `1 Surat ${
              jenisSurat === 'permohonan' ? 'Permohonan' : 'Pengantar'
            } gabungan (${rincianKelompok.length} kelompok · ${unifiedLampiran.length} peserta) untuk ${dudiInput} berhasil disimpan.`,
        'success'
      );
      return;
    }

    // Case 2: Multi-wave Permohonan "Semua Gelombang" -> Save separate Surat Permohonan per wave
    if (!editingSurat && allWavesPayloads.length > 1 && onSaveBatchList) {
      let runningSuratNo = getNextNumber(suratList);
      let runningLampNo = getNextNumber(lampiranList);
      let totalSavedStudents = 0;

      const batches = allWavesPayloads.map((wp) => {
        const targetId = generateUid('surat');
        const suratRecord: SuratRecord = {
          id: targetId,
          no: runningSuratNo++,
          jenis_surat: jenisSurat,
          gel_pkl: wp.wave.gelPkl,
          tanggal_surat_permohonan: tanggalSuratFull,
          nomor_surat_permohonan: nomorSurat,
          tanggal_surat_pengantar: `${tempatSurat}, 30 November 2026`,
          nomor_surat_pengantar: '400.14.5/.../101.6.16.9/2026',
          cq_jabatan: cqJabatan,
          dudi: dudiInput,
          kota_dudi: kotaDudi,
          jumlah_siswa_perkelompok: wp.students.length,
          tanggal_awal_pkl: wp.wave.tanggalAwal,
          tanggal_akhir_pkl: wp.wave.tanggalAkhir,
          program_keahlian: wp.programKeahlian,
          periode_pkl: wp.wave.periodePkl,
        };

        const lampiranRecords: LampiranRecord[] = wp.students.map((s) => ({
          id: generateUid('lamp'),
          no: runningLampNo++,
          gel_pkl: wp.wave.gelPkl,
          nama_siswa: s.nama_siswa,
          nipd: s.nipd,
          ttl: s.ttl,
          alamat: s.alamat,
          jk: s.jk,
          jurusan: s.jurusan,
          rombel: s.rombel,
          dudi: dudiInput,
          kota_dudi: kotaDudi,
          tanggal_awal_pkl: wp.wave.tanggalAwal,
          tanggal_akhir_pkl: wp.wave.tanggalAkhir,
          periode_pkl: wp.wave.periodePkl,
          jenis_surat: jenisSurat,
          surat_id: targetId,
        }));
        totalSavedStudents += lampiranRecords.length;
        return { suratRecord, lampiranRecords };
      });

      onSaveBatchList(batches);
      onClearPlotingPrefill?.();
      onNotify(
        `${batches.length} arsip Surat Permohonan (${totalSavedStudents} peserta) untuk ${dudiInput} berhasil disimpan.`,
        'success'
      );
      return;
    }

    // Case 3: Single group / standard edit or new save
    const targetSuratId =
      editingSurat && !isCreatingSeparateArchive
        ? editingSurat.id
        : generateUid('surat');

    const startLampNo = getNextNumber(lampiranList);
    const newLampiran: LampiranRecord[] = selectedSiswaObjects.map((s, idx) => ({
      id: generateUid('lamp'),
      no: startLampNo + idx,
      gel_pkl: gelPkl,
      nama_siswa: s.nama_siswa,
      nipd: s.nipd,
      ttl: s.ttl,
      alamat: s.alamat,
      jk: s.jk,
      jurusan: s.jurusan,
      rombel: s.rombel,
      dudi: dudiInput,
      kota_dudi: kotaDudi,
      tanggal_awal_pkl: tanggalAwal,
      tanggal_akhir_pkl: tanggalAkhir,
      periode_pkl: periodePkl,
      jenis_surat: jenisSurat,
      surat_id: targetSuratId,
    }));

    if (editingSurat && !isCreatingSeparateArchive) {
      const baseEdit = { ...editingSurat };
      delete baseEdit.rincian_kelompok;
      const updatedSurat: SuratRecord = {
        ...baseEdit,
        jenis_surat: jenisSurat,
        gel_pkl: gelPkl,
        tanggal_surat_permohonan:
          jenisSurat === 'permohonan'
            ? tanggalSuratFull
            : editingSurat.tanggal_surat_permohonan || `${tempatSurat}, 2 Juli 2026`,
        nomor_surat_permohonan:
          jenisSurat === 'permohonan'
            ? nomorSurat
            : editingSurat.nomor_surat_permohonan || '400.14.5/.../101.6.16.9/2026',
        tanggal_surat_pengantar:
          jenisSurat === 'pengantar'
            ? tanggalSuratFull
            : editingSurat.tanggal_surat_pengantar || `${tempatSurat}, 30 November 2026`,
        nomor_surat_pengantar:
          jenisSurat === 'pengantar'
            ? nomorSurat
            : editingSurat.nomor_surat_pengantar || '400.14.5/.../101.6.16.9/2026',
        cq_jabatan: cqJabatan,
        dudi: dudiInput,
        kota_dudi: kotaDudi,
        jumlah_siswa_perkelompok: selectedSiswaObjects.length,
        tanggal_awal_pkl: tanggalAwal,
        tanggal_akhir_pkl: tanggalAkhir,
        program_keahlian: programKeahlian,
        periode_pkl: periodePkl,
        ...(jenisSurat === 'pengantar' ? { narasi_pembuka: narasiPengantar } : {}),
      };

      onUpdateBatch(editingSurat, updatedSurat, newLampiran);
      onNotify(
        `Perubahan surat #${editingSurat.no} (${gelPkl}) & ${newLampiran.length} peserta untuk ${dudiInput} berhasil diperbarui.`,
        'success'
      );
      return;
    }

    const permRef =
      permohonanSource?.sourceSurat ||
      (isPromotingPermohonanToNewPengantar ? editingSurat : null);
    const nextSuratNo = getNextNumber(suratList);
    const newSurat: SuratRecord = {
      id: targetSuratId,
      no: nextSuratNo,
      jenis_surat: jenisSurat,
      gel_pkl: gelPkl,
      tanggal_surat_permohonan:
        jenisSurat === 'permohonan'
          ? tanggalSuratFull
          : permRef?.tanggal_surat_permohonan || `${tempatSurat}, 2 Juli 2026`,
      nomor_surat_permohonan:
        jenisSurat === 'permohonan'
          ? nomorSurat
          : permRef?.nomor_surat_permohonan || '400.14.5/.../101.6.16.9/2026',
      tanggal_surat_pengantar:
        jenisSurat === 'pengantar' ? tanggalSuratFull : `${tempatSurat}, 30 November 2026`,
      nomor_surat_pengantar:
        jenisSurat === 'pengantar' ? nomorSurat : '400.14.5/.../101.6.16.9/2026',
      cq_jabatan: cqJabatan,
      dudi: dudiInput,
      kota_dudi: kotaDudi,
      jumlah_siswa_perkelompok: selectedSiswaObjects.length,
      tanggal_awal_pkl: tanggalAwal,
      tanggal_akhir_pkl: tanggalAkhir,
      program_keahlian: programKeahlian,
      periode_pkl: periodePkl,
      ...(jenisSurat === 'pengantar' ? { narasi_pembuka: narasiPengantar } : {}),
    };

    onSaveBatch(newSurat, newLampiran);
    if (isCreatingSeparateArchive) {
      onCancelEdit();
    }
    onClearPlotingPrefill?.();
    onNotify(
      saveAsRevision
        ? `Revisi baru arsip surat (${gelPkl}) & ${newLampiran.length} peserta untuk ${dudiInput} berhasil disimpan.`
        : `Surat ${
            jenisSurat === 'permohonan' ? 'Permohonan' : 'Pengantar'
          } (${gelPkl}) & ${newLampiran.length} peserta untuk ${dudiInput} disimpan terpisah tanpa mengubah arsip Permohonan.`,
      'success'
    );
  };

  const handleSaveToDatabase = (saveAsNewRevision = false) => {
    if (!dudiInput.trim()) {
      onNotify('Nama DUDI wajib diisi sebelum menyimpan.', 'error');
      return;
    }
    if (jenisSurat === 'penarikan') {
      pendingSaveAsRevisionRef.current = saveAsNewRevision;
      executeSaveToDatabase();
      return;
    }
    if (selectedSiswaObjects.length === 0) {
      onNotify('Pilih minimal 1 siswa untuk disimpan ke lampiran PKL.', 'error');
      return;
    }
    pendingSaveAsRevisionRef.current = saveAsNewRevision;
    if (selectedConflicts.length > 0) {
      setConflictModalItems(selectedConflicts);
      setShowConflictModal(true);
      return;
    }
    executeSaveToDatabase();
  };

  const handleDownloadPdf = async () => {
    if (!previewContainerRef.current) return;
    setIsExportingPdf(true);
    try {
      const filename = buildPdfFilename(jenisSurat, dudiInput, tanggalSuratFull);
      await exportOfficialDocumentToPdf({
        containerEl: previewContainerRef.current,
        filename,
        paperSize,
        lampiranOrientation,
      });
      onNotify(`File PDF "${filename}" berhasil diunduh.`, 'success');
    } catch (err) {
      onNotify(
        err instanceof Error
          ? `Gagal membuat PDF: ${err.message}`
          : 'Gagal mengekspor dokumen ke PDF.',
        'error'
      );
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleNativeVectorPrint = async (isVectorSaveMode: boolean) => {
    const vectorTitle = buildVectorPrintTitle({
      nomorUrut: editingSurat?.no ?? getNextNumber(suratList),
      namaDudi: dudiInput,
      jenisSurat,
      tahunPkl: settings.tahunPkl,
      tanggalSuratFull,
    });
    const activeOrientation: LampiranOrientation =
      jenisSurat === 'penarikan' ? 'portrait' : lampiranOrientation;
    if (isVectorSaveMode) {
      onNotify(
        `Dialog cetak dibuka (${paperSize} ${activeOrientation === 'landscape' ? 'Landscape' : 'Portrait'}) — pilih "Simpan sebagai PDF / Save as PDF" untuk teks vektor tajam.`,
        'info'
      );
    }
    await triggerNativeVectorPrint({
      containerEl: previewContainerRef.current,
      suggestedTitle: vectorTitle,
      paperSize,
      orientation: activeOrientation,
    });
  };

  return (
    <div className="space-y-4">
      {/* Ploting Prefill Banner */}
      {!editingSurat && plotingPrefill && (
        <div className="no-print bg-[#EDE9FE]/70 border border-[#DDD6FE] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 soft-shadow">
          <div className="text-xs text-[#1E293B]">
            <span className="font-semibold text-[#6D28D9]">
              Draf Terisi Otomatis dari Ploting &amp; Timetable PKL
            </span>
            <span className="mx-1.5 text-[#6C63FF]">·</span>
            <span className="text-[#64748B]">
              {plotingPrefill.dudi} ({plotingPrefill.tanggalAwal} s/d {plotingPrefill.tanggalAkhir} ·{' '}
              {selectedSiswaIds.length} peserta)
            </span>
          </div>
          {onClearPlotingPrefill && (
            <button
              type="button"
              onClick={onClearPlotingPrefill}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#6D28D9] bg-[#FFFFFF] hover:bg-[#EDE9FE] border border-[#DDD6FE] rounded-xl cursor-pointer whitespace-nowrap transition-colors"
            >
              <X className="w-3.5 h-3.5" />
              Tutup Info
            </button>
          )}
        </div>
      )}

      {/* Edit Mode Banner */}
      {editingSurat && (
        <div className="no-print bg-[#FEF9C3]/85 border border-[#FEF08A] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 soft-shadow">
          <div className="flex items-center gap-2.5 text-xs text-[#A16207]">
            <Edit3 className="w-4 h-4 text-[#A16207] shrink-0" />
            <div>
              <span className="font-semibold">
                Sedang Mengedit Arsip Surat:{' '}
                <span className="font-mono-tabular">
                  {(() => {
                    const st = inferSuratStage(editingSurat);
                    if (st === 'penarikan') {
                      return editingSurat.nomor_surat_penarikan || '-';
                    }
                    if (st === 'permohonan') {
                      return (
                        editingSurat.nomor_surat_permohonan ||
                        editingSurat.nomor_surat_pengantar ||
                        '-'
                      );
                    }
                    return (
                      editingSurat.nomor_surat_pengantar ||
                      editingSurat.nomor_surat_permohonan ||
                      '-'
                    );
                  })()}
                </span>
              </span>
              <span className="mx-1.5 text-[#CA8A04]">·</span>
              <span>
                #{editingSurat.no} — {editingSurat.dudi}
                {inferSuratStage(editingSurat) === 'penarikan'
                  ? ' (Surat Penarikan)'
                  : ` (${editingSurat.gel_pkl})`}
              </span>
              <span className="hidden sm:inline text-[#A16207]/85 ml-2">
                — Ubah data lalu klik &ldquo;Simpan Perubahan&rdquo;.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancelEdit}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#A16207] bg-[#FFFFFF] hover:bg-[#FEF08A]/50 border border-[#FEF08A] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            <X className="w-3.5 h-3.5" />
            Batal Edit
          </button>
        </div>
      )}

      {/* Top Action Strip */}
      <section className="no-print bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 soft-shadow">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#F8FBFF] rounded-xl border border-[#E2EBF8]">
            <button
              type="button"
              onClick={() => setPreviewMode('draft')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                previewMode === 'draft'
                  ? 'bg-[#FFFFFF] text-[#1E293B] shadow-xs border border-[#E2EBF8]'
                  : 'text-[#64748B] hover:text-[#1E293B]'
              }`}
            >
              {jenisSurat === 'penarikan'
                ? 'Pratinjau Input Saat Ini (1 Halaman)'
                : `Pratinjau Input Saat Ini (${selectedSiswaIds.length} Siswa)`}
            </button>
            {jenisSurat !== 'penarikan' && (
              <button
                type="button"
                onClick={() => setPreviewMode('merged')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  previewMode === 'merged'
                    ? 'bg-[#FFFFFF] text-[#1E293B] shadow-xs border border-[#E2EBF8]'
                    : 'text-[#64748B] hover:text-[#1E293B]'
                }`}
              >
                Semua Gelombang Tersimpan ({dudiInput || 'DUDI'})
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#F8FBFF] rounded-xl border border-[#E2EBF8]">
            <button
              type="button"
              onClick={() => {
                setLayoutView('split');
                setZoom(62);
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                layoutView === 'split'
                  ? 'bg-[#FFFFFF] text-[#1E293B] shadow-xs border border-[#E2EBF8]'
                  : 'text-[#64748B] hover:text-[#1E293B]'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              Split Form + Preview
            </button>
            <button
              type="button"
              onClick={() => {
                setLayoutView('full_preview');
                setZoom(85);
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                layoutView === 'full_preview'
                  ? 'bg-[#FFFFFF] text-[#1E293B] shadow-xs border border-[#E2EBF8]'
                  : 'text-[#64748B] hover:text-[#1E293B]'
              }`}
            >
              <Maximize2 className="w-3.5 h-3.5" />
              Fokus Pratinjau
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleSaveToDatabase(false)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#15803D] bg-[#DCFCE7] hover:bg-[#BBF7D0] border border-[#BBF7D0] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            {editingSurat ? 'Simpan Perubahan' : 'Simpan ke Database'}
          </button>

          {editingSurat && (
            <button
              type="button"
              onClick={() => handleSaveToDatabase(true)}
              title="Simpan hasil edit sebagai arsip revisi baru tanpa menimpa dokumen sebelumnya"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#6D28D9] bg-[#EDE9FE] hover:bg-[#DDD6FE] border border-[#DDD6FE] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5" />
              Simpan Revisi Baru
            </button>
          )}

          <button
            type="button"
            onClick={() => handleNativeVectorPrint(false)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#6C63FF] to-[#7B74FF] hover:from-[#5A52E8] hover:to-[#6C63FF] rounded-xl transition-all whitespace-nowrap cursor-pointer soft-cta-shadow"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak (Print)
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={isExportingPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#1E293B] bg-[#F8FBFF] hover:bg-[#EEF4FC] border border-[#E2EBF8] disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            {isExportingPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileDown className="w-3.5 h-3.5" />
            )}
            {isExportingPdf ? 'Membuat PDF...' : 'Download PDF'}
          </button>

          <button
            type="button"
            onClick={() => handleNativeVectorPrint(true)}
            title="Buka dialog cetak browser (Save as PDF) untuk menghasilkan PDF vektor asli dengan teks tajam"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#6D28D9] bg-[#EDE9FE] hover:bg-[#DDD6FE] border border-[#DDD6FE] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Simpan PDF (Mode Cetak Vektor Asli)
          </button>
        </div>
      </section>

      {/* Main Split Grid */}
      <div
        className={`grid grid-cols-1 gap-5 ${
          layoutView === 'split' ? 'xl:grid-cols-12 items-start' : ''
        }`}
      >
        {/* LEFT COLUMN: FORMULIR INPUT TERPADU */}
        {layoutView === 'split' && (
          <div className="no-print xl:col-span-5 space-y-4">
            {/* Section A: Informasi Surat & Tempat/Tanggal */}
            <section className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl p-4 space-y-4 soft-shadow">
              <div className="pb-2.5 border-b border-[#E4ECF7] flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#1E293B]">
                    1. Detail Surat &amp; Tanggal Otomatis
                  </h2>
                  <p className="text-[11px] text-[#64748B]">
                    {jenisSurat === 'penarikan'
                      ? 'Format 1 halaman resmi tanpa lampiran siswa — siap cetak & PDF'
                      : 'Otomatis tersinkronisasi ke Surat Pengantar dan Halaman Lampiran'}
                  </p>
                </div>
                <select
                  value={jenisSurat}
                  onChange={(e) => handleChangeJenisSurat(e.target.value as JenisSurat)}
                  className="px-2.5 py-1.5 text-xs font-medium bg-[#F8FBFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                >
                  <option value="pengantar">Surat Pengantar PKL</option>
                  <option value="permohonan">Surat Permohonan Izin</option>
                  <option value="penarikan">Surat Penarikan</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-4">
                  <label className="block text-xs font-medium text-[#1E293B] mb-1">
                    Tempat Surat
                  </label>
                  <input
                    type="text"
                    value={tempatSurat}
                    onChange={(e) => setTempatSurat(e.target.value)}
                    placeholder="Madiun"
                    className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                  />
                </div>

                <div className="sm:col-span-8">
                  <IndoDateInput
                    label="Tanggal Surat (Kalender / Edit Manual)"
                    value={tanggalSuratIndo}
                    onChange={setTanggalSuratIndo}
                    placeholder="30 November 2026"
                  />
                </div>

                <div className="sm:col-span-12">
                  <label className="block text-xs font-medium text-[#1E293B] mb-1">
                    Nomor Surat
                  </label>
                  <input
                    type="text"
                    value={nomorSurat}
                    onChange={(e) => setNomorSurat(e.target.value)}
                    placeholder={
                      jenisSurat === 'penarikan'
                        ? '400.14.5.3/001/101.6.16.9/2026'
                        : '400.14.5/.../101.6.16.9/2026'
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                  />
                </div>

                {jenisSurat === 'pengantar' && (
                  <div className="sm:col-span-12 bg-[#EDE9FE]/45 border border-[#DDD6FE] rounded-2xl p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="block text-xs font-semibold text-[#1E293B]">
                          Narasi / Dasar Surat Pengantar (Dapat Diedit Manual)
                        </label>
                        {effectiveDefaultNarasi.trim() && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold bg-[#DCFCE7] text-[#15803D] border border-[#BBF7D0] rounded-md">
                            <BookmarkCheck className="w-3 h-3" />
                            Bawaan Kustom Aktif
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleApplyNarasiPreset('surat_balasan')}
                        className="px-2.5 py-1 text-[11px] font-semibold text-[#6D28D9] bg-[#FFFFFF] hover:bg-[#EDE9FE] border border-[#DDD6FE] rounded-lg cursor-pointer transition-colors"
                      >
                        Dasar Surat Balasan
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApplyNarasiPreset('balasan_email')}
                        className="px-2.5 py-1 text-[11px] font-semibold text-[#0369A1] bg-[#FFFFFF] hover:bg-[#E0F2FE] border border-[#BAE6FD] rounded-lg cursor-pointer transition-colors"
                      >
                        Dasar Balasan Email
                      </button>
                      <button
                        type="button"
                        onClick={handleResetToSystemPengantar}
                        title="Hapus narasi bawaan kustom dan kembalikan ke teks standar bawaan aplikasi"
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#64748B] bg-[#FFFFFF] hover:bg-[#F8FBFF] border border-[#E2EBF8] rounded-lg cursor-pointer transition-colors"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Kembalikan ke Standar Sistem
                      </button>
                    </div>

                    <textarea
                      rows={4}
                      value={narasiPengantar}
                      onChange={(e) => {
                        setNarasiEditedByUser(true);
                        setNarasiPengantar(e.target.value);
                      }}
                      placeholder="Tuliskan narasi / dasar surat balasan atau konfirmasi email DUDI..."
                      className="w-full px-3 py-2 text-xs leading-relaxed bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={handleSaveAsDefaultPengantar}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-[#15803D] bg-[#DCFCE7] hover:bg-[#BBF7D0] border border-[#BBF7D0] rounded-xl shadow-2xs cursor-pointer transition-colors"
                      >
                        <BookmarkCheck className="w-3.5 h-3.5" />
                        Simpan sebagai Narasi Bawaan (Default)
                      </button>
                      <p className="text-[10.5px] text-[#64748B] flex-1 min-w-[200px]">
                        Gunakan placeholder <code className="px-1 py-0.5 bg-[#FFFFFF] border border-[#E2EBF8] rounded text-[10px]">[Nama DUDI]</code> agar nama DUDI otomatis menyesuaikan saat berganti tujuan.
                      </p>
                    </div>
                  </div>
                )}

                {jenisSurat === 'penarikan' && (
                  <div className="sm:col-span-12 bg-[#DCFCE7]/55 border border-[#BBF7D0] rounded-2xl p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="block text-xs font-semibold text-[#1E293B]">
                        Narasi Surat Penarikan (Dapat Diedit Manual)
                      </label>
                      <button
                        type="button"
                        onClick={handleResetPenarikanNarasi}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#15803D] bg-[#FFFFFF] hover:bg-[#DCFCE7] border border-[#BBF7D0] rounded-lg cursor-pointer transition-colors"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Reset Teks Standar
                      </button>
                    </div>
                    <textarea
                      rows={7}
                      value={narasiPenarikan}
                      onChange={(e) => setNarasiPenarikan(e.target.value)}
                      placeholder="Isi narasi resmi Surat Penarikan Peserta PKL (pisahkan paragraf dengan baris kosong)..."
                      className="w-full px-3 py-2 text-xs leading-relaxed bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                    />
                    <p className="text-[10.5px] text-[#64748B]">
                      Nama DUDI, Alamat, dan Kota otomatis disinkronkan ke paragraf narasi. Anda
                      bebas mengedit kalimat secara langsung — pisahkan antar paragraf dengan
                      tombol Enter 2x.
                    </p>
                  </div>
                )}
              </div>
            </section>

            {/* Section B: DUDI, Tujuan & Pelaksanaan */}
            <section className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl p-4 space-y-3.5 soft-shadow">
              <div className="pb-2.5 border-b border-[#E4ECF7]">
                <h2 className="text-sm font-semibold text-[#1E293B]">
                  {jenisSurat === 'penarikan'
                    ? '2. Tujuan Industri / DUDI & Alamat'
                    : '2. Tujuan DUDI, Program Keahlian & Gelombang'}
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                {/* DUDI Autocomplete (1-Click Auto-Load Master + Ploting PKL) */}
                <div className="sm:col-span-8 relative">
                  <label className="block text-xs font-medium text-[#1E293B] mb-1">
                    Nama DUDI (Klik untuk Muat Profil &amp; Siswa Terploting)
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={dudiInput}
                      onFocus={() => {
                        setDudiFilterActive(false);
                        setShowDudiDropdown(true);
                      }}
                      onBlur={handleDudiInputBlur}
                      onChange={(e) => handleDudiInputChange(e.target.value)}
                      placeholder="Pilih atau cari nama DUDI..."
                      className="w-full pl-3 pr-14 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                    />
                    <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                      {dudiInput && (
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleClearDudiInput();
                          }}
                          title="Kosongkan nama DUDI"
                          className="p-1 text-[#64748B] hover:text-[#1E293B] rounded cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setDudiFilterActive(false);
                          setShowDudiDropdown((prev) => !prev);
                        }}
                        title="Tampilkan daftar semua DUDI"
                        className="p-1 text-[#64748B] hover:text-[#1E293B] rounded cursor-pointer"
                      >
                        <ChevronDown className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  {showDudiDropdown && (
                    <div className="absolute z-30 left-0 right-0 mt-1 max-h-60 overflow-y-auto bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl shadow-lg divide-y divide-[#E4ECF7]">
                      {filteredDudiOptions.length === 0 ? (
                        <div className="px-3 py-3 text-xs text-[#64748B] text-center">
                          Tidak ada DUDI yang cocok di Master Database.
                        </div>
                      ) : (
                        filteredDudiOptions.map((d) => {
                          const summary = plotingSummaryByDudiKey.get(
                            canonicalizeDudiName(d.nama_dudi)
                          );
                          const isCurrent =
                            canonicalizeDudiName(d.nama_dudi) === canonicalizeDudiName(dudiInput);
                          return (
                            <button
                              key={d.id}
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                handlePickDudi(d);
                              }}
                              className={`w-full text-left px-3 py-2 transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                                isCurrent ? 'bg-[#EDE9FE]/60' : 'hover:bg-[#F4F8FE]'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-semibold text-[#1E293B] flex items-center gap-1.5 truncate">
                                  {isCurrent && (
                                    <Check className="w-3.5 h-3.5 text-[#6C63FF] shrink-0" />
                                  )}
                                  <span className="truncate">{d.nama_dudi}</span>
                                </div>
                                <div className="text-[11px] text-[#64748B] truncate">
                                  {d.kota_dudi} · {d.cq_jabatan}
                                </div>
                              </div>
                              {summary && summary.studentKeys.size > 0 && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold bg-[#DCFCE7] text-[#15803D] border border-[#BBF7D0] rounded-md shrink-0">
                                  <Users className="w-2.5 h-2.5" />
                                  {summary.studentKeys.size} Siswa
                                  {summary.waveKeys.size > 1
                                    ? ` · ${summary.waveKeys.size} Gel`
                                    : ''}
                                </span>
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>

                <div className="sm:col-span-4">
                  <label className="block text-xs font-medium text-[#1E293B] mb-1">
                    KOTA DUDI
                  </label>
                  <input
                    type="text"
                    value={kotaDudi}
                    onChange={(e) => setKotaDudi(e.target.value.toUpperCase())}
                    placeholder="KARANGANYAR"
                    className="w-full px-3 py-2 text-sm bg-[#F8FBFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl uppercase focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                  />
                </div>

                {/* CQ Jabatan Dropdown + Editable */}
                <div className="sm:col-span-12">
                  <label className="block text-xs font-medium text-[#1E293B] mb-1">
                    CQ / Jabatan Pimpinan
                  </label>
                  <CqCombobox
                    value={cqJabatan}
                    onChange={setCqJabatan}
                    cqList={cqList}
                    placeholder={
                      jenisSurat === 'penarikan' ? 'Pimpinan' : 'Pilih atau ketik CQ / Jabatan...'
                    }
                  />
                </div>

                {jenisSurat === 'penarikan' && (
                  <div className="sm:col-span-12">
                    <label className="block text-xs font-medium text-[#1E293B] mb-1">
                      Alamat / Kecamatan / Lokasi Singkat DUDI (Opsional)
                    </label>
                    <input
                      type="text"
                      value={alamatDudi}
                      onChange={(e) => setAlamatDudi(e.target.value)}
                      placeholder="Contoh: Kertosari atau Jl. Raya Ngawi No. 12"
                      className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                    />
                    <p className="text-[11px] text-[#64748B] mt-1">
                      Tampil di baris tujuan &amp; narasi: e.g.{' '}
                      <span className="font-medium text-[#1E293B]">
                        {buildPenarikanDudiLocation(dudiInput, alamatDudi, kotaDudi) ||
                          '[Nama DUDI, Alamat/Kota]'}
                      </span>
                    </p>
                  </div>
                )}

                {jenisSurat !== 'penarikan' && (
                  <>
                    {/* Program Keahlian Auto-Detected Multi-Jurusan + Editable */}
                    <div className="sm:col-span-12">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label className="block text-xs font-medium text-[#1E293B]">
                          Program Keahlian (Otomatis dari Siswa Terpilih / Edit Manual)
                        </label>
                        <button
                          type="button"
                          onClick={handleResetAutoJurusan}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6C63FF] hover:text-[#5A52E8] cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Deteksi Otomatis ({detectedJurusansFromStudents.length})
                        </button>
                      </div>
                      <div className="mb-2">
                        <ProgramKeahlianCombobox
                          value={programKeahlian}
                          onChange={setProgramKeahlian}
                          programKeahlianList={programKeahlianList}
                          extraOptions={programKeahlianExtraOptions}
                          placeholder="Pilih atau ketik Program Keahlian (otomatis terdeteksi dari siswa)..."
                        />
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {OFFICIAL_JURUSAN_OPTIONS.map((jur) => {
                          const active = checkedJurusans.includes(jur);
                          return (
                            <label
                              key={jur}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] rounded-xl border cursor-pointer transition-colors select-none ${
                                active
                                  ? 'bg-[#EDE9FE] text-[#6D28D9] border-[#DDD6FE] font-semibold'
                                  : 'bg-[#F8FBFF] text-[#64748B] border-[#E2EBF8] hover:bg-[#EEF4FC]'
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

                    <div className="sm:col-span-5">
                      <label className="block text-xs font-medium text-[#1E293B] mb-1">
                        Gelombang PKL (Otomatis)
                      </label>
                      <GelombangInput
                        value={gelPkl}
                        onChange={(val) => {
                          setGelManualOverride(true);
                          setGelPkl(val);
                        }}
                        autoValue={autoGelPkl}
                        isManualOverride={gelManualOverride}
                        onResetToAuto={() => {
                          setGelManualOverride(false);
                          setGelPkl(autoGelPkl);
                        }}
                        options={GELOMBANG_OPTIONS}
                      />
                    </div>

                    <div className="sm:col-span-7">
                      <label className="block text-xs font-medium text-[#1E293B] mb-1">
                        Periode PKL
                      </label>
                      <select
                        value={periodePkl}
                        onChange={(e) => setPeriodePkl(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                      >
                        {!PERIODE_PKL_OPTIONS.includes(
                          periodePkl as (typeof PERIODE_PKL_OPTIONS)[number]
                        ) &&
                          periodePkl && (
                            <option value={periodePkl}>{periodePkl}</option>
                          )}
                        {PERIODE_PKL_OPTIONS.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-6">
                      <IndoDateInput
                        label="Tanggal Awal PKL"
                        value={tanggalAwal}
                        onChange={(val) => handlePklDateChange('awal', val)}
                      />
                    </div>

                    <div className="sm:col-span-6">
                      <IndoDateInput
                        label="Tanggal Akhir PKL"
                        value={tanggalAkhir}
                        onChange={(val) => handlePklDateChange('akhir', val)}
                      />
                    </div>
                  </>
                )}
              </div>
            </section>

            {/* Section C: 3. Pilih Multi-Gelombang (100% Sinkron Ploting & Timetable PKL) */}
            {jenisSurat !== 'penarikan' && (
              <section className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl overflow-hidden soft-shadow">
              <div className="p-4 border-b border-[#E4ECF7] space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-[#1E293B]">
                      3. Pilih Multi-Gelombang ({selectedWaveKeys.length} Gelombang Terpilih)
                    </h2>
                    <p className="text-[11px] text-[#64748B]">
                      Tersinkron langsung dari <strong>Ploting &amp; Timetable PKL</strong>{' '}
                      berdasarkan Nama DUDI terpilih
                    </p>
                  </div>

                  {availablePlotingWaves.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleSelectAllWaves}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-[#6D28D9] bg-[#EDE9FE] hover:bg-[#DDD6FE] rounded-xl border border-[#DDD6FE] cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <CheckSquare className="w-3.5 h-3.5" />
                        Pilih Semua Gelombang
                      </button>
                      <button
                        type="button"
                        onClick={handleResetWaveSelection}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#64748B] bg-[#F8FBFF] hover:bg-[#EEF4FC] rounded-xl border border-[#E2EBF8] cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Reset Pilihan
                      </button>
                    </div>
                  )}
                </div>

                {!canonicalizeDudiName(dudiInput) ? (
                  <div className="bg-[#F8FBFF] border border-[#E2EBF8] rounded-xl px-3 py-4 text-center text-xs text-[#64748B]">
                    Pilih <strong>Nama DUDI</strong> pada Bagian 2 terlebih dahulu untuk memuat
                    daftar gelombang dari Ploting &amp; Timetable PKL.
                  </div>
                ) : availablePlotingWaves.length > 0 ? (
                  <div className="space-y-2.5">
                    <div className="space-y-2">
                      {availablePlotingWaves.map((w) => {
                        const isChecked = selectedWaveKeys.includes(w.key);
                        const previewNames =
                          w.studentNames.length <= 3
                            ? w.studentNames.join(', ')
                            : `${w.studentNames.slice(0, 3).join(', ')} (+${
                                w.studentNames.length - 3
                              } siswa lainnya)`;
                        return (
                          <label
                            key={w.key}
                            className={`flex items-start gap-3 px-3 py-2.5 rounded-xl border cursor-pointer transition-colors select-none ${
                              isChecked
                                ? 'bg-[#EDE9FE]/70 border-[#6C63FF] text-[#1E293B] shadow-2xs'
                                : 'bg-[#FFFFFF] border-[#E2EBF8] text-[#64748B] hover:bg-[#F4F8FE]'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => handleToggleWaveSelection(w.key)}
                              className="sr-only"
                            />
                            {isChecked ? (
                              <CheckSquare className="w-4 h-4 text-[#6C63FF] shrink-0 mt-0.5" />
                            ) : (
                              <Square className="w-4 h-4 text-[#94A3B8] shrink-0 mt-0.5" />
                            )}
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="text-xs font-semibold text-[#1E293B] leading-snug">
                                <span>{w.gelPkl}</span>
                                <span className="mx-1.5 text-[#94A3B8]">•</span>
                                <span className="font-medium text-[#64748B]">
                                  {w.tanggalAwal} – {w.tanggalAkhir}
                                </span>
                                <span className="ml-1.5 font-normal text-[#64748B]">
                                  ({w.siswaIds.length} Siswa
                                  {w.programKeahlian ? ` • ${w.programKeahlian}` : ''})
                                </span>
                              </div>
                              {previewNames && (
                                <div className="text-[11px] text-[#64748B] truncate">
                                  Peserta: {previewNames}
                                </div>
                              )}
                            </div>
                          </label>
                        );
                      })}
                    </div>

                    <div className="bg-[#F8FBFF] border border-[#E2EBF8] rounded-xl px-3 py-2 text-[11px] text-[#64748B] flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {selectedWaveKeys.length === 0 ? (
                          <span className="text-[#A16207] font-medium">
                            Belum ada gelombang dipilih — centang minimal 1 gelombang atau klik
                            &ldquo;Pilih Semua Gelombang&rdquo;.
                          </span>
                        ) : (
                          <>
                            <strong className="text-[#1E293B]">{selectedWaveKeys.length} Gelombang</strong> •{' '}
                            <strong className="text-[#1E293B]">{previewTotalPeserta} Siswa</strong> otomatis masuk ke Tabel
                            Rincian Surat &amp; Lampiran PDF.
                          </>
                        )}
                      </span>
                      {onGoToPloting && (
                        <button
                          type="button"
                          onClick={onGoToPloting}
                          className="text-[11px] font-medium text-[#6C63FF] hover:text-[#5A52E8] underline cursor-pointer"
                        >
                          Kelola di Ploting PKL
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="bg-[#FEF9C3]/80 border border-[#FEF08A] rounded-xl p-3 space-y-2.5">
                      <div className="text-xs font-semibold text-[#A16207] flex items-start gap-2">
                        <Building2 className="w-4 h-4 text-[#A16207] shrink-0 mt-0.5" />
                        <span>
                          Belum ada data ploting gelombang untuk DUDI ini di menu Ploting &amp;
                          Timetable PKL
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {onGoToPloting && (
                          <button
                            type="button"
                            onClick={onGoToPloting}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-white bg-gradient-to-r from-[#6C63FF] to-[#7B74FF] hover:from-[#5A52E8] hover:to-[#6C63FF] rounded-xl transition-all cursor-pointer whitespace-nowrap soft-cta-shadow"
                          >
                            <Layers className="w-3.5 h-3.5" />
                            Tambah Ploting di Ploting &amp; Timetable PKL
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowManualSiswaFallback((prev) => !prev)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-[#1E293B] bg-[#FFFFFF] hover:bg-[#F4F8FE] border border-[#E2EBF8] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Users className="w-3.5 h-3.5" />
                          {showManualSiswaFallback
                            ? 'Tutup Pilihan Siswa Manual'
                            : `Pilih Siswa Manual Opsional (${selectedSiswaIds.length})`}
                        </button>
                        {jenisSurat === 'pengantar' && (
                          <button
                            type="button"
                            onClick={handleResyncFromPermohonan}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-[#6D28D9] bg-[#EDE9FE] hover:bg-[#DDD6FE] border border-[#DDD6FE] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <RefreshCw className="w-3 h-3" />
                            Tarik dari Surat Permohonan
                          </button>
                        )}
                      </div>
                    </div>

                    {showManualSiswaFallback && (
                      <div className="border border-[#E2EBF8] rounded-xl overflow-hidden">
                        <div className="p-3 bg-[#F8FBFF] border-b border-[#E4ECF7] space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#1E293B]">
                              Pilih Siswa Manual ({selectedSiswaIds.length} Terpilih)
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setShowOnlySelectedSiswa((prev) => !prev)}
                                className={`px-2 py-1 text-[11px] font-medium rounded-lg border cursor-pointer transition-colors ${
                                  showOnlySelectedSiswa
                                    ? 'bg-[#6C63FF] text-white border-[#6C63FF]'
                                    : 'bg-[#FFFFFF] text-[#64748B] border-[#E2EBF8]'
                                }`}
                              >
                                Terpilih ({selectedSiswaIds.length})
                              </button>
                              <button
                                type="button"
                                onClick={selectAllFiltered}
                                className="px-2 py-1 text-[11px] font-medium text-[#6D28D9] bg-[#EDE9FE] rounded-lg border border-[#DDD6FE] cursor-pointer"
                              >
                                Pilih Semua
                              </button>
                              <button
                                type="button"
                                onClick={clearFilteredSelection}
                                className="px-2 py-1 text-[11px] font-medium text-[#64748B] bg-[#FFFFFF] rounded-lg border border-[#E2EBF8] cursor-pointer"
                              >
                                Kosongkan
                              </button>
                            </div>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <select
                              value={filterJurusan}
                              onChange={(e) => {
                                setFilterJurusan(e.target.value);
                                setFilterRombel('SEMUA');
                              }}
                              className="px-2 py-1.5 text-xs bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                            >
                              <option value="SEMUA">Semua Jurusan</option>
                              {jurusanOptions.map((j) => (
                                <option key={j} value={j}>
                                  {j}
                                </option>
                              ))}
                            </select>
                            <select
                              value={filterRombel}
                              onChange={(e) => setFilterRombel(e.target.value)}
                              className="px-2 py-1.5 text-xs bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                            >
                              <option value="SEMUA">Semua Rombel</option>
                              {rombelOptions.map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </select>
                            <div className="relative">
                              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
                              <input
                                type="text"
                                value={siswaSearch}
                                onChange={(e) => setSiswaSearch(e.target.value)}
                                placeholder="Cari Nama / NIPD..."
                                className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                              />
                            </div>
                          </div>
                        </div>
                        <div className="max-h-64 overflow-y-auto divide-y divide-[#E4ECF7]">
                          {filteredSiswa.length === 0 ? (
                            <div className="py-6 text-center text-xs text-[#64748B]">
                              Tidak ada siswa yang sesuai filter.
                            </div>
                          ) : (
                            filteredSiswa.map((s) => {
                              const checked = selectedSiswaIds.includes(s.id);
                              const conflicts = studentConflictMap.get(s.id);
                              return (
                                <label
                                  key={s.id}
                                  className={`flex items-center gap-3 px-3 py-2 cursor-pointer transition-colors ${
                                    checked ? 'bg-[#EDE9FE]/55' : 'hover:bg-[#F4F8FE]'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleSiswa(s.id)}
                                    className="sr-only"
                                  />
                                  {checked ? (
                                    <CheckSquare className="w-4 h-4 text-[#6C63FF] shrink-0" />
                                  ) : (
                                    <Square className="w-4 h-4 text-[#94A3B8] shrink-0" />
                                  )}
                                  <div className="min-w-0 flex-1">
                                    <div className="text-xs font-semibold text-[#1E293B] truncate">
                                      {s.nama_siswa}
                                    </div>
                                    <div className="text-[11px] text-[#64748B] font-mono-tabular truncate">
                                      {s.nipd} · {s.jurusan} · {s.rombel}
                                      {conflicts && conflicts.length > 0
                                        ? ` · Bentrok: ${conflicts[0].dudi}`
                                        : ''}
                                    </div>
                                  </div>
                                  <span className="text-[11px] font-mono-tabular text-[#64748B] shrink-0">
                                    {s.jk}
                                  </span>
                                </label>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {selectedConflicts.length > 0 && (
                  <div className="bg-[#FEF9C3] border border-[#FEF08A] rounded-xl px-3 py-2 text-[11px] text-[#A16207] flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-[#A16207] shrink-0 mt-0.5" />
                    <div>
                      <strong>{selectedConflicts.length} jadwal bentrok terdeteksi</strong> pada
                      siswa di gelombang terpilih untuk periode {tanggalAwal} s/d {tanggalAkhir}.
                    </div>
                  </div>
                )}
              </div>
              </section>
            )}
          </div>
        )}

        {/* RIGHT COLUMN: LIVE PREVIEW */}
        <div
          className={
            layoutView === 'split'
              ? 'xl:col-span-7 print:col-span-12 space-y-3'
              : 'col-span-12 space-y-3'
          }
        >
          {/* Preview Controls */}
          <div className="no-print bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 soft-shadow">
            <div className="text-xs font-semibold text-[#1E293B]">
              {jenisSurat === 'penarikan'
                ? 'Live Preview Dokumen (Surat Penarikan — 1 Halaman Resmi)'
                : 'Live Preview Dokumen (Halaman 1 Surat + Halaman 2 Lampiran)'}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={paperSize}
                onChange={(e) => setPaperSize(e.target.value as PaperSize)}
                className="px-2 py-1.5 text-xs bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
              >
                <option value="F4">F4 (215×330 mm)</option>
                <option value="A4">A4 (210×297 mm)</option>
              </select>
              {jenisSurat !== 'penarikan' && (
                <select
                  value={lampiranOrientation}
                  onChange={(e) =>
                    setLampiranOrientation(e.target.value as LampiranOrientation)
                  }
                  className="px-2 py-1.5 text-xs bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                >
                  <option value="landscape">Lampiran Landscape</option>
                  <option value="portrait">Lampiran Portrait</option>
                </select>
              )}
              <select
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="px-2 py-1.5 text-xs bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
              >
                <option value={55}>55%</option>
                <option value={62}>62%</option>
                <option value={75}>75%</option>
                <option value={85}>85%</option>
                <option value={100}>100%</option>
              </select>
              <label
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-xl border cursor-pointer select-none transition-colors ${
                  showStamp
                    ? 'bg-[#EDE9FE] text-[#6D28D9] border-[#DDD6FE]'
                    : 'bg-[#F8FBFF] text-[#64748B] border-[#E2EBF8] hover:bg-[#EEF4FC]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={showStamp}
                  onChange={(e) => setShowStamp(e.target.checked)}
                  className="rounded border-[#E2EBF8] accent-[#6C63FF] cursor-pointer"
                />
                <Stamp className="w-3.5 h-3.5" />
                <span>Tampilkan Stempel Resmi</span>
              </label>
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1E293B] bg-[#F8FBFF] hover:bg-[#EEF4FC] border border-[#E2EBF8] rounded-xl cursor-pointer transition-colors"
              >
                <Settings2 className="w-3.5 h-3.5" />
                Kop &amp; TTD
              </button>
            </div>
          </div>

          <OfficialLetterPreview
            containerRef={previewContainerRef}
            onUpdateLogoOffset={onUpdateLogoOffset}
            jenisSurat={jenisSurat}
            paperSize={paperSize}
            lampiranOrientation={lampiranOrientation}
            zoom={zoom}
            showStamp={showStamp}
            settings={settings}
            tanggalSuratFull={tanggalSuratFull}
            nomorSurat={nomorSurat}
            cqJabatan={cqJabatan}
            namaDudi={dudiInput}
            alamatDudi={alamatDudi}
            kotaDudi={kotaDudi}
            totalPeserta={previewTotalPeserta}
            suratRows={previewSuratRows}
            lampiranGroups={previewLampiranGroups}
            narasiPengantar={jenisSurat === 'pengantar' ? previewNarasiPengantar : undefined}
            narasiPenarikan={jenisSurat === 'penarikan' ? narasiPenarikan : undefined}
          />
        </div>
      </div>

      <ScheduleConflictModal
        isOpen={showConflictModal}
        targetDudi={dudiInput}
        targetStart={tanggalAwal}
        targetEnd={tanggalAkhir}
        conflicts={conflictModalItems}
        onCancel={() => setShowConflictModal(false)}
        onProceed={() => {
          setShowConflictModal(false);
          executeSaveToDatabase();
        }}
      />
    </div>
  );
};
