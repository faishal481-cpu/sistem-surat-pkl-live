import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  AlertCircle,
  CalendarRange,
  CheckCircle2,
  ChevronDown,
  Database,
  Download,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  History,
  Info,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Printer,
  RefreshCw,
  Settings2,
  Users,
  X,
} from 'lucide-react';
import { BlockingUpdateModal } from './components/BlockingUpdateModal';
import { ChangeLogTab } from './components/ChangeLogTab';
import { DashboardTab } from './components/DashboardTab';
import { DatabaseLampiranTab } from './components/DatabaseLampiranTab';
import { DatabaseSuratTab } from './components/DatabaseSuratTab';
import { MasterDataExcelTab } from './components/MasterDataExcelTab';
import { PlotingTimetableTab } from './components/PlotingTimetableTab';
import { PrintPreviewTab } from './components/PrintPreviewTab';
import { SettingsModal } from './components/SettingsModal';
import { UnifiedInputPreviewTab } from './components/UnifiedInputPreviewTab';
import { getSeedDatabase } from './data/seedData';
import { auth } from './firebase';
import {
  ActiveTab,
  AppDatabase,
  CqJabatanItem,
  Dudi,
  LampiranRecord,
  LastEditInfo,
  LastUpdatedMap,
  PlotingDraftPrefill,
  PlotingRecord,
  ProgramKeahlianItem,
  SchoolSettings,
  Siswa,
  SuratRecord,
  SyncSliceKey,
} from './types';
import {
  createChangeLogEntry,
  describeLampiranDiff,
  describeSuratDiff,
  prependChangeLog,
} from './utils/changeLog';
import {
  AppUpdateInfo,
  checkBuildVersionOnce,
  checkFirebaseAppVersionOnce,
  startBuildVersionPoller,
  subscribeFirebaseAppVersion,
} from './utils/appVersionMonitor';
import {
  CloudSyncPatch,
  CloudSyncState,
  DATASET_KEYS,
  pushAllLocalToCloud,
  pushSlicesBatchToCloud,
  pushSliceToCloud,
  reconcileCloudOnConnect,
  signInWithGoogle,
  signOutGoogle,
  subscribeCloudWorkspace,
} from './utils/cloudSync';
import { exportDatabaseToExcel, ImportedExcelResult } from './utils/excel';
import {
  ensureMasterDudiEntry,
  mergeCqLists,
  mergeDudiLists,
  mergePlotingLists,
  mergeProgramKeahlianLists,
  mergeSiswaLists,
} from './utils/dataMerge';
import { canonicalizeDudiName, matchDudiWithMaster } from './utils/dudiMatching';
import {
  countMatchingLampiran,
  getLampiranForSuratRow,
  inferSuratStage,
  normalizeIndoDateKey,
  normalizeText,
  renumberSequential,
  sortDudiAlphabetical,
} from './utils/formatters';
import { matchesStudentIdentity } from './utils/overlapValidation';
import {
  deriveInitialPlotingFromDatabase,
  syncPlotingFromSuratBatch,
} from './utils/plotingSync';
import {
  deduplicateStudentDatabase,
  matchesCanonicalStudentIdentity,
} from './utils/studentDeduplication';
import {
  loadDatabase,
  resetDatabaseToSeed,
  saveDatabase,
  saveStoredDefaultPengantarNarasi,
} from './utils/storage';

interface ToastState {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
}

const SYNC_SLICE_LABELS: Record<SyncSliceKey, string> = {
  siswa: 'Data Siswa',
  dudi: 'Data DUDI',
  cqList: 'CQ / Jabatan',
  programKeahlianList: 'Program Keahlian',
  surat: 'Data Surat',
  lampiran: 'Data Lampiran',
  ploting: 'Ploting & Timetable PKL',
  changeLogs: 'Log Perubahan',
  settings: 'Pengaturan Kop/TTD',
  assets: 'Logo/TTD/Stempel',
  letterPrefs: 'Preferensi Narasi Surat',
};

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  shortDesc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    shortDesc: 'Ringkasan & Statistik Kerja',
    icon: LayoutDashboard,
  },
  {
    id: 'terpadu',
    label: 'Input Terpadu & Preview',
    shortDesc: 'Buat Surat & Lampiran Langsung',
    icon: FilePlus2,
  },
  {
    id: 'ploting',
    label: 'Ploting & Timetable PKL',
    shortDesc: 'Matriks Jadwal 12 Bulan',
    icon: CalendarRange,
  },
  {
    id: 'master',
    label: 'Master Database',
    shortDesc: 'Siswa, DUDI, CQ & Jurusan',
    icon: Database,
  },
  {
    id: 'database_arsip',
    label: 'Data Surat & Lampiran',
    shortDesc: 'CRUD & Log Perubahan',
    icon: FileText,
  },
  {
    id: 'cetak',
    label: 'Cetak Arsip DUDI',
    shortDesc: 'Cetak Multi-Gelombang',
    icon: Printer,
  },
];

