import { useState, useEffect, useRef, useCallback } from 'react';
import type { Project, ProjectConfig } from '../../model';
import { DEFAULT_UI_CONFIG } from '../../config';
import {
  saveProjectToDb,
  saveProjectConfigToDb,
  formatStorageError,
  writeRecoverySnapshot,
  clearRecoverySnapshot,
  getStorageDurabilityInfo,
  requestPersistentStorage,
  type StorageDurabilityInfo,
} from '../../storage';

export type PersistenceStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

export interface UseAutoSaveOptions {
  isHydrated: boolean;
  isSuspended?: boolean;
  projectSnapshot: Project | null;
  projectConfig: ProjectConfig | null;
  projectScope?: 'current-module' | 'all-modules';
  initialDb?: IDBDatabase;
  enableRecoveryMirror?: boolean;
  debounceMs?: number;
  recoveredFromSnapshot?: boolean;
  onProjectPersisted?: (savedProject: Project) => void;
  onError?: (message: string) => void;
}

export interface UseAutoSaveReturn {
  persistenceStatus: PersistenceStatus;
  lastSavedAt: string | null;
  persistenceError: string | null;
  storageDurability: StorageDurabilityInfo;
  flushNow: () => Promise<boolean>;
  requestPersistence: () => Promise<StorageDurabilityInfo>;
  syncBaseline: (
    project: Project | null,
    config: ProjectConfig | null,
    scope?: 'current-module' | 'all-modules',
  ) => void;
}

function buildProjectSignature(
  project: Project | null,
  scope?: 'current-module' | 'all-modules',
): string {
  if (!project) return '';
  return JSON.stringify({
    ...project,
    updatedAt: '',
    _scope: scope ?? 'current-module',
  });
}

function buildConfigSignature(config: ProjectConfig | null): string {
  if (!config) return '';
  return JSON.stringify(config);
}

/**
 * ViewModel hook managing debounced auto-save to IndexedDB,
 * synchronous emergency localStorage recovery snapshots on mobile backgrounding,
 * and browser persistent storage durability.
 */
