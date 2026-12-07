import React, { useRef, useState } from 'react';
import {
  JenisSurat,
  LampiranOrientation,
  LampiranRecord,
  PaperSize,
  SchoolSettings,
} from '../types';
import { buildDefaultPengantarNarasi, parseIndoDate } from '../utils/formatters';
import { MONTH_SHORT_LABELS } from '../utils/plotingSync';
import { BuiltInSchoolStampSvg, JawaTimurLogoSvg } from './KopLogoSvg';

export interface PreviewSuratRow {
  id: string;
  jumlah: number;
  tanggal_awal_pkl: string;
  tanggal_akhir_pkl: string;
  program_keahlian: string;
  gel_pkl: string;
}

export interface PreviewLampiranGroup {
  key: string;
  gel_pkl: string;
  periode_pkl: string;
  tanggal_awal_pkl: string;
  tanggal_akhir_pkl: string;
  participants: LampiranRecord[];
}

interface OfficialLetterPreviewProps {
  jenisSurat: JenisSurat;
  paperSize: PaperSize;
  lampiranOrientation: LampiranOrientation;
  zoom: number;
  showStamp: boolean;
  settings: SchoolSettings;
  tanggalSuratFull: string; // e.g., "Madiun, 30 November 2026"
  nomorSurat: string;
  cqJabatan: string;
  namaDudi: string;
  kotaDudi: string;
  totalPeserta: number;
  suratRows: PreviewSuratRow[];
  lampiranGroups: PreviewLampiranGroup[];
  narasiPengantar?: string;
  unifiedLampiranTable?: boolean;
  containerRef?: React.RefObject<HTMLDivElement | null>;
  onUpdateLogoOffset?: (offsetX: number, offsetY: number) => void;
}

function formatCompactRangeWithYear(startIndo: string, endIndo: string): string {
  const s = parseIndoDate(startIndo);
  const e = parseIndoDate(endIndo);
  if (!s || !e) {
    return [startIndo, endIndo].filter(Boolean).join(' s/d ') || '-';
  }
  const sameYear = s.getFullYear() === e.getFullYear();
  const sLabel = `${s.getDate()} ${MONTH_SHORT_LABELS[s.getMonth()]}${
    sameYear ? '' : ` ${s.getFullYear()}`
  }`;
  const eLabel = `${e.getDate()} ${MONTH_SHORT_LABELS[e.getMonth()]} ${e.getFullYear()}`;
  return `${sLabel} – ${eLabel}`;
}

