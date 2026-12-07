import React, { useMemo, useState } from 'react';
import { History, Search, Trash2 } from 'lucide-react';
import { ChangeLogAction, ChangeLogEntity, ChangeLogEntry } from '../types';
import { formatLogTimestamp } from '../utils/changeLog';
import { normalizeText, parseIndoDate } from '../utils/formatters';
import { ConfirmDialog } from './ConfirmDialog';
import { IndoDateInput } from './IndoDateInput';

interface ChangeLogTabProps {
  logs: ChangeLogEntry[];
  onClearLogs: () => void;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const ACTION_LABELS: Record<ChangeLogAction, string> = {
  CREATE: 'DIBUAT',
  UPDATE: 'DIEDIT',
  DELETE: 'DIHAPUS',
  IMPORT: 'IMPORT',
};

const ACTION_STYLES: Record<ChangeLogAction, string> = {
  CREATE: 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]',
  UPDATE: 'bg-[#EDE9FE] text-[#6D28D9] border-[#DDD6FE]',
  DELETE: 'bg-[#FCE7F3] text-[#BE185D] border-[#FBCFE8]',
  IMPORT: 'bg-[#FEF9C3] text-[#A16207] border-[#FEF08A]',
};

const ENTITY_LABELS: Record<ChangeLogEntity, string> = {
  surat: 'Database Surat',
  lampiran: 'Database Lampiran',
  batch: 'Surat & Lampiran',
  ploting: 'Ploting & Timetable PKL',
};

