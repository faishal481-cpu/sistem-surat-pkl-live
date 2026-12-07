import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { normalizeText } from '../utils/formatters';

export interface SearchableFilterOption {
  value: string;
  label: string;
  sublabel?: string;
  keywords?: string;
}

interface SearchableFilterSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SearchableFilterOption[];
  allValue?: string;
  allLabel: string;
  searchPlaceholder?: string;
  emptyText?: string;
  compact?: boolean;
  ariaLabel?: string;
  textFilterValue?: string;
  onTextFilterChange?: (text: string) => void;
  alignRight?: boolean;
}

export const SearchableFilterSelect: React.FC<SearchableFilterSelectProps> = ({
  value,
  onChange,
  options,
  allValue = 'SEMUA',
  allLabel,
  searchPlaceholder = 'Ketik untuk mencari...',
  emptyText = 'Tidak ada pilihan yang cocok.',
  compact = false,
  ariaLabel,
  textFilterValue = '',
  onTextFilterChange,
  alignRight = false,
}) => {
  const [open, setOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) || null,
    [options, value]
  );

  const hasTextFilter = Boolean(onTextFilterChange && textFilterValue.trim() !== '');
  const isFiltered = value !== allValue || hasTextFilter;

  const displayLabel = useMemo(() => {
    if (value !== allValue && selectedOption) {
      return selectedOption.label;
    }
    if (hasTextFilter) {
      return `Cari: "${textFilterValue.trim()}"`;
    }
    return allLabel;
  }, [value, allValue, selectedOption, hasTextFilter, textFilterValue, allLabel]);

  const filteredOptions = useMemo(() => {
    const q = normalizeText(searchTerm);
    if (!q) return options;
    return options.filter((opt) => {
      const hay = normalizeText(
        `${opt.label} ${opt.sublabel || ''} ${opt.keywords || ''}`
      );
      return hay.includes(q);
    });
  }, [options, searchTerm]);

  const menuItems = useMemo(() => {
    const items: Array<{ type: 'all' } | { type: 'option'; option: SearchableFilterOption }> = [
      { type: 'all' },
      ...filteredOptions.map((option) => ({ type: 'option' as const, option })),
    ];
    return items;
  }, [filteredOptions]);

  useEffect(() => {
    setHighlightedIdx(0);
  }, [searchTerm, open]);

  useEffect(() => {
    if (!open) return;
    const focusTimer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 10);

    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setSearchTerm('');
      }
    };

    const handleCaptureEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        setSearchTerm('');
      }
    };

    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleCaptureEscape, true);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleCaptureEscape, true);
    };
  }, [open]);

  const handleSelectAll = () => {
    onChange(allValue);
    if (onTextFilterChange) {
      onTextFilterChange('');
    }
    setSearchTerm('');
    setOpen(false);
  };

  const handleSelectOption = (opt: SearchableFilterOption) => {
    onChange(opt.value);
    if (onTextFilterChange) {
      onTextFilterChange('');
    }
    setSearchTerm('');
    setOpen(false);
  };

  const handleClearSingle = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    onChange(allValue);
    if (onTextFilterChange) {
      onTextFilterChange('');
    }
    setSearchTerm('');
  };

  const handleOpenToggle = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        setSearchTerm(hasTextFilter && value === allValue ? textFilterValue : '');
      } else {
        setSearchTerm('');
      }
      return next;
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
        e.preventDefault();
        handleOpenToggle();
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev + 1 < menuItems.length ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev - 1 >= 0 ? prev - 1 : menuItems.length - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (onTextFilterChange && searchTerm.trim() !== '' && highlightedIdx === 0) {
        onChange(allValue);
        onTextFilterChange(searchTerm.trim());
        setOpen(false);
        return;
      }
      const item = menuItems[highlightedIdx];
      if (!item || item.type === 'all') {
        handleSelectAll();
      } else {
        handleSelectOption(item.option);
      }
    }
  };

  return (
    <div ref={containerRef} className="relative min-w-0" onKeyDown={handleKeyDown}>
      <div
        className={`w-full flex items-center justify-between gap-1 rounded-xl border transition-colors ${
          compact ? 'px-2.5 py-1.5' : 'px-2.5 py-1.5'
        } ${
          open
            ? 'bg-[#FFFFFF] border-[#6C63FF] ring-2 ring-[#6C63FF]/25'
            : isFiltered
              ? 'bg-[#EDE9FE] border-[#6C63FF]/45 text-[#6D28D9]'
              : 'bg-[#FFFFFF] border-[#E2EBF8] hover:border-[#6C63FF]/50'
        }`}
      >
        <button
          type="button"
          onClick={handleOpenToggle}
          aria-label={ariaLabel || allLabel}
          aria-expanded={open}
          aria-haspopup="listbox"
          title={displayLabel}
          className={`flex-1 min-w-0 text-left text-xs truncate cursor-pointer focus:outline-none ${
            isFiltered ? 'font-semibold text-[#6D28D9]' : 'text-[#1E293B]'
          }`}
        >
          {displayLabel}
        </button>

        <div className="flex items-center gap-0.5 shrink-0">
          {isFiltered && (
            <button
              type="button"
              onClick={handleClearSingle}
              aria-label={`Hapus filter ${allLabel}`}
              title={`Hapus filter (${allLabel})`}
              className="p-0.5 rounded-md text-[#6C63FF] hover:text-[#BE185D] hover:bg-[#FCE7F3] transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={handleOpenToggle}
            tabIndex={-1}
            aria-label={`Buka pilihan ${allLabel}`}
            className="p-0.5 text-[#64748B] hover:text-[#1E293B] cursor-pointer"
          >
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180 text-[#6C63FF]' : ''}`}
            />
          </button>
        </div>
      </div>

      {open && (
        <div
          role="listbox"
          className={`absolute ${
            alignRight ? 'left-0 xl:left-auto xl:right-0' : 'left-0 right-0'
          } min-w-[230px] max-w-[calc(100vw-2rem)] z-[90] mt-1 bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl soft-shadow overflow-hidden flex flex-col`}
        >
          <div className="p-2 bg-[#F8FBFF] border-b border-[#E4ECF7] sticky top-0 z-10">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  const next = e.target.value;
                  setSearchTerm(next);
                  if (onTextFilterChange) {
                    if (value !== allValue) {
                      onChange(allValue);
                    }
                    onTextFilterChange(next);
                  }
                }}
                placeholder={searchPlaceholder}
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-[#FFFFFF] text-[#1E293B] placeholder:text-[#64748B] border border-[#E2EBF8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6C63FF]/25 focus:border-[#6C63FF]"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    if (onTextFilterChange) onTextFilterChange('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Bersihkan kata kunci pencarian"
                  className="absolute right-1.5 p-0.5 text-[#64748B] hover:text-[#1E293B] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-60 overflow-y-auto divide-y divide-[#E4ECF7]">
            <button
              type="button"
              role="option"
              aria-selected={!isFiltered}
              onMouseDown={(e) => {
                e.preventDefault();
                handleSelectAll();
              }}
              onMouseEnter={() => setHighlightedIdx(0)}
              className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                !isFiltered
                  ? 'bg-[#EDE9FE] text-[#6D28D9] font-semibold'
                  : highlightedIdx === 0
                    ? 'bg-[#F4F8FE] text-[#1E293B] font-medium'
                    : 'text-[#1E293B] hover:bg-[#F4F8FE] font-medium'
              }`}
            >
              <span className="truncate">{allLabel}</span>
              {!isFiltered && <Check className="w-3.5 h-3.5 text-[#6C63FF] shrink-0" />}
            </button>

            {filteredOptions.length === 0 ? (
              <div className="px-3 py-3 text-xs text-[#64748B] text-center">{emptyText}</div>
            ) : (
              filteredOptions.map((opt, idx) => {
                const isSelected = value === opt.value;
                const itemIdx = idx + 1;
                const isHighlighted = highlightedIdx === itemIdx;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelectOption(opt);
                    }}
                    onMouseEnter={() => setHighlightedIdx(itemIdx)}
                    className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#EDE9FE] text-[#6D28D9] font-semibold'
                        : isHighlighted
                          ? 'bg-[#F4F8FE] text-[#1E293B]'
                          : 'text-[#1E293B] hover:bg-[#F4F8FE]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate">{opt.label}</div>
                      {opt.sublabel && (
                        <div className="text-[10.5px] text-[#64748B] truncate">
                          {opt.sublabel}
                        </div>
                      )}
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 text-[#6C63FF] shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
