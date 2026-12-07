import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  FileDown,
  Loader2,
  Printer,
  Search,
  Settings2,
  Stamp,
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
  normalizeIndoDateKey,
  normalizeText,
  resolveArchiveViewForDudi,
} from '../utils/formatters';
import { buildPdfFilename, exportOfficialDocumentToPdf } from '../utils/pdfExport';
import {
  OfficialLetterPreview,
  PreviewLampiranGroup,
  PreviewSuratRow,
} from './OfficialLetterPreview';

interface PrintPreviewTabProps {
  suratList: SuratRecord[];
  lampiranList: LampiranRecord[];
  settings: SchoolSettings;
  onOpenSettings: () => void;
  onUpdateLogoOffset?: (offsetX: number, offsetY: number) => void;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export const PrintPreviewTab: React.FC<PrintPreviewTabProps> = ({
  suratList,
  lampiranList,
  settings,
  onOpenSettings,
  onUpdateLogoOffset,
  onNotify,
}) => {
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const comboboxRef = useRef<HTMLDivElement | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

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
      }
    });
    lampiranList.forEach((l) => {
      const key = normalizeText(l.dudi);
      if (!key) return;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          dudi: l.dudi,
          kota_dudi: l.kota_dudi,
          suratCount: 0,
          lampiranCount: 1,
        });
      } else {
        existing.lampiranCount += 1;
      }
    });
    return Array.from(map.values()).sort((a, b) => compareIndoAlpha(a.dudi, b.dudi));
  }, [suratList, lampiranList]);

  const [selectedDudiKey, setSelectedDudiKey] = useState<string>(() => {
    const kenindo = uniqueDudis.find((d) => normalizeText(d.dudi).includes('kenindo'));
    return kenindo ? normalizeText(kenindo.dudi) : normalizeText(uniqueDudis[0]?.dudi);
  });
  const [dudiSearchQuery, setDudiSearchQuery] = useState<string>('');
  const [dudiDropdownOpen, setDudiDropdownOpen] = useState<boolean>(false);
  const [highlightedIdx, setHighlightedIdx] = useState<number>(0);

  const [jenisSurat, setJenisSurat] = useState<JenisSurat>('pengantar');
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

  const activeDudiKey = useMemo(() => {
    if (uniqueDudis.some((d) => normalizeText(d.dudi) === selectedDudiKey)) {
      return selectedDudiKey;
    }
    return normalizeText(uniqueDudis[0]?.dudi);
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

  const { suratRows: dudiSuratRows, lampiranRows: dudiLampiranRows } = useMemo(
    () =>
      resolveArchiveViewForDudi({
        dudiKey: activeDudiKey,
        jenisSurat,
        suratList,
        lampiranList,
      }),
    [activeDudiKey, jenisSurat, suratList, lampiranList]
  );

  const primarySurat = dudiSuratRows[0];
  const dudiInfo = uniqueDudis.find((d) => normalizeText(d.dudi) === activeDudiKey);
  const namaDudi = primarySurat?.dudi || dudiInfo?.dudi || '-';
  const kotaDudi = primarySurat?.kota_dudi || dudiInfo?.kota_dudi || '-';
  const cqJabatan = primarySurat?.cq_jabatan || 'HRD Manager';

  const tanggalSurat =
    jenisSurat === 'permohonan'
      ? primarySurat?.tanggal_surat_permohonan || `${settings.tempatSurat}, 2 Juli 2026`
      : primarySurat?.tanggal_surat_pengantar || `${settings.tempatSurat}, 30 November 2026`;

  const nomorSurat =
    jenisSurat === 'permohonan'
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
          periode_pkl: s.periode_pkl,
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
          periode_pkl: p.periode_pkl,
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

  const isUnifiedPengantar = useMemo(() => {
    if (jenisSurat !== 'pengantar' || lampiranGroups.length <= 1) return false;
    const hasCombinedRincian = dudiSuratRows.some(
      (s) => Array.isArray(s.rincian_kelompok) && s.rincian_kelompok.length > 1
    );
    const uniqueNomorCount = new Set(
      dudiSuratRows.map((s) => (s.nomor_surat_pengantar || '').trim()).filter(Boolean)
    ).size;
    return hasCombinedRincian || uniqueNomorCount <= 1;
  }, [jenisSurat, lampiranGroups.length, dudiSuratRows]);

  const savedNarasiPengantar = useMemo(() => {
    if (jenisSurat !== 'pengantar') return undefined;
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

  const handleSelectDudi = (key: string) => {
    setSelectedDudiKey(key);
    setDudiSearchQuery('');
    setDudiDropdownOpen(false);
  };

  return (
    <div className="space-y-5">
      {/* Toolbar Controls (Hidden when printing) */}
      <section className="no-print bg-white border border-slate-200 rounded-lg p-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 flex-1">
            <div ref={comboboxRef} className="relative">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Pilih DUDI Tujuan (Cari Cepat)
              </label>
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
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
                      ? 'Belum ada data DUDI'
                      : 'Ketik nama DUDI atau kota...'
                  }
                  disabled={uniqueDudis.length === 0}
                  className="w-full pl-8 pr-12 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 text-slate-900"
                />
                {dudiDropdownOpen && dudiSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setDudiSearchQuery('')}
                    className="absolute right-7 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="Hapus pencarian DUDI"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (dudiDropdownOpen) {
                      setDudiDropdownOpen(false);
                      setDudiSearchQuery('');
                    } else {
                      setDudiDropdownOpen(true);
                      setDudiSearchQuery('');
                    }
                  }}
                  className="absolute right-1.5 p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                  aria-label="Buka daftar DUDI"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>

              {dudiDropdownOpen && (
                <div className="absolute left-0 right-0 z-40 mt-1 max-h-64 overflow-y-auto bg-white border border-slate-300 rounded-md shadow-lg divide-y divide-slate-100">
                  {filteredDudiOptions.length === 0 ? (
                    <div className="px-3 py-4 text-xs text-slate-500 text-center">
                      Tidak ada DUDI yang cocok dengan &ldquo;{dudiSearchQuery}&rdquo;.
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
                              ? 'bg-blue-50 text-blue-900'
                              : isHighlighted
                                ? 'bg-slate-100 text-slate-900'
                                : 'hover:bg-slate-50 text-slate-800'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{d.dudi}</div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {d.kota_dudi || '-'} · {d.suratCount} surat · {d.lampiranCount} siswa
                            </div>
                          </div>
                          {isSelected && <Check className="w-3.5 h-3.5 text-blue-700 shrink-0" />}
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Jenis Surat
              </label>
              <select
                value={jenisSurat}
                onChange={(e) => setJenisSurat(e.target.value as JenisSurat)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                <option value="pengantar">Surat Pengantar PKL</option>
                <option value="permohonan">Surat Permohonan Izin PKL</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Ukuran Kertas &amp; Lampiran
              </label>
              <div className="flex items-center gap-1.5">
                <select
                  value={paperSize}
                  onChange={(e) => setPaperSize(e.target.value as PaperSize)}
                  className="w-1/2 px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-md"
                >
                  <option value="F4">F4 (215×330)</option>
                  <option value="A4">A4 (210×297)</option>
                </select>
                <select
                  value={lampiranOrientation}
                  onChange={(e) =>
                    setLampiranOrientation(e.target.value as LampiranOrientation)
                  }
                  className="w-1/2 px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-md"
                >
                  <option value="landscape">Lamp. Landscape</option>
                  <option value="portrait">Lamp. Portrait</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tampilan Pratinjau
              </label>
              <div className="flex items-center gap-2">
                <select
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-md font-mono-tabular"
                >
                  <option value={65}>Zoom 65%</option>
                  <option value={80}>Zoom 80%</option>
                  <option value={85}>Zoom 85%</option>
                  <option value={100}>Zoom 100%</option>
                </select>

                <label
                  className={`inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-md border transition-colors cursor-pointer select-none whitespace-nowrap ${
                    showStampOnPreview
                      ? 'bg-blue-50 text-blue-800 border-blue-200'
                      : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={showStampOnPreview}
                    onChange={(e) => setShowStampOnPreview(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700 cursor-pointer"
                  />
                  <Stamp className="w-3.5 h-3.5" />
                  <span>Tampilkan Stempel Resmi</span>
                </label>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <Settings2 className="w-4 h-4" />
              Kop &amp; TTD
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              disabled={!activeDudiKey}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Cetak (Print)
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={!activeDudiKey || isExportingPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              {isExportingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileDown className="w-4 h-4" />
              )}
              {isExportingPdf ? 'Membuat PDF...' : 'Download PDF'}
            </button>
          </div>
        </div>
      </section>

      {!activeDudiKey ? (
        <div className="bg-white border border-slate-200 rounded-lg p-12 text-center text-sm text-slate-500">
          Belum ada data DUDI di Database Surat atau Database Lampiran untuk dicetak.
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
          kotaDudi={kotaDudi}
          totalPeserta={totalPesertaDudi}
          suratRows={previewSuratRows}
          lampiranGroups={lampiranGroups}
          narasiPengantar={savedNarasiPengantar}
          unifiedLampiranTable={isUnifiedPengantar}
        />
      )}
    </div>
  );
};
