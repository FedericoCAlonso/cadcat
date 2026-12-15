import {
  type EdgeBand,
  type Material,
  type ProjectConfig,
  type ProjectModuleItem,
  type UserTemplate,
  DEFAULT_EQUIPMENT_ITEMS,
} from '../model';
import { DEFAULT_UI_CONFIG } from '../config';
import { JointGraph } from './joint';
import { createRectangularContour } from './piece';
import { calculatePieceCutSize, type ResolvedPieceWithCutSize } from './edgeBand';
import { generateBillOfMaterials, type BillOfMaterials, type BOMHardwareItem } from './bom';
import { deriveAssemblyGauges, type AssemblyGauge } from './gauges';
import { getTemplateById } from './templates';
import { buildModularModule } from './composition/compositionEngine';
import {
  type BayContent,
  type BayGridDefinition,
  type BackingType,
  type ModularModuleDefinition,
  type TrackSize,
} from './composition/types';
import { buildWallShelving } from './wallShelves/wallShelvesBuilder';
import { type WallShelvingOutput, type WallShelvingHardwareItem } from './wallShelves/types';
import { adaptCabinetForEquipment } from './countertop/sinkCabinetAdapter';

/**
 * Maps wall shelving output pieces to resolved cut-size pieces with 3D positions and banded edges.
 */
export function mapWallShelvingPiecesToCutSizes(
  output: WallShelvingOutput,
  edgeBands: EdgeBand[],
): ResolvedPieceWithCutSize[] {
  const positions = output.placementTree.resolvePositions();
  return output.module.pieces.map((p) => {
    const cut = calculatePieceCutSize(p, edgeBands);
    const pos = positions.get(p.id) ?? { x: 0, y: 0, z: 0 };
    const bandedList = [
      cut.bandedEdges.bottom,
      cut.bandedEdges.right,
      cut.bandedEdges.top,
      cut.bandedEdges.left,
    ].filter((b): b is NonNullable<typeof b> => Boolean(b));

    return {
      ...p,
      positionMm: pos,
      dimensionsMm: {
        width: p.contour.points[1]!.x,
        height: p.contour.points[2]!.y,
      },
      cutDimensionsMm: cut.cutDimensionsMm,
      cutContour: createRectangularContour(cut.cutDimensionsMm.width, cut.cutDimensionsMm.height),
      bandedEdges: bandedList,
    };
  });
}

/**
 * Maps wall shelving hardware items (brackets, anchors, screws) to standard BOMHardwareItem entries.
 */
export function mapWallShelvingHardwareToBom(items: WallShelvingHardwareItem[]): BOMHardwareItem[] {
  return items.map((hw) => ({
    hardwareId: hw.id,
    name: hw.name,
    jointKind: hw.id === 'hw-shelf-screws' ? 'wood-screw' : 'bracket',
    count: hw.quantity,
  }));
}

/**
 * Builds the bay grid definition and normalized bay array from gridType, tracks, and bays.
 */
export function buildModularGridAndBays(
  gridType: '1-bay' | '2-bays-vertical' | '3-bays-vertical' | '2-bays-horizontal' | undefined,
  bayTracks: TrackSize[] | undefined,
  bays: BayContent[] | undefined,
): { grid: BayGridDefinition | undefined; normalizedBays: BayContent[] } {
  const isHorizontalAxis = gridType !== '2-bays-horizontal';
  const activeTracks =
    bayTracks && bayTracks.length > 1
      ? bayTracks
      : gridType === '2-bays-vertical' || gridType === '2-bays-horizontal'
      ? [
          { type: 'fractional' as const, valueFr: 1 },
          { type: 'fractional' as const, valueFr: 1 },
        ]
      : gridType === '3-bays-vertical'
      ? [
          { type: 'fractional' as const, valueFr: 1 },
          { type: 'fractional' as const, valueFr: 1 },
          { type: 'fractional' as const, valueFr: 1 },
        ]
      : undefined;

  const grid: BayGridDefinition | undefined =
    activeTracks && activeTracks.length > 1 && gridType && gridType !== '1-bay'
      ? {
          axis: isHorizontalAxis ? 'horizontal' : 'vertical',
          tracks: activeTracks,
        }
      : undefined;

  const expectedBayCount = grid ? grid.tracks.length : 1;
  const sourceBays = bays ?? [];
  const normalizedBays: BayContent[] = [];
  for (let i = 0; i < expectedBayCount; i++) {
    normalizedBays.push(sourceBays[i] ?? { type: 'empty' });
  }
  return { grid, normalizedBays };
}

