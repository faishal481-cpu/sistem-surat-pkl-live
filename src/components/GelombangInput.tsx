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
  inputClassName = 'w-full pl-3 pr-16 py-2 text-sm bg-[#FBF7F2] text-[#2B1D14] placeholder:text-[#8C7B6B] border border-[#DFD0BE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A8643A]/20 focus:border-[#A8643A]',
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
              className="px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded select-none"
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
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold bg-[#EFE4D6] text-[#8E512D] hover:bg-[#DFD0BE] border border-[#A8643A]/40 rounded cursor-pointer"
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
            className="p-0.5 text-[#8C7B6B] hover:text-[#2B1D14] cursor-pointer"
          >
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
            />
          </button>
        </div>
      </div>

      {open && mergedOptions.length > 0 && (
        <div className="absolute left-0 right-0 z-40 mt-1 max-h-52 overflow-y-auto bg-[#FBF7F2] border border-[#DFD0BE] rounded-xl shadow-lg divide-y divide-[#DFD0BE]/60">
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
                    ? 'bg-[#EFE4D6] text-[#8E512D] font-semibold'
                    : 'text-[#2B1D14] hover:bg-[#EFE4D6]/60'
                }`}
              >
                <span className="flex items-center gap-1.5 truncate">
                  <span>{opt}</span>
                  {isAuto && (
                    <span className="text-[10px] font-medium text-emerald-700">(Kronologis)</span>
                  )}
                </span>
                {isSelected && <Check className="w-3.5 h-3.5 text-[#A8643A] shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
