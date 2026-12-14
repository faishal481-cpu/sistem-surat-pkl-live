import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CalendarRange,
  CheckCircle2,
  Edit3,
  FilePlus2,
  FileText,
  History,
  Layers,
  Printer,
  Users,
} from 'lucide-react';
import {
  ActiveTab,
  ChangeLogEntry,
  Dudi,
  LampiranRecord,
  LastEditInfo,
  PlotingRecord,
  SchoolSettings,
  Siswa,
  SuratRecord,
} from '../types';
import {
  compareIndoAlpha,
  countMatchingLampiran,
  inferSuratStage,
  mapStudentJurusanToOfficial,
  normalizeText,
  OFFICIAL_JURUSAN_OPTIONS,
} from '../utils/formatters';
import { isPlotingActiveStatus } from '../utils/overlapValidation';
import { normalizeStudentName, normalizeStudentNipd } from '../utils/studentDeduplication';

interface DashboardTabProps {
  siswaList: Siswa[];
  dudiList: Dudi[];
  suratList: SuratRecord[];
  lampiranList: LampiranRecord[];
  plotingList: PlotingRecord[];
  changeLogs: ChangeLogEntry[];
  settings: SchoolSettings;
  lastEditInfo?: LastEditInfo;
  onNavigateTab: (tab: ActiveTab) => void;
  onCreateNewSurat: () => void;
  onOpenDataSurat: () => void;
  onEditSurat: (surat: SuratRecord) => void;
  onPreviewPrintSurat: (surat: SuratRecord) => void;
}

const JURUSAN_BAR_COLORS = [
  '#6C63FF',
  '#38BDF8',
  '#34D399',
  '#F59E0B',
  '#EC4899',
  '#8B5CF6',
  '#14B8A6',
];

const GELOMBANG_BAR_COLORS = [
  '#6C63FF',
  '#0EA5E9',
  '#10B981',
  '#F59E0B',
  '#EC4899',
  '#8B5CF6',
];

function formatCompactTimeWib(timestamp?: number | string | null): string {
  if (!timestamp) return '-';
  const d = typeof timestamp === 'number' ? new Date(timestamp) : new Date(timestamp);
  if (Number.isNaN(d.getTime())) return '-';
  const now = new Date();
  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const timeStr = d
    .toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
    .replace('.', ':');
  if (isToday) {
    return `${timeStr} WIB`;
  }
  const dateStr = d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
  });
  return `${dateStr}, ${timeStr}`;
}

function getStudentIdentityKeys(item: {
  id?: string;
  siswa_id?: string;
  nipd?: string;
  nama_siswa?: string;
}): string[] {
  const keys: string[] = [];
  if (item.siswa_id) keys.push(`id:${item.siswa_id}`);
  if (item.id && !item.siswa_id) keys.push(`id:${item.id}`);
  const nipd = normalizeStudentNipd(item.nipd);
  if (nipd) keys.push(`nipd:${nipd}`);
  const name = normalizeStudentName(item.nama_siswa);
  if (name) keys.push(`name:${name}`);
  return keys;
}

