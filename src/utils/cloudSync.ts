import { signInWithPopup, signOut, User } from 'firebase/auth';
import {
  collection,
  CollectionReference,
  doc,
  DocumentData,
  DocumentReference,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  QuerySnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  reportFirestoreError,
} from '../firebase';
import {
  AppDatabase,
  DatasetKey,
  LastEditInfo,
  LetterPreferences,
  SchoolSettings,
  SyncSliceKey,
} from '../types';
import { saveStoredDefaultPengantarNarasi } from './storage';

export const DATASET_KEYS: DatasetKey[] = [
  'siswa',
  'dudi',
  'cqList',
  'programKeahlianList',
  'surat',
  'lampiran',
  'ploting',
  'changeLogs',
];

export const ALL_SYNC_SLICES: SyncSliceKey[] = [
  ...DATASET_KEYS,
  'settings',
  'assets',
  'letterPrefs',
];

export type CloudSyncState = 'offline' | 'syncing' | 'synced' | 'error';

export interface CloudSyncPatch {
  datasets?: Partial<Pick<AppDatabase, DatasetKey>>;
  settingsPatch?: Partial<SchoolSettings>;
  letterPrefsPatch?: LetterPreferences;
  timestamps: Partial<Record<SyncSliceKey, number>>;
  lastEditInfo?: LastEditInfo;
  isRemote?: boolean;
  updatedSlices?: SyncSliceKey[];
}

// Per-user, per-slice synchronization guards to prevent out-of-order writes and clock-skew drops
const slicePushQueues = new Map<string, Promise<void>>();
const inFlightPushCountMap = new Map<string, number>();
const lastPushedClientTsMap = new Map<string, number>();
const lastServerUpdatedAtMap = new Map<string, number>();

function sliceKey(uid: string, slice: SyncSliceKey): string {
  return `${uid}::${slice}`;
}

function getInFlightCount(uid: string, slice: SyncSliceKey): number {
  return inFlightPushCountMap.get(sliceKey(uid, slice)) || 0;
}

function getTimestampMillis(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number' && !isNaN(val)) return val;
  if (
    typeof val === 'object' &&
    val !== null &&
    'toMillis' in val &&
    typeof (val as { toMillis: () => number }).toMillis === 'function'
  ) {
    try {
      return (val as { toMillis: () => number }).toMillis() || 0;
    } catch {
      return 0;
    }
  }
  return 0;
}

function isPermissionDeniedError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied');
}

function isUnavailableError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  const msg = error instanceof Error ? error.message : String(error);
  return code === 'unavailable' || msg.includes('Failed to get document because the client is offline');
}

async function fetchDocSmart(
  ref: DocumentReference<DocumentData>,
  forceFromServer?: boolean
) {
  if (!forceFromServer) return getDoc(ref);
  try {
    return await getDocFromServer(ref);
  } catch (error) {
    if (isUnavailableError(error)) {
      return getDoc(ref);
    }
    throw error;
  }
}

async function fetchDocsSmart(
  colRef: CollectionReference<DocumentData>,
  forceFromServer?: boolean
): Promise<QuerySnapshot<DocumentData>> {
  if (!forceFromServer) return getDocs(colRef);
  try {
    return await getDocsFromServer(colRef);
  } catch (error) {
    if (isUnavailableError(error)) {
      return getDocs(colRef);
    }
    throw error;
  }
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    Object.entries(value as Record<string, unknown>).forEach(([k, v]) => {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    });
    return out as T;
  }
  return value;
}

function clampString(val: unknown, maxLen: number): string {
  const s = typeof val === 'string' ? val : String(val ?? '');
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && !isNaN(val) ? val : Number(val);
  if (isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

async function compressDataUrlIfNeeded(dataUrl: string, maxChars = 420000): Promise<string> {
  if (!dataUrl || dataUrl.length <= maxChars) return dataUrl;
  if (typeof document === 'undefined') return dataUrl.slice(0, maxChars);

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 640;
      const ratio = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * ratio));
      canvas.height = Math.max(1, Math.round(img.height * ratio));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl.slice(0, maxChars));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const png = canvas.toDataURL('image/png');
      if (png.length <= maxChars) {
        resolve(png);
        return;
      }
      const jpg = canvas.toDataURL('image/jpeg', 0.82);
      resolve(jpg.length <= maxChars ? jpg : jpg.slice(0, maxChars));
    };
    img.onerror = () => resolve(dataUrl.slice(0, maxChars));
    img.src = dataUrl;
  });
}

