import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Edit3,
  FileDown,
  FileText,
  Loader2,
  Printer,
  Search,
  Settings2,
  Stamp,
  Trash2,
  X,
} from 'lucide-react';
import {
  JenisSurat,
  LampiranOrientation,
  LampiranRecord,
  PaperSize,
  SchoolSettings,
  SuratRecord,
} from '../types';
import {
  compareIndoAlpha,
  countMatchingLampiran,
  estimatePeriodeFromDates,
  getLampiranForSuratRow,
  inferSuratStage,
  normalizeIndoDateKey,
  normalizeText,
  resolveArchiveViewForDudi,
} from '../utils/formatters';
import {
  buildPdfFilename,
  buildVectorPrintTitle,
  exportOfficialDocumentToPdf,
  triggerNativeVectorPrint,
} from '../utils/pdfExport';
import { ConfirmDialog } from './ConfirmDialog';
import {
  OfficialLetterPreview,
  PreviewLampiranGroup,
  PreviewSuratRow,
} from './OfficialLetterPreview';

interface PrintPreviewTabProps {
  suratList: SuratRecord[];
  lampiranList: LampiranRecord[];
  settings: SchoolSettings;
  initialFocusedTarget?: { surat: SuratRecord; nonce: number } | null;
  onOpenSettings: () => void;
  onUpdateLogoOffset?: (offsetX: number, offsetY: number) => void;
  onEditSurat?: (surat: SuratRecord) => void;
  onDeleteArchives?: (suratIds: string[]) => void;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export const PrintPreviewTab: React.FC<PrintPreviewTabProps> = ({
  suratList,
  lampiranList,
  settings,
  initialFocusedTarget,
  onOpenSettings,
  onUpdateLogoOffset,
  onEditSurat,
  onDeleteArchives,
  onNotify,
}) => {
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const previewToolbarRef = useRef<HTMLElement | null>(null);
  const comboboxRef = useRef<HTMLDivElement | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [checkedArchiveIds, setCheckedArchiveIds] = useState<string[]>([]);
  const [deleteTargets, setDeleteTargets] = useState<SuratRecord[]>([]);
  const [archiveSearch, setArchiveSearch] = useState<string>('');
  const [archiveJenisFilter, setArchiveJenisFilter] = useState<
    'semua' | 'permohonan' | 'pengantar' | 'penarikan'
  >('semua');
  const [focusedSuratId, setFocusedSuratId] = useState<string | null>(null);

  const uniqueDudis = useMemo(() => {
    const map = new Map<
      string,
      { dudi: string; kota_dudi: string; suratCount: number; lampiranCount: number }
    >();
    suratList.forEach((s) => {
      const key = normalizeText(s.dudi);
      if (!key) return;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          dudi: s.dudi,
          kota_dudi: s.kota_dudi,
          suratCount: 1,
          lampiranCount: 0,
        });
      } else {
        existing.suratCount += 1;
        if (!existing.kota_dudi && s.kota_dudi) {
          existing.kota_dudi = s.kota_dudi;
        }
      }
    });
    lampiranList.forEach((l) => {
      const key = normalizeText(l.dudi);
      if (!key) return;
      const existing = map.get(key);
      if (existing) {
        existing.lampiranCount += 1;
      }
    });
    return Array.from(map.values()).sort((a, b) => compareIndoAlpha(a.dudi, b.dudi));
  }, [suratList, lampiranList]);

  const hasAutoSelectedInitialRef = useRef<boolean>(
    uniqueDudis.length > 0 || Boolean(initialFocusedTarget?.surat)
  );
  const lastHandledTargetNonceRef = useRef<number | null>(null);
  const [selectedDudiKey, setSelectedDudiKey] = useState<string>(() => {
    if (initialFocusedTarget?.surat?.dudi) {
      return normalizeText(initialFocusedTarget.surat.dudi);
    }
    const kenindo = uniqueDudis.find((d) => normalizeText(d.dudi).includes('kenindo'));
    return kenindo ? normalizeText(kenindo.dudi) : normalizeText(uniqueDudis[0]?.dudi);
  });
  const [dudiResetReason, setDudiResetReason] = useState<'deleted' | null>(null);
  const [dudiSearchQuery, setDudiSearchQuery] = useState<string>('');
  const [dudiDropdownOpen, setDudiDropdownOpen] = useState<boolean>(false);
  const [highlightedIdx, setHighlightedIdx] = useState<number>(0);

  const [jenisSurat, setJenisSurat] = useState<JenisSurat>(() => {
    if (initialFocusedTarget?.surat) {
      const st = inferSuratStage(initialFocusedTarget.surat);
      return st === 'keduanya' ? 'pengantar' : st;
    }
    return 'pengantar';
  });
  const [paperSize, setPaperSize] = useState<PaperSize>('F4');
  const [lampiranOrientation, setLampiranOrientation] =
    useState<LampiranOrientation>('landscape');
  const [showStampOnPreview, setShowStampOnPreview] = useState<boolean>(() =>
    Boolean(settings.showBuiltInStamp)
  );
  const [zoom, setZoom] = useState<number>(85);

  useEffect(() => {
    setShowStampOnPreview(Boolean(settings.showBuiltInStamp));
  }, [settings.showBuiltInStamp]);

  // Real-time sync with Firestore/local archive changes: auto-select once on first load,
  // and immediately reset selection if the active DUDI's archives are deleted.
  useEffect(() => {
    if (!hasAutoSelectedInitialRef.current && uniqueDudis.length > 0) {
      hasAutoSelectedInitialRef.current = true;
      const kenindo = uniqueDudis.find((d) => normalizeText(d.dudi).includes('kenindo'));
      setSelectedDudiKey(
        kenindo ? normalizeText(kenindo.dudi) : normalizeText(uniqueDudis[0]?.dudi)
      );
      setDudiResetReason(null);
      return;
    }

    if (
      selectedDudiKey &&
      !uniqueDudis.some((d) => normalizeText(d.dudi) === selectedDudiKey)
    ) {
      setSelectedDudiKey('');
      setDudiSearchQuery('');
      setFocusedSuratId(null);
      setDudiDropdownOpen(false);
      setDudiResetReason('deleted');
    }
  }, [uniqueDudis, selectedDudiKey]);

  const activeDudiKey = useMemo(() => {
    if (!selectedDudiKey) return '';
    return uniqueDudis.some((d) => normalizeText(d.dudi) === selectedDudiKey)
      ? selectedDudiKey
      : '';
  }, [uniqueDudis, selectedDudiKey]);

  const filteredDudiOptions = useMemo(() => {
    const q = normalizeText(dudiSearchQuery);
    if (!q) return uniqueDudis;
    return uniqueDudis.filter(
      (d) =>
        normalizeText(d.dudi).includes(q) || normalizeText(d.kota_dudi).includes(q)
    );
  }, [uniqueDudis, dudiSearchQuery]);

  useEffect(() => {
    setHighlightedIdx(0);
  }, [dudiSearchQuery, dudiDropdownOpen]);

  useEffect(() => {
    if (!dudiDropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (comboboxRef.current && !comboboxRef.current.contains(e.target as Node)) {
        setDudiDropdownOpen(false);
        setDudiSearchQuery('');
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [dudiDropdownOpen]);

  const activeFocusedSurat = useMemo(() => {
    if (!focusedSuratId) return null;
    const found = suratList.find((s) => s.id === focusedSuratId);
    if (!found || normalizeText(found.dudi) !== activeDudiKey) return null;
    return found;
  }, [focusedSuratId, suratList, activeDudiKey]);

  const { suratRows: resolvedDudiSuratRows, lampiranRows: resolvedDudiLampiranRows } = useMemo(
    () =>
      resolveArchiveViewForDudi({
        dudiKey: activeDudiKey,
        jenisSurat,
        suratList,
        lampiranList,
      }),
    [activeDudiKey, jenisSurat, suratList, lampiranList]
  );

  const dudiSuratRows = useMemo(() => {
    if (activeFocusedSurat) return [activeFocusedSurat];
    return resolvedDudiSuratRows;
  }, [activeFocusedSurat, resolvedDudiSuratRows]);

  const dudiLampiranRows = useMemo(() => {
    if (activeFocusedSurat) {
      return getLampiranForSuratRow(activeFocusedSurat, lampiranList, jenisSurat);
    }
    return resolvedDudiLampiranRows;
  }, [activeFocusedSurat, lampiranList, jenisSurat, resolvedDudiLampiranRows]);

  const primarySurat = dudiSuratRows[0];
  const dudiInfo = uniqueDudis.find((d) => normalizeText(d.dudi) === activeDudiKey);
  const namaDudi = primarySurat?.dudi || dudiInfo?.dudi || '-';
  const alamatDudi = primarySurat?.alamat_dudi || '';
  const kotaDudi = primarySurat?.kota_dudi || dudiInfo?.kota_dudi || '-';
  const cqJabatan =
    primarySurat?.cq_jabatan || (jenisSurat === 'penarikan' ? 'Pimpinan' : 'HRD Manager');

  const tanggalSurat =
    jenisSurat === 'penarikan'
      ? primarySurat?.tanggal_surat_penarikan || `${settings.tempatSurat}, 10 Desember 2026`
      : jenisSurat === 'permohonan'
        ? primarySurat?.tanggal_surat_permohonan || `${settings.tempatSurat}, 2 Juli 2026`
        : primarySurat?.tanggal_surat_pengantar || `${settings.tempatSurat}, 30 November 2026`;

  const nomorSurat =
    jenisSurat === 'penarikan'
      ? primarySurat?.nomor_surat_penarikan || '400.14.5.3/001/101.6.16.9/2026'
      : jenisSurat === 'permohonan'
        ? primarySurat?.nomor_surat_permohonan || '400.14.5/.../101.6.16.9/2026'
        : primarySurat?.nomor_surat_pengantar || '400.14.5/.../101.6.16.9/2026';

  const previewSuratRows = useMemo<PreviewSuratRow[]>(() => {
    const rows: PreviewSuratRow[] = [];
    dudiSuratRows.forEach((row) => {
      if (Array.isArray(row.rincian_kelompok) && row.rincian_kelompok.length > 0) {
        row.rincian_kelompok.forEach((rk, idx) => {
          const matchedCount = dudiLampiranRows.filter(
            (l) =>
              (!l.surat_id || l.surat_id === row.id) &&
              normalizeText(l.gel_pkl) === normalizeText(rk.gel_pkl) &&
              normalizeIndoDateKey(l.tanggal_awal_pkl) ===
                normalizeIndoDateKey(rk.tanggal_awal_pkl) &&
              normalizeIndoDateKey(l.tanggal_akhir_pkl) ===
                normalizeIndoDateKey(rk.tanggal_akhir_pkl)
          ).length;
          rows.push({
            id: `${row.id}_rk_${rk.id || idx}`,
            jumlah: matchedCount > 0 ? matchedCount : rk.jumlah,
            tanggal_awal_pkl: rk.tanggal_awal_pkl,
            tanggal_akhir_pkl: rk.tanggal_akhir_pkl,
            program_keahlian: rk.program_keahlian || row.program_keahlian,
            gel_pkl: rk.gel_pkl,
          });
        });
        return;
      }

      const matchedCount = countMatchingLampiran(row, dudiLampiranRows, jenisSurat);
      const jumlah = matchedCount > 0 ? matchedCount : row.jumlah_siswa_perkelompok;
      rows.push({
        id: row.id,
        jumlah,
        tanggal_awal_pkl: row.tanggal_awal_pkl,
        tanggal_akhir_pkl: row.tanggal_akhir_pkl,
        program_keahlian: row.program_keahlian,
        gel_pkl: row.gel_pkl,
      });
    });
    return rows;
  }, [dudiSuratRows, dudiLampiranRows, jenisSurat]);

  const totalPesertaDudi = useMemo(() => {
    if (dudiLampiranRows.length > 0) return dudiLampiranRows.length;
    return previewSuratRows.reduce((sum, r) => sum + (Number(r.jumlah) || 0), 0);
  }, [dudiLampiranRows, previewSuratRows]);

  const lampiranGroups = useMemo<PreviewLampiranGroup[]>(() => {
    const groups: PreviewLampiranGroup[] = [];
    const groupMap = new Map<string, PreviewLampiranGroup>();

    dudiSuratRows.forEach((s) => {
      if (Array.isArray(s.rincian_kelompok) && s.rincian_kelompok.length > 0) {
        s.rincian_kelompok.forEach((rk) => {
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

        dudiLampiranRows.forEach((p) => {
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

        return groups.filter((g) => g.participants.length > 0);
      }, [dudiSuratRows, dudiLampiranRows]);

  const savedNarasiPengantar = useMemo(() => {
    if (jenisSurat !== 'pengantar') return undefined;
    return dudiSuratRows.find((s) => Boolean(s.narasi_pembuka?.trim()))?.narasi_pembuka;
  }, [jenisSurat, dudiSuratRows]);

  const savedNarasiPenarikan = useMemo(() => {
    if (jenisSurat !== 'penarikan') return undefined;
    return dudiSuratRows.find((s) => Boolean(s.narasi_pembuka?.trim()))?.narasi_pembuka;
  }, [jenisSurat, dudiSuratRows]);

  const handleDownloadPdf = async () => {
    if (!previewContainerRef.current || !activeDudiKey) return;
    setIsExportingPdf(true);
    try {
      const filename = buildPdfFilename(jenisSurat, namaDudi, tanggalSurat);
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
    if (!activeDudiKey) return;
    const vectorTitle = buildVectorPrintTitle({
      nomorUrut: primarySurat?.no,
      namaDudi,
      jenisSurat,
      tahunPkl: settings.tahunPkl,
      tanggalSuratFull: tanggalSurat,
    });
    if (isVectorSaveMode) {
      onNotify(
        `Dialog cetak dibuka (${paperSize} ${jenisSurat === 'penarikan' ? 'Portrait' : lampiranOrientation === 'landscape' ? 'Landscape' : 'Portrait'}) — pilih "Simpan sebagai PDF / Save as PDF" untuk teks vektor tajam.`,
        'info'
      );
    }
    await triggerNativeVectorPrint({
      containerEl: previewContainerRef.current,
      suggestedTitle: vectorTitle,
      paperSize,
      orientation: jenisSurat === 'penarikan' ? 'portrait' : lampiranOrientation,
    });
  };

  const getArchiveDisplayInfo = (row: SuratRecord) => {
    const stage = inferSuratStage(row);
    const jenisLabel =
      stage === 'penarikan'
        ? 'Surat Penarikan'
        : stage === 'permohonan'
          ? 'Surat Permohonan'
          : stage === 'pengantar'
            ? 'Surat Pengantar'
            : 'Permohonan & Pengantar';
    const nomor =
      stage === 'penarikan'
        ? row.nomor_surat_penarikan || '-'
        : stage === 'permohonan'
          ? row.nomor_surat_permohonan || row.nomor_surat_pengantar || '-'
          : row.nomor_surat_pengantar || row.nomor_surat_permohonan || '-';
    const tanggal =
      stage === 'penarikan'
        ? row.tanggal_surat_penarikan || '-'
        : stage === 'permohonan'
          ? row.tanggal_surat_permohonan || row.tanggal_surat_pengantar || '-'
          : row.tanggal_surat_pengantar || row.tanggal_surat_permohonan || '-';
    const periodeLabel =
      stage === 'penarikan'
        ? 'Penarikan Peserta PKL (1 Halaman)'
        : Array.isArray(row.rincian_kelompok) && row.rincian_kelompok.length > 1
          ? row.rincian_kelompok
              .map((rk) => `${rk.gel_pkl} (${rk.tanggal_awal_pkl} s/d ${rk.tanggal_akhir_pkl})`)
              .join(' · ')
          : `${row.gel_pkl || '-'} · ${row.tanggal_awal_pkl || '-'} s/d ${row.tanggal_akhir_pkl || '-'}`;
    const stageArg = stage === 'keduanya' || stage === 'penarikan' ? undefined : stage;
    const liveCount = stage === 'penarikan' ? 0 : countMatchingLampiran(row, lampiranList, stageArg);
    const pesertaCount =
      stage === 'penarikan' ? 0 : liveCount > 0 ? liveCount : row.jumlah_siswa_perkelompok;
    return { stage, jenisLabel, nomor, tanggal, periodeLabel, pesertaCount };
  };

  const filteredArchiveList = useMemo(() => {
    const q = normalizeText(archiveSearch);
    return [...suratList]
      .sort((a, b) => (a.no || 0) - (b.no || 0))
      .filter((row) => {
        const stage = inferSuratStage(row);
        if (archiveJenisFilter === 'penarikan' && stage !== 'penarikan') {
          return false;
        }
        if (archiveJenisFilter === 'permohonan' && stage !== 'permohonan' && stage !== 'keduanya') {
          return false;
        }
        if (archiveJenisFilter === 'pengantar' && stage !== 'pengantar' && stage !== 'keduanya') {
          return false;
        }
        if (!q) return true;
        return (
          normalizeText(row.dudi).includes(q) ||
          normalizeText(row.alamat_dudi).includes(q) ||
          normalizeText(row.kota_dudi).includes(q) ||
          normalizeText(row.cq_jabatan).includes(q) ||
          normalizeText(row.gel_pkl).includes(q) ||
          normalizeText(row.program_keahlian).includes(q) ||
          normalizeText(row.nomor_surat_permohonan).includes(q) ||
          normalizeText(row.nomor_surat_pengantar).includes(q) ||
          normalizeText(row.nomor_surat_penarikan).includes(q)
        );
      });
  }, [suratList, archiveSearch, archiveJenisFilter]);

  const validCheckedArchiveIds = useMemo(() => {
    const validIds = new Set(suratList.map((s) => s.id));
    return checkedArchiveIds.filter((id) => validIds.has(id));
  }, [checkedArchiveIds, suratList]);

  const toggleArchiveCheck = (id: string) => {
    setCheckedArchiveIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleAllVisibleArchives = () => {
    if (
      filteredArchiveList.length > 0 &&
      filteredArchiveList.every((s) => validCheckedArchiveIds.includes(s.id))
    ) {
      const visibleSet = new Set(filteredArchiveList.map((s) => s.id));
      setCheckedArchiveIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      const merged = new Set([...validCheckedArchiveIds, ...filteredArchiveList.map((s) => s.id)]);
      setCheckedArchiveIds(Array.from(merged));
    }
  };

  const handleSelectDudi = (key: string) => {
    setSelectedDudiKey(key);
    setDudiResetReason(null);
    setFocusedSuratId(null);
    setDudiSearchQuery('');
    setDudiDropdownOpen(false);
    const matchingRows = suratList.filter((s) => normalizeText(s.dudi) === key);
    if (matchingRows.length > 0) {
      const hasCurrentStage = matchingRows.some((s) => {
        const st = inferSuratStage(s);
        return st === jenisSurat || (st === 'keduanya' && jenisSurat !== 'penarikan');
      });
      if (!hasCurrentStage) {
        const fallbackStage = inferSuratStage(matchingRows[0]);
        setJenisSurat(fallbackStage === 'keduanya' ? 'pengantar' : fallbackStage);
      }
    }
  };

  const handleOpenRowPreview = (row: SuratRecord) => {
    const info = getArchiveDisplayInfo(row);
    const targetJenis: JenisSurat =
      info.stage === 'keduanya' ? 'pengantar' : info.stage;
    setSelectedDudiKey(normalizeText(row.dudi));
    setDudiResetReason(null);
    setJenisSurat(targetJenis);
    setFocusedSuratId(row.id);
    setTimeout(() => {
      previewToolbarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
    onNotify(
      `Pratinjau ${info.jenisLabel} (${info.nomor}) untuk ${row.dudi} dibuka — siap Cetak atau Download PDF.`,
      'info'
    );
  };

  useEffect(() => {
    if (!initialFocusedTarget) return;
    if (lastHandledTargetNonceRef.current === initialFocusedTarget.nonce) return;
    lastHandledTargetNonceRef.current = initialFocusedTarget.nonce;
    hasAutoSelectedInitialRef.current = true;
    handleOpenRowPreview(initialFocusedTarget.surat);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFocusedTarget]);

  return (
    <div className="space-y-5">
      {/* Tabel Manajemen Daftar Surat Tersimpan (Hidden when printing) */}
      <section className="no-print bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl overflow-hidden soft-shadow">
        <div className="p-4 border-b border-[#E4ECF7] bg-[#F8FBFF] flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#6C63FF]" />
              <h2 className="text-sm font-semibold text-[#1E293B]">
                Daftar Arsip Surat Tersimpan
              </h2>
              <span className="text-[11px] font-mono-tabular px-2.5 py-0.5 rounded-lg bg-[#EDE9FE] text-[#6D28D9] font-semibold">
                {filteredArchiveList.length} / {suratList.length} surat
              </span>
            </div>
            <p className="text-xs text-[#64748B]">
              Kelola seluruh arsip Surat Permohonan, Surat Pengantar, dan Surat Penarikan yang
              tersimpan di database: Edit ke Input Terpadu, Cetak / PDF, atau Hapus arsip lama.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-64 sm:w-72">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={archiveSearch}
                onChange={(e) => setArchiveSearch(e.target.value)}
                placeholder="Cari Nomor Surat / Nama DUDI..."
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
              />
              {archiveSearch && (
                <button
                  type="button"
                  onClick={() => setArchiveSearch('')}
                  aria-label="Bersihkan pencarian arsip"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#1E293B] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={archiveJenisFilter}
              onChange={(e) =>
                setArchiveJenisFilter(
                  e.target.value as 'semua' | 'permohonan' | 'pengantar' | 'penarikan'
                )
              }
              aria-label="Filter Jenis Surat"
              className="px-2.5 py-1.5 text-xs bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
            >
              <option value="semua">Semua Jenis Surat</option>
              <option value="permohonan">Surat Permohonan</option>
              <option value="pengantar">Surat Pengantar</option>
              <option value="penarikan">Surat Penarikan</option>
            </select>

            {validCheckedArchiveIds.length > 0 && onDeleteArchives && (
              <button
                type="button"
                onClick={() => {
                  const targets = suratList.filter((s) => validCheckedArchiveIds.includes(s.id));
                  if (targets.length > 0) setDeleteTargets(targets);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#BE185D] bg-[#FCE7F3] hover:bg-[#FBCFE8] border border-[#FBCFE8] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Hapus Terpilih ({validCheckedArchiveIds.length})
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-[#EBF2FC] border-b border-[#E2EBF8] text-[#1E293B] font-semibold">
              <tr>
                <th className="py-2.5 px-3 w-10 text-center">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua arsip surat tampil"
                    checked={
                      filteredArchiveList.length > 0 &&
                      filteredArchiveList.every((s) => validCheckedArchiveIds.includes(s.id))
                    }
                    onChange={toggleAllVisibleArchives}
                    className="rounded border-[#E2EBF8] accent-[#6C63FF] cursor-pointer"
                  />
                </th>
                <th className="py-2.5 px-2.5 w-12 text-right">No</th>
                <th className="py-2.5 px-3 min-w-[205px]">Nomor &amp; Tanggal Surat</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Jenis Surat</th>
                <th className="py-2.5 px-3 min-w-[190px]">Nama DUDI / Industri &amp; CQ</th>
                <th className="py-2.5 px-3 min-w-[190px]">Pelaksanaan &amp; Gelombang</th>
                <th className="py-2.5 px-3 min-w-[155px]">Peserta &amp; Jurusan</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Aksi Kelola</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4ECF7]">
              {filteredArchiveList.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[#64748B]">
                    {suratList.length === 0
                      ? 'Belum ada arsip surat yang tersimpan di database.'
                      : 'Tidak ada arsip surat yang sesuai dengan pencarian atau filter.'}
                  </td>
                </tr>
              ) : (
                filteredArchiveList.map((row, idx) => {
                  const info = getArchiveDisplayInfo(row);
                  const isChecked = validCheckedArchiveIds.includes(row.id);
                  const isFocused = activeFocusedSurat?.id === row.id;

                  return (
                    <tr
                      key={row.id}
                      className={`transition-colors ${
                        isFocused
                          ? 'bg-[#EDE9FE]/55'
                          : isChecked
                            ? 'bg-[#FCE7F3]/50'
                            : idx % 2 === 1
                              ? 'bg-[#F8FBFF]/60 hover:bg-[#F4F8FE]'
                              : 'bg-[#FFFFFF] hover:bg-[#F4F8FE]'
                      }`}
                    >
                      <td className="py-2.5 px-3 text-center align-top">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleArchiveCheck(row.id)}
                          aria-label={`Pilih arsip ${info.nomor}`}
                          className="mt-0.5 rounded border-[#E2EBF8] accent-[#6C63FF] cursor-pointer"
                        />
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono-tabular font-medium text-[#64748B] align-top">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3 align-top">
                        <div className="font-mono-tabular font-semibold text-[#1E293B]">
                          {info.nomor}
                        </div>
                        <div className="text-[11px] text-[#64748B] mt-0.5">{info.tanggal}</div>
                      </td>
                      <td className="py-2.5 px-3 align-top whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 text-[10.5px] font-semibold rounded-lg border ${
                            info.stage === 'penarikan'
                              ? 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]'
                              : info.stage === 'permohonan'
                                ? 'bg-[#FEF9C3] text-[#A16207] border-[#FEF08A]'
                                : info.stage === 'pengantar'
                                  ? 'bg-[#EDE9FE] text-[#6D28D9] border-[#DDD6FE]'
                                  : 'bg-[#E0F2FE] text-[#0369A1] border-[#BAE6FD]'
                          }`}
                        >
                          {info.jenisLabel}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 align-top">
                        <div className="font-semibold text-[#1E293B]">{row.dudi}</div>
                        <div className="text-[11px] text-[#64748B] mt-0.5">
                          CQ: {row.cq_jabatan || (info.stage === 'penarikan' ? 'Pimpinan' : 'Pimpinan / HRD')}
                          {row.alamat_dudi ? ` · ${row.alamat_dudi}` : ''}
                          {row.kota_dudi ? ` · ${row.kota_dudi}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-top">
                        {info.stage === 'penarikan' ? (
                          <span className="inline-block px-2 py-0.5 text-[10px] font-semibold bg-[#DCFCE7] text-[#15803D] border border-[#BBF7D0] rounded-md">
                            Penarikan Peserta PKL
                          </span>
                        ) : Array.isArray(row.rincian_kelompok) &&
                          row.rincian_kelompok.length > 1 ? (
                          <div className="space-y-0.5 text-[11px]">
                            {row.rincian_kelompok.map((rk, rkIdx) => (
                              <div key={rk.id || rkIdx} className="font-mono-tabular text-[#1E293B]/85">
                                <span className="font-semibold text-[#6D28D9]">{rk.gel_pkl}:</span>{' '}
                                {rk.tanggal_awal_pkl} s/d {rk.tanggal_akhir_pkl}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div>
                            <span className="inline-block px-1.5 py-0.5 text-[10px] font-semibold bg-[#E0F2FE] text-[#0369A1] border border-[#BAE6FD] rounded-md mr-1.5">
                              {row.gel_pkl || 'Gel 1'}
                            </span>
                            <span className="text-[11px] text-[#1E293B]/85">
                              {row.tanggal_awal_pkl || '-'} s/d {row.tanggal_akhir_pkl || '-'}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 align-top">
                        {info.stage === 'penarikan' ? (
                          <>
                            <div className="font-semibold text-[#15803D]">1 Halaman Resmi</div>
                            <div className="text-[11px] text-[#64748B] mt-0.5">Tanpa Lampiran</div>
                          </>
                        ) : (
                          <>
                            <div className="font-semibold text-[#1E293B] font-mono-tabular">
                              {info.pesertaCount} Siswa
                            </div>
                            <div className="text-[11px] text-[#64748B] mt-0.5">
                              {row.program_keahlian || '-'}
                            </div>
                          </>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right align-top whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {onEditSurat && (
                            <button
                              type="button"
                              onClick={() => onEditSurat(row)}
                              title="Edit arsip surat di Input Terpadu"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#A16207] bg-[#FEF9C3] hover:bg-[#FEF08A] border border-[#FEF08A] rounded-lg transition-colors cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                              Edit
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleOpenRowPreview(row)}
                            title="Buka pratinjau dokumen untuk Cetak / Download PDF"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#6C63FF] hover:bg-[#5A52E8] rounded-lg transition-colors cursor-pointer"
                          >
                            <Printer className="w-3 h-3" />
                            Cetak / PDF
                          </button>
                          {onDeleteArchives && (
                            <button
                              type="button"
                              onClick={() => setDeleteTargets([row])}
                              title="Hapus arsip surat permanen"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#BE185D] bg-[#FCE7F3] hover:bg-[#FBCFE8] border border-[#FBCFE8] rounded-lg transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              Hapus
                            </button>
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

      {/* Toolbar Controls (Hidden when printing — Stacked Clean Card Sections) */}
      <section
        ref={previewToolbarRef}
        className="no-print bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl p-4 sm:p-5 space-y-3.5 soft-shadow"
      >
        {activeFocusedSurat && (
          <div className="px-3.5 py-2.5 bg-[#EDE9FE]/65 border border-[#DDD6FE] rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-[#1E293B]">
            <div>
              <span className="font-semibold text-[#6D28D9]">Menampilkan Pratinjau Arsip Terpilih:</span>{' '}
              <span className="font-mono-tabular font-semibold">{nomorSurat}</span> — {namaDudi} (
              {activeFocusedSurat.gel_pkl})
            </div>
            <button
              type="button"
              onClick={() => setFocusedSuratId(null)}
              className="px-2.5 py-1 text-[11px] font-medium bg-[#FFFFFF] hover:bg-[#F4F8FE] text-[#6D28D9] border border-[#DDD6FE] rounded-lg cursor-pointer"
            >
              Tampilkan Gabungan Semua Arsip DUDI Ini
            </button>
          </div>
        )}

        {/* Section 1: Pilihan DUDI, Gelombang / Arsip & Jenis Surat */}
        <div className="bg-[#F8FBFF]/75 border border-[#E4ECF7] rounded-xl p-3.5 space-y-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
            1. Pilihan DUDI, Gelombang &amp; Jenis Surat
          </div>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div ref={comboboxRef} className="relative md:col-span-6">
              <label className="block text-xs font-medium text-[#1E293B] mb-1">
                Pilih DUDI Tujuan (Cari Cepat)
              </label>
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 pointer-events-none" />
                <input
                  type="text"
                  role="combobox"
                  aria-expanded={dudiDropdownOpen}
                  aria-autocomplete="list"
                  value={
                    dudiDropdownOpen
                      ? dudiSearchQuery
                      : dudiInfo
                        ? `${dudiInfo.dudi} — ${dudiInfo.kota_dudi}`
                        : ''
                  }
                  onFocus={() => {
                    setDudiDropdownOpen(true);
                    setDudiSearchQuery('');
                  }}
                  onChange={(e) => {
                    setDudiSearchQuery(e.target.value);
                    if (!dudiDropdownOpen) setDudiDropdownOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (!dudiDropdownOpen && (e.key === 'ArrowDown' || e.key === 'Enter')) {
                      setDudiDropdownOpen(true);
                      return;
                    }
                    if (!dudiDropdownOpen) return;
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setHighlightedIdx((i) =>
                        Math.min(Math.max(0, filteredDudiOptions.length - 1), i + 1)
                      );
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setHighlightedIdx((i) => Math.max(0, i - 1));
                    } else if (e.key === 'Enter') {
                      e.preventDefault();
                      const picked = filteredDudiOptions[highlightedIdx];
                      if (picked) handleSelectDudi(normalizeText(picked.dudi));
                    } else if (e.key === 'Escape') {
                      setDudiDropdownOpen(false);
                      setDudiSearchQuery('');
                    }
                  }}
                  placeholder={
                    uniqueDudis.length === 0
                      ? 'Belum ada arsip surat tersimpan'
                      : 'Pilih DUDI berarsip (ketik nama/kota)...'
                  }
                  disabled={uniqueDudis.length === 0}
                  className="w-full pl-8 pr-12 py-2 text-sm bg-[#FFFFFF] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF] text-[#1E293B] placeholder:text-[#64748B] disabled:bg-[#F8FBFF] disabled:text-[#64748B]"
                />
                {((dudiDropdownOpen && dudiSearchQuery) ||
                  (!dudiDropdownOpen && activeDudiKey)) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (dudiDropdownOpen && dudiSearchQuery) {
                        setDudiSearchQuery('');
                      } else {
                        setSelectedDudiKey('');
                        setFocusedSuratId(null);
                        setDudiResetReason(null);
                        setDudiSearchQuery('');
                      }
                    }}
                    className="absolute right-7 p-1 text-[#64748B] hover:text-[#1E293B] cursor-pointer"
                    aria-label="Bersihkan pilihan DUDI"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  disabled={uniqueDudis.length === 0}
                  onClick={() => {
                    if (dudiDropdownOpen) {
                      setDudiDropdownOpen(false);
                      setDudiSearchQuery('');
                    } else {
                      setDudiDropdownOpen(true);
                      setDudiSearchQuery('');
                    }
                  }}
                  className="absolute right-1.5 p-1 text-[#64748B] hover:text-[#1E293B] disabled:text-[#E2EBF8] cursor-pointer"
                  aria-label="Buka daftar DUDI"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>

              {dudiDropdownOpen && (
                <div className="absolute left-0 right-0 z-40 mt-1 max-h-64 overflow-y-auto bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl soft-shadow divide-y divide-[#E4ECF7]">
                  {filteredDudiOptions.length === 0 ? (
                    <div className="px-3 py-4 text-xs text-[#64748B] text-center">
                      {uniqueDudis.length === 0
                        ? 'Belum ada arsip surat tersimpan untuk ditampilkan.'
                        : <>Tidak ada DUDI berarsip yang cocok dengan &ldquo;{dudiSearchQuery}&rdquo;.</>}
                    </div>
                  ) : (
                    filteredDudiOptions.map((d, idx) => {
                      const key = normalizeText(d.dudi);
                      const isSelected = key === activeDudiKey;
                      const isHighlighted = idx === highlightedIdx;
                      return (
                        <button
                          key={key}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleSelectDudi(key);
                          }}
                          className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-[#EDE9FE] text-[#6D28D9]'
                              : isHighlighted
                                ? 'bg-[#F4F8FE] text-[#1E293B]'
                                : 'hover:bg-[#F4F8FE] text-[#1E293B]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{d.dudi}</div>
                            <div className="text-[11px] text-[#64748B] truncate">
                              {d.kota_dudi || '-'} · {d.suratCount} surat · {d.lampiranCount} siswa
                            </div>
                          </div>
                          {isSelected && <Check className="w-3.5 h-3.5 text-[#6C63FF] shrink-0" />}
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[#1E293B] mb-1">
                Jenis Surat
              </label>
              <select
                value={jenisSurat}
                onChange={(e) => {
                  setJenisSurat(e.target.value as JenisSurat);
                  setFocusedSuratId(null);
                }}
                className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
              >
                <option value="pengantar">Surat Pengantar PKL</option>
                <option value="permohonan">Surat Permohonan Izin PKL</option>
                <option value="penarikan">Surat Penarikan PKL</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[#1E293B] mb-1">
                Pilihan Gelombang / Arsip
              </label>
              <select
                value={activeFocusedSurat ? activeFocusedSurat.id : ''}
                onChange={(e) => setFocusedSuratId(e.target.value || null)}
                disabled={!activeDudiKey || resolvedDudiSuratRows.length === 0}
                className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF] disabled:bg-[#F8FBFF] disabled:text-[#64748B]"
              >
                <option value="">
                  {resolvedDudiSuratRows.length > 1
                    ? `Gabungan Semua (${resolvedDudiSuratRows.length} Arsip)`
                    : resolvedDudiSuratRows.length === 1
                      ? `${resolvedDudiSuratRows[0].gel_pkl || 'Arsip Aktif'}`
                      : 'Tidak ada arsip'}
                </option>
                {resolvedDudiSuratRows.length > 1 &&
                  resolvedDudiSuratRows.map((s) => (
                    <option key={s.id} value={s.id}>
                      #{s.no} · {s.gel_pkl || '-'} ({s.tanggal_awal_pkl} s/d {s.tanggal_akhir_pkl})
                    </option>
                  ))}
              </select>
            </div>
          </div>
        </div>

        {/* Section 2: Pengaturan Kertas, Orientasi & Tampilan Pratinjau */}
        <div className="bg-[#F8FBFF]/75 border border-[#E4ECF7] rounded-xl p-3.5 space-y-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
            2. Pengaturan Kertas, Orientasi &amp; Pratinjau
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-[#1E293B] mb-1">
                Ukuran Kertas
              </label>
              <select
                value={paperSize}
                onChange={(e) => setPaperSize(e.target.value as PaperSize)}
                className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
              >
                <option value="F4">F4 / Folio (215×330 mm)</option>
                <option value="A4">A4 (210×297 mm)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1E293B] mb-1">
                Orientasi Kertas / Lampiran
              </label>
              {jenisSurat === 'penarikan' ? (
                <div className="w-full px-3 py-2 text-xs font-medium text-[#64748B] bg-[#FFFFFF] border border-[#E2EBF8] rounded-xl">
                  Portrait (Berdiri · 1 Halaman)
                </div>
              ) : (
                <select
                  value={lampiranOrientation}
                  onChange={(e) =>
                    setLampiranOrientation(e.target.value as LampiranOrientation)
                  }
                  className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                >
                  <option value="landscape">Landscape (Tidur / Melebar)</option>
                  <option value="portrait">Portrait (Berdiri)</option>
                </select>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1E293B] mb-1">
                Zoom Pratinjau Layar
              </label>
              <select
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
              >
                <option value={65}>Zoom 65%</option>
                <option value={80}>Zoom 80%</option>
                <option value={85}>Zoom 85%</option>
                <option value={100}>Zoom 100%</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1E293B] mb-1">
                Stempel Dokumen
              </label>
              <label
                className={`w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-xl border transition-colors cursor-pointer select-none whitespace-nowrap ${
                  showStampOnPreview
                    ? 'bg-[#EDE9FE] text-[#6D28D9] border-[#DDD6FE]'
                    : 'bg-[#FFFFFF] text-[#64748B] border-[#E2EBF8] hover:bg-[#EDE9FE]/40'
                }`}
              >
                <input
                  type="checkbox"
                  checked={showStampOnPreview}
                  onChange={(e) => setShowStampOnPreview(e.target.checked)}
                  className="rounded border-[#E2EBF8] accent-[#6C63FF] cursor-pointer"
                />
                <Stamp className="w-3.5 h-3.5 shrink-0" />
                <span>Tampilkan Stempel Resmi</span>
              </label>
            </div>
          </div>
        </div>

        {/* Section 3: Baris Tombol Cetak & Simpan PDF */}
        <div className="pt-1 border-t border-[#E4ECF7] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E293B] bg-[#F8FBFF] hover:bg-[#EEF4FC] border border-[#E2EBF8] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <Settings2 className="w-4 h-4 text-[#6C63FF]" />
              Kop &amp; TTD
            </button>
            <span className="text-[11px] font-medium text-[#64748B] bg-[#F8FBFF] border border-[#E2EBF8] rounded-xl px-2.5 py-1.5">
              Format aktif:{' '}
              <strong className="text-[#1E293B]">
                {paperSize === 'F4' ? 'F4 (215×330)' : 'A4 (210×297)'}
              </strong>{' '}
              ·{' '}
              <strong className="text-[#6D28D9]">
                {jenisSurat === 'penarikan'
                  ? 'Portrait'
                  : lampiranOrientation === 'landscape'
                    ? 'Landscape (Tidur)'
                    : 'Portrait (Berdiri)'}
              </strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => handleNativeVectorPrint(false)}
              disabled={!activeDudiKey}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#6C63FF] to-[#7B74FF] hover:from-[#5A52E8] hover:to-[#6C63FF] disabled:from-[#E2EBF8] disabled:to-[#E2EBF8] disabled:text-[#64748B] rounded-xl transition-all whitespace-nowrap cursor-pointer soft-cta-shadow disabled:shadow-none"
            >
              <Printer className="w-4 h-4" />
              Cetak (Print)
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={!activeDudiKey || isExportingPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#15803D] bg-[#DCFCE7] hover:bg-[#BBF7D0] border border-[#BBF7D0] disabled:bg-[#E2EBF8] disabled:text-[#64748B] disabled:border-[#E2EBF8] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              {isExportingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileDown className="w-4 h-4" />
              )}
              {isExportingPdf ? 'Membuat PDF...' : 'Download PDF'}
            </button>

            <button
              type="button"
              onClick={() => handleNativeVectorPrint(true)}
              disabled={!activeDudiKey}
              title="Buka dialog cetak browser (Save as PDF) untuk menghasilkan PDF vektor asli dengan teks tajam sesuai ukuran F4/A4 & orientasi terpilih"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#6D28D9] bg-[#EDE9FE] hover:bg-[#DDD6FE] border border-[#DDD6FE] disabled:bg-[#E2EBF8] disabled:text-[#64748B] disabled:border-[#E2EBF8] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Simpan PDF (Mode Cetak Vektor Asli)
            </button>
          </div>
        </div>
      </section>

      {!activeDudiKey ? (
        <div className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl p-12 text-center space-y-1.5 soft-shadow">
          <p className="text-sm font-medium text-[#1E293B]">
            {uniqueDudis.length === 0
              ? 'Belum ada arsip surat tersimpan untuk ditampilkan.'
              : dudiResetReason === 'deleted'
                ? 'Pilihan DUDI tujuan direset karena seluruh arsip suratnya telah dihapus.'
                : 'Belum ada DUDI tujuan yang dipilih.'}
          </p>
          <p className="text-xs text-[#64748B]">
            {uniqueDudis.length === 0
              ? 'Buat dan simpan Surat Permohonan atau Surat Pengantar di menu Input Terpadu & Preview untuk menampilkannya di sini.'
              : 'Silakan pilih DUDI yang memiliki arsip surat pada kolom "Pilih DUDI Tujuan (Cari Cepat)" di atas atau klik tombol "Cetak / PDF" pada tabel arsip.'}
          </p>
        </div>
      ) : (
        <OfficialLetterPreview
          containerRef={previewContainerRef}
          onUpdateLogoOffset={onUpdateLogoOffset}
          jenisSurat={jenisSurat}
          paperSize={paperSize}
          lampiranOrientation={lampiranOrientation}
          zoom={zoom}
          showStamp={showStampOnPreview}
          settings={settings}
          tanggalSuratFull={tanggalSurat}
          nomorSurat={nomorSurat}
          cqJabatan={cqJabatan}
          namaDudi={namaDudi}
          alamatDudi={alamatDudi}
          kotaDudi={kotaDudi}
          totalPeserta={totalPesertaDudi}
          suratRows={previewSuratRows}
          lampiranGroups={lampiranGroups}
          narasiPengantar={savedNarasiPengantar}
          narasiPenarikan={savedNarasiPenarikan}
        />
      )}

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
                const info = getArchiveDisplayInfo(target);
                return (
                  <div className="space-y-2.5">
                    <div className="bg-[#F8FBFF] border border-[#E2EBF8] rounded-xl p-2.5 text-xs space-y-1">
                      <div>
                        <span className="text-[#64748B]">Nomor Surat:</span>{' '}
                        <span className="font-mono-tabular font-semibold text-[#1E293B]">
                          {info.nomor}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#64748B]">Jenis Surat:</span>{' '}
                        <span className="font-semibold text-[#1E293B]">{info.jenisLabel}</span>
                      </div>
                      <div>
                        <span className="text-[#64748B]">Nama DUDI:</span>{' '}
                        <span className="font-semibold text-[#1E293B]">{target.dudi}</span>
                      </div>
                      <div>
                        <span className="text-[#64748B]">Gelombang/Periode:</span>{' '}
                        <span className="font-medium text-[#1E293B]">{info.periodeLabel}</span>
                      </div>
                    </div>
                    <p>
                      Apakah Anda yakin ingin menghapus arsip surat{' '}
                      <strong className="text-[#1E293B]">{info.nomor}</strong> untuk{' '}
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
                    const info = getArchiveDisplayInfo(t);
                    return (
                      <li key={t.id} className="text-[#1E293B]/85">
                        <span className="font-semibold text-[#1E293B]">{info.jenisLabel}</span> ·{' '}
                        <span className="font-mono-tabular font-semibold">{info.nomor}</span> —{' '}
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
        onConfirm={() => {
          const ids = deleteTargets.map((t) => t.id);
          onDeleteArchives?.(ids);
          setCheckedArchiveIds((prev) => prev.filter((id) => !ids.includes(id)));
          setDeleteTargets([]);
          onNotify('Arsip surat berhasil dihapus', 'success');
        }}
        onCancel={() => setDeleteTargets([])}
      />
    </div>
  );
};
