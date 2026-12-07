import React from 'react';
import {
  AlertTriangle,
  CheckSquare,
  ClipboardPaste,
  Copy,
  GripVertical,
  Plus,
  Square,
  Trash2,
} from 'lucide-react';
import { PlotingRecord, PlotingStatus, Siswa } from '../types';
import { DudiColorTheme, resolveDudiColor } from '../utils/dudiColors';
import { isPlotingActiveStatus } from '../utils/overlapValidation';
import {
  formatShortIndoRange,
  getPlotingStatusMeta,
  MONTH_FULL_LABELS,
  MONTH_SHORT_LABELS,
  PlotingMonthSpan,
} from '../utils/plotingSync';

export interface LanedPlotingItem {
  record: PlotingRecord;
  span: PlotingMonthSpan;
  lane: number;
}

export interface PrecomputedMatrixRow {
  rowKey: string;
  siswa: Siswa;
  allPlacements: PlotingRecord[];
  activePlacements: PlotingRecord[];
  hasConflict: boolean;
  visiblePlacements: PlotingRecord[];
  lanedItems: LanedPlotingItem[];
}

export interface RowDragHoverPreview {
  rowKey: string;
  targetMonthIdx: number;
  previewRangeText: string;
  peerCount: number;
  hasConflict: boolean;
}

interface PlotingMatrixRowProps {
  row: PrecomputedMatrixRow;
  rowIndex: number;
  selectedYear: number;
  dudiColorMap: Map<string, DudiColorTheme>;
  isRowSelectedForPaste: boolean;
  hasCopiedPloting: boolean;
  copiedSummaryLabel: string;
  filterBulanIdx: number | null;
  dragHoverForRow: RowDragHoverPreview | null;
  dragSpanMonths: number;
  selectedPlotingIdForRow: string | null;
  copiedPlotingIdForRow: string | null;
  draggedRecordIdForRow: string | null;
  isAnyDragging: boolean;
  onRowMouseEnter: (rowKey: string) => void;
  onRowMouseLeave: (rowKey: string) => void;
  onBlockMouseEnter: (record: PlotingRecord) => void;
  onBlockMouseLeave: (recordId: string) => void;
  onToggleSelectPasteRow: (rowKey: string) => void;
  onPasteToStudent: (siswa: Siswa) => void;
  onOpenAddModal: (siswaId: string, monthIdx?: number) => void;
  onRequestDeleteStudent: (payload: {
    rowKey: string;
    siswa: Siswa;
    totalPlacements: number;
    activePlacements: number;
  }) => void;
  onTrackDragOver: (e: React.DragEvent<HTMLDivElement>, rowKey: string) => void;
  onTrackDragLeave: (e: React.DragEvent<HTMLDivElement>, rowKey: string) => void;
  onTrackDrop: (e: React.DragEvent<HTMLDivElement>, rowKey: string) => void;
  onSelectAndEditBlock: (record: PlotingRecord) => void;
  onCopyBlock: (record: PlotingRecord) => void;
  onBlockContextMenu: (e: React.MouseEvent, record: PlotingRecord) => void;
  onDragStartBlock: (
    e: React.DragEvent<HTMLDivElement>,
    record: PlotingRecord,
    rowKey: string,
    span: PlotingMonthSpan
  ) => void;
  onDragEndBlock: () => void;
}

function getCompactStatusShort(status: PlotingStatus): string {
  switch (status) {
    case 'pengantar':
      return 'Aktif';
    case 'permohonan':
      return 'Mohon';
    case 'rencana':
      return 'Renc';
    case 'pindah':
      return 'Pindah';
    case 'dibatalkan':
    default:
      return 'Batal';
  }
}

