import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, X } from 'lucide-react';
import { ProgramKeahlianItem } from '../types';
import { normalizeText, OFFICIAL_JURUSAN_OPTIONS } from '../utils/formatters';

interface ProgramKeahlianComboboxProps {
  value: string;
  onChange: (value: string) => void;
  programKeahlianList?: ProgramKeahlianItem[];
  extraOptions?: string[];
  placeholder?: string;
  inputClassName?: string;
  id?: string;
  allowClear?: boolean;
}

export const ProgramKeahlianCombobox: React.FC<ProgramKeahlianComboboxProps> = ({
  value,
  onChange,
  programKeahlianList = [],
  extraOptions = [],
  placeholder = 'Pilih atau ketik Program Keahlian...',
  inputClassName = 'w-full pl-3 pr-14 py-2 text-sm bg-[#FBF7F2] text-[#2B1D14] placeholder:text-[#8C7B6B] border border-[#DFD0BE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A8643A]/20 focus:border-[#A8643A]',
  id,
  allowClear = true,
}) => {
  const [open, setOpen] = useState(false);
  const [isFiltering, setIsFiltering] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const allOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];

    const addOpt = (raw: string) => {
      const trimmed = (raw || '').trim();
      if (!trimmed) return;
      const key = normalizeText(trimmed);
      if (seen.has(key)) return;
      seen.add(key);
      list.push(trimmed);
    };

    OFFICIAL_JURUSAN_OPTIONS.forEach(addOpt);
    programKeahlianList.forEach((p) => addOpt(p.program_keahlian));
    extraOptions.forEach(addOpt);

    return list;
  }, [programKeahlianList, extraOptions]);

  const filteredOptions = useMemo(() => {
    if (!isFiltering) return allOptions;
    const q = normalizeText(value);
    if (!q) return allOptions;
    const exactMatch = allOptions.some((o) => normalizeText(o) === q);
    if (exactMatch) return allOptions;
    return allOptions.filter((o) => normalizeText(o).includes(q));
  }, [allOptions, value, isFiltering]);

  const hasExactMatch = useMemo(() => {
    const q = normalizeText(value);
    if (!q) return true;
    return allOptions.some((o) => normalizeText(o) === q);
  }, [allOptions, value]);

  useEffect(() => {
    setHighlightedIdx(0);
  }, [filteredOptions.length, open]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setIsFiltering(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const handleSelect = (opt: string) => {
    onChange(opt);
    setOpen(false);
    setIsFiltering(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      setOpen(true);
      setIsFiltering(false);
      return;
    }
    if (!open) return;

    const totalItems = filteredOptions.length + (!hasExactMatch && value.trim() ? 1 : 0);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (totalItems > 0) {
        setHighlightedIdx((prev) => (prev + 1) % totalItems);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (totalItems > 0) {
        setHighlightedIdx((prev) => (prev - 1 + totalItems) % totalItems);
      }
    } else if (e.key === 'Enter') {
      if (filteredOptions[highlightedIdx]) {
        e.preventDefault();
        handleSelect(filteredOptions[highlightedIdx]);
      } else if (!hasExactMatch && value.trim()) {
        e.preventDefault();
        handleSelect(value.trim());
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
      setIsFiltering(false);
    }
  };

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
          onFocus={() => {
            setOpen(true);
            setIsFiltering(false);
          }}
          onChange={(e) => {
            onChange(e.target.value);
            setIsFiltering(true);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className={inputClassName}
        />
        <div className="absolute right-1.5 flex items-center gap-0.5">
          {allowClear && value && (
            <button
              type="button"
              tabIndex={-1}
              aria-label="Kosongkan Program Keahlian"
              onClick={() => {
                onChange('');
                setIsFiltering(false);
                setOpen(true);
              }}
              className="p-1 text-[#8C7B6B] hover:text-[#2B1D14] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            aria-label="Tampilkan daftar Program Keahlian"
            onClick={() => {
              setIsFiltering(false);
              setOpen((v) => !v);
            }}
            className="p-1 text-[#8C7B6B] hover:text-[#2B1D14] cursor-pointer"
          >
            <ChevronDown
              className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`}
            />
          </button>
        </div>
      </div>

      {open && (
        <div className="absolute left-0 right-0 z-40 mt-1 max-h-56 overflow-y-auto bg-[#FBF7F2] border border-[#DFD0BE] rounded-xl shadow-lg divide-y divide-[#DFD0BE]/60">
          {filteredOptions.map((opt, idx) => {
            const isSelected = normalizeText(value) === normalizeText(opt);
            const isHighlighted = idx === highlightedIdx;
            return (
              <button
                key={opt}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelect(opt);
                }}
                onMouseEnter={() => setHighlightedIdx(idx)}
                className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#EFE4D6] text-[#8E512D] font-semibold'
                    : isHighlighted
                      ? 'bg-[#EFE4D6]/70 text-[#2B1D14]'
                      : 'text-[#2B1D14] hover:bg-[#EFE4D6]/50'
                }`}
              >
                <span className="truncate">{opt}</span>
                {isSelected && <Check className="w-3.5 h-3.5 text-[#A8643A] shrink-0" />}
              </button>
            );
          })}

          {!hasExactMatch && value.trim() && (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleSelect(value.trim());
              }}
              onMouseEnter={() => setHighlightedIdx(filteredOptions.length)}
              className={`w-full text-left px-3 py-2 text-xs flex items-center gap-1.5 text-[#8E512D] cursor-pointer ${
                highlightedIdx === filteredOptions.length
                  ? 'bg-[#EFE4D6]'
                  : 'bg-[#F6EFE6] hover:bg-[#EFE4D6]'
              }`}
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                Gunakan teks: <strong>{value.trim()}</strong>
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
