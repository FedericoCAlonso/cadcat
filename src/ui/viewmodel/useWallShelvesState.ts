import { useState, useCallback, useMemo } from 'react';
import type { Material, ProjectModuleItem } from '../../model';
import { DEFAULT_UI_CONFIG } from '../../config';
import {
  type BracketType,
  type WallType,
  type LoadCategory,
  type BoundaryCondition,
  type OverhangMode,
  type WallShelvingDefinition,
  type WallShelvingOutput,
  buildWallShelving,
} from '../../resolver';

export interface UseWallShelvesStateParams {
  activeModuleId: string;
  selectedTemplateId: string;
  activeMaterial: Material | undefined;
  activeMaterialThicknessMm: number;
  selectedEdgeBandId: string;
  width: number;
  depth: number;
  setHeight: (height: number) => void;
}

export function useWallShelvesState({
  activeModuleId,
  selectedTemplateId,
  activeMaterial,
  activeMaterialThicknessMm,
  selectedEdgeBandId,
  width,
  depth,
  setHeight,
}: UseWallShelvesStateParams) {
  const wsDefaults = DEFAULT_UI_CONFIG.defaultWallShelvesSettings;

  const [wallShelvesBracketType, setWallShelvesBracketType] = useState<BracketType>(wsDefaults.bracketType);
  const [wallShelvesWallType, setWallShelvesWallType] = useState<WallType>(wsDefaults.wallType);
  const [wallShelvesLoadCategory, setWallShelvesLoadCategory] = useState<LoadCategory>(wsDefaults.loadCategory);
  const [wallShelvesBoundaryCondition, setWallShelvesBoundaryCondition] = useState<BoundaryCondition>(wsDefaults.boundaryCondition);
  const [wallShelvesOverhangMode, setWallShelvesOverhangMode] = useState<OverhangMode>(wsDefaults.overhangMode);
  const [wallShelvesShelfCount, setWallShelvesShelfCountState] = useState<number>(wsDefaults.shelfCount);
  const [wallShelvesVerticalSpacingMm, setWallShelvesVerticalSpacingMmState] = useState<number>(wsDefaults.verticalSpacingMm);
  const [wallShelvesBaseElevationYMm, setWallShelvesBaseElevationYMm] = useState<number>(wsDefaults.baseElevationYMm);

  const applyWallShelvesSettings = useCallback((ws?: ProjectModuleItem['wallShelves']) => {
    const d = DEFAULT_UI_CONFIG.defaultWallShelvesSettings;
    setWallShelvesBracketType(ws?.bracketType ?? d.bracketType);
    setWallShelvesWallType(ws?.wallType ?? d.wallType);
    setWallShelvesLoadCategory(ws?.loadCategory ?? d.loadCategory);
    setWallShelvesBoundaryCondition(ws?.boundaryCondition ?? d.boundaryCondition);
    setWallShelvesOverhangMode(ws?.overhangMode ?? d.overhangMode);
    setWallShelvesShelfCountState(ws?.shelfCount ?? d.shelfCount);
    setWallShelvesVerticalSpacingMmState(ws?.verticalSpacingMm ?? d.verticalSpacingMm);
    setWallShelvesBaseElevationYMm(ws?.baseElevationYMm ?? d.baseElevationYMm);
  }, []);

  const setWallShelvesShelfCount = useCallback(
    (count: number) => {
      const validCount = Math.max(1, Math.min(8, Math.round(count)));
      setWallShelvesShelfCountState(validCount);
      setHeight((validCount - 1) * wallShelvesVerticalSpacingMm + activeMaterialThicknessMm);
    },
    [wallShelvesVerticalSpacingMm, activeMaterialThicknessMm, setHeight],
  );

  const setWallShelvesVerticalSpacingMm = useCallback(
    (spacing: number) => {
      const validSpacing = Math.max(150, Math.min(800, Math.round(spacing)));
      setWallShelvesVerticalSpacingMmState(validSpacing);
      setHeight((wallShelvesShelfCount - 1) * validSpacing + activeMaterialThicknessMm);
    },
    [wallShelvesShelfCount, activeMaterialThicknessMm, setHeight],
  );

  const wallShelvingDefinition = useMemo<WallShelvingDefinition | null>(() => {
    if (selectedTemplateId !== 'wall-shelves' || !activeMaterial) return null;
    return {
      id: activeModuleId,
      widthMm: width,
      depthMm: depth,
      thicknessMm: activeMaterialThicknessMm,
      shelfCount: wallShelvesShelfCount,
      verticalSpacingMm: wallShelvesVerticalSpacingMm,
      bracketType: wallShelvesBracketType,
      wallType: wallShelvesWallType,
      loadCategory: wallShelvesLoadCategory,
      boundaryCondition: wallShelvesBoundaryCondition,
      overhangMode: wallShelvesOverhangMode,
      materialId: activeMaterial.id,
      edgeBandId: selectedEdgeBandId || undefined,
      baseElevationYMm: wallShelvesBaseElevationYMm,
    };
  }, [
    activeModuleId,
    selectedTemplateId,
    activeMaterial,
    activeMaterialThicknessMm,
    width,
    depth,
    wallShelvesShelfCount,
    wallShelvesVerticalSpacingMm,
    wallShelvesBracketType,
    wallShelvesWallType,
    wallShelvesLoadCategory,
    wallShelvesBoundaryCondition,
    wallShelvesOverhangMode,
    selectedEdgeBandId,
    wallShelvesBaseElevationYMm,
  ]);

  const wallShelvingOutput = useMemo<WallShelvingOutput | null>(() => {
    if (!wallShelvingDefinition) return null;
    return buildWallShelving(wallShelvingDefinition);
  }, [wallShelvingDefinition]);

  return {
    wallShelvesBracketType,
    wallShelvesWallType,
    wallShelvesLoadCategory,
    wallShelvesBoundaryCondition,
    wallShelvesOverhangMode,
    wallShelvesShelfCount,
    wallShelvesVerticalSpacingMm,
    wallShelvesBaseElevationYMm,
    wallShelvingDefinition,
    wallShelvingOutput,
    applyWallShelvesSettings,
    setWallShelvesBracketType,
    setWallShelvesWallType,
    setWallShelvesLoadCategory,
    setWallShelvesBoundaryCondition,
    setWallShelvesOverhangMode,
    setWallShelvesShelfCount,
    setWallShelvesVerticalSpacingMm,
    setWallShelvesBaseElevationYMm,
  };
}
