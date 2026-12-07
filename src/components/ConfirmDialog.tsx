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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2B1D14]/45 p-4 no-print"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-[#FBF7F2] border border-[#DFD0BE] rounded-xl shadow-xl w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#E9DCCB] border-b border-[#DFD0BE]">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#2B1D14]">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{title}</span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 text-[#8C7B6B] hover:text-[#2B1D14] hover:bg-[#EFE4D6] rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-5 py-4 text-xs sm:text-sm text-[#2B1D14]/85 leading-relaxed">
          {message}
        </div>
        <div className="px-5 py-3.5 bg-[#E9DCCB]/60 border-t border-[#DFD0BE] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs font-medium text-[#2B1D14] bg-[#FBF7F2] border border-[#DFD0BE] hover:bg-[#EFE4D6] rounded-lg cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
