import { Dudi, PlotingRecord } from '../types';
import { compareIndoAlpha, normalizeText } from './formatters';

const LEGAL_PREFIXES = new Set(['pt', 'cv', 'ud', 'pd', 'fa', 'koperasi', 'yayasan', 'klinik']);
const LEGAL_SUFFIXES = new Set(['tbk', 'persero', 'ltd', 'inc', 'corp']);

/**
 * Normalize DUDI name for comparison across casing, dots, spacing, hyphens, ampersands,
 * and common Indonesian company abbreviations ("PT.", "P.T.", "CV.", etc.).
 */
export function canonicalizeDudiName(raw: string | undefined | null): string {
  if (!raw) return '';
  let s = raw
    .toLowerCase()
    .replace(/\bp\.?\s*t\.?\b/g, ' pt ')
    .replace(/\bc\.?\s*v\.?\b/g, ' cv ')
    .replace(/\bu\.?\s*d\.?\b/g, ' ud ')
    .replace(/\bp\.?\s*d\.?\b/g, ' pd ')
    .replace(/&/g, ' dan ')
    .replace(/[.,/\\\-_'"()[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Handle common Indonesian company abbreviations
  s = s
    .replace(/\bperseroan terbatas\b/g, 'pt')
    .replace(/\bperusahaan daerah\b/g, 'pd')
    .replace(/\bperkumpulan\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return s;
}

/**
 * Strip legal entity prefixes/suffixes (PT, CV, UD, Tbk) to isolate core company name.
 */
export function extractCoreDudiName(raw: string | undefined | null): string {
  const canonical = canonicalizeDudiName(raw);
  if (!canonical) return '';
  const tokens = canonical
    .split(' ')
    .filter((t) => t && !LEGAL_PREFIXES.has(t) && !LEGAL_SUFFIXES.has(t));
  return tokens.join(' ').trim();
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);

  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function computeDudiSimilarity(rawA: string, rawB: string): number {
  const coreA = extractCoreDudiName(rawA) || canonicalizeDudiName(rawA);
  const coreB = extractCoreDudiName(rawB) || canonicalizeDudiName(rawB);
  if (!coreA || !coreB) return 0;
  if (coreA === coreB) return 0.96;

  const maxLen = Math.max(coreA.length, coreB.length);
  const levSim = maxLen > 0 ? 1 - levenshteinDistance(coreA, coreB) / maxLen : 0;

  const tokensA = new Set(coreA.split(' ').filter(Boolean));
  const tokensB = new Set(coreB.split(' ').filter(Boolean));
  let intersection = 0;
  tokensA.forEach((t) => {
    if (tokensB.has(t)) {
      intersection += 1;
    } else {
      // Allow 1-character typo per token of length >= 5
      for (const tb of tokensB) {
        if (Math.max(t.length, tb.length) >= 5 && levenshteinDistance(t, tb) <= 1) {
          intersection += 0.85;
          break;
        }
      }
    }
  });
  const union = new Set([...tokensA, ...tokensB]).size;
  const tokenSim = union > 0 ? intersection / union : 0;

  // Check if one core string is a clear prefix of the other (e.g. "PT Rapid Plast" vs "PT Rapid Plast Indonesia")
  const minTokens = Math.min(tokensA.size, tokensB.size);
  const containmentSim =
    minTokens >= 2 && (coreA.startsWith(coreB) || coreB.startsWith(coreA)) ? 0.88 : 0;

  return Math.max(levSim * 0.55 + tokenSim * 0.45, containmentSim, levSim);
}

export interface DudiMatchResult {
  matchType: 'exact' | 'normalized' | 'fuzzy' | 'unmatched';
  dudi: Dudi | null;
  suggestedDudi: Dudi | null;
  score: number;
}

/**
 * Match a raw DUDI name against Master Database DUDI using exact -> canonical normalization -> fuzzy matching.
 */
export function matchDudiWithMaster(rawName: string, masterList: Dudi[]): DudiMatchResult {
  const trimmed = (rawName || '').trim();
  if (!trimmed || masterList.length === 0) {
    return { matchType: 'unmatched', dudi: null, suggestedDudi: null, score: 0 };
  }

  const normInput = normalizeText(trimmed);
  const exact = masterList.find((d) => normalizeText(d.nama_dudi) === normInput);
  if (exact) {
    return { matchType: 'exact', dudi: exact, suggestedDudi: exact, score: 1 };
  }

  const canonInput = canonicalizeDudiName(trimmed);
  const canonHit = masterList.find((d) => canonicalizeDudiName(d.nama_dudi) === canonInput);
  if (canonHit) {
    return { matchType: 'normalized', dudi: canonHit, suggestedDudi: canonHit, score: 0.99 };
  }

  const coreInput = extractCoreDudiName(trimmed);
  if (coreInput.length >= 4) {
    const coreHit = masterList.find((d) => extractCoreDudiName(d.nama_dudi) === coreInput);
    if (coreHit) {
      return { matchType: 'normalized', dudi: coreHit, suggestedDudi: coreHit, score: 0.96 };
    }
  }

  let bestDudi: Dudi | null = null;
  let bestScore = 0;

  masterList.forEach((d) => {
    const score = computeDudiSimilarity(trimmed, d.nama_dudi);
    if (score > bestScore) {
      bestScore = score;
      bestDudi = d;
    }
  });

  if (bestDudi && bestScore >= 0.82) {
    return { matchType: 'fuzzy', dudi: bestDudi, suggestedDudi: bestDudi, score: bestScore };
  }

  return {
    matchType: 'unmatched',
    dudi: null,
    suggestedDudi: bestScore >= 0.45 ? bestDudi : null,
    score: bestScore,
  };
}

export interface UnregisteredPlotingDudiSummary {
  dudiKey: string;
  rawName: string;
  kotaDudi: string;
  cqJabatan: string;
  recordCount: number;
  studentNames: string[];
  suggestedMaster: Dudi | null;
  matchScore: number;
}

/**
 * Find DUDI names present in plotingList that do not exactly match any entry in Master Database DUDI.
 */
export function findUnregisteredPlotingDudis(
  plotingList: PlotingRecord[],
  masterList: Dudi[]
): UnregisteredPlotingDudiSummary[] {
  const masterExactSet = new Set(masterList.map((d) => normalizeText(d.nama_dudi)));
  const bucketMap = new Map<string, UnregisteredPlotingDudiSummary>();

  plotingList.forEach((p) => {
    const raw = (p.dudi || '').trim();
    if (!raw) return;
    const key = normalizeText(raw);
    if (masterExactSet.has(key)) return;

    const existing = bucketMap.get(key);
    if (!existing) {
      const match = matchDudiWithMaster(raw, masterList);
      bucketMap.set(key, {
        dudiKey: key,
        rawName: raw,
        kotaDudi: p.kota_dudi || match.suggestedDudi?.kota_dudi || '',
        cqJabatan: p.cq_jabatan || match.suggestedDudi?.cq_jabatan || 'HRD Manager',
        recordCount: 1,
        studentNames: p.nama_siswa ? [p.nama_siswa] : [],
        suggestedMaster: match.dudi || match.suggestedDudi,
        matchScore: match.score,
      });
    } else {
      existing.recordCount += 1;
      if (!existing.kotaDudi && p.kota_dudi) existing.kotaDudi = p.kota_dudi;
      if (p.nama_siswa && !existing.studentNames.includes(p.nama_siswa)) {
        existing.studentNames.push(p.nama_siswa);
      }
    }
  });

  return Array.from(bucketMap.values()).sort((a, b) =>
    compareIndoAlpha(a.rawName, b.rawName)
  );
}
