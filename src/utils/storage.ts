import { DEFAULT_SETTINGS, getEmptyDatabaseForYear, getSeedDatabase } from '../data/seedData';
import { AppDatabase, YearWorkspaceSummary } from '../types';
import { sortDudiAlphabetical } from './formatters';
import { deriveInitialPlotingFromDatabase } from './plotingSync';

export const LEGACY_PRIMARY_YEAR = '2027';
export const DEFAULT_PKL_YEARS = ['2027', '2028', '2029'];

const DB_NAME = 'smkn3_pkl_admin_db';
const DB_VERSION = 1;
const STORE_NAME = 'app_state';
const RECORD_KEY = 'master_database';
const LS_BACKUP_KEY = 'smkn3_pkl_admin_backup_v1';
const DEFAULT_PENGANTAR_NARASI_LS_KEY = 'smkn3_pkl_default_pengantar_narasi_v1';
const CUSTOM_YEARS_LS_KEY = 'smkn3_pkl_custom_years_v1';
const LAST_ACTIVE_YEAR_LS_KEY = 'smkn3_pkl_last_active_year_v1';

export function normalizePklYear(year?: string): string {
  const digits = String(year || '').replace(/[^0-9]/g, '').slice(0, 4);
  return digits.length === 4 ? digits : LEGACY_PRIMARY_YEAR;
}

export function isLegacyPrimaryYear(year?: string): boolean {
  return normalizePklYear(year) === LEGACY_PRIMARY_YEAR;
}

function getRecordKeyForYear(year?: string): string {
  const y = normalizePklYear(year);
  return y === LEGACY_PRIMARY_YEAR ? RECORD_KEY : `${RECORD_KEY}_tahun_${y}`;
}

function getLsBackupKeyForYear(year?: string): string {
  const y = normalizePklYear(year);
  return y === LEGACY_PRIMARY_YEAR ? LS_BACKUP_KEY : `${LS_BACKUP_KEY}_tahun_${y}`;
}

function getNarasiKeyForYear(year?: string): string {
  const y = normalizePklYear(year);
  return y === LEGACY_PRIMARY_YEAR
    ? DEFAULT_PENGANTAR_NARASI_LS_KEY
    : `${DEFAULT_PENGANTAR_NARASI_LS_KEY}_tahun_${y}`;
}

export function loadLastActiveYear(): string {
  if (typeof window === 'undefined') return LEGACY_PRIMARY_YEAR;
  try {
    const raw = window.localStorage.getItem(LAST_ACTIVE_YEAR_LS_KEY);
    return normalizePklYear(raw || LEGACY_PRIMARY_YEAR);
  } catch {
    return LEGACY_PRIMARY_YEAR;
  }
}

export function saveLastActiveYear(year: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LAST_ACTIVE_YEAR_LS_KEY, normalizePklYear(year));
  } catch {
    // Ignore localStorage write error
  }
}

export function loadCustomPklYears(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_YEARS_LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(
        parsed
          .map((item) => String(item || '').replace(/[^0-9]/g, '').slice(0, 4))
          .filter((y) => y.length === 4 && !DEFAULT_PKL_YEARS.includes(y))
      )
    ).sort();
  } catch {
    return [];
  }
}

export function saveCustomPklYears(years: string[]): string[] {
  const clean = Array.from(
    new Set(
      years
        .map((item) => String(item || '').replace(/[^0-9]/g, '').slice(0, 4))
        .filter((y) => y.length === 4 && !DEFAULT_PKL_YEARS.includes(y))
    )
  ).sort();
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CUSTOM_YEARS_LS_KEY, JSON.stringify(clean));
    } catch {
      // Ignore localStorage write error
    }
  }
  return clean;
}

export function getAllAvailableYears(extraYears: string[] = []): string[] {
  const custom = loadCustomPklYears();
  return Array.from(
    new Set(
      [...DEFAULT_PKL_YEARS, ...custom, ...extraYears]
        .map((y) => String(y || '').replace(/[^0-9]/g, '').slice(0, 4))
        .filter((y) => y.length === 4)
    )
  ).sort();
}

export function loadStoredDefaultPengantarNarasi(year: string = LEGACY_PRIMARY_YEAR): {
  defaultPengantarNarasi: string;
  updatedAt: number;
} {
  if (typeof window === 'undefined') {
    return { defaultPengantarNarasi: '', updatedAt: 0 };
  }
  try {
    const raw = window.localStorage.getItem(getNarasiKeyForYear(year));
    if (!raw) return { defaultPengantarNarasi: '', updatedAt: 0 };
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return {
        defaultPengantarNarasi:
          typeof parsed.defaultPengantarNarasi === 'string'
            ? parsed.defaultPengantarNarasi
            : '',
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
      };
    }
  } catch {
    // Ignore localStorage parse error
  }
  return { defaultPengantarNarasi: '', updatedAt: 0 };
}

