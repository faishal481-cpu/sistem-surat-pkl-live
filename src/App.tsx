import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  AlertCircle,
  CalendarRange,
  CheckCircle2,
  Cloud,
  CloudOff,
  Database,
  Download,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  History,
  Info,
  LogIn,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Printer,
  RefreshCw,
  Settings2,
  Users,
  X,
} from 'lucide-react';
import { ChangeLogTab } from './components/ChangeLogTab';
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
  CloudSyncPatch,
  CloudSyncState,
  pushAllLocalToCloud,
  pushSliceToCloud,
  reconcileCloudOnConnect,
  signInWithGoogle,
  signOutGoogle,
  subscribeCloudWorkspace,
} from './utils/cloudSync';
import { exportDatabaseToExcel, ImportedExcelResult } from './utils/excel';
import {
  getLampiranForSuratRow,
  normalizeIndoDateKey,
  normalizeText,
  renumberSequential,
} from './utils/formatters';
import {
  deriveInitialPlotingFromDatabase,
  syncPlotingFromSuratBatch,
} from './utils/plotingSync';
import { loadDatabase, resetDatabaseToSeed, saveDatabase } from './utils/storage';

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
};

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  shortDesc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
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

export default function App() {
  const [db, setDb] = useState<AppDatabase>(() => getSeedDatabase());
  const [isLoaded, setIsLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('terpadu');
  const [arsipSubTab, setArsipSubTab] = useState<'surat' | 'lampiran' | 'log'>('surat');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editingSurat, setEditingSurat] = useState<SuratRecord | null>(null);
  const [plotingPrefill, setPlotingPrefill] = useState<PlotingDraftPrefill | null>(null);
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

  // Cloud Sync State
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [cloudSyncState, setCloudSyncState] = useState<CloudSyncState>('offline');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);

  const dbRef = useRef<AppDatabase>(db);
  dbRef.current = db;
  const cloudUserRef = useRef<User | null>(null);
  cloudUserRef.current = cloudUser;
  const logoPushTimerRef = useRef<number | null>(null);
  const lastRemoteToastAtRef = useRef<number>(0);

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

        const merged: AppDatabase = {
          ...prev,
          ...(cloudPatch.datasets || {}),
          settings: nextSettings,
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
      Promise.all(
        slices.map((slice) =>
          pushSliceToCloud({
            user,
            slice,
            dbState: nextDb,
            timestamp,
          })
        )
      )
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
      notify(`Masuk ke Cloud Sync sebagai ${user.email || user.displayName}.`, 'success');
    } catch (err) {
      notify(
        err instanceof Error ? `Login Google dibatalkan/gagal: ${err.message}` : 'Login Google gagal.',
        'error'
      );
    }
  };

  const handleSignOutGoogle = async () => {
    try {
      await signOutGoogle();
      setCloudSyncState('offline');
      notify('Keluar dari Cloud Sync. Penyimpanan tetap berjalan lokal.', 'info');
    } catch {
      notify('Gagal keluar dari akun Google.', 'error');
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
      });
      setCloudSyncState('synced');
      setLastSyncedAt(Date.now());
      notify('Sinkronisasi Cloud Firestore selesai (versi terbaru diterapkan).', 'success');
    } catch {
      setCloudSyncState('error');
      notify('Gagal melakukan sinkronisasi dengan Cloud Firestore.', 'error');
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

  // Unified Batch Save (adds SuratRecord + selected LampiranRecord items + syncs to Ploting PKL)
  const handleSaveBatch = (suratRecord: SuratRecord, lampiranRecords: LampiranRecord[]) => {
    const editor = getActiveEditorEmail();
    const nowTs = Date.now();
    const stampedSurat: SuratRecord = { ...suratRecord, updatedBy: editor, updatedAt: nowTs };
    const stampedLampiran: LampiranRecord[] = lampiranRecords.map((l) => ({
      ...l,
      updatedBy: editor,
      updatedAt: nowTs,
    }));
    mutateDb(['surat', 'lampiran', 'ploting', 'changeLogs'], (prev) => {
      const nextSurat = renumberSequential([...prev.surat, stampedSurat]);
      const nextLampiran = renumberSequential([...prev.lampiran, ...stampedLampiran]);
      const nextPloting = syncPlotingFromSuratBatch({
        currentPloting: prev.ploting,
        suratRecord: stampedSurat,
        lampiranRecords: stampedLampiran,
        siswaList: prev.siswa,
        dudiList: prev.dudi,
      }).map((p) => (p.surat_id === stampedSurat.id ? { ...p, updatedBy: editor, updatedAt: nowTs } : p));
      const studentNames = stampedLampiran.map((l) => l.nama_siswa).slice(0, 4).join(', ');
      const extraCount = stampedLampiran.length > 4 ? ` (+${stampedLampiran.length - 4} lainnya)` : '';
      const entry = createChangeLogEntry({
        entity: 'batch',
        action: 'CREATE',
        source: 'Input Terpadu',
        updatedBy: editor,
        summary: `Membuat Surat #${nextSurat.length} & ${stampedLampiran.length} peserta untuk ${stampedSurat.dudi} (${stampedSurat.gel_pkl})`,
        detail: `Nomor: ${stampedSurat.nomor_surat_pengantar || stampedSurat.nomor_surat_permohonan} · Jadwal: ${stampedSurat.tanggal_awal_pkl} s/d ${stampedSurat.tanggal_akhir_pkl} · Siswa: ${studentNames}${extraCount}`,
      });
      return {
        ...prev,
        surat: nextSurat,
        lampiran: nextLampiran,
        ploting: nextPloting,
        changeLogs: prependChangeLog(prev.changeLogs, entry),
      };
    });
  };

  // Unified Batch Update (updates SuratRecord + replaces ONLY its own stage-linked LampiranRecord items + syncs Ploting PKL)
  const handleUpdateBatch = (
    oldSurat: SuratRecord,
    updatedSurat: SuratRecord,
    newLampiranRecords: LampiranRecord[]
  ) => {
    const editor = getActiveEditorEmail();
    const nowTs = Date.now();
    const stampedSurat: SuratRecord = { ...updatedSurat, updatedBy: editor, updatedAt: nowTs };
    const stampedLampiran: LampiranRecord[] = newLampiranRecords.map((l) => ({
      ...l,
      updatedBy: editor,
      updatedAt: nowTs,
    }));
    mutateDb(['surat', 'lampiran', 'ploting', 'changeLogs'], (prev) => {
      const linkedRows = getLampiranForSuratRow(oldSurat, prev.lampiran);
      const linkedIds = new Set(linkedRows.map((l) => l.id));
      const removedCount = linkedIds.size;
      const remainingLampiran = prev.lampiran.filter((l) => !linkedIds.has(l.id));
      const nextPloting = syncPlotingFromSuratBatch({
        currentPloting: prev.ploting,
        suratRecord: stampedSurat,
        lampiranRecords: stampedLampiran,
        siswaList: prev.siswa,
        dudiList: prev.dudi,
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

  // Database Surat handlers
  const handleAddSurat = (record: SuratRecord) => {
    const editor = getActiveEditorEmail();
    const nowTs = Date.now();
    const stamped: SuratRecord = { ...record, updatedBy: editor, updatedAt: nowTs };
    mutateDb(['surat', 'changeLogs'], (prev) => {
      const nextSurat = renumberSequential([...prev.surat, stamped]);
      const entry = createChangeLogEntry({
        entity: 'surat',
        action: 'CREATE',
        source: 'Database Surat',
        updatedBy: editor,
        summary: `Menambahkan Surat #${nextSurat.length} — ${stamped.dudi} (${stamped.gel_pkl})`,
        detail: `No. Pengantar: ${stamped.nomor_surat_pengantar || '-'} · Program: ${stamped.program_keahlian || '-'} · Jadwal: ${stamped.tanggal_awal_pkl || '-'} s/d ${stamped.tanggal_akhir_pkl || '-'}`,
      });
      return {
        ...prev,
        surat: nextSurat,
        changeLogs: prependChangeLog(prev.changeLogs, entry),
      };
    });
  };

  const handleUpdateSurat = (record: SuratRecord) => {
    const editor = getActiveEditorEmail();
    const nowTs = Date.now();
    const stamped: SuratRecord = { ...record, updatedBy: editor, updatedAt: nowTs };
    mutateDb(['surat', 'changeLogs'], (prev) => {
      const prevRecord = prev.surat.find((s) => s.id === stamped.id);
      const diffText = prevRecord
        ? describeSuratDiff(prevRecord, stamped)
        : `Memperbarui data surat ${stamped.dudi}`;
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
        surat: prev.surat.map((s) => (s.id === stamped.id ? stamped : s)),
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

  // Database Lampiran handlers
  const handleAddLampiran = (record: LampiranRecord) => {
    const editor = getActiveEditorEmail();
    const nowTs = Date.now();
    const stamped: LampiranRecord = { ...record, updatedBy: editor, updatedAt: nowTs };
    mutateDb(['lampiran', 'changeLogs'], (prev) => {
      const nextLampiran = renumberSequential([...prev.lampiran, stamped]);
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
        changeLogs: prependChangeLog(prev.changeLogs, entry),
      };
    });
  };

  const handleUpdateLampiran = (record: LampiranRecord) => {
    const editor = getActiveEditorEmail();
    const nowTs = Date.now();
    const stamped: LampiranRecord = { ...record, updatedBy: editor, updatedAt: nowTs };
    mutateDb(['lampiran', 'changeLogs'], (prev) => {
      const prevRecord = prev.lampiran.find((l) => l.id === stamped.id);
      const diffText = prevRecord
        ? describeLampiranDiff(prevRecord, stamped)
        : `Memperbarui peserta ${stamped.nama_siswa}`;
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
        changeLogs: prependChangeLog(prev.changeLogs, entry),
      };
    });
  };

  const handleSaveAllLampiran = (nextList: LampiranRecord[]) => {
    const editor = getActiveEditorEmail();
    mutateDb(['lampiran', 'changeLogs'], (prev) => {
      const nextIds = new Set(nextList.map((l) => l.id));
      const deletedRows = prev.lampiran.filter((l) => !nextIds.has(l.id));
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
        lampiran: renumberSequential(nextList),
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
            (oldItem.nipd &&
              p.nipd &&
              normalizeText(p.nipd) === normalizeText(oldItem.nipd)) ||
            normalizeText(p.nama_siswa) === normalizeText(oldItem.nama_siswa)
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
        const hit = changedSiswa.find(
          ({ oldItem }) =>
            (oldItem.nipd &&
              l.nipd &&
              normalizeText(l.nipd) === normalizeText(oldItem.nipd)) ||
            normalizeText(l.nama_siswa) === normalizeText(oldItem.nama_siswa)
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
    const stampedList = list.map((d) => ({
      ...d,
      updatedBy: d.updatedBy || editor,
      updatedAt: d.updatedAt || nowTs,
    }));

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

    const touchedSlices: SyncSliceKey[] =
      changedDudis.length > 0 ? ['dudi', 'ploting', 'surat', 'lampiran'] : ['dudi'];

    mutateDb(touchedSlices, (prev) => {
      if (changedDudis.length === 0) {
        return { ...prev, dudi: stampedList };
      }

      const nextPloting = prev.ploting.map((p) => {
        const hit = changedDudis.find(
          ({ oldItem }) => normalizeText(p.dudi) === normalizeText(oldItem.nama_dudi)
        );
        if (!hit) return p;
        return {
          ...p,
          dudi: hit.newItem.nama_dudi,
          kota_dudi: hit.newItem.kota_dudi || p.kota_dudi,
          cq_jabatan:
            !p.cq_jabatan || normalizeText(p.cq_jabatan) === normalizeText(hit.oldItem.cq_jabatan)
              ? hit.newItem.cq_jabatan
              : p.cq_jabatan,
          updatedBy: editor,
          updatedAt: nowTs,
        };
      });

      const nextSurat = prev.surat.map((s) => {
        const hit = changedDudis.find(
          ({ oldItem }) => normalizeText(s.dudi) === normalizeText(oldItem.nama_dudi)
        );
        if (!hit) return s;
        return {
          ...s,
          dudi: hit.newItem.nama_dudi,
          kota_dudi: hit.newItem.kota_dudi || s.kota_dudi,
          cq_jabatan:
            !s.cq_jabatan || normalizeText(s.cq_jabatan) === normalizeText(hit.oldItem.cq_jabatan)
              ? hit.newItem.cq_jabatan
              : s.cq_jabatan,
          updatedBy: editor,
          updatedAt: nowTs,
        };
      });

      const nextLampiran = prev.lampiran.map((l) => {
        const hit = changedDudis.find(
          ({ oldItem }) => normalizeText(l.dudi) === normalizeText(oldItem.nama_dudi)
        );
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
    const touchedSlices: SyncSliceKey[] = [];
    if (result.siswa.length > 0) touchedSlices.push('siswa');
    if (result.dudi.length > 0) touchedSlices.push('dudi');
    if (result.cqList.length > 0) touchedSlices.push('cqList');
    if (result.programKeahlianList.length > 0) touchedSlices.push('programKeahlianList');
    if (result.surat.length > 0) touchedSlices.push('surat');
    if (result.lampiran.length > 0) touchedSlices.push('lampiran');
    if (result.surat.length > 0 || result.lampiran.length > 0) {
      touchedSlices.push('ploting', 'changeLogs');
    }

    mutateDb(touchedSlices, (prev) => {
      const hasSuratOrLampiranImport = result.surat.length > 0 || result.lampiran.length > 0;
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

      if (mode === 'replace') {
        const nextSiswa = result.siswa.length > 0 ? renumberSequential(result.siswa) : prev.siswa;
        const nextDudi = result.dudi.length > 0 ? renumberSequential(result.dudi) : prev.dudi;
        const nextSurat = result.surat.length > 0 ? renumberSequential(result.surat) : prev.surat;
        const nextLampiran =
          result.lampiran.length > 0 ? renumberSequential(result.lampiran) : prev.lampiran;
        const nextPloting = hasSuratOrLampiranImport
          ? deriveInitialPlotingFromDatabase({
              siswaList: nextSiswa,
              dudiList: nextDudi,
              suratList: nextSurat,
              lampiranList: nextLampiran,
            })
          : prev.ploting;

        return {
          ...prev,
          siswa: nextSiswa,
          dudi: nextDudi,
          cqList: result.cqList.length > 0 ? renumberSequential(result.cqList) : prev.cqList,
          programKeahlianList:
            result.programKeahlianList.length > 0
              ? renumberSequential(result.programKeahlianList)
              : prev.programKeahlianList,
          surat: nextSurat,
          lampiran: nextLampiran,
          ploting: nextPloting,
          changeLogs: importLog ? prependChangeLog(prev.changeLogs, importLog) : prev.changeLogs,
        };
      }

      const existingNipds = new Set(prev.siswa.map((s) => normalizeText(s.nipd || s.nama_siswa)));
      const mergedSiswa = renumberSequential([
        ...prev.siswa,
        ...result.siswa.filter((s) => !existingNipds.has(normalizeText(s.nipd || s.nama_siswa))),
      ]);

      const existingDudis = new Set(prev.dudi.map((d) => normalizeText(d.nama_dudi)));
      const mergedDudi = renumberSequential([
        ...prev.dudi,
        ...result.dudi.filter((d) => !existingDudis.has(normalizeText(d.nama_dudi))),
      ]);

      const existingCqs = new Set(prev.cqList.map((c) => normalizeText(c.cq_jabatan)));
      const mergedCqs = renumberSequential([
        ...prev.cqList,
        ...result.cqList.filter((c) => !existingCqs.has(normalizeText(c.cq_jabatan))),
      ]);

      const existingPks = new Set(
        prev.programKeahlianList.map((p) => normalizeText(p.program_keahlian))
      );
      const mergedPks = renumberSequential([
        ...prev.programKeahlianList,
        ...result.programKeahlianList.filter(
          (p) => !existingPks.has(normalizeText(p.program_keahlian))
        ),
      ]);

      let mergedPloting = prev.ploting;
      if (hasSuratOrLampiranImport) {
        const importedPloting = deriveInitialPlotingFromDatabase({
          siswaList: mergedSiswa,
          dudiList: mergedDudi,
          suratList: result.surat,
          lampiranList: result.lampiran,
        });
        const existingPlotKeys = new Set(
          prev.ploting.map(
            (p) =>
              `${normalizeText(p.nipd) || normalizeText(p.nama_siswa)}|${normalizeText(
                p.dudi
              )}|${normalizeIndoDateKey(p.tanggal_awal_pkl)}|${normalizeIndoDateKey(
                p.tanggal_akhir_pkl
              )}`
          )
        );
        mergedPloting = renumberSequential([
          ...prev.ploting,
          ...importedPloting.filter((p) => {
            const k = `${normalizeText(p.nipd) || normalizeText(p.nama_siswa)}|${normalizeText(
              p.dudi
            )}|${normalizeIndoDateKey(p.tanggal_awal_pkl)}|${normalizeIndoDateKey(
              p.tanggal_akhir_pkl
            )}`;
            return !existingPlotKeys.has(k);
          }),
        ]);
      }

      return {
        ...prev,
        siswa: mergedSiswa,
        dudi: mergedDudi,
        cqList: mergedCqs,
        programKeahlianList: mergedPks,
        surat: renumberSequential([...prev.surat, ...result.surat]),
        lampiran: renumberSequential([...prev.lampiran, ...result.lampiran]),
        ploting: mergedPloting,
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
    const stampedList = nextList.map((p) => ({
      ...p,
      updatedBy: p.updatedBy || editor,
      updatedAt: p.updatedAt || nowTs,
    }));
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

    mutateDb(['dudi', 'ploting', 'changeLogs'], (prev) => {
      const alreadyExists = prev.dudi.some(
        (d) => normalizeText(d.nama_dudi) === normalizeText(cleanName)
      );
      if (alreadyExists) return prev;

      const nextNo = prev.dudi.length + 1;
      const newDudi: Dudi = {
        id: `dudi_${nowTs}_${Math.random().toString(36).slice(2, 7)}`,
        no: nextNo,
        id_dudi: `DUDI-${String(nextNo).padStart(3, '0')}`,
        nama_dudi: cleanName,
        kota_dudi: payload.kota_dudi.trim().toUpperCase(),
        cq_jabatan: payload.cq_jabatan.trim() || 'HRD Manager',
        updatedBy: editor,
        updatedAt: nowTs,
      };
      const nextDudiList = renumberSequential([...prev.dudi, newDudi]);
      const nextPloting = prev.ploting.map((p) =>
        normalizeText(p.dudi) === normalizeText(cleanName)
          ? {
              ...p,
              dudi: newDudi.nama_dudi,
              kota_dudi: p.kota_dudi || newDudi.kota_dudi,
              cq_jabatan: p.cq_jabatan || newDudi.cq_jabatan,
              updatedBy: editor,
              updatedAt: nowTs,
            }
          : p
      );
      const entry = createChangeLogEntry({
        entity: 'ploting',
        action: 'CREATE',
        source: 'Ploting & Timetable PKL',
        updatedBy: editor,
        summary: `Menambahkan DUDI "${newDudi.nama_dudi}" ke Master Database DUDI`,
        detail: `Kota: ${newDudi.kota_dudi || '-'} · CQ Default: ${newDudi.cq_jabatan}`,
      });
      return {
        ...prev,
        dudi: nextDudiList,
        ploting: nextPloting,
        changeLogs: prependChangeLog(prev.changeLogs, entry),
      };
    });
    notify(`DUDI "${cleanName}" berhasil ditambahkan ke Master Database DUDI.`, 'success');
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
      ],
      nextDb,
      ts
    );
  };

  const handleSaveSettings = (nextSettings: SchoolSettings) => {
    mutateDb(['settings', 'assets'], (prev) => ({ ...prev, settings: nextSettings }));
    notify('Pengaturan Kop Surat & Kepala Sekolah disimpan.', 'success');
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
    <div className="app-shell min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Collapsible Sidebar (Full <-> Mini Icon-Only Rail) */}
      <aside
        className={`no-print hidden lg:flex lg:flex-col shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen overflow-hidden transition-all duration-300 ease-in-out ${
          desktopSidebarOpen ? 'w-64' : 'w-[72px]'
        }`}
      >
        <div className="h-full flex flex-col">
          {/* Sidebar Header */}
          <div
            className={`border-b border-slate-200 flex items-center ${
              desktopSidebarOpen ? 'px-4 py-4 justify-between gap-2' : 'px-2 py-4 justify-center'
            }`}
          >
            {desktopSidebarOpen && (
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 leading-snug">
                  Administrasi Surat PKL
                </div>
                <div className="text-xs text-slate-500 mt-1">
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
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer shrink-0"
            >
              {desktopSidebarOpen ? (
                <PanelLeftClose className="w-4 h-4" />
              ) : (
                <PanelLeftOpen className="w-4 h-4 text-blue-700" />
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
                  className={`flex items-center rounded-md transition-colors cursor-pointer ${
                    desktopSidebarOpen
                      ? 'w-full items-start gap-3 px-3 py-2.5 text-left'
                      : 'w-11 h-11 justify-center'
                  } ${
                    isActive
                      ? 'bg-blue-50 text-blue-800 ring-1 ring-blue-200/80'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon
                    className={`shrink-0 ${desktopSidebarOpen ? 'w-4 h-4 mt-0.5' : 'w-5 h-5'} ${
                      isActive ? 'text-blue-700' : 'text-slate-500'
                    }`}
                  />
                  {desktopSidebarOpen && (
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{item.label}</div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">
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
            className={`border-t border-slate-200 bg-slate-50/60 ${
              desktopSidebarOpen ? 'p-4 space-y-3' : 'p-2.5 flex justify-center'
            }`}
          >
            {desktopSidebarOpen && (
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-white border border-slate-200 rounded p-2">
                  <div className="text-[11px] text-slate-500">Siswa</div>
                  <div className="font-semibold font-mono-tabular text-slate-900 mt-0.5">
                    {db.siswa.length}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded p-2">
                  <div className="text-[11px] text-slate-500">DUDI</div>
                  <div className="font-semibold font-mono-tabular text-slate-900 mt-0.5">
                    {db.dudi.length}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded p-2">
                  <div className="text-[11px] text-slate-500">Surat</div>
                  <div className="font-semibold font-mono-tabular text-slate-900 mt-0.5">
                    {db.surat.length}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded p-2">
                  <div className="text-[11px] text-slate-500">Lampiran</div>
                  <div className="font-semibold font-mono-tabular text-slate-900 mt-0.5">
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
                  ? 'w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md transition-colors cursor-pointer'
                  : 'w-11 h-11 inline-flex items-center justify-center text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md transition-colors cursor-pointer'
              }
            >
              <Settings2 className={desktopSidebarOpen ? 'w-3.5 h-3.5' : 'w-5 h-5'} />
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
          className="fixed inset-0 bg-slate-900/40"
          onClick={() => setMobileMenuOpen(false)}
        />
        <div
          className={`relative z-10 w-72 bg-white h-full flex flex-col border-r border-slate-200 transform transition-transform duration-300 ease-in-out ${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="px-4 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 truncate">Administrasi Surat PKL</div>
              <div className="text-xs text-slate-500 truncate">SMK Negeri 3 Kota Madiun</div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              title="Sembunyikan Menu (Ctrl+B)"
              aria-label="Sembunyikan Menu"
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer shrink-0"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          </div>
          <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Navigasi Mobile">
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
                  className={`w-full flex items-start gap-3 px-3 py-2.5 rounded-md text-left transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-blue-50 text-blue-800'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      isActive ? 'text-blue-700' : 'text-slate-500'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{item.label}</div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">
                      {item.shortDesc}
                    </div>
                  </div>
                </button>
              );
            })}
          </nav>
          <div className="p-4 border-t border-slate-200 space-y-3 bg-slate-50/60">
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="bg-white border border-slate-200 rounded p-2">
                <div className="text-[11px] text-slate-500">Siswa</div>
                <div className="font-semibold font-mono-tabular text-slate-900 mt-0.5">
                  {db.siswa.length}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded p-2">
                <div className="text-[11px] text-slate-500">DUDI</div>
                <div className="font-semibold font-mono-tabular text-slate-900 mt-0.5">
                  {db.dudi.length}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded p-2">
                <div className="text-[11px] text-slate-500">Surat</div>
                <div className="font-semibold font-mono-tabular text-slate-900 mt-0.5">
                  {db.surat.length}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded p-2">
                <div className="text-[11px] text-slate-500">Lampiran</div>
                <div className="font-semibold font-mono-tabular text-slate-900 mt-0.5">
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
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md transition-colors cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" />
              Pengaturan Kop &amp; TTD
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="app-main-col flex-1 min-w-0 flex flex-col transition-all duration-300">
        {/* Top Workspace Header */}
        <header className="no-print bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              title="Tampilkan Menu (Ctrl+B)"
              aria-label="Tampilkan Menu"
              className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-2 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                {currentNav.label}
              </h1>
              <div className="text-xs text-slate-500 flex items-center gap-2 truncate">
                <span>SMKN 3 Kota Madiun</span>
                <span aria-hidden="true">·</span>
                <span>Tahun PKL {db.settings.tahunPkl}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5 truncate">
                  {cloudUser && cloudSyncState === 'synced' && (
                    <span
                      className="w-2 h-2 rounded-full bg-emerald-500 shrink-0 animate-pulse"
                      aria-hidden="true"
                    />
                  )}
                  {cloudUser
                    ? cloudSyncState === 'syncing'
                      ? 'Menyinkronkan Cloud...'
                      : cloudSyncState === 'error'
                        ? 'Gangguan Sync (Lokal Aktif)'
                        : `Live Sync Aktif (${cloudUser.email})`
                    : 'Penyimpanan Lokal Otomatis'}
                </span>
                {db.lastEditInfo && (
                  <>
                    <span className="hidden xl:inline" aria-hidden="true">
                      ·
                    </span>
                    <span className="hidden xl:inline text-slate-500 truncate">
                      Edit terakhir: {db.lastEditInfo.updatedBy} (
                      {new Date(db.lastEditInfo.updatedAt).toLocaleTimeString('id-ID')})
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {cloudUser ? (
              <button
                type="button"
                onClick={handleSyncNow}
                title={`Sinkronkan dengan Cloud (${cloudUser.email})`}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  cloudSyncState === 'syncing'
                    ? 'bg-blue-50 text-blue-800 border-blue-200'
                    : cloudSyncState === 'error'
                      ? 'bg-red-50 text-red-800 border-red-200'
                      : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                }`}
              >
                {cloudSyncState === 'syncing' ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Cloud className="w-3.5 h-3.5" />
                )}
                <span className="hidden md:inline">
                  {cloudSyncState === 'syncing' ? 'Sync...' : 'Cloud Sync'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignInGoogle}
                title="Masuk Google untuk sinkronisasi online antar perangkat"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                <CloudOff className="w-3.5 h-3.5 text-slate-500 hidden sm:inline" />
                <LogIn className="w-3.5 h-3.5 sm:hidden" />
                <span className="hidden sm:inline">Login Cloud Sync</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                exportDatabaseToExcel(db);
                notify('Backup Master Excel (.xlsx) berhasil diunduh.', 'success');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Backup Excel</span>
            </button>
            {activeTab !== 'master' ? (
              <button
                type="button"
                onClick={() => setActiveTab('master')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Master Database
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('terpadu')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                Buat Surat Terpadu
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
          {activeTab === 'terpadu' && (
            <UnifiedInputPreviewTab
              siswaList={db.siswa}
              dudiList={db.dudi}
              cqList={db.cqList}
              programKeahlianList={db.programKeahlianList}
              suratList={db.surat}
              lampiranList={db.lampiran}
              settings={db.settings}
              editingSurat={editingSurat}
              plotingPrefill={plotingPrefill}
              onSaveBatch={handleSaveBatch}
              onUpdateBatch={handleUpdateBatch}
              onCancelEdit={() => {
                setEditingSurat(null);
                notify('Mode edit dibatalkan.', 'info');
              }}
              onClearPlotingPrefill={() => setPlotingPrefill(null)}
              onOpenSettings={() => setSettingsOpen(true)}
              onUpdateLogoOffset={handleUpdateLogoOffset}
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
              settings={db.settings}
              onSavePlotingList={handleSavePlotingList}
              onAddMasterDudiFromPloting={handleAddMasterDudiFromPloting}
              onRemapPlotingDudiToMaster={handleRemapPlotingDudiToMaster}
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
              onResetToSeed={handleResetToSeed}
              onNotify={notify}
            />
          )}

          {activeTab === 'database_arsip' && (
            <div className="space-y-5">
              <div className="flex items-center gap-2 border-b border-slate-200 overflow-x-auto">
                <button
                  type="button"
                  onClick={() => setArsipSubTab('surat')}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                    arsipSubTab === 'surat'
                      ? 'border-blue-700 text-blue-700'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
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
                      ? 'border-blue-700 text-blue-700'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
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
                      ? 'border-blue-700 text-blue-700'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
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
                  lampiranList={db.lampiran}
                  tempatSurat={db.settings.tempatSurat}
                  onAdd={handleAddSurat}
                  onUpdate={handleUpdateSurat}
                  onSaveAll={handleSaveAllSurat}
                  onOpenInUnifiedForm={(surat) => {
                    setPlotingPrefill(null);
                    setEditingSurat(surat);
                    setActiveTab('terpadu');
                    notify(
                      `Membuka surat #${surat.no} (${surat.dudi} - ${surat.gel_pkl}) di Formulir Input Terpadu.`,
                      'info'
                    );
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
              onOpenSettings={() => setSettingsOpen(true)}
              onUpdateLogoOffset={handleUpdateLogoOffset}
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
          className={`no-print fixed bottom-5 right-5 z-50 max-w-md flex items-start gap-2.5 px-4 py-3 rounded-lg shadow-lg border text-xs font-medium ${
            toast.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
              : toast.type === 'error'
                ? 'bg-red-50 text-red-900 border-red-200'
                : 'bg-white text-slate-900 border-slate-200'
          }`}
        >
          {toast.type === 'success' && (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          )}
          {toast.type === 'error' && (
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          )}
          {toast.type === 'info' && (
            <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          )}
          <span className="flex-1 leading-relaxed">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
