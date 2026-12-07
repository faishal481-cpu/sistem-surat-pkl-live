import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { CqJabatanItem } from '../types';
import { CQ_STANDARD_OPTIONS, normalizeText } from '../utils/formatters';

interface CqComboboxProps {
  value: string;
  onChange: (value: string) => void;
  cqList?: CqJabatanItem[];
  placeholder?: string;
  inputClassName?: string;
  id?: string;
}

export const CqCombobox: React.FC<CqComboboxProps> = ({
  value,
  onChange,
  cqList = [],
  placeholder = 'Pilih atau ketik CQ / Jabatan...',
  inputClassName = 'w-full pl-3 pr-8 py-2 text-sm bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]',
  id,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const options = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];

    const addOption = (item: string) => {
      const trimmed = (item || '').trim();
      if (!trimmed) return;
      const key = normalizeText(trimmed);
      if (seen.has(key)) return;
      seen.add(key);
      list.push(trimmed);
    };

    CQ_STANDARD_OPTIONS.forEach(addOption);
    cqList.forEach((c) => addOption(c.cq_jabatan));
    return list;
  }, [cqList]);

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
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          tabIndex={-1}
          aria-label="Tampilkan daftar pilihan CQ / Jabatan"
          className="absolute right-1.5 p-1 text-[#64748B] hover:text-[#1E293B] cursor-pointer"
        >
          <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {open && options.length > 0 && (
        <div className="absolute left-0 right-0 z-40 mt-1 max-h-56 overflow-y-auto bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl soft-shadow divide-y divide-[#E4ECF7]">
          {options.map((opt) => {
            const isSelected = normalizeText(value) === normalizeText(opt);
            return (
              <button
                key={opt}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(opt);
                  setOpen(false);
                }}
                className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#EDE9FE] text-[#6D28D9] font-semibold'
                    : 'text-[#1E293B] hover:bg-[#F4F8FE]'
                }`}
              >
                <span className="truncate">{opt}</span>
                {isSelected && <Check className="w-3.5 h-3.5 text-[#6C63FF] shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