export const ChangeLogTab: React.FC<ChangeLogTabProps> = ({
  logs,
  onClearLogs,
  onNotify,
}) => {
  const [filterAction, setFilterAction] = useState<'SEMUA' | ChangeLogAction>('SEMUA');
  const [filterEntity, setFilterEntity] = useState<'SEMUA' | ChangeLogEntity>('SEMUA');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const filteredLogs = useMemo(() => {
    const q = normalizeText(searchQuery);
    const targetDate = filterDate ? parseIndoDate(filterDate) : null;

    return logs.filter((entry) => {
      const matchAction = filterAction === 'SEMUA' || entry.action === filterAction;
      const matchEntity = filterEntity === 'SEMUA' || entry.entity === filterEntity;
      if (!matchAction || !matchEntity) return false;

      if (filterDate && targetDate) {
        const entryDate = new Date(entry.timestamp);
        if (
          isNaN(entryDate.getTime()) ||
          entryDate.getFullYear() !== targetDate.getFullYear() ||
          entryDate.getMonth() !== targetDate.getMonth() ||
          entryDate.getDate() !== targetDate.getDate()
        ) {
          return false;
        }
      }

      const matchQuery =
        !q ||
        normalizeText(entry.summary).includes(q) ||
        normalizeText(entry.detail).includes(q) ||
        normalizeText(entry.source).includes(q) ||
        normalizeText(entry.updatedBy || '').includes(q);
      return matchQuery;
    });
  }, [logs, filterAction, filterEntity, searchQuery, filterDate]);

  const counts = useMemo(() => {
    let created = 0;
    let updated = 0;
    let deleted = 0;
    logs.forEach((l) => {
      if (l.action === 'CREATE') created += 1;
      else if (l.action === 'UPDATE') updated += 1;
      else if (l.action === 'DELETE') deleted += 1;
    });
    return { created, updated, deleted };
  }, [logs]);

  return (
    <div className="space-y-4">
      {/* Header & Summary Strip */}
      <section className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl p-5 soft-shadow">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#1E293B] flex items-center gap-2">
              <History className="w-4 h-4 text-[#6C63FF]" />
              Log Riwayat Perubahan Database Surat &amp; Lampiran
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Mencatat otomatis waktu, sumber, dan rincian setiap kali data surat atau lampiran dibuat, diedit, dihapus, atau diimpor.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-4 text-xs border border-[#E2EBF8] bg-[#F8FBFF] rounded-xl px-3.5 py-2 font-mono-tabular">
              <span>
                Dibuat: <strong className="text-[#15803D]">{counts.created}</strong>
              </span>
              <span className="text-[#E2EBF8]">|</span>
              <span>
                Diedit: <strong className="text-[#6D28D9]">{counts.updated}</strong>
              </span>
              <span className="text-[#E2EBF8]">|</span>
              <span>
                Dihapus: <strong className="text-[#BE185D]">{counts.deleted}</strong>
              </span>
            </div>

            {logs.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#BE185D] bg-[#FCE7F3] hover:bg-[#FBCFE8] border border-[#FBCFE8] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Bersihkan Log
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Filter & Log Table */}
      <section className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl overflow-hidden soft-shadow">
        <div className="p-4 border-b border-[#E4ECF7] bg-[#F8FBFF] flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-2.5 flex-1">
            <div className="w-full sm:w-40">
              <label className="block text-xs font-medium text-[#1E293B] mb-1">
                Filter Aksi
              </label>
              <select
                value={filterAction}
                onChange={(e) => setFilterAction(e.target.value as 'SEMUA' | ChangeLogAction)}
                className="w-full px-3 py-2 text-xs bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
              >
                <option value="SEMUA">Semua Aksi</option>
                <option value="CREATE">Dibuat (CREATE)</option>
                <option value="UPDATE">Diedit (UPDATE)</option>
                <option value="DELETE">Dihapus (DELETE)</option>
                <option value="IMPORT">Import Excel</option>
              </select>
            </div>

            <div className="w-full sm:w-44">
              <label className="block text-xs font-medium text-[#1E293B] mb-1">
                Kategori Data
              </label>
              <select
                value={filterEntity}
                onChange={(e) => setFilterEntity(e.target.value as 'SEMUA' | ChangeLogEntity)}
                className="w-full px-3 py-2 text-xs bg-[#FFFFFF] text-[#1E293B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
              >
                <option value="SEMUA">Semua Data</option>
                <option value="surat">Database Surat</option>
                <option value="lampiran">Database Lampiran</option>
                <option value="batch">Surat &amp; Lampiran</option>
                <option value="ploting">Ploting &amp; Timetable PKL</option>
              </select>
            </div>

            <div className="flex-1 min-w-[200px]">
              <label className="block text-xs font-medium text-[#1E293B] mb-1">
                Cari Riwayat Perubahan
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama DUDI, siswa, nomor surat, atau kolom yang berubah..."
                  className="w-full pl-8 pr-3 py-2 text-xs bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
                />
              </div>
            </div>

            <div className="w-full sm:w-56">
              <IndoDateInput
                label="Filter Tanggal Log"
                value={filterDate}
                onChange={setFilterDate}
                placeholder="Pilih tanggal kalender..."
                allowClear
                compact
              />
            </div>
          </div>

          <span className="text-xs text-[#64748B] font-mono-tabular py-2">
            {filteredLogs.length} / {logs.length} entri
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E2EBF8] bg-[#EBF2FC] text-[#1E293B] font-semibold">
                <th className="py-2.5 px-4 whitespace-nowrap w-44">Waktu</th>
                <th className="py-2.5 px-3 whitespace-nowrap w-24">Aksi</th>
                <th className="py-2.5 px-3 whitespace-nowrap w-40">Target &amp; Sumber</th>
                <th className="py-2.5 px-4">Ringkasan &amp; Rincian Perubahan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4ECF7]">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-12 text-center text-[#64748B]">
                    {logs.length === 0
                      ? 'Belum ada aktivitas perubahan tercatat. Setiap penambahan, pengeditan, atau penghapusan surat dan lampiran akan otomatis muncul di sini.'
                      : 'Tidak ada log perubahan yang sesuai dengan filter atau pencarian.'}
                  </td>
                </tr>
              ) : (
                filteredLogs.map((entry, idx) => (
                  <tr
                    key={entry.id}
                    className={`hover:bg-[#F4F8FE] align-top transition-colors ${
                      idx % 2 === 1 ? 'bg-[#F8FBFF]/60' : 'bg-[#FFFFFF]'
                    }`}
                  >
                    <td className="py-3 px-4 whitespace-nowrap font-mono-tabular text-[11px] text-[#64748B]">
                      {formatLogTimestamp(entry.timestamp)}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 text-[11px] font-semibold border rounded-lg ${
                          ACTION_STYLES[entry.action]
                        }`}
                      >
                        {ACTION_LABELS[entry.action]}
                      </span>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="font-medium text-[#1E293B]">
                        {ENTITY_LABELS[entry.entity]}
                      </div>
                      <div className="text-[11px] text-[#64748B]">{entry.source}</div>
                      {entry.updatedBy && (
                        <div className="text-[10.5px] text-[#6C63FF] font-medium mt-0.5">
                          Oleh: {entry.updatedBy}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#1E293B]">{entry.summary}</div>
                      {entry.detail && (
                        <div className="text-[11px] text-[#64748B] mt-0.5 leading-relaxed">
                          {entry.detail}
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <ConfirmDialog
        isOpen={confirmClear}
        title="Bersihkan Log Riwayat Perubahan"
        message={`Apakah Anda yakin ingin menghapus seluruh ${logs.length} catatan log riwayat perubahan? Data surat dan lampiran yang tersimpan tidak akan terpengaruh.`}
        confirmLabel="Ya, Bersihkan Log"
        onConfirm={() => {
          onClearLogs();
          setConfirmClear(false);
          onNotify('Log riwayat perubahan telah dibersihkan.', 'info');
        }}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
};
