import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  openDatabase,
  deleteDatabase,
  DEFAULT_STORES,
  saveProjectToDb,
  loadAllProjectsFromDb,
  loadProjectFromDb,
  loadProjectConfigFromDb,
  getDefaultProjectConfig,
  writeRecoverySnapshot,
  readRecoverySnapshot,
  clearRecoverySnapshot,
  reconcileRecoveryState,
  formatStorageError,
  getRecoveryStorageKey,
} from '../src/storage';
import { createDefaultProject, type Project, type ProjectConfig } from '../src/model';
import { useAutoSave, type UseAutoSaveReturn } from '../src/ui/viewmodel/useAutoSave';

const TEST_DB = 'test_persistence_manager_db';

function makeProject(id: string, name: string, updatedAt: string, width = 600): Project {
  const base = createDefaultProject({
    id: `mod-${id}`,
    name: 'Módulo 1',
    quantity: 1,
    templateId: 'modular-empty',
    width,
    height: 800,
    depth: 560,
    selectedMaterialId: 'mat-mel-white-18',
    selectedEdgeBandId: 'eb-pvc-04',
    frontsMaterialId: '',
    drawerBoxesMaterialId: '',
    backingsMaterialId: '',
    isCustomModular: false,
    roofType: 'front-back-rails',
    jointPriority: 'lateral-over-bottom',
    hasBacking: true,
    backingType: 'groove',
    backingThicknessMm: 3,
    isIslandCabinet: false,
    rearStructuralRails: 'none',
    rearStructuralRailsWidthMm: 80,
    partitionPassThroughRoof: false,
    gridType: '1-bay',
    bays: [{ type: 'empty' }],
    jointStrategy: 'confirmat',
  });
  return {
    ...base,
    id,
    name,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt,
  };
}

