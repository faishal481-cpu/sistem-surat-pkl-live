import React from 'react';
import { AlertTriangle, CalendarClock, X } from 'lucide-react';
import { ScheduleConflictItem } from '../utils/overlapValidation';

interface ScheduleConflictModalProps {
  isOpen: boolean;
  targetDudi: string;
  targetStart: string;
  targetEnd: string;
  conflicts: ScheduleConflictItem[];
  onCancel: () => void;
  onProceed: () => void;
}

export const ScheduleConflictModal: React.FC<ScheduleConflictModalProps> = ({
  isOpen,
  targetDudi,
  targetStart,
  targetEnd,
  conflicts,
  onCancel,
  onProceed,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 no-print"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-amber-300 rounded-lg shadow-xl w-full max-w-xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-amber-200 bg-amber-50">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-950">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Peringatan Bentrok Jadwal PKL Siswa</span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 text-amber-700 hover:text-amber-950 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs text-slate-700">
          <p className="leading-relaxed">
            Ditemukan <strong>{conflicts.length}</strong> jadwal PKL yang tumpang tindih dengan
            penempatan di <strong>{targetDudi || 'DUDI Tujuan'}</strong> (
            <span className="font-mono-tabular">
              {targetStart} s/d {targetEnd}
            </span>
            ). Siswa yang sama tidak seharusnya ditempatkan di dua tempat pada periode yang
            beririsan:
          </p>

          <div className="border border-slate-200 rounded-md divide-y divide-slate-200 max-h-60 overflow-y-auto">
            {conflicts.map((c, idx) => (
              <div
                key={`${c.existingRecord.id}_${idx}`}
                className="p-3 bg-slate-50/70 flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900">
                    {c.siswaName}{' '}
                    {c.nipd && (
                      <span className="font-mono-tabular font-normal text-slate-500">
                        ({c.nipd})
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    Sudah terdaftar di:{' '}
                    <span className="font-semibold text-amber-900">
                      {c.existingRecord.dudi}
                    </span>{' '}
                    ({c.existingRecord.kota_dudi || '-'}) · {c.existingRecord.gel_pkl}
                  </div>
                </div>
                <div className="shrink-0 text-right font-mono-tabular text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1 flex items-center gap-1">
                  <CalendarClock className="w-3 h-3 shrink-0" />
                  <span>
                    {c.existingRecord.tanggal_awal_pkl} s/d {c.existingRecord.tanggal_akhir_pkl}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <p className="text-[11px] text-slate-500">
            Pilih <strong>&ldquo;Periksa &amp; Ubah&rdquo;</strong> untuk membatalkan penyimpanan
            dan mengganti siswa/tanggal, atau klik <strong>&ldquo;Tetap Simpan&rdquo;</strong> jika
            bentrok jadwal ini memang disengaja.
          </p>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            Periksa &amp; Ubah
          </button>
          <button
            type="button"
            onClick={onProceed}
            className="px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md cursor-pointer"
          >
            Tetap Simpan
          </button>
        </div>
      </div>
    </div>
  );
};
