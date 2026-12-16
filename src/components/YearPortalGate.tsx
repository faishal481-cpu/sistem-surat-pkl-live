import React, { useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Building2,
  CalendarDays,
  Check,
  Cloud,
  FileText,
  FolderPlus,
  Layers,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { YearWorkspaceSummary } from '../types';

interface YearPortalGateProps {
  availableYears: string[];
  selectedYear: string;
  yearSummaries: Record<string, YearWorkspaceSummary>;
  isLoadingSummaries: boolean;
  isEnteringWorkspace: boolean;
  cloudUser: User | null;
  isSigningIn: boolean;
  onSelectYear: (year: string) => void;
  onAddCustomYear: (year: string) => { ok: boolean; message?: string };
  onEnterWorkspace: (year: string) => void;
  onSignInGoogle: () => Promise<void>;
  onSignOutGoogle: () => Promise<void>;
  onRefreshSummaries: () => void;
}

function GoogleGIcon({ className = 'w-4 h-4 shrink-0' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

/**
 * Custom vector illustration depicting vocational school PKL administration:
 * modern industrial building, SMK students, and floating digital PKL documents.
 */
function VocationalPklIllustration({ activeYear }: { activeYear: string }) {
  return (
    <div className="relative w-full overflow-hidden rounded-2xl bg-gradient-to-br from-[#EDF3FF] via-[#F7FAFF] to-[#EAF8F2] border border-[#DCE7FA] p-4 sm:p-5">
      <svg
        viewBox="0 0 460 280"
        className="w-full h-auto block select-none"
        role="img"
        aria-label="Ilustrasi Administrasi dan Ploting PKL SMK Negeri 3 Kota Madiun"
      >
        <defs>
          <linearGradient id="skyWash" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#E6EEFF" />
            <stop offset="55%" stopColor="#F5F8FF" />
            <stop offset="100%" stopColor="#E4F7EE" />
          </linearGradient>
          <linearGradient id="towerGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#7C74FF" />
            <stop offset="100%" stopColor="#5D54E6" />
          </linearGradient>
          <linearGradient id="glassTower" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#E6F0FF" />
          </linearGradient>
          <linearGradient id="mintGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#34D399" />
            <stop offset="100%" stopColor="#10B981" />
          </linearGradient>
          <linearGradient id="skyAccent" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="100%" stopColor="#6366F1" />
          </linearGradient>
          <filter id="cardDrop" x="-15%" y="-15%" width="130%" height="140%">
            <feDropShadow dx="0" dy="8" stdDeviation="8" floodColor="#7A97C7" floodOpacity="0.2" />
          </filter>
        </defs>

        {/* Soft architectural backdrop */}
        <rect x="0" y="0" width="460" height="280" rx="18" fill="url(#skyWash)" />
        <circle cx="82" cy="54" r="44" fill="#DDD6FE" opacity="0.45" />
        <circle cx="388" cy="64" r="56" fill="#BAE6FD" opacity="0.4" />
        <circle cx="348" cy="224" r="48" fill="#BBF7D0" opacity="0.4" />

        {/* Ground horizon */}
        <path
          d="M24 236 C 120 222, 340 222, 436 236 L 436 264 L 24 264 Z"
          fill="#DCE9FB"
          opacity="0.7"
        />
        <line x1="36" y1="236" x2="424" y2="236" stroke="#C5D8F6" strokeWidth="2" strokeLinecap="round" />

        {/* Left Secondary Building (Vocational Campus) */}
        <g transform="translate(46, 126)">
          <rect x="0" y="18" width="88" height="92" rx="12" fill="url(#glassTower)" stroke="#CBDDF6" strokeWidth="1.5" />
          <rect x="10" y="6" width="68" height="16" rx="6" fill="#C7D2FE" />
          {/* Campus windows */}
          <rect x="14" y="34" width="16" height="12" rx="3" fill="#DBEAFE" />
          <rect x="36" y="34" width="16" height="12" rx="3" fill="#DBEAFE" />
          <rect x="58" y="34" width="16" height="12" rx="3" fill="#E0E7FF" />
          <rect x="14" y="54" width="16" height="12" rx="3" fill="#E0E7FF" />
          <rect x="36" y="54" width="16" height="12" rx="3" fill="#DBEAFE" />
          <rect x="58" y="54" width="16" height="12" rx="3" fill="#DBEAFE" />
          {/* Entrance door */}
          <rect x="32" y="80" width="24" height="30" rx="5" fill="#6C63FF" opacity="0.88" />
          <circle cx="51" cy="96" r="1.8" fill="#FFFFFF" />
        </g>

        {/* Center Main Modern Industry Partner Tower */}
        <g transform="translate(154, 70)">
          <rect x="0" y="0" width="116" height="166" rx="14" fill="url(#towerGrad)" />
          {/* Architectural roof accent */}
          <rect x="18" y="-10" width="80" height="12" rx="6" fill="#A5B4FC" />
          {/* Glass floor grid */}
          <rect x="14" y="20" width="38" height="14" rx="4" fill="#FFFFFF" opacity="0.9" />
          <rect x="64" y="20" width="38" height="14" rx="4" fill="#C7D2FE" opacity="0.85" />
          <rect x="14" y="44" width="38" height="14" rx="4" fill="#C7D2FE" opacity="0.85" />
          <rect x="64" y="44" width="38" height="14" rx="4" fill="#FFFFFF" opacity="0.9" />
          <rect x="14" y="68" width="38" height="14" rx="4" fill="#FFFFFF" opacity="0.9" />
          <rect x="64" y="68" width="38" height="14" rx="4" fill="#C7D2FE" opacity="0.85" />
          <rect x="14" y="92" width="38" height="14" rx="4" fill="#C7D2FE" opacity="0.85" />
          <rect x="64" y="92" width="38" height="14" rx="4" fill="#FFFFFF" opacity="0.9" />
          {/* Modern Lobby */}
          <rect x="24" y="124" width="68" height="42" rx="8" fill="#FFFFFF" opacity="0.96" />
          <rect x="34" y="134" width="20" height="32" rx="4" fill="#E0E7FF" />
          <rect x="62" y="134" width="20" height="32" rx="4" fill="#DCFCE7" />
        </g>

        {/* Right Modern Tech Workshop / Lab */}
        <g transform="translate(290, 134)">
          <rect x="0" y="0" width="108" height="102" rx="14" fill="#FFFFFF" stroke="#CBDDF6" strokeWidth="1.5" />
          <path d="M0 14 C 0 6, 6 0, 14 0 L 94 0 C 102 0, 108 6, 108 14 L 108 26 L 0 26 Z" fill="#BAE6FD" opacity="0.7" />
          <circle cx="16" cy="13" r="3.5" fill="#38BDF8" />
          <circle cx="28" cy="13" r="3.5" fill="#6C63FF" />
          <circle cx="40" cy="13" r="3.5" fill="#34D399" />
          {/* Lab interior lines */}
          <rect x="14" y="38" width="80" height="10" rx="5" fill="#EEF4FC" />
          <rect x="14" y="56" width="52" height="8" rx="4" fill="#E0E7FF" />
          <rect x="14" y="72" width="36" height="16" rx="5" fill="#DCFCE7" />
          <rect x="58" y="72" width="36" height="16" rx="5" fill="#FEF3C7" />
        </g>

        {/* Stylized SMK Student 1 (Left foreground, holding tablet) */}
        <g transform="translate(106, 166)">
          {/* Shadow */}
          <ellipse cx="22" cy="70" rx="18" ry="4" fill="#94A3B8" opacity="0.28" />
          {/* Legs */}
          <rect x="13" y="45" width="7" height="24" rx="3.5" fill="#334155" />
          <rect x="24" y="45" width="7" height="24" rx="3.5" fill="#334155" />
          {/* Vocational Jacket */}
          <path d="M8 22 C 8 15, 36 15, 36 22 L 38 48 L 6 48 Z" fill="#0EA5E9" />
          <path d="M18 19 L 22 34 L 26 19 Z" fill="#FFFFFF" />
          {/* Head */}
          <circle cx="22" cy="8" r="9.5" fill="#FDE2C8" />
          <path d="M12.5 7 C 13 0, 31 0, 31.5 7 C 27 4, 17 4, 12.5 7 Z" fill="#1E293B" />
          {/* Digital tablet in hand */}
          <rect x="28" y="26" width="16" height="12" rx="3" fill="#1E293B" />
          <rect x="30" y="28" width="12" height="8" rx="1.5" fill="#A5F3FC" />
        </g>

        {/* Stylized SMK Student 2 (Right foreground, holding PKL folder) */}
        <g transform="translate(262, 168)">
          <ellipse cx="22" cy="68" rx="18" ry="4" fill="#94A3B8" opacity="0.28" />
          <rect x="13" y="44" width="7" height="23" rx="3.5" fill="#334155" />
          <rect x="24" y="44" width="7" height="23" rx="3.5" fill="#334155" />
          {/* Smart pastel blazer */}
          <path d="M8 21 C 8 14, 36 14, 36 21 L 39 47 L 5 47 Z" fill="#6C63FF" />
          <path d="M18 18 L 22 32 L 26 18 Z" fill="#EEF2FF" />
          {/* Head */}
          <circle cx="22" cy="7.5" r="9.5" fill="#FBD5B5" />
          <path d="M12 8 C 12 -1, 32 -1, 32 8 C 30 14, 28 15, 28 15 L 16 15 C 16 15, 14 14, 12 8 Z" fill="#334155" opacity="0.92" />
          <circle cx="22" cy="8" r="6.8" fill="#FBD5B5" />
          {/* Folder document */}
          <rect x="-2" y="27" width="15" height="12" rx="3" fill="#FBBF24" />
          <line x1="1" y1="31" x2="10" y2="31" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="1" y1="35" x2="8" y2="35" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" />
        </g>

        {/* Floating Digital PKL Letter Card (Top Left) */}
        <g className="portal-float" filter="url(#cardDrop)">
          <rect x="24" y="24" width="132" height="72" rx="14" fill="#FFFFFF" stroke="#E2EBF8" strokeWidth="1.2" />
          <rect x="36" y="36" width="24" height="24" rx="8" fill="#EDE9FE" />
          <path d="M44 45 H52 M44 49 H52 M44 53 H49" stroke="#6C63FF" strokeWidth="2" strokeLinecap="round" />
          <text x="68" y="46" fontSize="10.5" fontWeight="700" fill="#1E293B" fontFamily="Plus Jakarta Sans, sans-serif">
            Surat PKL {activeYear}
          </text>
          <text x="68" y="60" fontSize="8.5" fill="#64748B" fontFamily="DM Sans, sans-serif">
            Permohonan · Pengantar
          </text>
          <rect x="36" y="70" width="108" height="12" rx="6" fill="#F1F5FF" />
          <rect x="36" y="70" width="76" height="12" rx="6" fill="url(#skyAccent)" opacity="0.85" />
        </g>

        {/* Floating Cloud Timetable Verified Card (Top Right) */}
        <g className="portal-float-alt" filter="url(#cardDrop)">
          <rect x="294" y="24" width="142" height="76" rx="14" fill="#FFFFFF" stroke="#E2EBF8" strokeWidth="1.2" />
          <rect x="306" y="36" width="26" height="26" rx="9" fill="url(#mintGrad)" />
          <path d="M314 49 L317.5 52.5 L324.5 45.5" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <text x="340" y="47" fontSize="10.5" fontWeight="700" fill="#1E293B" fontFamily="Plus Jakarta Sans, sans-serif">
            Ploting 12 Bulan
          </text>
          <text x="340" y="60" fontSize="8.5" fill="#15803D" fontFamily="DM Sans, sans-serif">
            Cloud Sync Real-Time
          </text>
          {/* Mini timeline bars */}
          <rect x="306" y="72" width="32" height="10" rx="5" fill="#DDD6FE" />
          <rect x="343" y="72" width="44" height="10" rx="5" fill="#BAE6FD" />
          <rect x="392" y="72" width="32" height="10" rx="5" fill="#BBF7D0" />
        </g>
      </svg>
    </div>
  );
}

export const YearPortalGate: React.FC<YearPortalGateProps> = ({
  availableYears,
  selectedYear,
  yearSummaries,
  isLoadingSummaries,
  isEnteringWorkspace,
  cloudUser,
  isSigningIn,
  onSelectYear,
  onAddCustomYear,
  onEnterWorkspace,
  onSignInGoogle,
  onSignOutGoogle,
  onRefreshSummaries,
}) => {
  const [showAddYearForm, setShowAddYearForm] = useState(false);
  const [newYearInput, setNewYearInput] = useState('');
  const [addYearError, setAddYearError] = useState('');

  const suggestedNextYear = useMemo(() => {
    const numericYears = availableYears
      .map((y) => parseInt(y, 10))
      .filter((n) => !isNaN(n));
    const maxYear = numericYears.length > 0 ? Math.max(...numericYears) : 2029;
    return String(maxYear + 1);
  }, [availableYears]);

  const handleOpenAddYear = () => {
    setNewYearInput(suggestedNextYear);
    setAddYearError('');
    setShowAddYearForm(true);
  };

  const handleConfirmAddYear = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newYearInput.replace(/[^0-9]/g, '').slice(0, 4);
    if (clean.length !== 4) {
      setAddYearError('Masukkan 4 digit tahun yang valid (misal: 2030).');
      return;
    }
    const yearNum = parseInt(clean, 10);
    if (yearNum < 2024 || yearNum > 2099) {
      setAddYearError('Rentang tahun yang didukung adalah 2024 hingga 2099.');
      return;
    }
    const res = onAddCustomYear(clean);
    if (!res.ok) {
      setAddYearError(res.message || 'Tahun tidak dapat ditambahkan.');
      return;
    }
    setShowAddYearForm(false);
    setAddYearError('');
    setNewYearInput('');
  };

  const getEmptyBadgeStyle = (year: string, index: number) => {
    if (year === '2028' || index % 2 === 1) {
      return 'bg-[#E0F2FE] text-[#0369A1] border-[#BAE6FD]';
    }
    return 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]';
  };

  const userInitial = (cloudUser?.displayName || cloudUser?.email || 'A')
    .trim()
    .charAt(0)
    .toUpperCase();

  return (
    <div className="min-h-screen relative overflow-x-hidden bg-gradient-to-br from-[#EEF4FC] via-[#F4F8FF] to-[#F6F9FE] text-[#1E293B] flex flex-col justify-center py-6 sm:py-10 px-4 sm:px-6 lg:px-8">
      {/* Subtle atmospheric pastel mesh orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="absolute -top-28 -left-24 w-80 h-80 rounded-full bg-[#C7D2FE]/35 blur-3xl" />
        <div className="absolute top-1/3 -right-24 w-96 h-96 rounded-full bg-[#BAE6FD]/35 blur-3xl" />
        <div className="absolute -bottom-24 left-1/3 w-80 h-80 rounded-full bg-[#BBF7D0]/30 blur-3xl" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-[1160px] mx-auto"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
          {/* Left Column: Identity, Custom Vector Illustration & Workflow Overview */}
          <div className="lg:col-span-5 flex flex-col justify-between bg-[#FFFFFF]/88 backdrop-blur-md border border-[#E2EBF8] rounded-3xl p-6 sm:p-7 soft-shadow">
            <div className="space-y-5">
              {/* Official School Brand Lockup */}
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#6C63FF] to-[#5A52E8] flex items-center justify-center text-white soft-cta-shadow shrink-0">
                  <Building2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#6C63FF] tracking-tight">
                    SMK Negeri 3 Kota Madiun
                  </div>
                  <h1 className="text-lg sm:text-xl font-bold text-[#1E293B] leading-tight text-balance">
                    Sistem Administrasi &amp; Ploting PKL
                  </h1>
                </div>
              </div>

              <p className="text-sm text-[#475569] leading-relaxed">
                Pilih tahun administrasi PKL terlebih dahulu untuk masuk ke ruang kerja yang
                terpisah, rapi, dan tersinkronisasi langsung dengan Cloud Firebase.
              </p>

              {/* Bespoke Vocational Education & Industry SVG Illustration */}
              <VocationalPklIllustration activeYear={selectedYear} />
            </div>

            {/* Clean 3-item capability list */}
            <div className="mt-6 pt-5 border-t border-[#E4ECF7] space-y-3">
              <div className="flex items-start gap-3">
                <div className="w-7 h-7 rounded-xl bg-[#EDE9FE] text-[#6C63FF] flex items-center justify-center shrink-0 mt-0.5">
                  <Layers className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#1E293B]">
                    Isolasi Database per Tahun PKL
                  </div>
                  <div className="text-[11.5px] text-[#64748B] leading-snug">
                    Data Tahun 2027 tetap utuh; Tahun 2028, 2029, dan seterusnya memiliki ruang
                    data terpisah.
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-7 h-7 rounded-xl bg-[#DCFCE7] text-[#15803D] flex items-center justify-center shrink-0 mt-0.5">
                  <Cloud className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#1E293B]">
                    Sinkronisasi Firebase Real-Time
                  </div>
                  <div className="text-[11.5px] text-[#64748B] leading-snug">
                    Masuk dengan Akun Google agar seluruh surat, lampiran, dan ploting aman lintas
                    perangkat.
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-7 h-7 rounded-xl bg-[#E0F2FE] text-[#0369A1] flex items-center justify-center shrink-0 mt-0.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#1E293B]">
                    Format Surat &amp; Cetak Vektor Presisi
                  </div>
                  <div className="text-[11.5px] text-[#64748B] leading-snug">
                    Nomor surat, judul lampiran, dan jadwal 12 bulan otomatis menyesuaikan tahun
                    aktif.
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Google Login + Interactive Multi-Year Selector */}
          <div className="lg:col-span-7 flex flex-col justify-between bg-[#FFFFFF]/95 backdrop-blur-md border border-[#E2EBF8] rounded-3xl p-6 sm:p-8 soft-shadow">
            <div className="space-y-6">
              {/* Step 1: Google Authentication Panel */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-[#1E293B]">
                    1. Akun Operator Firebase
                  </h2>
                  <span className="text-[11px] text-[#64748B]">
                    {cloudUser ? 'Terverifikasi Google' : 'Disarankan untuk Cloud Sync'}
                  </span>
                </div>

                {cloudUser ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#F4FBF7] border border-[#BBF7D0]">
                    <div className="flex items-center gap-3 min-w-0">
                      {cloudUser.photoURL ? (
                        <img
                          src={cloudUser.photoURL}
                          alt={cloudUser.displayName || 'Foto profil Google'}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-xl object-cover border border-[#BBF7D0] shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-xl bg-[#DCFCE7] text-[#15803D] font-bold text-sm flex items-center justify-center shrink-0">
                          {userInitial}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#1E293B] truncate">
                          {cloudUser.displayName || 'Admin PKL SMKN 3 Madiun'}
                        </div>
                        <div className="text-[11.5px] text-[#15803D] truncate">
                          {cloudUser.email}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={onSignInGoogle}
                        disabled={isSigningIn}
                        className="inline-flex items-center gap-1.5 h-8 px-2.5 text-[11px] font-medium text-[#1E293B] bg-[#FFFFFF] hover:bg-[#EEF4FC] border border-[#E2EBF8] rounded-xl transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                      >
                        <GoogleGIcon className="w-3.5 h-3.5" />
                        <span>Ganti Akun</span>
                      </button>
                      <button
                        type="button"
                        onClick={onSignOutGoogle}
                        className="inline-flex items-center gap-1.5 h-8 px-2.5 text-[11px] font-medium text-[#BE185D] bg-[#FFFFFF] hover:bg-[#FCE7F3]/70 border border-[#FBCFE8] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Keluar</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-[#F8FBFF] border border-[#E2EBF8]">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#1E293B]">
                        Hubungkan Akun Google Anda
                      </div>
                      <div className="text-[11.5px] text-[#64748B] mt-0.5">
                        Sinkronkan ruang data 2027, 2028, 2029 secara otomatis ke Firebase.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onSignInGoogle}
                      disabled={isSigningIn}
                      className="inline-flex items-center justify-center gap-2.5 h-10 px-4 text-xs font-semibold text-[#1E293B] bg-[#FFFFFF] hover:bg-[#EEF4FC] border border-[#D4E2F7] rounded-xl transition-all cursor-pointer whitespace-nowrap shrink-0 soft-shadow disabled:opacity-60"
                    >
                      {isSigningIn ? (
                        <RefreshCw className="w-4 h-4 animate-spin text-[#6C63FF]" />
                      ) : (
                        <GoogleGIcon className="w-4 h-4" />
                      )}
                      <span>{isSigningIn ? 'Menghubungkan...' : 'Login dengan Akun Google'}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Step 2: Interactive Year Selection Grid */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-[#1E293B]">
                      2. Pilih Tahun Administrasi PKL
                    </h2>
                    <p className="text-[11.5px] text-[#64748B] mt-0.5">
                      Klik kartu tahun untuk memilih, atau klik dua kali untuk langsung masuk.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onRefreshSummaries}
                    disabled={isLoadingSummaries}
                    title="Perbarui status jumlah data tiap tahun"
                    className="inline-flex items-center gap-1.5 h-8 px-2.5 text-[11px] font-medium text-[#475569] bg-[#F8FBFF] hover:bg-[#EEF4FC] border border-[#E2EBF8] rounded-xl transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 text-[#6C63FF] ${
                        isLoadingSummaries ? 'animate-spin' : ''
                      }`}
                    />
                    <span>Cek Status</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {availableYears.map((year, idx) => {
                    const summary = yearSummaries[year] || {
                      year,
                      siswaCount: 0,
                      dudiCount: 0,
                      suratCount: 0,
                      plotingCount: 0,
                      hasData: year === '2027',
                      source: year === '2027' ? 'local' : 'empty',
                    };
                    const isSelected = selectedYear === year;
                    const isPopulated = summary.hasData;

                    return (
                      <motion.button
                        key={year}
                        type="button"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          duration: 0.22,
                          delay: Math.min(idx * 0.04, 0.2),
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        whileHover={{ y: -2 }}
                        whileTap={{ scale: 0.99 }}
                        onClick={() => onSelectYear(year)}
                        onDoubleClick={() => onEnterWorkspace(year)}
                        className={`group relative text-left p-4 rounded-2xl border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6C63FF] ${
                          isSelected
                            ? 'bg-[#F7F6FF] border-[#6C63FF] ring-2 ring-[#6C63FF]/18'
                            : 'bg-[#FFFFFF] border-[#E2EBF8] hover:border-[#B9C8F5] hover:bg-[#FAFCFF]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <div
                              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                                isSelected
                                  ? 'bg-[#6C63FF] text-white'
                                  : isPopulated
                                    ? 'bg-[#DCFCE7] text-[#15803D]'
                                    : year === '2028'
                                      ? 'bg-[#E0F2FE] text-[#0369A1]'
                                      : 'bg-[#FEF3C7] text-[#B45309]'
                              }`}
                            >
                              <CalendarDays className="w-4 h-4" />
                            </div>
                            <div>
                              <div className="text-[11px] font-medium text-[#64748B]">
                                Tahun PKL
                              </div>
                              <div className="text-xl font-extrabold font-mono-tabular text-[#1E293B] leading-none mt-0.5">
                                {year}
                              </div>
                            </div>
                          </div>

                          <div
                            className={`w-5 h-5 rounded-full flex items-center justify-center border transition-colors shrink-0 ${
                              isSelected
                                ? 'bg-[#6C63FF] border-[#6C63FF] text-white'
                                : 'border-[#CBD5E1] bg-[#FFFFFF]'
                            }`}
                          >
                            {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                          </div>
                        </div>

                        <div className="mt-3 flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded-lg border whitespace-nowrap ${
                              isPopulated
                                ? 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]'
                                : getEmptyBadgeStyle(year, idx)
                            }`}
                          >
                            {isPopulated ? 'Aktif • Data Terisi' : 'Baru • Belum Terisi'}
                          </span>

                          {year === '2027' && (
                            <span className="text-[10.5px] font-medium text-[#64748B] whitespace-nowrap">
                              Database Utama
                            </span>
                          )}
                        </div>

                        <div className="mt-2.5 pt-2.5 border-t border-[#EDF2FA] flex items-center gap-2 text-[11px] text-[#64748B] font-mono-tabular">
                          {isLoadingSummaries && !summary.hasData ? (
                            <span className="text-[#94A3B8]">Memeriksa data...</span>
                          ) : isPopulated ? (
                            <>
                              <span className="inline-flex items-center gap-1">
                                <Users className="w-3 h-3 text-[#6C63FF]" />
                                {summary.siswaCount} Siswa
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                <Building2 className="w-3 h-3 text-[#0EA5E9]" />
                                {summary.dudiCount} DUDI
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                <FileText className="w-3 h-3 text-[#10B981]" />
                                {summary.suratCount} Surat
                              </span>
                            </>
                          ) : (
                            <span>0 Siswa · 0 Surat · Ruang Bersih Siap Pakai</span>
                          )}
                        </div>
                      </motion.button>
                    );
                  })}

                  {/* + Tambah Tahun Baru Card / Inline Form */}
                  {!showAddYearForm ? (
                    <button
                      type="button"
                      onClick={handleOpenAddYear}
                      className="flex flex-col items-center justify-center gap-2 p-4 min-h-[132px] rounded-2xl border-2 border-dashed border-[#C7D2FE] bg-[#F8FAFF]/70 hover:bg-[#F3F2FF] hover:border-[#6C63FF] text-[#5B54D6] transition-all cursor-pointer group"
                    >
                      <div className="w-9 h-9 rounded-xl bg-[#EDE9FE] group-hover:bg-[#6C63FF] group-hover:text-white text-[#6C63FF] flex items-center justify-center transition-colors">
                        <Plus className="w-4 h-4" />
                      </div>
                      <div className="text-center">
                        <div className="text-xs font-bold text-[#1E293B]">
                          Tambah Tahun Baru
                        </div>
                        <div className="text-[11px] text-[#64748B] mt-0.5">
                          Buat ruang tahun {suggestedNextYear} dst.
                        </div>
                      </div>
                    </button>
                  ) : (
                    <form
                      onSubmit={handleConfirmAddYear}
                      className="flex flex-col justify-between p-4 min-h-[132px] rounded-2xl border border-[#6C63FF] bg-[#F7F6FF]"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#1E293B] inline-flex items-center gap-1.5">
                            <FolderPlus className="w-3.5 h-3.5 text-[#6C63FF]" />
                            Tambah Tahun PKL
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setShowAddYearForm(false);
                              setAddYearError('');
                            }}
                            aria-label="Tutup form tambah tahun"
                            className="p-1 text-[#64748B] hover:text-[#1E293B] rounded-lg cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          value={newYearInput}
                          onChange={(e) => {
                            setNewYearInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 4));
                            setAddYearError('');
                          }}
                          placeholder="Contoh: 2030"
                          autoFocus
                          className="mt-2 w-full h-9 px-3 text-sm font-mono-tabular font-semibold text-[#1E293B] bg-[#FFFFFF] border border-[#D4E2F7] focus:border-[#6C63FF] focus:outline-none rounded-xl"
                        />
                        {addYearError && (
                          <div className="text-[10.5px] text-[#BE185D] mt-1">{addYearError}</div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 mt-3">
                        <button
                          type="submit"
                          className="flex-1 h-8 px-3 text-[11px] font-semibold text-white bg-[#6C63FF] hover:bg-[#5A52E8] rounded-xl transition-colors cursor-pointer"
                        >
                          Tambahkan
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowAddYearForm(false);
                            setAddYearError('');
                          }}
                          className="h-8 px-3 text-[11px] font-medium text-[#475569] bg-[#FFFFFF] hover:bg-[#EEF4FC] border border-[#E2EBF8] rounded-xl transition-colors cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>
            </div>

            {/* Step 3: Primary Enter Workspace Action */}
            <div className="mt-6 pt-5 border-t border-[#E4ECF7] space-y-2.5">
              <button
                type="button"
                disabled={isEnteringWorkspace}
                onClick={() => onEnterWorkspace(selectedYear)}
                className="w-full h-12 px-5 inline-flex items-center justify-center gap-2.5 text-sm font-bold text-white bg-gradient-to-r from-[#6C63FF] to-[#7B74FF] hover:from-[#5A52E8] hover:to-[#6C63FF] rounded-2xl transition-all cursor-pointer soft-cta-shadow disabled:opacity-65"
              >
                {isEnteringWorkspace ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Menyiapkan Workspace Tahun {selectedYear}...</span>
                  </>
                ) : (
                  <>
                    <span>
                      Masuk ke Workspace Tahun {selectedYear}
                      {!cloudUser ? ' (Mode Lokal)' : ''}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              <p className="text-center text-[11px] text-[#64748B]">
                {cloudUser
                  ? `Tersambung sebagai ${cloudUser.email} · Ruang data Tahun ${selectedYear} terisolasi otomatis.`
                  : 'Anda dapat langsung masuk dalam Mode Lokal, atau login Google di atas agar tersinkron ke Firebase.'}
              </p>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
