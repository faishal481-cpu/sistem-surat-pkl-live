import { canonicalizeDudiName } from './dudiMatching';
import { compareIndoAlpha, normalizeText } from './formatters';

export interface DudiColorTheme {
  bg: string;
  border: string;
  text: string;
  dot: string;
}

/**
 * 20 distinct, eye-friendly pastel palettes with high-contrast dark ink text
 * for Excel-style spreadsheet readability without neon glare.
 */
export const DUDI_PASTEL_PALETTE: readonly DudiColorTheme[] = [
  { bg: '#E0F2FE', border: '#7DD3FC', text: '#0C4A6E', dot: '#0284C7' }, // Sky Blue
  { bg: '#DCFCE7', border: '#86EFAC', text: '#14532D', dot: '#16A34A' }, // Soft Mint
  { bg: '#FEF9C3', border: '#FDE047', text: '#713F12', dot: '#CA8A04' }, // Butter Yellow
  { bg: '#F3E8FF', border: '#D8B4FE', text: '#581C87', dot: '#9333EA' }, // Lavender
  { bg: '#FFEDD5', border: '#FDBA74', text: '#7C2D12', dot: '#EA580C' }, // Soft Peach
  { bg: '#CCFBF1', border: '#5EEAD4', text: '#134E4A', dot: '#0D9488' }, // Aqua Teal
  { bg: '#FCE7F3', border: '#F9A8D4', text: '#831843', dot: '#DB2777' }, // Soft Rose
  { bg: '#E0E7FF', border: '#A5B4FC', text: '#312E81', dot: '#4F46E5' }, // Powder Indigo
  { bg: '#ECFCCB', border: '#BEF264', text: '#365314', dot: '#65A30D' }, // Soft Lime
  { bg: '#CFFAFE', border: '#67E8F9', text: '#164E63', dot: '#0891B2' }, // Ice Cyan
  { bg: '#FEE2E2', border: '#FCA5A5', text: '#7F1D1D', dot: '#DC2626' }, // Soft Coral
  { bg: '#FEF3C7', border: '#FCD34D', text: '#78350F', dot: '#D97706' }, // Warm Amber
  { bg: '#EDE9FE', border: '#C4B5FD', text: '#4C1D95', dot: '#7C3AED' }, // Soft Violet
  { bg: '#D1FAE5', border: '#6EE7B7', text: '#064E3B', dot: '#059669' }, // Seafoam
  { bg: '#FAE8FF', border: '#F0ABFC', text: '#701A75', dot: '#C026D3' }, // Soft Fuchsia
  { bg: '#DBEAFE', border: '#93C5FD', text: '#1E3A8A', dot: '#2563EB' }, // Periwinkle
  { bg: '#FFE4E6', border: '#FDA4AF', text: '#881337', dot: '#E11D48' }, // Blush Pink
  { bg: '#E2E8F0', border: '#94A3B8', text: '#1E293B', dot: '#475569' }, // Cool Slate
  { bg: '#F5EFE6', border: '#D6C7B2', text: '#443527', dot: '#8C6D46' }, // Warm Sand
  { bg: '#E6F4EA', border: '#A8DAB5', text: '#134E2A', dot: '#1E8E3E' }, // Sage Leaf
];

export function getDudiCanonicalKey(name: string | undefined | null): string {
  return canonicalizeDudiName(name) || normalizeText(name);
}

function hashDudiKey(key: string): number {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function getDudiColorByHash(dudiName: string | undefined | null): DudiColorTheme {
  const key = getDudiCanonicalKey(dudiName);
  if (!key) return DUDI_PASTEL_PALETTE[0];
  const idx = hashDudiKey(key) % DUDI_PASTEL_PALETTE.length;
  return DUDI_PASTEL_PALETTE[idx];
}

/**
 * Assign deterministic pastel colors across all known DUDIs so the first 20 unique
 * industries never collide on the same palette slot.
 */
export function buildDudiColorMap(dudiNames: Array<string | undefined | null>): Map<string, DudiColorTheme> {
  const uniqueMap = new Map<string, string>();
  dudiNames.forEach((raw) => {
    const trimmed = (raw || '').trim();
    const key = getDudiCanonicalKey(trimmed);
    if (key && !uniqueMap.has(key)) {
      uniqueMap.set(key, trimmed);
    }
  });

  const sortedKeys = Array.from(uniqueMap.entries())
    .sort((a, b) => compareIndoAlpha(a[1], b[1]))
    .map(([key]) => key);

  const result = new Map<string, DudiColorTheme>();
  sortedKeys.forEach((key, idx) => {
    result.set(key, DUDI_PASTEL_PALETTE[idx % DUDI_PASTEL_PALETTE.length]);
  });
  return result;
}

export function resolveDudiColor(
  dudiName: string | undefined | null,
  colorMap?: Map<string, DudiColorTheme>
): DudiColorTheme {
  const key = getDudiCanonicalKey(dudiName);
  if (key && colorMap) {
    const hit = colorMap.get(key);
    if (hit) return hit;
  }
  return getDudiColorByHash(dudiName);
}