export function useAutoSave({
  isHydrated,
  isSuspended = false,
  projectSnapshot,
  projectConfig,
  projectScope = 'current-module',
  initialDb,
  enableRecoveryMirror = true,
  debounceMs = DEFAULT_UI_CONFIG.autoSaveDebounceMs ?? 800,
  recoveredFromSnapshot = false,
  onProjectPersisted,
  onError,
}: UseAutoSaveOptions): UseAutoSaveReturn {
  const [persistenceStatus, setPersistenceStatus] = useState<PersistenceStatus>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [persistenceError, setPersistenceError] = useState<string | null>(null);
  const [storageDurability, setStorageDurability] = useState<StorageDurabilityInfo>({
    supported: false,
    persisted: false,
  });

  const isMountedRef = useRef(true);
  const baselineInitializedRef = useRef(false);
  const lastSavedProjectSigRef = useRef<string>('');
  const lastSavedConfigSigRef = useRef<string>('');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statusRef = useRef<PersistenceStatus>('idle');
  statusRef.current = persistenceStatus;

  const latestRef = useRef({
    projectSnapshot,
    projectConfig,
    projectScope,
    initialDb,
    enableRecoveryMirror,
    onProjectPersisted,
    onError,
  });
  latestRef.current = {
    projectSnapshot,
    projectConfig,
    projectScope,
    initialDb,
    enableRecoveryMirror,
    onProjectPersisted,
    onError,
  };

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  // Query storage durability on mount (and request persistence in production)
  useEffect(() => {
    let active = true;
    async function initDurability() {
      const info = enableRecoveryMirror
        ? await requestPersistentStorage()
        : await getStorageDurabilityInfo();
      if (active && isMountedRef.current) {
        setStorageDurability(info);
      }
    }
    void initDurability();
    return () => {
      active = false;
    };
  }, [enableRecoveryMirror]);

  const requestPersistence = useCallback(async (): Promise<StorageDurabilityInfo> => {
    const info = await requestPersistentStorage();
    if (isMountedRef.current) {
      setStorageDurability(info);
    }
    return info;
  }, []);

  const syncBaseline = useCallback(
    (
      project: Project | null,
      config: ProjectConfig | null,
      scope?: 'current-module' | 'all-modules',
    ) => {
      baselineInitializedRef.current = true;
      lastSavedProjectSigRef.current = buildProjectSignature(project, scope);
      lastSavedConfigSigRef.current = buildConfigSignature(config);
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (isMountedRef.current) {
        setPersistenceStatus('saved');
        setPersistenceError(null);
        setLastSavedAt(new Date().toISOString());
      }
    },
    [],
  );

  const flushNow = useCallback(async (): Promise<boolean> => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    const {
      projectSnapshot: proj,
      projectConfig: cfg,
      projectScope: scope,
      initialDb: db,
      enableRecoveryMirror: mirror,
      onProjectPersisted: onPersisted,
      onError: reportError,
    } = latestRef.current;

    if (!proj && !cfg) return true;

    const projSig = buildProjectSignature(proj, scope);
    const cfgSig = buildConfigSignature(cfg);
    const projDirty = Boolean(proj) && projSig !== lastSavedProjectSigRef.current;
    const cfgDirty = Boolean(cfg) && cfgSig !== lastSavedConfigSigRef.current;

    if (!projDirty && !cfgDirty) {
      if (isMountedRef.current && statusRef.current !== 'saved') {
        setPersistenceStatus('saved');
      }
      return true;
    }

    if (isMountedRef.current) {
      setPersistenceStatus('saving');
      setPersistenceError(null);
    }

    try {
      const nowIso = new Date().toISOString();
      let savedProj: Project | null = null;

      if (proj && projDirty) {
        savedProj = {
          ...proj,
          updatedAt: nowIso,
        };
        await saveProjectToDb(savedProj, db);
        lastSavedProjectSigRef.current = projSig;
      }

      if (cfg && cfgDirty) {
        await saveProjectConfigToDb(cfg, db);
        lastSavedConfigSigRef.current = cfgSig;
      }

      if (mirror) {
        clearRecoverySnapshot(db?.name);
      }

      if (savedProj && onPersisted && isMountedRef.current) {
        onPersisted(savedProj);
      }

      if (isMountedRef.current) {
        setPersistenceStatus('saved');
        setLastSavedAt(nowIso);
        setPersistenceError(null);
      }
      return true;
    } catch (err) {
      const msg = formatStorageError(err);
      if (isMountedRef.current) {
        setPersistenceStatus('error');
        setPersistenceError(msg);
      }
      reportError?.(msg);
      return false;
    }
  }, []);

  // Initialize baseline once hydrated and watch subsequent state changes
  useEffect(() => {
    if (!isHydrated || isSuspended || !projectSnapshot) return;

    const projSig = buildProjectSignature(projectSnapshot, projectScope);
    const cfgSig = buildConfigSignature(projectConfig);

    if (!baselineInitializedRef.current) {
      baselineInitializedRef.current = true;
      if (recoveredFromSnapshot) {
        lastSavedProjectSigRef.current = '';
        lastSavedConfigSigRef.current = '';
        void flushNow();
      } else {
        lastSavedProjectSigRef.current = projSig;
        lastSavedConfigSigRef.current = cfgSig;
        setPersistenceStatus('saved');
        setLastSavedAt(projectSnapshot.updatedAt || new Date().toISOString());
      }
      return;
    }

    const projDirty = projSig !== lastSavedProjectSigRef.current;
    const cfgDirty = Boolean(projectConfig) && cfgSig !== lastSavedConfigSigRef.current;

    if (!projDirty && !cfgDirty) return;

    setPersistenceStatus('pending');
    setPersistenceError(null);

    if (enableRecoveryMirror) {
      writeRecoverySnapshot(
        {
          schemaVersion: 1,
          savedAt: new Date().toISOString(),
          project: {
            ...projectSnapshot,
            updatedAt: new Date().toISOString(),
          },
          projectConfig,
          projectScope,
        },
        initialDb?.name,
      );
    }

    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }

    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      void flushNow();
    }, debounceMs);

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [
    isHydrated,
    isSuspended,
    projectSnapshot,
    projectConfig,
    projectScope,
    enableRecoveryMirror,
    initialDb,
    debounceMs,
    recoveredFromSnapshot,
    flushNow,
  ]);

  // Emergency synchronous snapshot + flush on mobile backgrounding / tab close
  useEffect(() => {
    if (!isHydrated || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }

    const writeEmergencySnapshotAndFlush = () => {
      const {
        projectSnapshot: proj,
        projectConfig: cfg,
        projectScope: scope,
        initialDb: db,
        enableRecoveryMirror: mirror,
      } = latestRef.current;

      if (!proj) return;

      const projDirty =
        buildProjectSignature(proj, scope) !== lastSavedProjectSigRef.current;
      const cfgDirty =
        Boolean(cfg) && buildConfigSignature(cfg) !== lastSavedConfigSigRef.current;

      if (projDirty || cfgDirty) {
        if (mirror) {
          writeRecoverySnapshot(
            {
              schemaVersion: 1,
              savedAt: new Date().toISOString(),
              project: {
                ...proj,
                updatedAt: new Date().toISOString(),
              },
              projectConfig: cfg,
              projectScope: scope,
            },
            db?.name,
          );
        }
        void flushNow();
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        writeEmergencySnapshotAndFlush();
      }
    };

    const handlePageHide = () => {
      writeEmergencySnapshotAndFlush();
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (statusRef.current === 'pending' || statusRef.current === 'saving') {
        writeEmergencySnapshotAndFlush();
        e.preventDefault();
        e.returnValue = '';
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isHydrated, flushNow]);

  return {
    persistenceStatus,
    lastSavedAt,
    persistenceError,
    storageDurability,
    flushNow,
    requestPersistence,
    syncBaseline,
  };
}