function extractSettingsPatch(data: DocumentData): Partial<SchoolSettings> {
  const patch: Partial<SchoolSettings> = {};
  if (data.provinsi !== undefined) patch.provinsi = String(data.provinsi);
  if (data.dinas !== undefined) patch.dinas = String(data.dinas);
  if (data.namaSekolah !== undefined) patch.namaSekolah = String(data.namaSekolah);
  if (data.alamat !== undefined) patch.alamat = String(data.alamat);
  if (data.kontak !== undefined) patch.kontak = String(data.kontak);
  if (data.tempatSurat !== undefined) patch.tempatSurat = String(data.tempatSurat);
  if (data.tahunPkl !== undefined) patch.tahunPkl = String(data.tahunPkl);
  if (data.lampiranText !== undefined) patch.lampiranText = String(data.lampiranText);
  if (data.kepalaSekolah !== undefined) patch.kepalaSekolah = String(data.kepalaSekolah);
  if (data.pangkat !== undefined) patch.pangkat = String(data.pangkat);
  if (data.nip !== undefined) patch.nip = String(data.nip);
  if (data.logoWidthPx !== undefined) patch.logoWidthPx = Number(data.logoWidthPx);
  if (data.logoHeightPx !== undefined) patch.logoHeightPx = Number(data.logoHeightPx);
  if (data.logoOffsetX !== undefined) patch.logoOffsetX = Number(data.logoOffsetX);
  if (data.logoOffsetY !== undefined) patch.logoOffsetY = Number(data.logoOffsetY);
  if (data.logoLockAspect !== undefined) patch.logoLockAspect = Boolean(data.logoLockAspect);
  if (data.showBuiltInStamp !== undefined) patch.showBuiltInStamp = Boolean(data.showBuiltInStamp);
  return patch;
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutGoogle(): Promise<void> {
  await signOut(auth);
}

/**
 * Ensures /users/{uid} and /users/{uid}/profile/info exist in Firestore
 * before any subcollection read/write (Master Gate invariant).
 */
export async function ensureUserWorkspace(user: User): Promise<void> {
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  try {
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      await setDoc(userRef, {
        ownerId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  const profilePath = `users/${user.uid}/profile/info`;
  const profileRef = doc(db, 'users', user.uid, 'profile', 'info');
  const email = clampString(user.email || '', 254);
  const displayName = clampString(user.displayName || email || 'Admin PKL', 160);
  try {
    const profileSnap = await getDoc(profileRef);
    if (!profileSnap.exists()) {
      await setDoc(profileRef, {
        ownerId: user.uid,
        email,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(profileRef, {
        email,
        displayName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, profilePath);
  }
}

async function executePushSlice(params: {
  user: User;
  slice: SyncSliceKey;
  dbState: AppDatabase;
  timestamp: number;
}): Promise<void> {
  const { user, slice, dbState, timestamp } = params;
  const uid = user.uid;
  const email = clampString(user.email || '', 254);

  if (slice === 'settings') {
    const path = `users/${uid}/settings/school`;
    const ref = doc(db, 'users', uid, 'settings', 'school');
    const s = dbState.settings;
    const baseFields = {
      provinsi: clampString(s.provinsi, 200),
      dinas: clampString(s.dinas, 200),
      namaSekolah: clampString(s.namaSekolah, 200),
      alamat: clampString(s.alamat, 300),
      kontak: clampString(s.kontak, 300),
      tempatSurat: clampString(s.tempatSurat, 120),
      tahunPkl: clampString(s.tahunPkl, 32),
      lampiranText: clampString(s.lampiranText, 120),
      kepalaSekolah: clampString(s.kepalaSekolah, 160),
      pangkat: clampString(s.pangkat, 160),
      nip: clampString(s.nip, 64),
      logoWidthPx: clampNum(s.logoWidthPx, 24, 300, 74),
      logoHeightPx: clampNum(s.logoHeightPx, 24, 300, 86),
      logoOffsetX: clampNum(s.logoOffsetX, -200, 300, 0),
      logoOffsetY: clampNum(s.logoOffsetY, -200, 200, 0),
      logoLockAspect: Boolean(s.logoLockAspect),
      showBuiltInStamp: Boolean(s.showBuiltInStamp),
      last_updated: timestamp,
    };

    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ownerId: uid,
          ...baseFields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          ...baseFields,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
    return;
  }

  if (slice === 'assets') {
    const path = `users/${uid}/assets/media`;
    const ref = doc(db, 'users', uid, 'assets', 'media');
    const s = dbState.settings;
    const [logoDataUrl, ttdDataUrl, stempelDataUrl] = await Promise.all([
      compressDataUrlIfNeeded(s.logoDataUrl || ''),
      compressDataUrlIfNeeded(s.ttdDataUrl || ''),
      compressDataUrlIfNeeded(s.stempelDataUrl || ''),
    ]);

    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ownerId: uid,
          logoDataUrl,
          ttdDataUrl,
          stempelDataUrl,
          last_updated: timestamp,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          logoDataUrl,
          ttdDataUrl,
          stempelDataUrl,
          last_updated: timestamp,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
    return;
  }

  if (slice === 'letterPrefs') {
    const path = `users/${uid}/settings/letter_preferences`;
    const ref = doc(db, 'users', uid, 'settings', 'letter_preferences');
    const prefText = clampString(dbState.letterPrefs?.defaultPengantarNarasi || '', 4000);
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ownerId: uid,
          defaultPengantarNarasi: prefText,
          last_updated: timestamp,
          updatedByEmail: email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          defaultPengantarNarasi: prefText,
          last_updated: timestamp,
          updatedByEmail: email,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        console.warn(
          'Dokumen "settings/letter_preferences" belum diizinkan oleh firestore.rules live project. Template narasi tetap tersimpan aman di penyimpanan lokal.'
        );
        return;
      }
      handleFirestoreError(error, OperationType.WRITE, path);
    }
    return;
  }

  // Dataset list slice
  const datasetKey: DatasetKey = slice;
  const path = `users/${uid}/datasets/${datasetKey}`;
  const ref = doc(db, 'users', uid, 'datasets', datasetKey);
  const rawItems = dbState[datasetKey] || [];
  const boundedItems = stripUndefinedDeep(rawItems.slice(0, 5000));

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        datasetKey,
        items: boundedItems,
        last_updated: timestamp,
        updatedByEmail: email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        items: boundedItems,
        last_updated: timestamp,
        updatedByEmail: email,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    if (datasetKey === 'ploting' && isPermissionDeniedError(error)) {
      console.warn(
        'Dataset "ploting" belum diizinkan oleh firestore.rules live project. Data ploting tetap tersimpan secara lokal & tersinkronisasi via Surat/Lampiran.'
      );
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function pushSliceToCloud(params: {
  user: User;
  slice: SyncSliceKey;
  dbState: AppDatabase;
  timestamp: number;
}): Promise<void> {
  const { user, slice, timestamp } = params;
  const key = sliceKey(user.uid, slice);

  lastPushedClientTsMap.set(key, timestamp);
  inFlightPushCountMap.set(key, (inFlightPushCountMap.get(key) || 0) + 1);

  const prevPromise = slicePushQueues.get(key) || Promise.resolve();
  const nextPromise = prevPromise
    .catch(() => {
      // Continue queue even if a previous write failed
    })
    .then(() => executePushSlice(params))
    .finally(() => {
      const remaining = Math.max(0, (inFlightPushCountMap.get(key) || 1) - 1);
      inFlightPushCountMap.set(key, remaining);
    });

  slicePushQueues.set(key, nextPromise);
  return nextPromise;
}

async function executePushDatasetsBatch(params: {
  user: User;
  datasetSlices: DatasetKey[];
  dbState: AppDatabase;
  timestamp: number;
}): Promise<void> {
  const { user, datasetSlices, dbState, timestamp } = params;
  if (datasetSlices.length === 0) return;

  const uid = user.uid;
  const email = clampString(user.email || '', 254);

  const commitBatchForSlices = async (targetSlices: DatasetKey[]) => {
    if (targetSlices.length === 0) return;
    const refs = targetSlices.map((datasetKey) => ({
      datasetKey,
      ref: doc(db, 'users', uid, 'datasets', datasetKey),
    }));
    const snaps = await Promise.all(refs.map(({ ref }) => getDoc(ref)));

    const batch = writeBatch(db);
    refs.forEach(({ datasetKey, ref }, idx) => {
      const rawItems = dbState[datasetKey] || [];
      const boundedItems = stripUndefinedDeep(rawItems.slice(0, 5000));
      if (!snaps[idx].exists()) {
        batch.set(ref, {
          ownerId: uid,
          datasetKey,
          items: boundedItems,
          last_updated: timestamp,
          updatedByEmail: email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(ref, {
          items: boundedItems,
          last_updated: timestamp,
          updatedByEmail: email,
          updatedAt: serverTimestamp(),
        });
      }
    });

    await batch.commit();
  };

  try {
    await commitBatchForSlices(datasetSlices);
  } catch (error) {
    if (datasetSlices.includes('ploting') && isPermissionDeniedError(error)) {
      console.warn(
        'Dataset "ploting" belum diizinkan oleh firestore.rules live project. Melanjutkan batch untuk dataset lainnya.'
      );
      const fallbackSlices = datasetSlices.filter((s) => s !== 'ploting');
      try {
        await commitBatchForSlices(fallbackSlices);
        return;
      } catch (fallbackErr) {
        handleFirestoreError(fallbackErr, OperationType.WRITE, `users/${uid}/datasets`);
      }
    }
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/datasets`);
  }
}

export function pushSlicesBatchToCloud(params: {
  user: User;
  slices: SyncSliceKey[];
  dbState: AppDatabase;
  timestamp: number;
}): Promise<void> {
  const { user, slices, dbState, timestamp } = params;
  const uniqueSlices = Array.from(new Set(slices));
  const datasetSlices = uniqueSlices.filter((s): s is DatasetKey =>
    DATASET_KEYS.includes(s as DatasetKey)
  );
  const nonDatasetSlices = uniqueSlices.filter(
    (s) => !DATASET_KEYS.includes(s as DatasetKey)
  );

  const tasks: Promise<void>[] = [];

  if (datasetSlices.length === 1) {
    tasks.push(
      pushSliceToCloud({
        user,
        slice: datasetSlices[0],
        dbState,
        timestamp,
      })
    );
  } else if (datasetSlices.length > 1) {
    const keys = datasetSlices.map((s) => sliceKey(user.uid, s));
    keys.forEach((k) => {
      lastPushedClientTsMap.set(k, timestamp);
      inFlightPushCountMap.set(k, (inFlightPushCountMap.get(k) || 0) + 1);
    });

    const prevChain = Promise.all(
      keys.map((k) => slicePushQueues.get(k) || Promise.resolve())
    ).catch(() => {
      // Continue queue even if an earlier write failed
    });

    const batchPromise = prevChain
      .then(() =>
        executePushDatasetsBatch({
          user,
          datasetSlices,
          dbState,
          timestamp,
        })
      )
      .finally(() => {
        keys.forEach((k) => {
          const remaining = Math.max(0, (inFlightPushCountMap.get(k) || 1) - 1);
          inFlightPushCountMap.set(k, remaining);
        });
      });

    keys.forEach((k) => {
      slicePushQueues.set(k, batchPromise);
    });
    tasks.push(batchPromise);
  }

  nonDatasetSlices.forEach((slice) => {
    tasks.push(
      pushSliceToCloud({
        user,
        slice,
        dbState,
        timestamp,
      })
    );
  });

  return Promise.all(tasks).then(() => undefined);
}

export async function pushAllLocalToCloud(params: {
  user: User;
  dbState: AppDatabase;
  forceNewTimestamp?: boolean;
}): Promise<Record<SyncSliceKey, number>> {
  const { user, dbState, forceNewTimestamp } = params;
  const now = Date.now();
  const nextMap: Record<SyncSliceKey, number> = {
    siswa: dbState.lastUpdatedMap?.siswa || now,
    dudi: dbState.lastUpdatedMap?.dudi || now,
    cqList: dbState.lastUpdatedMap?.cqList || now,
    programKeahlianList: dbState.lastUpdatedMap?.programKeahlianList || now,
    surat: dbState.lastUpdatedMap?.surat || now,
    lampiran: dbState.lastUpdatedMap?.lampiran || now,
    ploting: dbState.lastUpdatedMap?.ploting || now,
    changeLogs: dbState.lastUpdatedMap?.changeLogs || now,
    settings: dbState.lastUpdatedMap?.settings || now,
    assets: dbState.lastUpdatedMap?.assets || now,
    letterPrefs: dbState.lastUpdatedMap?.letterPrefs || now,
  };

  if (forceNewTimestamp) {
    ALL_SYNC_SLICES.forEach((k) => {
      nextMap[k] = now;
    });
  }

  await ensureUserWorkspace(user);
  for (const slice of ALL_SYNC_SLICES) {
    await pushSliceToCloud({
      user,
      slice,
      dbState,
      timestamp: nextMap[slice],
    });
  }

  return nextMap;
}

export interface ReconcileCloudResult {
  pulledSlices: SyncSliceKey[];
  pushedSlices: SyncSliceKey[];
}

export async function reconcileCloudOnConnect(params: {
  user: User;
  getLocalDb: () => AppDatabase;
  onApplyCloudPatch: (patch: CloudSyncPatch) => void;
  forceFromServer?: boolean;
}): Promise<ReconcileCloudResult> {
  const { user, getLocalDb, onApplyCloudPatch, forceFromServer } = params;
  const uid = user.uid;

  await ensureUserWorkspace(user);

  const datasetsPath = `users/${uid}/datasets`;
  const settingsPath = `users/${uid}/settings/school`;
  const assetsPath = `users/${uid}/assets/media`;

  const datasetDocsMap = new Map<string, Record<string, unknown>>();
  try {
    const snap = await fetchDocsSmart(collection(db, 'users', uid, 'datasets'), forceFromServer);
    snap.forEach((d) => {
      datasetDocsMap.set(d.id, d.data() as Record<string, unknown>);
    });
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      // Fallback per-document read if collection list is restricted (e.g. partial rule rollout on live project)
      await Promise.all(
        DATASET_KEYS.map(async (key) => {
          try {
            const docSnap = await fetchDocSmart(
              doc(db, 'users', uid, 'datasets', key),
              forceFromServer
            );
            if (docSnap.exists()) {
              datasetDocsMap.set(key, docSnap.data() as Record<string, unknown>);
            }
          } catch (docErr) {
            if (!(key === 'ploting' && isPermissionDeniedError(docErr))) {
              handleFirestoreError(docErr, OperationType.GET, `${datasetsPath}/${key}`);
            }
          }
        })
      );
    } else {
      handleFirestoreError(error, OperationType.LIST, datasetsPath);
    }
  }

  let settingsCloud: Record<string, unknown> | null = null;
  try {
    const sSnap = await fetchDocSmart(
      doc(db, 'users', uid, 'settings', 'school'),
      forceFromServer
    );
    if (sSnap.exists()) settingsCloud = sSnap.data() as Record<string, unknown>;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, settingsPath);
  }

  let assetsCloud: Record<string, unknown> | null = null;
  try {
    const aSnap = await fetchDocSmart(
      doc(db, 'users', uid, 'assets', 'media'),
      forceFromServer
    );
    if (aSnap.exists()) assetsCloud = aSnap.data() as Record<string, unknown>;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, assetsPath);
  }

  let letterPrefsCloud: Record<string, unknown> | null = null;
  const letterPrefsPath = `users/${uid}/settings/letter_preferences`;
  try {
    const lpSnap = await fetchDocSmart(
      doc(db, 'users', uid, 'settings', 'letter_preferences'),
      forceFromServer
    );
    if (lpSnap.exists()) letterPrefsCloud = lpSnap.data() as Record<string, unknown>;
  } catch (error) {
    if (!isPermissionDeniedError(error)) {
      handleFirestoreError(error, OperationType.GET, letterPrefsPath);
    }
  }

  const localDb = getLocalDb();
  const datasetsPatch: Partial<Pick<AppDatabase, DatasetKey>> = {};
  let settingsPatch: Partial<SchoolSettings> | undefined;
  let letterPrefsPatch: LetterPreferences | undefined;
  const nextTimestamps: Partial<Record<SyncSliceKey, number>> = {};
  const updatedSlices: SyncSliceKey[] = [];
  const toUpload: Array<{ slice: SyncSliceKey; ts: number }> = [];
  let latestCloudEdit: LastEditInfo | undefined;

  const trackLatestEdit = (
    slice: SyncSliceKey,
    docData: Record<string, unknown> | null | undefined,
    fallbackEmail: string
  ) => {
    if (!docData) return;
    const clientTs = Number(docData.last_updated || 0);
    const serverMs = getTimestampMillis(docData.updatedAt);
    const effectiveTs = Math.max(clientTs, serverMs);
    if (serverMs > 0) {
      const k = sliceKey(uid, slice);
      lastServerUpdatedAtMap.set(k, Math.max(lastServerUpdatedAtMap.get(k) || 0, serverMs));
    }
    if (effectiveTs > 0 && (!latestCloudEdit || effectiveTs >= latestCloudEdit.updatedAt)) {
      latestCloudEdit = {
        updatedBy: String(docData.updatedByEmail || fallbackEmail || 'Admin PKL'),
        updatedAt: effectiveTs,
        slice,
      };
    }
  };

  for (const key of DATASET_KEYS) {
    const k = sliceKey(uid, key);
    const prevKnownServerMs = lastServerUpdatedAtMap.get(k) || 0;
    const localTs = Number(localDb.lastUpdatedMap?.[key] || 0);
    const cloudDoc = datasetDocsMap.get(key);
    const cloudTs = Number(cloudDoc?.last_updated || 0);
    const cloudServerMs = getTimestampMillis(cloudDoc?.updatedAt);
    trackLatestEdit(key, cloudDoc, user.email || '');

    const serverHasNewerCommit =
      Boolean(forceFromServer) &&
      cloudServerMs > prevKnownServerMs &&
      getInFlightCount(uid, key) === 0;

    if (
      cloudDoc &&
      Array.isArray(cloudDoc.items) &&
      (cloudTs > localTs || (localTs === 0 && cloudServerMs > 0) || serverHasNewerCommit)
    ) {
      const appliedTs = Math.max(cloudTs, cloudServerMs, localTs + (serverHasNewerCommit ? 1 : 0), 1);
      (datasetsPatch as Record<DatasetKey, unknown[]>)[key] = cloudDoc.items;
      nextTimestamps[key] = appliedTs;
      updatedSlices.push(key);
    } else if (!cloudDoc || (localTs > cloudTs && !serverHasNewerCommit)) {
      const uploadTs = localTs > 0 ? localTs : Date.now();
      nextTimestamps[key] = uploadTs;
      toUpload.push({ slice: key, ts: uploadTs });
    }
  }

  // Settings slice
  const settingsKnownServerMs = lastServerUpdatedAtMap.get(sliceKey(uid, 'settings')) || 0;
  const localSettingsTs = Number(localDb.lastUpdatedMap?.settings || 0);
  const cloudSettingsTs = Number(settingsCloud?.last_updated || 0);
  const cloudSettingsServerMs = getTimestampMillis(settingsCloud?.updatedAt);
  trackLatestEdit('settings', settingsCloud, user.email || '');
  const settingsServerNewer =
    Boolean(forceFromServer) &&
    cloudSettingsServerMs > settingsKnownServerMs &&
    getInFlightCount(uid, 'settings') === 0;

  if (
    settingsCloud &&
    (cloudSettingsTs > localSettingsTs ||
      (localSettingsTs === 0 && cloudSettingsServerMs > 0) ||
      settingsServerNewer)
  ) {
    settingsPatch = {
      ...(settingsPatch || {}),
      ...extractSettingsPatch(settingsCloud),
    };
    nextTimestamps.settings = Math.max(
      cloudSettingsTs,
      cloudSettingsServerMs,
      localSettingsTs + (settingsServerNewer ? 1 : 0),
      1
    );
    updatedSlices.push('settings');
  } else if (!settingsCloud || (localSettingsTs > cloudSettingsTs && !settingsServerNewer)) {
    const uploadTs = localSettingsTs > 0 ? localSettingsTs : Date.now();
    nextTimestamps.settings = uploadTs;
    toUpload.push({ slice: 'settings', ts: uploadTs });
  }

  // Assets slice
  const assetsKnownServerMs = lastServerUpdatedAtMap.get(sliceKey(uid, 'assets')) || 0;
  const localAssetsTs = Number(localDb.lastUpdatedMap?.assets || 0);
  const cloudAssetsTs = Number(assetsCloud?.last_updated || 0);
  const cloudAssetsServerMs = getTimestampMillis(assetsCloud?.updatedAt);
  trackLatestEdit('assets', assetsCloud, user.email || '');
  const assetsServerNewer =
    Boolean(forceFromServer) &&
    cloudAssetsServerMs > assetsKnownServerMs &&
    getInFlightCount(uid, 'assets') === 0;

  if (
    assetsCloud &&
    (cloudAssetsTs > localAssetsTs ||
      (localAssetsTs === 0 && cloudAssetsServerMs > 0) ||
      assetsServerNewer)
  ) {
    settingsPatch = {
      ...(settingsPatch || {}),
      logoDataUrl: String(assetsCloud.logoDataUrl ?? ''),
      ttdDataUrl: String(assetsCloud.ttdDataUrl ?? ''),
      stempelDataUrl: String(assetsCloud.stempelDataUrl ?? ''),
    };
    nextTimestamps.assets = Math.max(
      cloudAssetsTs,
      cloudAssetsServerMs,
      localAssetsTs + (assetsServerNewer ? 1 : 0),
      1
    );
    updatedSlices.push('assets');
  } else if (!assetsCloud || (localAssetsTs > cloudAssetsTs && !assetsServerNewer)) {
    const uploadTs = localAssetsTs > 0 ? localAssetsTs : Date.now();
    nextTimestamps.assets = uploadTs;
    toUpload.push({ slice: 'assets', ts: uploadTs });
  }

  // Letter Preferences slice (custom default Pengantar narrative)
  const lpKnownServerMs = lastServerUpdatedAtMap.get(sliceKey(uid, 'letterPrefs')) || 0;
  const localLpTs = Number(
    localDb.lastUpdatedMap?.letterPrefs || localDb.letterPrefs?.updatedAt || 0
  );
  const cloudLpTs = Number(letterPrefsCloud?.last_updated || 0);
  const cloudLpServerMs = getTimestampMillis(letterPrefsCloud?.updatedAt);
  trackLatestEdit('letterPrefs', letterPrefsCloud, user.email || '');
  const lpServerNewer =
    Boolean(forceFromServer) &&
    cloudLpServerMs > lpKnownServerMs &&
    getInFlightCount(uid, 'letterPrefs') === 0;

  if (
    letterPrefsCloud &&
    (cloudLpTs > localLpTs ||
      (localLpTs === 0 && cloudLpServerMs > 0) ||
      lpServerNewer)
  ) {
    const appliedTs = Math.max(
      cloudLpTs,
      cloudLpServerMs,
      localLpTs + (lpServerNewer ? 1 : 0),
      1
    );
    const syncedNarasi = String(letterPrefsCloud.defaultPengantarNarasi ?? '');
    letterPrefsPatch = {
      defaultPengantarNarasi: syncedNarasi,
      updatedAt: appliedTs,
    };
    saveStoredDefaultPengantarNarasi(syncedNarasi, appliedTs);
    nextTimestamps.letterPrefs = appliedTs;
    updatedSlices.push('letterPrefs');
  } else if (
    (localDb.letterPrefs?.defaultPengantarNarasi || localLpTs > 0) &&
    (!letterPrefsCloud || (localLpTs > cloudLpTs && !lpServerNewer))
  ) {
    const uploadTs = localLpTs > 0 ? localLpTs : Date.now();
    nextTimestamps.letterPrefs = uploadTs;
    toUpload.push({ slice: 'letterPrefs', ts: uploadTs });
  }

  if (
    Object.keys(datasetsPatch).length > 0 ||
    settingsPatch ||
    letterPrefsPatch ||
    Object.keys(nextTimestamps).length > 0 ||
    latestCloudEdit
  ) {
    onApplyCloudPatch({
      datasets: Object.keys(datasetsPatch).length > 0 ? datasetsPatch : undefined,
      settingsPatch,
      letterPrefsPatch,
      timestamps: nextTimestamps,
      lastEditInfo: latestCloudEdit,
      isRemote: false,
      updatedSlices,
    });
  }

  for (const item of toUpload) {
    await pushSliceToCloud({
      user,
      slice: item.slice,
      dbState: localDb,
      timestamp: item.ts,
    });
  }

  return {
    pulledSlices: updatedSlices,
    pushedSlices: toUpload.map((u) => u.slice),
  };
}

export function subscribeCloudWorkspace(params: {
  user: User;
  getLocalDb: () => AppDatabase;
  onApplyCloudPatch: (patch: CloudSyncPatch) => void;
  onSyncActivity?: (activity: { timestamp: number; editInfo?: LastEditInfo }) => void;
  onSyncError?: (message: string) => void;
}): () => void {
  const { user, getLocalDb, onApplyCloudPatch, onSyncActivity, onSyncError } = params;
  const uid = user.uid;

  const processDatasetDoc = (
    key: DatasetKey,
    data: DocumentData,
    hasPendingWrites: boolean
  ): {
    items?: unknown[];
    clientTs?: number;
    editInfo?: LastEditInfo;
    ackedOwnWrite?: boolean;
  } => {
    const k = sliceKey(uid, key);
    const cloudTs = Number(data?.last_updated || 0);
    const serverMs = getTimestampMillis(data?.updatedAt);
    const updatedBy = String(data?.updatedByEmail || user.email || 'Admin PKL');
    const lastKnownServerMs = lastServerUpdatedAtMap.get(k) || 0;
    const lastPushedTs = lastPushedClientTsMap.get(k) || 0;

    if (hasPendingWrites) {
      return {};
    }

    if (serverMs > lastKnownServerMs) {
      lastServerUpdatedAtMap.set(k, serverMs);
    }

    const editInfo: LastEditInfo | undefined =
      Math.max(cloudTs, serverMs) > 0
        ? {
            updatedBy,
            updatedAt: Math.max(cloudTs, serverMs),
            slice: key,
          }
        : undefined;

    // Own write confirmation from server: update server timestamp baseline without overwriting
    if (cloudTs > 0 && cloudTs === lastPushedTs) {
      return { ackedOwnWrite: true, editInfo };
    }

    if (getInFlightCount(uid, key) > 0) {
      return {};
    }

    const localDb = getLocalDb();
    const localTs = Number(localDb.lastUpdatedMap?.[key] || 0);
    const isNewerByClient = cloudTs > localTs;
    const isNewerByServer = serverMs > 0 && serverMs > lastKnownServerMs;

    if ((isNewerByClient || isNewerByServer) && Array.isArray(data?.items)) {
      const appliedTs = Math.max(cloudTs, localTs + 1);
      return {
        items: data.items as unknown[],
        clientTs: appliedTs,
        editInfo,
      };
    }

    return {};
  };

  let unsubDatasetsPrimary: (() => void) | null = null;
  const perDocUnsubs: Array<() => void> = [];
  let disposed = false;

  const attachPerDocDatasetListeners = () => {
    if (disposed || perDocUnsubs.length > 0) return;
    DATASET_KEYS.forEach((key) => {
      const docPath = `users/${uid}/datasets/${key}`;
      const unsub = onSnapshot(
        doc(db, 'users', uid, 'datasets', key),
        (docSnap) => {
          if (!docSnap.exists()) return;
          const res = processDatasetDoc(key, docSnap.data(), docSnap.metadata.hasPendingWrites);
          if (res.items && res.clientTs !== undefined) {
            onApplyCloudPatch({
              datasets: { [key]: res.items } as Partial<Pick<AppDatabase, DatasetKey>>,
              timestamps: { [key]: res.clientTs },
              lastEditInfo: res.editInfo,
              isRemote: true,
              updatedSlices: [key],
            });
            onSyncActivity?.({ timestamp: Date.now(), editInfo: res.editInfo });
          } else if (res.ackedOwnWrite) {
            onSyncActivity?.({ timestamp: Date.now(), editInfo: res.editInfo });
          }
        },
        (error) => {
          if (key === 'ploting' && isPermissionDeniedError(error)) {
            return;
          }
          const info = reportFirestoreError(error, OperationType.GET, docPath);
          onSyncError?.(info.error);
        }
      );
      perDocUnsubs.push(unsub);
    });
  };

  const datasetsPath = `users/${uid}/datasets`;
  unsubDatasetsPrimary = onSnapshot(
    collection(db, 'users', uid, 'datasets'),
    (snapshot) => {
      const datasetsPatch: Partial<Pick<AppDatabase, DatasetKey>> = {};
      const nextTs: Partial<Record<SyncSliceKey, number>> = {};
      const updatedSlices: SyncSliceKey[] = [];
      let newestEdit: LastEditInfo | undefined;
      let anyAck = false;

      snapshot.forEach((docSnap) => {
        const key = docSnap.id as DatasetKey;
        if (!DATASET_KEYS.includes(key)) return;
        const res = processDatasetDoc(key, docSnap.data(), docSnap.metadata.hasPendingWrites);
        if (res.editInfo && (!newestEdit || res.editInfo.updatedAt >= newestEdit.updatedAt)) {
          newestEdit = res.editInfo;
        }
        if (res.items && res.clientTs !== undefined) {
          (datasetsPatch as Record<DatasetKey, unknown[]>)[key] = res.items;
          nextTs[key] = res.clientTs;
          updatedSlices.push(key);
        } else if (res.ackedOwnWrite) {
          anyAck = true;
        }
      });

      if (updatedSlices.length > 0) {
        onApplyCloudPatch({
          datasets: datasetsPatch,
          timestamps: nextTs,
          lastEditInfo: newestEdit,
          isRemote: true,
          updatedSlices,
        });
        onSyncActivity?.({ timestamp: Date.now(), editInfo: newestEdit });
      } else if (anyAck) {
        onSyncActivity?.({ timestamp: Date.now(), editInfo: newestEdit });
      }
    },
    (error) => {
      if (isPermissionDeniedError(error)) {
        attachPerDocDatasetListeners();
        return;
      }
      const info = reportFirestoreError(error, OperationType.LIST, datasetsPath);
      onSyncError?.(info.error);
    }
  );

  const settingsPath = `users/${uid}/settings/school`;
  const unsubSettings = onSnapshot(
    doc(db, 'users', uid, 'settings', 'school'),
    (docSnap) => {
      if (!docSnap.exists() || docSnap.metadata.hasPendingWrites) return;
      const k = sliceKey(uid, 'settings');
      const data = docSnap.data();
      const cloudTs = Number(data?.last_updated || 0);
      const serverMs = getTimestampMillis(data?.updatedAt);
      const lastKnownServerMs = lastServerUpdatedAtMap.get(k) || 0;
      const lastPushedTs = lastPushedClientTsMap.get(k) || 0;

      if (serverMs > lastKnownServerMs) {
        lastServerUpdatedAtMap.set(k, serverMs);
      }

      const editInfo: LastEditInfo = {
        updatedBy: String(data?.updatedByEmail || user.email || 'Admin PKL'),
        updatedAt: Math.max(cloudTs, serverMs, Date.now()),
        slice: 'settings',
      };

      if (cloudTs > 0 && cloudTs === lastPushedTs) {
        onSyncActivity?.({ timestamp: Date.now(), editInfo });
        return;
      }
      if (getInFlightCount(uid, 'settings') > 0) return;

      const localDb = getLocalDb();
      const localTs = Number(localDb.lastUpdatedMap?.settings || 0);
      const isNewerByClient = cloudTs > localTs;
      const isNewerByServer = serverMs > 0 && serverMs > lastKnownServerMs;

      if (isNewerByClient || isNewerByServer) {
        const appliedTs = Math.max(cloudTs, localTs + 1);
        onApplyCloudPatch({
          settingsPatch: extractSettingsPatch(data),
          timestamps: { settings: appliedTs },
          lastEditInfo: editInfo,
          isRemote: true,
          updatedSlices: ['settings'],
        });
        onSyncActivity?.({ timestamp: Date.now(), editInfo });
      }
    },
    (error) => {
      const info = reportFirestoreError(error, OperationType.GET, settingsPath);
      onSyncError?.(info.error);
    }
  );

  const assetsPath = `users/${uid}/assets/media`;
  const unsubAssets = onSnapshot(
    doc(db, 'users', uid, 'assets', 'media'),
    (docSnap) => {
      if (!docSnap.exists() || docSnap.metadata.hasPendingWrites) return;
      const k = sliceKey(uid, 'assets');
      const data = docSnap.data();
      const cloudTs = Number(data?.last_updated || 0);
      const serverMs = getTimestampMillis(data?.updatedAt);
      const lastKnownServerMs = lastServerUpdatedAtMap.get(k) || 0;
      const lastPushedTs = lastPushedClientTsMap.get(k) || 0;

      if (serverMs > lastKnownServerMs) {
        lastServerUpdatedAtMap.set(k, serverMs);
      }

      const editInfo: LastEditInfo = {
        updatedBy: String(data?.updatedByEmail || user.email || 'Admin PKL'),
        updatedAt: Math.max(cloudTs, serverMs, Date.now()),
        slice: 'assets',
      };

      if (cloudTs > 0 && cloudTs === lastPushedTs) {
        onSyncActivity?.({ timestamp: Date.now(), editInfo });
        return;
      }
      if (getInFlightCount(uid, 'assets') > 0) return;

      const localDb = getLocalDb();
      const localTs = Number(localDb.lastUpdatedMap?.assets || 0);
      const isNewerByClient = cloudTs > localTs;
      const isNewerByServer = serverMs > 0 && serverMs > lastKnownServerMs;

      if (isNewerByClient || isNewerByServer) {
        const appliedTs = Math.max(cloudTs, localTs + 1);
        onApplyCloudPatch({
          settingsPatch: {
            logoDataUrl: String(data.logoDataUrl ?? ''),
            ttdDataUrl: String(data.ttdDataUrl ?? ''),
            stempelDataUrl: String(data.stempelDataUrl ?? ''),
          },
          timestamps: { assets: appliedTs },
          lastEditInfo: editInfo,
          isRemote: true,
          updatedSlices: ['assets'],
        });
        onSyncActivity?.({ timestamp: Date.now(), editInfo });
      }
    },
    (error) => {
      const info = reportFirestoreError(error, OperationType.GET, assetsPath);
      onSyncError?.(info.error);
    }
  );

  const letterPrefsPath = `users/${uid}/settings/letter_preferences`;
  const unsubLetterPrefs = onSnapshot(
    doc(db, 'users', uid, 'settings', 'letter_preferences'),
    (docSnap) => {
      if (!docSnap.exists() || docSnap.metadata.hasPendingWrites) return;
      const k = sliceKey(uid, 'letterPrefs');
      const data = docSnap.data();
      const cloudTs = Number(data?.last_updated || 0);
      const serverMs = getTimestampMillis(data?.updatedAt);
      const lastKnownServerMs = lastServerUpdatedAtMap.get(k) || 0;
      const lastPushedTs = lastPushedClientTsMap.get(k) || 0;

      if (serverMs > lastKnownServerMs) {
        lastServerUpdatedAtMap.set(k, serverMs);
      }

      const editInfo: LastEditInfo = {
        updatedBy: String(data?.updatedByEmail || user.email || 'Admin PKL'),
        updatedAt: Math.max(cloudTs, serverMs, Date.now()),
        slice: 'letterPrefs',
      };

      if (cloudTs > 0 && cloudTs === lastPushedTs) {
        onSyncActivity?.({ timestamp: Date.now(), editInfo });
        return;
      }
      if (getInFlightCount(uid, 'letterPrefs') > 0) return;

      const localDb = getLocalDb();
      const localTs = Number(
        localDb.lastUpdatedMap?.letterPrefs || localDb.letterPrefs?.updatedAt || 0
      );
      const isNewerByClient = cloudTs > localTs;
      const isNewerByServer = serverMs > 0 && serverMs > lastKnownServerMs;

      if (isNewerByClient || isNewerByServer) {
        const appliedTs = Math.max(cloudTs, localTs + 1);
        const syncedNarasi = String(data.defaultPengantarNarasi ?? '');
        saveStoredDefaultPengantarNarasi(syncedNarasi, appliedTs);
        onApplyCloudPatch({
          letterPrefsPatch: {
            defaultPengantarNarasi: syncedNarasi,
            updatedAt: appliedTs,
          },
          timestamps: { letterPrefs: appliedTs },
          lastEditInfo: editInfo,
          isRemote: true,
          updatedSlices: ['letterPrefs'],
        });
        onSyncActivity?.({ timestamp: Date.now(), editInfo });
      }
    },
    (error) => {
      if (isPermissionDeniedError(error)) {
        return;
      }
      const info = reportFirestoreError(error, OperationType.GET, letterPrefsPath);
      onSyncError?.(info.error);
    }
  );

  return () => {
    disposed = true;
    unsubDatasetsPrimary?.();
    perDocUnsubs.forEach((u) => u());
    unsubSettings();
    unsubAssets();
    unsubLetterPrefs();
  };
}