export const OfficialLetterPreview: React.FC<OfficialLetterPreviewProps> = ({
  jenisSurat,
  paperSize,
  lampiranOrientation,
  zoom,
  showStamp,
  settings,
  tanggalSuratFull,
  nomorSurat,
  cqJabatan,
  namaDudi,
  kotaDudi,
  totalPeserta,
  suratRows,
  lampiranGroups,
  narasiPengantar,
  unifiedLampiranTable = false,
  containerRef,
  onUpdateLogoOffset,
}) => {
  const [isDraggingLogo, setIsDraggingLogo] = useState(false);
  const dragOriginRef = useRef<{
    startX: number;
    startY: number;
    initOffsetX: number;
    initOffsetY: number;
  } | null>(null);

  const logoW = settings.logoWidthPx ?? 74;
  const logoH = settings.logoHeightPx ?? 86;
  const logoX = settings.logoOffsetX ?? 0;
  const logoY = settings.logoOffsetY ?? 0;

  const handleLogoPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!onUpdateLogoOffset) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingLogo(true);
    dragOriginRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initOffsetX: logoX,
      initOffsetY: logoY,
    };
  };

  const handleLogoPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragOriginRef.current || !onUpdateLogoOffset) return;
    const zoomRatio = Math.max(0.25, (zoom || 100) / 100);
    const dx = Math.round((e.clientX - dragOriginRef.current.startX) / zoomRatio);
    const dy = Math.round((e.clientY - dragOriginRef.current.startY) / zoomRatio);
    const nextX = Math.min(180, Math.max(-80, dragOriginRef.current.initOffsetX + dx));
    const nextY = Math.min(60, Math.max(-60, dragOriginRef.current.initOffsetY + dy));
    onUpdateLogoOffset(nextX, nextY);
  };

  const handleLogoPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragOriginRef.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore release errors
      }
    }
    dragOriginRef.current = null;
    setIsDraggingLogo(false);
  };

  const w = paperSize === 'F4' ? '215mm' : '210mm';
  const h = paperSize === 'F4' ? '330mm' : '297mm';
  const lampiranSize = lampiranOrientation === 'landscape' ? `${h} ${w}` : `${w} ${h}`;

  const pageRuleCss = `
    @media print {
      @page {
        size: ${w} ${h};
        margin: 14mm 16mm 16mm 18mm;
      }
      @page surat-portrait {
        size: ${w} ${h};
        margin: 14mm 16mm 16mm 18mm;
      }
      @page lampiran-page {
        size: ${lampiranSize};
        margin: ${lampiranOrientation === 'landscape' ? '12mm 14mm 14mm 14mm' : '14mm 16mm 16mm 18mm'};
      }
    }
    .page-surat-portrait {
      page: surat-portrait;
    }
    .page-lampiran-section {
      page: lampiran-page;
    }
  `;

  const portraitSheetClass = paperSize === 'F4' ? 'print-sheet-f4' : 'print-sheet-a4';
  const lampiranSheetClass =
    lampiranOrientation === 'landscape'
      ? paperSize === 'F4'
        ? 'print-sheet-landscape-f4'
        : 'print-sheet-landscape-a4'
      : portraitSheetClass;

  return (
    <>
      <style>{pageRuleCss}</style>
      <div className="print-only-container overflow-x-auto pb-6 print:overflow-visible print:pb-0">
        <div
          ref={containerRef}
          className="preview-zoom-wrapper mx-auto flex flex-col items-center gap-6 print:gap-0 print:block"
          style={{ zoom: `${zoom}%` }}
        >
          {/* HALAMAN 1: SURAT UTAMA */}
          <article
            className={`official-document page-surat-portrait ${portraitSheetClass} shadow-md border border-slate-300 print:shadow-none print:border-0 text-[12pt] overflow-visible`}
          >
            {/* Kop Surat Resmi */}
            <header
              className="kop-header flex items-center gap-3 relative overflow-visible"
              style={{
                minHeight: `${Math.max(86, logoH)}px`,
                paddingBottom: '10px',
              }}
            >
              <div
                className="shrink-0 relative flex items-center justify-center"
                style={{
                  width: `${Math.max(40, logoW)}px`,
                  height: `${Math.max(40, logoH)}px`,
                }}
              >
                <div
                  onPointerDown={handleLogoPointerDown}
                  onPointerMove={handleLogoPointerMove}
                  onPointerUp={handleLogoPointerUp}
                  onPointerCancel={handleLogoPointerUp}
                  style={{
                    width: `${logoW}px`,
                    height: `${logoH}px`,
                    position: 'relative',
                    left: `${logoX}px`,
                    top: `${logoY}px`,
                    touchAction: onUpdateLogoOffset ? 'none' : undefined,
                  }}
                  title={
                    onUpdateLogoOffset
                      ? 'Seret logo untuk memindah posisi secara manual (X/Y)'
                      : undefined
                  }
                  className={`relative z-20 select-none ${
                    onUpdateLogoOffset
                      ? isDraggingLogo
                        ? 'cursor-grabbing outline-2 outline-dashed outline-blue-600'
                        : 'cursor-grab hover:outline-1 hover:outline-dashed hover:outline-blue-500'
                      : ''
                  }`}
                >
                  {settings.logoDataUrl ? (
                    <img
                      src={settings.logoDataUrl}
                      alt="Logo Sekolah"
                      draggable={false}
                      style={{
                        width: `${logoW}px`,
                        height: `${logoH}px`,
                      }}
                      className="object-contain pointer-events-none"
                    />
                  ) : (
                    <JawaTimurLogoSvg className="w-full h-full pointer-events-none" />
                  )}
                </div>
              </div>

              <div
                className="kop-header-text flex-1 min-w-0 text-center overflow-visible"
                style={{ lineHeight: 1.3, paddingBottom: '4px' }}
              >
                <div className="text-[12pt] tracking-wide">{settings.provinsi}</div>
                <div className="text-[12pt] tracking-wide">{settings.dinas}</div>
                <div className="text-[16pt] font-bold tracking-wide mt-0.5">
                  {settings.namaSekolah}
                </div>
                <div className="text-[9.5pt] mt-0.5">{settings.alamat}</div>
                <div
                  className="kop-kontak-line text-[9.5pt]"
                  style={{ lineHeight: 1.4, paddingBottom: '4px' }}
                >
                  {settings.kontak}
                </div>
              </div>
            </header>

            {/* Garis Bawah Ganda Tebal */}
            <div
              className="kop-divider mb-4"
              style={{
                marginTop: '8px',
                paddingTop: '2px',
                borderTop: '3px solid #000000',
                borderBottom: '1px solid #000000',
                height: '0px',
              }}
            />

            {/* Tanggal Surat */}
            <div className="text-right mb-2 text-[12pt]">{tanggalSuratFull || `${settings.tempatSurat}, ...`}</div>

            {/* Nomor, Lampiran, Perihal */}
            <div className="mb-5">
              <table className="text-[12pt] leading-[1.35]">
                <tbody>
                  <tr>
                    <td className="w-[90px] align-top">Nomor</td>
                    <td className="w-[14px] align-top">:</td>
                    <td className="align-top">{nomorSurat || '-'}</td>
                  </tr>
                  <tr>
                    <td className="align-top">Lampiran</td>
                    <td className="align-top">:</td>
                    <td className="align-top">{settings.lampiranText}</td>
                  </tr>
                  <tr>
                    <td className="align-top">Perihal</td>
                    <td className="align-top">:</td>
                    <td className="align-top font-bold italic max-w-[290px]">
                      {jenisSurat === 'permohonan'
                        ? `Permohonan Izin Praktik Kerja Lapangan Tahun ${settings.tahunPkl}`
                        : `Pengantar Praktik Kerja Lapangan Tahun ${settings.tahunPkl}`}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Blok Tujuan Kepada */}
            <div className="mb-5 text-[12pt] leading-[1.35]">
              <div>Kepada :</div>
              <div className="flex font-bold">
                <span className="w-[62px] shrink-0">Yth.</span>
                <div>
                  <div>{cqJabatan || '[CQ / Jabatan Pimpinan]'}</div>
                  <div>{namaDudi || '[NAMA DUDI]'}</div>
                  <div>di</div>
                  <div>{kotaDudi || '[KOTA DUDI]'}</div>
                </div>
              </div>
            </div>

            {/* Isi Surat */}
            <div className="text-[12pt] leading-[1.42] overflow-visible">
              <p className="mb-3">Dengan hormat,</p>

              {jenisSurat === 'permohonan' ? (
                <>
                  <p className="text-justify mb-3">
                    Sesuai Kurikulum SMK yang mewajibkan setiap siswa SMK melaksanakan Praktik Kerja
                    Lapangan (PKL) di bawah bimbingan instruktur dari Industri dan seorang guru di
                    sekolah, serta masih terbatasnya institusi pasangan saat ini, maka dengan ini kami
                    mengajukan permohonan agar berkenan memberikan kesempatan yang sangat bermanfaat,
                    berharga, dan berarti bagi siswa kami untuk melaksanakan Praktik Kerja Lapangan
                    (PKL) sesuai kompetensi yang dimiliki Tahun {settings.tahunPkl} di
                  </p>
                  <p className="font-bold mb-3">
                    {namaDudi || '[NAMA DUDI]'} - {kotaDudi || '[KOTA DUDI]'}
                  </p>
                  <p className="mb-2">
                    Dalam PKL dimaksud, kami mengajukan:{' '}
                    <span className="font-bold italic">
                      {totalPeserta} peserta dengan rincian:
                    </span>
                  </p>
                </>
              ) : (
                (() => {
                  const resolvedNarasi =
                    (narasiPengantar && narasiPengantar.trim()) ||
                    buildDefaultPengantarNarasi(settings.namaSekolah, settings.tahunPkl);
                  const endsWithPunctuation = /[:.]$/.test(resolvedNarasi.trim());
                  return (
                    <>
                      <p className="text-justify mb-3 whitespace-pre-line">{resolvedNarasi}</p>
                      {!endsWithPunctuation && (
                        <p className="font-bold mb-3">
                          {namaDudi || '[NAMA DUDI]'} - {kotaDudi || '[KOTA DUDI]'}
                        </p>
                      )}
                      <p className="mb-2">
                        {endsWithPunctuation ? (
                          <>
                            Tempat PKL:{' '}
                            <span className="font-bold">
                              {namaDudi || '[NAMA DUDI]'} - {kotaDudi || '[KOTA DUDI]'}
                            </span>{' '}
                            (<span className="font-bold italic">{totalPeserta} peserta</span>):
                          </>
                        ) : (
                          <>
                            Dalam PKL dimaksud, kami menyerahkan/mengantarkan:{' '}
                            <span className="font-bold italic">
                              {totalPeserta} peserta dengan rincian:
                            </span>
                          </>
                        )}
                      </p>
                    </>
                  );
                })()
              )}

              {/* Tabel Rincian Gelombang & Periode */}
              <table className="official-data-table w-full border border-black text-[11pt] mb-5">
                <thead>
                  <tr className="font-bold text-center">
                    <th
                      className="border border-black py-1.5 px-2 w-[38px] align-middle"
                      style={{ verticalAlign: 'middle' }}
                    >
                      No
                    </th>
                    <th
                      className="border border-black py-1.5 px-2 w-[96px] align-middle"
                      style={{ verticalAlign: 'middle' }}
                      colSpan={2}
                    >
                      Jumlah Peserta
                    </th>
                    <th
                      className="border border-black py-1.5 px-2 align-middle"
                      style={{ verticalAlign: 'middle' }}
                    >
                      Pelaksanaan
                    </th>
                    <th
                      className="border border-black py-1.5 px-2 w-[185px] align-middle"
                      style={{ verticalAlign: 'middle' }}
                    >
                      Program Keahlian
                    </th>
                    <th
                      className="border border-black py-1.5 px-2 w-[56px] align-middle"
                      style={{ verticalAlign: 'middle' }}
                    >
                      Ket.
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {suratRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="border border-black py-3 px-2 text-center italic align-middle"
                        style={{ verticalAlign: 'middle' }}
                      >
                        Belum ada rincian jadwal/gelombang PKL.
                      </td>
                    </tr>
                  ) : (
                    suratRows.map((row, idx) => (
                      <tr key={row.id}>
                        <td
                          className="border border-black py-1.5 px-2 text-center align-middle"
                          style={{ verticalAlign: 'middle' }}
                        >
                          {idx + 1}
                        </td>
                        <td
                          className="border-y border-l border-black py-1.5 pl-2 pr-1 text-center w-[38px] align-middle"
                          style={{ verticalAlign: 'middle' }}
                        >
                          {row.jumlah}
                        </td>
                        <td
                          className="border-y border-r border-black py-1.5 pl-1 pr-2 text-center w-[58px] align-middle"
                          style={{ verticalAlign: 'middle' }}
                        >
                          Siswa
                        </td>
                        <td
                          className="border border-black py-1.5 px-2 text-center align-middle"
                          style={{ verticalAlign: 'middle' }}
                        >
                          {row.tanggal_awal_pkl || '...'} &nbsp;s/d&nbsp;{' '}
                          {row.tanggal_akhir_pkl || '...'}
                        </td>
                        <td
                          className="border border-black py-1.5 px-2 text-center align-middle"
                          style={{ verticalAlign: 'middle' }}
                        >
                          {row.program_keahlian || '-'}
                        </td>
                        <td
                          className="border border-black py-1.5 px-2 text-center align-middle"
                          style={{ verticalAlign: 'middle' }}
                        >
                          {row.gel_pkl}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>

              {/* Paragraf Penutup */}
              <p className="text-justify mb-8">
                {jenisSurat === 'permohonan'
                  ? 'Demikian surat tugas ini dibuat untuk dilaksanakan dengan sebaik-baiknya, atas perhatiannya disampaikan terima kasih'
                  : 'Demikian surat pengantar ini dibuat untuk dilaksanakan dengan sebaik-baiknya, atas perhatian dan kerja samanya disampaikan terima kasih.'}
              </p>

              {/* Blok Tanda Tangan Kepala Sekolah */}
              <div
                className="surat-signature-block print-avoid-break flex justify-end overflow-visible"
                style={{ paddingBottom: '20px' }}
              >
                <div
                  className="w-[285px] relative text-[12pt] overflow-visible"
                  style={{ lineHeight: 1.38 }}
                >
                  <div>Mengetahui,</div>
                  <div>Kepala SMK Negeri 3 Kota Madiun</div>

                  {/* Ruang TTD & Stempel */}
                  <div className="relative h-[78px] my-1">
                    {showStamp && (
                      <div className="absolute -left-14 -top-4 pointer-events-none select-none">
                        {settings.stempelDataUrl ? (
                          <img
                            src={settings.stempelDataUrl}
                            alt="Stempel Sekolah"
                            className="w-28 h-28 object-contain opacity-85"
                          />
                        ) : (
                          <BuiltInSchoolStampSvg className="w-28 h-28" />
                        )}
                      </div>
                    )}
                    {settings.ttdDataUrl && (
                      <img
                        src={settings.ttdDataUrl}
                        alt="Tanda Tangan Kepala Sekolah"
                        className="relative z-10 h-[72px] object-contain ml-4"
                      />
                    )}
                  </div>

                  <div className="font-bold underline">{settings.kepalaSekolah}</div>
                  <div>{settings.pangkat}</div>
                  <div
                    className="surat-nip-line overflow-visible"
                    style={{ lineHeight: 1.5, paddingBottom: '8px' }}
                  >
                    NIP. {settings.nip}
                  </div>
                </div>
              </div>
            </div>
          </article>

          {/* HALAMAN 2 DST.: LAMPIRAN DAFTAR CALON PESERTA PKL */}
          <article
            className={`official-document page-lampiran-section print-page-break ${lampiranSheetClass} shadow-md border border-slate-300 print:shadow-none print:border-0 text-[10.5pt] overflow-visible`}
          >
            <div className="lampiran-top-meta flex justify-between items-start text-[10pt] mb-3">
              <div>
                <div>Lampiran Surat</div>
                <div>Nomor : {nomorSurat || '-'}</div>
              </div>
              <div className="text-right">
                <div>{tanggalSuratFull}</div>
              </div>
            </div>

            <div className="lampiran-main-title text-center font-bold text-[11pt] leading-[1.4] mb-5">
              <div>DAFTAR CALON PESERTA PRAKTIK KERJA LAPANGAN (PKL)</div>
              <div>TAHUN {settings.tahunPkl}</div>
              <div>
                {namaDudi || '[NAMA DUDI]'} - {kotaDudi || '[KOTA DUDI]'}
              </div>
            </div>

            {lampiranGroups.length === 0 ? (
              <div className="lampiran-empty-box border border-black p-6 text-center italic text-[10.5pt]">
                Belum ada siswa yang dipilih untuk daftar lampiran peserta PKL.
              </div>
            ) : unifiedLampiranTable ? (
              <div className="lampiran-groups-list space-y-4">
                <section className="lampiran-group-section">
                  <div className="lampiran-group-header text-[10.5pt] mb-2 space-y-0.5">
                    {lampiranGroups.map((group) => (
                      <div key={group.key} className="flex items-baseline font-bold">
                        <span className="w-[62px] shrink-0">{group.gel_pkl}</span>
                        <span className="w-[210px] shrink-0">{group.periode_pkl}</span>
                        <span>
                          : {group.tanggal_awal_pkl} s/d {group.tanggal_akhir_pkl} (
                          {group.participants.length} Siswa)
                        </span>
                      </div>
                    ))}
                  </div>

                  <table
                    className="official-data-table lampiran-table w-full border border-black text-[9.5pt]"
                    style={{ tableLayout: 'fixed' }}
                  >
                    <thead>
                      <tr className="font-bold text-center">
                        <th className="border border-black py-1.5 px-1 w-[32px] align-middle">
                          No
                        </th>
                        <th className="border border-black py-1.5 px-1.5 w-[15%] align-middle">
                          Nama
                        </th>
                        <th className="border border-black py-1.5 px-1.5 w-[11%] align-middle">
                          NIPD
                        </th>
                        <th className="border border-black py-1.5 px-1.5 w-[13%] align-middle">
                          Tempat Lahir
                        </th>
                        <th className="border border-black py-1.5 px-1.5 align-middle">Alamat</th>
                        <th className="border border-black py-1.5 px-1 w-[32px] align-middle">
                          L/P
                        </th>
                        <th className="border border-black py-1.5 px-1.5 w-[11%] align-middle">
                          Jurusan
                        </th>
                        <th className="border border-black py-1.5 px-1.5 w-[7%] align-middle">
                          Kelas
                        </th>
                        <th className="border border-black py-1.5 px-1.5 w-[16%] align-middle">
                          Pelaksanaan / Gel.
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {lampiranGroups
                        .flatMap((group) =>
                          group.participants.map((p) => ({ participant: p, group }))
                        )
                        .map(({ participant: p, group }, idx) => {
                          const startStr = p.tanggal_awal_pkl || group.tanggal_awal_pkl;
                          const endStr = p.tanggal_akhir_pkl || group.tanggal_akhir_pkl;
                          const gelStr = p.gel_pkl || group.gel_pkl;
                          return (
                            <tr key={`${group.key}_${p.id}`}>
                              <td className="border border-black py-1.5 px-1 text-center align-middle">
                                {idx + 1}
                              </td>
                              <td className="border border-black py-1.5 px-1.5 align-middle">
                                {p.nama_siswa}
                              </td>
                              <td className="border border-black py-1.5 px-1.5 text-center align-middle">
                                {p.nipd}
                              </td>
                              <td className="border border-black py-1.5 px-1.5 text-center align-middle">
                                {p.ttl}
                              </td>
                              <td className="border border-black py-1.5 px-1.5 align-middle">
                                {p.alamat}
                              </td>
                              <td className="border border-black py-1.5 px-1 text-center align-middle">
                                {p.jk}
                              </td>
                              <td className="border border-black py-1.5 px-1.5 text-center align-middle">
                                {p.jurusan}
                              </td>
                              <td className="border border-black py-1.5 px-1.5 text-center align-middle">
                                {p.rombel}
                              </td>
                              <td className="border border-black py-1.5 px-1.5 text-center align-middle text-[8.5pt] leading-tight">
                                <div>{formatCompactRangeWithYear(startStr, endStr)}</div>
                                <div className="font-bold">{gelStr}</div>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </section>
              </div>
            ) : (
              <div className="lampiran-groups-list space-y-6">
                {lampiranGroups.map((group) => (
                  <section key={group.key} className="lampiran-group-section">
                    <div className="lampiran-group-header flex items-baseline font-bold text-[10.5pt] mb-1.5">
                      <span className="w-[62px] shrink-0">{group.gel_pkl}</span>
                      <span className="w-[210px] shrink-0">{group.periode_pkl}</span>
                      <span>
                        : {group.tanggal_awal_pkl} s/d {group.tanggal_akhir_pkl}
                      </span>
                    </div>

                    <table
                      className="official-data-table lampiran-table w-full border border-black text-[10pt]"
                      style={{ tableLayout: 'fixed' }}
                    >
                      <thead>
                        <tr className="font-bold text-center">
                          <th className="border border-black py-1.5 px-1.5 w-[34px] align-middle">
                            No
                          </th>
                          <th className="border border-black py-1.5 px-2 w-[17%] align-middle">
                            Nama
                          </th>
                          <th className="border border-black py-1.5 px-2 w-[13%] align-middle">
                            NIPD
                          </th>
                          <th className="border border-black py-1.5 px-2 w-[15%] align-middle">
                            Tempat Lahir
                          </th>
                          <th className="border border-black py-1.5 px-2 align-middle">Alamat</th>
                          <th className="border border-black py-1.5 px-1.5 w-[36px] align-middle">
                            L/P
                          </th>
                          <th className="border border-black py-1.5 px-2 w-[12%] align-middle">
                            Jurusan
                          </th>
                          <th className="border border-black py-1.5 px-2 w-[8%] align-middle">
                            Kelas
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {group.participants.map((p, idx) => (
                          <tr key={p.id}>
                            <td className="border border-black py-1.5 px-1.5 text-center align-middle">
                              {idx + 1}
                            </td>
                            <td className="border border-black py-1.5 px-2 align-middle">
                              {p.nama_siswa}
                            </td>
                            <td className="border border-black py-1.5 px-2 text-center align-middle">
                              {p.nipd}
                            </td>
                            <td className="border border-black py-1.5 px-2 text-center align-middle">
                              {p.ttl}
                            </td>
                            <td className="border border-black py-1.5 px-2 align-middle">
                              {p.alamat}
                            </td>
                            <td className="border border-black py-1.5 px-1.5 text-center align-middle">
                              {p.jk}
                            </td>
                            <td className="border border-black py-1.5 px-2 text-center align-middle">
                              {p.jurusan}
                            </td>
                            <td className="border border-black py-1.5 px-2 text-center align-middle">
                              {p.rombel}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </section>
                ))}
              </div>
            )}
          </article>
        </div>
      </div>
    </>
  );
};
