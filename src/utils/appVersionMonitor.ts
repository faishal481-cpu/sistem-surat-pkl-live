import { doc, onSnapshot } from 'firebase/firestore';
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
      const res = await fetch(`/version.json?t=${now}`, {
        method: 'GET',
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
        },
      });
      if (!res.ok) return;

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json') && !contentType.includes('text/plain')) {
        // Ignore HTML fallback responses (e.g., SPA 404 rewrite)
        const text = await res.text();
        try {
          const parsed = JSON.parse(text) as { buildId?: unknown };
          const serverBuildId =
            typeof parsed?.buildId === 'string' ? parsed.buildId.trim() : '';
          if (serverBuildId && serverBuildId !== APP_BUILD_ID) {
            triggered = true;
            onUpdateRequired({
              source: 'deploy',
              serverBuildId,
              detectedAt: Date.now(),
            });
          }
        } catch {
          return;
        }
        return;
      }

      const data = (await res.json()) as { buildId?: unknown };
      const serverBuildId = typeof data?.buildId === 'string' ? data.buildId.trim() : '';
      if (serverBuildId && serverBuildId !== APP_BUILD_ID) {
        triggered = true;
        onUpdateRequired({
          source: 'deploy',
          serverBuildId,
          detectedAt: Date.now(),
        });
      }
    } catch {
      // Network offline or transient fetch failure — wait for next poll/focus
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
      const data = docSnap.data();
      if (!data) return;

      const minVersionMs = parseTimestampMs(data.minVersion);
      const forceReloadMs = parseTimestampMs(
        data.forceReloadTimestamp ?? data.forceReloadAt
      );
      const flagUpdatedMs =
        data.forceReload === true ? parseTimestampMs(data.updatedAt) : 0;

      const requiredAfterMs = Math.max(minVersionMs, forceReloadMs, flagUpdatedMs);
      if (requiredAfterMs > SESSION_OPENED_AT) {
        onUpdateRequired({
          source: 'firebase',
          minVersion: requiredAfterMs,
          detectedAt: Date.now(),
        });
        return;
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
        onUpdateRequired({
          source: 'firebase',
          serverBuildId: remoteBuildId,
          detectedAt: Date.now(),
        });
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