export function saveStoredDefaultPengantarNarasi(
  defaultPengantarNarasi: string,
  updatedAt: number = Date.now(),
  year: string = LEGACY_PRIMARY_YEAR
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      getNarasiKeyForYear(year),
      JSON.stringify({ defaultPengantarNarasi, updatedAt })
    );
  } catch {
    // Ignore localStorage write error
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB tidak tersedia'));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Gagal membuka IndexedDB'));
  });
}

function normalizeLoadedDb(
  raw: Partial<AppDatabase> | null | undefined,
  year: string = LEGACY_PRIMARY_YEAR
): AppDatabase {
  const cleanYear = normalizePklYear(year);
  const fallback =
    cleanYear === LEGACY_PRIMARY_YEAR
      ? getSeedDatabase()
      : getEmptyDatabaseForYear(cleanYear);

  if (!raw || typeof raw !== 'object') return fallback;

  const rawSiswa = Array.isArray(raw.siswa) ? raw.siswa : fallback.siswa;
  const rawDudi = Array.isArray(raw.dudi) ? raw.dudi : fallback.dudi;
  const normalizedDudi = sortDudiAlphabetical(rawDudi);
  const rawSurat = Array.isArray(raw.surat) ? raw.surat : fallback.surat;
  const rawLampiran = Array.isArray(raw.lampiran) ? raw.lampiran : fallback.lampiran;
  const rawPloting = Array.isArray(raw.ploting)
    ? raw.ploting.map((p, idx) => ({ ...p, no: Number(p.no) || idx + 1 }))
    : cleanYear === LEGACY_PRIMARY_YEAR
      ? deriveInitialPlotingFromDatabase({
          siswaList: rawSiswa,
          dudiList: normalizedDudi,
          suratList: rawSurat,
          lampiranList: rawLampiran,
        })
      : [];

  const mergedSettings = {
    ...DEFAULT_SETTINGS,
    ...(raw.settings || {}),
    tahunPkl: cleanYear === LEGACY_PRIMARY_YEAR
      ? raw.settings?.tahunPkl || LEGACY_PRIMARY_YEAR
      : cleanYear,
  };

  return {
    siswa: rawSiswa,
    dudi: normalizedDudi,
    cqList: Array.isArray(raw.cqList) ? raw.cqList : fallback.cqList,
    programKeahlianList: Array.isArray(raw.programKeahlianList)
      ? raw.programKeahlianList
      : fallback.programKeahlianList,
    surat: rawSurat,
    lampiran: rawLampiran,
    ploting: rawPloting,
    changeLogs: Array.isArray(raw.changeLogs) ? raw.changeLogs : [],
    lastUpdatedMap:
      raw.lastUpdatedMap && typeof raw.lastUpdatedMap === 'object'
        ? { ...raw.lastUpdatedMap }
        : {},
    lastEditInfo: raw.lastEditInfo,
    settings: {
      ...mergedSettings,
      logoWidthPx:
        typeof mergedSettings.logoWidthPx === 'number' && mergedSettings.logoWidthPx > 0
          ? mergedSettings.logoWidthPx
          : DEFAULT_SETTINGS.logoWidthPx,
      logoHeightPx:
        typeof mergedSettings.logoHeightPx === 'number' && mergedSettings.logoHeightPx > 0
          ? mergedSettings.logoHeightPx
          : DEFAULT_SETTINGS.logoHeightPx,
      logoOffsetX:
        typeof mergedSettings.logoOffsetX === 'number'
          ? mergedSettings.logoOffsetX
          : DEFAULT_SETTINGS.logoOffsetX,
      logoOffsetY:
        typeof mergedSettings.logoOffsetY === 'number'
          ? mergedSettings.logoOffsetY
          : DEFAULT_SETTINGS.logoOffsetY,
      logoLockAspect:
        typeof mergedSettings.logoLockAspect === 'boolean'
          ? mergedSettings.logoLockAspect
          : DEFAULT_SETTINGS.logoLockAspect,
    },
    letterPrefs: (() => {
      const lsPref = loadStoredDefaultPengantarNarasi(cleanYear);
      const dbPref = raw.letterPrefs;
      if (
        dbPref &&
        typeof dbPref === 'object' &&
        (Number(dbPref.updatedAt || 0) >= lsPref.updatedAt || !lsPref.defaultPengantarNarasi)
      ) {
        return {
          defaultPengantarNarasi: String(dbPref.defaultPengantarNarasi || ''),
          updatedAt: Number(dbPref.updatedAt || 0),
        };
      }
      return lsPref;
    })(),
  };
}