/**
 * Canonical SSOT resolver for any ProjectModuleItem (wall-shelves, modular, or template).
 * Computes cut pieces, BOM (respecting pieceJointOverrides), and assembly gauges.
 */
export function resolveProjectModule(
  item: ProjectModuleItem,
  materials: Material[],
  edgeBands: EdgeBand[],
  projectConfig?: ProjectConfig | null,
  userTemplates: UserTemplate[] = [],
): { pieces: ResolvedPieceWithCutSize[]; bom: BillOfMaterials; gauges: AssemblyGauge[] } {
  const emptyResult = {
    pieces: [],
    bom: {
      moduleId: item.id,
      totalPieceCount: 0,
      totalCutAreaM2: 0,
      totalEdgeBandMeters: 0,
      totalHardwareCount: 0,
      pieces: [],
      hardware: [],
      edgeBands: [],
    },
    gauges: [],
  };

  try {
    const activeMat = materials.find((m) => m.id === item.selectedMaterialId) ?? materials[0];
    if (!activeMat) {
      return emptyResult;
    }

    const maxSpanWithoutCenter = projectConfig?.machining?.maxSpanWithoutCenterDrillMm;
    const jointStrategy = item.jointStrategy ?? projectConfig?.machining?.jointStrategy;

    if (item.templateId === 'wall-shelves') {
      const wsDefaults = DEFAULT_UI_CONFIG.defaultWallShelvesSettings;
      const ws = item.wallShelves;
      const output = buildWallShelving({
        id: item.id,
        widthMm: item.width,
        depthMm: item.depth,
        thicknessMm: typeof activeMat.thicknessMm === 'number' ? activeMat.thicknessMm : 18,
        materialId: activeMat.id,
        edgeBandId: item.selectedEdgeBandId || undefined,
        shelfCount: ws?.shelfCount ?? wsDefaults.shelfCount,
        verticalSpacingMm: ws?.verticalSpacingMm ?? wsDefaults.verticalSpacingMm,
        baseElevationYMm: ws?.baseElevationYMm ?? wsDefaults.baseElevationYMm,
        bracketType: ws?.bracketType ?? wsDefaults.bracketType,
        wallType: ws?.wallType ?? wsDefaults.wallType,
        loadCategory: ws?.loadCategory ?? wsDefaults.loadCategory,
        boundaryCondition: ws?.boundaryCondition ?? wsDefaults.boundaryCondition,
        overhangMode: ws?.overhangMode ?? wsDefaults.overhangMode,
      });
      const pieces = mapWallShelvingPiecesToCutSizes(output, edgeBands);
      const bom = generateBillOfMaterials(
        {
          moduleId: item.id,
          parameters: { width: item.width, height: item.height, depth: item.depth },
          pieces,
          joints: [],
          placementTree: output.placementTree,
          jointGraph: new JointGraph([]),
        },
        edgeBands,
        mapWallShelvingHardwareToBom(output.hardwareBOM),
        undefined,
        undefined,
        maxSpanWithoutCenter,
      );
      return { pieces, bom, gauges: [] };
    }

    if (item.isCustomModular) {
      const backingMat = materials.find((m) => m.id === item.backingsMaterialId);
      const boxMat = materials.find((m) => m.id === item.drawerBoxesMaterialId);
      const frontMat = materials.find((m) => m.id === item.frontsMaterialId);
      const { grid, normalizedBays } = buildModularGridAndBays(
        item.gridType,
        item.bayTracks as TrackSize[] | undefined,
        item.bays as BayContent[] | undefined,
      );

      const modularDef: ModularModuleDefinition = {
        id: item.id,
        carcass: {
          width: item.width,
          height: item.height,
          depth: item.depth,
          roofType: item.roofType,
          railOrientation: item.railOrientation,
          hasMiddleBrace: item.hasMiddleBrace,
          middleBraceWidthMm: item.middleBraceWidthMm,
          hasWallHangingRail: item.hasWallHangingRail,
          wallHangingRailWidthMm: item.wallHangingRailWidthMm,
          hasPlinth: item.hasPlinth,
          plinthHeightMm: item.plinthHeightMm,
          plinthSetbackMm: item.plinthSetbackMm,
          jointPriority: item.jointPriority,
          hasBacking: item.hasBacking,
          backingType: item.backingType as BackingType,
          backingThicknessMm: item.backingThicknessMm,
          backingMultiBayMode: item.backingMultiBayMode,
          isIslandCabinet: item.isIslandCabinet,
          rearStructuralRails: item.rearStructuralRails,
          rearStructuralRailsWidthMm: item.rearStructuralRailsWidthMm,
          partitionPassThroughRoof: item.partitionPassThroughRoof,
        },
        grid,
        bays: normalizedBays,
        materials: {
          carcassMaterialId: activeMat.id,
          frontsMaterialId: frontMat?.id ?? activeMat.id,
          drawerBoxesMaterialId: boxMat?.id ?? activeMat.id,
          backingsMaterialId: backingMat?.id ?? activeMat.id,
          pieceOverrides: item.pieceMaterialOverrides,
          pieceThicknessOverrides: item.pieceThicknessOverrides,
          pieceEdgeBandOverrides: item.pieceEdgeBandOverrides,
        },
        edgeBandId: item.selectedEdgeBandId || undefined,
      };

      const carcassThickness = typeof activeMat.thicknessMm === 'number' ? activeMat.thicknessMm : 18;
      const built = buildModularModule(modularDef, {
        carcassThicknessMm: carcassThickness,
        frontThicknessMm: typeof frontMat?.thicknessMm === 'number' ? frontMat.thicknessMm : carcassThickness,
        boxThicknessMm: typeof boxMat?.thicknessMm === 'number' ? boxMat.thicknessMm : carcassThickness,
        backingThicknessMm: typeof backingMat?.thicknessMm === 'number' ? backingMat.thicknessMm : item.backingThicknessMm,
        drawerBottomScrewedDeductionWidthMm: projectConfig?.hardware?.drawerBottomScrewedDeductionWidthMm,
        drawerBottomScrewedDeductionDepthMm: projectConfig?.hardware?.drawerBottomScrewedDeductionDepthMm,
        hardwareConfig: projectConfig?.hardware,
        edgeBands,
      });

      let finalPieces = built.resolvedPieces;
      if (item.countertopEnabled && item.countertopDefinition?.placements?.length) {
        const placement = item.countertopDefinition.placements[0];
        const eq = placement
          ? DEFAULT_EQUIPMENT_ITEMS.find((e) => e.id === placement.equipmentId)
          : undefined;
        if (eq && placement) {
          const adapted = adaptCabinetForEquipment(finalPieces, eq, placement, 0);
          finalPieces = adapted.cabinetPieces as ResolvedPieceWithCutSize[];
        }
      }

      const bom = generateBillOfMaterials(
        {
          moduleId: item.id,
          parameters: { width: item.width, height: item.height, depth: item.depth },
          pieces: finalPieces,
          joints: built.module.joints,
          placementTree: built.placementTree,
          jointGraph: new JointGraph(built.module.joints),
        },
        edgeBands,
        undefined,
        jointStrategy,
        item.pieceJointOverrides,
        maxSpanWithoutCenter,
      );

      const gauges = deriveAssemblyGauges(
        { pieces: finalPieces, joints: built.module.joints },
        projectConfig?.machining,
      );

      return { pieces: finalPieces, bom, gauges };
    }

    const template = getTemplateById(item.templateId, userTemplates);
    const built = template.build(
      { width: item.width, height: item.height, depth: item.depth },
      activeMat,
      edgeBands,
      item.selectedEdgeBandId || undefined,
      projectConfig ?? undefined,
    );

    const bom = generateBillOfMaterials(
      {
        moduleId: item.id,
        parameters: { width: item.width, height: item.height, depth: item.depth },
        pieces: built.resolvedPieces,
        joints: built.module.joints,
        placementTree: built.placementTree,
        jointGraph: new JointGraph(built.module.joints),
      },
      edgeBands,
      undefined,
      jointStrategy,
      item.pieceJointOverrides,
      maxSpanWithoutCenter,
    );

    const gauges = deriveAssemblyGauges(
      { pieces: built.resolvedPieces, joints: built.module.joints },
      projectConfig?.machining,
    );

    return { pieces: built.resolvedPieces, bom, gauges };
  } catch {
    return emptyResult;
  }
}
