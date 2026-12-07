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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E293B]/35 backdrop-blur-[2px] p-4 no-print"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl soft-shadow w-full max-w-xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E4ECF7] bg-[#F8FBFF]">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#1E293B]">
            <span className="w-7 h-7 rounded-xl bg-[#FEF9C3] text-[#A16207] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4 shrink-0" />
            </span>
            <span>Peringatan Bentrok Jadwal PKL Siswa</span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 text-[#64748B] hover:text-[#1E293B] hover:bg-[#EEF4FC] rounded-xl cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs text-[#1E293B]/90">
          <p className="leading-relaxed">
            Ditemukan <strong>{conflicts.length}</strong> jadwal PKL yang tumpang tindih dengan
            penempatan di <strong>{targetDudi || 'DUDI Tujuan'}</strong> (
            <span className="font-mono-tabular">
              {targetStart} s/d {targetEnd}
            </span>
            ). Siswa yang sama tidak seharusnya ditempatkan di dua tempat pada periode yang
            beririsan:
          </p>

          <div className="border border-[#E2EBF8] rounded-2xl divide-y divide-[#E2EBF8] max-h-60 overflow-y-auto bg-[#F8FBFF]">
            {conflicts.map((c, idx) => (
              <div
                key={`${c.existingRecord.id}_${idx}`}
                className="p-3 bg-[#FFFFFF] hover:bg-[#F4F8FE] flex items-start justify-between gap-3 transition-colors"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-[#1E293B]">
                    {c.siswaName}{' '}
                    {c.nipd && (
                      <span className="font-mono-tabular font-normal text-[#64748B]">
                        ({c.nipd})
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#64748B] mt-0.5">
                    Sudah terdaftar di:{' '}
                    <span className="font-semibold text-[#6D28D9]">
                      {c.existingRecord.dudi}
                    </span>{' '}
                    ({c.existingRecord.kota_dudi || '-'}) · {c.existingRecord.gel_pkl}
                  </div>
                </div>
                <div className="shrink-0 text-right font-mono-tabular text-[11px] text-[#0369A1] bg-[#E0F2FE] border border-[#BAE6FD] rounded-xl px-2.5 py-1 flex items-center gap-1">
                  <CalendarClock className="w-3 h-3 shrink-0" />
                  <span>
                    {c.existingRecord.tanggal_awal_pkl} s/d {c.existingRecord.tanggal_akhir_pkl}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <p className="text-[11px] text-[#64748B]">
            Pilih <strong>&ldquo;Periksa &amp; Ubah&rdquo;</strong> untuk membatalkan penyimpanan
            dan mengganti siswa/tanggal, atau klik <strong>&ldquo;Tetap Simpan&rdquo;</strong> jika
            bentrok jadwal ini memang disengaja.
          </p>
        </div>

        <div className="px-5 py-3.5 bg-[#F8FBFF] border-t border-[#E4ECF7] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs font-semibold text-[#1E293B] bg-[#FFFFFF] border border-[#E2EBF8] hover:bg-[#F4F8FE] rounded-xl cursor-pointer transition-colors"
          >
            Periksa &amp; Ubah
          </button>
          <button
            type="button"
            onClick={onProceed}
            className="px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#6C63FF] to-[#7B74FF] hover:from-[#5A52E8] hover:to-[#6C63FF] rounded-xl soft-cta-shadow cursor-pointer transition-colors"
          >
            Tetap Simpan
          </button>
        </div>
      </div>
    </div>
  );
};
