import { useState, useEffect, useRef, lazy, Suspense, type ReactElement } from 'react';
import './theme.css';
import { useModuleViewModel } from './useModuleViewModel';
import { ModuleForm } from './ModuleForm';
import { Viewport3D } from './Viewport3D';
import { ErrorBoundary } from './ErrorBoundary';
import { forcePurgeCacheAndReload } from '../registerServiceWorker';
import { APP_VERSION } from '../version';
import { useTheme } from './useTheme';
import { ThemeToggle } from './ThemeToggle';
import { triggerHaptic } from './haptics';

const PieceListView = lazy(() =>
  import('./PieceListView').then((m) => ({ default: m.PieceListView })),
);
const MachiningSheetView = lazy(() =>
  import('./MachiningSheetView').then((m) => ({ default: m.MachiningSheetView })),
);
const ProjectSettingsView = lazy(() =>
  import('./ProjectSettingsView').then((m) => ({ default: m.ProjectSettingsView })),
);
const AssemblySheetView = lazy(() =>
  import('./AssemblySheetView').then((m) => ({ default: m.AssemblySheetView })),
);
const CatalogManagerView = lazy(() =>
  import('./CatalogManagerView').then((m) => ({ default: m.CatalogManagerView })),
);
const MachiningEditorModal = lazy(() =>
  import('./MachiningEditorModal').then((m) => ({ default: m.MachiningEditorModal })),
);
const CountertopEditorView = lazy(() =>
  import('./CountertopEditorView').then((m) => ({ default: m.CountertopEditorView })),
);

export type TabletSheetSnap = 'collapsed' | 'middle' | 'full';

/**
 * Main application View component.
 * Implements Google Material Design 3 (M3) layout and MVVM pattern.
 */
