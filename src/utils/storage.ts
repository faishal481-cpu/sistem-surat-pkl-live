import { DEFAULT_SETTINGS, getSeedDatabase } from '../data/seedData';
import { AppDatabase } from '../types';
import { sortDudiAlphabetical } from './formatters';
import { deriveInitialPlotingFromDatabase } from './plotingSync';

const DB_NAME = 'smkn3_pkl_admin_db';
const DB_VERSION = 1;
const STORE_NAME = 'app_state';
const RECORD_KEY = 'master_database';
const LS_BACKUP_KEY = 'smkn3_pkl_admin_backup_v1';
const DEFAULT_PENGANTAR_NARASI_LS_KEY = 'smkn3_pkl_default_pengantar_narasi_v1';

export function loadStoredDefaultPengantarNarasi(): {
  defaultPengantarNarasi: string;
  updatedAt: number;
} {
  if (typeof window === 'undefined') {
    return { defaultPengantarNarasi: '', updatedAt: 0 };
  }
  try {
    const raw = window.localStorage.getItem(DEFAULT_PENGANTAR_NARASI_LS_KEY);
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
  updatedAt: number = Date.now()
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      DEFAULT_PENGANTAR_NARASI_LS_KEY,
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

function normalizeLoadedDb(raw: Partial<AppDatabase> | null | undefined): AppDatabase {
  const seed = getSeedDatabase();
  if (!raw || typeof raw !== 'object') return seed;
  const rawSiswa = Array.isArray(raw.siswa) ? raw.siswa : seed.siswa;
  const rawDudi = Array.isArray(raw.dudi) ? raw.dudi : seed.dudi;
  const normalizedDudi = sortDudiAlphabetical(rawDudi);
  const rawSurat = Array.isArray(raw.surat) ? raw.surat : seed.surat;
  const rawLampiran = Array.isArray(raw.lampiran) ? raw.lampiran : seed.lampiran;
  const rawPloting = Array.isArray(raw.ploting)
    ? raw.ploting.map((p, idx) => ({ ...p, no: Number(p.no) || idx + 1 }))
    : deriveInitialPlotingFromDatabase({
        siswaList: rawSiswa,
        dudiList: normalizedDudi,
        suratList: rawSurat,
        lampiranList: rawLampiran,
      });

  const mergedSettings = {
    ...DEFAULT_SETTINGS,
    ...(raw.settings || {}),
  };
  return {
    siswa: rawSiswa,
    dudi: normalizedDudi,
    cqList: Array.isArray(raw.cqList) ? raw.cqList : seed.cqList,
    programKeahlianList: Array.isArray(raw.programKeahlianList)
      ? raw.programKeahlianList
      : seed.programKeahlianList,
    surat: rawSurat,
    lampiran: rawLampiran,
    ploting: rawPloting,
    changeLogs: Array.isArray(raw.changeLogs) ? raw.changeLogs : [],
    lastUpdatedMap:
      raw.lastUpdatedMap && typeof raw.lastUpdatedMap === 'object'
        ? { ...raw.lastUpdatedMap }
        : {},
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
      const lsPref = loadStoredDefaultPengantarNarasi();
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

export async function loadDatabase(): Promise<AppDatabase> {
  try {
    const db = await openDatabase();
    const result = await new Promise<AppDatabase | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(RECORD_KEY);
      req.onsuccess = () => resolve(req.result ? normalizeLoadedDb(req.result) : null);
      req.onerror = () => reject(req.error);
    });
    if (result) return result;
  } catch {
    // Fallback to localStorage below
  }

  try {
    const rawLs = window.localStorage.getItem(LS_BACKUP_KEY);
    if (rawLs) {
      return normalizeLoadedDb(JSON.parse(rawLs));
    }
  } catch {
    // Ignore storage read errors
  }

  const seed = getSeedDatabase();
  await saveDatabase(seed);
  return seed;
}

export async function saveDatabase(data: AppDatabase): Promise<void> {
  try {
    window.localStorage.setItem(LS_BACKUP_KEY, JSON.stringify(data));
  } catch {
    // LocalStorage quota exceeded (e.g., large uploaded images); IndexedDB handles larger blobs
  }

  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(data, RECORD_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore IndexedDB failure if LocalStorage succeeded
  }
}

export async function resetDatabaseToSeed(): Promise<AppDatabase> {
  const seed = getSeedDatabase();
  await saveDatabase(seed);
  return seed;
}
