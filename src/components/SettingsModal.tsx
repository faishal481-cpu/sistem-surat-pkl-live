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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2B1D14]/45 p-4 no-print">
      <div className="bg-[#FBF7F2] border border-[#DFD0BE] rounded-2xl shadow-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 bg-[#E9DCCB] border-b border-[#DFD0BE]">
          <div>
            <h2 className="text-base font-semibold text-[#2B1D14]">
              Pengaturan Kop Surat, Kepala Sekolah &amp; Tanda Tangan
            </h2>
            <p className="text-xs text-[#8C7B6B] mt-0.5">
              Konfigurasi Kop Surat (ukuran &amp; posisi logo manual) diterapkan langsung pada cetak dan PDF.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#8C7B6B] hover:text-[#2B1D14] rounded-lg hover:bg-[#EFE4D6] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-6 bg-[#F6EFE6]/50">
          {/* Interactive Kop Surat Logo Position & Size Customizer */}
          <div className="border border-[#DFD0BE] rounded-xl bg-[#E9DCCB]/45 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-[#2B1D14] flex items-center gap-1.5">
                  <Move className="w-3.5 h-3.5 text-[#A8643A]" />
                  Kustomisasi Posisi &amp; Ukuran Logo Kop Surat (Drag &amp; Drop atau Presisi)
                </h3>
                <p className="text-[11px] text-[#8C7B6B] mt-0.5">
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
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#2B1D14] bg-[#FBF7F2] hover:bg-[#EFE4D6] border border-[#DFD0BE] rounded-lg cursor-pointer"
              >
                <RotateCcw className="w-3 h-3 text-[#A8643A]" />
                Reset Posisi &amp; Ukuran
              </button>
            </div>

            {/* Interactive Kop Surat Preview Stage (Keep pure white official paper) */}
            <div className="bg-white border border-[#DFD0BE] rounded-xl p-4 overflow-hidden select-none">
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
                          ? 'border-[#A8643A] bg-[#EFE4D6]/40 ring-2 ring-[#A8643A]/30'
                          : 'border-dashed border-[#A8643A]/60 hover:border-[#A8643A]'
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
              <div className="text-center text-[11px] text-[#8C7B6B] mt-1 font-mono-tabular">
                Ukuran: {logoW}×{logoH} px ({pxToMm(logoW)}×{pxToMm(logoH)} mm) · Posisi X:{' '}
                {logoX >= 0 ? `+${logoX}` : logoX} px, Y: {logoY >= 0 ? `+${logoY}` : logoY} px
              </div>
            </div>

            {/* Precision Sliders & Numeric Inputs */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-[#FBF7F2] border border-[#DFD0BE] rounded-xl p-3.5">
              {/* Size Controls */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#2B1D14]">
                    Ukuran Logo Manual
                  </span>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-[#8C7B6B] cursor-pointer">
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
                        className="rounded border-[#DFD0BE] accent-[#A8643A]"
                      />
                      Kunci Rasio
                    </label>
                    <div className="inline-flex rounded-lg border border-[#DFD0BE] overflow-hidden text-[11px]">
                      <button
                        type="button"
                        onClick={() => setSizeUnit('px')}
                        className={`px-2 py-0.5 cursor-pointer ${
                          sizeUnit === 'px'
                            ? 'bg-[#A8643A] text-[#F6EFE6] font-semibold'
                            : 'bg-[#F6EFE6] text-[#8C7B6B]'
                        }`}
                      >
                        px
                      </button>
                      <button
                        type="button"
                        onClick={() => setSizeUnit('mm')}
                        className={`px-2 py-0.5 cursor-pointer ${
                          sizeUnit === 'mm'
                            ? 'bg-[#A8643A] text-[#F6EFE6] font-semibold'
                            : 'bg-[#F6EFE6] text-[#8C7B6B]'
                        }`}
                      >
                        mm
                      </button>
                    </div>
                  </div>
                </div>

                {/* Width */}
                <div>
                  <div className="flex items-center justify-between text-[11px] text-[#8C7B6B] mb-1">
                    <span>Lebar Logo ({sizeUnit})</span>
                    <span className="font-mono-tabular text-[#8C7B6B]">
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
                      className="flex-1 accent-[#A8643A] cursor-pointer"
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
                      className="w-20 px-2 py-1 text-xs bg-[#FBF7F2] text-[#2B1D14] border border-[#DFD0BE] rounded-lg font-mono-tabular text-right focus:outline-none focus:border-[#A8643A]"
                    />
                  </div>
                </div>

                {/* Height */}
                <div>
                  <div className="flex items-center justify-between text-[11px] text-[#8C7B6B] mb-1">
                    <span>Tinggi Logo ({sizeUnit})</span>
                    <span className="font-mono-tabular text-[#8C7B6B]">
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
                      className="flex-1 accent-[#A8643A] cursor-pointer"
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
                      className="w-20 px-2 py-1 text-xs bg-[#FBF7F2] text-[#2B1D14] border border-[#DFD0BE] rounded-lg font-mono-tabular text-right focus:outline-none focus:border-[#A8643A]"
                    />
                  </div>
                </div>
              </div>

              {/* Position X/Y Controls */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#2B1D14]">
                    Koordinat Posisi Logo (X / Y)
                  </span>
                  <span className="text-[11px] text-[#8C7B6B]">
                    Geser kiri-kanan &amp; atas-bawah
                  </span>
                </div>

                {/* Offset X */}
                <div>
                  <div className="flex items-center justify-between text-[11px] text-[#8C7B6B] mb-1">
                    <span>Posisi Horizontal (X)</span>
                    <span className="font-mono-tabular text-[#8C7B6B]">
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
                      className="flex-1 accent-[#A8643A] cursor-pointer"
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
                      className="w-20 px-2 py-1 text-xs bg-[#FBF7F2] text-[#2B1D14] border border-[#DFD0BE] rounded-lg font-mono-tabular text-right focus:outline-none focus:border-[#A8643A]"
                    />
                  </div>
                </div>

                {/* Offset Y */}
                <div>
                  <div className="flex items-center justify-between text-[11px] text-[#8C7B6B] mb-1">
                    <span>Posisi Vertikal (Y)</span>
                    <span className="font-mono-tabular text-[#8C7B6B]">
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
                      className="flex-1 accent-[#A8643A] cursor-pointer"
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
                      className="w-20 px-2 py-1 text-xs bg-[#FBF7F2] text-[#2B1D14] border border-[#DFD0BE] rounded-lg font-mono-tabular text-right focus:outline-none focus:border-[#A8643A]"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Text Kop Surat & Kepala Sekolah */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#2B1D14] mb-1">
                Pemerintah Provinsi
              </label>
              <input
                type="text"
                value={form.provinsi}
                onChange={(e) => setForm((p) => ({ ...p, provinsi: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-[#FBF7F2] text-[#2B1D14] border border-[#DFD0BE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A8643A]/20 focus:border-[#A8643A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#2B1D14] mb-1">Dinas</label>
              <input
                type="text"
                value={form.dinas}
                onChange={(e) => setForm((p) => ({ ...p, dinas: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-[#FBF7F2] text-[#2B1D14] border border-[#DFD0BE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A8643A]/20 focus:border-[#A8643A]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#2B1D14] mb-1">Nama Sekolah</label>
              <input
                type="text"
                value={form.namaSekolah}
                onChange={(e) => setForm((p) => ({ ...p, namaSekolah: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-[#FBF7F2] text-[#2B1D14] border border-[#DFD0BE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A8643A]/20 focus:border-[#A8643A]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#2B1D14] mb-1">
                Alamat Kop Surat
              </label>
              <input
                type="text"
                value={form.alamat}
                onChange={(e) => setForm((p) => ({ ...p, alamat: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-[#FBF7F2] text-[#2B1D14] border border-[#DFD0BE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A8643A]/20 focus:border-[#A8643A]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#2B1D14] mb-1">
                Telepon / Fax / Email
              </label>
              <input
                type="text"
                value={form.kontak}
                onChange={(e) => setForm((p) => ({ ...p, kontak: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-[#FBF7F2] text-[#2B1D14] border border-[#DFD0BE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A8643A]/20 focus:border-[#A8643A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#2B1D14] mb-1">
                Kota Penetapan Surat
              </label>
              <input
                type="text"
                value={form.tempatSurat}
                onChange={(e) => setForm((p) => ({ ...p, tempatSurat: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-[#FBF7F2] text-[#2B1D14] border border-[#DFD0BE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A8643A]/20 focus:border-[#A8643A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#2B1D14] mb-1">Tahun PKL</label>
              <input
                type="text"
                value={form.tahunPkl}
                onChange={(e) => setForm((p) => ({ ...p, tahunPkl: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-[#FBF7F2] text-[#2B1D14] border border-[#DFD0BE] rounded-lg font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#A8643A]/20 focus:border-[#A8643A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#2B1D14] mb-1">
                Nama Kepala Sekolah
              </label>
              <input
                type="text"
                value={form.kepalaSekolah}
                onChange={(e) => setForm((p) => ({ ...p, kepalaSekolah: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-[#FBF7F2] text-[#2B1D14] border border-[#DFD0BE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A8643A]/20 focus:border-[#A8643A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#2B1D14] mb-1">
                Pangkat / Golongan
              </label>
              <input
                type="text"
                value={form.pangkat}
                onChange={(e) => setForm((p) => ({ ...p, pangkat: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-[#FBF7F2] text-[#2B1D14] border border-[#DFD0BE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A8643A]/20 focus:border-[#A8643A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#2B1D14] mb-1">
                NIP Kepala Sekolah
              </label>
              <input
                type="text"
                value={form.nip}
                onChange={(e) => setForm((p) => ({ ...p, nip: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-[#FBF7F2] text-[#2B1D14] border border-[#DFD0BE] rounded-lg font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#A8643A]/20 focus:border-[#A8643A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#2B1D14] mb-1">
                Teks Lampiran
              </label>
              <input
                type="text"
                value={form.lampiranText}
                onChange={(e) => setForm((p) => ({ ...p, lampiranText: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-[#FBF7F2] text-[#2B1D14] border border-[#DFD0BE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A8643A]/20 focus:border-[#A8643A]"
              />
            </div>
          </div>

          {/* Asset Uploads */}
          <div className="pt-4 border-t border-[#DFD0BE] space-y-4">
            <h3 className="text-xs font-semibold text-[#2B1D14]">
              Aset Visual Dokumen (Opsional — PNG Transparan Disarankan)
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* Custom Logo */}
              <div className="border border-[#DFD0BE] bg-[#FBF7F2] rounded-xl p-3 space-y-2">
                <div className="text-xs font-medium text-[#2B1D14]">Logo Kop Surat</div>
                <div className="h-16 bg-[#F6EFE6] border border-dashed border-[#DFD0BE] rounded-lg flex items-center justify-center overflow-hidden">
                  {form.logoDataUrl ? (
                    <img
                      src={form.logoDataUrl}
                      alt="Logo Kop"
                      className="max-h-14 object-contain"
                    />
                  ) : (
                    <span className="text-[11px] text-[#8C7B6B]">Default Vektor Jatim</span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <label className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-medium text-[#2B1D14] bg-[#E9DCCB] hover:bg-[#EFE4D6] rounded-lg cursor-pointer">
                    <Upload className="w-3 h-3 text-[#A8643A]" />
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
                      className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                      title="Hapus Logo Kustom"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Custom Signature */}
              <div className="border border-[#DFD0BE] bg-[#FBF7F2] rounded-xl p-3 space-y-2">
                <div className="text-xs font-medium text-[#2B1D14]">Tanda Tangan (TTD)</div>
                <div className="h-16 bg-[#F6EFE6] border border-dashed border-[#DFD0BE] rounded-lg flex items-center justify-center overflow-hidden">
                  {form.ttdDataUrl ? (
                    <img
                      src={form.ttdDataUrl}
                      alt="TTD Kepala Sekolah"
                      className="max-h-14 object-contain"
                    />
                  ) : (
                    <span className="text-[11px] text-[#8C7B6B]">Ruang Kosong TTD Basah</span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <label className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-medium text-[#2B1D14] bg-[#E9DCCB] hover:bg-[#EFE4D6] rounded-lg cursor-pointer">
                    <Upload className="w-3 h-3 text-[#A8643A]" />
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
                      className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                      title="Hapus TTD"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Custom Stamp */}
              <div className="border border-[#DFD0BE] bg-[#FBF7F2] rounded-xl p-3 space-y-2">
                <div className="text-xs font-medium text-[#2B1D14]">Stempel Sekolah (Opsional)</div>
                <div className="h-16 bg-[#F6EFE6] border border-dashed border-[#DFD0BE] rounded-lg flex items-center justify-center overflow-hidden relative">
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
                        <span className="absolute bottom-1 right-1 px-1.5 py-0.5 text-[9px] font-semibold bg-[#E9DCCB] text-[#2B1D14] rounded">
                          Nonaktif
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-[11px] text-[#8C7B6B]">
                      {form.showBuiltInStamp ? 'Stempel Digital Aktif' : 'Nonaktif (Opsional)'}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <label className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-medium text-[#2B1D14] bg-[#E9DCCB] hover:bg-[#EFE4D6] rounded-lg cursor-pointer">
                    <Upload className="w-3 h-3 text-[#A8643A]" />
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
                      className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                      title="Hapus Stempel"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            <label className="inline-flex items-start gap-2 text-xs text-[#2B1D14] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={form.showBuiltInStamp}
                onChange={(e) =>
                  setForm((p) => ({ ...p, showBuiltInStamp: e.target.checked }))
                }
                className="mt-0.5 rounded border-[#DFD0BE] accent-[#A8643A] cursor-pointer"
              />
              <span>
                <span className="font-medium text-[#2B1D14]">Tampilkan Stempel Resmi</span>{' '}
                <span className="text-[#8C7B6B]">
                  (opsional — default nonaktif; aktifkan jika ingin stempel muncul otomatis di pratinjau &amp; Download PDF)
                </span>
              </span>
            </label>
          </div>

          {/* Cloud Sync & Multi-Device Workspace Settings */}
          <div className="pt-4 border-t border-[#DFD0BE] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-[#2B1D14] flex items-center gap-1.5">
                  {cloudUser ? (
                    <Cloud className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <CloudOff className="w-4 h-4 text-[#8C7B6B]" />
                  )}
                  Sinkronisasi Cloud Real-Time (Firebase Firestore)
                </h3>
                <p className="text-[11px] text-[#8C7B6B] mt-0.5">
                  Login dengan akun Google yang sama di komputer kantor dan laptop rumah agar data
                  otomatis tersinkron berdasarkan waktu edit terakhir (<code>last_updated</code>).
                </p>
              </div>
              <span
                className={`px-2 py-1 text-[11px] font-medium border rounded-lg font-mono-tabular ${
                  cloudSyncState === 'synced'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : cloudSyncState === 'syncing'
                      ? 'bg-[#EFE4D6] text-[#8E512D] border-[#A8643A]/40'
                      : cloudSyncState === 'error'
                        ? 'bg-red-50 text-red-800 border-red-200'
                        : 'bg-[#E9DCCB] text-[#2B1D14] border-[#DFD0BE]'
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

            <div className="bg-[#FBF7F2] border border-[#DFD0BE] rounded-xl p-3.5 space-y-3">
              {cloudUser ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs space-y-0.5">
                    <div className="font-semibold text-[#2B1D14]">
                      {cloudUser.displayName || 'Akun Google Terhubung'}
                    </div>
                    <div className="text-[11px] text-[#8C7B6B]">
                      {cloudUser.email}
                      {lastSyncedAt
                        ? ` · Terakhir sinkron: ${new Date(lastSyncedAt).toLocaleTimeString('id-ID')}`
                        : ''}
                    </div>
                    {lastEditInfo && (
                      <div className="text-[11px] text-[#8E512D] font-medium">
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
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#8E512D] bg-[#F6EFE6] hover:bg-[#EFE4D6] border border-[#DFD0BE] rounded-lg cursor-pointer disabled:opacity-60"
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
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#2B1D14] bg-[#FBF7F2] hover:bg-[#EFE4D6] border border-[#DFD0BE] rounded-lg cursor-pointer disabled:opacity-60"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#A8643A]" />
                      Upload Data Lokal ke Cloud
                    </button>
                    <button
                      type="button"
                      onClick={() => onSignOutGoogle()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Keluar
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-[#8C7B6B]">
                    Saat ini perubahan disimpan lokal di browser (IndexedDB). Masuk dengan Google
                    untuk mengaktifkan sinkronisasi real-time lintas perangkat.
                  </div>
                  <button
                    type="button"
                    onClick={() => onSignInGoogle()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#F6EFE6] bg-[#A8643A] hover:bg-[#8E512D] rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    Login Akun Google
                  </button>
                </div>
              )}

              <div className="pt-2 border-t border-[#DFD0BE] text-[11px] text-[#8C7B6B] leading-relaxed space-y-1">
                <div>
                  <strong>Info Konfigurasi:</strong> Proyek Firebase aktif:{' '}
                  <code className="font-mono-tabular text-[#2B1D14]">
                    {firebaseConfig.projectId}
                  </code>{' '}
                  — Database Firestore:{' '}
                  <code className="font-mono-tabular text-[#2B1D14]">(default)</code>. Setiap
                  dataset (Siswa, DUDI, CQ, Jurusan, Surat, Lampiran, Log, Kop Surat) membandingkan{' '}
                  <code className="font-mono-tabular">last_updated</code> secara otomatis sehingga
                  versi edit terbaru selalu menang saat berpindah perangkat.
                </div>
                <div className="text-[#8C7B6B]/85">
                  Pastikan di Firebase Console proyek <code className="font-mono-tabular">{firebaseConfig.projectId}</code>: Cloud Firestore <code className="font-mono-tabular">(default)</code> aktif, Authentication Google Sign-In aktif (beserta Authorized Domains aplikasi), dan Security Rules sudah diterapkan.
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between px-5 py-4 border-t border-[#DFD0BE] bg-[#E9DCCB]/75">
          <button
            type="button"
            onClick={() => {
              setAspectRatio(74 / 86);
              setForm({ ...DEFAULT_SETTINGS });
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#8C7B6B] hover:text-[#2B1D14] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Pengaturan Default
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#2B1D14] bg-[#FBF7F2] border border-[#DFD0BE] hover:bg-[#EFE4D6] rounded-lg cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => {
                onSave(form);
                onClose();
              }}
              className="px-4 py-2 text-xs font-semibold text-[#F6EFE6] bg-[#A8643A] hover:bg-[#8E512D] rounded-lg cursor-pointer shadow-xs"
            >
              Simpan Pengaturan
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