export function App(): ReactElement {
  const vm = useModuleViewModel();
  const { themeMode, effectiveTheme, setThemeMode } = useTheme();
  const [machiningPieceId, setMachiningPieceId] = useState<string | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [tabletSheetSnap, setTabletSheetSnap] = useState<TabletSheetSnap>('collapsed');
  const dragStartYRef = useRef<number | null>(null);
  const dragStartSnapRef = useRef<TabletSheetSnap>('collapsed');

  const handleHandlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStartYRef.current = e.clientY;
    dragStartSnapRef.current = tabletSheetSnap;
    try {
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // In tests or non-supporting environments
    }
  };

  const handleHandlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return;
    const deltaY = e.clientY - dragStartYRef.current;
    const startSnap = dragStartSnapRef.current;
    dragStartYRef.current = null;

    const threshold = 40;
    if (deltaY < -threshold) {
      // Dragging upward -> expand
      if (startSnap === 'collapsed') setTabletSheetSnap('middle');
      else if (startSnap === 'middle') setTabletSheetSnap('full');
    } else if (deltaY > threshold) {
      // Dragging downward -> collapse
      if (startSnap === 'full') setTabletSheetSnap('middle');
      else if (startSnap === 'middle') setTabletSheetSnap('collapsed');
    }
  };

  const isDesignTab = vm.activeTab === '3d' || vm.activeTab === 'form';

  useEffect(() => {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.getRegistration().then((reg) => {
        if (!reg) return;
        reg.addEventListener('updatefound', () => {
          const newWorker = reg.installing;
          if (newWorker) {
            newWorker.addEventListener('statechange', () => {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                setUpdateAvailable(true);
              }
            });
          }
        });
      });
    }
  }, []);

  const [isMoreSheetOpen, setIsMoreSheetOpen] = useState<boolean>(false);

  const logoFileName = effectiveTheme === 'dark' ? 'cadcat-icon-dark.svg' : 'cadcat-icon-light.svg';
  const logoUrl = `${import.meta.env?.BASE_URL || '/'}icons/${logoFileName}`;

  return (
    <div className="app-wrapper">
      <header className="m3-top-app-bar">
          <div className="m3-top-app-bar__inner">
            <div className="m3-top-app-bar__brand">
              <img
                src={logoUrl}
                alt="CadCat Icon"
                width="34"
                height="34"
                style={{
                  borderRadius: '8px',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.18)',
                  flexShrink: 0,
                  imageRendering: 'pixelated',
                }}
              />
              <div className="m3-top-app-bar__titles">
                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.25rem 0.45rem' }}>
                  <h1 className="m3-top-app-bar__title">CadCat</h1>
                  <span className="m3-badge m3-badge--neutral" style={{ fontSize: '0.65rem', padding: '0.1rem 0.45rem', fontWeight: 600 }}>
                    Taller CAD
                  </span>
                </div>
                <p className="m3-top-app-bar__subtitle">
                  <span>Diseño paramétrico y despiece de muebles para taller.</span>
                  <span className="visually-hidden"> Furniture design progressive web application.</span>
                </p>
              </div>
            </div>

            <nav aria-label="Navegación principal" className="m3-tabs">
              <button
                type="button"
                className={`m3-tab-button ${vm.activeTab === '3d' || vm.activeTab === 'form' ? 'active' : ''}`}
                onClick={() => vm.setActiveTab('3d')}
              >
                <span aria-hidden="true">🧊 </span>
                <span>Vista 3D</span>
                <span className="visually-hidden"> 3D Viewport</span>
              </button>
              <button
                type="button"
                className={`m3-tab-button ${vm.activeTab === 'pieces' ? 'active' : ''}`}
                onClick={() => vm.setActiveTab('pieces')}
              >
                <span aria-hidden="true">📋 </span>
                <span>Despiece</span>
                <span className="visually-hidden"> Piece List</span>
              </button>
              <button
                type="button"
                className={`m3-tab-button ${vm.activeTab === 'machining' ? 'active' : ''}`}
                onClick={() => vm.setActiveTab('machining')}
              >
                <span aria-hidden="true">🛠️ </span>
                <span>Mecanizado</span>
              </button>
              <button
                type="button"
                className={`m3-tab-button ${vm.activeTab === 'assembly' ? 'active' : ''}`}
                onClick={() => vm.setActiveTab('assembly')}
              >
                <span aria-hidden="true">📖 </span>
                <span>Guía de Armado</span>
                <span className="visually-hidden"> Assembly Guide</span>
              </button>
              <button
                type="button"
                className={`m3-tab-button ${vm.activeTab === 'countertop' ? 'active' : ''}`}
                onClick={() => vm.setActiveTab('countertop')}
              >
                <span aria-hidden="true">🪨 </span>
                <span>Mesada</span>
                <span className="visually-hidden"> Countertop and Stone Shop Drawing</span>
              </button>
              <button
                type="button"
                className={`m3-tab-button ${vm.activeTab === 'catalogs' ? 'active' : ''}`}
                onClick={() => vm.setActiveTab('catalogs')}
              >
                <span aria-hidden="true">🗄️ </span>
                <span>Catálogos</span>
              </button>
              <button
                type="button"
                className={`m3-tab-button ${vm.activeTab === 'settings' ? 'active' : ''}`}
                onClick={() => vm.setActiveTab('settings')}
              >
                <span aria-hidden="true">⚙️ </span>
                <span>Configuración</span>
              </button>
            </nav>

            <div className="m3-top-app-bar__actions">
              {vm.persistenceStatus !== 'idle' && (
                vm.persistenceStatus === 'error' ? (
                  <button
                    type="button"
                    className="persistence-status-pill persistence-status-pill--error"
                    onClick={() => void vm.retryPersist()}
                    title={vm.persistenceError || 'Error al guardar en base local. Toca para reintentar.'}
                    aria-live="polite"
                  >
                    ⚠️ Reintentar guardado
                  </button>
                ) : (
                  <span
                    className={`persistence-status-pill persistence-status-pill--${vm.persistenceStatus}`}
                    aria-live="polite"
                    title={
                      vm.lastSavedAt
                        ? `Último guardado automático: ${new Date(vm.lastSavedAt).toLocaleTimeString()}`
                        : 'Auto-guardado local activo'
                    }
                  >
                    {vm.persistenceStatus === 'saving'
                      ? '⏳ Guardando…'
                      : vm.persistenceStatus === 'pending'
                        ? '● Cambios…'
                        : '✓ Guardado'}
                  </span>
                )
              )}
              <ThemeToggle
                themeMode={themeMode}
                effectiveTheme={effectiveTheme}
                onThemeChange={setThemeMode}
              />
              <span className="m3-top-app-bar__version">
                {`v${APP_VERSION}`}
              </span>
            </div>
          </div>
        </header>

      <main className="m3-container">
        {vm.isLoading && (
          <p className="loading-state">
            <span>Cargando catálogos de base de datos...</span>
            <span className="visually-hidden"> Loading catalogs from database...</span>
          </p>
        )}
        {vm.error && <p className="error-state" role="alert">{vm.error}</p>}
        {vm.statusMessage && <p className="status-message">{vm.statusMessage}</p>}
        {updateAvailable && (
          <div className="m3-banner m3-banner--warning" role="alert" style={{ margin: '0 0 1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <span>{`🎉 ¡Nueva versión de CadCat disponible (v${APP_VERSION})!`}</span>
            <button
              type="button"
              className="m3-button m3-button--primary"
              style={{ padding: '0.3rem 0.75rem', fontSize: '0.85rem' }}
              onClick={() => void forcePurgeCacheAndReload()}
            >
              Actualizar ahora
            </button>
          </div>
        )}

        {!vm.isLoading && (
          <div
            className={`layout-grid ${isDesignTab && !isSidebarCollapsed ? 'layout-grid--two-col' : 'layout-grid--single-col'}`}
            data-mobile-view={vm.activeTab === 'form' ? 'form' : 'workspace'}
          >
            {isDesignTab && !isSidebarCollapsed && (
              <aside
                aria-label="Module Parameters"
                className={`layout-aside tablet-bottom-sheet tablet-bottom-sheet--${tabletSheetSnap}`}
              >
                {/* Tablet bottom sheet drag handle and snap toggles (600px - 1023px) */}
                <div
                  className="tablet-bottom-sheet-handle-bar"
                  role="group"
                  aria-label="Controles de altura del panel: Plegar, Medio o Completo"
                  onPointerDown={handleHandlePointerDown}
                  onPointerUp={handleHandlePointerUp}
                >
                  <div className="tablet-bottom-sheet-pill" />
                  <div className="tablet-bottom-sheet-snap-controls">
                    <button
                      type="button"
                      className={`m3-btn m3-btn--small ${tabletSheetSnap === 'collapsed' ? 'm3-btn--primary is-active' : 'm3-btn--tonal'}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setTabletSheetSnap('collapsed');
                      }}
                      title="Plegar panel (mostrar resumen y cabecera)"
                      aria-label="Plegar panel a resumen"
                    >
                      Plegar
                    </button>
                    <button
                      type="button"
                      className={`m3-btn m3-btn--small ${tabletSheetSnap === 'middle' ? 'm3-btn--primary is-active' : 'm3-btn--tonal'}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setTabletSheetSnap('middle');
                      }}
                      title="Panel a media altura (visor y controles simultáneos)"
                      aria-label="Panel a media pantalla"
                    >
                      Medio
                    </button>
                    <button
                      type="button"
                      className={`m3-btn m3-btn--small ${tabletSheetSnap === 'full' ? 'm3-btn--primary is-active' : 'm3-btn--tonal'}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setTabletSheetSnap('full');
                      }}
                      title="Expandir panel a pantalla completa"
                      aria-label="Expandir panel completo"
                    >
                      Completo
                    </button>
                  </div>
                </div>

                <div className="layout-aside__collapse-bar">
                  <button
                    type="button"
                    className="m3-button m3-button--text"
                    onClick={() => setIsSidebarCollapsed(true)}
                    title="Ocultar panel lateral para ampliar la vista 3D"
                    aria-label="Ocultar panel de parámetros"
                    style={{ fontSize: '0.8rem', padding: '0.2rem 0.5rem', minHeight: '30px' }}
                  >
                    <span>◀ Ocultar panel</span>
                  </button>
                </div>
                <ModuleForm
                project={vm.project}
                projectModules={vm.projectModules}
                activeModuleId={vm.activeModuleId}
                onSetActiveModule={vm.setActiveModule}
                onAddProjectModule={vm.addProjectModule}
                onDuplicateProjectModule={vm.duplicateProjectModule}
                onRemoveProjectModule={vm.removeProjectModule}
                onUpdateProjectModuleQuantity={vm.updateProjectModuleQuantity}
                onUpdateProjectModuleName={vm.updateProjectModuleName}
                onSaveProject={() => void vm.saveProject()}
                projectScope={vm.projectScope}
                onProjectScopeChange={vm.setProjectScope}
                width={vm.width}
                height={vm.height}
                depth={vm.depth}
                templates={vm.templates}
                selectedTemplateId={vm.selectedTemplateId}
                materials={vm.materials}
                standardThicknessesMm={vm.projectConfig?.hardware?.standardThicknessesMm}
                edgeBands={vm.edgeBands}
                selectedMaterialId={vm.selectedMaterialId}
                selectedEdgeBandId={vm.selectedEdgeBandId}
                isSaving={vm.isSaving}
                onWidthChange={vm.setWidth}
                onHeightChange={vm.setHeight}
                onDepthChange={vm.setDepth}
                onTemplateChange={vm.setSelectedTemplateId}
                onMaterialChange={vm.setSelectedMaterialId}
                onEdgeBandChange={vm.setSelectedEdgeBandId}
                onSave={() => void vm.saveModule()}
                onExportCsv={vm.exportCsv}
                onExportPdf={vm.exportPdf}
                bom={vm.bom}
                consolidatedBom={vm.consolidatedBom}
                cost={vm.cost}
                consolidatedCost={vm.consolidatedCost}
                isCostCalculating={vm.isCostCalculating}
                onSaveUserTemplate={vm.saveCurrentUserTemplate}
                onDeleteUserTemplate={vm.deleteUserTemplate}
                roofType={vm.roofType}
                jointPriority={vm.jointPriority}
                hasBacking={vm.hasBacking}
                gridType={vm.gridType}
                bayTracks={vm.bayTracks}
                bayBoxes={vm.bayBoxes}
                bays={vm.bays}
                activeBayIndex={vm.activeBayIndex}
                frontsMaterialId={vm.frontsMaterialId}
                drawerBoxesMaterialId={vm.drawerBoxesMaterialId}
                backingsMaterialId={vm.backingsMaterialId}
                onRoofTypeChange={vm.setRoofType}
                onJointPriorityChange={vm.setJointPriority}
                onHasBackingChange={vm.setHasBacking}
                onGridTypeChange={vm.setGridType}
                onBayTracksChange={vm.setBayTracks}
                onActiveBayIndexChange={vm.setActiveBayIndex}
                onBayContentTypeChange={vm.setBayContentType}
                onBayContentChange={vm.setBayContent}
                onAddShelf={vm.addShelf}
                onRemoveShelf={vm.removeShelf}
                onShelfTypeChange={vm.setShelfType}
                onShelfAntiSagChange={vm.setShelfAntiSag}
                onShelfTracksChange={vm.setShelfTracks}
                onShelfHasDoorsChange={vm.setShelfHasDoors}
                onShelfDoorCountChange={vm.setShelfDoorCount}
                onShelfDoorMountTypeChange={vm.setShelfDoorMountType}
                onShelfDoorHingeSideChange={vm.setShelfDoorHingeSide}
                onAddDrawer={vm.addDrawer}
                onRemoveDrawer={vm.removeDrawer}
                onDrawerFrontMountChange={vm.setDrawerFrontMount}
                onDrawerSlideTypeChange={vm.setDrawerSlideType}
                onDrawerTracksChange={vm.setDrawerTracks}
                onDrawerGapChange={vm.setDrawerGap}
                onDrawerTransomsChange={vm.setDrawerTransoms}
                onDrawerTypeChange={vm.setDrawerType}
                onDrawerBottomMountChange={vm.setDrawerBottomMount}
                onDrawerTopPullGapChange={vm.setDrawerTopPullGap}
                onDrawerBoxSideHeightOffsetChange={vm.setDrawerBoxSideHeightOffset}
                onDrawerSlideClearanceChange={vm.setDrawerSlideClearance}
                partitionPassThroughRoof={vm.partitionPassThroughRoof}
                onPartitionPassThroughRoofChange={vm.setPartitionPassThroughRoof}
                structuralSpanWarnings={vm.structuralSpanWarnings}
                maxDrawerSpanMm={vm.projectConfig?.hardware?.maxDrawerSpanMm ?? 900}
                onDoorCountChange={vm.setDoorCount}
                onDoorMountTypeChange={vm.setDoorMountType}
                onDoorInteriorShelvesCountChange={vm.setDoorInteriorShelvesCount}
                onDoorShelfTypeChange={vm.setDoorShelfType}
                onBifoldDirectionChange={vm.setBifoldDirection}
                backingType={vm.backingType}
                backingThicknessMm={vm.backingThicknessMm}
                isIslandCabinet={vm.isIslandCabinet}
                rearStructuralRails={vm.rearStructuralRails}
                rearStructuralRailsWidthMm={vm.rearStructuralRailsWidthMm}
                onBackingTypeChange={vm.setBackingType}
                onBackingThicknessChange={vm.setBackingThicknessMm}
                onIsIslandCabinetChange={vm.setIsIslandCabinet}
                onRearStructuralRailsChange={vm.setRearStructuralRails}
                onRearStructuralRailsWidthChange={vm.setRearStructuralRailsWidthMm}
                onFrontsMaterialChange={vm.setFrontsMaterialId}
                onDrawerBoxesMaterialChange={vm.setDrawerBoxesMaterialId}
                onBackingsMaterialChange={vm.setBackingsMaterialId}
                jointStrategy={vm.jointStrategy}
                onJointStrategyChange={vm.setJointStrategy}
                railOrientation={vm.railOrientation}
                onRailOrientationChange={vm.setRailOrientation}
                hasMiddleBrace={vm.hasMiddleBrace}
                onHasMiddleBraceChange={vm.setHasMiddleBrace}
                middleBraceWidthMm={vm.middleBraceWidthMm}
                onMiddleBraceWidthChange={vm.setMiddleBraceWidthMm}
                hasWallHangingRail={vm.hasWallHangingRail}
                onHasWallHangingRailChange={vm.setHasWallHangingRail}
                wallHangingRailWidthMm={vm.wallHangingRailWidthMm}
                onWallHangingRailWidthChange={vm.setWallHangingRailWidthMm}
                hasPlinth={vm.hasPlinth}
                onHasPlinthChange={vm.setHasPlinth}
                plinthHeightMm={vm.plinthHeightMm}
                onPlinthHeightChange={vm.setPlinthHeightMm}
                plinthSetbackMm={vm.plinthSetbackMm}
                onPlinthSetbackChange={vm.setPlinthSetbackMm}
                wallShelvesBracketType={vm.wallShelvesBracketType}
                wallShelvesWallType={vm.wallShelvesWallType}
                wallShelvesLoadCategory={vm.wallShelvesLoadCategory}
                wallShelvesBoundaryCondition={vm.wallShelvesBoundaryCondition}
                wallShelvesOverhangMode={vm.wallShelvesOverhangMode}
                wallShelvesShelfCount={vm.wallShelvesShelfCount}
                wallShelvesVerticalSpacingMm={vm.wallShelvesVerticalSpacingMm}
                wallShelvesBaseElevationYMm={vm.wallShelvesBaseElevationYMm}
                wallShelvingOutput={vm.wallShelvingOutput}
                onWallShelvesBracketTypeChange={vm.setWallShelvesBracketType}
                onWallShelvesWallTypeChange={vm.setWallShelvesWallType}
                onWallShelvesLoadCategoryChange={vm.setWallShelvesLoadCategory}
                onWallShelvesBoundaryConditionChange={vm.setWallShelvesBoundaryCondition}
                onWallShelvesOverhangModeChange={vm.setWallShelvesOverhangMode}
                onWallShelvesShelfCountChange={vm.setWallShelvesShelfCount}
                onWallShelvesVerticalSpacingMmChange={vm.setWallShelvesVerticalSpacingMm}
                onWallShelvesBaseElevationYMmChange={vm.setWallShelvesBaseElevationYMm}
                activePieceId={vm.selectedPieceId}
                onSelectPiece={vm.setSelectedPieceId}
                pieces={vm.resolvedPieces}
                pieceMaterialOverrides={vm.pieceMaterialOverrides}
                pieceThicknessOverrides={vm.pieceThicknessOverrides}
                pieceEdgeBandOverrides={vm.pieceEdgeBandOverrides}
                pieceJointOverrides={vm.pieceJointOverrides}
                onSetPieceMaterial={vm.setPieceMaterial}
                onSetPieceThickness={vm.setPieceThickness}
                onSetPieceEdgeBands={vm.setPieceEdgeBands}
                onSetPieceJointOverride={vm.setPieceJointOverride}
                onOpenMachiningModal={(id) => setMachiningPieceId(id)}
                kinematicMechanisms={vm.kinematicMechanisms}
                kinematicsState={vm.kinematicsState}
                onMechanismOpenRatioChange={vm.setMechanismOpenRatio}
                shelfDeflections={vm.shelfDeflections}
                machiningSheets={vm.machiningSheets}
                onView3dClick={() => vm.setActiveTab('3d')}
                onViewAssemblyClick={() => vm.setActiveTab('assembly')}
                isMobile={vm.isOneHandDevice}
              />
              </aside>
            )}

          <section aria-label="Module Visualization" className="layout-main">
            {isDesignTab && isSidebarCollapsed && (
              <button
                type="button"
                className="m3-button m3-button--filled layout-expand-sidebar-btn"
                onClick={() => setIsSidebarCollapsed(false)}
                title="Mostrar panel de parámetros"
                aria-label="Mostrar panel de parámetros"
              >
                <span>📐 Parámetros</span>
              </button>
            )}
            {(vm.activeTab === '3d' || vm.activeTab === 'form') && (
              <ErrorBoundary
                fallbackTitle="Error en el Visor 3D"
                fallbackDescription="No se pudo inicializar o actualizar la vista 3D (WebGL). Podés seguir editando parámetros, guardando y exportando."
              >
                <Viewport3D
                  boxes={vm.spatialBoxes}
                  bounds={vm.spatialBounds}
                  pieces={vm.resolvedPieces}
                  explodedRatio={vm.explodedRatio}
                  onExplodedRatioChange={vm.setExplodedRatio}
                  selectedPieceId={vm.selectedPieceId}
                  onSelectPiece={vm.setSelectedPieceId}
                  shelfDeflections={vm.shelfDeflections}
                  pieceJointOverrides={vm.pieceJointOverrides}
                  onSetPieceJointOverride={vm.setPieceJointOverride}
                  defaultJointStrategy={vm.jointStrategy}
                  kinematicBoxes={vm.kinematicBoxes}
                  kinematicMechanisms={vm.kinematicMechanisms}
                  kinematicsState={vm.kinematicsState}
                  onMechanismOpenRatioChange={vm.setMechanismOpenRatio}
                  materials={vm.materials}
                  edgeBands={vm.edgeBands}
                  pieceMaterialOverrides={vm.pieceMaterialOverrides}
                  pieceThicknessOverrides={vm.pieceThicknessOverrides}
                  pieceEdgeBandOverrides={vm.pieceEdgeBandOverrides}
                  onSetPieceMaterial={vm.setPieceMaterial}
                  onSetPieceThickness={vm.setPieceThickness}
                  onSetPieceEdgeBands={vm.setPieceEdgeBands}
                  onOpenMachiningModal={(id) => setMachiningPieceId(id)}
                  machiningSheets={vm.machiningSheets}
                  countertopCalculation={vm.countertopCalculation}
                  effectiveTheme={effectiveTheme}
                  moduleId={vm.activeModuleId}
                />
              </ErrorBoundary>
            )}

            <ErrorBoundary fallbackTitle="Error en esta sección">
              <Suspense fallback={<p className="loading-state">Cargando vista...</p>}>
                {vm.activeTab === 'machining' && (
                  <MachiningSheetView
                    sheets={vm.machiningSheets}
                    selectedPieceId={vm.selectedMachiningPieceId}
                    onSelectPiece={vm.setSelectedMachiningPieceId}
                    onExportPdf={vm.exportMachiningPdf}
                    onExportDxf={vm.exportMachiningDxf}
                  />
                )}

                {vm.activeTab === 'pieces' && (
                  <PieceListView
                    pieces={vm.projectScope === 'all-modules' ? vm.consolidatedPieces : vm.resolvedPieces}
                    projectScope={vm.projectScope}
                    onProjectScopeChange={vm.setProjectScope}
                    projectModulesCount={vm.projectModules.length}
                    currentModuleName={vm.projectModules.find((m) => m.id === vm.activeModuleId)?.name ?? 'Módulo Actual'}
                    activeModuleQuantity={vm.projectModules.find((m) => m.id === vm.activeModuleId)?.quantity ?? 1}
                    shelfDeflections={vm.shelfDeflections}
                    selectedPieceId={vm.selectedPieceId}
                    onSelectPiece={vm.setSelectedPieceId}
                    pieceJointOverrides={vm.pieceJointOverrides}
                    onSetPieceJointOverride={vm.setPieceJointOverride}
                    defaultJointStrategy={vm.jointStrategy}
                    materials={vm.materials}
                    edgeBands={vm.edgeBands}
                    pieceMaterialOverrides={vm.pieceMaterialOverrides}
                    pieceThicknessOverrides={vm.pieceThicknessOverrides}
                    pieceEdgeBandOverrides={vm.pieceEdgeBandOverrides}
                    onSetPieceMaterial={vm.setPieceMaterial}
                    onSetPieceThickness={vm.setPieceThickness}
                    onSetPieceEdgeBands={vm.setPieceEdgeBands}
                    onOpenMachiningModal={(id) => setMachiningPieceId(id)}
                    onExportMachiningPdf={vm.exportMachiningPdf}
                    onExportMachiningDxf={vm.exportMachiningDxf}
                    enablePieceLabels={vm.projectConfig?.features?.enablePieceLabels ?? true}
                    orderId={vm.projectConfig?.projectId ?? 'ORD-001'}
                    clientName={vm.project?.clientName ?? vm.projectConfig?.clientName ?? 'Cliente Taller'}
                    projectName={vm.project?.name ?? vm.projectConfig?.projectName ?? 'Proyecto CadCat'}
                    moduleId={vm.activeModuleId}
                    machiningList={vm.pieceMachiningList}
                    commercialQuote={vm.commercialQuote}
                    commercialQuoteConfig={vm.commercialQuoteConfig}
                    onUpdateCommercialQuoteConfig={vm.updateCommercialQuoteConfig}
                    onExportCommercialQuotePdf={vm.exportCommercialQuotePdf}
                    onExportPlacacentroCsv={vm.exportPlacacentroCsv}
                    onExportShoppingListCsv={vm.exportShoppingListCsv}
                    onExportShoppingListPdf={vm.exportShoppingListPdf}
                  />
                )}

                {vm.activeTab === 'assembly' && (
                  <AssemblySheetView
                    assemblySheet={vm.assemblySheet}
                    pieces={vm.resolvedPieces}
                    spatialBoxes={vm.spatialBoxes}
                    spatialBounds={vm.spatialBounds}
                    explodedRatio={vm.explodedRatio}
                    onExplodedRatioChange={vm.setExplodedRatio}
                    wallShelvingOutput={vm.wallShelvingOutput}
                    wallShelvingDefinition={vm.wallShelvingDefinition}
                    onExportPdf={vm.exportAssemblyPdf}
                    selectedPieceId={vm.selectedPieceId}
                    onSelectPiece={vm.setSelectedPieceId}
                  />
                )}

                {vm.activeTab === 'countertop' && (
                  <CountertopEditorView
                    countertopEnabled={vm.countertopEnabled}
                    onToggleCountertop={vm.setCountertopEnabled}
                    countertopCalculation={vm.countertopCalculation}
                    countertopDefinition={vm.countertopDefinition}
                    countertopMaterials={vm.countertopMaterials}
                    equipmentCatalog={vm.equipmentCatalog}
                    selectedMaterialId={vm.countertopMaterialId}
                    onSelectMaterial={vm.setCountertopMaterialId}
                    selectedEquipmentId={vm.selectedEquipmentId}
                    onSelectEquipment={vm.setSelectedEquipmentId}
                    sinkDrawerAdaptation={vm.sinkDrawerAdaptation}
                    onSelectSinkDrawerAdaptation={vm.setSinkDrawerAdaptation}
                    frontRailOrientation={vm.countertopFrontRailOrientation}
                    onSelectFrontRailOrientation={vm.setCountertopFrontRailOrientation}
                    frontOverhangMm={vm.countertopFrontOverhangMm}
                    onFrontOverhangChange={vm.setCountertopFrontOverhangMm}
                    edgeFinish={vm.countertopEdgeFinish}
                    onEdgeFinishChange={vm.setCountertopEdgeFinish}
                    hasBacksplash={vm.countertopHasBacksplash}
                    onToggleBacksplash={vm.setCountertopHasBacksplash}
                    backsplashHeightMm={vm.countertopBacksplashHeightMm}
                    onBacksplashHeightChange={vm.setCountertopBacksplashHeightMm}
                    onExportPdf={vm.exportMarmoleriaPdfReport}
                  />
                )}

                {vm.activeTab === 'settings' && (
                  <ProjectSettingsView
                    config={vm.projectConfig}
                    isSaving={vm.isSaving}
                    onUpdateConfig={vm.updateProjectConfig}
                    onSaveConfig={() => void vm.saveProjectConfig()}
                    onExportConfig={vm.exportProjectConfigFile}
                    onImportConfigFile={(file) => void vm.importProjectConfigFile(file)}
                    onExportFullBackup={(preferShare) => void vm.exportFullBackup(preferShare)}
                    onImportFullBackupFile={(file) => void vm.importFullBackupFile(file)}
                    onResetConfig={() => void vm.resetProjectConfigToDefaults()}
                    materials={vm.materials}
                    edgeBands={vm.edgeBands}
                    hardware={vm.hardware}
                    onSaveMaterial={vm.saveMaterial}
                    onDeleteMaterial={vm.deleteMaterial}
                    onSaveEdgeBand={vm.saveEdgeBand}
                    onDeleteEdgeBand={vm.deleteEdgeBand}
                    onSaveHardware={vm.saveHardware}
                    onDeleteHardware={vm.deleteHardware}
                    onResetCatalogs={vm.resetCatalogs}
                    onForcePurgeCacheAndReload={forcePurgeCacheAndReload}
                    persistenceStatus={vm.persistenceStatus}
                    lastSavedAt={vm.lastSavedAt}
                    persistenceError={vm.persistenceError}
                    storageDurability={vm.storageDurability}
                    onRetryPersist={() => void vm.retryPersist()}
                    onRequestPersistence={() => void vm.requestPersistence()}
                  />
                )}

                {vm.activeTab === 'catalogs' && (
                  <div className="m3-card" style={{ width: '100%' }}>
                    <h3 className="m3-card__title">
                      <span>🗄️ Gestión de Catálogos e Insumos</span>
                    </h3>
                    <p className="m3-card__subtitle">
                      Base de datos local (IndexedDB) de tableros/placas, tapacantos y herrajes de taller.
                    </p>
                    <CatalogManagerView
                      materials={vm.materials}
                      edgeBands={vm.edgeBands}
                      hardware={vm.hardware}
                      onSaveMaterial={vm.saveMaterial}
                      onDeleteMaterial={vm.deleteMaterial}
                      onSaveEdgeBand={vm.saveEdgeBand}
                      onDeleteEdgeBand={vm.deleteEdgeBand}
                      onSaveHardware={vm.saveHardware}
                      onDeleteHardware={vm.deleteHardware}
                      onResetCatalogs={vm.resetCatalogs}
                    />
                  </div>
                )}
              </Suspense>
            </ErrorBoundary>
            </section>
          </div>
        )}
      </main>

      {/* Material Design 3 Bottom Navigation Bar for Mobile (< 1024px) - 4 Destinations Standard */}
      <nav aria-label="Navegación móvil" className="m3-bottom-nav">
          <button
            type="button"
            className={`m3-bottom-nav__item ${vm.activeTab === 'form' ? 'active' : ''}`}
            onClick={() => {
              triggerHaptic('tick');
              vm.setActiveTab('form');
              setIsMoreSheetOpen(false);
            }}
          >
            <div className="m3-bottom-nav__indicator">
              <span className="m3-bottom-nav__icon" aria-hidden="true">🛠️</span>
            </div>
            <span className="m3-bottom-nav__label">Armar</span>
            <span className="visually-hidden"> Parameters and Modular Builder</span>
          </button>

          <button
            type="button"
            className={`m3-bottom-nav__item ${vm.activeTab === '3d' ? 'active' : ''}`}
            onClick={() => {
              triggerHaptic('tick');
              vm.setActiveTab('3d');
              setIsMoreSheetOpen(false);
            }}
          >
            <div className="m3-bottom-nav__indicator">
              <span className="m3-bottom-nav__icon" aria-hidden="true">🧊</span>
            </div>
            <span className="m3-bottom-nav__label">Vista 3D</span>
          </button>

          <button
            type="button"
            className={`m3-bottom-nav__item ${vm.activeTab === 'pieces' ? 'active' : ''}`}
            onClick={() => {
              triggerHaptic('tick');
              vm.setActiveTab('pieces');
              setIsMoreSheetOpen(false);
            }}
          >
            <div className="m3-bottom-nav__indicator">
              <span className="m3-bottom-nav__icon" aria-hidden="true">📋</span>
            </div>
            <span className="m3-bottom-nav__label">Despiece</span>
          </button>

          <button
            type="button"
            className={`m3-bottom-nav__item ${['machining', 'assembly', 'countertop', 'catalogs', 'settings'].includes(vm.activeTab) ? 'active' : ''}`}
            onClick={() => {
              triggerHaptic('tick');
              setIsMoreSheetOpen((prev) => !prev);
            }}
            aria-label="Más herramientas y vistas de taller (Mecanizado, Armado, Mesada)"
            aria-expanded={isMoreSheetOpen}
          >
            <div className="m3-bottom-nav__indicator">
              <span className="m3-bottom-nav__icon" aria-hidden="true">
                {vm.activeTab === 'machining'
                  ? '🛠️'
                  : vm.activeTab === 'assembly'
                  ? '📖'
                  : vm.activeTab === 'countertop'
                  ? '🪨'
                  : vm.activeTab === 'catalogs'
                  ? '🗄️'
                  : vm.activeTab === 'settings'
                  ? '⚙️'
                  : '📑'}
              </span>
            </div>
            <span className="m3-bottom-nav__label">
              {vm.activeTab === 'machining'
                ? 'Mecanizado'
                : vm.activeTab === 'assembly'
                ? 'Armado'
                : vm.activeTab === 'countertop'
                ? 'Mesada'
                : vm.activeTab === 'catalogs'
                ? 'Catálogos'
                : vm.activeTab === 'settings'
                ? 'Taller'
                : 'Más...'}
            </span>
          </button>
        </nav>

      {/* Material Design 3 Modal Bottom Sheet for Secondary Tools */}
      {isMoreSheetOpen && (
        <div
          className="m3-bottom-sheet-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Herramientas adicionales de taller"
          onClick={() => setIsMoreSheetOpen(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setIsMoreSheetOpen(false);
          }}
        >
          <div
            className="m3-bottom-sheet"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="m3-bottom-sheet__handle" aria-hidden="true" />
            <div className="m3-bottom-sheet__header">
              <h3 className="m3-bottom-sheet__title">📑 Herramientas de Taller</h3>
              <button
                type="button"
                className="m3-button m3-button--tonal"
                onClick={() => setIsMoreSheetOpen(false)}
                aria-label="Cerrar menú"
                style={{ minHeight: '48px', minWidth: '48px', borderRadius: '24px', padding: 0 }}
              >
                ✕
              </button>
            </div>

            <div className="m3-bottom-sheet__grid">
              <button
                type="button"
                className={`m3-bottom-sheet__item ${vm.activeTab === 'machining' ? 'active' : ''}`}
                onClick={() => {
                  triggerHaptic('major');
                  vm.setActiveTab('machining');
                  setIsMoreSheetOpen(false);
                }}
              >
                <span className="m3-bottom-sheet__item-icon">🛠️</span>
                <div className="m3-bottom-sheet__item-text">
                  <strong>Mecanizado de Placas</strong>
                  <span>Ranurados, cremalleras y fresados CNC</span>
                </div>
              </button>

              <button
                type="button"
                className={`m3-bottom-sheet__item ${vm.activeTab === 'assembly' ? 'active' : ''}`}
                onClick={() => {
                  triggerHaptic('major');
                  vm.setActiveTab('assembly');
                  setIsMoreSheetOpen(false);
                }}
              >
                <span className="m3-bottom-sheet__item-icon">📖</span>
                <div className="m3-bottom-sheet__item-text">
                  <strong>Guía de Armado</strong>
                  <span>Pasos de ensamble y lista de herrajes</span>
                </div>
              </button>

              <button
                type="button"
                className={`m3-bottom-sheet__item ${vm.activeTab === 'countertop' ? 'active' : ''}`}
                onClick={() => {
                  triggerHaptic('major');
                  vm.setActiveTab('countertop');
                  setIsMoreSheetOpen(false);
                }}
              >
                <span className="m3-bottom-sheet__item-icon">🪨</span>
                <div className="m3-bottom-sheet__item-text">
                  <strong>Mesadas y Calados</strong>
                  <span>Cálculo de bacha, anafe y voladizos</span>
                </div>
              </button>

              <button
                type="button"
                className={`m3-bottom-sheet__item ${vm.activeTab === 'catalogs' ? 'active' : ''}`}
                onClick={() => {
                  triggerHaptic('major');
                  vm.setActiveTab('catalogs');
                  setIsMoreSheetOpen(false);
                }}
              >
                <span className="m3-bottom-sheet__item-icon">🗄️</span>
                <div className="m3-bottom-sheet__item-text">
                  <strong>Catálogos de Materiales</strong>
                  <span>Placas, tapacantos y herrajes</span>
                </div>
              </button>

              <button
                type="button"
                className={`m3-bottom-sheet__item ${vm.activeTab === 'settings' ? 'active' : ''}`}
                onClick={() => {
                  triggerHaptic('major');
                  vm.setActiveTab('settings');
                  setIsMoreSheetOpen(false);
                }}
              >
                <span className="m3-bottom-sheet__item-icon">⚙️</span>
                <div className="m3-bottom-sheet__item-text">
                  <strong>Configuración del Taller</strong>
                  <span>Fijaciones, holguras, tolerancias y caché</span>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Interactive 2D Machining Editor Modal (Point 8) */}
      {machiningPieceId && (
        <ErrorBoundary fallbackTitle="Error en el Editor de Mecanizados" onReset={() => setMachiningPieceId(null)}>
          <Suspense fallback={null}>
            <MachiningEditorModal
              piece={vm.resolvedPieces.find((p) => p.id === machiningPieceId) ?? null}
              customOperations={Object.values(vm.customPieceOperations).flat()}
              spatialBoxes={vm.spatialBoxes}
              materials={vm.materials}
              config={vm.projectConfig?.machining}
              derivedOperations={vm.machiningOperations}
              onAddOperation={vm.addCustomPieceOperation}
              onRemoveOperation={vm.removeCustomPieceOperation}
              onClose={() => setMachiningPieceId(null)}
            />
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  );
}
