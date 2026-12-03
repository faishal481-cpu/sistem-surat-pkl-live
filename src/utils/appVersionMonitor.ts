import { doc, getDoc, getDocFromServer, onSnapshot } from 'firebase/firestore';
import { db, OperationType, reportFirestoreError } from '../firebase';

export const APP_BUILD_ID: string =
  typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : '';

export const APP_BUILD_TIME: number =
  typeof __APP_BUILD_TIME__ !== 'undefined' ? __APP_BUILD_TIME__ : 0;

// Recorded once when this browser tab loads the running JS bundle
export const SESSION_OPENED_AT: number = Date.now();

const POLL_INTERVAL_MS = 30_000;
const VISIBILITY_DEBOUNCE_MS = 3_000;

export interface AppUpdateInfo {
  source: 'deploy' | 'firebase';
  detectedAt: number;
  serverBuildId?: string;
  minVersion?: number;
}

function parseTimestampMs(val: unknown): number {
  if (val === null || val === undefined) return 0;

  if (typeof val === 'number') {
    if (!Number.isFinite(val) || val <= 0) return 0;
    // Support Unix seconds (< 1e12) as well as milliseconds
    return val < 1_000_000_000_000 ? val * 1000 : val;
  }

  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return 0;
    if (/^\d+$/.test(trimmed)) {
      const n = Number(trimmed);
      if (!Number.isFinite(n) || n <= 0) return 0;
      return n < 1_000_000_000_000 ? n * 1000 : n;
    }
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }

  if (
    typeof val === 'object' &&
    'toMillis' in val &&
    typeof (val as { toMillis: () => number }).toMillis === 'function'
  ) {
    try {
      const ms = (val as { toMillis: () => number }).toMillis();
      return Number.isFinite(ms) && ms > 0 ? ms : 0;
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

function evaluateFirebaseVersionData(
  data: Record<string, unknown> | undefined
): AppUpdateInfo | null {
  if (!data) return null;

  const minVersionMs = parseTimestampMs(data.minVersion);
  const forceReloadMs = parseTimestampMs(
    data.forceReloadTimestamp ?? data.forceReloadAt
  );
  const flagUpdatedMs =
    data.forceReload === true ? parseTimestampMs(data.updatedAt) : 0;

  const requiredAfterMs = Math.max(minVersionMs, forceReloadMs, flagUpdatedMs);
  if (requiredAfterMs > SESSION_OPENED_AT) {
    return {
      source: 'firebase',
      minVersion: requiredAfterMs,
      detectedAt: Date.now(),
    };
  }

  const remoteBuildId =
    typeof data.requiredBuildId === 'string'
      ? data.requiredBuildId.trim()
      : typeof data.latestBuildId === 'string'
        ? data.latestBuildId.trim()
        : typeof data.buildId === 'string'
          ? data.buildId.trim()
          : '';

  if (remoteBuildId && APP_BUILD_ID && remoteBuildId !== APP_BUILD_ID) {
    return {
      source: 'firebase',
      serverBuildId: remoteBuildId,
      detectedAt: Date.now(),
    };
  }

  return null;
}

export async function checkBuildVersionOnce(): Promise<AppUpdateInfo | null> {
  if (typeof window === 'undefined' || !APP_BUILD_ID) {
    return null;
  }

  const now = Date.now();
  try {
    const res = await fetch(`/version.json?t=${now}`, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });
    if (!res.ok) return null;

    const contentType = res.headers.get('content-type') || '';
    let serverBuildId = '';
    if (!contentType.includes('application/json') && !contentType.includes('text/plain')) {
      const text = await res.text();
      try {
        const parsed = JSON.parse(text) as { buildId?: unknown };
        serverBuildId = typeof parsed?.buildId === 'string' ? parsed.buildId.trim() : '';
      } catch {
        return null;
      }
    } else {
      const data = (await res.json()) as { buildId?: unknown };
      serverBuildId = typeof data?.buildId === 'string' ? data.buildId.trim() : '';
    }

    if (serverBuildId && serverBuildId !== APP_BUILD_ID) {
      return {
        source: 'deploy',
        serverBuildId,
        detectedAt: Date.now(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function checkFirebaseAppVersionOnce(): Promise<AppUpdateInfo | null> {
  const docPath = 'system_metadata/app_version';
  const versionRef = doc(db, 'system_metadata', 'app_version');
  try {
    let docSnap;
    try {
      docSnap = await getDocFromServer(versionRef);
    } catch {
      docSnap = await getDoc(versionRef);
    }
    if (!docSnap.exists() || docSnap.metadata.hasPendingWrites) return null;
    return evaluateFirebaseVersionData(docSnap.data() as Record<string, unknown>);
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      return null;
    }
    reportFirestoreError(error, OperationType.GET, docPath);
    return null;
  }
}

export function startBuildVersionPoller(
  onUpdateRequired: (info: AppUpdateInfo) => void
): () => void {
  if (typeof window === 'undefined' || !APP_BUILD_ID) {
    return () => {};
  }

  let disposed = false;
  let triggered = false;
  let inFlight = false;
  let lastCheckedAt = 0;

  const checkServerVersion = async (force = false) => {
    if (disposed || triggered || inFlight) return;
    const now = Date.now();
    if (!force && now - lastCheckedAt < VISIBILITY_DEBOUNCE_MS) return;

    inFlight = true;
    lastCheckedAt = now;
    try {
      const info = await checkBuildVersionOnce();
      if (info && !disposed && !triggered) {
        triggered = true;
        onUpdateRequired(info);
      }
    } finally {
      inFlight = false;
    }
  };

  const initialTimer = window.setTimeout(() => {
    void checkServerVersion(true);
  }, 1500);

  const intervalId = window.setInterval(() => {
    void checkServerVersion(true);
  }, POLL_INTERVAL_MS);

  const handleVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      void checkServerVersion(false);
    }
  };

  const handleFocus = () => {
    void checkServerVersion(false);
  };

  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('focus', handleFocus);

  return () => {
    disposed = true;
    window.clearTimeout(initialTimer);
    window.clearInterval(intervalId);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('focus', handleFocus);
  };
}

export function subscribeFirebaseAppVersion(
  onUpdateRequired: (info: AppUpdateInfo) => void
): () => void {
  const docPath = 'system_metadata/app_version';
  const versionRef = doc(db, 'system_metadata', 'app_version');

  const unsub = onSnapshot(
    versionRef,
    (docSnap) => {
      if (!docSnap.exists() || docSnap.metadata.hasPendingWrites) return;
      const update = evaluateFirebaseVersionData(
        docSnap.data() as Record<string, unknown> | undefined
      );
      if (update) {
        onUpdateRequired(update);
      }
    },
    (error) => {
      // Gracefully ignore missing/restricted system_metadata rules without crashing the UI
      if (isPermissionDeniedError(error)) {
        return;
      }
      reportFirestoreError(error, OperationType.GET, docPath);
    }
  );

  return unsub;
}

export async function performHardReload(): Promise<void> {
  if (typeof window === 'undefined') return;

  if ('caches' in window) {
    try {
      const cacheKeys = await window.caches.keys();
      await Promise.all(cacheKeys.map((key) => window.caches.delete(key)));
    } catch {
      // Ignore Cache Storage access failures in restricted environments
    }
  }

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations.map(async (registration) => {
          try {
            await registration.update();
          } catch {
            // Ignore SW update failure
          }
          try {
            await registration.unregister();
          } catch {
            // Ignore SW unregister failure
          }
        })
      );
    } catch {
      // Ignore Service Worker lookup failures
    }
  }

  window.location.reload();
}