describe('Persistence Manager, Recovery & Auto-Save', () => {
  let db: IDBDatabase;
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeEach(async () => {
    await deleteDatabase(TEST_DB);
    db = await openDatabase(TEST_DB, 1, [...DEFAULT_STORES]);
    clearRecoverySnapshot(TEST_DB);
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    if (container) {
      container.remove();
      container = null;
    }
    vi.useRealTimers();
    clearRecoverySnapshot(TEST_DB);
    db.close();
    await deleteDatabase(TEST_DB);
  });

  it('loadAllProjectsFromDb sorts projects by updatedAt descending (most recent first)', async () => {
    const older = makeProject('proj-a', 'Proyecto Viejo', '2026-01-01T10:00:00.000Z');
    const newest = makeProject('proj-b', 'Proyecto Nuevo', '2026-06-15T18:30:00.000Z');
    const middle = makeProject('proj-c', 'Proyecto Medio', '2026-03-10T12:00:00.000Z');

    await saveProjectToDb(older, db);
    await saveProjectToDb(newest, db);
    await saveProjectToDb(middle, db);

    const all = await loadAllProjectsFromDb(db);
    expect(all.map((p) => p.id)).toEqual(['proj-b', 'proj-c', 'proj-a']);
  });

  it('writes, reads, clears recovery snapshots and tolerates corrupted JSON', () => {
    const proj = makeProject('proj-1', 'Test Snap', '2026-06-01T10:00:00.000Z', 750);
    const cfg = getDefaultProjectConfig();

    const ok = writeRecoverySnapshot(
      {
        schemaVersion: 1,
        savedAt: '2026-06-01T10:05:00.000Z',
        project: proj,
        projectConfig: cfg,
        projectScope: 'all-modules',
      },
      TEST_DB,
    );
    expect(ok).toBe(true);

    const read = readRecoverySnapshot(TEST_DB);
    expect(read?.project.modules[0]?.width).toBe(750);
    expect(read?.projectScope).toBe('all-modules');

    window.localStorage.setItem(getRecoveryStorageKey(TEST_DB), '{corrupted-json');
    expect(readRecoverySnapshot(TEST_DB)).toBeNull();

    clearRecoverySnapshot(TEST_DB);
    expect(readRecoverySnapshot(TEST_DB)).toBeNull();
  });

  it('reconcileRecoveryState prefers newer snapshot and ignores older snapshot', () => {
    const dbProj = makeProject('proj-1', 'DB', '2026-06-10T12:00:00.000Z', 600);
    const cfg = getDefaultProjectConfig();

    const newerSnap = {
      schemaVersion: 1 as const,
      savedAt: '2026-06-10T12:01:00.000Z',
      project: makeProject('proj-1', 'Snap', '2026-06-10T12:01:00.000Z', 900),
      projectConfig: cfg,
      projectScope: 'all-modules' as const,
    };

    const resNewer = reconcileRecoveryState([dbProj], cfg, newerSnap);
    expect(resNewer.recoveredFromSnapshot).toBe(true);
    expect(resNewer.projectToRestore?.modules[0]?.width).toBe(900);
    expect(resNewer.projectScopeToRestore).toBe('all-modules');

    const olderSnap = {
      ...newerSnap,
      savedAt: '2026-06-10T11:59:00.000Z',
    };
    const resOlder = reconcileRecoveryState([dbProj], cfg, olderSnap);
    expect(resOlder.recoveredFromSnapshot).toBe(false);
    expect(resOlder.projectToRestore?.modules[0]?.width).toBe(600);
  });

  it('formatStorageError translates QuotaExceededError into Spanish actionable message', () => {
    const quotaErr = new Error('Storage full');
    quotaErr.name = 'QuotaExceededError';
    expect(formatStorageError(quotaErr)).toContain('Espacio de almacenamiento');
  });

  it('useAutoSave debounces project & config writes, respects isSuspended, and supports flushNow', async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    let hookResult: UseAutoSaveReturn | null = null;
    function Harness({
      proj,
      cfg,
      suspended,
    }: {
      proj: Project;
      cfg: ProjectConfig;
      suspended: boolean;
    }) {
      hookResult = useAutoSave({
        isHydrated: true,
        isSuspended: suspended,
        projectSnapshot: proj,
        projectConfig: cfg,
        initialDb: db,
        enableRecoveryMirror: false,
        debounceMs: 60,
      });
      return null;
    }

    const initialProj = makeProject('proj-auto', 'Auto', '2026-06-01T10:00:00.000Z', 600);
    const initialCfg: ProjectConfig = getDefaultProjectConfig();

    await act(async () => {
      root!.render(
        React.createElement(Harness, { proj: initialProj, cfg: initialCfg, suspended: false }),
      );
    });
    expect(hookResult!.persistenceStatus).toBe('saved');

    // Edit while suspended -> must not persist
    const suspendedProj = makeProject('proj-auto', 'Auto', '2026-06-01T10:00:00.000Z', 700);
    await act(async () => {
      root!.render(
        React.createElement(Harness, { proj: suspendedProj, cfg: initialCfg, suspended: true }),
      );
    });
    await new Promise((r) => setTimeout(r, 120));
    expect(await loadProjectFromDb('proj-auto', db)).toBeNull();

    // Edit while active -> pending then debounced save
    const editedProj = makeProject('proj-auto', 'Auto', '2026-06-01T10:00:00.000Z', 850);
    const editedCfg: ProjectConfig = { ...initialCfg, clientName: 'Taller Norte' };
    await act(async () => {
      root!.render(
        React.createElement(Harness, { proj: editedProj, cfg: editedCfg, suspended: false }),
      );
    });
    expect(hookResult!.persistenceStatus).toBe('pending');

    await act(async () => {
      await new Promise((r) => setTimeout(r, 150));
    });

    const persistedProj = await loadProjectFromDb('proj-auto', db);
    const persistedCfg = await loadProjectConfigFromDb(initialCfg.projectId, db);
    expect(persistedProj?.modules[0]?.width).toBe(850);
    expect(persistedCfg.clientName).toBe('Taller Norte');
    expect(hookResult!.persistenceStatus).toBe('saved');

    // Immediate flushNow
    const flushedProj = makeProject('proj-auto', 'Auto', '2026-06-01T10:00:00.000Z', 920);
    await act(async () => {
      root!.render(
        React.createElement(Harness, { proj: flushedProj, cfg: editedCfg, suspended: false }),
      );
    });
    await act(async () => {
      const ok = await hookResult!.flushNow();
      expect(ok).toBe(true);
    });
    const afterFlush = await loadProjectFromDb('proj-auto', db);
    expect(afterFlush?.modules[0]?.width).toBe(920);
  });
});
