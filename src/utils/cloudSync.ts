import { signInWithPopup, signOut, User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import { AppDatabase, DatasetKey, SchoolSettings, SyncSliceKey } from '../types';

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

export const ALL_SYNC_SLICES: SyncSliceKey[] = [...DATASET_KEYS, 'settings', 'assets'];

export type CloudSyncState = 'offline' | 'syncing' | 'synced' | 'error';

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

export async function pushSliceToCloud(params: {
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
    const errMsg = error instanceof Error ? error.message : String(error);
    if (
      datasetKey === 'ploting' &&
      (errMsg.includes('Missing or insufficient permissions') || errMsg.includes('permission-denied'))
    ) {
      console.warn(
        'Dataset "ploting" belum diizinkan oleh firestore.rules live project. Data ploting tetap tersimpan secara lokal & tersinkronisasi via Surat/Lampiran.'
      );
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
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

export async function reconcileCloudOnConnect(params: {
  user: User;
  getLocalDb: () => AppDatabase;
  onApplyCloudPatch: (patch: Partial<AppDatabase>, timestamps: Partial<Record<SyncSliceKey, number>>) => void;
}): Promise<void> {
  const { user, getLocalDb, onApplyCloudPatch } = params;
  const uid = user.uid;

  await ensureUserWorkspace(user);

  const datasetsPath = `users/${uid}/datasets`;
  const settingsPath = `users/${uid}/settings/school`;
  const assetsPath = `users/${uid}/assets/media`;

  let datasetDocsMap = new Map<string, Record<string, unknown>>();
  try {
    const snap = await getDocs(collection(db, 'users', uid, 'datasets'));
    snap.forEach((d) => {
      datasetDocsMap.set(d.id, d.data() as Record<string, unknown>);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, datasetsPath);
  }

  let settingsCloud: Record<string, unknown> | null = null;
  try {
    const sSnap = await getDoc(doc(db, 'users', uid, 'settings', 'school'));
    if (sSnap.exists()) settingsCloud = sSnap.data() as Record<string, unknown>;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, settingsPath);
  }

  let assetsCloud: Record<string, unknown> | null = null;
  try {
    const aSnap = await getDoc(doc(db, 'users', uid, 'assets', 'media'));
    if (aSnap.exists()) assetsCloud = aSnap.data() as Record<string, unknown>;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, assetsPath);
  }

  const localDb = getLocalDb();
  const patch: Partial<AppDatabase> = {};
  const nextTimestamps: Partial<Record<SyncSliceKey, number>> = {};
  const toUpload: Array<{ slice: SyncSliceKey; ts: number }> = [];

  for (const key of DATASET_KEYS) {
    const localTs = Number(localDb.lastUpdatedMap?.[key] || 0);
    const cloudDoc = datasetDocsMap.get(key);
    const cloudTs = Number(cloudDoc?.last_updated || 0);

    if (cloudDoc && cloudTs > localTs && Array.isArray(cloudDoc.items)) {
      (patch as Record<string, unknown>)[key] = cloudDoc.items;
      nextTimestamps[key] = cloudTs;
    } else if (!cloudDoc || localTs > cloudTs) {
      const uploadTs = localTs > 0 ? localTs : Date.now();
      nextTimestamps[key] = uploadTs;
      toUpload.push({ slice: key, ts: uploadTs });
    }
  }

  // Settings slice
  const localSettingsTs = Number(localDb.lastUpdatedMap?.settings || 0);
  const cloudSettingsTs = Number(settingsCloud?.last_updated || 0);
  let mergedSettings: SchoolSettings = { ...localDb.settings };
  let settingsChangedFromCloud = false;

  if (settingsCloud && cloudSettingsTs > localSettingsTs) {
    mergedSettings = {
      ...mergedSettings,
      provinsi: String(settingsCloud.provinsi ?? mergedSettings.provinsi),
      dinas: String(settingsCloud.dinas ?? mergedSettings.dinas),
      namaSekolah: String(settingsCloud.namaSekolah ?? mergedSettings.namaSekolah),
      alamat: String(settingsCloud.alamat ?? mergedSettings.alamat),
      kontak: String(settingsCloud.kontak ?? mergedSettings.kontak),
      tempatSurat: String(settingsCloud.tempatSurat ?? mergedSettings.tempatSurat),
      tahunPkl: String(settingsCloud.tahunPkl ?? mergedSettings.tahunPkl),
      lampiranText: String(settingsCloud.lampiranText ?? mergedSettings.lampiranText),
      kepalaSekolah: String(settingsCloud.kepalaSekolah ?? mergedSettings.kepalaSekolah),
      pangkat: String(settingsCloud.pangkat ?? mergedSettings.pangkat),
      nip: String(settingsCloud.nip ?? mergedSettings.nip),
      logoWidthPx: Number(settingsCloud.logoWidthPx ?? mergedSettings.logoWidthPx),
      logoHeightPx: Number(settingsCloud.logoHeightPx ?? mergedSettings.logoHeightPx),
      logoOffsetX: Number(settingsCloud.logoOffsetX ?? mergedSettings.logoOffsetX),
      logoOffsetY: Number(settingsCloud.logoOffsetY ?? mergedSettings.logoOffsetY),
      logoLockAspect: Boolean(settingsCloud.logoLockAspect ?? mergedSettings.logoLockAspect),
      showBuiltInStamp: Boolean(settingsCloud.showBuiltInStamp ?? mergedSettings.showBuiltInStamp),
    };
    nextTimestamps.settings = cloudSettingsTs;
    settingsChangedFromCloud = true;
  } else if (!settingsCloud || localSettingsTs > cloudSettingsTs) {
    const uploadTs = localSettingsTs > 0 ? localSettingsTs : Date.now();
    nextTimestamps.settings = uploadTs;
    toUpload.push({ slice: 'settings', ts: uploadTs });
  }

  // Assets slice
  const localAssetsTs = Number(localDb.lastUpdatedMap?.assets || 0);
  const cloudAssetsTs = Number(assetsCloud?.last_updated || 0);
  if (assetsCloud && cloudAssetsTs > localAssetsTs) {
    mergedSettings = {
      ...mergedSettings,
      logoDataUrl: String(assetsCloud.logoDataUrl ?? ''),
      ttdDataUrl: String(assetsCloud.ttdDataUrl ?? ''),
      stempelDataUrl: String(assetsCloud.stempelDataUrl ?? ''),
    };
    nextTimestamps.assets = cloudAssetsTs;
    settingsChangedFromCloud = true;
  } else if (!assetsCloud || localAssetsTs > cloudAssetsTs) {
    const uploadTs = localAssetsTs > 0 ? localAssetsTs : Date.now();
    nextTimestamps.assets = uploadTs;
    toUpload.push({ slice: 'assets', ts: uploadTs });
  }

  if (settingsChangedFromCloud) {
    patch.settings = mergedSettings;
  }

  if (Object.keys(patch).length > 0 || Object.keys(nextTimestamps).length > 0) {
    onApplyCloudPatch(patch, nextTimestamps);
  }

  for (const item of toUpload) {
    await pushSliceToCloud({
      user,
      slice: item.slice,
      dbState: localDb,
      timestamp: item.ts,
    });
  }
}

export function subscribeCloudWorkspace(params: {
  user: User;
  getLocalDb: () => AppDatabase;
  onApplyCloudPatch: (
    patch: Partial<AppDatabase>,
    timestamps: Partial<Record<SyncSliceKey, number>>
  ) => void;
  onSyncActivity?: (lastSyncedAt: number) => void;
}): () => void {
  const { user, getLocalDb, onApplyCloudPatch, onSyncActivity } = params;
  const uid = user.uid;

  const datasetsPath = `users/${uid}/datasets`;
  const unsubDatasets = onSnapshot(
    collection(db, 'users', uid, 'datasets'),
    (snapshot) => {
      const localDb = getLocalDb();
      const patch: Partial<AppDatabase> = {};
      const nextTs: Partial<Record<SyncSliceKey, number>> = {};

      snapshot.forEach((docSnap) => {
        const key = docSnap.id as DatasetKey;
        if (!DATASET_KEYS.includes(key)) return;
        const data = docSnap.data();
        const cloudTs = Number(data?.last_updated || 0);
        const localTs = Number(localDb.lastUpdatedMap?.[key] || 0);
        if (cloudTs > localTs && Array.isArray(data?.items)) {
          (patch as Record<string, unknown>)[key] = data.items;
          nextTs[key] = cloudTs;
        }
      });

      if (Object.keys(patch).length > 0) {
        onApplyCloudPatch(patch, nextTs);
        onSyncActivity?.(Date.now());
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, datasetsPath);
    }
  );

  const settingsPath = `users/${uid}/settings/school`;
  const unsubSettings = onSnapshot(
    doc(db, 'users', uid, 'settings', 'school'),
    (docSnap) => {
      if (!docSnap.exists()) return;
      const data = docSnap.data();
      const cloudTs = Number(data?.last_updated || 0);
      const localDb = getLocalDb();
      const localTs = Number(localDb.lastUpdatedMap?.settings || 0);
      if (cloudTs > localTs) {
        onApplyCloudPatch(
          {
            settings: {
              ...localDb.settings,
              provinsi: String(data.provinsi ?? localDb.settings.provinsi),
              dinas: String(data.dinas ?? localDb.settings.dinas),
              namaSekolah: String(data.namaSekolah ?? localDb.settings.namaSekolah),
              alamat: String(data.alamat ?? localDb.settings.alamat),
              kontak: String(data.kontak ?? localDb.settings.kontak),
              tempatSurat: String(data.tempatSurat ?? localDb.settings.tempatSurat),
              tahunPkl: String(data.tahunPkl ?? localDb.settings.tahunPkl),
              lampiranText: String(data.lampiranText ?? localDb.settings.lampiranText),
              kepalaSekolah: String(data.kepalaSekolah ?? localDb.settings.kepalaSekolah),
              pangkat: String(data.pangkat ?? localDb.settings.pangkat),
              nip: String(data.nip ?? localDb.settings.nip),
              logoWidthPx: Number(data.logoWidthPx ?? localDb.settings.logoWidthPx),
              logoHeightPx: Number(data.logoHeightPx ?? localDb.settings.logoHeightPx),
              logoOffsetX: Number(data.logoOffsetX ?? localDb.settings.logoOffsetX),
              logoOffsetY: Number(data.logoOffsetY ?? localDb.settings.logoOffsetY),
              logoLockAspect: Boolean(data.logoLockAspect ?? localDb.settings.logoLockAspect),
              showBuiltInStamp: Boolean(
                data.showBuiltInStamp ?? localDb.settings.showBuiltInStamp
              ),
            },
          },
          { settings: cloudTs }
        );
        onSyncActivity?.(Date.now());
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, settingsPath);
    }
  );

  const assetsPath = `users/${uid}/assets/media`;
  const unsubAssets = onSnapshot(
    doc(db, 'users', uid, 'assets', 'media'),
    (docSnap) => {
      if (!docSnap.exists()) return;
      const data = docSnap.data();
      const cloudTs = Number(data?.last_updated || 0);
      const localDb = getLocalDb();
      const localTs = Number(localDb.lastUpdatedMap?.assets || 0);
      if (cloudTs > localTs) {
        onApplyCloudPatch(
          {
            settings: {
              ...localDb.settings,
              logoDataUrl: String(data.logoDataUrl ?? ''),
              ttdDataUrl: String(data.ttdDataUrl ?? ''),
              stempelDataUrl: String(data.stempelDataUrl ?? ''),
            },
          },
          { assets: cloudTs }
        );
        onSyncActivity?.(Date.now());
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, assetsPath);
    }
  );

  return () => {
    unsubDatasets();
    unsubSettings();
    unsubAssets();
  };
}