export const PlotingMatrixRow: React.FC<PlotingMatrixRowProps> = React.memo(
  ({
    row,
    rowIndex,
    selectedYear,
    dudiColorMap,
    isRowSelectedForPaste,
    hasCopiedPloting,
    copiedSummaryLabel,
    filterBulanIdx,
    dragHoverForRow,
    dragSpanMonths,
    selectedPlotingIdForRow,
    copiedPlotingIdForRow,
    draggedRecordIdForRow,
    isAnyDragging,
    onRowMouseEnter,
    onRowMouseLeave,
    onBlockMouseEnter,
    onBlockMouseLeave,
    onToggleSelectPasteRow,
    onPasteToStudent,
    onOpenAddModal,
    onRequestDeleteStudent,
    onTrackDragOver,
    onTrackDragLeave,
    onTrackDrop,
    onSelectAndEditBlock,
    onCopyBlock,
    onBlockContextMenu,
    onDragStartBlock,
    onDragEndBlock,
  }) => {
    const isEvenRow = rowIndex % 2 === 1;
    const stickyRowBg = row.hasConflict
      ? 'bg-red-50'
      : isRowSelectedForPaste
        ? 'bg-[#EFE4D6]'
        : isEvenRow
          ? 'bg-[#F6EFE6]'
          : 'bg-[#FBF7F2]';
    const stickyHoverBg = row.hasConflict
      ? 'group-hover:bg-red-100/80'
      : isRowSelectedForPaste
        ? 'group-hover:bg-[#E9DCCB]'
        : 'group-hover:bg-[#EFE4D6]';

    const rowSurfaceClass = row.hasConflict
      ? 'bg-red-50/35 hover:bg-red-50/60'
      : isRowSelectedForPaste
        ? 'bg-[#EFE4D6]/70 hover:bg-[#EFE4D6]'
        : isEvenRow
          ? 'bg-[#F6EFE6]/55 hover:bg-[#EFE4D6]/80'
          : 'bg-[#FBF7F2] hover:bg-[#EFE4D6]/80';

    const totalLanes =
      row.lanedItems.length > 0
        ? Math.max(...row.lanedItems.map((i) => i.lane)) + 1
        : 1;
    const trackMinHeightPx = Math.max(30, totalLanes * 26 + 4);

    return (
      <tr
        onMouseEnter={() => onRowMouseEnter(row.rowKey)}
        onMouseLeave={() => onRowMouseLeave(row.rowKey)}
        className={`group ${rowSurfaceClass}`}
      >
        {/* Sticky Col 1: NO */}
        <td
          className={`sticky left-0 z-20 ${stickyRowBg} ${stickyHoverBg} w-[44px] min-w-[44px] px-1.5 py-1 text-center text-[11px] font-mono-tabular text-[#8C7B6B] border-b border-r border-[#DFD0BE] align-middle`}
        >
          {rowIndex + 1}
        </td>

        {/* Sticky Col 2: NAMA SISWA */}
        <td
          className={`sticky left-[44px] z-20 ${stickyRowBg} ${stickyHoverBg} w-[195px] min-w-[195px] sm:w-[225px] sm:min-w-[225px] px-2 py-1 border-b border-r border-[#DFD0BE] shadow-[2px_0_4px_-2px_rgba(43,29,20,0.08)] align-middle`}
        >
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleSelectPasteRow(row.rowKey);
                }}
                title={
                  isRowSelectedForPaste
                    ? `Batal pilih ${row.siswa.nama_siswa}`
                    : `Centang ${row.siswa.nama_siswa} untuk Paste Massal`
                }
                className="text-[#8C7B6B] hover:text-[#A8643A] cursor-pointer shrink-0"
              >
                {isRowSelectedForPaste ? (
                  <CheckSquare className="w-3.5 h-3.5 text-[#A8643A]" />
                ) : (
                  <Square className="w-3.5 h-3.5 text-[#CBB8A3] group-hover:text-[#8C7B6B]" />
                )}
              </button>
              <div
                className="min-w-0 flex-1"
                title={`${row.siswa.nama_siswa} · NIPD: ${row.siswa.nipd || '-'} · ${row.siswa.rombel || '-'}`}
              >
                <div className="text-[12px] font-semibold text-[#2B1D14] truncate leading-tight">
                  {row.siswa.nama_siswa}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              {hasCopiedPloting && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onPasteToStudent(row.siswa);
                  }}
                  title={`Paste ${copiedSummaryLabel} ke ${row.siswa.nama_siswa}`}
                  className="opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 px-1.5 py-0.5 text-[10px] font-semibold text-[#F6EFE6] bg-[#A8643A] hover:bg-[#8E512D] rounded cursor-pointer inline-flex items-center gap-0.5"
                >
                  <ClipboardPaste className="w-2.5 h-2.5" />
                  <span className="hidden sm:inline">Paste</span>
                </button>
              )}
              {row.hasConflict ? (
                <span
                  title="Siswa memiliki bentrok jadwal aktif!"
                  className="shrink-0 text-red-600 px-0.5"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                </span>
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenAddModal(row.siswa.id);
                  }}
                  title={`Tambah ploting untuk ${row.siswa.nama_siswa}`}
                  className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 p-0.5 text-[#8E512D] hover:bg-[#EFE4D6] rounded cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRequestDeleteStudent({
                    rowKey: row.rowKey,
                    siswa: row.siswa,
                    totalPlacements: row.allPlacements.length,
                    activePlacements: row.activePlacements.length,
                  });
                }}
                title="Hapus Siswa Permanen dari Ploting & Master Database"
                aria-label={`Hapus siswa ${row.siswa.nama_siswa}`}
                className="opacity-60 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 p-0.5 text-[#8C7B6B] hover:text-red-700 hover:bg-red-50 rounded cursor-pointer shrink-0"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </div>
        </td>

        {/* Scrollable Col 3: KELAS / JURUSAN */}
        <td className="w-[110px] min-w-[110px] px-2 py-1 border-b border-r border-[#DFD0BE] align-middle">
          <div className="text-[11.5px] font-medium text-[#2B1D14] truncate leading-tight">
            {row.siswa.rombel || '-'}
          </div>
          {row.siswa.jurusan && (
            <div className="text-[10px] text-[#8C7B6B] truncate leading-tight">
              {row.siswa.jurusan}
            </div>
          )}
        </td>

        {/* Scrollable Col 4: INDUSTRI / DUDI · GELOMBANG · TANGGAL (Pastel-Coded) */}
        <td className="w-[250px] min-w-[250px] px-1.5 py-1 border-b border-r border-[#DFD0BE] align-middle">
          {row.visiblePlacements.length === 0 ? (
            <div className="flex items-center justify-between gap-1.5 px-1">
              <span className="text-[11px] text-[#8C7B6B]">— Belum terplot —</span>
              <button
                type="button"
                onClick={() => onOpenAddModal(row.siswa.id)}
                className="text-[10.5px] font-medium text-[#8E512D] hover:text-[#2B1D14] hover:underline cursor-pointer shrink-0"
              >
                + Plot
              </button>
            </div>
          ) : (
            <div className="space-y-0.5">
              {row.visiblePlacements.map((rec) => {
                const isActive = isPlotingActiveStatus(rec.status);
                const dudiColor = resolveDudiColor(rec.dudi, dudiColorMap);
                const shortRange = formatShortIndoRange(
                  rec.tanggal_awal_pkl,
                  rec.tanggal_akhir_pkl,
                  selectedYear
                );
                const statusShort = getCompactStatusShort(rec.status);

                return (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => onSelectAndEditBlock(rec)}
                    title={`${rec.dudi} · ${rec.gel_pkl || 'Gel 1'} (${rec.tanggal_awal_pkl} s/d ${rec.tanggal_akhir_pkl}) · ${getPlotingStatusMeta(rec.status).label}`}
                    style={
                      isActive
                        ? {
                            backgroundColor: dudiColor.bg,
                            borderColor: dudiColor.border,
                            color: dudiColor.text,
                          }
                        : undefined
                    }
                    className={`w-full text-left px-1.5 py-0.5 rounded-xs border text-[11px] flex items-center justify-between gap-1.5 cursor-pointer leading-tight ${
                      isActive
                        ? 'hover:brightness-95'
                        : 'bg-[#E9DCCB]/60 border-[#DFD0BE] text-[#8C7B6B] line-through opacity-80'
                    }`}
                  >
                    <span className="font-semibold truncate min-w-0 flex-1">{rec.dudi}</span>
                    <span className="text-[10px] font-mono-tabular shrink-0 opacity-85">
                      {rec.gel_pkl || 'Gel 1'} · {shortRange}
                    </span>
                    <span
                      className={`text-[9.5px] font-semibold shrink-0 px-1 rounded-xs ${
                        isActive ? 'bg-white/65' : 'bg-[#DFD0BE] text-[#5C493A]'
                      }`}
                    >
                      {statusShort}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </td>

        {/* Cols 5..16: 12-Month Excel Grid Timeline */}
        <td colSpan={12} className="p-0 align-middle relative border-b border-[#DFD0BE]">
          <div
            onDragOver={(e) => onTrackDragOver(e, row.rowKey)}
            onDragLeave={(e) => onTrackDragLeave(e, row.rowKey)}
            onDrop={(e) => onTrackDrop(e, row.rowKey)}
            className="relative w-full min-w-[1008px]"
            style={{
              minHeight: `${trackMinHeightPx}px`,
              display: 'grid',
              gridTemplateColumns: 'repeat(12, minmax(84px, 1fr))',
            }}
          >
            {/* Background 12 Month Cells */}
            <div
              className="absolute inset-0 grid pointer-events-auto"
              style={{ gridTemplateColumns: 'repeat(12, minmax(84px, 1fr))' }}
            >
              {MONTH_SHORT_LABELS.map((m, mIdx) => {
                const isMonthFiltered = filterBulanIdx === mIdx;
                const isHoveredRow = dragHoverForRow !== null;
                const hoverEndIdx = isHoveredRow
                  ? Math.min(11, dragHoverForRow.targetMonthIdx + dragSpanMonths - 1)
                  : -1;
                const isDropSpanCell =
                  isHoveredRow &&
                  mIdx >= dragHoverForRow.targetMonthIdx &&
                  mIdx <= hoverEndIdx;
                const isDropAnchorCell =
                  isHoveredRow && mIdx === dragHoverForRow.targetMonthIdx;

                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      if (hasCopiedPloting) {
                        onPasteToStudent(row.siswa);
                      } else {
                        onOpenAddModal(row.siswa.id, mIdx);
                      }
                    }}
                    title={
                      hasCopiedPloting
                        ? `Klik untuk Paste ${copiedSummaryLabel} ke ${row.siswa.nama_siswa}`
                        : `Klik untuk plot ${row.siswa.nama_siswa} mulai bulan ${MONTH_FULL_LABELS[mIdx]} ${selectedYear}`
                    }
                    className={`relative h-full border-l border-[#DFD0BE] flex items-center justify-center group/cell cursor-pointer ${
                      isDropSpanCell
                        ? dragHoverForRow?.hasConflict
                          ? 'bg-red-100/85 ring-1 ring-inset ring-red-400 z-10'
                          : 'bg-[#EFE4D6] ring-1 ring-inset ring-[#A8643A] z-10'
                        : isMonthFiltered
                          ? 'bg-[#EFE4D6]/65'
                          : hasCopiedPloting
                            ? 'hover:bg-[#EFE4D6]/85'
                            : 'hover:bg-[#EFE4D6]/55'
                    }`}
                  >
                    {isDropAnchorCell && dragHoverForRow ? (
                      <span
                        className={`px-1.5 py-0.5 rounded-xs text-[9.5px] font-bold font-mono-tabular whitespace-nowrap z-20 ${
                          dragHoverForRow.hasConflict
                            ? 'bg-red-600 text-white'
                            : 'bg-[#A8643A] text-[#F6EFE6]'
                        }`}
                      >
                        {dragHoverForRow.hasConflict
                          ? 'Bentrok!'
                          : `→ ${dragHoverForRow.previewRangeText}${
                              dragHoverForRow.peerCount > 1
                                ? ` (${dragHoverForRow.peerCount} siswa)`
                                : ''
                            }`}
                      </span>
                    ) : hasCopiedPloting ? (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-xs bg-[#A8643A] text-[#F6EFE6] text-[9.5px] font-semibold opacity-0 group-hover/cell:opacity-100 whitespace-nowrap">
                        <ClipboardPaste className="w-2.5 h-2.5" />
                        Paste
                      </span>
                    ) : (
                      <Plus className="w-3 h-3 text-[#8C7B6B] opacity-0 group-hover/cell:opacity-80" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Foreground Spanning Timeline Bars (Same Per-DUDI Pastel Theme) */}
            {row.lanedItems.length > 0 && (
              <div
                className="relative z-10 w-full py-0.5 px-0.5 pointer-events-none"
                style={{
                  gridColumn: '1 / span 12',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(12, minmax(84px, 1fr))',
                  rowGap: '2px',
                }}
              >
                {row.lanedItems.map(({ record, span, lane }) => {
                  const meta = getPlotingStatusMeta(record.status);
                  const isActive = isPlotingActiveStatus(record.status);
                  const dudiColor = resolveDudiColor(record.dudi, dudiColorMap);
                  const shortRange = formatShortIndoRange(
                    record.tanggal_awal_pkl,
                    record.tanggal_akhir_pkl,
                    selectedYear
                  );
                  const statusShort = getCompactStatusShort(record.status);
                  const isBeingDragged = draggedRecordIdForRow === record.id;
                  const isCopiedSource = copiedPlotingIdForRow === record.id;
                  const isSelectedBlock = selectedPlotingIdForRow === record.id;

                  return (
                    <div
                      key={record.id}
                      role="button"
                      tabIndex={0}
                      draggable
                      onMouseEnter={() => onBlockMouseEnter(record)}
                      onMouseLeave={() => onBlockMouseLeave(record.id)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onBlockContextMenu(e, record);
                      }}
                      onDragStart={(e) => {
                        e.stopPropagation();
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', record.id);
                        onDragStartBlock(e, record, row.rowKey, span);
                      }}
                      onDragEnd={onDragEndBlock}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectAndEditBlock(record);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectAndEditBlock(record);
                        }
                      }}
                      title={`${record.dudi} (${record.gel_pkl || 'Gel 1'} · ${record.tanggal_awal_pkl} s/d ${record.tanggal_akhir_pkl}) · ${meta.label}. Seret ke kiri/kanan untuk memindah bulan, Ctrl+C untuk menyalin, atau klik untuk edit.`}
                      style={{
                        gridColumn: `${span.startMonthIdx + 1} / span ${span.spanMonths}`,
                        gridRow: lane + 1,
                        ...(isActive
                          ? {
                              backgroundColor: dudiColor.bg,
                              borderColor: dudiColor.border,
                              color: dudiColor.text,
                            }
                          : undefined),
                      }}
                      className={`group/block ${
                        isAnyDragging ? 'pointer-events-none' : 'pointer-events-auto'
                      } ${
                        isBeingDragged
                          ? 'opacity-45 ring-2 ring-[#A8643A] cursor-grabbing'
                          : isCopiedSource
                            ? 'ring-2 ring-[#A8643A] cursor-grab active:cursor-grabbing'
                            : isSelectedBlock
                              ? 'ring-1 ring-[#2B1D14] cursor-grab active:cursor-grabbing'
                              : 'cursor-grab active:cursor-grabbing hover:brightness-95'
                      } h-[24px] mx-0.5 px-1.5 rounded-xs border text-left flex items-center justify-between gap-1 min-w-0 select-none ${
                        isActive
                          ? ''
                          : 'bg-[#E9DCCB]/60 border-[#DFD0BE] text-[#8C7B6B] line-through opacity-80'
                      }`}
                    >
                      <GripVertical className="w-2.5 h-2.5 opacity-40 shrink-0" />
                      <div className="min-w-0 flex-1 flex items-center gap-1.5">
                        <span className="text-[11px] font-semibold truncate leading-none">
                          {span.clippedStart ? '← ' : ''}
                          {record.dudi}
                          {span.clippedEnd ? ' →' : ''}
                        </span>
                        {span.spanMonths >= 2 && (
                          <span className="text-[10px] font-mono-tabular truncate opacity-80 leading-none hidden sm:inline">
                            {record.gel_pkl || 'Gel 1'} · {shortRange}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        draggable={false}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onCopyBlock(record);
                        }}
                        title="Salin jadwal ini (Ctrl+C)"
                        aria-label={`Salin jadwal ${record.dudi}`}
                        className="shrink-0 p-0.5 rounded-xs bg-[#FBF7F2]/90 hover:bg-[#FBF7F2] text-[#2B1D14] border border-[#DFD0BE] opacity-0 group-hover/block:opacity-100 focus:opacity-100 cursor-pointer"
                      >
                        <Copy className="w-2.5 h-2.5" />
                      </button>
                      <span
                        className={`shrink-0 px-1 py-0.2 rounded-xs text-[9.5px] font-semibold whitespace-nowrap leading-tight ${
                          isActive
                            ? 'bg-white/75 border border-black/10'
                            : 'bg-[#DFD0BE] text-[#5C493A]'
                        }`}
                      >
                        {statusShort}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </td>
      </tr>
    );
  }
);

PlotingMatrixRow.displayName = 'PlotingMatrixRow';