function GoogleGIcon({ className = 'w-3.5 h-3.5 shrink-0' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

function formatCompactWibTime(value?: string | number): string {
  if (value === undefined || value === null || value === '') return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const hhmm = date
    .toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
    .replace('.', ':');
  return `${hhmm} WIB`;
}

export default function App() {
  const [db, setDb] = useState<AppDatabase>(() => getSeedDatabase());
  const [isLoaded, setIsLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [arsipSubTab, setArsipSubTab] = useState<'surat' | 'lampiran' | 'log'>('surat');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editingSurat, setEditingSurat] = useState<SuratRecord | null>(null);
  const [plotingPrefill, setPlotingPrefill] = useState<PlotingDraftPrefill | null>(null);
  const [printPreviewTarget, setPrintPreviewTarget] = useState<{
    surat: SuratRecord;
    nonce: number;
  } | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        if (window.innerWidth >= 1024) {
          setDesktopSidebarOpen((prev) => !prev);
        } else {
          setMobileMenuOpen((prev) => !prev);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Login Akun Google & Real-Time Firestore State
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [cloudSyncState, setCloudSyncState] = useState<CloudSyncState>('offline');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [googleMenuOpen, setGoogleMenuOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [appUpdateInfo, setAppUpdateInfo] = useState<AppUpdateInfo | null>(null);

  useEffect(() => {
    return startBuildVersionPoller((info) => {
      setAppUpdateInfo((prev) => prev ?? info);
    });
  }, []);

  useEffect(() => {
    return subscribeFirebaseAppVersion((info) => {
      setAppUpdateInfo((prev) => prev ?? info);
    });
  }, [cloudUser?.uid]);

  const dbRef = useRef<AppDatabase>(db);
  dbRef.current = db;
  const cloudUserRef = useRef<User | null>(null);
  cloudUserRef.current = cloudUser;
  const googleMenuRef = useRef<HTMLDivElement | null>(null);
  const logoPushTimerRef = useRef<number | null>(null);
  const lastRemoteToastAtRef = useRef<number>(0);

  useEffect(() => {
    if (!googleMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (googleMenuRef.current && !googleMenuRef.current.contains(e.target as Node)) {
        setGoogleMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setGoogleMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [googleMenuOpen]);

  useEffect(() => {
    if (!cloudUser) setGoogleMenuOpen(false);
  }, [cloudUser]);

  const getActiveEditorEmail = useCallback(() => {
    return cloudUserRef.current?.email || 'Pengguna Lokal';
  }, []);

  const notify = useCallback(
    (message: string, type: 'success' | 'error' | 'info' = 'info') => {
      const id = Date.now();
      setToast({ id, message, type });
      setTimeout(() => {
        setToast((curr) => (curr?.id === id ? null : curr));
      }, 4000);
    },
    []
  );

  useEffect(() => {
    let active = true;
    loadDatabase().then((loaded) => {
      if (active) {
        setDb(loaded);
        dbRef.current = loaded;
        setIsLoaded(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isLoaded) return;
    saveDatabase(db);
  }, [db, isLoaded]);

  const applyCloudPatch = useCallback(
    (cloudPatch: CloudSyncPatch) => {
      setDb((prev) => {
        const nextMap: LastUpdatedMap = {
          ...(prev.lastUpdatedMap || {}),
          ...cloudPatch.timestamps,
        };
        const nextSettings: SchoolSettings = cloudPatch.settingsPatch
          ? { ...prev.settings, ...cloudPatch.settingsPatch }
          : prev.settings;

        let nextEditInfo: LastEditInfo | undefined = prev.lastEditInfo;
        if (
          cloudPatch.lastEditInfo &&
          (!nextEditInfo || cloudPatch.lastEditInfo.updatedAt >= nextEditInfo.updatedAt)
        ) {
          nextEditInfo = cloudPatch.lastEditInfo;
        }

        const normalizedDatasets = cloudPatch.datasets
          ? {
              ...cloudPatch.datasets,
              ...(cloudPatch.datasets.dudi
                ? { dudi: sortDudiAlphabetical(cloudPatch.datasets.dudi) }
                : {}),
            }
          : {};

        const merged: AppDatabase = {
          ...prev,
          ...normalizedDatasets,
          settings: nextSettings,
          letterPrefs: cloudPatch.letterPrefsPatch ?? prev.letterPrefs,
          lastUpdatedMap: nextMap,
          lastEditInfo: nextEditInfo,
        };
        dbRef.current = merged;
        return merged;
      });

      if (cloudPatch.isRemote && cloudPatch.updatedSlices && cloudPatch.updatedSlices.length > 0) {
        const now = Date.now();
        setCloudSyncState('synced');
        setLastSyncedAt(now);
        if (now - lastRemoteToastAtRef.current > 1500) {
          lastRemoteToastAtRef.current = now;
          const meaningfulSlices = cloudPatch.updatedSlices.filter((s) => s !== 'changeLogs');
          const displaySlices = meaningfulSlices.length > 0 ? meaningfulSlices : cloudPatch.updatedSlices;
          const labels = displaySlices
            .slice(0, 2)
            .map((s) => SYNC_SLICE_LABELS[s] || s)
            .join(', ');
          const extra = displaySlices.length > 2 ? ` (+${displaySlices.length - 2} lainnya)` : '';
          const editorLabel = cloudPatch.lastEditInfo?.updatedBy
            ? ` oleh ${cloudPatch.lastEditInfo.updatedBy}`
            : '';
          notify(`Pembaruan real-time: ${labels}${extra}${editorLabel}.`, 'info');
        }
      }
    },
    [notify]
  );

  // Firebase Auth & Real-time Firestore Listener (onSnapshot)
  useEffect(() => {
    if (!isLoaded) return;
    let unsubSnapshot: (() => void) | null = null;
    let cancelled = false;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubSnapshot) {
        unsubSnapshot();
        unsubSnapshot = null;
      }

      if (cancelled) return;
      setCloudUser(user);
      cloudUserRef.current = user;

      if (!user) {
        setCloudSyncState('offline');
        return;
      }

      setCloudSyncState('syncing');
      try {
        await reconcileCloudOnConnect({
          user,
          getLocalDb: () => dbRef.current,
          onApplyCloudPatch: applyCloudPatch,
        });
        if (cancelled) return;
        unsubSnapshot = subscribeCloudWorkspace({
          user,
          getLocalDb: () => dbRef.current,
          onApplyCloudPatch: applyCloudPatch,
          onSyncActivity: ({ timestamp, editInfo }) => {
            setCloudSyncState('synced');
            setLastSyncedAt(timestamp);
            if (editInfo) {
              setDb((prev) => {
                if (prev.lastEditInfo && prev.lastEditInfo.updatedAt > editInfo.updatedAt) {
                  return prev;
                }
                const nextDb = { ...prev, lastEditInfo: editInfo };
                dbRef.current = nextDb;
                return nextDb;
              });
            }
          },
          onSyncError: () => {
            setCloudSyncState('error');
          },
        });
        setCloudSyncState('synced');
        setLastSyncedAt(Date.now());
      } catch (err) {
        console.error('Cloud sync init error:', err);
        setCloudSyncState('error');
        notify('Gagal sinkronisasi awal ke Cloud Firestore. Data tetap aman secara lokal.', 'error');
      }
    });

    return () => {
      cancelled = true;
      unsubAuth();
      if (unsubSnapshot) unsubSnapshot();
    };
  }, [isLoaded, applyCloudPatch, notify]);

  const syncSlicesInBackground = useCallback(
    (slices: SyncSliceKey[], nextDb: AppDatabase, timestamp: number) => {
      const user = cloudUserRef.current;
      if (!user || slices.length === 0) return;
      setCloudSyncState('syncing');
      const syncPromise =
        slices.length > 1
          ? pushSlicesBatchToCloud({
              user,
              slices,
              dbState: nextDb,
              timestamp,
            })
          : pushSliceToCloud({
              user,
              slice: slices[0],
              dbState: nextDb,
              timestamp,
            });

      syncPromise
        .then(() => {
          setCloudSyncState('synced');
          setLastSyncedAt(Date.now());
        })
        .catch((err) => {
          console.error('Cloud push failed:', err);
          setCloudSyncState('error');
        });
    },
    []
  );

  const mutateDb = useCallback(
    (slices: SyncSliceKey[], updater: (prev: AppDatabase) => AppDatabase, debounceLogo = false) => {
      const ts = Date.now();
      const editor = getActiveEditorEmail();
      setDb((prev) => {
        const updated = updater(prev);
        const nextMap: LastUpdatedMap = { ...(updated.lastUpdatedMap || prev.lastUpdatedMap || {}) };
        slices.forEach((s) => {
          nextMap[s] = ts;
        });
        const nextDb: AppDatabase = {
          ...updated,
          lastUpdatedMap: nextMap,
          lastEditInfo: {
            updatedBy: editor,
            updatedAt: ts,
            slice: slices[0],
          },
        };
        dbRef.current = nextDb;

        if (debounceLogo) {
          if (logoPushTimerRef.current) window.clearTimeout(logoPushTimerRef.current);
          logoPushTimerRef.current = window.setTimeout(() => {
            syncSlicesInBackground(slices, dbRef.current, ts);
          }, 500);
        } else {
          syncSlicesInBackground(slices, nextDb, ts);
        }
        return nextDb;
      });
    },
    [getActiveEditorEmail, syncSlicesInBackground]
  );

  const handleSignInGoogle = async () => {
    try {
      const user = await signInWithGoogle();
      notify(
        `Login Akun Google berhasil sebagai ${user.email || user.displayName}. Sinkronisasi real-time aktif.`,
        'success'
      );
    } catch (err) {
      notify(
        err instanceof Error ? `Login Akun Google dibatalkan/gagal: ${err.message}` : 'Login Akun Google gagal.',
        'error'
      );
    }
  };

  const handleSignOutGoogle = async () => {
    try {
      setGoogleMenuOpen(false);
      await signOutGoogle();
      setCloudSyncState('offline');
      notify('Keluar dari Akun Google. Penyimpanan tetap berjalan lokal.', 'info');
    } catch {
      notify('Gagal keluar dari Akun Google.', 'error');
    }
  };

  const handleSyncNow = async () => {
    if (!cloudUser) return;
    setCloudSyncState('syncing');
    try {
      await reconcileCloudOnConnect({
        user: cloudUser,
        getLocalDb: () => dbRef.current,
        onApplyCloudPatch: applyCloudPatch,
        forceFromServer: true,
      });
      setCloudSyncState('synced');
      setLastSyncedAt(Date.now());
      notify('Sinkronisasi Cloud Firestore selesai (versi terbaru diterapkan).', 'success');
    } catch {
      setCloudSyncState('error');
      notify('Gagal melakukan sinkronisasi dengan Cloud Firestore.', 'error');
    }
  };

  const handleInPlaceRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      const [deployUpdate, fbUpdate] = await Promise.all([
        checkBuildVersionOnce(),
        checkFirebaseAppVersionOnce(),
      ]);
      const detectedUpdate = deployUpdate || fbUpdate;
      if (detectedUpdate) {
        setAppUpdateInfo((prev) => prev ?? detectedUpdate);
      }

      const activeUser = cloudUserRef.current;
      if (activeUser) {
        setCloudSyncState('syncing');
        const result = await reconcileCloudOnConnect({
          user: activeUser,
          getLocalDb: () => dbRef.current,
          onApplyCloudPatch: applyCloudPatch,
          forceFromServer: true,
        });
        setCloudSyncState('synced');
        setLastSyncedAt(Date.now());
        if (!detectedUpdate) {
          notify(
            result.pulledSlices.length > 0
              ? `Data terbaru berhasil dimuat ulang dari Cloud Firestore (${result.pulledSlices.length} bagian diperbarui).`
              : 'Refresh selesai: data sudah paling baru dan tersinkron.',
            'success'
          );
        }
      } else {
        const freshLocal = await loadDatabase();
        setDb((prev) => {
          let changed = false;
          const nextDb: AppDatabase = { ...prev };
          const nextMap: LastUpdatedMap = { ...(prev.lastUpdatedMap || {}) };

          for (const key of DATASET_KEYS) {
            const memTs = Number(prev.lastUpdatedMap?.[key] || 0);
            const diskTs = Number(freshLocal.lastUpdatedMap?.[key] || 0);
            if (diskTs > memTs) {
              (nextDb as unknown as Record<string, unknown>)[key] = freshLocal[key];
              nextMap[key] = diskTs;
              changed = true;
            }
          }

          const memSettingsTs = Number(prev.lastUpdatedMap?.settings || 0);
          const diskSettingsTs = Number(freshLocal.lastUpdatedMap?.settings || 0);
          if (diskSettingsTs > memSettingsTs) {
            nextDb.settings = { ...nextDb.settings, ...freshLocal.settings };
            nextMap.settings = diskSettingsTs;
            changed = true;
          }

          const memLetterPrefsTs = Number(prev.lastUpdatedMap?.letterPrefs || 0);
          const diskLetterPrefsTs = Number(freshLocal.lastUpdatedMap?.letterPrefs || 0);
          if (diskLetterPrefsTs > memLetterPrefsTs && freshLocal.letterPrefs) {
            nextDb.letterPrefs = freshLocal.letterPrefs;
            nextMap.letterPrefs = diskLetterPrefsTs;
            changed = true;
          }

          if (!changed) return prev;
          nextDb.lastUpdatedMap = nextMap;
          dbRef.current = nextDb;
          return nextDb;
        });

        if (!detectedUpdate) {
          notify(
            'Refresh lokal & pemeriksaan pembaruan selesai. Login Akun Google untuk sinkronisasi Cloud Firestore.',
            'info'
          );
        }
      }
    } catch (err) {
      console.error('In-place refresh error:', err);
      if (cloudUserRef.current) setCloudSyncState('error');
      notify('Gagal memuat ulang data terbaru. Periksa koneksi internet Anda.', 'error');
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleForcePushLocalToCloud = async () => {
    if (!cloudUser) return;
    setCloudSyncState('syncing');
    try {
      const nextMap = await pushAllLocalToCloud({
        user: cloudUser,
        dbState: dbRef.current,
        forceNewTimestamp: true,
      });
      setDb((prev) => ({ ...prev, lastUpdatedMap: nextMap }));
      setCloudSyncState('synced');
      setLastSyncedAt(Date.now());
      notify('Seluruh data lokal berhasil diunggah ke Cloud Firestore.', 'success');
    } catch {
      setCloudSyncState('error');
      notify('Gagal mengunggah seluruh data ke Cloud Firestore.', 'error');
    }
  };

  // Unified Batch Save (supports 1 or multiple waves atomically + syncs to Ploting PKL & Master DUDI)
  const handleSaveBatchList = (
    batches: Array<{ suratRecord: SuratRecord; lampiranRecords: LampiranRecord[] }>
  ) => {
    if (batches.length === 0) return;
    const editor = getActiveEditorEmail();
    const nowTs = Date.now();
    const firstSurat = batches[0].suratRecord;
    const dudiPrecheck = ensureMasterDudiEntry({
      dudiList: dbRef.current.dudi,
      namaDudi: firstSurat.dudi,
      kotaDudi: firstSurat.kota_dudi,
      cqJabatan: firstSurat.cq_jabatan,
      editor,
      timestamp: nowTs,
    });
    const slices: SyncSliceKey[] = dudiPrecheck.added
      ? ['dudi', 'surat', 'lampiran', 'ploting', 'changeLogs']
      : ['surat', 'lampiran', 'ploting', 'changeLogs'];

    mutateDb(slices, (prev) => {
      let currentDudiList = prev.dudi;
      let nextSurat = [...prev.surat];
      let nextLampiran = [...prev.lampiran];
      let nextPloting = [...prev.ploting];
      const newLogs: AppDatabase['changeLogs'] = [];

      batches.forEach(({ suratRecord, lampiranRecords }) => {
        const ensured = ensureMasterDudiEntry({
          dudiList: currentDudiList,
          namaDudi: suratRecord.dudi,
          kotaDudi: suratRecord.kota_dudi,
          cqJabatan: suratRecord.cq_jabatan,
          editor,
          timestamp: nowTs,
        });
        currentDudiList = ensured.nextDudiList;
        const resolvedDudi = ensured.canonicalName || suratRecord.dudi;
        const stampedSurat: SuratRecord = {
          ...suratRecord,
          dudi: resolvedDudi,
          updatedBy: editor,
          updatedAt: nowTs,
        };
        const stampedLampiran: LampiranRecord[] = lampiranRecords.map((l) => ({
          ...l,
          dudi: resolvedDudi,
          updatedBy: editor,
          updatedAt: nowTs,
        }));

        nextSurat = renumberSequential([...nextSurat, stampedSurat]);
        nextLampiran = renumberSequential([...nextLampiran, ...stampedLampiran]);
        nextPloting = syncPlotingFromSuratBatch({
          currentPloting: nextPloting,
          suratRecord: stampedSurat,
          lampiranRecords: stampedLampiran,
          siswaList: prev.siswa,
          dudiList: currentDudiList,
        }).map((p) =>
          p.surat_id === stampedSurat.id ? { ...p, updatedBy: editor, updatedAt: nowTs } : p
        );

        const st = inferSuratStage(stampedSurat);
        const nomorDisp =
          st === 'penarikan'
            ? stampedSurat.nomor_surat_penarikan || '-'
            : st === 'permohonan'
              ? stampedSurat.nomor_surat_permohonan || stampedSurat.nomor_surat_pengantar
              : stampedSurat.nomor_surat_pengantar || stampedSurat.nomor_surat_permohonan;
        const studentNames = stampedLampiran.map((l) => l.nama_siswa).slice(0, 4).join(', ');
        const extraCount = stampedLampiran.length > 4 ? ` (+${stampedLampiran.length - 4} lainnya)` : '';
        newLogs.unshift(
          createChangeLogEntry({
            entity: 'batch',
            action: 'CREATE',
            source: 'Input Terpadu',
            updatedBy: editor,
            summary:
              st === 'penarikan'
                ? `Membuat Surat Penarikan #${nextSurat.length} untuk ${stampedSurat.dudi}`
                : `Membuat Surat #${nextSurat.length} & ${stampedLampiran.length} peserta untuk ${stampedSurat.dudi} (${stampedSurat.gel_pkl})`,
            detail:
              st === 'penarikan'
                ? `Nomor: ${nomorDisp} · Tanggal: ${stampedSurat.tanggal_surat_penarikan || '-'}`
                : `Nomor: ${nomorDisp} · Jadwal: ${stampedSurat.tanggal_awal_pkl} s/d ${stampedSurat.tanggal_akhir_pkl} · Siswa: ${studentNames}${extraCount}`,
          })
        );
      });

      return {
        ...prev,
        dudi: currentDudiList,
        surat: nextSurat,
        lampiran: nextLampiran,
        ploting: nextPloting,
        changeLogs: [...newLogs, ...prev.changeLogs].slice(0, 200),
      };
    });
  };

  const handleSaveBatch = (suratRecord: SuratRecord, lampiranRecords: LampiranRecord[]) => {
    handleSaveBatchList([{ suratRecord, lampiranRecords }]);
  };

  // Unified Batch Update (updates SuratRecord + replaces ONLY its own stage-linked LampiranRecord items + syncs Ploting PKL & Master DUDI)
  const handleUpdateBatch = (
    oldSurat: SuratRecord,
    updatedSurat: SuratRecord,
    newLampiranRecords: LampiranRecord[]
  ) => {
    const editor = getActiveEditorEmail();
    const nowTs = Date.now();
    const dudiPrecheck = ensureMasterDudiEntry({
      dudiList: dbRef.current.dudi,
      namaDudi: updatedSurat.dudi,
      kotaDudi: updatedSurat.kota_dudi,
      cqJabatan: updatedSurat.cq_jabatan,
      editor,
      timestamp: nowTs,
    });
    const slices: SyncSliceKey[] = dudiPrecheck.added
      ? ['dudi', 'surat', 'lampiran', 'ploting', 'changeLogs']
      : ['surat', 'lampiran', 'ploting', 'changeLogs'];

    mutateDb(slices, (prev) => {
      const ensured = ensureMasterDudiEntry({
        dudiList: prev.dudi,
        namaDudi: updatedSurat.dudi,
        kotaDudi: updatedSurat.kota_dudi,
        cqJabatan: updatedSurat.cq_jabatan,
        editor,
        timestamp: nowTs,
      });
      const resolvedDudi = ensured.canonicalName || updatedSurat.dudi;
      const stampedSurat: SuratRecord = {
        ...updatedSurat,
        dudi: resolvedDudi,
        updatedBy: editor,
        updatedAt: nowTs,
      };
      const stampedLampiran: LampiranRecord[] = newLampiranRecords.map((l) => ({
        ...l,
        dudi: resolvedDudi,
        updatedBy: editor,
        updatedAt: nowTs,
      }));

      const linkedRows = getLampiranForSuratRow(oldSurat, prev.lampiran);
      const linkedIds = new Set(linkedRows.map((l) => l.id));
      const removedCount = linkedIds.size;
      const remainingLampiran = prev.lampiran.filter((l) => !linkedIds.has(l.id));
      const nextPloting = syncPlotingFromSuratBatch({
        currentPloting: prev.ploting,
        suratRecord: stampedSurat,
        lampiranRecords: stampedLampiran,
        siswaList: prev.siswa,
        dudiList: ensured.nextDudiList,
        oldSurat,
      }).map((p) => (p.surat_id === stampedSurat.id ? { ...p, updatedBy: editor, updatedAt: nowTs } : p));

      const diffText = describeSuratDiff(oldSurat, stampedSurat);
      const entry = createChangeLogEntry({
        entity: 'batch',
        action: 'UPDATE',
        source: 'Input Terpadu (Edit)',
        updatedBy: editor,
        summary: `Memperbarui Surat #${stampedSurat.no} & Lampiran untuk ${stampedSurat.dudi} (${stampedSurat.gel_pkl})`,
        detail: `${diffText} · Peserta Lampiran: ${removedCount} → ${stampedLampiran.length} siswa`,
      });

      return {
        ...prev,
        dudi: ensured.nextDudiList,
        surat: renumberSequential(
          prev.surat.map((s) => (s.id === stampedSurat.id ? stampedSurat : s))
        ),
        lampiran: renumberSequential([...remainingLampiran, ...stampedLampiran]),
        ploting: nextPloting,
        changeLogs: prependChangeLog(prev.changeLogs, entry),
      };
    });
    setEditingSurat(null);
  };

  // Database Surat handlers (with Master DUDI & linked Lampiran/Ploting cascade)
  const handleAddSurat = (record: SuratRecord) => {
    const editor = getActiveEditorEmail();
    const nowTs = Date.now();
    const dudiPrecheck = ensureMasterDudiEntry({
      dudiList: dbRef.current.dudi,
      namaDudi: record.dudi,
      kotaDudi: record.kota_dudi,
      cqJabatan: record.cq_jabatan,
      editor,
      timestamp: nowTs,
    });
    const slices: SyncSliceKey[] = dudiPrecheck.added
      ? ['dudi', 'surat', 'changeLogs']
      : ['surat', 'changeLogs'];

    mutateDb(slices, (prev) => {
      const ensured = ensureMasterDudiEntry({
        dudiList: prev.dudi,
        namaDudi: record.dudi,
        kotaDudi: record.kota_dudi,
        cqJabatan: record.cq_jabatan,
        editor,
        timestamp: nowTs,
      });
      const stamped: SuratRecord = {
        ...record,
        dudi: ensured.canonicalName || record.dudi,
        updatedBy: editor,
        updatedAt: nowTs,
      };
      const nextSurat = renumberSequential([...prev.surat, stamped]);
      const st = inferSuratStage(stamped);
      const nomorDisp =
        st === 'penarikan'
          ? stamped.nomor_surat_penarikan || '-'
          : st === 'permohonan'
            ? stamped.nomor_surat_permohonan || '-'
            : stamped.nomor_surat_pengantar || '-';
      const entry = createChangeLogEntry({
        entity: 'surat',
        action: 'CREATE',
        source: 'Database Surat',
        updatedBy: editor,
        summary:
          st === 'penarikan'
            ? `Menambahkan Surat Penarikan #${nextSurat.length} — ${stamped.dudi}`
            : `Menambahkan Surat #${nextSurat.length} — ${stamped.dudi} (${stamped.gel_pkl})`,
        detail:
          st === 'penarikan'
            ? `No. Penarikan: ${nomorDisp} · Tanggal: ${stamped.tanggal_surat_penarikan || '-'}`
            : `No. Pengantar: ${stamped.nomor_surat_pengantar || '-'} · Program: ${stamped.program_keahlian || '-'} · Jadwal: ${stamped.tanggal_awal_pkl || '-'} s/d ${stamped.tanggal_akhir_pkl || '-'}`,
      });
      return {
        ...prev,
        dudi: ensured.nextDudiList,
        surat: nextSurat,
        changeLogs: prependChangeLog(prev.changeLogs, entry),
      };
    });
  };

  const handleUpdateSurat = (record: SuratRecord) => {
    const editor = getActiveEditorEmail();
    const nowTs = Date.now();
    const dudiPrecheck = ensureMasterDudiEntry({
      dudiList: dbRef.current.dudi,
      namaDudi: record.dudi,
      kotaDudi: record.kota_dudi,
      cqJabatan: record.cq_jabatan,
      editor,
      timestamp: nowTs,
    });
    const slices: SyncSliceKey[] = dudiPrecheck.added
      ? ['dudi', 'surat', 'lampiran', 'ploting', 'changeLogs']
      : ['surat', 'lampiran', 'ploting', 'changeLogs'];

    mutateDb(slices, (prev) => {
      const ensured = ensureMasterDudiEntry({
        dudiList: prev.dudi,
        namaDudi: record.dudi,
        kotaDudi: record.kota_dudi,
        cqJabatan: record.cq_jabatan,
        editor,
        timestamp: nowTs,
      });
      const stamped: SuratRecord = {
        ...record,
        dudi: ensured.canonicalName || record.dudi,
        updatedBy: editor,
        updatedAt: nowTs,
      };
      const prevRecord = prev.surat.find((s) => s.id === stamped.id);
      const diffText = prevRecord
        ? describeSuratDiff(prevRecord, stamped)
        : `Memperbarui data surat ${stamped.dudi}`;

      const isCombinedMultiGroup =
        Array.isArray(stamped.rincian_kelompok) && stamped.rincian_kelompok.length > 1;

      const nextLampiran = prev.lampiran.map((l) =>
        l.surat_id === stamped.id
          ? {
              ...l,
              dudi: stamped.dudi,
              kota_dudi: stamped.kota_dudi || l.kota_dudi,
              ...(isCombinedMultiGroup
                ? {}
                : {
                    gel_pkl: stamped.gel_pkl || l.gel_pkl,
                    tanggal_awal_pkl: stamped.tanggal_awal_pkl || l.tanggal_awal_pkl,
                    tanggal_akhir_pkl: stamped.tanggal_akhir_pkl || l.tanggal_akhir_pkl,
                    periode_pkl: stamped.periode_pkl || l.periode_pkl,
                  }),
              updatedBy: editor,
              updatedAt: nowTs,
            }
          : l
      );

      const nextPloting = prev.ploting.map((p) =>
        p.surat_id === stamped.id
          ? {
              ...p,
              dudi: stamped.dudi,
              kota_dudi: stamped.kota_dudi || p.kota_dudi,
              cq_jabatan: stamped.cq_jabatan || p.cq_jabatan,
              ...(isCombinedMultiGroup
                ? {}
                : {
                    program_keahlian: stamped.program_keahlian || p.program_keahlian,
                    gel_pkl: stamped.gel_pkl || p.gel_pkl,
                    tanggal_awal_pkl: stamped.tanggal_awal_pkl || p.tanggal_awal_pkl,
                    tanggal_akhir_pkl: stamped.tanggal_akhir_pkl || p.tanggal_akhir_pkl,
                    periode_pkl: stamped.periode_pkl || p.periode_pkl,
                  }),
              updated_at: nowTs,
              updatedBy: editor,
              updatedAt: nowTs,
            }
          : p
      );

      const entry = createChangeLogEntry({
        entity: 'surat',
        action: 'UPDATE',
        source: 'Database Surat',
        updatedBy: editor,
        summary: `Mengedit Surat #${stamped.no} — ${stamped.dudi} (${stamped.gel_pkl})`,
        detail: diffText,
      });
      return {
        ...prev,
        dudi: ensured.nextDudiList,
        surat: prev.surat.map((s) => (s.id === stamped.id ? stamped : s)),
        lampiran: nextLampiran,
        ploting: nextPloting,
        changeLogs: prependChangeLog(prev.changeLogs, entry),
      };
    });
  };

  const handleSaveAllSurat = (nextList: SuratRecord[]) => {
    const editor = getActiveEditorEmail();
    mutateDb(['surat', 'changeLogs'], (prev) => {
      const nextIds = new Set(nextList.map((s) => s.id));
      const deletedRows = prev.surat.filter((s) => !nextIds.has(s.id));
      let nextLogs = prev.changeLogs;
      if (deletedRows.length > 0) {
        const previewDeleted = deletedRows
          .slice(0, 4)
          .map((s) => `#${s.no} ${s.dudi} (${s.gel_pkl})`)
          .join('; ');
        const extra = deletedRows.length > 4 ? ` (+${deletedRows.length - 4} lainnya)` : '';
        const entry = createChangeLogEntry({
          entity: 'surat',
          action: 'DELETE',
          source: 'Database Surat',
          updatedBy: editor,
          summary:
            nextList.length === 0
              ? `Menghapus seluruh ${deletedRows.length} data dari Database Surat`
              : deletedRows.length === 1
                ? `Menghapus Surat #${deletedRows[0].no} — ${deletedRows[0].dudi} (${deletedRows[0].gel_pkl})`
                : `Menghapus ${deletedRows.length} data surat terpilih`,
          detail: `Data terhapus: ${previewDeleted}${extra}`,
        });
        nextLogs = prependChangeLog(prev.changeLogs, entry);
      }
      return {
        ...prev,
        surat: renumberSequential(nextList),
        changeLogs: nextLogs,
      };
    });
  };

  // Safe Archive Delete (removes only saved SuratRecord & its stage-linked Lampiran snapshot;
  // preserves Master Siswa, Master DUDI, and Ploting & Timetable PKL; syncs atomically via writeBatch to Cloud Firestore)
  const handleDeleteSuratArchives = (suratIds: string[], sourceLabel: string) => {
    if (suratIds.length === 0) return;
    const delSet = new Set(suratIds);
    const editor = getActiveEditorEmail();

    if (editingSurat && delSet.has(editingSurat.id)) {
      setEditingSurat(null);
    }

    mutateDb(['surat', 'lampiran', 'changeLogs'], (prev) => {
      const deletedRows = prev.surat.filter((s) => delSet.has(s.id));
      if (deletedRows.length === 0) return prev;

      const remainingSurat = prev.surat.filter((s) => !delSet.has(s.id));
      const claimedByRemaining = new Set<string>();
      remainingSurat.forEach((rem) => {
        const stage = inferSuratStage(rem);
        const stageArg = stage === 'keduanya' ? undefined : stage;
        getLampiranForSuratRow(rem, prev.lampiran, stageArg).forEach((l) => {
          claimedByRemaining.add(l.id);
        });
      });

      const lampIdsToRemove = new Set<string>();
      prev.lampiran.forEach((l) => {
        if (l.surat_id && delSet.has(l.surat_id)) {
          lampIdsToRemove.add(l.id);
        }
      });
      deletedRows.forEach((delRow) => {
        const stage = inferSuratStage(delRow);
        const stageArg = stage === 'keduanya' ? undefined : stage;
        getLampiranForSuratRow(delRow, prev.lampiran, stageArg).forEach((l) => {
          if (!l.surat_id && !claimedByRemaining.has(l.id)) {
            lampIdsToRemove.add(l.id);
          }
        });
      });

      const nextSurat = renumberSequential(remainingSurat);
      const nextLampiran = renumberSequential(
        prev.lampiran.filter((l) => !lampIdsToRemove.has(l.id))
      );

      const previewDeleted = deletedRows
        .slice(0, 4)
        .map((s) => {
          const st = inferSuratStage(s);
          const nomor =
            st === 'penarikan'
              ? s.nomor_surat_penarikan || '-'
              : st === 'permohonan'
                ? s.nomor_surat_permohonan || '-'
                : s.nomor_surat_pengantar || s.nomor_surat_permohonan || '-';
          const stageLabel =
            st === 'penarikan' ? 'Penarikan' : st === 'permohonan' ? 'Permohonan' : 'Pengantar';
          return `${stageLabel} ${nomor} (${s.dudi}${st === 'penarikan' ? '' : ` · ${s.gel_pkl}`})`;
        })
        .join('; ');
      const extra = deletedRows.length > 4 ? ` (+${deletedRows.length - 4} lainnya)` : '';

      const entry = createChangeLogEntry({
        entity: 'surat',
        action: 'DELETE',
        source: sourceLabel,
        updatedBy: editor,
        summary:
          deletedRows.length === 1
            ? `Menghapus arsip surat ${deletedRows[0].dudi} (${deletedRows[0].gel_pkl})`
            : `Menghapus ${deletedRows.length} arsip surat terpilih`,
        detail: `Arsip dihapus (Master & Ploting tetap aman): ${previewDeleted}${extra}`,
      });

      return {
        ...prev,
        surat: nextSurat,
        lampiran: nextLampiran,
        changeLogs: prependChangeLog(prev.changeLogs, entry),
      };
    });
  };

  // Database Lampiran handlers (with Ploting PKL & Surat count synchronization)
  const handleAddLampiran = (record: LampiranRecord) => {
    const editor = getActiveEditorEmail();
    const nowTs = Date.now();
    mutateDb(['lampiran', 'ploting', 'surat', 'changeLogs'], (prev) => {
      const dudiMatch = matchDudiWithMaster(record.dudi, prev.dudi);
      const canonicalDudi =
        dudiMatch.dudi && (dudiMatch.matchType === 'exact' || dudiMatch.matchType === 'normalized')
          ? dudiMatch.dudi.nama_dudi
          : record.dudi;
      const stamped: LampiranRecord = {
        ...record,
        dudi: canonicalDudi,
        kota_dudi: record.kota_dudi || dudiMatch.dudi?.kota_dudi || '',
        updatedBy: editor,
        updatedAt: nowTs,
      };
      const nextLampiran = renumberSequential([...prev.lampiran, stamped]);

      const nextPloting =
        stamped.tanggal_awal_pkl && stamped.tanggal_akhir_pkl
          ? mergePlotingLists({
              existing: prev.ploting,
              incoming: [
                {
                  id: `plot_${nowTs}_${Math.random().toString(36).slice(2, 7)}`,
                  no: prev.ploting.length + 1,
                  nama_siswa: stamped.nama_siswa,
                  nipd: stamped.nipd,
                  rombel: stamped.rombel,
                  jurusan: stamped.jurusan,
                  dudi: stamped.dudi,
                  kota_dudi: stamped.kota_dudi,
                  cq_jabatan: dudiMatch.dudi?.cq_jabatan || 'HRD Manager',
                  program_keahlian: stamped.jurusan,
                  tanggal_awal_pkl: stamped.tanggal_awal_pkl,
                  tanggal_akhir_pkl: stamped.tanggal_akhir_pkl,
                  periode_pkl: stamped.periode_pkl,
                  gel_pkl: stamped.gel_pkl,
                  status: stamped.jenis_surat === 'permohonan' ? 'permohonan' : 'pengantar',
                  surat_id: stamped.surat_id,
                  updated_at: nowTs,
                },
              ],
              mode: 'merge',
              dudiList: prev.dudi,
              siswaList: prev.siswa,
              editor,
              timestamp: nowTs,
            })
          : prev.ploting;

      const nextSurat = prev.surat.map((s) => {
        const linkedCount = countMatchingLampiran(s, nextLampiran);
        if (linkedCount > 0 && linkedCount !== s.jumlah_siswa_perkelompok && (stamped.surat_id === s.id || normalizeText(s.dudi) === normalizeText(stamped.dudi))) {
          return { ...s, jumlah_siswa_perkelompok: linkedCount, updatedBy: editor, updatedAt: nowTs };
        }
        return s;
      });

      const entry = createChangeLogEntry({
        entity: 'lampiran',
        action: 'CREATE',
        source: 'Database Lampiran',
        updatedBy: editor,
        summary: `Menambahkan peserta ${stamped.nama_siswa} ke ${stamped.dudi} (${stamped.gel_pkl})`,
        detail: `NIPD: ${stamped.nipd || '-'} · Kelas: ${stamped.rombel || '-'} · Jadwal: ${stamped.tanggal_awal_pkl || '-'} s/d ${stamped.tanggal_akhir_pkl || '-'}`,
      });
      return {
        ...prev,
        lampiran: nextLampiran,
        ploting: nextPloting,
        surat: nextSurat,
        changeLogs: prependChangeLog(prev.changeLogs, entry),
      };
    });
  };

  const handleUpdateLampiran = (record: LampiranRecord) => {
    const editor = getActiveEditorEmail();
    const nowTs = Date.now();
    mutateDb(['lampiran', 'ploting', 'changeLogs'], (prev) => {
      const dudiMatch = matchDudiWithMaster(record.dudi, prev.dudi);
      const canonicalDudi =
        dudiMatch.dudi && (dudiMatch.matchType === 'exact' || dudiMatch.matchType === 'normalized')
          ? dudiMatch.dudi.nama_dudi
          : record.dudi;
      const stamped: LampiranRecord = {
        ...record,
        dudi: canonicalDudi,
        kota_dudi: record.kota_dudi || dudiMatch.dudi?.kota_dudi || '',
        updatedBy: editor,
        updatedAt: nowTs,
      };
      const prevRecord = prev.lampiran.find((l) => l.id === stamped.id);
      const diffText = prevRecord
        ? describeLampiranDiff(prevRecord, stamped)
        : `Memperbarui peserta ${stamped.nama_siswa}`;

      const nextPloting = prev.ploting.map((p) => {
        const sameStudent =
          (stamped.nipd && p.nipd && normalizeText(p.nipd) === normalizeText(stamped.nipd)) ||
          (prevRecord?.nama_siswa &&
            normalizeText(p.nama_siswa) === normalizeText(prevRecord.nama_siswa)) ||
          normalizeText(p.nama_siswa) === normalizeText(stamped.nama_siswa);
        if (!sameStudent) return p;

        const linkedBySurat = Boolean(stamped.surat_id && p.surat_id === stamped.surat_id);
        const linkedByPrevWave =
          Boolean(prevRecord) &&
          normalizeText(p.dudi) === normalizeText(prevRecord!.dudi) &&
          normalizeIndoDateKey(p.tanggal_awal_pkl) ===
            normalizeIndoDateKey(prevRecord!.tanggal_awal_pkl) &&
          normalizeIndoDateKey(p.tanggal_akhir_pkl) ===
            normalizeIndoDateKey(prevRecord!.tanggal_akhir_pkl);

        if (!linkedBySurat && !linkedByPrevWave) return p;

        return {
          ...p,
          nama_siswa: stamped.nama_siswa,
          nipd: stamped.nipd,
          rombel: stamped.rombel,
          jurusan: stamped.jurusan,
          dudi: stamped.dudi,
          kota_dudi: stamped.kota_dudi,
          tanggal_awal_pkl: stamped.tanggal_awal_pkl,
          tanggal_akhir_pkl: stamped.tanggal_akhir_pkl,
          periode_pkl: stamped.periode_pkl,
          gel_pkl: stamped.gel_pkl,
          updated_at: nowTs,
          updatedBy: editor,
          updatedAt: nowTs,
        };
      });

      const entry = createChangeLogEntry({
        entity: 'lampiran',
        action: 'UPDATE',
        source: 'Database Lampiran',
        updatedBy: editor,
        summary: `Mengedit peserta #${stamped.no} ${stamped.nama_siswa} — ${stamped.dudi}`,
        detail: diffText,
      });
      return {
        ...prev,
        lampiran: prev.lampiran.map((l) => (l.id === stamped.id ? stamped : l)),
        ploting: nextPloting,
        changeLogs: prependChangeLog(prev.changeLogs, entry),
      };
    });
  };

  const handleSaveAllLampiran = (nextList: LampiranRecord[]) => {
    const editor = getActiveEditorEmail();
    const nowTs = Date.now();
    mutateDb(['lampiran', 'surat', 'changeLogs'], (prev) => {
      const nextIds = new Set(nextList.map((l) => l.id));
      const deletedRows = prev.lampiran.filter((l) => !nextIds.has(l.id));
      const nextLampiran = renumberSequential(nextList);

      const nextSurat = prev.surat.map((s) => {
        const affected = deletedRows.some(
          (d) => d.surat_id === s.id || normalizeText(d.dudi) === normalizeText(s.dudi)
        );
        if (!affected) return s;
        const nextCount = countMatchingLampiran(s, nextLampiran);
        return {
          ...s,
          jumlah_siswa_perkelompok: nextCount,
          updatedBy: editor,
          updatedAt: nowTs,
        };
      });

      let nextLogs = prev.changeLogs;
      if (deletedRows.length > 0) {
        const previewDeleted = deletedRows
          .slice(0, 4)
          .map((l) => `${l.nama_siswa} (${l.dudi})`)
          .join('; ');
        const extra = deletedRows.length > 4 ? ` (+${deletedRows.length - 4} lainnya)` : '';
        const entry = createChangeLogEntry({
          entity: 'lampiran',
          action: 'DELETE',
          source: 'Database Lampiran',
          updatedBy: editor,
          summary:
            nextList.length === 0
              ? `Menghapus seluruh ${deletedRows.length} peserta dari Database Lampiran`
              : deletedRows.length === 1
                ? `Menghapus peserta ${deletedRows[0].nama_siswa} dari ${deletedRows[0].dudi} (${deletedRows[0].gel_pkl})`
                : `Menghapus ${deletedRows.length} peserta lampiran terpilih`,
          detail: `Peserta terhapus: ${previewDeleted}${extra}`,
        });
        nextLogs = prependChangeLog(prev.changeLogs, entry);
      }
      return {
        ...prev,
        lampiran: nextLampiran,
        surat: nextSurat,
        changeLogs: nextLogs,
      };
    });
  };

  const handleClearChangeLogs = () => {
    mutateDb(['changeLogs'], (prev) => ({ ...prev, changeLogs: [] }));
  };

  // Master Database handlers with cross-module cascading sync
  const handleSaveSiswaList = (list: Siswa[]) => {
    const editor = getActiveEditorEmail();
    const nowTs = Date.now();
    const stampedList = list.map((s) => ({
      ...s,
      updatedBy: s.updatedBy || editor,
      updatedAt: s.updatedAt || nowTs,
    }));

    const prevMap = new Map(dbRef.current.siswa.map((s) => [s.id, s]));
    const changedSiswa: Array<{ oldItem: Siswa; newItem: Siswa }> = [];
    stampedList.forEach((newItem) => {
      const oldItem = prevMap.get(newItem.id);
      if (
        oldItem &&
        (oldItem.nama_siswa !== newItem.nama_siswa ||
          oldItem.nipd !== newItem.nipd ||
          oldItem.ttl !== newItem.ttl ||
          oldItem.alamat !== newItem.alamat ||
          oldItem.jk !== newItem.jk ||
          oldItem.jurusan !== newItem.jurusan ||
          oldItem.rombel !== newItem.rombel)
      ) {
        changedSiswa.push({ oldItem, newItem });
      }
    });

    const touchedSlices: SyncSliceKey[] =
      changedSiswa.length > 0 ? ['siswa', 'ploting', 'lampiran'] : ['siswa'];

    mutateDb(touchedSlices, (prev) => {
      if (changedSiswa.length === 0) {
        return { ...prev, siswa: stampedList };
      }

      const nextPloting = prev.ploting.map((p) => {
        const hit = changedSiswa.find(
          ({ oldItem }) =>
            (p.siswa_id && p.siswa_id === oldItem.id) ||
            matchesCanonicalStudentIdentity(oldItem, p)
        );
        if (!hit) return p;
        return {
          ...p,
          siswa_id: hit.newItem.id,
          nama_siswa: hit.newItem.nama_siswa,
          nipd: hit.newItem.nipd,
          jurusan: hit.newItem.jurusan,
          rombel: hit.newItem.rombel,
          updatedBy: editor,
          updatedAt: nowTs,
        };
      });

      const nextLampiran = prev.lampiran.map((l) => {
        const hit = changedSiswa.find(({ oldItem }) =>
          matchesCanonicalStudentIdentity(oldItem, l)
        );
        if (!hit) return l;
        return {
          ...l,
          nama_siswa: hit.newItem.nama_siswa,
          nipd: hit.newItem.nipd,
          ttl: hit.newItem.ttl,
          alamat: hit.newItem.alamat,
          jk: hit.newItem.jk,
          jurusan: hit.newItem.jurusan,
          rombel: hit.newItem.rombel,
          updatedBy: editor,
          updatedAt: nowTs,
        };
      });

      return {
        ...prev,
        siswa: stampedList,
        ploting: nextPloting,
        lampiran: nextLampiran,
      };
    });
  };

  const handleSaveDudiList = (list: Dudi[]) => {
    const editor = getActiveEditorEmail();
    const nowTs = Date.now();
    const stampedList = sortDudiAlphabetical(
      list.map((d) => ({
        ...d,
        nama_dudi: d.nama_dudi.trim(),
        kota_dudi: (d.kota_dudi || '').trim().toUpperCase(),
        cq_jabatan: (d.cq_jabatan || '').trim() || 'HRD Manager',
        updatedBy: d.updatedBy || editor,
        updatedAt: d.updatedAt || nowTs,
      }))
    );

    const prevMap = new Map(dbRef.current.dudi.map((d) => [d.id, d]));
    const changedDudis: Array<{ oldItem: Dudi; newItem: Dudi }> = [];
    stampedList.forEach((newItem) => {
      const oldItem = prevMap.get(newItem.id);
      if (
        oldItem &&
        (oldItem.nama_dudi !== newItem.nama_dudi ||
          oldItem.kota_dudi !== newItem.kota_dudi ||
          oldItem.cq_jabatan !== newItem.cq_jabatan)
      ) {
        changedDudis.push({ oldItem, newItem });
      }
    });

    // Also detect newly added Master DUDIs that can auto-canonicalize existing Ploting/Surat/Lampiran
    const newlyAddedDudis = stampedList.filter((d) => !prevMap.has(d.id));
    const hasAutoSyncTargets =
      newlyAddedDudis.length > 0 &&
      (dbRef.current.ploting.some((p) => {
        const c = canonicalizeDudiName(p.dudi);
        return newlyAddedDudis.some((nd) => canonicalizeDudiName(nd.nama_dudi) === c);
      }) ||
        dbRef.current.surat.some((s) => {
          const c = canonicalizeDudiName(s.dudi);
          return newlyAddedDudis.some((nd) => canonicalizeDudiName(nd.nama_dudi) === c);
        }) ||
        dbRef.current.lampiran.some((l) => {
          const c = canonicalizeDudiName(l.dudi);
          return newlyAddedDudis.some((nd) => canonicalizeDudiName(nd.nama_dudi) === c);
        }));

    const touchedSlices: SyncSliceKey[] =
      changedDudis.length > 0 || hasAutoSyncTargets
        ? ['dudi', 'ploting', 'surat', 'lampiran']
        : ['dudi'];

    mutateDb(touchedSlices, (prev) => {
      if (changedDudis.length === 0 && !hasAutoSyncTargets) {
        return { ...prev, dudi: stampedList };
      }

      const resolveDudiHit = (rawName: string) => {
        const edited = changedDudis.find(
          ({ oldItem }) => normalizeText(rawName) === normalizeText(oldItem.nama_dudi)
        );
        if (edited) return { oldItem: edited.oldItem as Dudi | null, newItem: edited.newItem };
        const canon = canonicalizeDudiName(rawName);
        if (!canon) return null;
        const addedHit = newlyAddedDudis.find(
          (nd) => canonicalizeDudiName(nd.nama_dudi) === canon
        );
        return addedHit ? { oldItem: null, newItem: addedHit } : null;
      };

      const nextPloting = prev.ploting.map((p) => {
        const hit = resolveDudiHit(p.dudi);
        if (!hit) return p;
        return {
          ...p,
          dudi: hit.newItem.nama_dudi,
          kota_dudi: hit.newItem.kota_dudi || p.kota_dudi,
          cq_jabatan:
            !p.cq_jabatan ||
            (hit.oldItem && normalizeText(p.cq_jabatan) === normalizeText(hit.oldItem.cq_jabatan))
              ? hit.newItem.cq_jabatan
              : p.cq_jabatan,
          updatedBy: editor,
          updatedAt: nowTs,
        };
      });

      const nextSurat = prev.surat.map((s) => {
        const hit = resolveDudiHit(s.dudi);
        if (!hit) return s;
        return {
          ...s,
          dudi: hit.newItem.nama_dudi,
          kota_dudi: hit.newItem.kota_dudi || s.kota_dudi,
          cq_jabatan:
            !s.cq_jabatan ||
            (hit.oldItem && normalizeText(s.cq_jabatan) === normalizeText(hit.oldItem.cq_jabatan))
              ? hit.newItem.cq_jabatan
              : s.cq_jabatan,
          updatedBy: editor,
          updatedAt: nowTs,
        };
      });

      const nextLampiran = prev.lampiran.map((l) => {
        const hit = resolveDudiHit(l.dudi);
        if (!hit) return l;
        return {
          ...l,
          dudi: hit.newItem.nama_dudi,
          kota_dudi: hit.newItem.kota_dudi || l.kota_dudi,
          updatedBy: editor,
          updatedAt: nowTs,
        };
      });

      return {
        ...prev,
        dudi: stampedList,
        ploting: nextPloting,
        surat: nextSurat,
        lampiran: nextLampiran,
      };
    });
  };

  const handleSaveCqList = (list: CqJabatanItem[]) => {
    const editor = getActiveEditorEmail();
    const nowTs = Date.now();
    mutateDb(['cqList'], (prev) => ({
      ...prev,
      cqList: list.map((c) => ({ ...c, updatedBy: c.updatedBy || editor, updatedAt: c.updatedAt || nowTs })),
    }));
  };

  const handleSaveProgramKeahlianList = (list: ProgramKeahlianItem[]) => {
    const editor = getActiveEditorEmail();
    const nowTs = Date.now();
    mutateDb(['programKeahlianList'], (prev) => ({
      ...prev,
      programKeahlianList: list.map((p) => ({
        ...p,
        updatedBy: p.updatedBy || editor,
        updatedAt: p.updatedAt || nowTs,
      })),
    }));
  };

  const handleImportExcelResult = (
    result: ImportedExcelResult,
    mode: 'replace' | 'merge'
  ) => {
    const editor = getActiveEditorEmail();
    const nowTs = Date.now();
    const hasSuratOrLampiranImport = result.surat.length > 0 || result.lampiran.length > 0;
    const touchedSlices: SyncSliceKey[] = [];
    if (result.siswa.length > 0) touchedSlices.push('siswa');
    if (result.dudi.length > 0 || hasSuratOrLampiranImport) touchedSlices.push('dudi');
    if (result.cqList.length > 0) touchedSlices.push('cqList');
    if (result.programKeahlianList.length > 0) touchedSlices.push('programKeahlianList');
    if (result.surat.length > 0) touchedSlices.push('surat');
    if (result.lampiran.length > 0) touchedSlices.push('lampiran');
    if (hasSuratOrLampiranImport) {
      touchedSlices.push('ploting', 'changeLogs');
    }

    mutateDb(touchedSlices, (prev) => {
      const importLog = hasSuratOrLampiranImport
        ? createChangeLogEntry({
            entity: 'batch',
            action: 'IMPORT',
            source: 'Master & Import Excel',
            updatedBy: editor,
            summary: `Import Excel (${mode === 'replace' ? 'Ganti Data' : 'Gabung Data'}): ${result.surat.length} surat, ${result.lampiran.length} lampiran`,
            detail: `Data surat masuk: ${result.surat.length} baris · Data lampiran masuk: ${result.lampiran.length} baris`,
          })
        : null;

      const nextSiswa =
        result.siswa.length > 0
          ? mergeSiswaLists(prev.siswa, result.siswa, mode, editor, nowTs)
          : prev.siswa;

      let nextDudi =
        result.dudi.length > 0
          ? mergeDudiLists(prev.dudi, result.dudi, mode, editor, nowTs)
          : sortDudiAlphabetical(prev.dudi);

      // Ensure any new DUDI referenced in imported Surat is registered in Master DUDI (A-Z)
      if (result.surat.length > 0 && (mode === 'merge' || result.dudi.length === 0)) {
        result.surat.forEach((s) => {
          const ensured = ensureMasterDudiEntry({
            dudiList: nextDudi,
            namaDudi: s.dudi,
            kotaDudi: s.kota_dudi,
            cqJabatan: s.cq_jabatan,
            editor,
            timestamp: nowTs,
          });
          nextDudi = ensured.nextDudiList;
        });
      }

      const nextCqs =
        result.cqList.length > 0
          ? mergeCqLists(prev.cqList, result.cqList, mode, editor, nowTs)
          : prev.cqList;

      const nextPks =
        result.programKeahlianList.length > 0
          ? mergeProgramKeahlianLists(
              prev.programKeahlianList,
              result.programKeahlianList,
              mode,
              editor,
              nowTs
            )
          : prev.programKeahlianList;

      const normalizedIncomingSurat = result.surat.map((s) => {
        const m = matchDudiWithMaster(s.dudi, nextDudi);
        return m.dudi && (m.matchType === 'exact' || m.matchType === 'normalized')
          ? { ...s, dudi: m.dudi.nama_dudi, kota_dudi: s.kota_dudi || m.dudi.kota_dudi }
          : s;
      });
      const normalizedIncomingLampiran = result.lampiran.map((l) => {
        const m = matchDudiWithMaster(l.dudi, nextDudi);
        return m.dudi && (m.matchType === 'exact' || m.matchType === 'normalized')
          ? { ...l, dudi: m.dudi.nama_dudi, kota_dudi: l.kota_dudi || m.dudi.kota_dudi }
          : l;
      });

      const nextSurat =
        mode === 'replace'
          ? result.surat.length > 0
            ? renumberSequential(normalizedIncomingSurat)
            : prev.surat
          : renumberSequential([...prev.surat, ...normalizedIncomingSurat]);

      const nextLampiran =
        mode === 'replace'
          ? result.lampiran.length > 0
            ? renumberSequential(normalizedIncomingLampiran)
            : prev.lampiran
          : renumberSequential([...prev.lampiran, ...normalizedIncomingLampiran]);

      let nextPloting = prev.ploting;
      if (hasSuratOrLampiranImport) {
        const derivedIncomingPloting = deriveInitialPlotingFromDatabase({
          siswaList: nextSiswa,
          dudiList: nextDudi,
          suratList: normalizedIncomingSurat,
          lampiranList: normalizedIncomingLampiran,
        });
        nextPloting = mergePlotingLists({
          existing: prev.ploting,
          incoming: derivedIncomingPloting,
          mode,
          dudiList: nextDudi,
          siswaList: nextSiswa,
          editor,
          timestamp: nowTs,
        });
      }

      return {
        ...prev,
        siswa: nextSiswa,
        dudi: nextDudi,
        cqList: nextCqs,
        programKeahlianList: nextPks,
        surat: nextSurat,
        lampiran: nextLampiran,
        ploting: nextPloting,
        changeLogs: importLog ? prependChangeLog(prev.changeLogs, importLog) : prev.changeLogs,
      };
    });
  };

  // Ploting & Timetable handlers (two-way sync Ploting <-> Surat)
  const handleSavePlotingList = (
    nextList: PlotingRecord[],
    logSummary?: string,
    logDetail?: string,
    action: 'CREATE' | 'UPDATE' | 'DELETE' | 'IMPORT' = 'UPDATE'
  ) => {
    const editor = getActiveEditorEmail();
    const nowTs = Date.now();
    const stampedList = nextList.map((p) => {
      const m = matchDudiWithMaster(p.dudi, dbRef.current.dudi);
      const canonicalDudi =
        m.dudi && (m.matchType === 'exact' || m.matchType === 'normalized')
          ? m.dudi.nama_dudi
          : p.dudi;
      return {
        ...p,
        dudi: canonicalDudi,
        updatedBy: p.updatedBy || editor,
        updatedAt: p.updatedAt || nowTs,
      };
    });
    const slices: SyncSliceKey[] = logSummary ? ['ploting', 'changeLogs'] : ['ploting'];
    mutateDb(slices, (prev) => {
      let nextLogs = prev.changeLogs;
      if (logSummary) {
        const entry = createChangeLogEntry({
          entity: 'ploting',
          action,
          source: 'Ploting & Timetable PKL',
          updatedBy: editor,
          summary: logSummary,
          detail: logDetail || `${stampedList.length} jadwal ploting tersimpan`,
        });
        nextLogs = prependChangeLog(prev.changeLogs, entry);
      }
      return {
        ...prev,
        ploting: renumberSequential(stampedList),
        changeLogs: nextLogs,
      };
    });
  };

  const handleAddMasterDudiFromPloting = (payload: {
    nama_dudi: string;
    kota_dudi: string;
    cq_jabatan: string;
  }) => {
    const cleanName = payload.nama_dudi.trim();
    if (!cleanName) return;
    const editor = getActiveEditorEmail();
    const nowTs = Date.now();

    mutateDb(['dudi', 'ploting', 'surat', 'lampiran', 'changeLogs'], (prev) => {
      const existingMatch = matchDudiWithMaster(cleanName, prev.dudi);
      const existingMaster =
        existingMatch.dudi &&
        (existingMatch.matchType === 'exact' || existingMatch.matchType === 'normalized')
          ? existingMatch.dudi
          : null;

      let nextDudiList: Dudi[];
      let targetDudi: Dudi;

      if (existingMaster) {
        targetDudi = existingMaster;
        nextDudiList = sortDudiAlphabetical(prev.dudi);
      } else {
        const nextNo = prev.dudi.length + 1;
        targetDudi = {
          id: `dudi_${nowTs}_${Math.random().toString(36).slice(2, 7)}`,
          no: nextNo,
          id_dudi: `DUDI-${String(nextNo).padStart(3, '0')}`,
          nama_dudi: cleanName,
          kota_dudi: payload.kota_dudi.trim().toUpperCase(),
          cq_jabatan: payload.cq_jabatan.trim() || 'HRD Manager',
          updatedBy: editor,
          updatedAt: nowTs,
        };
        nextDudiList = sortDudiAlphabetical([...prev.dudi, targetDudi]);
      }

      const rawCanon = canonicalizeDudiName(cleanName);
      const matchesTarget = (val: string) =>
        normalizeText(val) === normalizeText(cleanName) ||
        (rawCanon && canonicalizeDudiName(val) === rawCanon);

      const nextPloting = prev.ploting.map((p) =>
        matchesTarget(p.dudi)
          ? {
              ...p,
              dudi: targetDudi.nama_dudi,
              kota_dudi: p.kota_dudi || targetDudi.kota_dudi,
              cq_jabatan: p.cq_jabatan || targetDudi.cq_jabatan,
              updatedBy: editor,
              updatedAt: nowTs,
            }
          : p
      );

      const nextSurat = prev.surat.map((s) =>
        matchesTarget(s.dudi)
          ? {
              ...s,
              dudi: targetDudi.nama_dudi,
              kota_dudi: s.kota_dudi || targetDudi.kota_dudi,
              updatedBy: editor,
              updatedAt: nowTs,
            }
          : s
      );

      const nextLampiran = prev.lampiran.map((l) =>
        matchesTarget(l.dudi)
          ? {
              ...l,
              dudi: targetDudi.nama_dudi,
              kota_dudi: l.kota_dudi || targetDudi.kota_dudi,
              updatedBy: editor,
              updatedAt: nowTs,
            }
          : l
      );

      const entry = createChangeLogEntry({
        entity: 'ploting',
        action: existingMaster ? 'UPDATE' : 'CREATE',
        source: 'Ploting & Timetable PKL',
        updatedBy: editor,
        summary: existingMaster
          ? `Menyamakan DUDI dengan Master "${targetDudi.nama_dudi}"`
          : `Menambahkan DUDI "${targetDudi.nama_dudi}" ke Master Database DUDI (A–Z)`,
        detail: `Kota: ${targetDudi.kota_dudi || '-'} · CQ Default: ${targetDudi.cq_jabatan}`,
      });
      return {
        ...prev,
        dudi: nextDudiList,
        ploting: nextPloting,
        surat: nextSurat,
        lampiran: nextLampiran,
        changeLogs: prependChangeLog(prev.changeLogs, entry),
      };
    });
    notify(`DUDI "${cleanName}" berhasil disinkronkan & diurutkan A–Z di Master Database.`, 'success');
  };

  const handleRemapPlotingDudiToMaster = (rawDudiName: string, targetMasterDudi: Dudi) => {
    const rawKey = normalizeText(rawDudiName);
    if (!rawKey) return;
    const editor = getActiveEditorEmail();
    const nowTs = Date.now();

    mutateDb(['ploting', 'surat', 'lampiran', 'changeLogs'], (prev) => {
      let updatedCount = 0;
      const nextPloting = prev.ploting.map((p) => {
        if (normalizeText(p.dudi) !== rawKey) return p;
        updatedCount += 1;
        return {
          ...p,
          dudi: targetMasterDudi.nama_dudi,
          kota_dudi: targetMasterDudi.kota_dudi || p.kota_dudi,
          cq_jabatan: targetMasterDudi.cq_jabatan || p.cq_jabatan || 'HRD Manager',
          updatedBy: editor,
          updatedAt: nowTs,
        };
      });

      const nextSurat = prev.surat.map((s) =>
        normalizeText(s.dudi) === rawKey
          ? {
              ...s,
              dudi: targetMasterDudi.nama_dudi,
              kota_dudi: targetMasterDudi.kota_dudi || s.kota_dudi,
              updatedBy: editor,
              updatedAt: nowTs,
            }
          : s
      );

      const nextLampiran = prev.lampiran.map((l) =>
        normalizeText(l.dudi) === rawKey
          ? {
              ...l,
              dudi: targetMasterDudi.nama_dudi,
              kota_dudi: targetMasterDudi.kota_dudi || l.kota_dudi,
              updatedBy: editor,
              updatedAt: nowTs,
            }
          : l
      );

      const entry = createChangeLogEntry({
        entity: 'ploting',
        action: 'UPDATE',
        source: 'Ploting & Timetable PKL',
        updatedBy: editor,
        summary: `Menyamakan DUDI "${rawDudiName}" → "${targetMasterDudi.nama_dudi}" (${updatedCount} jadwal)`,
        detail: `Disinkronkan dengan Master Database DUDI (${targetMasterDudi.kota_dudi || '-'}).`,
      });

      return {
        ...prev,
        ploting: nextPloting,
        surat: nextSurat,
        lampiran: nextLampiran,
        changeLogs: prependChangeLog(prev.changeLogs, entry),
      };
    });

    notify(
      `Nama DUDI "${rawDudiName}" disamakan menjadi "${targetMasterDudi.nama_dudi}".`,
      'success'
    );
  };

  const handleDeleteStudentCascade = (targetSiswa: Siswa) => {
    const editor = getActiveEditorEmail();
    const nowTs = Date.now();
    let removedPlotingCount = 0;
    let removedMasterCount = 0;
    let removedDraftLampiranCount = 0;

    mutateDb(['siswa', 'ploting', 'lampiran', 'surat', 'changeLogs'], (prev) => {
      const nextSiswaRaw = prev.siswa.filter((s) => {
        const isTarget =
          s.id === targetSiswa.id ||
          matchesCanonicalStudentIdentity(s, targetSiswa);
        if (isTarget) removedMasterCount += 1;
        return !isTarget;
      });
      const nextSiswa = renumberSequential(nextSiswaRaw);

      const deletedPlotingSuratIds = new Set<string>();
      const nextPlotingRaw = prev.ploting.filter((p) => {
        const isTarget =
          (p.siswa_id && p.siswa_id === targetSiswa.id) ||
          matchesStudentIdentity(targetSiswa, p);
        if (isTarget) {
          removedPlotingCount += 1;
          if (p.status === 'rencana' && p.surat_id) {
            deletedPlotingSuratIds.add(p.surat_id);
          }
        }
        return !isTarget;
      });
      const nextPloting = renumberSequential(nextPlotingRaw);

      const existingSuratIds = new Set(prev.surat.map((s) => s.id));
      const draftSuratIds = new Set<string>(deletedPlotingSuratIds);
      prev.surat.forEach((s) => {
        const stage = inferSuratStage(s);
        if (stage === 'penarikan') return;
        const nomorPermohonan = (s.nomor_surat_permohonan || '').trim();
        const nomorPengantar = (s.nomor_surat_pengantar || '').trim();
        const hasRealPermohonan = Boolean(nomorPermohonan) && !nomorPermohonan.includes('...');
        const hasRealPengantar = Boolean(nomorPengantar) && !nomorPengantar.includes('...');
        const isDraft =
          stage === 'permohonan'
            ? !hasRealPermohonan
            : stage === 'pengantar'
              ? !hasRealPengantar
              : !hasRealPermohonan && !hasRealPengantar;
        if (isDraft) {
          draftSuratIds.add(s.id);
        }
      });

      const nextLampiranRaw = prev.lampiran.filter((l) => {
        if (!matchesStudentIdentity(targetSiswa, l)) return true;
        const isDraftOrUnlinked =
          !l.surat_id ||
          draftSuratIds.has(l.surat_id) ||
          !existingSuratIds.has(l.surat_id);
        if (isDraftOrUnlinked) {
          removedDraftLampiranCount += 1;
          return false;
        }
        return true;
      });
      const nextLampiran = renumberSequential(nextLampiranRaw);

      const nextSurat = prev.surat.map((s) => {
        if (!draftSuratIds.has(s.id)) return s;
        const stage = inferSuratStage(s);
        const stageArg = stage === 'keduanya' ? undefined : stage;
        const nextCount = countMatchingLampiran(s, nextLampiran, stageArg);
        if (nextCount === s.jumlah_siswa_perkelompok) return s;
        return {
          ...s,
          jumlah_siswa_perkelompok: nextCount,
          updatedBy: editor,
          updatedAt: nowTs,
        };
      });

      const entry = createChangeLogEntry({
        entity: 'ploting',
        action: 'DELETE',
        source: 'Ploting & Timetable PKL',
        updatedBy: editor,
        summary: `Menghapus permanen siswa "${targetSiswa.nama_siswa}" (${targetSiswa.rombel || '-'}) dari Master Siswa & ${removedPlotingCount} jadwal Ploting PKL`,
        detail: `NIPD: ${targetSiswa.nipd || '-'} · Master Siswa terhapus: ${removedMasterCount} · Jadwal ploting terhapus: ${removedPlotingCount} · Draf lampiran dilepas: ${removedDraftLampiranCount}`,
      });

      return {
        ...prev,
        siswa: nextSiswa,
        ploting: nextPloting,
        lampiran: nextLampiran,
        surat: nextSurat,
        changeLogs: prependChangeLog(prev.changeLogs, entry),
      };
    });

    setPlotingPrefill((prev) =>
      prev
        ? {
            ...prev,
            siswaIds: prev.siswaIds.filter((id) => id !== targetSiswa.id),
          }
        : null
    );

    notify(
      `Siswa "${targetSiswa.nama_siswa}" beserta ${removedPlotingCount} jadwal ploting berhasil dihapus permanen dari Ploting & Master Database.`,
      'success'
    );
  };

  const handleDeduplicateStudents = () => {
    const editor = getActiveEditorEmail();
    const nowTs = Date.now();
    const previewRes = deduplicateStudentDatabase({
      siswaList: dbRef.current.siswa,
      plotingList: dbRef.current.ploting,
      lampiranList: dbRef.current.lampiran,
      editor,
      timestamp: nowTs,
    });

    if (
      previewRes.removedSiswaCount === 0 &&
      previewRes.relinkedPlotingCount === 0 &&
      previewRes.removedExactDuplicatePlotingCount === 0
    ) {
      notify('Data siswa dan jadwal ploting sudah rapi tanpa duplikat.', 'info');
      return;
    }

    mutateDb(['siswa', 'ploting', 'lampiran', 'changeLogs'], (prev) => {
      const res = deduplicateStudentDatabase({
        siswaList: prev.siswa,
        plotingList: prev.ploting,
        lampiranList: prev.lampiran,
        editor,
        timestamp: nowTs,
      });

      const namePreview = res.affectedStudentNames.slice(0, 4).join(', ');
      const extraNames =
        res.affectedStudentNames.length > 4
          ? ` (+${res.affectedStudentNames.length - 4} lainnya)`
          : '';

      const entry = createChangeLogEntry({
        entity: 'ploting',
        action: 'UPDATE',
        source: 'Ploting & Timetable PKL',
        updatedBy: editor,
        summary: `Gabung otomatis data siswa dobel (${res.mergedMasterGroupCount} grup siswa digabung, ${res.removedSiswaCount} duplikat dibersihkan)`,
        detail: `Jadwal ploting ditautkan ulang: ${res.relinkedPlotingCount} · Duplikat identik dihapus: ${res.removedExactDuplicatePlotingCount} · Siswa: ${namePreview}${extraNames}`,
      });

      return {
        ...prev,
        siswa: res.nextSiswa,
        ploting: res.nextPloting,
        lampiran: res.nextLampiran,
        changeLogs: prependChangeLog(prev.changeLogs, entry),
      };
    });

    notify(
      `Data siswa dobel berhasil digabung: ${previewRes.removedSiswaCount} baris duplikat dibersihkan & ${previewRes.relinkedPlotingCount} jadwal ditautkan tanpa menghilangkan gelombang PKL.`,
      'success'
    );
  };

  const handleCreateLetterFromPloting = (prefill: Omit<PlotingDraftPrefill, 'nonce'>) => {
    setEditingSurat(null);
    setPlotingPrefill({ ...prefill, nonce: Date.now() });
    setActiveTab('terpadu');
    notify(
      `Membuka Formulir Surat ${
        prefill.jenisSurat === 'permohonan' ? 'Permohonan' : 'Pengantar'
      } untuk ${prefill.dudi} (${prefill.siswaIds.length} siswa dari Ploting).`,
      'info'
    );
  };

  const handleResetToSeed = async () => {
    const fresh = await resetDatabaseToSeed();
    const ts = Date.now();
    const allMap: LastUpdatedMap = {
      siswa: ts,
      dudi: ts,
      cqList: ts,
      programKeahlianList: ts,
      surat: ts,
      lampiran: ts,
      ploting: ts,
      changeLogs: ts,
      settings: ts,
      assets: ts,
      letterPrefs: ts,
    };
    const nextDb = { ...fresh, lastUpdatedMap: allMap };
    setDb(nextDb);
    dbRef.current = nextDb;
    syncSlicesInBackground(
      [
        'siswa',
        'dudi',
        'cqList',
        'programKeahlianList',
        'surat',
        'lampiran',
        'ploting',
        'changeLogs',
        'settings',
        'assets',
        'letterPrefs',
      ],
      nextDb,
      ts
    );
  };

  const handleSaveSettings = (nextSettings: SchoolSettings) => {
    mutateDb(['settings', 'assets'], (prev) => ({ ...prev, settings: nextSettings }));
    notify('Pengaturan Kop Surat & Kepala Sekolah disimpan.', 'success');
  };

  const handleSaveDefaultPengantarNarasi = (template: string) => {
    const ts = Date.now();
    saveStoredDefaultPengantarNarasi(template, ts);
    mutateDb(['letterPrefs'], (prev) => ({
      ...prev,
      letterPrefs: {
        defaultPengantarNarasi: template,
        updatedAt: ts,
      },
    }));
    notify('Template narasi pengantar berhasil disimpan sebagai bawaan', 'success');
  };

  const handleResetDefaultPengantarNarasi = () => {
    const ts = Date.now();
    saveStoredDefaultPengantarNarasi('', ts);
    mutateDb(['letterPrefs'], (prev) => ({
      ...prev,
      letterPrefs: {
        defaultPengantarNarasi: '',
        updatedAt: ts,
      },
    }));
    notify('Template narasi pengantar dikembalikan ke standar sistem.', 'info');
  };

  const handleUpdateLogoOffset = (offsetX: number, offsetY: number) => {
    mutateDb(
      ['settings'],
      (prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          logoOffsetX: offsetX,
          logoOffsetY: offsetY,
        },
      }),
      true
    );
  };

  const currentNav = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  return (
    <div className="app-shell min-h-screen flex bg-gradient-to-br from-[#EEF4FC] to-[#F6F9FE] text-[#1E293B]">
      {/* Desktop Collapsible Sidebar (Full <-> Mini Icon-Only Rail) */}
      <aside
        className={`no-print hidden lg:flex lg:flex-col shrink-0 bg-[#FFFFFF]/95 backdrop-blur-md border-r border-[#E4ECF7] sticky top-0 h-screen overflow-hidden transition-all duration-300 ease-in-out ${
          desktopSidebarOpen ? 'w-64' : 'w-[72px]'
        }`}
      >
        <div className="h-full flex flex-col">
          {/* Sidebar Header */}
          <div
            className={`border-b border-[#E4ECF7] flex items-center ${
              desktopSidebarOpen ? 'px-4 py-4 justify-between gap-2' : 'px-2 py-4 justify-center'
            }`}
          >
            {desktopSidebarOpen && (
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#1E293B] leading-snug">
                  Administrasi Surat PKL
                </div>
                <div className="text-xs text-[#64748B] mt-1">
                  SMK Negeri 3 Kota Madiun
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={() => setDesktopSidebarOpen((prev) => !prev)}
              title={
                desktopSidebarOpen
                  ? 'Kecilkan Menu ke Mode Ikon (Ctrl+B)'
                  : 'Tampilkan Menu Lengkap (Ctrl+B)'
              }
              aria-label={desktopSidebarOpen ? 'Kecilkan Menu' : 'Tampilkan Menu Lengkap'}
              className="p-2 text-[#64748B] hover:text-[#1E293B] hover:bg-[#EEF4FC] rounded-xl transition-colors cursor-pointer shrink-0"
            >
              {desktopSidebarOpen ? (
                <PanelLeftClose className="w-4 h-4" />
              ) : (
                <PanelLeftOpen className="w-4 h-4 text-[#6C63FF]" />
              )}
            </button>
          </div>

          {/* Navigation Items */}
          <nav
            className={`flex-1 space-y-1.5 overflow-y-auto ${
              desktopSidebarOpen ? 'p-3' : 'p-2 flex flex-col items-center'
            }`}
            aria-label="Navigasi Utama"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  title={!desktopSidebarOpen ? `${item.label} — ${item.shortDesc}` : undefined}
                  aria-label={item.label}
                  className={`flex items-center rounded-xl transition-all cursor-pointer ${
                    desktopSidebarOpen
                      ? 'w-full items-start gap-3 px-3 py-2.5 text-left'
                      : 'w-11 h-11 justify-center'
                  } ${
                    isActive
                      ? 'bg-gradient-to-r from-[#6C63FF] to-[#7B74FF] text-white soft-cta-shadow'
                      : 'text-[#1E293B] hover:bg-[#EEF4FC]'
                  }`}
                >
                  <Icon
                    className={`shrink-0 ${desktopSidebarOpen ? 'w-4 h-4 mt-0.5' : 'w-5 h-5'} ${
                      isActive ? 'text-white' : 'text-[#64748B]'
                    }`}
                  />
                  {desktopSidebarOpen && (
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{item.label}</div>
                      <div
                        className={`text-[11px] truncate mt-0.5 ${
                          isActive ? 'text-white/85' : 'text-[#64748B]'
                        }`}
                      >
                        {item.shortDesc}
                      </div>
                    </div>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Summary (Full Mode Only) & Quick Settings in Sidebar Footer */}
          <div
            className={`border-t border-[#E4ECF7] bg-[#F8FBFF] ${
              desktopSidebarOpen ? 'p-4 space-y-3' : 'p-2.5 flex justify-center'
            }`}
          >
            {desktopSidebarOpen && (
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-xl p-2.5 soft-shadow">
                  <div className="text-[11px] font-medium text-[#6D28D9]">Siswa</div>
                  <div className="font-bold font-mono-tabular text-[#1E293B] mt-0.5">
                    {db.siswa.length}
                  </div>
                </div>
                <div className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-xl p-2.5 soft-shadow">
                  <div className="text-[11px] font-medium text-[#0369A1]">DUDI</div>
                  <div className="font-bold font-mono-tabular text-[#1E293B] mt-0.5">
                    {db.dudi.length}
                  </div>
                </div>
                <div className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-xl p-2.5 soft-shadow">
                  <div className="text-[11px] font-medium text-[#15803D]">Surat</div>
                  <div className="font-bold font-mono-tabular text-[#1E293B] mt-0.5">
                    {db.surat.length}
                  </div>
                </div>
                <div className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-xl p-2.5 soft-shadow">
                  <div className="text-[11px] font-medium text-[#A16207]">Lampiran</div>
                  <div className="font-bold font-mono-tabular text-[#1E293B] mt-0.5">
                    {db.lampiran.length}
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              title={!desktopSidebarOpen ? 'Pengaturan Kop & TTD' : undefined}
              aria-label="Pengaturan Kop & TTD"
              className={
                desktopSidebarOpen
                  ? 'w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#1E293B] bg-[#FFFFFF] hover:bg-[#EEF4FC] border border-[#E2EBF8] rounded-xl transition-colors cursor-pointer'
                  : 'w-11 h-11 inline-flex items-center justify-center text-[#1E293B] bg-[#FFFFFF] hover:bg-[#EEF4FC] border border-[#E2EBF8] rounded-xl transition-colors cursor-pointer'
              }
            >
              <Settings2 className={desktopSidebarOpen ? 'w-3.5 h-3.5 text-[#6C63FF]' : 'w-5 h-5 text-[#6C63FF]'} />
              {desktopSidebarOpen && <span>Pengaturan Kop &amp; TTD</span>}
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile & Tablet Drawer */}
      <div
        aria-hidden={!mobileMenuOpen}
        className={`no-print fixed inset-0 z-40 lg:hidden flex transition-opacity duration-300 ${
          mobileMenuOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div
          className="fixed inset-0 bg-[#1E293B]/35 backdrop-blur-[2px]"
          onClick={() => setMobileMenuOpen(false)}
        />
        <div
          className={`relative z-10 w-72 bg-[#FFFFFF] h-full flex flex-col border-r border-[#E4ECF7] transform transition-transform duration-300 ease-in-out ${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="px-4 py-4 border-b border-[#E4ECF7] flex items-center justify-between gap-2 bg-[#F8FBFF]">
            <div className="min-w-0">
              <div className="text-sm font-bold text-[#1E293B] truncate">Administrasi Surat PKL</div>
              <div className="text-xs text-[#64748B] truncate">SMK Negeri 3 Kota Madiun</div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              title="Sembunyikan Menu (Ctrl+B)"
              aria-label="Sembunyikan Menu"
              className="p-1.5 text-[#64748B] hover:text-[#1E293B] hover:bg-[#EEF4FC] rounded-xl transition-colors cursor-pointer shrink-0"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          </div>
          <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto" aria-label="Navigasi Mobile">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-start gap-3 px-3 py-2.5 rounded-xl text-left transition-all cursor-pointer ${
                    isActive
                      ? 'bg-gradient-to-r from-[#6C63FF] to-[#7B74FF] text-white soft-cta-shadow'
                      : 'text-[#1E293B] hover:bg-[#EEF4FC]'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      isActive ? 'text-white' : 'text-[#64748B]'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{item.label}</div>
                    <div
                      className={`text-[11px] truncate mt-0.5 ${
                        isActive ? 'text-white/85' : 'text-[#64748B]'
                      }`}
                    >
                      {item.shortDesc}
                    </div>
                  </div>
                </button>
              );
            })}
          </nav>
          <div className="p-4 border-t border-[#E4ECF7] space-y-3 bg-[#F8FBFF]">
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-xl p-2">
                <div className="text-[11px] font-medium text-[#6D28D9]">Siswa</div>
                <div className="font-bold font-mono-tabular text-[#1E293B] mt-0.5">
                  {db.siswa.length}
                </div>
              </div>
              <div className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-xl p-2">
                <div className="text-[11px] font-medium text-[#0369A1]">DUDI</div>
                <div className="font-bold font-mono-tabular text-[#1E293B] mt-0.5">
                  {db.dudi.length}
                </div>
              </div>
              <div className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-xl p-2">
                <div className="text-[11px] font-medium text-[#15803D]">Surat</div>
                <div className="font-bold font-mono-tabular text-[#1E293B] mt-0.5">
                  {db.surat.length}
                </div>
              </div>
              <div className="bg-[#FFFFFF] border border-[#E2EBF8] rounded-xl p-2">
                <div className="text-[11px] font-medium text-[#A16207]">Lampiran</div>
                <div className="font-bold font-mono-tabular text-[#1E293B] mt-0.5">
                  {db.lampiran.length}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setSettingsOpen(true);
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#1E293B] bg-[#FFFFFF] hover:bg-[#EEF4FC] border border-[#E2EBF8] rounded-xl transition-colors cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5 text-[#6C63FF]" />
              Pengaturan Kop &amp; TTD
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="app-main-col flex-1 min-w-0 flex flex-col transition-all duration-300">
        {/* Top Workspace Header */}
        <header className="no-print bg-[#FFFFFF]/95 backdrop-blur-md border-b border-[#E4ECF7] px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 sticky top-0 z-20">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              title="Tampilkan Menu (Ctrl+B)"
              aria-label="Tampilkan Menu"
              className="lg:hidden inline-flex items-center justify-center w-8 h-8 text-[#1E293B] bg-[#F8FBFF] hover:bg-[#EEF4FC] border border-[#E2EBF8] rounded-xl transition-colors cursor-pointer shrink-0"
            >
              <Menu className="w-3.5 h-3.5" />
            </button>
            <div className="min-w-0 flex-1 space-y-0.5">
              <h1 className="text-sm font-bold text-[#1E293B] leading-tight">
                {currentNav.label}
              </h1>
              <div className="text-[11px] text-[#64748B] flex flex-wrap items-center gap-x-1.5 gap-y-0.5 leading-tight">
                <span className="whitespace-nowrap">SMKN 3 Kota Madiun</span>
                <span aria-hidden="true" className="text-[#CBD5E1]">
                  ·
                </span>
                <span className="whitespace-nowrap">PKL {db.settings.tahunPkl}</span>
                <span aria-hidden="true" className="text-[#CBD5E1]">
                  ·
                </span>
                <span
                  className="inline-flex items-center gap-1.5 whitespace-nowrap"
                  title={
                    cloudUser
                      ? `${
                          cloudSyncState === 'syncing'
                            ? 'Menyinkronkan'
                            : cloudSyncState === 'error'
                              ? 'Gangguan Sync'
                              : 'Realtime Aktif'
                        } (${cloudUser.email || cloudUser.displayName || 'Google'})`
                      : 'Penyimpanan Lokal Otomatis'
                  }
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      cloudUser
                        ? cloudSyncState === 'syncing'
                          ? 'bg-[#6C63FF] animate-pulse'
                          : cloudSyncState === 'error'
                            ? 'bg-[#E11D48]'
                            : 'bg-emerald-500 animate-pulse'
                        : 'bg-[#94A3B8]'
                    }`}
                    aria-hidden="true"
                  />
                  <span
                    className={
                      cloudUser && cloudSyncState === 'synced'
                        ? 'font-medium text-[#15803D]'
                        : cloudUser && cloudSyncState === 'error'
                          ? 'font-medium text-[#BE185D]'
                          : 'font-medium text-[#475569]'
                    }
                  >
                    {cloudUser
                      ? cloudSyncState === 'syncing'
                        ? 'Menyinkronkan...'
                        : cloudSyncState === 'error'
                          ? 'Gangguan Sync'
                          : 'Realtime Aktif'
                      : 'Lokal Otomatis'}
                  </span>
                </span>
                {db.lastEditInfo && formatCompactWibTime(db.lastEditInfo.updatedAt) && (
                  <span
                    className="inline-flex items-center gap-1 text-[#475569] font-medium font-mono-tabular whitespace-nowrap shrink-0"
                    title={`Edit terakhir oleh ${db.lastEditInfo.updatedBy} pada ${new Date(
                      db.lastEditInfo.updatedAt
                    ).toLocaleString('id-ID')}`}
                  >
                    <span aria-hidden="true" className="text-[#CBD5E1]">
                      •
                    </span>
                    <span>Edit: {formatCompactWibTime(db.lastEditInfo.updatedAt)}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleInPlaceRefresh}
              disabled={isRefreshing}
              title="Muat ulang data terbaru dari Cloud Firestore & cek pembaruan tanpa mengubah halaman atau filter aktif"
              aria-label="Refresh data terbaru"
              className="inline-flex items-center gap-1.5 h-8 px-2.5 text-[11px] font-medium text-[#1E293B] bg-[#FFFFFF] hover:bg-[#F4F8FE] border border-[#E2EBF8] rounded-xl transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#6C63FF] shrink-0 ${
                  isRefreshing ? 'animate-spin' : ''
                }`}
              />
              <span>Refresh</span>
            </button>

            {cloudUser ? (
              <div ref={googleMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setGoogleMenuOpen((prev) => !prev)}
                  aria-expanded={googleMenuOpen}
                  aria-haspopup="menu"
                  title={`Akun Google aktif: ${cloudUser.email || cloudUser.displayName || 'Terhubung'}`}
                  className={`inline-flex items-center gap-1.5 h-8 px-2 border rounded-xl transition-colors cursor-pointer ${
                    cloudSyncState === 'syncing'
                      ? 'bg-[#EDE9FE] text-[#6D28D9] border-[#DDD6FE]'
                      : cloudSyncState === 'error'
                        ? 'bg-[#FCE7F3] text-[#BE185D] border-[#FBCFE8]'
                        : 'bg-[#DCFCE7]/85 text-[#15803D] border-[#BBF7D0] hover:bg-[#DCFCE7]'
                  }`}
                >
                  {cloudSyncState === 'syncing' ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#6C63FF] shrink-0" />
                  ) : (
                    <GoogleGIcon className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="flex flex-col items-start justify-center text-left min-w-0 leading-[1.1]">
                    <span className="text-[11px] font-bold flex items-center gap-1 whitespace-nowrap">
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          cloudSyncState === 'syncing'
                            ? 'bg-[#6C63FF] animate-pulse'
                            : cloudSyncState === 'error'
                              ? 'bg-[#BE185D]'
                              : 'bg-[#15803D]'
                        }`}
                        aria-hidden="true"
                      />
                      <span>
                        {cloudSyncState === 'syncing'
                          ? 'Menyinkronkan...'
                          : cloudSyncState === 'error'
                            ? 'Gangguan Sync'
                            : 'Akun Google'}
                      </span>
                    </span>
                    {cloudUser.email && (
                      <span className="text-[9.5px] font-normal opacity-80 max-w-[115px] truncate">
                        {cloudUser.email}
                      </span>
                    )}
                  </span>
                  <ChevronDown
                    className={`w-3 h-3 opacity-70 shrink-0 transition-transform ${
                      googleMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {googleMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-1.5 w-72 bg-[#FFFFFF] border border-[#E2EBF8] rounded-2xl soft-shadow py-2 z-50"
                  >
                    <div className="px-3.5 py-2 border-b border-[#E4ECF7]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                          Akun Google Aktif
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-lg border ${
                            cloudSyncState === 'syncing'
                              ? 'bg-[#EDE9FE] text-[#6D28D9] border-[#DDD6FE]'
                              : cloudSyncState === 'error'
                                ? 'bg-[#FCE7F3] text-[#BE185D] border-[#FBCFE8]'
                                : 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              cloudSyncState === 'syncing'
                                ? 'bg-[#6C63FF] animate-pulse'
                                : cloudSyncState === 'error'
                                  ? 'bg-[#BE185D]'
                                  : 'bg-[#15803D]'
                            }`}
                          />
                          {cloudSyncState === 'syncing'
                            ? 'Menyinkronkan...'
                            : cloudSyncState === 'error'
                              ? 'Gangguan Sync'
                              : 'Realtime Aktif'}
                        </span>
                      </div>
                      <div className="mt-1 text-xs font-semibold text-[#1E293B] truncate">
                        {cloudUser.displayName || 'Pengguna Google'}
                      </div>
                      <div className="text-[11px] text-[#64748B] truncate">{cloudUser.email}</div>
                      {lastSyncedAt && (
                        <div className="text-[10px] text-[#64748B] mt-0.5">
                          Sinkron terakhir: {new Date(lastSyncedAt).toLocaleTimeString('id-ID')}
                        </div>
                      )}
                    </div>

                    <div className="py-1">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setGoogleMenuOpen(false);
                          handleSignInGoogle();
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs text-[#1E293B] hover:bg-[#F4F8FE] flex items-center gap-2.5 cursor-pointer transition-colors"
                      >
                        <GoogleGIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>Ganti Akun Google</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        disabled={cloudSyncState === 'syncing'}
                        onClick={() => {
                          setGoogleMenuOpen(false);
                          handleSyncNow();
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs text-[#1E293B] hover:bg-[#F4F8FE] flex items-center gap-2.5 cursor-pointer disabled:opacity-50 transition-colors"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 text-[#6C63FF] shrink-0 ${
                            cloudSyncState === 'syncing' ? 'animate-spin' : ''
                          }`}
                        />
                        <span>Sinkronkan Data Sekarang</span>
                      </button>

                      <div className="my-1 border-t border-[#E4ECF7]" />

                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleSignOutGoogle}
                        className="w-full px-3.5 py-2 text-left text-xs text-[#BE185D] hover:bg-[#FCE7F3]/70 flex items-center gap-2.5 cursor-pointer transition-colors"
                      >
                        <LogOut className="w-3.5 h-3.5 shrink-0" />
                        <span>Keluar dari Akun Google</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={handleSignInGoogle}
                title="Login Akun Google untuk sinkronisasi online antar perangkat"
                className="inline-flex items-center gap-1.5 h-8 px-2.5 text-[11px] font-medium text-[#1E293B] bg-[#FFFFFF] hover:bg-[#F4F8FE] border border-[#E2EBF8] rounded-xl transition-colors whitespace-nowrap cursor-pointer shadow-xs"
              >
                <GoogleGIcon className="w-3.5 h-3.5 shrink-0" />
                <span>Login Akun Google</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                exportDatabaseToExcel(db);
                notify('Backup Master Excel (.xlsx) berhasil diunduh.', 'success');
              }}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 text-[11px] font-medium text-[#1E293B] bg-[#FFFFFF] hover:bg-[#F4F8FE] border border-[#E2EBF8] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#6C63FF] shrink-0" />
              <span className="hidden sm:inline">Backup Excel</span>
            </button>
            {activeTab !== 'master' ? (
              <button
                type="button"
                onClick={() => setActiveTab('master')}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 text-[11px] font-semibold text-white bg-gradient-to-r from-[#6C63FF] to-[#7B74FF] hover:from-[#5A52E8] hover:to-[#6C63FF] rounded-xl transition-all whitespace-nowrap cursor-pointer soft-cta-shadow"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                <span>Master Database</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('terpadu')}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 text-[11px] font-semibold text-white bg-gradient-to-r from-[#6C63FF] to-[#7B74FF] hover:from-[#5A52E8] hover:to-[#6C63FF] rounded-xl transition-all whitespace-nowrap cursor-pointer soft-cta-shadow"
              >
                <FilePlus2 className="w-3.5 h-3.5 shrink-0" />
                <span>Buat Surat Terpadu</span>
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main
          className={`app-main-content flex-1 min-w-0 p-4 sm:p-6 w-full mx-auto transition-all duration-300 print:p-0 print:max-w-none ${
            desktopSidebarOpen ? 'max-w-[1600px]' : 'max-w-none'
          }`}
        >
          {activeTab === 'dashboard' && (
            <DashboardTab
              siswaList={db.siswa}
              dudiList={db.dudi}
              suratList={db.surat}
              lampiranList={db.lampiran}
              plotingList={db.ploting}
              changeLogs={db.changeLogs}
              settings={db.settings}
              lastEditInfo={db.lastEditInfo}
              onNavigateTab={(tab) => setActiveTab(tab)}
              onCreateNewSurat={() => {
                setEditingSurat(null);
                setPlotingPrefill(null);
                setActiveTab('terpadu');
              }}
              onOpenDataSurat={() => {
                setArsipSubTab('surat');
                setActiveTab('database_arsip');
              }}
              onEditSurat={(surat) => {
                setPlotingPrefill(null);
                setEditingSurat(surat);
                setActiveTab('terpadu');
                const nomorLabel =
                  surat.nomor_surat_penarikan ||
                  surat.nomor_surat_pengantar ||
                  surat.nomor_surat_permohonan ||
                  surat.dudi;
                notify(`Mode Edit aktif untuk surat ${nomorLabel}.`, 'info');
              }}
              onPreviewPrintSurat={(surat) => {
                setPrintPreviewTarget({ surat, nonce: Date.now() });
                setActiveTab('cetak');
              }}
            />
          )}

          {activeTab === 'terpadu' && (
            <UnifiedInputPreviewTab
              siswaList={db.siswa}
              dudiList={db.dudi}
              cqList={db.cqList}
              programKeahlianList={db.programKeahlianList}
              suratList={db.surat}
              lampiranList={db.lampiran}
              plotingList={db.ploting}
              settings={db.settings}
              defaultPengantarNarasi={db.letterPrefs?.defaultPengantarNarasi || ''}
              editingSurat={editingSurat}
              plotingPrefill={plotingPrefill}
              onSaveBatch={handleSaveBatch}
              onSaveBatchList={handleSaveBatchList}
              onUpdateBatch={handleUpdateBatch}
              onCancelEdit={() => {
                setEditingSurat(null);
                notify('Mode edit dibatalkan.', 'info');
              }}
              onClearPlotingPrefill={() => setPlotingPrefill(null)}
              onOpenSettings={() => setSettingsOpen(true)}
              onGoToPloting={() => setActiveTab('ploting')}
              onUpdateLogoOffset={handleUpdateLogoOffset}
              onSaveDefaultPengantarNarasi={handleSaveDefaultPengantarNarasi}
              onResetDefaultPengantarNarasi={handleResetDefaultPengantarNarasi}
              onNotify={notify}
            />
          )}

          {activeTab === 'ploting' && (
            <PlotingTimetableTab
              siswaList={db.siswa}
              dudiList={db.dudi}
              cqList={db.cqList}
              programKeahlianList={db.programKeahlianList}
              plotingList={db.ploting}
              suratList={db.surat}
              settings={db.settings}
              onSavePlotingList={handleSavePlotingList}
              onAddMasterDudiFromPloting={handleAddMasterDudiFromPloting}
              onRemapPlotingDudiToMaster={handleRemapPlotingDudiToMaster}
              onDeleteStudentCascade={handleDeleteStudentCascade}
              onDeduplicateStudents={handleDeduplicateStudents}
              onCreateLetterFromPloting={handleCreateLetterFromPloting}
              onNotify={notify}
            />
          )}

          {activeTab === 'master' && (
            <MasterDataExcelTab
              db={db}
              onSaveSiswaList={handleSaveSiswaList}
              onSaveDudiList={handleSaveDudiList}
              onSaveCqList={handleSaveCqList}
              onSaveProgramKeahlianList={handleSaveProgramKeahlianList}
              onImportExcelResult={handleImportExcelResult}
              onDeduplicateStudents={handleDeduplicateStudents}
              onResetToSeed={handleResetToSeed}
              onNotify={notify}
            />
          )}

          {activeTab === 'database_arsip' && (
            <div className="space-y-5">
              <div className="flex items-center gap-2 border-b border-[#E2EBF8] overflow-x-auto bg-[#FFFFFF] px-3 pt-2 rounded-t-2xl soft-shadow">
                <button
                  type="button"
                  onClick={() => setArsipSubTab('surat')}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                    arsipSubTab === 'surat'
                      ? 'border-[#6C63FF] text-[#6C63FF]'
                      : 'border-transparent text-[#64748B] hover:text-[#1E293B]'
                  }`}
                >
                  <FileText className="w-4 h-4" />
                  Database Surat ({db.surat.length})
                </button>
                <button
                  type="button"
                  onClick={() => setArsipSubTab('lampiran')}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                    arsipSubTab === 'lampiran'
                      ? 'border-[#6C63FF] text-[#6C63FF]'
                      : 'border-transparent text-[#64748B] hover:text-[#1E293B]'
                  }`}
                >
                  <Users className="w-4 h-4" />
                  Database Lampiran ({db.lampiran.length})
                </button>
                <button
                  type="button"
                  onClick={() => setArsipSubTab('log')}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                    arsipSubTab === 'log'
                      ? 'border-[#6C63FF] text-[#6C63FF]'
                      : 'border-transparent text-[#64748B] hover:text-[#1E293B]'
                  }`}
                >
                  <History className="w-4 h-4" />
                  Log Riwayat Perubahan ({db.changeLogs.length})
                </button>
              </div>

              {arsipSubTab === 'surat' && (
                <DatabaseSuratTab
                  suratList={db.surat}
                  dudiList={db.dudi}
                  cqList={db.cqList}
                  programKeahlianList={db.programKeahlianList}
                  plotingList={db.ploting}
                  lampiranList={db.lampiran}
                  tempatSurat={db.settings.tempatSurat}
                  namaSekolah={db.settings.namaSekolah}
                  tahunPkl={db.settings.tahunPkl}
                  onAdd={handleAddSurat}
                  onUpdate={handleUpdateSurat}
                  onSaveAll={handleSaveAllSurat}
                  onDeleteArchives={(ids) => handleDeleteSuratArchives(ids, 'Database Surat')}
                  onOpenInUnifiedForm={(surat) => {
                    setPlotingPrefill(null);
                    setEditingSurat(surat);
                    setActiveTab('terpadu');
                    notify(
                      `Membuka surat #${surat.no} (${surat.dudi} - ${surat.gel_pkl}) di Formulir Input Terpadu.`,
                      'info'
                    );
                  }}
                  onPreviewPrintSurat={(surat) => {
                    setPrintPreviewTarget({ surat, nonce: Date.now() });
                    setActiveTab('cetak');
                  }}
                  onNotify={notify}
                />
              )}

              {arsipSubTab === 'lampiran' && (
                <DatabaseLampiranTab
                  lampiranList={db.lampiran}
                  siswaList={db.siswa}
                  dudiList={db.dudi}
                  suratList={db.surat}
                  programKeahlianList={db.programKeahlianList}
                  plotingList={db.ploting}
                  onAdd={handleAddLampiran}
                  onUpdate={handleUpdateLampiran}
                  onSaveAll={handleSaveAllLampiran}
                  onNotify={notify}
                />
              )}

              {arsipSubTab === 'log' && (
                <ChangeLogTab
                  logs={db.changeLogs}
                  onClearLogs={handleClearChangeLogs}
                  onNotify={notify}
                />
              )}
            </div>
          )}

          {activeTab === 'cetak' && (
            <PrintPreviewTab
              suratList={db.surat}
              lampiranList={db.lampiran}
              settings={db.settings}
              initialFocusedTarget={printPreviewTarget}
              onOpenSettings={() => setSettingsOpen(true)}
              onUpdateLogoOffset={handleUpdateLogoOffset}
              onEditSurat={(surat) => {
                setPlotingPrefill(null);
                setEditingSurat(surat);
                setActiveTab('terpadu');
                const st = inferSuratStage(surat);
                const nomor =
                  st === 'penarikan'
                    ? surat.nomor_surat_penarikan || '-'
                    : st === 'permohonan'
                      ? surat.nomor_surat_permohonan || surat.nomor_surat_pengantar || '-'
                      : surat.nomor_surat_pengantar || surat.nomor_surat_permohonan || '-';
                notify(
                  `Membuka arsip surat ${nomor} (${surat.dudi}) untuk diedit di Input Terpadu & Preview.`,
                  'info'
                );
              }}
              onDeleteArchives={(ids) => handleDeleteSuratArchives(ids, 'Cetak Arsip DUDI')}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Settings Modal */}
      <SettingsModal
        isOpen={settingsOpen}
        settings={db.settings}
        cloudUser={cloudUser}
        cloudSyncState={cloudSyncState}
        lastSyncedAt={lastSyncedAt}
        lastEditInfo={db.lastEditInfo}
        onSignInGoogle={handleSignInGoogle}
        onSignOutGoogle={handleSignOutGoogle}
        onSyncNow={handleSyncNow}
        onForcePushLocalToCloud={handleForcePushLocalToCloud}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveSettings}
      />

      {/* Non-blocking Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`no-print fixed bottom-5 right-5 z-50 max-w-md flex items-start gap-2.5 px-4 py-3 rounded-2xl soft-shadow border text-xs font-medium ${
            toast.type === 'success'
              ? 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]'
              : toast.type === 'error'
                ? 'bg-[#FCE7F3] text-[#BE185D] border-[#FBCFE8]'
                : 'bg-[#FFFFFF] text-[#1E293B] border-[#E2EBF8]'
          }`}
        >
          {toast.type === 'success' && (
            <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
          )}
          {toast.type === 'error' && (
            <AlertCircle className="w-4 h-4 text-[#BE185D] shrink-0 mt-0.5" />
          )}
          {toast.type === 'info' && (
            <Info className="w-4 h-4 text-[#6C63FF] shrink-0 mt-0.5" />
          )}
          <span className="flex-1 leading-relaxed">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-[#64748B] hover:text-[#1E293B] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {/* Blocking App Update Modal (GitHub / Netlify / Firebase) */}
      <BlockingUpdateModal updateInfo={appUpdateInfo} />
    </div>
  );
}
