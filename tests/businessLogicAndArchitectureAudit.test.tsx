import 'fake-indexeddb/auto';
import { describe, it, expect, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { CatalogManagerView } from '../src/ui/CatalogManagerView';
import { ProjectSettingsView } from '../src/ui/ProjectSettingsView';
import { useMachiningEditorViewModel } from '../src/ui/useMachiningEditorViewModel';
import { useModuleViewModel } from '../src/ui/useModuleViewModel';
import { loadDefaultProjectConfigFile } from '../src/config';
import {
  generateBOMHardware,
  generateBillOfMaterials,
  createPiece,
  createJoint,
  createRectangularContour,
  type ResolvedPieceWithCutSize,
} from '../src/resolver';
import type { Material, EdgeBand, CustomPieceOperation, DrillOperation } from '../src/model';

function createHookRunner<T>(useHook: () => T) {
  let latest: T;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);

  function Harness() {
    latest = useHook();
    return null;
  }

  act(() => {
    root.render(<Harness />);
  });

  return {
    get current() {
      return latest;
    },
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

function setNativeInputValue(input: HTMLInputElement, value: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  descriptor?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('Business Logic, Zero-Hardcoding & MVVM Audit Regressions', () => {
  it('CatalogManagerView preserves milling, elasticModulusMPa, heatResistant, and EdgeBand deductFromCut/name on edit', async () => {
    const onSaveMaterial = vi.fn().mockResolvedValue(undefined);
    const onSaveEdgeBand = vi.fn().mockResolvedValue(undefined);

    const existingMat: Material = {
      schemaVersion: 1,
      id: 'mat-egger-white-18',
      name: 'Egger Blanco 18mm',
      thicknessMm: 18,
      sheetSizeMm: { length: 2800, width: 2070 },
      hasGrain: false,
      milling: {
        hidden: 'yes',
        visible: 'no',
        onStructuralPiece: 'limited',
        maxDepthMm: 8,
      },
      heatResistant: true,
      elasticModulusMPa: 3200,
      pricePerSheet: 45000,
    };

    const existingEb: EdgeBand = {
      schemaVersion: 1,
      id: 'eb-white-045',
      name: 'Canto Blanco 0.45mm',
      kind: 'adhesive',
      thicknessMm: 0.45,
      pricePerMeter: 500,
      needsGroove: false,
      deductFromCut: false,
      preMillingMm: 0.2,
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
      root.render(
        <CatalogManagerView
          materials={[existingMat]}
          edgeBands={[existingEb]}
          hardware={[]}
          onSaveMaterial={onSaveMaterial}
          onDeleteMaterial={vi.fn()}
          onSaveEdgeBand={onSaveEdgeBand}
          onDeleteEdgeBand={vi.fn()}
          onSaveHardware={vi.fn()}
          onDeleteHardware={vi.fn()}
          onResetCatalogs={vi.fn()}
        />,
      );
    });

    const editMatBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Editar'),
    );
    expect(editMatBtn).toBeTruthy();
    act(() => {
      editMatBtn!.click();
    });

    const saveMatBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Guardar'),
    );
    expect(saveMatBtn).toBeTruthy();
    await act(async () => {
      saveMatBtn!.click();
    });

    expect(onSaveMaterial).toHaveBeenCalledTimes(1);
    const savedMat = onSaveMaterial.mock.calls[0]![0] as Material;
    expect(savedMat.milling).toEqual(existingMat.milling);
    expect(savedMat.elasticModulusMPa).toBe(3200);
    expect(savedMat.heatResistant).toBe(true);

    // Switch to EdgeBands tab, edit and save
    const ebTab = Array.from(container.querySelectorAll('[role="tab"]')).find((b) =>
      b.textContent?.includes('Tapacantos'),
    ) as HTMLElement | undefined;
    expect(ebTab).toBeTruthy();
    act(() => {
      ebTab!.click();
    });

    const editEbBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Editar'),
    );
    expect(editEbBtn).toBeTruthy();
    act(() => {
      editEbBtn!.click();
    });

    const saveEbBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Guardar'),
    );
    expect(saveEbBtn).toBeTruthy();
    await act(async () => {
      saveEbBtn!.click();
    });

    expect(onSaveEdgeBand).toHaveBeenCalledTimes(1);
    const savedEb = onSaveEdgeBand.mock.calls[0]![0] as EdgeBand;
    expect(savedEb.name).toBe('Canto Blanco 0.45mm');
    expect(savedEb.deductFromCut).toBe(false);
    expect(savedEb.preMillingMm).toBe(0.2);

    act(() => root.unmount());
    container.remove();
  });

  it('generateBOMHardware and generateBillOfMaterials respect pieceJointOverrides and maxSpanWithoutCenterDrillMm', () => {
    const p1 = createPiece({
      id: 'side-left',
      role: 'side-left',
      materialId: 'mat-18',
      contour: createRectangularContour(500, 720),
      thicknessMm: 18,
    });
    const p2 = createPiece({
      id: 'bottom',
      role: 'bottom',
      materialId: 'mat-18',
      contour: createRectangularContour(564, 500),
      thicknessMm: 18,
    });

    const joint = createJoint({
      a: { pieceId: 'side-left', faceId: 'inner' },
      b: { pieceId: 'bottom', faceId: 'left-edge' },
      kind: 'confirmat',
      region: { start: 0, end: 500 },
    });

    const resolvedPieces: ResolvedPieceWithCutSize[] = [p1, p2].map((p) => ({
      ...p,
      positionMm: { x: 0, y: 0, z: 0 },
      dimensionsMm: {
        width: p.contour.points[1]!.x,
        height: p.contour.points[2]!.y,
      },
      cutDimensionsMm: {
        width: p.contour.points[1]!.x,
        height: p.contour.points[2]!.y,
      },
      cutContour: p.contour,
      bandedEdges: [],
    }));

    const hwWithOverride = generateBOMHardware(
      { joints: [joint] },
      'confirmat',
      { 'side-left': 'cam-dowel' },
      450,
    );
    expect(hwWithOverride.find((h) => h.hardwareId === 'hw-cam-dowel-15')?.count).toBe(3);
    expect(hwWithOverride.find((h) => h.hardwareId === 'hw-confirmat-7x50')).toBeUndefined();

    const bomWithOverride = generateBillOfMaterials(
      {
        moduleId: 'm1',
        parameters: { width: 600, height: 720, depth: 500 },
        pieces: resolvedPieces,
        joints: [joint],
        placementTree: { resolvePositions: () => new Map() } as never,
        jointGraph: {} as never,
      },
      [],
      undefined,
      'confirmat',
      { 'side-left': 'cam-dowel' },
      450,
    );
    expect(bomWithOverride.hardware.find((h) => h.hardwareId === 'hw-cam-dowel-15')?.count).toBe(3);
  });

  it('useMachiningEditorViewModel includes derivedOperations in previewSheet/benchOperationsTable and avoids duplicating custom drills', () => {
    const piece: ResolvedPieceWithCutSize = {
      ...createPiece({
        id: 'side-left',
        role: 'side-left',
        materialId: 'mat-18',
        contour: createRectangularContour(500, 720),
        thicknessMm: 18,
      }),
      positionMm: { x: 0, y: 0, z: 0 },
      dimensionsMm: { width: 500, height: 720 },
      cutDimensionsMm: { width: 500, height: 720 },
      cutContour: createRectangularContour(500, 720),
      bandedEdges: [],
    };

    const derivedOps: DrillOperation[] = [
      {
        schemaVersion: 1,
        id: 'derived-1',
        pieceId: 'side-left',
        faceId: 'inner',
        faceType: 'face-A',
        diameterMm: 7,
        depthMm: 18,
        isThrough: true,
        positionMm: { x: 50, y: 9 },
        origin: 'derived',
        description: 'Confirmat derivado',
      },
    ];

    const customOps: CustomPieceOperation[] = [
      {
        kind: 'drill',
        id: 'custom-drill-1',
        pieceId: 'side-left',
        faceType: 'face-A',
        xMm: 120,
        yMm: 200,
        diameterMm: 8,
        depthMm: 12,
        isThrough: false,
        description: 'Taladro manual único',
      },
    ];

    const runner = createHookRunner(() =>
      useMachiningEditorViewModel({
        piece,
        customOperations: customOps,
        derivedOperations: derivedOps,
        onAddOperation: vi.fn(),
        onRemoveOperation: vi.fn(),
        onClose: vi.fn(),
      }),
    );

    expect(runner.current.previewSheet?.faceAOperations.some((op) => op.id === 'derived-1')).toBe(true);
    const matchingCustomRows = runner.current.benchOperationsTable.filter((r) => r.id === 'custom-drill-1');
    expect(matchingCustomRows).toHaveLength(1);
    expect(matchingCustomRows[0]?.isCustom).toBe(true);
    expect(runner.current.benchOperationsTable.some((r) => r.id === 'derived-1' && !r.isCustom)).toBe(true);

    runner.unmount();
  });

  it('useModuleViewModel hydrates and isolates countertopEnabled/countertopDefinition when switching modules', async () => {
    const runner = createHookRunner(() => useModuleViewModel());

    await vi.waitFor(() => {
      expect(runner.current.isLoading).toBe(false);
    });
    const firstModId = runner.current.activeModuleId;

    act(() => {
      runner.current.setCountertopEnabled(true);
      runner.current.setCountertopFrontOverhangMm(35);
    });
    expect(runner.current.countertopEnabled).toBe(true);
    expect(runner.current.countertopFrontOverhangMm).toBe(35);

    act(() => {
      runner.current.addProjectModule('Alacena sin mesada', 'modular-empty');
    });
    const secondModId = runner.current.activeModuleId;
    expect(secondModId).not.toBe(firstModId);

    act(() => {
      runner.current.setCountertopEnabled(false);
    });
    expect(runner.current.countertopEnabled).toBe(false);

    act(() => {
      runner.current.setActiveModule(firstModId);
    });
    expect(runner.current.countertopEnabled).toBe(true);
    expect(runner.current.countertopFrontOverhangMm).toBe(35);

    act(() => {
      runner.current.setActiveModule(secondModId);
    });
    expect(runner.current.countertopEnabled).toBe(false);

    runner.unmount();
  });

  it('ProjectSettingsView allows wasteFactorPercent = 0 and uses canonical 35.0 mm fallback for confirmatCoreDepthMm', () => {
    const defaultConfig = loadDefaultProjectConfigFile();
    const onUpdateConfig = vi.fn();

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
      root.render(
        <ProjectSettingsView
          config={defaultConfig}
          isSaving={false}
          onUpdateConfig={onUpdateConfig}
          onSaveConfig={vi.fn()}
          onExportConfig={vi.fn()}
          onImportConfigFile={vi.fn()}
          onResetConfig={vi.fn()}
          initialSection="machining"
        />,
      );
    });

    const depthInput = container.querySelector('#confirmatDepth') as HTMLInputElement;
    expect(depthInput).toBeTruthy();
    act(() => {
      setNativeInputValue(depthInput, '');
    });
    expect(onUpdateConfig).toHaveBeenCalled();
    const updatedMachining = onUpdateConfig.mock.calls[0]![0];
    expect(updatedMachining.machining.confirmatCoreDepthMm).toBe(35);

    onUpdateConfig.mockClear();
    act(() => {
      root.render(
        <ProjectSettingsView
          key="costs"
          config={defaultConfig}
          isSaving={false}
          onUpdateConfig={onUpdateConfig}
          onSaveConfig={vi.fn()}
          onExportConfig={vi.fn()}
          onImportConfigFile={vi.fn()}
          onResetConfig={vi.fn()}
          initialSection="costs"
        />,
      );
    });

    const wasteInput = container.querySelector('#wasteFactor') as HTMLInputElement;
    expect(wasteInput).toBeTruthy();
    act(() => {
      setNativeInputValue(wasteInput, '0');
    });
    expect(onUpdateConfig).toHaveBeenCalled();
    const updatedCosts = onUpdateConfig.mock.calls[0]![0];
    expect(updatedCosts.cost.wasteFactorPercent).toBe(0);

    act(() => root.unmount());
    container.remove();
  });
});
