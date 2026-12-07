import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, RotateCcw } from 'lucide-react';
import { normalizeText } from '../utils/formatters';

interface GelombangInputProps {
  value: string;
  onChange: (value: string) => void;
  autoValue?: string;
  isManualOverride?: boolean;
  onResetToAuto?: () => void;
  options?: string[];
  placeholder?: string;
  inputClassName?: string;
  id?: string;
}

const DEFAULT_GEL_OPTIONS = ['Gel 1', 'Gel 2', 'Gel 3', 'Gel 4', 'Gel 5', 'Gel 6', 'Khusus'];

export const GelombangInput: React.FC<GelombangInputProps> = ({
  value,
  onChange,
  autoValue,
  isManualOverride = false,
  onResetToAuto,
  options = DEFAULT_GEL_OPTIONS,
  placeholder = 'Gel 1',
  inputClassName = 'w-full pl-3 pr-16 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]',
  id,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const mergedOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    const addOpt = (v?: string) => {
      const t = (v || '').trim();
      if (!t) return;
      const k = normalizeText(t);
      if (seen.has(k)) return;
      seen.add(k);
      list.push(t);
    };
    if (autoValue) addOpt(autoValue);
    options.forEach(addOpt);
    return list;
  }, [options, autoValue]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const showAutoBadge =
    Boolean(autoValue) && !isManualOverride && normalizeText(value) === normalizeText(autoValue);
  const showResetBtn =
    Boolean(autoValue && onResetToAuto) &&
    (isManualOverride || normalizeText(value) !== normalizeText(autoValue));

  return (
    <div ref={containerRef} className="relative">
      <div className="relative flex items-center">
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            if (!open) setOpen(true);
          }}
          placeholder={placeholder}
          className={inputClassName}
        />
        <div className="absolute right-1.5 flex items-center gap-1">
          {showAutoBadge && (
            <span
              title="Gelombang otomatis mengikuti urutan kronologis bulan mulai"
              className="px-1.5 py-0.5 text-[10px] font-semibold bg-[#DCFCE7] text-[#15803D] border border-[#BBF7D0] rounded-md select-none"
            >
              Auto
            </span>
          )}
          {showResetBtn && onResetToAuto && (
            <button
              type="button"
              tabIndex={-1}
              onClick={onResetToAuto}
              title={`Kembalikan ke urutan kronologis otomatis (${autoValue})`}
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold bg-[#EDE9FE] text-[#6D28D9] hover:bg-[#DDD6FE] border border-[#DDD6FE] rounded-md cursor-pointer"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              Auto
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            aria-label="Pilih Gelombang"
            onClick={() => setOpen((v) => !v)}
            className="p-0.5 text-[#64748B] hover:text-[#1E293B] cursor-pointer"
          >
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
            />
          </button>
        </div>
      </div>

      {open && mergedOptions.length > 0 && (
        <div className="absolute left-0 right-0 z-40 mt-1 max-h-52 overflow-y-auto bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl soft-shadow divide-y divide-[#E4ECF7]">
          {mergedOptions.map((opt) => {
            const isSelected = normalizeText(value) === normalizeText(opt);
            const isAuto = Boolean(autoValue) && normalizeText(opt) === normalizeText(autoValue);
            return (
              <button
                key={opt}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  if (isAuto && onResetToAuto) {
                    onResetToAuto();
                  } else {
                    onChange(opt);
                  }
                  setOpen(false);
                }}
                className={`w-full text-left px-3 py-1.5 text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-[#EDE9FE] text-[#6D28D9] font-semibold'
                    : 'text-[#1E293B] hover:bg-[#F4F8FE]'
                }`}
              >
                <span className="flex items-center gap-1.5 truncate">
                  <span>{opt}</span>
                  {isAuto && (
                    <span className="text-[10px] font-medium text-[#15803D]">(Kronologis)</span>
                  )}
                </span>
                {isSelected && <Check className="w-3.5 h-3.5 text-[#6C63FF] shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
