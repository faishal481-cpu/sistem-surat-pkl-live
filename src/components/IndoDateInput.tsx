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
        <label className="block text-xs font-medium text-[#2B1D14] mb-1">{label}</label>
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
            className={`w-full bg-[#FBF7F2] border border-[#DFD0BE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A8643A]/20 focus:border-[#A8643A] text-[#2B1D14] placeholder:text-[#8C7B6B] ${
              compact ? 'px-2.5 py-2 text-xs' : 'px-3 py-2 text-sm'
            } ${allowClear && value ? 'pr-7' : ''}`}
          />
          {allowClear && value && (
            <button
              type="button"
              onClick={() => onChange('')}
              title="Kosongkan tanggal"
              aria-label="Kosongkan tanggal"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-[#8C7B6B] hover:text-[#2B1D14] cursor-pointer"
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
          className={`px-2.5 py-2 border rounded-lg transition-colors shrink-0 cursor-pointer ${
            isOpen
              ? 'bg-[#EFE4D6] border-[#A8643A] text-[#8E512D]'
              : 'bg-[#E9DCCB]/75 hover:bg-[#EFE4D6] border-[#DFD0BE] text-[#2B1D14]'
          }`}
        >
          <Calendar className="w-4 h-4" />
        </button>
      </div>

      {isOpen && (
        <div className="absolute right-0 z-40 mt-1.5 w-72 bg-[#FBF7F2] border border-[#DFD0BE] rounded-xl shadow-lg p-3">
          {/* Month / Year Navigation */}
          <div className="flex items-center justify-between gap-1.5 pb-2.5 mb-2 border-b border-[#DFD0BE]">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="p-1.5 text-[#8C7B6B] hover:text-[#2B1D14] hover:bg-[#EFE4D6] rounded-lg cursor-pointer"
              aria-label="Bulan sebelumnya"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-1 flex-1 justify-center">
              <select
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="px-1.5 py-1 text-xs font-semibold text-[#2B1D14] bg-[#F6EFE6] border border-[#DFD0BE] rounded-lg cursor-pointer"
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
                className="px-1.5 py-1 text-xs font-semibold text-[#2B1D14] bg-[#F6EFE6] border border-[#DFD0BE] rounded-lg font-mono-tabular cursor-pointer"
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
              className="p-1.5 text-[#8C7B6B] hover:text-[#2B1D14] hover:bg-[#EFE4D6] rounded-lg cursor-pointer"
              aria-label="Bulan berikutnya"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1 text-center mb-1">
            {HARI_SINGKAT.map((h) => (
              <div key={h} className="text-[11px] font-semibold text-[#8C7B6B] py-1">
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
                  className={`h-8 rounded-lg text-xs font-mono-tabular transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#A8643A] text-[#F6EFE6] font-semibold'
                      : isToday
                        ? 'bg-[#EFE4D6] text-[#8E512D] border border-[#A8643A]/40 font-semibold hover:bg-[#E9DCCB]'
                        : 'text-[#2B1D14] hover:bg-[#EFE4D6]'
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>

          {/* Footer Shortcuts */}
          <div className="flex items-center justify-between pt-2.5 mt-2 border-t border-[#DFD0BE]">
            <button
              type="button"
              onClick={handleSelectToday}
              className="text-xs font-medium text-[#A8643A] hover:text-[#8E512D] cursor-pointer"
            >
              Hari Ini
            </button>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="text-xs font-medium text-[#8C7B6B] hover:text-[#2B1D14] cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
