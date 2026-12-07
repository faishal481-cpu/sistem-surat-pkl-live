import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import { AppUpdateInfo, performHardReload } from '../utils/appVersionMonitor';

interface BlockingUpdateModalProps {
  updateInfo: AppUpdateInfo | null;
}

export const BlockingUpdateModal: React.FC<BlockingUpdateModalProps> = ({ updateInfo }) => {
  const [isReloading, setIsReloading] = useState(false);
  const refreshButtonRef = useRef<HTMLButtonElement | null>(null);

  const isOpen = updateInfo !== null;

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Focus the CTA button immediately so keyboard focus leaves any background form input
    const focusTimer = window.setTimeout(() => {
      refreshButtonRef.current?.focus();
    }, 20);

    const handleKeyDownCapture = (e: KeyboardEvent) => {
      const isCtaFocused = document.activeElement === refreshButtonRef.current;
      const isTriggerKey = e.key === 'Enter' || e.key === ' ';
      if (isCtaFocused && isTriggerKey) {
        return;
      }
      // Block Escape, Tab away, Ctrl+B, Ctrl+P, or typing into background inputs
      e.preventDefault();
      e.stopPropagation();
    };

    const handleFocusInCapture = (e: FocusEvent) => {
      if (refreshButtonRef.current && e.target !== refreshButtonRef.current) {
        refreshButtonRef.current.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDownCapture, true);
    document.addEventListener('focusin', handleFocusInCapture, true);

    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDownCapture, true);
      document.removeEventListener('focusin', handleFocusInCapture, true);
    };
  }, [isOpen]);

  if (!updateInfo) return null;

  const handleRefreshClick = async () => {
    if (isReloading) return;
    setIsReloading(true);
    await performHardReload();
  };

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="blocking-update-title"
      aria-describedby="blocking-update-desc"
      className="fixed inset-0 z-[9999] bg-[#2B1D14]/65 backdrop-blur-sm pointer-events-auto flex items-center justify-center p-4 select-none"
    >
      <div
        className="w-full max-w-md bg-[#FBF7F2] border border-[#DFD0BE] rounded-2xl shadow-2xl p-6 sm:p-7 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-4 w-14 h-14 rounded-full bg-[#EFE4D6] border-2 border-[#A8643A]/40 flex items-center justify-center">
          <AlertTriangle className="w-7 h-7 text-[#A8643A]" />
        </div>

        <h2
          id="blocking-update-title"
          className="text-lg font-bold text-[#2B1D14] tracking-tight"
        >
          Pembaruan Sistem Tersedia
        </h2>

        <p
          id="blocking-update-desc"
          className="mt-3 text-sm text-[#8C7B6B] leading-relaxed"
        >
          Aplikasi telah diperbarui (GitHub / Netlify / Firebase). Halaman dikunci
          sementara untuk mencegah kesalahan penyimpanan data. Silakan muat ulang
          (refresh) halaman untuk mengaktifkan kembali aplikasi.
        </p>

        <div className="mt-6">
          <button
            ref={refreshButtonRef}
            type="button"
            disabled={isReloading}
            onClick={handleRefreshClick}
            className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-semibold text-[#F6EFE6] bg-[#A8643A] hover:bg-[#8E512D] disabled:opacity-60 rounded-lg shadow-md transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#A8643A] focus:ring-offset-2"
          >
            {isReloading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Membersihkan Cache &amp; Memuat Ulang...</span>
              </>
            ) : (
              <>
                <RefreshCw className="w-4 h-4" />
                <span>Refresh Website Sekarang</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