export async function loadDatabase(year: string = LEGACY_PRIMARY_YEAR): Promise<AppDatabase> {
  const cleanYear = normalizePklYear(year);
  const recordKey = getRecordKeyForYear(cleanYear);
  const lsKey = getLsBackupKeyForYear(cleanYear);

  try {
    const db = await openDatabase();
    const result = await new Promise<AppDatabase | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(recordKey);
      req.onsuccess = () =>
        resolve(req.result ? normalizeLoadedDb(req.result, cleanYear) : null);
      req.onerror = () => reject(req.error);
    });
    if (result) return result;
  } catch {
    // Fallback to localStorage below
  }

  try {
    const rawLs = window.localStorage.getItem(lsKey);
    if (rawLs) {
      return normalizeLoadedDb(JSON.parse(rawLs), cleanYear);
    }
  } catch {
    // Ignore storage read errors
  }

  if (cleanYear === LEGACY_PRIMARY_YEAR) {
    const seed = getSeedDatabase();
    await saveDatabase(seed, cleanYear);
    return seed;
  }

  // For new isolated years (2028, 2029, etc.), return a completely clean empty database
  return getEmptyDatabaseForYear(cleanYear);
}

export async function saveDatabase(
  data: AppDatabase,
  year: string = LEGACY_PRIMARY_YEAR
): Promise<void> {
  const cleanYear = normalizePklYear(year);
  const recordKey = getRecordKeyForYear(cleanYear);
  const lsKey = getLsBackupKeyForYear(cleanYear);

  try {
    window.localStorage.setItem(lsKey, JSON.stringify(data));
  } catch {
    // LocalStorage quota exceeded (e.g., large uploaded images); IndexedDB handles larger blobs
  }

  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(data, recordKey);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore IndexedDB failure if LocalStorage succeeded
  }
}

export async function resetDatabaseToSeed(
  year: string = LEGACY_PRIMARY_YEAR
): Promise<AppDatabase> {
  const cleanYear = normalizePklYear(year);
  const nextDb =
    cleanYear === LEGACY_PRIMARY_YEAR
      ? getSeedDatabase()
      : getEmptyDatabaseForYear(cleanYear);
  await saveDatabase(nextDb, cleanYear);
  return nextDb;
}

export async function readLocalYearSummary(year: string): Promise<YearWorkspaceSummary> {
  const cleanYear = normalizePklYear(year);
  const recordKey = getRecordKeyForYear(cleanYear);
  const lsKey = getLsBackupKeyForYear(cleanYear);

  let raw: Partial<AppDatabase> | null = null;
  try {
    const db = await openDatabase();
    raw = await new Promise<Partial<AppDatabase> | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(recordKey);
      req.onsuccess = () => resolve((req.result as Partial<AppDatabase>) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Fallback to localStorage
  }

  if (!raw && typeof window !== 'undefined') {
    try {
      const str = window.localStorage.getItem(lsKey);
      if (str) raw = JSON.parse(str) as Partial<AppDatabase>;
    } catch {
      raw = null;
    }
  }

  if (!raw) {
    if (cleanYear === LEGACY_PRIMARY_YEAR) {
      const seed = getSeedDatabase();
      return {
        year: cleanYear,
        siswaCount: seed.siswa.length,
        dudiCount: seed.dudi.length,
        suratCount: seed.surat.length,
        plotingCount: seed.ploting.length,
        hasData: true,
        source: 'local',
      };
    }
    return {
      year: cleanYear,
      siswaCount: 0,
      dudiCount: 0,
      suratCount: 0,
      plotingCount: 0,
      hasData: false,
      source: 'empty',
    };
  }

  const siswaCount = Array.isArray(raw.siswa) ? raw.siswa.length : 0;
  const dudiCount = Array.isArray(raw.dudi) ? raw.dudi.length : 0;
  const suratCount = Array.isArray(raw.surat) ? raw.surat.length : 0;
  const plotingCount = Array.isArray(raw.ploting) ? raw.ploting.length : 0;
  const hasData = siswaCount > 0 || dudiCount > 0 || suratCount > 0 || plotingCount > 0;

  return {
    year: cleanYear,
    siswaCount,
    dudiCount,
    suratCount,
    plotingCount,
    hasData,
    source: hasData ? 'local' : 'empty',
  };
}
