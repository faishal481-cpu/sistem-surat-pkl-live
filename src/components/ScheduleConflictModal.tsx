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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2B1D14]/45 p-4 no-print"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-[#FBF7F2] border border-[#DFD0BE] rounded-xl shadow-xl w-full max-w-xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#DFD0BE] bg-[#E9DCCB]">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#2B1D14]">
            <AlertTriangle className="w-4 h-4 text-[#A8643A] shrink-0" />
            <span>Peringatan Bentrok Jadwal PKL Siswa</span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 text-[#8C7B6B] hover:text-[#2B1D14] hover:bg-[#EFE4D6] rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs text-[#2B1D14]/90">
          <p className="leading-relaxed">
            Ditemukan <strong>{conflicts.length}</strong> jadwal PKL yang tumpang tindih dengan
            penempatan di <strong>{targetDudi || 'DUDI Tujuan'}</strong> (
            <span className="font-mono-tabular">
              {targetStart} s/d {targetEnd}
            </span>
            ). Siswa yang sama tidak seharusnya ditempatkan di dua tempat pada periode yang
            beririsan:
          </p>

          <div className="border border-[#DFD0BE] rounded-xl divide-y divide-[#DFD0BE] max-h-60 overflow-y-auto bg-[#F6EFE6]">
            {conflicts.map((c, idx) => (
              <div
                key={`${c.existingRecord.id}_${idx}`}
                className="p-3 bg-[#FBF7F2] hover:bg-[#EFE4D6] flex items-start justify-between gap-3 transition-colors"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-[#2B1D14]">
                    {c.siswaName}{' '}
                    {c.nipd && (
                      <span className="font-mono-tabular font-normal text-[#8C7B6B]">
                        ({c.nipd})
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#8C7B6B] mt-0.5">
                    Sudah terdaftar di:{' '}
                    <span className="font-semibold text-[#8E512D]">
                      {c.existingRecord.dudi}
                    </span>{' '}
                    ({c.existingRecord.kota_dudi || '-'}) · {c.existingRecord.gel_pkl}
                  </div>
                </div>
                <div className="shrink-0 text-right font-mono-tabular text-[11px] text-[#8E512D] bg-[#EFE4D6] border border-[#DFD0BE] rounded-lg px-2 py-1 flex items-center gap-1">
                  <CalendarClock className="w-3 h-3 shrink-0" />
                  <span>
                    {c.existingRecord.tanggal_awal_pkl} s/d {c.existingRecord.tanggal_akhir_pkl}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <p className="text-[11px] text-[#8C7B6B]">
            Pilih <strong>&ldquo;Periksa &amp; Ubah&rdquo;</strong> untuk membatalkan penyimpanan
            dan mengganti siswa/tanggal, atau klik <strong>&ldquo;Tetap Simpan&rdquo;</strong> jika
            bentrok jadwal ini memang disengaja.
          </p>
        </div>

        <div className="px-5 py-3.5 bg-[#E9DCCB]/60 border-t border-[#DFD0BE] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs font-semibold text-[#2B1D14] bg-[#FBF7F2] border border-[#DFD0BE] hover:bg-[#EFE4D6] rounded-lg cursor-pointer"
          >
            Periksa &amp; Ubah
          </button>
          <button
            type="button"
            onClick={onProceed}
            className="px-4 py-2 text-xs font-semibold text-[#F6EFE6] bg-[#A8643A] hover:bg-[#8E512D] rounded-lg cursor-pointer"
          >
            Tetap Simpan
          </button>
        </div>
      </div>
    </div>
  );
};
