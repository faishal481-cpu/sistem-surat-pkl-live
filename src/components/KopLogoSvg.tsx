import React from 'react';

export const JawaTimurLogoSvg: React.FC<{ className?: string }> = ({ className = 'w-20 h-24' }) => (
  <svg
    viewBox="0 0 120 140"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-label="Lambang Provinsi Jawa Timur"
  >
    {/* Shield Base */}
    <path
      d="M16 14 H104 V72 C104 102 60 122 60 122 C60 122 16 102 16 72 Z"
      fill="#1E6FB8"
      stroke="#111827"
      strokeWidth="2.5"
    />
    {/* Inner Gold Trim */}
    <path
      d="M21 19 H99 V71 C99 97 60 116 60 116 C60 116 21 97 21 71 Z"
      fill="#1E6FB8"
      stroke="#FACC15"
      strokeWidth="2"
    />
    {/* Star at Top */}
    <polygon
      points="60,24 63,32 71,32 65,37 67,45 60,40 53,45 55,37 49,32 57,32"
      fill="#FACC15"
      stroke="#111827"
      strokeWidth="0.8"
    />
    {/* Tugu Pahlawan Monument */}
    <path d="M56 78 L58 47 L60 44 L62 47 L64 78 Z" fill="#F8FAFC" stroke="#111827" strokeWidth="1" />
    <rect x="52" y="78" width="16" height="5" fill="#E2E8F0" stroke="#111827" strokeWidth="1" />
    {/* Volcano / Mountains */}
    <path d="M26 84 L44 64 L54 78 Z" fill="#15803D" stroke="#111827" strokeWidth="0.9" />
    <path d="M66 78 L78 62 L94 84 Z" fill="#15803D" stroke="#111827" strokeWidth="0.9" />
    {/* Water Waves */}
    <path d="M25 87 Q36 83 47 87 T69 87 T95 87 L93 96 Q76 105 60 112 Q44 105 27 96 Z" fill="#0EA5E9" />
    <path d="M30 92 Q45 88 60 92 T90 92" stroke="#FFFFFF" strokeWidth="1.5" fill="none" />
    <path d="M36 98 Q48 95 60 98 T84 98" stroke="#FFFFFF" strokeWidth="1.3" fill="none" />
    {/* Padi (Left) & Kapas (Right) */}
    <path d="M27 32 C22 48 24 72 42 96" stroke="#FACC15" strokeWidth="3.2" strokeLinecap="round" fill="none" />
    <path d="M93 32 C98 48 96 72 78 96" stroke="#16A34A" strokeWidth="3.2" strokeLinecap="round" fill="none" />
    <circle cx="94" cy="40" r="3" fill="#FFFFFF" stroke="#111827" strokeWidth="0.7" />
    <circle cx="96" cy="50" r="3" fill="#FFFFFF" stroke="#111827" strokeWidth="0.7" />
    <circle cx="95" cy="60" r="3" fill="#FFFFFF" stroke="#111827" strokeWidth="0.7" />
    <circle cx="92" cy="70" r="3" fill="#FFFFFF" stroke="#111827" strokeWidth="0.7" />
    {/* Motto Banner: JER BASUKI MAWA BEYA */}
    <path
      d="M8 112 Q60 128 112 112 L116 123 Q60 139 4 123 Z"
      fill="#FFFFFF"
      stroke="#111827"
      strokeWidth="1.8"
    />
    <text
      x="60"
      y="128"
      textAnchor="middle"
      fontSize="7.4"
      fontWeight="700"
      fontFamily="Arial, sans-serif"
      fill="#111827"
      letterSpacing="0.3"
    >
      JER BASUKI MAWA BEYA
    </text>
  </svg>
);

export const BuiltInSchoolStampSvg: React.FC<{ className?: string }> = ({
  className = 'w-32 h-32',
}) => (
  <svg
    viewBox="0 0 180 180"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-label="Stempel SMK Negeri 3 Kota Madiun"
  >
    <defs>
      <path id="topArc" d="M 24,90 A 66,66 0 1,1 156,90" />
      <path id="bottomArc" d="M 156,90 A 66,66 0 1,1 24,90" />
    </defs>
    <circle cx="90" cy="90" r="82" fill="none" stroke="#1D4ED8" strokeWidth="3.5" opacity="0.82" />
    <circle cx="90" cy="90" r="76" fill="none" stroke="#1D4ED8" strokeWidth="1.2" opacity="0.82" />
    <circle cx="90" cy="90" r="52" fill="none" stroke="#1D4ED8" strokeWidth="1.6" opacity="0.82" />

    <text
      fill="#1D4ED8"
      fontSize="10.2"
      fontWeight="700"
      fontFamily="Arial, sans-serif"
      letterSpacing="0.8"
      opacity="0.85"
    >
      <textPath href="#topArc" startOffset="50%" textAnchor="middle">
        PEMERINTAH PROVINSI JAWA TIMUR
      </textPath>
    </text>

    <text
      fill="#1D4ED8"
      fontSize="11"
      fontWeight="700"
      fontFamily="Arial, sans-serif"
      letterSpacing="1"
      opacity="0.85"
    >
      <textPath href="#bottomArc" startOffset="50%" textAnchor="middle">
        DINAS PENDIDIKAN
      </textPath>
    </text>

    {/* Center Emblem */}
    <text
      x="90"
      y="76"
      textAnchor="middle"
      fill="#1D4ED8"
      fontSize="8.5"
      fontWeight="700"
      fontFamily="Arial, sans-serif"
      opacity="0.85"
    >
      SMK NEGERI 3
    </text>
    <text
      x="90"
      y="90"
      textAnchor="middle"
      fill="#1D4ED8"
      fontSize="9.5"
      fontWeight="700"
      fontFamily="Arial, sans-serif"
      opacity="0.85"
    >
      KOTA MADIUN
    </text>
    <line x1="48" y1="98" x2="132" y2="98" stroke="#1D4ED8" strokeWidth="1.2" opacity="0.8" />
    <text
      x="90"
      y="112"
      textAnchor="middle"
      fill="#1D4ED8"
      fontSize="7.2"
      fontWeight="600"
      fontFamily="Arial, sans-serif"
      opacity="0.8"
    >
      PROV. JAWA TIMUR
    </text>
    <text x="26" y="94" fill="#1D4ED8" fontSize="11" opacity="0.85">
      ★
    </text>
    <text x="144" y="94" fill="#1D4ED8" fontSize="11" opacity="0.85">
      ★
    </text>
  </svg>
);
