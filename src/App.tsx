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
    (patch: Partial<AppDatabase>, timestamps: Partial<Record<SyncSliceKey, number>>) => {
      setDb((prev) => {
        const nextMap: LastUpdatedMap = {
          ...(prev.lastUpdatedMap || {}),
          ...timestamps,
        };
        const merged: AppDatabase = {
          ...prev,
          ...patch,
          lastUpdatedMap: nextMap,
        };
        dbRef.current = merged;
        return merged;
      });
    },
    []
  );

  // Firebase Auth & Real-time Firestore Listener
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
          onSyncActivity: (ts) => setLastSyncedAt(ts),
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
      setDb((prev) => {
        const updated = updater(prev);
        const nextMap: LastUpdatedMap = { ...(updated.lastUpdatedMap || prev.lastUpdatedMap || {}) };
        slices.forEach((s) => {
          nextMap[s] = ts;
        });
        const nextDb: AppDatabase = {
          ...updated,
          lastUpdatedMap: nextMap,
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
    [syncSlicesInBackground]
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
    mutateDb(['surat', 'lampiran', 'ploting', 'changeLogs'], (prev) => {
      const nextSurat = renumberSequential([...prev.surat, suratRecord]);
      const nextLampiran = renumberSequential([...prev.lampiran, ...lampiranRecords]);
      const nextPloting = syncPlotingFromSuratBatch({
        currentPloting: prev.ploting,
        suratRecord,
        lampiranRecords,
        siswaList: prev.siswa,
        dudiList: prev.dudi,
      });
      const studentNames = lampiranRecords.map((l) => l.nama_siswa).slice(0, 4).join(', ');
      const extraCount = lampiranRecords.length > 4 ? ` (+${lampiranRecords.length - 4} lainnya)` : '';
      const entry = createChangeLogEntry({
        entity: 'batch',
        action: 'CREATE',
        source: 'Input Terpadu',
        summary: `Membuat Surat #${nextSurat.length} & ${lampiranRecords.length} peserta untuk ${suratRecord.dudi} (${suratRecord.gel_pkl})`,
        detail: `Nomor: ${suratRecord.nomor_surat_pengantar || suratRecord.nomor_surat_permohonan} · Jadwal: ${suratRecord.tanggal_awal_pkl} s/d ${suratRecord.tanggal_akhir_pkl} · Siswa: ${studentNames}${extraCount}`,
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
    mutateDb(['surat', 'lampiran', 'ploting', 'changeLogs'], (prev) => {
      const linkedRows = getLampiranForSuratRow(oldSurat, prev.lampiran);
      const linkedIds = new Set(linkedRows.map((l) => l.id));
      const removedCount = linkedIds.size;
      const remainingLampiran = prev.lampiran.filter((l) => !linkedIds.has(l.id));
      const nextPloting = syncPlotingFromSuratBatch({
        currentPloting: prev.ploting,
        suratRecord: updatedSurat,
        lampiranRecords: newLampiranRecords,
        siswaList: prev.siswa,
        dudiList: prev.dudi,
        oldSurat,
      });

      const diffText = describeSuratDiff(oldSurat, updatedSurat);
      const entry = createChangeLogEntry({
        entity: 'batch',
        action: 'UPDATE',
        source: 'Input Terpadu (Edit)',
        summary: `Memperbarui Surat #${updatedSurat.no} & Lampiran untuk ${updatedSurat.dudi} (${updatedSurat.gel_pkl})`,
        detail: `${diffText} · Peserta Lampiran: ${removedCount} → ${newLampiranRecords.length} siswa`,
      });

      return {
        ...prev,
        surat: renumberSequential(
          prev.surat.map((s) => (s.id === updatedSurat.id ? updatedSurat : s))
        ),
        lampiran: renumberSequential([...remainingLampiran, ...newLampiranRecords]),
        ploting: nextPloting,
        changeLogs: prependChangeLog(prev.changeLogs, entry),
      };
    });
    setEditingSurat(null);
  };

  // Database Surat handlers
  const handleAddSurat = (record: SuratRecord) => {
    mutateDb(['surat', 'changeLogs'], (prev) => {
      const nextSurat = renumberSequential([...prev.surat, record]);
      const entry = createChangeLogEntry({
        entity: 'surat',
        action: 'CREATE',
        source: 'Database Surat',
        summary: `Menambahkan Surat #${nextSurat.length} — ${record.dudi} (${record.gel_pkl})`,
        detail: `No. Pengantar: ${record.nomor_surat_pengantar || '-'} · Program: ${record.program_keahlian || '-'} · Jadwal: ${record.tanggal_awal_pkl || '-'} s/d ${record.tanggal_akhir_pkl || '-'}`,
      });
      return {
        ...prev,
        surat: nextSurat,
        changeLogs: prependChangeLog(prev.changeLogs, entry),
      };
    });
  };

  const handleUpdateSurat = (record: SuratRecord) => {
    mutateDb(['surat', 'changeLogs'], (prev) => {
      const prevRecord = prev.surat.find((s) => s.id === record.id);
      const diffText = prevRecord
        ? describeSuratDiff(prevRecord, record)
        : `Memperbarui data surat ${record.dudi}`;
      const entry = createChangeLogEntry({
        entity: 'surat',
        action: 'UPDATE',
        source: 'Database Surat',
        summary: `Mengedit Surat #${record.no} — ${record.dudi} (${record.gel_pkl})`,
        detail: diffText,
      });
      return {
        ...prev,
        surat: prev.surat.map((s) => (s.id === record.id ? record : s)),
        changeLogs: prependChangeLog(prev.changeLogs, entry),
      };
    });
  };

  const handleSaveAllSurat = (nextList: SuratRecord[]) => {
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
    mutateDb(['lampiran', 'changeLogs'], (prev) => {
      const nextLampiran = renumberSequential([...prev.lampiran, record]);
      const entry = createChangeLogEntry({
        entity: 'lampiran',
        action: 'CREATE',
        source: 'Database Lampiran',
        summary: `Menambahkan peserta ${record.nama_siswa} ke ${record.dudi} (${record.gel_pkl})`,
        detail: `NIPD: ${record.nipd || '-'} · Kelas: ${record.rombel || '-'} · Jadwal: ${record.tanggal_awal_pkl || '-'} s/d ${record.tanggal_akhir_pkl || '-'}`,
      });
      return {
        ...prev,
        lampiran: nextLampiran,
        changeLogs: prependChangeLog(prev.changeLogs, entry),
      };
    });
  };

  const handleUpdateLampiran = (record: LampiranRecord) => {
    mutateDb(['lampiran', 'changeLogs'], (prev) => {
      const prevRecord = prev.lampiran.find((l) => l.id === record.id);
      const diffText = prevRecord
        ? describeLampiranDiff(prevRecord, record)
        : `Memperbarui peserta ${record.nama_siswa}`;
      const entry = createChangeLogEntry({
        entity: 'lampiran',
        action: 'UPDATE',
        source: 'Database Lampiran',
        summary: `Mengedit peserta #${record.no} ${record.nama_siswa} — ${record.dudi}`,
        detail: diffText,
      });
      return {
        ...prev,
        lampiran: prev.lampiran.map((l) => (l.id === record.id ? record : l)),
        changeLogs: prependChangeLog(prev.changeLogs, entry),
      };
    });
  };

  const handleSaveAllLampiran = (nextList: LampiranRecord[]) => {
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

  // Master Database handlers
  const handleSaveSiswaList = (list: Siswa[]) => {
    mutateDb(['siswa'], (prev) => ({ ...prev, siswa: list }));
  };

  const handleSaveDudiList = (list: Dudi[]) => {
    mutateDb(['dudi'], (prev) => ({ ...prev, dudi: list }));
  };

  const handleSaveCqList = (list: CqJabatanItem[]) => {
    mutateDb(['cqList'], (prev) => ({ ...prev, cqList: list }));
  };

  const handleSaveProgramKeahlianList = (list: ProgramKeahlianItem[]) => {
    mutateDb(['programKeahlianList'], (prev) => ({ ...prev, programKeahlianList: list }));
  };

  const handleImportExcelResult = (
    result: ImportedExcelResult,
    mode: 'replace' | 'merge'
  ) => {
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
    const slices: SyncSliceKey[] = logSummary ? ['ploting', 'changeLogs'] : ['ploting'];
    mutateDb(slices, (prev) => {
      let nextLogs = prev.changeLogs;
      if (logSummary) {
        const entry = createChangeLogEntry({
          entity: 'ploting',
          action,
          source: 'Ploting & Timetable PKL',
          summary: logSummary,
          detail: logDetail || `${nextList.length} jadwal ploting tersimpan`,
        });
        nextLogs = prependChangeLog(prev.changeLogs, entry);
      }
      return {
        ...prev,
        ploting: renumberSequential(nextList),
        changeLogs: nextLogs,
      };
    });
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
      {/* Desktop Collapsible Sidebar */}
      <aside
        aria-hidden={!desktopSidebarOpen}
        className={`no-print hidden lg:flex lg:flex-col shrink-0 bg-white sticky top-0 h-screen overflow-hidden transition-all duration-300 ease-in-out ${
          desktopSidebarOpen
            ? 'w-64 border-r border-slate-200 opacity-100'
            : 'w-0 border-r-0 opacity-0 pointer-events-none'
        }`}
      >
        <div className="w-64 h-full flex flex-col">
          <div className="px-4 py-4 border-b border-slate-200 flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 leading-snug">
                Administrasi Surat PKL
              </div>
              <div className="text-xs text-slate-500 mt-1">
                SMK Negeri 3 Kota Madiun
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDesktopSidebarOpen(false)}
              title="Sembunyikan Menu (Ctrl+B)"
              aria-label="Sembunyikan Menu"
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer shrink-0"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          </div>

          <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Navigasi Utama">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  tabIndex={desktopSidebarOpen ? 0 : -1}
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

          {/* Summary & Quick Settings in Sidebar Footer */}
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
              onClick={() => setSettingsOpen(true)}
              tabIndex={desktopSidebarOpen ? 0 : -1}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md transition-colors cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" />
              Pengaturan Kop &amp; TTD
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
            {!desktopSidebarOpen && (
              <button
                type="button"
                onClick={() => setDesktopSidebarOpen(true)}
                title="Tampilkan Menu (Ctrl+B)"
                aria-label="Tampilkan Menu"
                className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-md transition-colors cursor-pointer shrink-0"
              >
                <PanelLeftOpen className="w-4 h-4 text-slate-600" />
                <span>Menu</span>
              </button>
            )}
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                {currentNav.label}
              </h1>
              <div className="text-xs text-slate-500 flex items-center gap-2 truncate">
                <span>SMKN 3 Kota Madiun</span>
                <span aria-hidden="true">·</span>
                <span>Tahun PKL {db.settings.tahunPkl}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {cloudUser
                    ? cloudSyncState === 'syncing'
                      ? 'Menyinkronkan Cloud...'
                      : cloudSyncState === 'error'
                        ? 'Gangguan Sync (Lokal Aktif)'
                        : `Cloud Aktif (${cloudUser.email})`
                    : 'Penyimpanan Lokal Otomatis'}
                </span>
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
              programKeahlianList={db.programKeahlianList}
              plotingList={db.ploting}
              settings={db.settings}
              onSavePlotingList={handleSavePlotingList}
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