export const DashboardTab: React.FC<DashboardTabProps> = ({
  siswaList,
  dudiList,
  suratList,
  lampiranList,
  plotingList,
  changeLogs,
  settings,
  lastEditInfo,
  onNavigateTab,
  onCreateNewSurat,
  onOpenDataSurat,
  onEditSurat,
  onPreviewPrintSurat,
}) => {
  const [activityView, setActivityView] = useState<'surat' | 'log'>('surat');

  const stats = useMemo(() => {
    const activePlotings = plotingList.filter((p) => isPlotingActiveStatus(p.status));

    // Build set of identity keys for students with active placements (ploting or lampiran)
    const placedStudentKeySet = new Set<string>();
    const activeDudiKeySet = new Set<string>();
    const pengantarStudentKeySet = new Set<string>();

    const sourcePlacements =
      activePlotings.length > 0
        ? activePlotings
        : lampiranList.map((l) => ({
            siswa_id: undefined as string | undefined,
            id: l.id,
            nipd: l.nipd,
            nama_siswa: l.nama_siswa,
            dudi: l.dudi,
            jurusan: l.jurusan,
            rombel: l.rombel,
            gel_pkl: l.gel_pkl,
            status: l.jenis_surat === 'pengantar' ? 'pengantar' : 'permohonan',
          }));

    sourcePlacements.forEach((p) => {
      getStudentIdentityKeys(p).forEach((k) => placedStudentKeySet.add(k));
      const dKey = normalizeText(p.dudi);
      if (dKey) activeDudiKeySet.add(dKey);
      if (p.status === 'pengantar') {
        getStudentIdentityKeys(p).forEach((k) => pengantarStudentKeySet.add(k));
      }
    });

    // Also include DUDIs referenced directly in suratList
    suratList.forEach((s) => {
      const dKey = normalizeText(s.dudi);
      if (dKey) activeDudiKeySet.add(dKey);
    });

    let plottedSiswaCount = 0;
    let pengantarSiswaCount = 0;

    // Jurusan breakdown
    const jurusanMap = new Map<
      string,
      { label: string; total: number; plotted: number }
    >();
    OFFICIAL_JURUSAN_OPTIONS.forEach((j) => {
      jurusanMap.set(j, { label: j, total: 0, plotted: 0 });
    });

    siswaList.forEach((s) => {
      const keys = getStudentIdentityKeys(s);
      const isPlotted = keys.some((k) => placedStudentKeySet.has(k));
      const hasPengantar = keys.some((k) => pengantarStudentKeySet.has(k));
      if (isPlotted) plottedSiswaCount += 1;
      if (hasPengantar) pengantarSiswaCount += 1;

      const official =
        mapStudentJurusanToOfficial(s.jurusan) ||
        mapStudentJurusanToOfficial(s.rombel) ||
        (s.jurusan || '').trim() ||
        'Lainnya';

      const existing = jurusanMap.get(official);
      if (existing) {
        existing.total += 1;
        if (isPlotted) existing.plotted += 1;
      } else {
        jurusanMap.set(official, {
          label: official,
          total: 1,
          plotted: isPlotted ? 1 : 0,
        });
      }
    });

    const totalSiswa = siswaList.length;
    const unplottedSiswaCount = Math.max(0, totalSiswa - plottedSiswaCount);

    // DUDI stats
    const totalDudi = dudiList.length;
    let filledDudiCount = 0;
    dudiList.forEach((d) => {
      if (activeDudiKeySet.has(normalizeText(d.nama_dudi))) {
        filledDudiCount += 1;
      }
    });
    const emptyDudiCount = Math.max(0, totalDudi - filledDudiCount);

    // Surat stats by stage
    let permohonanCount = 0;
    let pengantarCount = 0;
    let penarikanCount = 0;
    let keduanyaCount = 0;

    suratList.forEach((s) => {
      const stage = inferSuratStage(s);
      if (stage === 'penarikan') {
        penarikanCount += 1;
      } else if (stage === 'permohonan') {
        permohonanCount += 1;
      } else if (stage === 'pengantar') {
        pengantarCount += 1;
      } else {
        keduanyaCount += 1;
        permohonanCount += 1;
        pengantarCount += 1;
      }
    });

    // Progress percentage (placement readiness + letter completion info)
    const plotingPercent =
      totalSiswa > 0 ? Math.round((plottedSiswaCount / totalSiswa) * 100) : 0;
    const adminSuratPercent =
      plottedSiswaCount > 0
        ? Math.min(100, Math.round((pengantarSiswaCount / plottedSiswaCount) * 100))
        : 0;

    // Jurusan list (keep non-empty majors sorted by total descending)
    const jurusanStats = Array.from(jurusanMap.values())
      .filter((item) => item.total > 0)
      .sort((a, b) => b.total - a.total || compareIndoAlpha(a.label, b.label));

    // Gelombang breakdown from active plotings or lampiran
    const gelMap = new Map<
      string,
      { label: string; studentKeys: Set<string>; dudiKeys: Set<string> }
    >();

    sourcePlacements.forEach((p) => {
      const gelLabel = (p.gel_pkl || '').trim() || 'Gel 1';
      let entry = gelMap.get(gelLabel);
      if (!entry) {
        entry = { label: gelLabel, studentKeys: new Set(), dudiKeys: new Set() };
        gelMap.set(gelLabel, entry);
      }
      const studentIdentity =
        p.siswa_id ||
        normalizeStudentNipd(p.nipd) ||
        normalizeStudentName(p.nama_siswa) ||
        p.id;
      if (studentIdentity) entry.studentKeys.add(studentIdentity);
      const dKey = normalizeText(p.dudi);
      if (dKey) entry.dudiKeys.add(dKey);
    });

    const gelombangStats = Array.from(gelMap.values())
      .map((g) => ({
        label: g.label,
        siswaCount: g.studentKeys.size,
        dudiCount: g.dudiKeys.size,
      }))
      .sort((a, b) => {
        const na = parseInt(a.label.replace(/\D+/g, ''), 10);
        const nb = parseInt(b.label.replace(/\D+/g, ''), 10);
        if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
        return compareIndoAlpha(a.label, b.label);
      });

    const maxGelSiswa = gelombangStats.reduce((m, g) => Math.max(m, g.siswaCount), 1);

    // Recent letters (top 8 by updatedAt desc, fallback no desc)
    const recentSurat = [...suratList]
      .sort((a, b) => {
        const ta = a.updatedAt ?? 0;
        const tb = b.updatedAt ?? 0;
        if (tb !== ta) return tb - ta;
        return (b.no || 0) - (a.no || 0);
      })
      .slice(0, 8);

    const recentLogs = changeLogs.slice(0, 10);

    return {
      totalSiswa,
      plottedSiswaCount,
      unplottedSiswaCount,
      pengantarSiswaCount,
      totalDudi,
      filledDudiCount,
      emptyDudiCount,
      totalSurat: suratList.length,
      permohonanCount,
      pengantarCount,
      penarikanCount,
      keduanyaCount,
      plotingPercent,
      adminSuratPercent,
      jurusanStats,
      gelombangStats,
      maxGelSiswa,
      recentSurat,
      recentLogs,
    };
  }, [siswaList, dudiList, suratList, lampiranList, plotingList, changeLogs]);

  return (
    <div className="space-y-5">
      {/* Top Overview & Quick Actions Bar */}
      <section className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl p-4 sm:p-5 soft-shadow flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h2 className="text-base sm:text-lg font-bold text-[#1E293B] leading-snug">
            Ringkasan Administrasi PKL Tahun {settings.tahunPkl}
          </h2>
          <div className="text-xs text-[#64748B] flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>{settings.namaSekolah}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">
              {stats.plottedSiswaCount}/{stats.totalSiswa} siswa ter-ploting
            </span>
            {lastEditInfo && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Pembaruan terakhir oleh {lastEditInfo.updatedBy} (
                  {formatCompactTimeWib(lastEditInfo.updatedAt)})
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onCreateNewSurat}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#6C63FF] to-[#7B74FF] hover:from-[#5A52E8] hover:to-[#6C63FF] rounded-xl transition-all whitespace-nowrap cursor-pointer soft-cta-shadow"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            Buat Surat Baru
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('ploting')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#1E293B] bg-[#F8FBFF] hover:bg-[#EEF4FC] border border-[#E2EBF8] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            <CalendarRange className="w-3.5 h-3.5 text-[#6C63FF]" />
            Lihat Ploting
          </button>
          <button
            type="button"
            onClick={onOpenDataSurat}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#1E293B] bg-[#F8FBFF] hover:bg-[#EEF4FC] border border-[#E2EBF8] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 text-[#0369A1]" />
            Data Surat
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('cetak')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#1E293B] bg-[#F8FBFF] hover:bg-[#EEF4FC] border border-[#E2EBF8] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-[#15803D]" />
            Cetak Arsip
          </button>
        </div>
      </section>

      {/* 4 Primary KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* KPI 1: Total Siswa Terdata */}
        <div className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl p-5 soft-shadow flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-[#64748B]">Total Siswa Terdata</div>
              <div className="text-2xl sm:text-3xl font-bold font-mono-tabular text-[#1E293B] mt-1">
                {stats.totalSiswa.toLocaleString('id-ID')}
              </div>
            </div>
            <div className="w-9 h-9 rounded-xl bg-[#EDE9FE] text-[#6D28D9] flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-[#E4ECF7]">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#15803D] font-medium">Sudah Ter-ploting</span>
              <span className="font-mono-tabular font-semibold text-[#1E293B]">
                {stats.plottedSiswaCount.toLocaleString('id-ID')} siswa
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#64748B]">Belum Ter-ploting</span>
              <span className="font-mono-tabular font-medium text-[#64748B]">
                {stats.unplottedSiswaCount.toLocaleString('id-ID')} siswa
              </span>
            </div>
          </div>
        </div>

        {/* KPI 2: Total DUDI / Industri Mitra */}
        <div className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl p-5 soft-shadow flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-[#64748B]">Total DUDI / Industri Mitra</div>
              <div className="text-2xl sm:text-3xl font-bold font-mono-tabular text-[#1E293B] mt-1">
                {stats.totalDudi.toLocaleString('id-ID')}
              </div>
            </div>
            <div className="w-9 h-9 rounded-xl bg-[#E0F2FE] text-[#0369A1] flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-[#E4ECF7]">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#0369A1] font-medium">DUDI Aktif Terisi</span>
              <span className="font-mono-tabular font-semibold text-[#1E293B]">
                {stats.filledDudiCount.toLocaleString('id-ID')} mitra
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#64748B]">Belum Terisi Siswa</span>
              <span className="font-mono-tabular font-medium text-[#64748B]">
                {stats.emptyDudiCount.toLocaleString('id-ID')} mitra
              </span>
            </div>
          </div>
        </div>

        {/* KPI 3: Total Surat Terbit */}
        <div className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl p-5 soft-shadow flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-[#64748B]">Total Surat Terbit</div>
              <div className="text-2xl sm:text-3xl font-bold font-mono-tabular text-[#1E293B] mt-1">
                {stats.totalSurat.toLocaleString('id-ID')}
              </div>
            </div>
            <div className="w-9 h-9 rounded-xl bg-[#DCFCE7] text-[#15803D] flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E4ECF7] text-center">
            <div>
              <div className="text-[11px] text-[#A16207] font-medium">Permohonan</div>
              <div className="text-sm font-bold font-mono-tabular text-[#1E293B]">
                {stats.permohonanCount}
              </div>
            </div>
            <div className="border-x border-[#E4ECF7]">
              <div className="text-[11px] text-[#6D28D9] font-medium">Pengantar</div>
              <div className="text-sm font-bold font-mono-tabular text-[#1E293B]">
                {stats.pengantarCount}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#15803D] font-medium">Penarikan</div>
              <div className="text-sm font-bold font-mono-tabular text-[#1E293B]">
                {stats.penarikanCount}
              </div>
            </div>
          </div>
        </div>

        {/* KPI 4: Progress Ploting & Administrasi (%) */}
        <div className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl p-5 soft-shadow flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-[#64748B]">
                Progress Ploting &amp; Administrasi
              </div>
              <div className="text-2xl sm:text-3xl font-bold font-mono-tabular text-[#6C63FF] mt-1">
                {stats.plotingPercent}%
              </div>
            </div>
            <div className="w-9 h-9 rounded-xl bg-[#FEF9C3] text-[#A16207] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-[#E4ECF7]">
            <div className="w-full h-2 bg-[#EEF4FC] rounded-full overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#6C63FF] to-[#34D399] transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(0, stats.plotingPercent))}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-[#64748B]">
              <span>Kesiapan Penempatan</span>
              <span className="font-mono-tabular text-[#1E293B] font-medium">
                Pengantar: {stats.adminSuratPercent}%
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Analytics Grid: Sebaran per Jurusan & Sebaran per Gelombang */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Progress per Jurusan */}
        <div className="lg:col-span-7 bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl p-5 soft-shadow flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-[#E4ECF7]">
            <div>
              <h3 className="text-sm font-bold text-[#1E293B]">
                Sebaran &amp; Progres Ploting per Jurusan
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Perbandingan siswa yang sudah ter-ploting ke DUDI terhadap total siswa tiap kompetensi keahlian
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('ploting')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#6C63FF] hover:text-[#5A52E8] cursor-pointer whitespace-nowrap"
            >
              <span>Buka Ploting</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {stats.jurusanStats.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-10 text-center text-xs text-[#64748B] space-y-2">
              <p>Belum ada data siswa di Master Database.</p>
              <button
                type="button"
                onClick={() => onNavigateTab('master')}
                className="px-3 py-1.5 text-xs font-semibold text-[#6C63FF] bg-[#EDE9FE] hover:bg-[#DDD6FE] rounded-xl cursor-pointer transition-colors"
              >
                Import Master Siswa
              </button>
            </div>
          ) : (
            <div className="mt-4 space-y-3.5 flex-1">
              {stats.jurusanStats.map((item, idx) => {
                const pct =
                  item.total > 0 ? Math.round((item.plotted / item.total) * 100) : 0;
                const barColor = JURUSAN_BAR_COLORS[idx % JURUSAN_BAR_COLORS.length];
                return (
                  <div key={item.label} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#1E293B] truncate">{item.label}</span>
                      <div className="flex items-center gap-2 shrink-0 font-mono-tabular">
                        <span className="text-[#64748B]">
                          {item.plotted}/{item.total} siswa
                        </span>
                        <span className="font-bold text-[#1E293B] w-10 text-right">{pct}%</span>
                      </div>
                    </div>
                    <div className="w-full h-2.5 bg-[#EEF4FC] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.min(100, Math.max(0, pct))}%`,
                          backgroundColor: barColor,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Sebaran per Gelombang */}
        <div className="lg:col-span-5 bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl p-5 soft-shadow flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-[#E4ECF7]">
            <div>
              <h3 className="text-sm font-bold text-[#1E293B]">
                Sebaran Peserta per Gelombang
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Jumlah siswa aktif dan mitra DUDI di setiap gelombang PKL
              </p>
            </div>
            <div className="w-8 h-8 rounded-xl bg-[#EDE9FE] text-[#6D28D9] flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4" />
            </div>
          </div>

          {stats.gelombangStats.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-10 text-center text-xs text-[#64748B] space-y-2">
              <p>Belum ada penempatan siswa pada gelombang PKL.</p>
              <button
                type="button"
                onClick={() => onNavigateTab('ploting')}
                className="px-3 py-1.5 text-xs font-semibold text-[#6C63FF] bg-[#EDE9FE] hover:bg-[#DDD6FE] rounded-xl cursor-pointer transition-colors"
              >
                Atur Ploting Gelombang
              </button>
            </div>
          ) : (
            <div className="mt-4 space-y-3.5 flex-1">
              {stats.gelombangStats.map((g, idx) => {
                const widthPct = Math.max(
                  6,
                  Math.round((g.siswaCount / Math.max(1, stats.maxGelSiswa)) * 100)
                );
                const barColor = GELOMBANG_BAR_COLORS[idx % GELOMBANG_BAR_COLORS.length];
                return (
                  <div key={g.label} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#1E293B]">{g.label}</span>
                      <div className="flex items-center gap-2 text-[#64748B] font-mono-tabular">
                        <span className="font-bold text-[#1E293B]">{g.siswaCount} siswa</span>
                        <span aria-hidden="true">·</span>
                        <span>{g.dudiCount} DUDI</span>
                      </div>
                    </div>
                    <div className="w-full h-2.5 bg-[#EEF4FC] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${widthPct}%`,
                          backgroundColor: barColor,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-4 pt-3 border-t border-[#E4ECF7] flex items-center justify-between text-xs text-[#64748B]">
            <span>Total Lampiran Peserta Tersimpan</span>
            <span className="font-mono-tabular font-bold text-[#1E293B]">
              {lampiranList.length.toLocaleString('id-ID')} entri
            </span>
          </div>
        </div>
      </section>

      {/* Aktivitas Surat & Perubahan Terakhir */}
      <section className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl overflow-hidden soft-shadow">
        <div className="px-5 py-3.5 border-b border-[#E4ECF7] bg-[#F8FBFF] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#1E293B]">
              Aktivitas Surat &amp; Perubahan Terakhir
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Pantau surat yang terakhir dibuat atau diperbarui beserta riwayat perubahan real-time
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-[#FFFFFF] border border-[#E2EBF8] rounded-xl">
              <button
                type="button"
                onClick={() => setActivityView('surat')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  activityView === 'surat'
                    ? 'bg-[#6C63FF] text-white'
                    : 'text-[#64748B] hover:text-[#1E293B]'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                Surat Terbaru ({stats.recentSurat.length})
              </button>
              <button
                type="button"
                onClick={() => setActivityView('log')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  activityView === 'log'
                    ? 'bg-[#6C63FF] text-white'
                    : 'text-[#64748B] hover:text-[#1E293B]'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                Log Perubahan ({stats.recentLogs.length})
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenDataSurat}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#6C63FF] hover:text-[#5A52E8] cursor-pointer whitespace-nowrap"
            >
              <span>Lihat Semua</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {activityView === 'surat' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#EBF2FC] border-b border-[#E2EBF8] text-[#1E293B] font-semibold">
                <tr>
                  <th className="py-2.5 px-4 whitespace-nowrap">Nomor Surat</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Jenis Surat</th>
                  <th className="py-2.5 px-3 min-w-[180px]">Nama DUDI / Industri</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Gelombang &amp; Peserta</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Waktu Edit</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Aksi Cepat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4ECF7]">
                {stats.recentSurat.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-[#64748B]">
                      <p className="mb-3">Belum ada surat PKL yang dibuat atau disimpan.</p>
                      <button
                        type="button"
                        onClick={onCreateNewSurat}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#6C63FF] to-[#7B74FF] hover:from-[#5A52E8] hover:to-[#6C63FF] rounded-xl cursor-pointer soft-cta-shadow"
                      >
                        <FilePlus2 className="w-3.5 h-3.5" />
                        Buat Surat Pertama
                      </button>
                    </td>
                  </tr>
                ) : (
                  stats.recentSurat.map((row, idx) => {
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
                    const stageArg =
                      stage === 'keduanya' || stage === 'penarikan' ? undefined : stage;
                    const liveCount =
                      stage === 'penarikan'
                        ? 0
                        : countMatchingLampiran(row, lampiranList, stageArg);
                    const pesertaCount =
                      stage === 'penarikan'
                        ? 0
                        : liveCount > 0
                          ? liveCount
                          : row.jumlah_siswa_perkelompok;
                    const jenisTextColor =
                      stage === 'penarikan'
                        ? 'text-[#15803D]'
                        : stage === 'permohonan'
                          ? 'text-[#A16207]'
                          : stage === 'pengantar'
                            ? 'text-[#6D28D9]'
                            : 'text-[#0369A1]';

                    return (
                      <tr
                        key={row.id}
                        className={`transition-colors ${
                          idx % 2 === 1
                            ? 'bg-[#F8FBFF]/60 hover:bg-[#F4F8FE]'
                            : 'bg-[#FFFFFF] hover:bg-[#F4F8FE]'
                        }`}
                      >
                        <td className="py-2.5 px-4 align-middle whitespace-nowrap">
                          <div className="font-mono-tabular font-semibold text-[#1E293B]">
                            {nomor}
                          </div>
                          <div className="text-[11px] text-[#64748B]">{tanggal}</div>
                        </td>
                        <td className="py-2.5 px-3 align-middle whitespace-nowrap">
                          <span className={`font-semibold ${jenisTextColor}`}>{jenisLabel}</span>
                        </td>
                        <td className="py-2.5 px-3 align-middle">
                          <div className="font-semibold text-[#1E293B]">{row.dudi}</div>
                          <div className="text-[11px] text-[#64748B]">
                            {row.kota_dudi || '-'}
                            {row.program_keahlian && stage !== 'penarikan'
                              ? ` · ${row.program_keahlian}`
                              : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 align-middle whitespace-nowrap">
                          {stage === 'penarikan' ? (
                            <span className="text-[#64748B]">1 Halaman (Tanpa Lampiran)</span>
                          ) : (
                            <div className="font-mono-tabular text-[#1E293B]">
                              <span className="font-semibold">{row.gel_pkl || 'Gel 1'}</span>
                              <span className="text-[#64748B] mx-1.5">·</span>
                              <span>{pesertaCount} siswa</span>
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 align-middle whitespace-nowrap font-mono-tabular text-[#64748B]">
                          <div>{formatCompactTimeWib(row.updatedAt)}</div>
                          {row.updatedBy && (
                            <div className="text-[10.5px] text-[#64748B] font-sans truncate max-w-[140px]">
                              {row.updatedBy}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right align-middle whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onEditSurat(row)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#6D28D9] bg-[#EDE9FE] hover:bg-[#DDD6FE] border border-[#DDD6FE] rounded-lg transition-colors cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => onPreviewPrintSurat(row)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#15803D] bg-[#DCFCE7] hover:bg-[#BBF7D0] border border-[#BBF7D0] rounded-lg transition-colors cursor-pointer"
                            >
                              <Printer className="w-3 h-3" />
                              Cetak / PDF
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#EBF2FC] border-b border-[#E2EBF8] text-[#1E293B] font-semibold">
                <tr>
                  <th className="py-2.5 px-4 whitespace-nowrap">Waktu</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Aksi</th>
                  <th className="py-2.5 px-3 min-w-[220px]">Ringkasan Perubahan</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Sumber &amp; Petugas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4ECF7]">
                {stats.recentLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-[#64748B]">
                      Belum ada riwayat perubahan yang tercatat.
                    </td>
                  </tr>
                ) : (
                  stats.recentLogs.map((log, idx) => (
                    <tr
                      key={log.id}
                      className={`transition-colors ${
                        idx % 2 === 1
                          ? 'bg-[#F8FBFF]/60 hover:bg-[#F4F8FE]'
                          : 'bg-[#FFFFFF] hover:bg-[#F4F8FE]'
                      }`}
                    >
                      <td className="py-2.5 px-4 align-middle whitespace-nowrap font-mono-tabular text-[#64748B]">
                        {formatCompactTimeWib(log.timestamp)}
                      </td>
                      <td className="py-2.5 px-3 align-middle whitespace-nowrap font-semibold">
                        <span
                          className={
                            log.action === 'DELETE'
                              ? 'text-[#BE185D]'
                              : log.action === 'CREATE' || log.action === 'IMPORT'
                                ? 'text-[#15803D]'
                                : 'text-[#6D28D9]'
                          }
                        >
                          {log.action}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 align-middle">
                        <div className="font-semibold text-[#1E293B]">{log.summary}</div>
                        {log.detail && (
                          <div className="text-[11px] text-[#64748B] truncate max-w-[420px]">
                            {log.detail}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 align-middle whitespace-nowrap text-[#64748B]">
                        <div>{log.source}</div>
                        {log.updatedBy && (
                          <div className="text-[10.5px] text-[#64748B]">{log.updatedBy}</div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
