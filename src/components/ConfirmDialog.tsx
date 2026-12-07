import React from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  title,
  message,
  confirmLabel = 'Ya, Hapus Semua',
  onConfirm,
  onCancel,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E293B]/35 backdrop-blur-[2px] p-4 no-print"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl soft-shadow w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#F8FBFF] border-b border-[#E4ECF7]">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#1E293B]">
            <span className="w-7 h-7 rounded-xl bg-[#FCE7F3] text-[#BE185D] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4 shrink-0" />
            </span>
            <span>{title}</span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 text-[#64748B] hover:text-[#1E293B] hover:bg-[#EEF4FC] rounded-xl cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-5 py-4 text-xs sm:text-sm text-[#1E293B]/90 leading-relaxed">
          {message}
        </div>
        <div className="px-5 py-3.5 bg-[#F8FBFF] border-t border-[#E4ECF7] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs font-medium text-[#1E293B] bg-[#FFFFFF] border border-[#E2EBF8] hover:bg-[#F4F8FE] rounded-xl cursor-pointer transition-colors"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-2 text-xs font-semibold text-white bg-rose-500 hover:bg-rose-600 rounded-xl cursor-pointer transition-colors"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
