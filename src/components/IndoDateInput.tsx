import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { isoDateToIndo, parseIndoDate } from '../utils/formatters';

interface IndoDateInputProps {
  label: string;
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  prefixCity?: string;
  allowClear?: boolean;
  compact?: boolean;
}

const BULAN_INDO = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const HARI_SINGKAT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export const IndoDateInput: React.FC<IndoDateInputProps> = ({
  label,
  value,
  onChange,
  placeholder = '4 Januari 2027',
  prefixCity,
  allowClear = false,
  compact = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const parsedCurrent = useMemo(() => parseIndoDate(value), [value]);

  const [viewYear, setViewYear] = useState<number>(() =>
    parsedCurrent ? parsedCurrent.getFullYear() : new Date().getFullYear()
  );
  const [viewMonth, setViewMonth] = useState<number>(() =>
    parsedCurrent ? parsedCurrent.getMonth() : new Date().getMonth()
  );

  const openCalendar = () => {
    const target = parseIndoDate(value) || new Date();
    setViewYear(target.getFullYear());
    setViewMonth(target.getMonth());
    setIsOpen(true);
  };

  // Keep calendar month/year synced when opening
  const handleToggleCalendar = () => {
    if (!isOpen) {
      openCalendar();
    } else {
      setIsOpen(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isOpen]);

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();

  const calendarCells = useMemo(() => {
    const cells: Array<number | null> = [];
    for (let i = 0; i < firstWeekday; i++) {
      cells.push(null);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push(d);
    }
    return cells;
  }, [firstWeekday, daysInMonth]);

  const yearOptions = useMemo(() => {
    const current = new Date().getFullYear();
    const minY = Math.min(current - 5, viewYear - 2);
    const maxY = Math.max(current + 5, viewYear + 2);
    const list: number[] = [];
    for (let y = minY; y <= maxY; y++) list.push(y);
    return list;
  }, [viewYear]);

  const handleSelectDay = (day: number) => {
    const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const formatted = isoDateToIndo(iso);
    onChange(prefixCity ? `${prefixCity}, ${formatted}` : formatted);
    setIsOpen(false);
  };

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectToday = () => {
    const now = new Date();
    const iso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;
    const formatted = isoDateToIndo(iso);
    onChange(prefixCity ? `${prefixCity}, ${formatted}` : formatted);
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setIsOpen(false);
  };

  return (
    <div ref={wrapperRef} className="relative">
      {label && (
        <label className="block text-xs font-medium text-[#1E293B] mb-1">{label}</label>
      )}
      <div className="relative flex items-center gap-1.5">
        <div className="relative flex-1 min-w-0">
          <input
            type="text"
            value={value}
            onClick={openCalendar}
            onFocus={openCalendar}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className={`w-full bg-[#FFFFFF] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF] text-[#1E293B] placeholder:text-[#64748B] ${
              compact ? 'px-2.5 py-2 text-xs' : 'px-3 py-2 text-sm'
            } ${allowClear && value ? 'pr-7' : ''}`}
          />
          {allowClear && value && (
            <button
              type="button"
              onClick={() => onChange('')}
              title="Kosongkan tanggal"
              aria-label="Kosongkan tanggal"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-[#64748B] hover:text-[#1E293B] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={handleToggleCalendar}
          title="Pilih tanggal dari kalender"
          aria-expanded={isOpen}
          className={`px-2.5 py-2 border rounded-xl transition-colors shrink-0 cursor-pointer ${
            isOpen
              ? 'bg-[#EDE9FE] border-[#6C63FF] text-[#6D28D9]'
              : 'bg-[#F8FBFF] hover:bg-[#EDE9FE]/60 border-[#E2EBF8] text-[#1E293B]'
          }`}
        >
          <Calendar className="w-4 h-4" />
        </button>
      </div>

      {isOpen && (
        <div className="absolute right-0 z-40 mt-1.5 w-72 bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl soft-shadow p-3">
          {/* Month / Year Navigation */}
          <div className="flex items-center justify-between gap-1.5 pb-2.5 mb-2 border-b border-[#E4ECF7]">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="p-1.5 text-[#64748B] hover:text-[#1E293B] hover:bg-[#F4F8FE] rounded-xl cursor-pointer"
              aria-label="Bulan sebelumnya"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-1 flex-1 justify-center">
              <select
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="px-1.5 py-1 text-xs font-semibold text-[#1E293B] bg-[#F8FBFF] border border-[#E2EBF8] rounded-lg cursor-pointer"
              >
                {BULAN_INDO.map((nama, idx) => (
                  <option key={nama} value={idx}>
                    {nama}
                  </option>
                ))}
              </select>
              <select
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                className="px-1.5 py-1 text-xs font-semibold text-[#1E293B] bg-[#F8FBFF] border border-[#E2EBF8] rounded-lg font-mono-tabular cursor-pointer"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleNextMonth}
              className="p-1.5 text-[#64748B] hover:text-[#1E293B] hover:bg-[#F4F8FE] rounded-xl cursor-pointer"
              aria-label="Bulan berikutnya"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1 text-center mb-1">
            {HARI_SINGKAT.map((h) => (
              <div key={h} className="text-[11px] font-semibold text-[#64748B] py-1">
                {h}
              </div>
            ))}
          </div>

          {/* Day Grid */}
          <div className="grid grid-cols-7 gap-1 text-center">
            {calendarCells.map((day, idx) => {
              if (day === null) {
                return <div key={`empty_${idx}`} className="h-8" />;
              }
              const isSelected =
                parsedCurrent &&
                parsedCurrent.getFullYear() === viewYear &&
                parsedCurrent.getMonth() === viewMonth &&
                parsedCurrent.getDate() === day;

              const now = new Date();
              const isToday =
                now.getFullYear() === viewYear &&
                now.getMonth() === viewMonth &&
                now.getDate() === day;

              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => handleSelectDay(day)}
                  className={`h-8 rounded-xl text-xs font-mono-tabular transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#6C63FF] text-white font-semibold'
                      : isToday
                        ? 'bg-[#EDE9FE] text-[#6D28D9] border border-[#DDD6FE] font-semibold hover:bg-[#DDD6FE]'
                        : 'text-[#1E293B] hover:bg-[#F4F8FE]'
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>

          {/* Footer Shortcuts */}
          <div className="flex items-center justify-between pt-2.5 mt-2 border-t border-[#E4ECF7]">
            <button
              type="button"
              onClick={handleSelectToday}
              className="text-xs font-medium text-[#6C63FF] hover:text-[#5A52E8] cursor-pointer"
            >
              Hari Ini
            </button>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="text-xs font-medium text-[#64748B] hover:text-[#1E293B] cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
