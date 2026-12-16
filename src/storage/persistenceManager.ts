import { z } from 'zod';
import {
  projectSchema,
  projectConfigSchema,
  type Project,
  type ProjectConfig,
} from '../model';
import { DEFAULT_UI_CONFIG } from '../config';

export const recoverySnapshotSchema = z.object({
  schemaVersion: z.literal(1),
  savedAt: z.string(),
  project: projectSchema,
  projectConfig: projectConfigSchema.nullable().optional(),
  projectScope: z.enum(['current-module', 'all-modules']).optional(),
});

export type RecoverySnapshot = z.infer<typeof recoverySnapshotSchema>;

export interface StorageDurabilityInfo {
  supported: boolean;
  persisted: boolean;
  usageBytes?: number;
  quotaBytes?: number;
}

export interface ReconciledRecoveryState {
  projectToRestore: Project | null;
  configToRestore: ProjectConfig | null;
  projectScopeToRestore?: 'current-module' | 'all-modules';
  recoveredFromSnapshot: boolean;
}

/**
 * Returns the localStorage key for the emergency recovery snapshot,
 * optionally namespaced by database name.
 */
export function getRecoveryStorageKey(dbName?: string): string {
  const baseKey = DEFAULT_UI_CONFIG.recoverySnapshotStorageKey ?? 'cadcat_recovery_snapshot_v1';
  return dbName ? `${baseKey}:${dbName}` : baseKey;
}

function getSafeLocalStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Synchronously writes an emergency recovery snapshot to localStorage.
 * Designed to survive mobile PWA backgrounding or sudden tab termination.
 */
export function writeRecoverySnapshot(snapshot: RecoverySnapshot, dbName?: string): boolean {
  const storage = getSafeLocalStorage();
  if (!storage) return false;
  try {
    const validated = recoverySnapshotSchema.parse(snapshot);
    storage.setItem(getRecoveryStorageKey(dbName), JSON.stringify(validated));
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads and validates the emergency recovery snapshot from localStorage.
 * Returns null safely if absent or corrupted.
 */
export function readRecoverySnapshot(dbName?: string): RecoverySnapshot | null {
  const storage = getSafeLocalStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(getRecoveryStorageKey(dbName));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    const result = recoverySnapshotSchema.safeParse(parsed);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

/**
 * Removes the emergency recovery snapshot from localStorage.
 */
export function clearRecoverySnapshot(dbName?: string): void {
  const storage = getSafeLocalStorage();
  if (!storage) return;
  try {
    storage.removeItem(getRecoveryStorageKey(dbName));
  } catch {
    // Ignore storage access failures
  }
}

/**
 * Compares IndexedDB state against an emergency localStorage recovery snapshot
 * and selects the most recent valid state.
 */
export function reconcileRecoveryState(
  dbProjects: Project[],
  dbConfig: ProjectConfig | null,
  snapshot: RecoverySnapshot | null,
): ReconciledRecoveryState {
  const latestDbProject = dbProjects[0] ?? null;

  if (!snapshot) {
    return {
      projectToRestore: latestDbProject,
      configToRestore: dbConfig,
      recoveredFromSnapshot: false,
    };
  }

  const snapTime = Date.parse(snapshot.savedAt);
  const dbTime = latestDbProject ? Date.parse(latestDbProject.updatedAt) : -Infinity;

  const isSnapshotNewer =
    Number.isFinite(snapTime) &&
    (!latestDbProject || !Number.isFinite(dbTime) || snapTime > dbTime);

  if (isSnapshotNewer) {
    return {
      projectToRestore: snapshot.project,
      configToRestore: snapshot.projectConfig ?? dbConfig,
      projectScopeToRestore: snapshot.projectScope,
      recoveredFromSnapshot: true,
    };
  }

  return {
    projectToRestore: latestDbProject,
    configToRestore: dbConfig,
    recoveredFromSnapshot: false,
  };
}

/**
 * Queries browser storage durability (persisted status and quota estimate).
 */
export async function getStorageDurabilityInfo(): Promise<StorageDurabilityInfo> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return { supported: false, persisted: false };
  }

  let persisted = false;
  let usageBytes: number | undefined;
  let quotaBytes: number | undefined;

  try {
    if (typeof navigator.storage.persisted === 'function') {
      persisted = await navigator.storage.persisted();
    }
    if (typeof navigator.storage.estimate === 'function') {
      const est = await navigator.storage.estimate();
      if (typeof est.usage === 'number') usageBytes = est.usage;
      if (typeof est.quota === 'number') quotaBytes = est.quota;
    }
  } catch {
    return { supported: false, persisted: false };
  }

  return {
    supported: true,
    persisted,
    usageBytes,
    quotaBytes,
  };
}

/**
 * Requests persistent storage from the browser so mobile OS / browsers
 * do not evict IndexedDB data under storage pressure.
 */
export async function requestPersistentStorage(): Promise<StorageDurabilityInfo> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return { supported: false, persisted: false };
  }

  try {
    if (typeof navigator.storage.persist === 'function') {
      await navigator.storage.persist();
    }
  } catch {
    // Some browsers throw in restricted contexts; fall through to status query
  }

  return getStorageDurabilityInfo();
}
