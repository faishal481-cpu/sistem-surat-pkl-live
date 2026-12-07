import React, { useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Cloud,
  CloudOff,
  LogIn,
  LogOut,
  Move,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { DEFAULT_SETTINGS } from '../data/seedData';
import { firebaseConfig } from '../firebase';
import { LastEditInfo, SchoolSettings } from '../types';
import { CloudSyncState } from '../utils/cloudSync';
import { JawaTimurLogoSvg } from './KopLogoSvg';

interface SettingsModalProps {
  isOpen: boolean;
  settings: SchoolSettings;
  cloudUser: User | null;
  cloudSyncState: CloudSyncState;
  lastSyncedAt: number | null;
  lastEditInfo?: LastEditInfo;
  onSignInGoogle: () => Promise<void>;
  onSignOutGoogle: () => Promise<void>;
  onSyncNow: () => Promise<void>;
  onForcePushLocalToCloud: () => Promise<void>;
  onClose: () => void;
  onSave: (next: SchoolSettings) => void;
}

const PX_PER_MM = 96 / 25.4; // ~3.7795275591

function pxToMm(px: number): number {
  return Math.round((px / PX_PER_MM) * 10) / 10;
}

function mmToPx(mm: number): number {
  return Math.round(mm * PX_PER_MM);
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  settings,
  cloudUser,
  cloudSyncState,
  lastSyncedAt,
  lastEditInfo,
  onSignInGoogle,
  onSignOutGoogle,
  onSyncNow,
  onForcePushLocalToCloud,
  onClose,
  onSave,
}) => {
  const [form, setForm] = useState<SchoolSettings>(settings);
  const [sizeUnit, setSizeUnit] = useState<'px' | 'mm'>('px');
  const [aspectRatio, setAspectRatio] = useState<number>(() => {
    const w = settings.logoWidthPx || 74;
    const h = settings.logoHeightPx || 86;
    return w / h;
  });
  const [isDraggingLogo, setIsDraggingLogo] = useState(false);

  const dragOriginRef = useRef<{
    startX: number;
    startY: number;
    initOffsetX: number;
    initOffsetY: number;
  } | null>(null);

  React.useEffect(() => {
    setForm(settings);
    const w = settings.logoWidthPx || 74;
    const h = settings.logoHeightPx || 86;
    setAspectRatio(w / h);
  }, [settings, isOpen]);

  if (!isOpen) return null;

  const handleImageUpload = (
    field: 'logoDataUrl' | 'ttdDataUrl' | 'stempelDataUrl',
    file?: File
  ) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const dataUrl = reader.result;
        if (field === 'logoDataUrl') {
          const img = new Image();
          img.onload = () => {
            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
              const natRatio = img.naturalWidth / img.naturalHeight;
              setAspectRatio(natRatio);
              setForm((prev) => {
                const targetH = prev.logoHeightPx || 86;
                const nextW = Math.min(200, Math.max(30, Math.round(targetH * natRatio)));
                return {
                  ...prev,
                  logoDataUrl: dataUrl,
                  logoWidthPx: nextW,
                  logoHeightPx: targetH,
                };
              });
            } else {
              setForm((prev) => ({ ...prev, logoDataUrl: dataUrl }));
            }
          };
          img.src = dataUrl;
        } else {
          setForm((prev) => ({ ...prev, [field]: dataUrl }));
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const updateLogoWidthPx = (rawPx: number) => {
    const clampedW = Math.min(220, Math.max(24, Math.round(rawPx)));
    setForm((prev) => {
      if (prev.logoLockAspect && aspectRatio > 0) {
        const nextH = Math.min(220, Math.max(24, Math.round(clampedW / aspectRatio)));
        return { ...prev, logoWidthPx: clampedW, logoHeightPx: nextH };
      }
      return { ...prev, logoWidthPx: clampedW };
    });
  };

  const updateLogoHeightPx = (rawPx: number) => {
    const clampedH = Math.min(220, Math.max(24, Math.round(rawPx)));
    setForm((prev) => {
      if (prev.logoLockAspect && aspectRatio > 0) {
        const nextW = Math.min(220, Math.max(24, Math.round(clampedH * aspectRatio)));
        return { ...prev, logoWidthPx: nextW, logoHeightPx: clampedH };
      }
      return { ...prev, logoHeightPx: clampedH };
    });
  };

  const handleLogoPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingLogo(true);
    dragOriginRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initOffsetX: form.logoOffsetX ?? 0,
      initOffsetY: form.logoOffsetY ?? 0,
    };
  };

  const handleLogoPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragOriginRef.current) return;
    // Preview scale is ~0.78 on modal width; compensate slightly for smooth 1:1 feel
    const scaleFactor = 0.85;
    const dx = Math.round((e.clientX - dragOriginRef.current.startX) / scaleFactor);
    const dy = Math.round((e.clientY - dragOriginRef.current.startY) / scaleFactor);
    const nextX = Math.min(180, Math.max(-80, dragOriginRef.current.initOffsetX + dx));
    const nextY = Math.min(60, Math.max(-60, dragOriginRef.current.initOffsetY + dy));
    setForm((prev) => ({ ...prev, logoOffsetX: nextX, logoOffsetY: nextY }));
  };

  const handleLogoPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragOriginRef.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore release errors
      }
    }
    dragOriginRef.current = null;
    setIsDraggingLogo(false);
  };

  const logoW = form.logoWidthPx ?? 74;
  const logoH = form.logoHeightPx ?? 86;
  const logoX = form.logoOffsetX ?? 0;
  const logoY = form.logoOffsetY ?? 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E293B]/35 backdrop-blur-[2px] p-4 no-print">
      <div className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl soft-shadow w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 bg-[#F8FBFF] border-b border-[#E4ECF7]">
          <div>
            <h2 className="text-base font-semibold text-[#1E293B]">
              Pengaturan Kop Surat, Kepala Sekolah &amp; Tanda Tangan
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Konfigurasi Kop Surat (ukuran &amp; posisi logo manual) diterapkan langsung pada cetak dan PDF.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#64748B] hover:text-[#1E293B] rounded-xl hover:bg-[#EEF4FC] cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-6 bg-[#F6F9FE]/60">
          {/* Interactive Kop Surat Logo Position & Size Customizer */}
          <div className="border border-[#E2EBF8] rounded-2xl bg-[#FFFFFF] p-4 space-y-4 soft-shadow">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-[#1E293B] flex items-center gap-1.5">
                  <span className="w-6 h-6 rounded-lg bg-[#EDE9FE] text-[#6D28D9] inline-flex items-center justify-center shrink-0">
                    <Move className="w-3.5 h-3.5" />
                  </span>
                  Kustomisasi Posisi &amp; Ukuran Logo Kop Surat (Drag &amp; Drop atau Presisi)
                </h3>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  Seret gambar logo langsung di area Kop Surat di bawah, atau atur ukuran (px/mm) dan koordinat X/Y secara manual.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAspectRatio(74 / 86);
                  setForm((p) => ({
                    ...p,
                    logoWidthPx: DEFAULT_SETTINGS.logoWidthPx,
                    logoHeightPx: DEFAULT_SETTINGS.logoHeightPx,
                    logoOffsetX: DEFAULT_SETTINGS.logoOffsetX,
                    logoOffsetY: DEFAULT_SETTINGS.logoOffsetY,
                    logoLockAspect: true,
                  }));
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-medium text-[#1E293B] bg-[#F8FBFF] hover:bg-[#EEF4FC] border border-[#E2EBF8] rounded-xl cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3 h-3 text-[#6C63FF]" />
                Reset Posisi &amp; Ukuran
              </button>
            </div>

            {/* Interactive Kop Surat Preview Stage (Keep pure white official paper) */}
            <div className="bg-white border border-[#E2EBF8] rounded-2xl p-4 overflow-hidden select-none">
              <div
                className="official-document mx-auto"
                style={{ transform: 'scale(0.85)', transformOrigin: 'top center' }}
              >
                <div
                  className="flex items-center gap-3 pb-1.5 relative"
                  style={{ minHeight: `${Math.max(86, logoH)}px` }}
                >
                  <div
                    className="shrink-0 relative flex items-center justify-center"
                    style={{
                      width: `${Math.max(40, logoW)}px`,
                      height: `${Math.max(40, logoH)}px`,
                    }}
                  >
                    <div
                      onPointerDown={handleLogoPointerDown}
                      onPointerMove={handleLogoPointerMove}
                      onPointerUp={handleLogoPointerUp}
                      onPointerCancel={handleLogoPointerUp}
                      style={{
                        width: `${logoW}px`,
                        height: `${logoH}px`,
                        position: 'relative',
                        left: `${logoX}px`,
                        top: `${logoY}px`,
                        touchAction: 'none',
                      }}
                      title="Klik & seret logo untuk memindah posisi X / Y"
                      className={`relative z-20 cursor-grab active:cursor-grabbing rounded border transition-colors ${
                        isDraggingLogo
                          ? 'border-[#6C63FF] bg-[#EDE9FE]/40 ring-2 ring-[#6C63FF]/30'
                          : 'border-dashed border-[#6C63FF]/60 hover:border-[#6C63FF]'
                      }`}
                    >
                      {form.logoDataUrl ? (
                        <img
                          src={form.logoDataUrl}
                          alt="Logo Kop Surat"
                          draggable={false}
                          style={{ width: `${logoW}px`, height: `${logoH}px` }}
                          className="object-contain pointer-events-none"
                        />
                      ) : (
                        <JawaTimurLogoSvg className="w-full h-full pointer-events-none" />
                      )}
                    </div>
                  </div>

                  <div className="flex-1 text-center leading-tight pointer-events-none">
                    <div className="text-[12pt] tracking-wide">{form.provinsi}</div>
                    <div className="text-[12pt] tracking-wide">{form.dinas}</div>
                    <div className="text-[15pt] font-bold tracking-wide mt-0.5">
                      {form.namaSekolah}
                    </div>
                    <div className="text-[9pt] mt-0.5">{form.alamat}</div>
                    <div className="text-[9pt]">{form.kontak}</div>
                  </div>
                </div>
                <div className="border-t-[3px] border-black pt-[2px] border-b border-black" />
              </div>
              <div className="text-center text-[11px] text-[#64748B] mt-1 font-mono-tabular">
                Ukuran: {logoW}×{logoH} px ({pxToMm(logoW)}×{pxToMm(logoH)} mm) · Posisi X:{' '}
                {logoX >= 0 ? `+${logoX}` : logoX} px, Y: {logoY >= 0 ? `+${logoY}` : logoY} px
              </div>
            </div>

            {/* Precision Sliders & Numeric Inputs */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-[#F8FBFF] border border-[#E2EBF8] rounded-2xl p-3.5">
              {/* Size Controls */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#1E293B]">
                    Ukuran Logo Manual
                  </span>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-[#64748B] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.logoLockAspect}
                        onChange={(e) => {
                          const locked = e.target.checked;
                          if (locked && logoH > 0) {
                            setAspectRatio(logoW / logoH);
                          }
                          setForm((p) => ({ ...p, logoLockAspect: locked }));
                        }}
                        className="rounded border-[#E2EBF8] accent-[#6C63FF]"
                      />
                      Kunci Rasio
                    </label>
                    <div className="inline-flex rounded-xl border border-[#E2EBF8] overflow-hidden text-[11px]">
                      <button
                        type="button"
                        onClick={() => setSizeUnit('px')}
                        className={`px-2.5 py-0.5 cursor-pointer transition-colors ${
                          sizeUnit === 'px'
                            ? 'bg-[#6C63FF] text-white font-semibold'
                            : 'bg-[#FFFFFF] text-[#64748B]'
                        }`}
                      >
                        px
                      </button>
                      <button
                        type="button"
                        onClick={() => setSizeUnit('mm')}
                        className={`px-2.5 py-0.5 cursor-pointer transition-colors ${
                          sizeUnit === 'mm'
                            ? 'bg-[#6C63FF] text-white font-semibold'
                            : 'bg-[#FFFFFF] text-[#64748B]'
                        }`}
                      >
                        mm
                      </button>
                    </div>
                  </div>
                </div>

                {/* Width */}
                <div>
                  <div className="flex items-center justify-between text-[11px] text-[#64748B] mb-1">
                    <span>Lebar Logo ({sizeUnit})</span>
                    <span className="font-mono-tabular text-[#64748B]">
                      {logoW} px / {pxToMm(logoW)} mm
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={24}
                      max={200}
                      value={logoW}
                      onChange={(e) => updateLogoWidthPx(Number(e.target.value))}
                      className="flex-1 accent-[#6C63FF] cursor-pointer"
                    />
                    <input
                      type="number"
                      step={sizeUnit === 'mm' ? 0.5 : 1}
                      min={sizeUnit === 'mm' ? 6 : 24}
                      max={sizeUnit === 'mm' ? 55 : 220}
                      value={sizeUnit === 'mm' ? pxToMm(logoW) : logoW}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (!isNaN(val)) {
                          updateLogoWidthPx(sizeUnit === 'mm' ? mmToPx(val) : val);
                        }
                      }}
                      className="w-20 px-2 py-1 text-xs bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl font-mono-tabular text-right focus:outline-none focus:border-[#6C63FF]"
                    />
                  </div>
                </div>

                {/* Height */}
                <div>
                  <div className="flex items-center justify-between text-[11px] text-[#64748B] mb-1">
                    <span>Tinggi Logo ({sizeUnit})</span>
                    <span className="font-mono-tabular text-[#64748B]">
                      {logoH} px / {pxToMm(logoH)} mm
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={24}
                      max={200}
                      value={logoH}
                      onChange={(e) => updateLogoHeightPx(Number(e.target.value))}
                      className="flex-1 accent-[#6C63FF] cursor-pointer"
                    />
                    <input
                      type="number"
                      step={sizeUnit === 'mm' ? 0.5 : 1}
                      min={sizeUnit === 'mm' ? 6 : 24}
                      max={sizeUnit === 'mm' ? 55 : 220}
                      value={sizeUnit === 'mm' ? pxToMm(logoH) : logoH}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (!isNaN(val)) {
                          updateLogoHeightPx(sizeUnit === 'mm' ? mmToPx(val) : val);
                        }
                      }}
                      className="w-20 px-2 py-1 text-xs bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl font-mono-tabular text-right focus:outline-none focus:border-[#6C63FF]"
                    />
                  </div>
                </div>
              </div>

              {/* Position X/Y Controls */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#1E293B]">
                    Koordinat Posisi Logo (X / Y)
                  </span>
                  <span className="text-[11px] text-[#64748B]">
                    Geser kiri-kanan &amp; atas-bawah
                  </span>
                </div>

                {/* Offset X */}
                <div>
                  <div className="flex items-center justify-between text-[11px] text-[#64748B] mb-1">
                    <span>Posisi Horizontal (X)</span>
                    <span className="font-mono-tabular text-[#64748B]">
                      {logoX >= 0 ? `+${logoX}` : logoX} px ({pxToMm(logoX)} mm)
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={-80}
                      max={180}
                      value={logoX}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, logoOffsetX: Number(e.target.value) }))
                      }
                      className="flex-1 accent-[#6C63FF] cursor-pointer"
                    />
                    <input
                      type="number"
                      min={-80}
                      max={180}
                      value={logoX}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (!isNaN(val)) {
                          setForm((p) => ({
                            ...p,
                            logoOffsetX: Math.min(180, Math.max(-80, val)),
                          }));
                        }
                      }}
                      className="w-20 px-2 py-1 text-xs bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl font-mono-tabular text-right focus:outline-none focus:border-[#6C63FF]"
                    />
                  </div>
                </div>

                {/* Offset Y */}
                <div>
                  <div className="flex items-center justify-between text-[11px] text-[#64748B] mb-1">
                    <span>Posisi Vertikal (Y)</span>
                    <span className="font-mono-tabular text-[#64748B]">
                      {logoY >= 0 ? `+${logoY}` : logoY} px ({pxToMm(logoY)} mm)
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={-60}
                      max={60}
                      value={logoY}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, logoOffsetY: Number(e.target.value) }))
                      }
                      className="flex-1 accent-[#6C63FF] cursor-pointer"
                    />
                    <input
                      type="number"
                      min={-60}
                      max={60}
                      value={logoY}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (!isNaN(val)) {
                          setForm((p) => ({
                            ...p,
                            logoOffsetY: Math.min(60, Math.max(-60, val)),
                          }));
                        }
                      }}
                      className="w-20 px-2 py-1 text-xs bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl font-mono-tabular text-right focus:outline-none focus:border-[#6C63FF]"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Text Kop Surat & Kepala Sekolah */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#1E293B] mb-1">
                Pemerintah Provinsi
              </label>
              <input
                type="text"
                value={form.provinsi}
                onChange={(e) => setForm((p) => ({ ...p, provinsi: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1E293B] mb-1">Dinas</label>
              <input
                type="text"
                value={form.dinas}
                onChange={(e) => setForm((p) => ({ ...p, dinas: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#1E293B] mb-1">Nama Sekolah</label>
              <input
                type="text"
                value={form.namaSekolah}
                onChange={(e) => setForm((p) => ({ ...p, namaSekolah: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#1E293B] mb-1">
                Alamat Kop Surat
              </label>
              <input
                type="text"
                value={form.alamat}
                onChange={(e) => setForm((p) => ({ ...p, alamat: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#1E293B] mb-1">
                Telepon / Fax / Email
              </label>
              <input
                type="text"
                value={form.kontak}
                onChange={(e) => setForm((p) => ({ ...p, kontak: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1E293B] mb-1">
                Kota Penetapan Surat
              </label>
              <input
                type="text"
                value={form.tempatSurat}
                onChange={(e) => setForm((p) => ({ ...p, tempatSurat: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1E293B] mb-1">Tahun PKL</label>
              <input
                type="text"
                value={form.tahunPkl}
                onChange={(e) => setForm((p) => ({ ...p, tahunPkl: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1E293B] mb-1">
                Nama Kepala Sekolah
              </label>
              <input
                type="text"
                value={form.kepalaSekolah}
                onChange={(e) => setForm((p) => ({ ...p, kepalaSekolah: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1E293B] mb-1">
                Pangkat / Golongan
              </label>
              <input
                type="text"
                value={form.pangkat}
                onChange={(e) => setForm((p) => ({ ...p, pangkat: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1E293B] mb-1">
                NIP Kepala Sekolah
              </label>
              <input
                type="text"
                value={form.nip}
                onChange={(e) => setForm((p) => ({ ...p, nip: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1E293B] mb-1">
                Teks Lampiran
              </label>
              <input
                type="text"
                value={form.lampiranText}
                onChange={(e) => setForm((p) => ({ ...p, lampiranText: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
              />
            </div>
          </div>

          {/* Asset Uploads */}
          <div className="pt-4 border-t border-[#E4ECF7] space-y-4">
            <h3 className="text-xs font-semibold text-[#1E293B]">
              Aset Visual Dokumen (Opsional — PNG Transparan Disarankan)
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* Custom Logo */}
              <div className="border border-[#E2EBF8] bg-[#F8FBFF] rounded-2xl p-3 space-y-2">
                <div className="text-xs font-medium text-[#1E293B]">Logo Kop Surat</div>
                <div className="h-16 bg-[#FFFFFF] border border-dashed border-[#E2EBF8] rounded-xl flex items-center justify-center overflow-hidden">
                  {form.logoDataUrl ? (
                    <img
                      src={form.logoDataUrl}
                      alt="Logo Kop"
                      className="max-h-14 object-contain"
                    />
                  ) : (
                    <span className="text-[11px] text-[#64748B]">Default Vektor Jatim</span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <label className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-medium text-[#6D28D9] bg-[#EDE9FE] hover:bg-[#DDD6FE] rounded-xl cursor-pointer transition-colors">
                    <Upload className="w-3 h-3 text-[#6C63FF]" />
                    Unggah
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleImageUpload('logoDataUrl', e.target.files?.[0])}
                      className="hidden"
                    />
                  </label>
                  {form.logoDataUrl && (
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, logoDataUrl: '' }))}
                      className="p-1.5 text-[#BE185D] hover:bg-[#FCE7F3] rounded-xl cursor-pointer"
                      title="Hapus Logo Kustom"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Custom Signature */}
              <div className="border border-[#E2EBF8] bg-[#F8FBFF] rounded-2xl p-3 space-y-2">
                <div className="text-xs font-medium text-[#1E293B]">Tanda Tangan (TTD)</div>
                <div className="h-16 bg-[#FFFFFF] border border-dashed border-[#E2EBF8] rounded-xl flex items-center justify-center overflow-hidden">
                  {form.ttdDataUrl ? (
                    <img
                      src={form.ttdDataUrl}
                      alt="TTD Kepala Sekolah"
                      className="max-h-14 object-contain"
                    />
                  ) : (
                    <span className="text-[11px] text-[#64748B]">Ruang Kosong TTD Basah</span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <label className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-medium text-[#6D28D9] bg-[#EDE9FE] hover:bg-[#DDD6FE] rounded-xl cursor-pointer transition-colors">
                    <Upload className="w-3 h-3 text-[#6C63FF]" />
                    Unggah
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleImageUpload('ttdDataUrl', e.target.files?.[0])}
                      className="hidden"
                    />
                  </label>
                  {form.ttdDataUrl && (
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, ttdDataUrl: '' }))}
                      className="p-1.5 text-[#BE185D] hover:bg-[#FCE7F3] rounded-xl cursor-pointer"
                      title="Hapus TTD"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Custom Stamp */}
              <div className="border border-[#E2EBF8] bg-[#F8FBFF] rounded-2xl p-3 space-y-2">
                <div className="text-xs font-medium text-[#1E293B]">Stempel Sekolah (Opsional)</div>
                <div className="h-16 bg-[#FFFFFF] border border-dashed border-[#E2EBF8] rounded-xl flex items-center justify-center overflow-hidden relative">
                  {form.stempelDataUrl ? (
                    <>
                      <img
                        src={form.stempelDataUrl}
                        alt="Stempel Sekolah"
                        className={`max-h-14 object-contain transition-opacity ${
                          form.showBuiltInStamp ? 'opacity-100' : 'opacity-35'
                        }`}
                      />
                      {!form.showBuiltInStamp && (
                        <span className="absolute bottom-1 right-1 px-1.5 py-0.5 text-[9px] font-semibold bg-[#EBF2FC] text-[#64748B] rounded-md">
                          Nonaktif
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-[11px] text-[#64748B]">
                      {form.showBuiltInStamp ? 'Stempel Digital Aktif' : 'Nonaktif (Opsional)'}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <label className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-medium text-[#6D28D9] bg-[#EDE9FE] hover:bg-[#DDD6FE] rounded-xl cursor-pointer transition-colors">
                    <Upload className="w-3 h-3 text-[#6C63FF]" />
                    Unggah
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleImageUpload('stempelDataUrl', e.target.files?.[0])}
                      className="hidden"
                    />
                  </label>
                  {form.stempelDataUrl && (
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, stempelDataUrl: '' }))}
                      className="p-1.5 text-[#BE185D] hover:bg-[#FCE7F3] rounded-xl cursor-pointer"
                      title="Hapus Stempel"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            <label className="inline-flex items-start gap-2 text-xs text-[#1E293B] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={form.showBuiltInStamp}
                onChange={(e) =>
                  setForm((p) => ({ ...p, showBuiltInStamp: e.target.checked }))
                }
                className="mt-0.5 rounded border-[#E2EBF8] accent-[#6C63FF] cursor-pointer"
              />
              <span>
                <span className="font-medium text-[#1E293B]">Tampilkan Stempel Resmi</span>{' '}
                <span className="text-[#64748B]">
                  (opsional — default nonaktif; aktifkan jika ingin stempel muncul otomatis di pratinjau &amp; Download PDF)
                </span>
              </span>
            </label>
          </div>

          {/* Cloud Sync & Multi-Device Workspace Settings */}
          <div className="pt-4 border-t border-[#E4ECF7] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-[#1E293B] flex items-center gap-1.5">
                  {cloudUser ? (
                    <Cloud className="w-4 h-4 text-[#15803D]" />
                  ) : (
                    <CloudOff className="w-4 h-4 text-[#64748B]" />
                  )}
                  Sinkronisasi Cloud Real-Time (Firebase Firestore)
                </h3>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  Login dengan akun Google yang sama di komputer kantor dan laptop rumah agar data
                  otomatis tersinkron berdasarkan waktu edit terakhir (<code>last_updated</code>).
                </p>
              </div>
              <span
                className={`px-2.5 py-1 text-[11px] font-medium border rounded-xl font-mono-tabular ${
                  cloudSyncState === 'synced'
                    ? 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]'
                    : cloudSyncState === 'syncing'
                      ? 'bg-[#EDE9FE] text-[#6D28D9] border-[#DDD6FE]'
                      : cloudSyncState === 'error'
                        ? 'bg-[#FCE7F3] text-[#BE185D] border-[#FBCFE8]'
                        : 'bg-[#F8FBFF] text-[#64748B] border-[#E2EBF8]'
                }`}
              >
                {cloudSyncState === 'synced'
                  ? 'Real-Time Aktif (onSnapshot)'
                  : cloudSyncState === 'syncing'
                    ? 'Menyinkronkan...'
                    : cloudSyncState === 'error'
                      ? 'Gangguan Sync'
                      : 'Mode Lokal (Offline Fallback)'}
              </span>
            </div>

            <div className="bg-[#F8FBFF] border border-[#E2EBF8] rounded-2xl p-3.5 space-y-3">
              {cloudUser ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs space-y-0.5">
                    <div className="font-semibold text-[#1E293B]">
                      {cloudUser.displayName || 'Akun Google Terhubung'}
                    </div>
                    <div className="text-[11px] text-[#64748B]">
                      {cloudUser.email}
                      {lastSyncedAt
                        ? ` · Terakhir sinkron: ${new Date(lastSyncedAt).toLocaleTimeString('id-ID')}`
                        : ''}
                    </div>
                    {lastEditInfo && (
                      <div className="text-[11px] text-[#6C63FF] font-medium">
                        Pembaruan terakhir: {lastEditInfo.updatedBy} ·{' '}
                        {new Date(lastEditInfo.updatedAt).toLocaleString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSyncNow()}
                      disabled={cloudSyncState === 'syncing'}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#6D28D9] bg-[#EDE9FE] hover:bg-[#DDD6FE] border border-[#DDD6FE] rounded-xl cursor-pointer disabled:opacity-60 transition-colors"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          cloudSyncState === 'syncing' ? 'animate-spin' : ''
                        }`}
                      />
                      Sinkronkan Sekarang
                    </button>
                    <button
                      type="button"
                      onClick={() => onForcePushLocalToCloud()}
                      disabled={cloudSyncState === 'syncing'}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E293B] bg-[#FFFFFF] hover:bg-[#F4F8FE] border border-[#E2EBF8] rounded-xl cursor-pointer disabled:opacity-60 transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#6C63FF]" />
                      Upload Data Lokal ke Cloud
                    </button>
                    <button
                      type="button"
                      onClick={() => onSignOutGoogle()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#BE185D] bg-[#FCE7F3] hover:bg-[#FBCFE8] border border-[#FBCFE8] rounded-xl cursor-pointer transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Keluar
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-[#64748B]">
                    Saat ini perubahan disimpan lokal di browser (IndexedDB). Masuk dengan Google
                    untuk mengaktifkan sinkronisasi real-time lintas perangkat.
                  </div>
                  <button
                    type="button"
                    onClick={() => onSignInGoogle()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#6C63FF] to-[#7B74FF] hover:from-[#5A52E8] hover:to-[#6C63FF] rounded-xl cursor-pointer whitespace-nowrap soft-cta-shadow"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    Login Akun Google
                  </button>
                </div>
              )}

              <div className="pt-2 border-t border-[#E4ECF7] text-[11px] text-[#64748B] leading-relaxed space-y-1">
                <div>
                  <strong>Info Konfigurasi:</strong> Proyek Firebase aktif:{' '}
                  <code className="font-mono-tabular text-[#1E293B]">
                    {firebaseConfig.projectId}
                  </code>{' '}
                  — Database Firestore:{' '}
                  <code className="font-mono-tabular text-[#1E293B]">(default)</code>. Setiap
                  dataset (Siswa, DUDI, CQ, Jurusan, Surat, Lampiran, Log, Kop Surat) membandingkan{' '}
                  <code className="font-mono-tabular">last_updated</code> secara otomatis sehingga
                  versi edit terbaru selalu menang saat berpindah perangkat.
                </div>
                <div className="text-[#64748B]/90">
                  Pastikan di Firebase Console proyek <code className="font-mono-tabular">{firebaseConfig.projectId}</code>: Cloud Firestore <code className="font-mono-tabular">(default)</code> aktif, Authentication Google Sign-In aktif (beserta Authorized Domains aplikasi), dan Security Rules sudah diterapkan.
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between px-5 py-4 border-t border-[#E4ECF7] bg-[#F8FBFF]">
          <button
            type="button"
            onClick={() => {
              setAspectRatio(74 / 86);
              setForm({ ...DEFAULT_SETTINGS });
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#64748B] hover:text-[#1E293B] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Pengaturan Default
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#1E293B] bg-[#FFFFFF] border border-[#E2EBF8] hover:bg-[#F4F8FE] rounded-xl cursor-pointer transition-colors"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => {
                onSave(form);
                onClose();
              }}
              className="px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#6C63FF] to-[#7B74FF] hover:from-[#5A52E8] hover:to-[#6C63FF] rounded-xl cursor-pointer soft-cta-shadow"
            >
              Simpan Pengaturan
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
