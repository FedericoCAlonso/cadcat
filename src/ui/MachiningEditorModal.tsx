import { useRef, useState, useEffect, type ReactElement } from 'react';
import type {
  CustomPieceOperation,
  ToolItem,
  Material,
  MachiningConfig,
  DrillOperation,
  CornerTreatment,
  EdgeProfileKind,
} from '../model';
import {
  type ResolvedPieceWithCutSize,
  type SpatialPieceBox,
  getFaceSemanticLabel,
  computeResponsiveCanvasLayout,
} from '../resolver';
import { DEFAULT_UI_CONFIG } from '../config';
import { M3ToggleRow } from './M3ToggleRow';
import { NumericInput } from './NumericInput';
import { useMachiningEditorViewModel } from './useMachiningEditorViewModel';
import { usePanZoom } from './usePanZoom';
import { useFocusTrapModal } from './hooks/useFocusTrapModal';
import { useOneHandDevice } from './useOneHandDevice';
import { translateRoleKey } from '../locales';

export interface SelectedCanvasOperation {
  id: string;
  title: string;
  datumX: number;
  datumY: number;
  sizeText: string;
  depthText: string;
  faceLabel: string;
  isCustom: boolean;
}

export interface MachiningEditorModalProps {
  piece: ResolvedPieceWithCutSize | null;
  customOperations: CustomPieceOperation[];
  spatialBoxes?: SpatialPieceBox[];
  tools?: ToolItem[];
  material?: Material | null;
  materials?: Material[];
  derivedOperations?: DrillOperation[];
  config?: Partial<MachiningConfig>;
  onAddOperation: (pieceId: string, op: CustomPieceOperation) => void;
  onRemoveOperation: (pieceId: string, opId: string) => void;
  onClose: () => void;
}

const DEFAULT_CANVAS_WIDTH = 800;
const DEFAULT_CANVAS_HEIGHT = 520;

export function MachiningEditorModal(props: MachiningEditorModalProps): ReactElement | null {
  const { piece } = props;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [isMaximized, setIsMaximized] = useState(false);
  const [mobileTab, setMobileTab] = useState<'canvas' | 'controls' | 'list' | 'table'>('canvas');
  const isMobileLayout = useOneHandDevice();
  const [mobileCanvasMode, setMobileCanvasMode] = useState<'navigate' | 'place'>('navigate');
  const [activeMobileSheet, setActiveMobileSheet] = useState<'none' | 'view' | 'cotas' | 'machine' | 'params'>('none');
  const [selectedOp, setSelectedOp] = useState<SelectedCanvasOperation | null>(null);

  const mobileGestureRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    moved: boolean;
    lastTapAt: number;
    wasMultiTouch: boolean;
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    moved: false,
    lastTapAt: 0,
    wasMultiTouch: false,
  });

  const vm = useMachiningEditorViewModel(props);

  const hasTurnBanner = vm.faceType === 'face-B' && Boolean(vm.previewSheet?.requiresTurn);
  const mobileLayout = isMobileLayout
    ? computeResponsiveCanvasLayout(vm.pieceWidth, vm.pieceHeight, {
        rotationDeg: vm.rotationDeg,
        hasTurnBanner,
        compact: true,
      })
    : null;

  const targetWidth = mobileLayout ? mobileLayout.viewBoxWidth : DEFAULT_CANVAS_WIDTH;
  const targetHeight = mobileLayout ? mobileLayout.viewBoxHeight : DEFAULT_CANVAS_HEIGHT;

  const panZoom = usePanZoom({
    minZoom: DEFAULT_UI_CONFIG.machiningMobileMinZoom ?? 0.5,
    maxZoom: DEFAULT_UI_CONFIG.machiningMobileMaxZoom ?? 6.0,
    zoomStep: 1.25,
    targetViewBox: { width: targetWidth, height: targetHeight },
  });
  const { resetView } = panZoom;

  // Reset pan/zoom and contextual selection when switching piece, face, or rotation on mobile
  const pieceId = piece?.id;
  useEffect(() => {
    setSelectedOp(null);
    resetView();
  }, [pieceId, vm.faceType, vm.rotationDeg, resetView]);

  const modalDialogRef = useRef<HTMLDivElement | null>(null);
  const hotkeyDepsRef = useRef({ vm, panZoom });
  hotkeyDepsRef.current = { vm, panZoom };

  useFocusTrapModal({
    isOpen: Boolean(piece),
    containerRef: modalDialogRef,
    onClose: () => hotkeyDepsRef.current.vm.onClose(),
  });

  // Desktop keyboard hotkeys: G=Groove, R=Rebate, F=Cutout, D=Drill, S=Series, P=Profile, T=Fasteners
  // Uses stable ref so pointermove re-renders never tear down and re-register keydown listeners.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const { vm: currentVm, panZoom: currentPanZoom } = hotkeyDepsRef.current;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }

      const key = e.key.toLowerCase();
      if (key === 'g') {
        currentVm.setOpType('groove');
      } else if (key === 'r') {
        currentVm.setOpType('rebate');
      } else if (key === 'f' && !e.shiftKey) {
        currentVm.setOpType('cutout');
      } else if (key === 'd') {
        currentVm.setOpType('drill');
      } else if (key === 's') {
        currentVm.setOpType('hole-series');
      } else if (key === 'p') {
        currentVm.setOpType('edge-profile');
      } else if (key === 't') {
        currentVm.setOpType('fastener');
      } else if (key === 'f' && e.shiftKey) {
        currentPanZoom.fitView();
      } else if (e.key === '+' || e.key === '=') {
        currentPanZoom.zoomIn();
      } else if (e.key === '-') {
        currentPanZoom.zoomOut();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  if (!piece) return null;

  // SVG Drawing Coordinate Geometry
  const margin = 50;
  const turnOffset = mobileLayout ? mobileLayout.turnOffset : (hasTurnBanner ? 40 : 0);
  const availableDrawW = targetWidth - 2 * margin;
  const availableDrawH = targetHeight - 2 * margin - turnOffset;

  const scale = mobileLayout
    ? mobileLayout.scale
    : Math.min(availableDrawW / vm.pieceWidth, availableDrawH / vm.pieceHeight, 1.2);
  const drawW = mobileLayout ? mobileLayout.drawW : vm.pieceWidth * scale;
  const drawH = mobileLayout ? mobileLayout.drawH : vm.pieceHeight * scale;

  const originX = mobileLayout ? mobileLayout.originX : margin + (availableDrawW - drawW) / 2;
  const originY = mobileLayout ? mobileLayout.originY : margin + (availableDrawH - drawH) / 2 + turnOffset;

  // Datum Reference Origin Marker at bottom-left
  const datumX = mobileLayout ? mobileLayout.datumX : originX;
  const datumY = mobileLayout ? mobileLayout.datumY : originY + drawH;

  const toSvgX = (mm: number) => datumX + mm * scale;
  const toSvgY = (mm: number) => datumY - mm * scale;

  // Convert client pointer to local mm coordinates accounting for preserveAspectRatio="xMidYMid meet", pan & zoom
  const handleSvgPointer = (e: React.PointerEvent<SVGSVGElement>, isClick = false) => {
    if (!svgRef.current) return;

    if (panZoom.isPanning) {
      panZoom.updatePan(e.clientX, e.clientY);
      return;
    }

    const rect = svgRef.current.getBoundingClientRect();
    const fitScale = Math.min(rect.width / targetWidth, rect.height / targetHeight) || 1;
    const renderedW = targetWidth * fitScale;
    const renderedH = targetHeight * fitScale;
    const offsetX = (rect.width - renderedW) / 2;
    const offsetY = (rect.height - renderedH) / 2;
    const svgPxX = (e.clientX - rect.left - offsetX) / fitScale;
    const svgPxY = (e.clientY - rect.top - offsetY) / fitScale;

    const unpannedSvgX = (svgPxX - panZoom.pan.x) / panZoom.zoom;
    const unpannedSvgY = (svgPxY - panZoom.pan.y) / panZoom.zoom;

    let unrotatedSvgX = unpannedSvgX;
    let unrotatedSvgY = unpannedSvgY;
    if (vm.rotationDeg !== 0) {
      const rad = (-vm.rotationDeg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const cx = originX + drawW / 2;
      const cy = originY + drawH / 2;
      const dx = unpannedSvgX - cx;
      const dy = unpannedSvgY - cy;
      unrotatedSvgX = cos * dx - sin * dy + cx;
      unrotatedSvgY = sin * dx + cos * dy + cy;
    }

    const rawMmX = (unrotatedSvgX - datumX) / scale;
    const rawMmY = (datumY - unrotatedSvgY) / scale;

    if (isClick) {
      vm.handleCanvasClick(rawMmX, rawMmY);
    } else {
      vm.handlePointerMove(rawMmX, rawMmY);
    }
  };

  const currentFaceOps = vm.previewSheet
    ? vm.faceType === 'face-A'
      ? vm.previewSheet.faceAOperations
      : vm.previewSheet.faceBOperations
    : [];

  const selectOperationFromTap = (target: EventTarget | null) => {
    const el = target instanceof Element ? target.closest('[data-op-id]') : null;
    const opId = el?.getAttribute('data-op-id');
    if (!opId) {
      setSelectedOp(null);
      return;
    }

    const benchRow = vm.benchOperationsTable.find((r) => r.id === opId);
    if (benchRow) {
      setSelectedOp({
        id: benchRow.id,
        title: benchRow.label,
        datumX: benchRow.datumX,
        datumY: benchRow.datumY,
        sizeText: benchRow.sizeDescription,
        depthText: benchRow.toolDescription,
        faceLabel: vm.faceType === 'face-A' ? 'Cara A' : 'Cara B',
        isCustom: benchRow.isCustom,
      });
      return;
    }

    const faceOp = currentFaceOps.find((o) => o.id === opId);
    if (faceOp) {
      const d = vm.toDatumCoords(faceOp.xMm, faceOp.yMm);
      setSelectedOp({
        id: faceOp.id,
        title: faceOp.description,
        datumX: d.x,
        datumY: d.y,
        sizeText: `Ø${faceOp.diameterMm} mm`,
        depthText: `${faceOp.depthMm} mm (${faceOp.isThrough ? 'Pasante' : 'Ciego'})`,
        faceLabel: vm.faceType === 'face-A' ? 'Cara A' : 'Cara B',
        isCustom: false,
      });
      return;
    }

    const customOp = vm.pieceCustomOps.find((o) => o.id === opId);
    if (customOp) {
      let x = 0;
      let y = 0;
      let title = customOp.kind.toUpperCase();
      let sizeText = '';
      let depthText = '';
      if (customOp.kind === 'drill') {
        x = customOp.xMm;
        y = customOp.yMm;
        title = 'Perforación manual';
        sizeText = `Ø${customOp.diameterMm} mm`;
        depthText = `${customOp.depthMm} mm`;
      } else if (customOp.kind === 'groove') {
        x = customOp.axis === 'y' ? customOp.offsetMm : 0;
        y = customOp.axis === 'x' ? customOp.offsetMm : 0;
        title = `Ranura (${customOp.axis.toUpperCase()})`;
        sizeText = `${customOp.widthMm} mm ancho`;
        depthText = `${customOp.depthMm} mm prof.`;
      } else if (customOp.kind === 'cutout') {
        x = customOp.xMm;
        y = customOp.yMm;
        title = 'Cajeado / Calado';
        sizeText = `${customOp.widthMm} × ${customOp.heightMm} mm`;
        depthText = `${customOp.depthMm} mm prof.`;
      } else if (customOp.kind === 'rebate') {
        title = `Rebaje (${customOp.edge})`;
        sizeText = `${customOp.widthMm} mm ancho`;
        depthText = `${customOp.depthMm} mm prof.`;
      } else if (customOp.kind === 'hole-series') {
        x = customOp.startXMm;
        y = customOp.startYMm;
        title = `Cremallera Sist. 32 (${customOp.count}x)`;
        sizeText = `Ø${customOp.diameterMm} mm • Paso ${customOp.pitchMm} mm`;
        depthText = `${customOp.depthMm} mm prof.`;
      } else if (customOp.kind === 'edge-profile') {
        title = `Perfil ${customOp.profileKind} (${customOp.edge})`;
        sizeText = `${customOp.widthMm} mm`;
        depthText = `${customOp.depthMm} mm`;
      }
      const d = vm.toDatumCoords(x, y);
      setSelectedOp({
        id: customOp.id,
        title,
        datumX: d.x,
        datumY: d.y,
        sizeText,
        depthText,
        faceLabel: vm.faceType === 'face-A' ? 'Cara A' : 'Cara B',
        isCustom: true,
      });
    }
  };

  return (
    <div
      className="m3-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Editor de Mecanizados en Placa"
      onClick={(e) => {
        if (e.target === e.currentTarget) vm.onClose();
      }}
    >
      <div ref={modalDialogRef} className={`m3-modal-dialog machining-editor-dialog ${isMaximized ? 'machining-editor-dialog--maximized' : ''}`}>
        {/* Header */}
        <div className="m3-modal-header machining-editor-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div className="machining-editor-header-text">
            <h3 className="m3-modal-title">
              <span className="desktop-only-text">🛠️ Editor de Mecanizados en Placa: </span>
              <span className="mobile-only-inline" aria-hidden="true" style={{ marginRight: '0.2rem' }}>🛠️</span>
              <strong>{translateRoleKey(piece.role)}</strong>
            </h3>
            <p className="m3-modal-subtitle">
              <span className="machining-header-dim-badge">{`${piece.dimensionsMm.width} × ${piece.dimensionsMm.height} × ${piece.thicknessMm} mm`}</span>
              {vm.validationIssues.length === 0 ? (
                <span
                  style={{
                    marginLeft: '0.5rem',
                    padding: '0.15rem 0.5rem',
                    borderRadius: '12px',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    backgroundColor: 'var(--md-sys-color-primary-container)',
                    color: 'var(--md-sys-color-on-primary-container)',
                  }}
                  title="Sin observaciones de taller"
                >
                  ✓ Reglas OK
                </span>
              ) : (
                <span
                  style={{
                    marginLeft: '0.5rem',
                    padding: '0.15rem 0.5rem',
                    borderRadius: '12px',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    backgroundColor: vm.validationIssues.some((i) => i.level === 'error')
                      ? 'var(--md-sys-color-error-container)'
                      : 'var(--md-sys-color-tertiary-container, var(--md-sys-color-secondary-container))',
                    color: vm.validationIssues.some((i) => i.level === 'error')
                      ? 'var(--md-sys-color-on-error-container)'
                      : 'var(--md-sys-color-on-tertiary-container, var(--md-sys-color-on-secondary-container))',
                  }}
                  title={`${vm.validationIssues.length} observaciones`}
                >
                  {vm.validationIssues.some((i) => i.level === 'error') ? '⛔' : '⚠️'}{' '}
                  {vm.validationIssues.length} {vm.validationIssues.some((i) => i.level === 'error') ? 'Error(es)' : 'Aviso(s)'}
                </span>
              )}
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexShrink: 0 }}>
            {isMobileLayout && (
              <button
                type="button"
                className="m3-btn m3-btn--small m3-btn--tonal"
                onClick={() => vm.setFaceType(vm.faceType === 'face-A' ? 'face-B' : 'face-A')}
                aria-label="Cambiar entre Cara A y Cara B"
                style={{ minHeight: '44px', fontWeight: 700, whiteSpace: 'nowrap', padding: '0 0.65rem' }}
              >
                {vm.faceType === 'face-A' ? 'Cara A 🔄' : 'Cara B 🔄'}
              </button>
            )}
            <button
              type="button"
              className={`m3-btn m3-btn--small m3-btn--tonal ${isMobileLayout ? 'desktop-only-control' : ''}`}
              onClick={vm.handleExportDxf}
              title="Descargar archivo AutoCAD R12 DXF para mecanizado CNC"
              aria-label="Descargar DXF de la pieza"
              style={{ minHeight: '44px', fontWeight: 600, whiteSpace: 'nowrap', flexShrink: 0 }}
            >
              📐 DXF
            </button>
            <button
              type="button"
              className="m3-btn m3-btn--small m3-btn--outlined desktop-only-control"
              onClick={() => setIsMaximized(!isMaximized)}
              title="Alternar Pantalla Completa CAD"
              aria-label="Maximizar o restaurar modal"
            >
              {isMaximized ? '🗗 Restaurar' : '🗖 Maximizar CAD'}
            </button>
            <button
              type="button"
              className="m3-btn m3-btn--text machining-close-btn"
              onClick={vm.onClose}
              style={{ fontSize: '1.25rem', padding: '0.2rem 0.6rem' }}
              aria-label="Cerrar modal"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="m3-modal-body">
          <div className={`machining-editor-layout mobile-tab--${mobileTab}`}>
            {/* Controls & Operations Column */}
            <div className="machining-editor-sidebar">
              {/* Tool Selection Chips */}
              <div className="machining-tool-chips-scroll" style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`m3-btn m3-btn--small ${vm.opType === 'drill' ? 'm3-btn--primary' : 'm3-btn--outlined'}`}
                  onClick={() => vm.setOpType('drill')}
                >
                  🔘 Perforación
                </button>
                <button
                  type="button"
                  className={`m3-btn m3-btn--small ${vm.opType === 'hole-series' ? 'm3-btn--primary' : 'm3-btn--outlined'}`}
                  onClick={() => vm.setOpType('hole-series')}
                >
                  📏 Cremallera Sist. 32
                </button>
                <button
                  type="button"
                  className={`m3-btn m3-btn--small ${vm.opType === 'groove' ? 'm3-btn--primary' : 'm3-btn--outlined'}`}
                  onClick={() => vm.setOpType('groove')}
                >
                  ➖ Ranura
                </button>
                <button
                  type="button"
                  className={`m3-btn m3-btn--small ${vm.opType === 'rebate' ? 'm3-btn--primary' : 'm3-btn--outlined'}`}
                  onClick={() => vm.setOpType('rebate')}
                >
                  🔲 Rebaje en Canto
                </button>
                <button
                  type="button"
                  className={`m3-btn m3-btn--small ${vm.opType === 'cutout' ? 'm3-btn--primary' : 'm3-btn--outlined'}`}
                  onClick={() => vm.setOpType('cutout')}
                >
                  ⏹️ Cajeado / Pasacables
                </button>
                <button
                  type="button"
                  className={`m3-btn m3-btn--small ${vm.opType === 'edge-profile' ? 'm3-btn--primary' : 'm3-btn--outlined'}`}
                  onClick={() => vm.setOpType('edge-profile')}
                >
                  📐 Moldura / Perfil
                </button>
                <button
                  type="button"
                  className={`m3-btn m3-btn--small ${vm.opType === 'fastener' ? 'm3-btn--primary' : 'm3-btn--outlined'}`}
                  onClick={() => vm.setOpType('fastener')}
                >
                  ⚡ Distribución Ensambles
                </button>
              </div>

              {/* Face and Snaps bar */}
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>Cara:</span>
                  <button
                    type="button"
                    className={`m3-btn m3-btn--small ${vm.faceType === 'face-A' ? 'm3-btn--primary' : 'm3-btn--text'}`}
                    onClick={() => vm.setFaceType('face-A')}
                  >
                    Cara A ({getFaceSemanticLabel(piece.role, 'face-A')})
                  </button>
                  <button
                    type="button"
                    className={`m3-btn m3-btn--small ${vm.faceType === 'face-B' ? 'm3-btn--primary' : 'm3-btn--text'}`}
                    onClick={() => vm.setFaceType('face-B')}
                  >
                    Cara B ({getFaceSemanticLabel(piece.role, 'face-B')})
                  </button>
                </div>

                <div style={{ minWidth: '185px' }}>
                  <M3ToggleRow
                    id="machining-enable-snaps-desktop"
                    label="🧲 Snaps Magnéticos"
                    checked={vm.enableSnaps}
                    onChange={vm.setEnableSnaps}
                    compact
                  />
                </div>
              </div>

              {/* Dynamic Inputs according to opType */}
              <div className="m3-modal-panel">
                {/* 1. DRILL FORM */}
                {vm.opType === 'drill' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                    <div style={{ gridColumn: 'span 2' }}>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Broca / Herramienta:
                      </label>
                      <select
                        className="m3-select"
                        style={{ width: '100%', fontSize: '0.85rem' }}
                        value={vm.drillToolId}
                        onChange={(e) => vm.handleSelectDrillTool(e.target.value)}
                      >
                        {vm.drillTools.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} (Ø{t.diameterMm}mm)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Posición X (mm):
                      </label>
                      <NumericInput
                        id="drill-x"
                        value={vm.drillX}
                        onChange={vm.setDrillX}
                        min={0}
                        max={vm.pieceWidth}
                        step={1}
                        unit="mm"
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Posición Y (mm):
                      </label>
                      <NumericInput
                        id="drill-y"
                        value={vm.drillY}
                        onChange={vm.setDrillY}
                        min={0}
                        max={vm.pieceHeight}
                        step={1}
                        unit="mm"
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Diámetro Ø (mm):
                      </label>
                      <NumericInput
                        id="drill-dia"
                        value={vm.drillDia}
                        onChange={vm.setDrillDia}
                        min={1}
                        max={50}
                        step={1}
                        unit="mm"
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Profundidad (mm):
                      </label>
                      <NumericInput
                        id="drill-dep"
                        value={vm.drillDep}
                        onChange={vm.setDrillDep}
                        min={1}
                        max={vm.pieceThickness}
                        step={1}
                        unit="mm"
                        disabled={vm.drillThrough}
                      />
                    </div>
                    <div style={{ gridColumn: 'span 2' }}>
                      <M3ToggleRow
                        id="machining-drill-through"
                        label={`Agujero Pasante (Atraviesa ${vm.pieceThickness}mm)`}
                        checked={vm.drillThrough}
                        onChange={vm.setDrillThrough}
                        compact
                      />
                    </div>
                  </div>
                )}

                {/* 2. HOLE-SERIES FORM (SYSTEM 32) */}
                {vm.opType === 'hole-series' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                    <div style={{ gridColumn: 'span 2' }}>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Herramienta de Taladrado:
                      </label>
                      <select
                        className="m3-select"
                        style={{ width: '100%', fontSize: '0.85rem' }}
                        value={vm.seriesToolId}
                        onChange={(e) => vm.handleSelectSeriesTool(e.target.value)}
                      >
                        {vm.drillTools.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} (Ø{t.diameterMm}mm)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Eje de la Serie:
                      </label>
                      <select
                        className="m3-select"
                        style={{ width: '100%', fontSize: '0.85rem' }}
                        value={vm.seriesAxis}
                        onChange={(e) => vm.setSeriesAxis(e.target.value as 'x' | 'y')}
                      >
                        <option value="y">Vertical (Eje Y - Cremallera)</option>
                        <option value="x">Horizontal (Eje X)</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Cantidad de Agujeros:
                      </label>
                      <NumericInput
                        id="series-count"
                        value={vm.seriesCount}
                        onChange={vm.setSeriesCount}
                        min={2}
                        max={50}
                        step={1}
                        unit="u"
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Setback X (mm):
                      </label>
                      <NumericInput
                        id="series-start-x"
                        value={vm.seriesStartX}
                        onChange={vm.setSeriesStartX}
                        min={5}
                        max={vm.pieceWidth}
                        step={1}
                        unit="mm"
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Inicio Y (mm):
                      </label>
                      <NumericInput
                        id="series-start-y"
                        value={vm.seriesStartY}
                        onChange={vm.setSeriesStartY}
                        min={5}
                        max={vm.pieceHeight}
                        step={1}
                        unit="mm"
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Paso entre agujeros (mm):
                      </label>
                      <NumericInput
                        id="series-pitch"
                        value={vm.seriesPitch}
                        onChange={vm.setSeriesPitch}
                        min={8}
                        max={128}
                        step={32}
                        unit="mm"
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Profundidad (mm):
                      </label>
                      <NumericInput
                        id="series-dep"
                        value={vm.seriesDepth}
                        onChange={vm.setSeriesDepth}
                        min={1}
                        max={vm.pieceThickness}
                        step={1}
                        unit="mm"
                        disabled={vm.seriesThrough}
                      />
                    </div>
                    <div style={{ gridColumn: 'span 2' }}>
                      <M3ToggleRow
                        id="machining-series-through"
                        label={`Pasante (Atraviesa ${vm.pieceThickness}mm)`}
                        checked={vm.seriesThrough}
                        onChange={vm.setSeriesThrough}
                        compact
                      />
                    </div>
                  </div>
                )}

                {/* 3. GROOVE FORM */}
                {vm.opType === 'groove' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                    <div style={{ gridColumn: 'span 2' }}>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Fresa de Ranurado:
                      </label>
                      <select
                        className="m3-select"
                        style={{ width: '100%', fontSize: '0.85rem' }}
                        value={vm.grooveToolId}
                        onChange={(e) => vm.handleSelectGrooveTool(e.target.value)}
                      >
                        {vm.routerStraightTools.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} (Ancho: {t.diameterMm}mm)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Orientación:
                      </label>
                      <select
                        className="m3-select"
                        style={{ width: '100%', fontSize: '0.85rem' }}
                        value={vm.grooveAxis}
                        onChange={(e) => vm.setGrooveAxis(e.target.value as 'x' | 'y')}
                      >
                        <option value="x">Horizontal (Eje X)</option>
                        <option value="y">Vertical (Eje Y)</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Distancia al Canto (mm):
                      </label>
                      <NumericInput
                        id="groove-offset"
                        value={vm.grooveOffset}
                        onChange={vm.setGrooveOffset}
                        min={0}
                        max={vm.grooveAxis === 'x' ? vm.pieceHeight : vm.pieceWidth}
                        step={1}
                        unit="mm"
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Ancho Ranura (mm):
                      </label>
                      <NumericInput
                        id="groove-width"
                        value={vm.grooveWidth}
                        onChange={vm.setGrooveWidth}
                        min={1}
                        max={20}
                        step={0.5}
                        unit="mm"
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Profundidad (mm):
                      </label>
                      <NumericInput
                        id="groove-depth"
                        value={vm.grooveDepth}
                        onChange={vm.setGrooveDepth}
                        min={1}
                        max={vm.pieceThickness}
                        step={1}
                        unit="mm"
                      />
                    </div>
                  </div>
                )}

                {/* 4. REBATE FORM */}
                {vm.opType === 'rebate' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Canto a Rebajar:
                      </label>
                      <select
                        className="m3-select"
                        style={{ width: '100%', fontSize: '0.85rem' }}
                        value={vm.rebateEdge}
                        onChange={(e) => vm.setRebateEdge(e.target.value as 'top' | 'bottom' | 'left' | 'right')}
                      >
                        <option value="top">Superior (Y máx)</option>
                        <option value="bottom">Inferior (Y=0)</option>
                        <option value="left">Izquierdo (X=0)</option>
                        <option value="right">Derecho (X máx)</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Pestaña / Ancho (mm):
                      </label>
                      <NumericInput
                        id="rebate-width"
                        value={vm.rebateWidth}
                        onChange={vm.setRebateWidth}
                        min={1}
                        max={100}
                        step={1}
                        unit="mm"
                      />
                    </div>
                    <div style={{ gridColumn: 'span 2' }}>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Profundidad (mm):
                      </label>
                      <NumericInput
                        id="rebate-depth"
                        value={vm.rebateDepth}
                        onChange={vm.setRebateDepth}
                        min={1}
                        max={vm.pieceThickness}
                        step={1}
                        unit="mm"
                      />
                    </div>
                  </div>
                )}

                {/* 5. CUTOUT FORM WITH CORNER RELIEF */}
                {vm.opType === 'cutout' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                    <div style={{ gridColumn: 'span 2' }}>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Fresa Recta CNC:
                      </label>
                      <select
                        className="m3-select"
                        style={{ width: '100%', fontSize: '0.85rem' }}
                        value={vm.cutoutToolId}
                        onChange={(e) => vm.handleSelectCutoutTool(e.target.value)}
                      >
                        {vm.routerStraightTools.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} (Radio R{t.diameterMm / 2}mm)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Posición X (mm):
                      </label>
                      <NumericInput
                        id="cutout-x"
                        value={vm.cutoutX}
                        onChange={vm.setCutoutX}
                        min={0}
                        max={vm.pieceWidth}
                        step={1}
                        unit="mm"
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Posición Y (mm):
                      </label>
                      <NumericInput
                        id="cutout-y"
                        value={vm.cutoutY}
                        onChange={vm.setCutoutY}
                        min={0}
                        max={vm.pieceHeight}
                        step={1}
                        unit="mm"
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Ancho Calado (mm):
                      </label>
                      <NumericInput
                        id="cutout-w"
                        value={vm.cutoutW}
                        onChange={vm.setCutoutW}
                        min={5}
                        max={vm.pieceWidth}
                        step={1}
                        unit="mm"
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Alto Calado (mm):
                      </label>
                      <NumericInput
                        id="cutout-h"
                        value={vm.cutoutH}
                        onChange={vm.setCutoutH}
                        min={5}
                        max={vm.pieceHeight}
                        step={1}
                        unit="mm"
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Radio Esquinas R (mm):
                      </label>
                      <NumericInput
                        id="cutout-radius"
                        value={vm.cutoutCornerRadius}
                        onChange={vm.setCutoutCornerRadius}
                        min={0}
                        max={Math.min(vm.cutoutW, vm.cutoutH) / 2}
                        step={0.5}
                        unit="mm"
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Alivio de Esquinas:
                      </label>
                      <select
                        className="m3-select"
                        style={{ width: '100%', fontSize: '0.85rem' }}
                        value={vm.cutoutCornerTreatment}
                        onChange={(e) => vm.setCutoutCornerTreatment(e.target.value as CornerTreatment)}
                      >
                        <option value="dog-bone">Hueso de Perro 45° (Dog-Bone)</option>
                        <option value="natural-radius">Radio Natural de Fresa</option>
                        <option value="t-bone">Alivio en T (T-Bone)</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Profundidad (mm):
                      </label>
                      <NumericInput
                        id="cutout-dep"
                        value={vm.cutoutDep}
                        onChange={vm.setCutoutDep}
                        min={1}
                        max={vm.pieceThickness}
                        step={1}
                        unit="mm"
                        disabled={vm.cutoutThrough}
                      />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center' }}>
                      <M3ToggleRow
                        id="machining-cutout-through"
                        label={`Pasante (${vm.pieceThickness}mm)`}
                        checked={vm.cutoutThrough}
                        onChange={vm.setCutoutThrough}
                        compact
                      />
                    </div>
                  </div>
                )}

                {/* 6. EDGE-PROFILE FORM */}
                {vm.opType === 'edge-profile' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                    <div style={{ gridColumn: 'span 2' }}>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Fresa de Moldurado / Perfilado:
                      </label>
                      <select
                        className="m3-select"
                        style={{ width: '100%', fontSize: '0.85rem' }}
                        value={vm.profileToolId}
                        onChange={(e) => vm.handleSelectProfileTool(e.target.value)}
                      >
                        {vm.routerProfileTools.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Canto a Moldurar:
                      </label>
                      <select
                        className="m3-select"
                        style={{ width: '100%', fontSize: '0.85rem' }}
                        value={vm.profileEdge}
                        onChange={(e) =>
                          vm.setProfileEdge(e.target.value as 'top' | 'bottom' | 'left' | 'right' | 'all-edges')
                        }
                      >
                        <option value="top">Superior (Y máx)</option>
                        <option value="bottom">Inferior (Y=0)</option>
                        <option value="left">Izquierdo (X=0)</option>
                        <option value="right">Derecho (X máx)</option>
                        <option value="all-edges">Todos los cantos (Perimetral)</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Tipo de Moldura:
                      </label>
                      <select
                        className="m3-select"
                        style={{ width: '100%', fontSize: '0.85rem' }}
                        value={vm.profileKind}
                        onChange={(e) => vm.setProfileKind(e.target.value as EdgeProfileKind)}
                      >
                        <option value="chamfer-45">Bisel a 45 grados</option>
                        <option value="roundover">Redondeo (Roundover)</option>
                        <option value="j-pull">Tirador J-Pull integrado</option>
                        <option value="cove">Media caña (Cove)</option>
                        <option value="ogee">Pecho de Paloma (Ogee)</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Ancho del Perfil (mm):
                      </label>
                      <NumericInput
                        id="profile-w"
                        value={vm.profileWidth}
                        onChange={vm.setProfileWidth}
                        min={1}
                        max={50}
                        step={0.5}
                        unit="mm"
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                        Profundidad (mm):
                      </label>
                      <NumericInput
                        id="profile-dep"
                        value={vm.profileDepth}
                        onChange={vm.setProfileDepth}
                        min={1}
                        max={vm.pieceThickness}
                        step={0.5}
                        unit="mm"
                      />
                    </div>
                  </div>
                )}

                {vm.opType === 'fastener' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                      Distribuye automáticamente tornillos pasantes, tarugos o minifix a lo largo del eje central de una placa en contacto.
                    </p>

                    {vm.currentFaceProjections.length === 0 ? (
                      <div style={{ padding: '0.5rem', backgroundColor: 'var(--md-sys-color-surface-container-high)', borderRadius: '4px', fontSize: '0.8rem' }}>
                        ℹ️ No se detectan piezas en contacto directo con esta cara. Podes cambiar a la otra cara o usar <strong>Perforación</strong> manual.
                      </div>
                    ) : (
                      <>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                            Pieza de destino (Proyección en contacto):
                          </label>
                          <select
                            className="m3-select"
                            style={{ width: '100%', fontSize: '0.85rem' }}
                            value={vm.selectedProjectionId || vm.currentFaceProjections[0]?.id || ''}
                            onChange={(e) => vm.setSelectedProjectionId(e.target.value)}
                          >
                            {vm.currentFaceProjections.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.label} (Eje {p.axis === 'horizontal' ? `Y=${p.centerLineMm}` : `X=${p.centerLineMm}`}mm)
                              </option>
                            ))}
                          </select>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                          <div>
                            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                              Cantidad:
                            </label>
                            <select
                              className="m3-select"
                              style={{ width: '100%', fontSize: '0.85rem' }}
                              value={vm.fastenerCount}
                              onChange={(e) => vm.setFastenerCount(Number(e.target.value) as 2 | 3 | 4 | 5)}
                            >
                              <option value={2}>2 tornillos</option>
                              <option value={3}>3 tornillos</option>
                              <option value={4}>4 tornillos</option>
                              <option value={5}>5 tornillos</option>
                            </select>
                          </div>
                          <div>
                            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                              Tipo de Unión:
                            </label>
                            <select
                              className="m3-select"
                              style={{ width: '100%', fontSize: '0.85rem' }}
                              value={vm.fastenerKind}
                              onChange={(e) => vm.setFastenerKind(e.target.value as 'confirmat' | 'dowel' | 'minifix')}
                            >
                              <option value="confirmat">Tornillo Confirmat / Pasante</option>
                              <option value="dowel">Tarugo de madera</option>
                              <option value="minifix">Perno Minifix</option>
                            </select>
                          </div>
                          <div>
                            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                              Margen Inicial (mm):
                            </label>
                            <NumericInput
                              id="fastener-start"
                              value={vm.setbackStartMm}
                              onChange={vm.setSetbackStartMm}
                              min={10}
                              max={200}
                              step={1}
                              unit="mm"
                            />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.2rem' }}>
                              Margen Final (mm):
                            </label>
                            <NumericInput
                              id="fastener-end"
                              value={vm.setbackEndMm}
                              onChange={vm.setSetbackEndMm}
                              min={10}
                              max={200}
                              step={1}
                              unit="mm"
                            />
                          </div>
                        </div>

                        <button
                          type="button"
                          className="m3-btn m3-btn--primary"
                          onClick={() => vm.handleApplyFasteners()}
                          style={{ marginTop: '0.4rem' }}
                        >
                          ⚡ Distribuir {vm.fastenerCount} tornillos en el eje
                        </button>
                      </>
                    )}
                  </div>
                )}

                {vm.opType !== 'fastener' && (
                  <div style={{ marginTop: '0.8rem', display: 'flex', justifyContent: 'flex-end', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="m3-btn m3-btn--tonal mobile-only-inline"
                      onClick={() => setMobileTab('canvas')}
                    >
                      👁️ Ver en Dibujo 2D
                    </button>
                    <button
                      type="button"
                      className="m3-btn m3-btn--primary"
                      onClick={() => {
                        vm.handleAddOperation();
                        setMobileTab('canvas');
                      }}
                    >
                      ➕ Aplicar Mecanizado a la Placa
                    </button>
                  </div>
                )}
              </div>

              {/* Real-time Workshop Rules & Validation Issues */}
              {vm.validationIssues.length > 0 && (
                <div
                  style={{
                    padding: '0.6rem 0.8rem',
                    borderRadius: '8px',
                    border: '1px solid var(--md-sys-color-outline-variant)',
                    backgroundColor: 'var(--md-sys-color-surface-container)',
                    marginBottom: '0.8rem',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      color: vm.validationIssues.some((i) => i.level === 'error')
                        ? 'var(--md-sys-color-error)'
                        : '#854d0e',
                      marginBottom: '0.4rem',
                    }}
                  >
                    <span>
                      {vm.validationIssues.some((i) => i.level === 'error') ? '⛔' : '⚠️'} Observaciones de Taller y Reglas ({vm.validationIssues.length})
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', maxHeight: '130px', overflowY: 'auto' }}>
                    {vm.validationIssues.map((issue) => (
                      <div
                        key={issue.id}
                        style={{
                          fontSize: '0.75rem',
                          padding: '0.3rem 0.5rem',
                          borderRadius: '4px',
                          backgroundColor:
                            issue.level === 'error'
                              ? 'var(--md-sys-color-error-container)'
                              : '#fef9c3',
                          color:
                            issue.level === 'error'
                              ? 'var(--md-sys-color-on-error-container)'
                              : '#713f12',
                          borderLeft:
                            issue.level === 'error'
                              ? '3px solid var(--md-sys-color-error)'
                              : '3px solid #ca8a04',
                        }}
                      >
                        <strong>{issue.level === 'error' ? 'Error: ' : 'Aviso: '}</strong>
                        {issue.message}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* List of custom operations on this piece */}
              <div className="machining-custom-ops-section">
                <h5 style={{ margin: '0 0 0.4rem', fontSize: '0.85rem' }}>
                  Mecanizados Personalizados en esta placa ({vm.pieceCustomOps.length}):
                </h5>
                {vm.pieceCustomOps.length === 0 ? (
                  <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                    Sin mecanizados adicionales.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', maxHeight: '180px', overflowY: 'auto' }}>
                    {vm.pieceCustomOps.map((op) => (
                      <div
                        key={op.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '0.4rem 0.6rem',
                          backgroundColor: 'var(--md-sys-color-surface-container)',
                          color: 'var(--md-sys-color-on-surface)',
                          borderRadius: 'var(--md-sys-shape-corner-xs)',
                          fontSize: '0.8rem',
                        }}
                      >
                        <span>
                          <strong>{op.kind.toUpperCase()}</strong> ({op.faceType}):{' '}
                          {op.kind === 'groove'
                            ? `Eje ${op.axis.toUpperCase()}, Dist: ${op.offsetMm}mm, ${op.widthMm}x${op.depthMm}mm`
                            : op.kind === 'rebate'
                            ? `Canto ${op.edge}, Pestaña: ${op.widthMm}mm, Prof: ${op.depthMm}mm`
                            : op.kind === 'cutout'
                            ? `X:${op.xMm}, Y:${op.yMm}, ${op.widthMm}x${op.heightMm}x${op.depthMm}mm`
                            : op.kind === 'hole-series'
                            ? `${op.count}x Ø${op.diameterMm}mm (Paso ${op.pitchMm}mm) desde (${op.startXMm}, ${op.startYMm})`
                            : op.kind === 'edge-profile'
                            ? `Perfil ${op.profileKind} en ${op.edge} (${op.widthMm}x${op.depthMm}mm)`
                            : `Ø${op.diameterMm}x${op.depthMm}mm en (${op.xMm}, ${op.yMm})`}
                        </span>
                        <button
                          type="button"
                          className="m3-btn m3-btn--text"
                          style={{ color: 'var(--md-sys-color-error)', padding: '0.1rem 0.4rem' }}
                          onClick={() => vm.handleRemoveOperation(op.id)}
                          aria-label="Eliminar mecanizado"
                        >
                          🗑️
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Interactive 2D Technical SVG Canvas */}
            <div className="machining-editor-canvas-column">
              <div className="machining-canvas-sub-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', marginBottom: '0.25rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <h5 style={{ margin: 0, fontSize: '0.82rem', color: 'var(--md-sys-color-on-surface)' }}>
                    Vista Técnica 2D ({vm.faceType === 'face-A' ? 'Cara A' : 'Cara B'}):
                  </h5>
                  <button
                    type="button"
                    className="m3-btn m3-btn--small m3-btn--tonal mobile-only-inline"
                    style={{ padding: '0.1rem 0.4rem', fontSize: '0.72rem' }}
                    onClick={() => vm.setFaceType(vm.faceType === 'face-A' ? 'face-B' : 'face-A')}
                    title="Alternar entre Cara A y Cara B"
                  >
                    🔄 {vm.faceType === 'face-A' ? 'Ir a Cara B' : 'Ir a Cara A'}
                  </button>
                </div>
                {vm.cursorPosMm && (
                  <span
                    style={{
                      fontSize: '0.75rem',
                      fontFamily: 'monospace',
                      padding: '0.12rem 0.4rem',
                      backgroundColor: 'var(--md-sys-color-secondary-container)',
                      color: 'var(--md-sys-color-on-secondary-container)',
                      borderRadius: '4px',
                    }}
                  >
                    X:{vm.toDatumCoords(vm.cursorPosMm.x, vm.cursorPosMm.y).x} Y:{vm.toDatumCoords(vm.cursorPosMm.x, vm.cursorPosMm.y).y} mm ({vm.datumCorner})
                    {vm.snapResult?.label ? ` • ${vm.snapResult.label}` : ''}
                  </span>
                )}
              </div>

              {/* Bench Coordinates Table (Checklist de Taller) */}
              {(vm.showCoordsTable || mobileTab === 'table') && (
                <div
                  className="bench-coordinates-table-card"
                  style={{
                    backgroundColor: 'var(--md-sys-color-surface-container)',
                    borderRadius: 'var(--md-sys-shape-corner-sm)',
                    border: '1px solid var(--md-sys-color-outline-variant)',
                    padding: '0.65rem 0.85rem',
                    marginBottom: '0.5rem',
                    maxHeight: '260px',
                    overflowY: 'auto',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem', flexWrap: 'wrap', gap: '0.4rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <strong style={{ fontSize: '0.85rem', color: 'var(--md-sys-color-primary)' }}>
                        📋 Checklist de Banco (Cotas relativas a: {vm.datumCorner.toUpperCase()})
                      </strong>
                      <span style={{ fontSize: '0.72rem', padding: '0.1rem 0.4rem', borderRadius: '10px', backgroundColor: 'var(--md-sys-color-primary-container)', color: 'var(--md-sys-color-on-primary-container)' }}>
                        {vm.benchOperationsTable.filter((r) => vm.completedOps[r.id]).length} / {vm.benchOperationsTable.length} hechos
                      </span>
                    </div>
                  </div>

                  {vm.benchOperationsTable.length === 0 ? (
                    <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                      No hay mecanizados registrados en esta cara. Usá los atajos de banco o el menú lateral para agregar perforaciones o ranuras.
                    </p>
                  ) : (
                    <div style={{ overflowX: 'auto' }}>
                      <table className="m3-table" style={{ width: '100%', fontSize: '0.78rem', borderCollapse: 'collapse' }}>
                        <thead>
                          <tr style={{ borderBottom: '1px solid var(--md-sys-color-outline-variant)', textAlign: 'left' }}>
                            <th style={{ width: '28px', padding: '0.3rem' }}>✓</th>
                            <th style={{ padding: '0.3rem' }}>#</th>
                            <th style={{ padding: '0.3rem' }}>Operación</th>
                            <th style={{ padding: '0.3rem' }}>X (Datum)</th>
                            <th style={{ padding: '0.3rem' }}>Y (Datum)</th>
                            <th style={{ padding: '0.3rem' }}>Medida / Ø</th>
                            <th style={{ padding: '0.3rem' }}>Prof.</th>
                            <th style={{ padding: '0.3rem' }}>Origen</th>
                          </tr>
                        </thead>
                        <tbody>
                          {vm.benchOperationsTable.map((row) => {
                            const isDone = Boolean(vm.completedOps[row.id]);
                            return (
                              <tr
                                key={row.id}
                                style={{
                                  borderBottom: '1px solid var(--md-sys-color-surface-container-highest)',
                                  backgroundColor: isDone ? 'rgba(34, 197, 94, 0.1)' : undefined,
                                  textDecoration: isDone ? 'line-through' : undefined,
                                  opacity: isDone ? 0.65 : 1,
                                }}
                              >
                                <td style={{ padding: '0.3rem' }}>
                                  <input
                                    type="checkbox"
                                    checked={isDone}
                                    onChange={() => vm.toggleOpCompleted(row.id)}
                                    aria-label={`Marcar operación ${row.opNumber} como realizada`}
                                  />
                                </td>
                                <td style={{ padding: '0.3rem' }}><strong>{row.opNumber}</strong></td>
                                <td style={{ padding: '0.3rem' }}>{row.label}</td>
                                <td style={{ padding: '0.3rem', fontFamily: 'monospace', fontWeight: 700 }}>
                                  {row.datumX} mm
                                </td>
                                <td style={{ padding: '0.3rem', fontFamily: 'monospace', fontWeight: 700 }}>
                                  {row.datumY} mm
                                </td>
                                <td style={{ padding: '0.3rem' }}>{row.sizeDescription}</td>
                                <td style={{ padding: '0.3rem' }}>{row.toolDescription}</td>
                                <td style={{ padding: '0.3rem', fontSize: '0.72rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                                  {row.isCustom ? '🛠️ Manual' : '⚙️ Auto'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              <div className="m3-modal-svg-canvas" style={{ width: '100%', position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {/* CAD Zoom Toolbar docked cleanly above SVG so it never occludes rail labels */}
                <div
                  className="cad-floating-toolbar"
                  style={{
                    alignSelf: 'flex-end',
                    zIndex: 10,
                    display: 'flex',
                    gap: '4px',
                    flexWrap: 'wrap',
                    backgroundColor: 'var(--md-sys-color-surface-container-high)',
                    padding: '3px 6px',
                    borderRadius: '6px',
                    boxShadow: 'var(--md-sys-elevation-1)',
                    border: '1px solid var(--md-sys-color-outline-variant)',
                  }}
                >
                  <button
                    type="button"
                    className={`m3-btn m3-btn--small cad-zoom-btn ${panZoom.mode === 'pan' ? 'm3-btn--primary' : 'm3-btn--tonal'}`}
                    style={{ padding: '0.15rem 0.5rem', fontSize: '0.75rem' }}
                    onClick={() => panZoom.setMode(panZoom.mode === 'pan' ? 'select' : 'pan')}
                    title={panZoom.mode === 'pan' ? 'Modo Paneo activo (arrastrar)' : 'Cambiar a modo Paneo'}
                  >
                    {panZoom.mode === 'pan' ? '🖐️ Mover' : '📍 Ubicar'}
                  </button>
                  <button
                    type="button"
                    className="m3-btn m3-btn--small m3-btn--tonal cad-zoom-btn"
                    style={{ padding: '0.15rem 0.45rem', fontSize: '0.8rem' }}
                    onClick={panZoom.zoomIn}
                    title="Acercar Zoom [Tecla +]"
                  >
                    ➕
                  </button>
                  <button
                    type="button"
                    className="m3-btn m3-btn--small m3-btn--tonal cad-zoom-btn"
                    style={{ padding: '0.15rem 0.45rem', fontSize: '0.8rem' }}
                    onClick={panZoom.zoomOut}
                    title="Alejar Zoom [Tecla -]"
                  >
                    ➖
                  </button>
                  <button
                    type="button"
                    className="m3-btn m3-btn--small m3-btn--tonal cad-zoom-btn"
                    style={{ padding: '0.15rem 0.5rem', fontSize: '0.75rem' }}
                    onClick={panZoom.fitView}
                    title="Ajustar a pantalla [Shift + F]"
                  >
                    ⛶ Ajustar
                  </button>
                  <button
                    type="button"
                    className="m3-btn m3-btn--small m3-btn--outlined cad-zoom-btn"
                    style={{ padding: '0.15rem 0.5rem', fontSize: '0.75rem', fontVariantNumeric: 'tabular-nums' }}
                    onClick={panZoom.resetView}
                    title="Restablecer escala 1:1"
                  >
                    {Math.round(panZoom.zoom * 100)}%
                  </button>
                </div>

                <svg
                  ref={svgRef}
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox={`0 0 ${targetWidth} ${targetHeight}`}
                  width="100%"
                  height="100%"
                  style={{
                    backgroundColor: 'var(--md-sys-color-surface-container-lowest)',
                    cursor: panZoom.isPanning || panZoom.mode === 'pan' || (isMobileLayout && mobileCanvasMode === 'navigate') ? 'grab' : 'crosshair',
                    userSelect: 'none',
                    touchAction: 'none',
                  }}
                  onWheel={panZoom.handleWheel}
                  onTouchStart={(e) => {
                    if (e.touches.length >= 2) {
                      mobileGestureRef.current.wasMultiTouch = true;
                      mobileGestureRef.current.pointerId = null;
                    }
                    panZoom.handleTouchStart(e);
                  }}
                  onTouchMove={panZoom.handleTouchMove}
                  onTouchEnd={(e) => {
                    panZoom.handleTouchEnd(e);
                    if (e.touches.length === 0) {
                      setTimeout(() => {
                        mobileGestureRef.current.wasMultiTouch = false;
                      }, 40);
                    }
                  }}
                  onPointerDown={(e) => {
                    if (isMobileLayout) {
                      if (mobileGestureRef.current.wasMultiTouch) return;
                      mobileGestureRef.current.pointerId = e.pointerId;
                      mobileGestureRef.current.startX = e.clientX;
                      mobileGestureRef.current.startY = e.clientY;
                      mobileGestureRef.current.moved = false;
                      if (mobileCanvasMode === 'navigate') {
                        panZoom.startPan(e.clientX, e.clientY, svgRef.current);
                      }
                      return;
                    }
                    if (e.button === 1 || e.button === 2 || panZoom.mode === 'pan') {
                      panZoom.startPan(e.clientX, e.clientY, svgRef.current);
                      return;
                    }
                    handleSvgPointer(e, true);
                  }}
                  onPointerMove={(e) => {
                    if (isMobileLayout) {
                      if (mobileGestureRef.current.wasMultiTouch) return;
                      if (mobileGestureRef.current.pointerId === e.pointerId) {
                        const dist = Math.hypot(
                          e.clientX - mobileGestureRef.current.startX,
                          e.clientY - mobileGestureRef.current.startY,
                        );
                        if (dist > (DEFAULT_UI_CONFIG.machiningCanvasTapThresholdPx ?? 8)) {
                          mobileGestureRef.current.moved = true;
                        }
                      }
                      if (panZoom.isPanning && mobileCanvasMode === 'navigate') {
                        panZoom.updatePan(e.clientX, e.clientY);
                      }
                      return;
                    }
                    if (panZoom.isPanning) {
                      panZoom.updatePan(e.clientX, e.clientY);
                      return;
                    }
                    handleSvgPointer(e, false);
                  }}
                  onPointerUp={(e) => {
                    if (isMobileLayout) {
                      const g = mobileGestureRef.current;
                      const wasTap = !g.moved && !g.wasMultiTouch && g.pointerId === e.pointerId;
                      g.pointerId = null;
                      if (panZoom.isPanning) panZoom.endPan();
                      if (wasTap) {
                        const now = Date.now();
                        if (now - g.lastTapAt < 300 && mobileCanvasMode === 'navigate') {
                          g.lastTapAt = 0;
                          panZoom.resetView();
                          return;
                        }
                        g.lastTapAt = now;
                        if (mobileCanvasMode === 'place') {
                          handleSvgPointer(e, true);
                        } else {
                          selectOperationFromTap(e.target);
                        }
                      }
                      return;
                    }
                    if (panZoom.isPanning) panZoom.endPan();
                  }}
                  onPointerCancel={() => {
                    mobileGestureRef.current.pointerId = null;
                    if (panZoom.isPanning) panZoom.endPan();
                  }}
                  onClick={(e) => {
                    if (
                      isMobileLayout &&
                      mobileCanvasMode === 'navigate' &&
                      !mobileGestureRef.current.moved &&
                      !mobileGestureRef.current.wasMultiTouch
                    ) {
                      selectOperationFromTap(e.target);
                    }
                  }}
                  onPointerLeave={() => {
                    if (panZoom.isPanning) panZoom.endPan();
                    vm.handlePointerLeave();
                  }}
                  onContextMenu={(e) => e.preventDefault()}
                >
                  <g transform={`translate(${panZoom.pan.x}, ${panZoom.pan.y}) scale(${panZoom.zoom})`}>
                    {/* Turn banner for Face B */}
                    {vm.faceType === 'face-B' && vm.previewSheet?.requiresTurn && (
                      <g>
                        <rect x="20" y="10" width={targetWidth - 40} height="28" rx="6" fill="#fff3cd" stroke="#ffc107" strokeWidth="1.5" />
                        <text x={targetWidth / 2} y="28" textAnchor="middle" fontSize={isMobileLayout ? '11' : '13'} fontWeight="bold" fill="#664d03">
                          ⚠️ ATENCIÓN: GIRAR LA PIEZA PARA MECANIZAR CARA B
                        </text>
                      </g>
                    )}

                    {/* Rotatable Piece Group for Workshop Bench Alignment */}
                    <g transform={`rotate(${vm.rotationDeg}, ${originX + drawW / 2}, ${originY + drawH / 2})`}>
                      {/* Piece Board Outline */}
                      <rect
                        x={originX}
                        y={originY}
                        width={drawW}
                        height={drawH}
                        fill="#e8eaed"
                        stroke="#1f1f1f"
                        strokeWidth="2"
                      />

                      {/* Overall Dimensions (Ancho / Alto) */}
                      <text
                        x={originX + drawW / 2}
                        y={datumY + (isMobileLayout ? 28 : 22)}
                        textAnchor="middle"
                        fontSize={isMobileLayout ? '12' : '11'}
                        fontWeight="bold"
                        fill="var(--md-sys-color-on-surface, #1f1f1f)"
                      >
                        Ancho: {vm.pieceWidth} mm
                      </text>
                      <text
                        x={originX - (isMobileLayout ? 20 : 18)}
                        y={originY + drawH / 2}
                        textAnchor="middle"
                        fontSize={isMobileLayout ? '12' : '11'}
                        fontWeight="bold"
                        fill="var(--md-sys-color-on-surface, #1f1f1f)"
                        transform={`rotate(-90, ${originX - (isMobileLayout ? 20 : 18)}, ${originY + drawH / 2})`}
                      >
                        Alto: {vm.pieceHeight} mm
                      </text>

                      {/* Millimetric Shop Bench Grid */}
                      {vm.showGrid && (
                        <g style={{ opacity: 0.35, pointerEvents: 'none' }}>
                          {Array.from({ length: Math.floor(vm.pieceWidth / vm.gridPitch) }, (_, i) => {
                            const gx = originX + (i + 1) * vm.gridPitch * scale;
                            return (
                              <line
                                key={`gx-${i}`}
                                x1={gx}
                                y1={originY}
                                x2={gx}
                                y2={originY + drawH}
                                stroke="#0b57d0"
                                strokeWidth="0.8"
                                strokeDasharray="2 2"
                              />
                            );
                          })}
                          {Array.from({ length: Math.floor(vm.pieceHeight / vm.gridPitch) }, (_, i) => {
                            const gy = datumY - (i + 1) * vm.gridPitch * scale;
                            return (
                              <line
                                key={`gy-${i}`}
                                x1={originX}
                                y1={gy}
                                x2={originX + drawW}
                                y2={gy}
                                stroke="#0b57d0"
                                strokeWidth="0.8"
                                strokeDasharray="2 2"
                              />
                            );
                          })}
                        </g>
                      )}

                      {/* Banded Edges (Latón Brass) */}
                      {vm.showEdgeBanding && (
                        <>
                          {vm.previewSheet?.bandedEdges.top && (
                            <line x1={originX} y1={originY} x2={originX + drawW} y2={originY} stroke="var(--accent, #b08a3e)" strokeWidth="4" />
                          )}
                          {vm.previewSheet?.bandedEdges.bottom && (
                            <line x1={originX} y1={originY + drawH} x2={originX + drawW} y2={originY + drawH} stroke="var(--accent, #b08a3e)" strokeWidth="4" />
                          )}
                          {vm.previewSheet?.bandedEdges.left && (
                            <line x1={originX} y1={originY} x2={originX} y2={originY + drawH} stroke="var(--accent, #b08a3e)" strokeWidth="4" />
                          )}
                          {vm.previewSheet?.bandedEdges.right && (
                            <line x1={originX + drawW} y1={originY} x2={originX + drawW} y2={originY + drawH} stroke="var(--accent, #b08a3e)" strokeWidth="4" />
                          )}
                        </>
                      )}

                      {/* Dynamic Datum (0, 0) Marker based on active datumCorner */}
                      {(() => {
                        const isLeft = vm.datumCorner === 'bottom-left' || vm.datumCorner === 'top-left';
                        const isBottom = vm.datumCorner === 'bottom-left' || vm.datumCorner === 'bottom-right';
                        const dX = isLeft ? datumX : datumX + drawW;
                        const dY = isBottom ? datumY : originY;
                        const dirX = isLeft ? 1 : -1;
                        const dirY = isBottom ? -1 : 1;
                        return (
                          <g transform={`translate(${dX}, ${dY})`}>
                            <circle cx="0" cy="0" r="5" fill="#ba1a1a" />
                            <line x1={-6 * dirX} y1="0" x2={26 * dirX} y2="0" stroke="#ba1a1a" strokeWidth="2" />
                            <line x1="0" y1={-6 * dirY} x2="0" y2={26 * dirY} stroke="#ba1a1a" strokeWidth="2" />
                            <text
                              x={8 * dirX}
                              y={16 * (dirY > 0 ? 1 : -1)}
                              fontSize="10"
                              fontWeight="bold"
                              fill="#ba1a1a"
                              textAnchor={dirX > 0 ? 'start' : 'end'}
                            >
                              Datum (0,0)
                            </text>
                          </g>
                        );
                      })()}

                      {/* Contact Footprints (Ghost projections of adjacent pieces) */}
                      {vm.showProjections && vm.currentFaceProjections.map((proj) => {
                    const pxX = toSvgX(proj.xMm);
                    const pxY = toSvgY(proj.yMm + proj.heightMm);
                    const pW = proj.widthMm * scale;
                    const pH = proj.heightMm * scale;

                    const isH = proj.axis === 'horizontal';
                    const clY = toSvgY(proj.centerLineMm);
                    const clX = toSvgX(proj.centerLineMm);

                    const isSelected = vm.selectedProjectionId === proj.id;

                    return (
                      <g key={proj.id} style={{ pointerEvents: 'none' }}>
                        {/* Projection boundary box */}
                        <rect
                          x={pxX}
                          y={pxY}
                          width={pW}
                          height={pH}
                          fill={isSelected ? 'rgba(11, 87, 208, 0.15)' : 'rgba(2, 136, 209, 0.08)'}
                          stroke={isSelected ? '#0b57d0' : '#0288d1'}
                          strokeWidth={isSelected ? '2' : '1.5'}
                          strokeDasharray="4 3"
                        />
                        {/* Centerline */}
                        {isH ? (
                          <line
                            x1={pxX}
                            y1={clY}
                            x2={pxX + pW}
                            y2={clY}
                            stroke="#0288d1"
                            strokeWidth="1.5"
                            strokeDasharray="2 2"
                          />
                        ) : (
                          <line
                            x1={clX}
                            y1={pxY}
                            x2={clX}
                            y2={pxY + pH}
                            stroke="#0288d1"
                            strokeWidth="1.5"
                            strokeDasharray="2 2"
                          />
                        )}
                        {/* Label (offset vertical projections to mid-height so they never collide with top/bottom horizontal rails) */}
                        <text
                          x={!isH && pxX > originX + drawW * 0.65 ? pxX - 4 : pxX + 6}
                          y={!isH ? pxY + Math.max(24, pH / 2) : pxY + Math.max(12, Math.min(pH - 2, 13))}
                          textAnchor={!isH && pxX > originX + drawW * 0.65 ? 'end' : 'start'}
                          fontSize="9"
                          fontWeight="bold"
                          fill="var(--md-sys-color-primary, #01579b)"
                        >
                          {proj.label}
                        </text>
                      </g>
                    );
                  })}

                  {/* Existing operations rendered on piece */}
                  {currentFaceOps.map((op) => {
                    const cx = toSvgX(op.xMm);
                    const cy = toSvgY(op.yMm);
                    const r = Math.max(3, (op.diameterMm / 2) * scale);
                    const hitR = Math.max(r + 6, DEFAULT_UI_CONFIG.machiningOperationHitRadiusPx ?? 14);
                    const isHinge = op.diameterMm >= 30;
                    const isSel = selectedOp?.id === op.id;

                    return (
                      <g key={op.id} data-op-id={op.id} style={{ cursor: 'pointer' }}>
                        <circle cx={cx} cy={cy} r={hitR} fill="transparent" />
                        {isSel && (
                          <circle
                            cx={cx}
                            cy={cy}
                            r={r + 5}
                            fill="none"
                            stroke="var(--md-sys-color-primary, #0b57d0)"
                            strokeWidth="2"
                          />
                        )}
                        <circle
                          cx={cx}
                          cy={cy}
                          r={r}
                          fill={isHinge ? '#76777a' : op.isThrough ? '#1c1b1f' : '#444746'}
                          stroke="#ffffff"
                          strokeWidth="1"
                        />
                        <text
                          x={cx + r + 4}
                          y={cy + 3}
                          fontSize={isMobileLayout ? '10' : '9'}
                          fontWeight={isSel ? 'bold' : 'normal'}
                          fill="#1f1f1f"
                        >
                          Ø{op.diameterMm}
                        </text>
                      </g>
                    );
                  })}

                  {/* Custom Machining Operations Preview */}
                  {vm.pieceCustomOps
                    .filter((op) => op.faceType === vm.faceType)
                    .map((op) => {
                      const isSel = selectedOp?.id === op.id;
                      if (op.kind === 'drill') {
                        const cx = toSvgX(op.xMm);
                        const cy = toSvgY(op.yMm);
                        const r = Math.max(3, (op.diameterMm / 2) * scale);
                        const hitR = Math.max(r + 6, DEFAULT_UI_CONFIG.machiningOperationHitRadiusPx ?? 14);
                        return (
                          <g key={op.id} data-op-id={op.id} style={{ cursor: 'pointer' }}>
                            <circle cx={cx} cy={cy} r={hitR} fill="transparent" />
                            {isSel && (
                              <circle cx={cx} cy={cy} r={r + 5} fill="none" stroke="#0b57d0" strokeWidth="2" />
                            )}
                            <circle
                              cx={cx}
                              cy={cy}
                              r={r}
                              fill="rgba(11, 87, 208, 0.25)"
                              stroke="#0b57d0"
                              strokeWidth="1.5"
                            />
                            <line x1={cx - r - 2} y1={cy} x2={cx + r + 2} y2={cy} stroke="#0b57d0" strokeWidth="1" />
                            <line x1={cx} y1={cy - r - 2} x2={cx} y2={cy + r + 2} stroke="#0b57d0" strokeWidth="1" />
                            <text x={cx + r + 4} y={cy + 3} fontSize={isMobileLayout ? '10' : '9'} fontWeight="bold" fill="#0b57d0">
                              Ø{op.diameterMm}
                            </text>
                          </g>
                        );
                      }

                      if (op.kind === 'hole-series') {
                        const startSvgX = toSvgX(op.startXMm);
                        const startSvgY = toSvgY(op.startYMm);
                        const endSvgX = toSvgX(
                          op.axis === 'x' ? op.startXMm + (op.count - 1) * op.pitchMm : op.startXMm,
                        );
                        const endSvgY = toSvgY(
                          op.axis === 'y' ? op.startYMm + (op.count - 1) * op.pitchMm : op.startYMm,
                        );

                        return (
                          <g key={op.id} data-op-id={op.id} style={{ cursor: 'pointer' }}>
                            {/* Pitch centerline */}
                            <line
                              x1={startSvgX}
                              y1={startSvgY}
                              x2={endSvgX}
                              y2={endSvgY}
                              stroke="#0b57d0"
                              strokeWidth="1"
                              strokeDasharray="3 3"
                            />
                            {/* Individual series holes */}
                            {Array.from({ length: op.count }).map((_, i) => {
                              const hx = toSvgX(op.axis === 'x' ? op.startXMm + i * op.pitchMm : op.startXMm);
                              const hy = toSvgY(op.axis === 'y' ? op.startYMm + i * op.pitchMm : op.startYMm);
                              const hr = Math.max(2.5, (op.diameterMm / 2) * scale);
                              return (
                                <g key={i}>
                                  <circle cx={hx} cy={hy} r={Math.max(hr + 6, 12)} fill="transparent" />
                                  <circle
                                    cx={hx}
                                    cy={hy}
                                    r={hr}
                                    fill="#0b57d0"
                                    stroke="#ffffff"
                                    strokeWidth="1"
                                  />
                                </g>
                              );
                            })}
                            <text
                              x={startSvgX + 6}
                              y={startSvgY - 4}
                              fontSize="9"
                              fontWeight="bold"
                              fill="#0b57d0"
                            >
                              {op.count}x Ø{op.diameterMm} Sist. 32 ({op.pitchMm}mm)
                            </text>
                          </g>
                        );
                      }

                      if (op.kind === 'groove') {
                        const isX = op.axis === 'x';
                        const gx = isX ? originX : toSvgX(op.offsetMm);
                        const gy = isX ? toSvgY(op.offsetMm + op.widthMm) : originY;
                        const gw = isX ? drawW : op.widthMm * scale;
                        const gh = isX ? op.widthMm * scale : drawH;
                        return (
                          <g key={op.id} data-op-id={op.id} style={{ cursor: 'pointer' }}>
                            <rect
                              x={isX ? gx : gx - 6}
                              y={isX ? gy - 6 : gy}
                              width={isX ? gw : gw + 12}
                              height={isX ? gh + 12 : gh}
                              fill="transparent"
                            />
                            <rect
                              x={gx}
                              y={gy}
                              width={gw}
                              height={gh}
                              fill="rgba(68, 71, 70, 0.3)"
                              stroke={isSel ? '#0b57d0' : '#444746'}
                              strokeWidth={isSel ? '2' : '1'}
                            />
                            <text x={gx + 4} y={gy + 10} fontSize="8" fill="#444746">
                              Ranura {op.axis.toUpperCase()} ({op.widthMm}x{op.depthMm}mm)
                            </text>
                          </g>
                        );
                      }

                      if (op.kind === 'rebate') {
                        const isTop = op.edge === 'top';
                        const isBottom = op.edge === 'bottom';
                        const isLeft = op.edge === 'left';
                        const rx = isLeft ? originX : isBottom || isTop ? originX : originX + drawW - op.widthMm * scale;
                        const ry = isTop ? originY : isLeft || op.edge === 'right' ? originY : originY + drawH - op.widthMm * scale;
                        const rw = isTop || isBottom ? drawW : op.widthMm * scale;
                        const rh = isTop || isBottom ? op.widthMm * scale : drawH;
                        return (
                          <g key={op.id} data-op-id={op.id} style={{ cursor: 'pointer' }}>
                            <rect
                              x={rx}
                              y={ry}
                              width={rw}
                              height={rh}
                              fill="rgba(217, 119, 6, 0.25)"
                              stroke="#d97706"
                              strokeWidth={isSel ? '2.5' : '1.5'}
                              strokeDasharray="4 2"
                            />
                            <text x={rx + 4} y={ry + 11} fontSize="8" fontWeight="bold" fill="#b45309">
                              Rebaje {op.edge} ({op.widthMm}x{op.depthMm}mm)
                            </text>
                          </g>
                        );
                      }

                      if (op.kind === 'cutout') {
                        const px = toSvgX(op.xMm);
                        const py = toSvgY(op.yMm + op.heightMm);
                        const pw = op.widthMm * scale;
                        const ph = op.heightMm * scale;

                        const pocketRelief = vm.getPocketCornerRelief({
                          xMm: op.xMm,
                          yMm: op.yMm,
                          widthMm: op.widthMm,
                          heightMm: op.heightMm,
                          cornerRadiusMm: op.cornerRadiusMm ?? 0,
                          cornerTreatment: op.cornerTreatment,
                        });

                        return (
                          <g key={op.id} data-op-id={op.id} style={{ cursor: 'pointer' }}>
                            <rect
                              x={px}
                              y={py}
                              width={pw}
                              height={ph}
                              fill="rgba(186, 26, 26, 0.25)"
                              stroke="#ba1a1a"
                              strokeWidth={isSel ? '2.5' : '1.5'}
                            />
                            {/* Render Corner Relief circles (dog-bone or natural-radius) */}
                            {pocketRelief.corners.map((c, i) => {
                              const cx = toSvgX(c.reliefCenterMm.x);
                              const cy = toSvgY(c.reliefCenterMm.y);
                              const cr = Math.max(2, c.reliefRadiusMm * scale);
                              return (
                                <circle
                                  key={i}
                                  cx={cx}
                                  cy={cy}
                                  r={cr}
                                  fill="rgba(186, 26, 26, 0.35)"
                                  stroke="#ba1a1a"
                                  strokeWidth="1"
                                />
                              );
                            })}
                            <text
                              x={px + 4}
                              y={py + 12}
                              fontSize="9"
                              fontWeight="bold"
                              fill="#ba1a1a"
                            >
                              {op.widthMm}x{op.heightMm} ({op.cornerTreatment ?? 'R' + op.cornerRadiusMm})
                            </text>
                          </g>
                        );
                      }

                      if (op.kind === 'edge-profile') {
                        const isAll = op.edge === 'all-edges';
                        const isTop = op.edge === 'top' || isAll;
                        const isBottom = op.edge === 'bottom' || isAll;
                        const isLeft = op.edge === 'left' || isAll;
                        const isRight = op.edge === 'right' || isAll;
                        const pw = op.widthMm * scale;

                        return (
                          <g key={op.id} data-op-id={op.id} style={{ cursor: 'pointer' }}>
                            {isTop && (
                              <rect x={originX} y={originY} width={drawW} height={pw} fill="rgba(147, 51, 234, 0.25)" stroke="#9333ea" strokeWidth="1" strokeDasharray="2 2" />
                            )}
                            {isBottom && (
                              <rect x={originX} y={originY + drawH - pw} width={drawW} height={pw} fill="rgba(147, 51, 234, 0.25)" stroke="#9333ea" strokeWidth="1" strokeDasharray="2 2" />
                            )}
                            {isLeft && (
                              <rect x={originX} y={originY} width={pw} height={drawH} fill="rgba(147, 51, 234, 0.25)" stroke="#9333ea" strokeWidth="1" strokeDasharray="2 2" />
                            )}
                            {isRight && (
                              <rect x={originX + drawW - pw} y={originY} width={pw} height={drawH} fill="rgba(147, 51, 234, 0.25)" stroke="#9333ea" strokeWidth="1" strokeDasharray="2 2" />
                            )}
                            <text x={originX + 8} y={originY + 16} fontSize="9" fontWeight="bold" fill="#7e22ce">
                              Perfil {op.profileKind} ({op.edge})
                            </text>
                          </g>
                        );
                      }

                      return null;
                    })}

                  {/* Magnetic Snap Guides & Crosshair */}
                  {vm.cursorPosMm && vm.snapResult && (
                    <g style={{ pointerEvents: 'none' }}>
                      {/* Vertical snap guide */}
                      {vm.snapResult.isSnappedX && (
                        <line
                          x1={toSvgX(vm.snapResult.xMm)}
                          y1={originY}
                          x2={toSvgX(vm.snapResult.xMm)}
                          y2={originY + drawH}
                          stroke="#ba1a1a"
                          strokeWidth="1.5"
                          strokeDasharray="4 3"
                        />
                      )}
                      {/* Horizontal snap guide */}
                      {vm.snapResult.isSnappedY && (
                        <line
                          x1={originX}
                          y1={toSvgY(vm.snapResult.yMm)}
                          x2={originX + drawW}
                          y2={toSvgY(vm.snapResult.yMm)}
                          stroke="#ba1a1a"
                          strokeWidth="1.5"
                          strokeDasharray="4 3"
                        />
                      )}
                      {/* Target Reticle */}
                      <circle
                        cx={toSvgX(vm.snapResult.xMm)}
                        cy={toSvgY(vm.snapResult.yMm)}
                        r="6"
                        fill="none"
                        stroke="#ba1a1a"
                        strokeWidth="2"
                      />
                      <circle
                        cx={toSvgX(vm.snapResult.xMm)}
                        cy={toSvgY(vm.snapResult.yMm)}
                        r="2"
                        fill="#ba1a1a"
                      />
                    </g>
                  )}
                  </g>
                  </g>
                </svg>
              </div>

              {/* Workshop Bottom-Up Controls Dock (Thumb Zone) */}
              <div
                className="machining-workshop-bottom-dock"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.45rem',
                  marginTop: '0.45rem',
                  width: '100%',
                }}
              >
                {/* 1. One-Click Workshop Presets Bar */}
                <div
                  className="machining-shop-presets-bar"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.35rem 0.6rem',
                    backgroundColor: 'var(--md-sys-color-surface-container-low)',
                    borderRadius: '8px',
                    border: '1px solid var(--md-sys-color-outline-variant)',
                    overflowX: 'auto',
                  }}
                >
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--md-sys-color-primary)', whiteSpace: 'nowrap' }}>
                    ⚡ Atajos de Banco:
                  </span>
                  <button
                    type="button"
                    className="m3-chip"
                    style={{ minHeight: '36px', padding: '0 0.6rem', fontSize: '0.74rem', whiteSpace: 'nowrap' }}
                    onClick={() => vm.applyCupHingesPreset()}
                    title="Generar 2 perforaciones de bisagra cazoleta Ø35mm a 100mm de extremos y 21.5mm del borde"
                  >
                    🗄️ Bisagras Ø35 mm (Par)
                  </button>
                  <button
                    type="button"
                    className="m3-chip"
                    style={{ minHeight: '36px', padding: '0 0.6rem', fontSize: '0.74rem', whiteSpace: 'nowrap' }}
                    onClick={() => vm.applySystem32ShelfPinsPreset()}
                    title="Generar dos filas de cremallera Sistema 32 mm a 37mm de frente y fondo"
                  >
                    📏 Cremalleras Sist. 32 (Frente + Fondo)
                  </button>
                  <button
                    type="button"
                    className="m3-chip"
                    style={{ minHeight: '36px', padding: '0 0.6rem', fontSize: '0.74rem', whiteSpace: 'nowrap' }}
                    onClick={() => vm.applyBackingGroovePreset()}
                    title="Generar ranura longitudinal para fondo de 4x8 mm a 15 mm del borde"
                  >
                    ➖ Ranura Fondo (15 mm)
                  </button>
                </div>

                {/* 2. Workshop Technical Configuration Bar */}
                <div
                  className="machining-shop-config-bar"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.4rem 0.6rem',
                    backgroundColor: 'var(--md-sys-color-surface-container-high)',
                    borderRadius: '8px',
                    border: '1px solid var(--md-sys-color-outline-variant)',
                    gap: '0.45rem',
                    flexWrap: 'wrap',
                  }}
                >
                  {/* Left: Datum Reference & Rotation */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--md-sys-color-primary)' }}>
                      📍 Datum:
                    </span>
                    <div className="m3-segmented-button" style={{ height: '32px' }}>
                      <button
                        type="button"
                        className={`m3-chip ${vm.datumCorner === 'bottom-left' ? 'm3-chip--selected' : ''}`}
                        style={{ height: '30px', padding: '0 0.45rem', fontSize: '0.72rem' }}
                        onClick={() => vm.setDatumCorner('bottom-left')}
                        title="Origen en esquina Inferior Izquierda (estándar)"
                      >
                        ↙️ Inf-Izq
                      </button>
                      <button
                        type="button"
                        className={`m3-chip ${vm.datumCorner === 'top-left' ? 'm3-chip--selected' : ''}`}
                        style={{ height: '30px', padding: '0 0.45rem', fontSize: '0.72rem' }}
                        onClick={() => vm.setDatumCorner('top-left')}
                        title="Origen en esquina Superior Izquierda"
                      >
                        ↖️ Sup-Izq
                      </button>
                      <button
                        type="button"
                        className={`m3-chip ${vm.datumCorner === 'bottom-right' ? 'm3-chip--selected' : ''}`}
                        style={{ height: '30px', padding: '0 0.45rem', fontSize: '0.72rem' }}
                        onClick={() => vm.setDatumCorner('bottom-right')}
                        title="Origen en esquina Inferior Derecha"
                      >
                        ↘️ Inf-Der
                      </button>
                      <button
                        type="button"
                        className={`m3-chip ${vm.datumCorner === 'top-right' ? 'm3-chip--selected' : ''}`}
                        style={{ height: '30px', padding: '0 0.45rem', fontSize: '0.72rem' }}
                        onClick={() => vm.setDatumCorner('top-right')}
                        title="Origen en esquina Superior Derecha"
                      >
                        ↗️ Sup-Der
                      </button>
                    </div>

                    {/* Rotation */}
                    <button
                      type="button"
                      className="m3-btn m3-btn--small m3-btn--tonal"
                      style={{ height: '30px', padding: '0 0.55rem', fontSize: '0.75rem' }}
                      onClick={vm.handleRotateClockwise}
                      title="Girar la pieza 90 grados para acomodarla como en el banco de trabajo"
                    >
                      🔄 Girar {vm.rotationDeg !== 0 ? `(${vm.rotationDeg}°)` : '90°'}
                    </button>
                  </div>

                  {/* Right: Technical Layer Toggles */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                    {/* Grid Toggle */}
                    <button
                      type="button"
                      className={`m3-chip ${vm.showGrid ? 'm3-chip--selected' : ''}`}
                      style={{ height: '30px', padding: '0 0.45rem', fontSize: '0.72rem' }}
                      onClick={() => vm.setShowGrid(!vm.showGrid)}
                      title="Activar/desactivar cuadrícula de taller en milímetros"
                    >
                      🏁 Red {vm.showGrid ? `(${vm.gridPitch}mm)` : ''}
                    </button>
                    {vm.showGrid && (
                      <select
                        className="m3-select"
                        style={{ height: '30px', padding: '0 0.3rem', fontSize: '0.72rem' }}
                        value={vm.gridPitch}
                        onChange={(e) => vm.setGridPitch(Number(e.target.value) as 32 | 50)}
                      >
                        <option value={32}>Paso 32 mm</option>
                        <option value={50}>Paso 50 mm</option>
                      </select>
                    )}

                    {/* Projections Toggle */}
                    <button
                      type="button"
                      className={`m3-chip ${vm.showProjections ? 'm3-chip--selected' : ''}`}
                      style={{ height: '30px', padding: '0 0.45rem', fontSize: '0.72rem' }}
                      onClick={() => vm.setShowProjections(!vm.showProjections)}
                      title="Mostrar u ocultar siluetas fantasma de piezas en contacto"
                    >
                      👻 Huellas
                    </button>

                    {/* Edge banding Toggle */}
                    <button
                      type="button"
                      className={`m3-chip ${vm.showEdgeBanding ? 'm3-chip--selected' : ''}`}
                      style={{ height: '30px', padding: '0 0.45rem', fontSize: '0.72rem' }}
                      onClick={() => vm.setShowEdgeBanding(!vm.showEdgeBanding)}
                      title="Resaltar bordes con tapacantos aplicados"
                    >
                      🏷️ Cantos
                    </button>

                    {/* Table view toggle */}
                    <button
                      type="button"
                      className={`m3-btn m3-btn--small ${vm.showCoordsTable ? 'm3-btn--primary' : 'm3-btn--outlined'}`}
                      style={{ height: '30px', padding: '0 0.5rem', fontSize: '0.74rem', fontWeight: 700 }}
                      onClick={() => vm.setShowCoordsTable(!vm.showCoordsTable)}
                      title="Ver u ocultar tabla de cotas ordenadas para punzonado en banco"
                    >
                      📋 {vm.showCoordsTable ? 'Ocultar' : 'Tabla'} ({vm.benchOperationsTable.length})
                    </button>
                  </div>
                </div>

                {/* 3. Face and Snaps Quick Row */}
                <div
                  style={{
                    display: 'flex',
                    gap: '0.5rem',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    padding: '0.2rem 0.2rem',
                  }}
                >
                  <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>Cara:</span>
                    <button
                      type="button"
                      className={`m3-btn m3-btn--small ${vm.faceType === 'face-A' ? 'm3-btn--primary' : 'm3-btn--outlined'}`}
                      style={{ minHeight: '36px', padding: '0 0.75rem', fontSize: '0.78rem' }}
                      onClick={() => vm.setFaceType('face-A')}
                    >
                      Cara A ({getFaceSemanticLabel(piece.role, 'face-A')})
                    </button>
                    <button
                      type="button"
                      className={`m3-btn m3-btn--small ${vm.faceType === 'face-B' ? 'm3-btn--primary' : 'm3-btn--outlined'}`}
                      style={{ minHeight: '36px', padding: '0 0.75rem', fontSize: '0.78rem' }}
                      onClick={() => vm.setFaceType('face-B')}
                    >
                      Cara B ({getFaceSemanticLabel(piece.role, 'face-B')})
                    </button>
                  </div>

                  <M3ToggleRow
                    id="machining-enable-snaps-mobile"
                    label="🧲 Snaps Magnéticos"
                    checked={vm.enableSnaps}
                    onChange={vm.setEnableSnaps}
                    compact
                  />
                </div>

                {/* 4. Primary Mobile Action Bar */}
                <div className="machining-mobile-canvas-actions" style={{ display: 'flex', gap: '0.5rem', width: '100%' }}>
                  <button
                    type="button"
                    className="m3-btn m3-btn--primary"
                    style={{ flex: 1, minHeight: '48px', fontSize: '0.9rem', fontWeight: 700 }}
                    onClick={vm.handleAddOperation}
                  >
                    ➕ Aplicar{' '}
                    {vm.opType === 'drill'
                      ? 'Perforación'
                      : vm.opType === 'hole-series'
                        ? 'Cremallera Sist. 32'
                        : vm.opType === 'groove'
                          ? 'Ranura'
                          : vm.opType === 'rebate'
                            ? 'Rebaje'
                            : vm.opType === 'cutout'
                              ? 'Calado'
                              : vm.opType === 'edge-profile'
                                ? 'Perfilado'
                                : 'Tornillos'}
                  </button>
                  <button
                    type="button"
                    className="m3-btn m3-btn--tonal mobile-only-inline"
                    style={{ minHeight: '48px', padding: '0 0.9rem', fontSize: '0.85rem' }}
                    onClick={() => setMobileTab('controls')}
                  >
                    ⚙️ Parámetros
                  </button>
                </div>
              </div>

              <div className="desktop-only-legend" style={{ marginTop: '0.6rem', fontSize: '0.75rem', color: 'var(--md-sys-color-on-surface-variant)', display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <span>🔴 Datum (0,0)</span>
                <span>🔵 Contacto con placas</span>
                <span>🧲 Snaps magnéticos</span>
                <span style={{ marginLeft: 'auto', fontStyle: 'italic', color: 'var(--md-sys-color-primary)' }}>
                  ⌨️ Teclado: [G] Ranura | [R] Rebaje | [F] Fresado | [D] Perforación | [T] Tornillos | Rueda: Zoom | Botón central: Paneo
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Mobile Canvas-First Contextual Overlays & Bottom Sheets */}
        {isMobileLayout && (
          <>
            {/* Selected Operation Contextual Floating Card */}
            {selectedOp && activeMobileSheet === 'none' && mobileCanvasMode === 'navigate' && (
              <div className="machining-mobile-inspector-card" role="region" aria-label="Detalle de operación seleccionada">
                <div className="machining-mobile-inspector-card__header">
                  <div>
                    <strong>{selectedOp.title}</strong>
                    <span className="m3-badge m3-badge--neutral" style={{ marginLeft: '0.4rem' }}>
                      {selectedOp.faceLabel}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="m3-btn m3-btn--text"
                    onClick={() => setSelectedOp(null)}
                    aria-label="Cerrar detalle de operación"
                    style={{ minHeight: '40px', minWidth: '40px', padding: '0 0.4rem' }}
                  >
                    ✕
                  </button>
                </div>
                <div className="machining-mobile-inspector-card__body">
                  <span className="cota-badge">
                    X: {selectedOp.datumX} mm | Y: {selectedOp.datumY} mm
                  </span>
                  <span style={{ fontSize: '0.82rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                    {selectedOp.sizeText} • {selectedOp.depthText}
                  </span>
                </div>
                {selectedOp.isCustom && (
                  <div className="machining-mobile-inspector-card__actions">
                    <button
                      type="button"
                      className="m3-btn m3-btn--small m3-btn--tonal"
                      style={{ color: 'var(--md-sys-color-error)', minHeight: '44px' }}
                      onClick={() => {
                        vm.handleRemoveOperation(selectedOp.id);
                        setSelectedOp(null);
                      }}
                    >
                      🗑️ Eliminar operación
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Placement Mode Bar */}
            {mobileCanvasMode === 'place' && activeMobileSheet === 'none' && (
              <div className="machining-mobile-place-bar" role="region" aria-label="Modo ubicar mecanizado">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--md-sys-color-primary)' }}>
                    📍 Tocá la placa para ubicar ({vm.opType === 'drill' ? 'Perforación' : vm.opType === 'hole-series' ? 'Sist. 32' : vm.opType === 'groove' ? 'Ranura' : vm.opType === 'rebate' ? 'Rebaje' : vm.opType === 'cutout' ? 'Calado' : vm.opType === 'edge-profile' ? 'Perfil' : 'Ensamble'})
                  </span>
                  {vm.cursorPosMm && (
                    <span className="cota-badge">
                      X:{vm.toDatumCoords(vm.cursorPosMm.x, vm.cursorPosMm.y).x} Y:{vm.toDatumCoords(vm.cursorPosMm.x, vm.cursorPosMm.y).y}
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', gap: '0.45rem', width: '100%' }}>
                  <button
                    type="button"
                    className="m3-btn m3-btn--tonal"
                    style={{ minHeight: '48px', flex: '0 0 auto' }}
                    onClick={() => setMobileTab('controls')}
                  >
                    ⚙️ Parámetros
                  </button>
                  <button
                    type="button"
                    className="m3-btn m3-btn--primary"
                    style={{ minHeight: '48px', flex: 1, fontWeight: 700 }}
                    onClick={() => {
                      vm.handleAddOperation();
                      setMobileCanvasMode('navigate');
                    }}
                  >
                    ✓ Aplicar
                  </button>
                  <button
                    type="button"
                    className="m3-btn m3-btn--outlined"
                    style={{ minHeight: '48px', flex: '0 0 auto' }}
                    onClick={() => setMobileCanvasMode('navigate')}
                  >
                    Listo
                  </button>
                </div>
              </div>
            )}

            {/* Minimal 3-Button Thumb Zone Bar */}
            {activeMobileSheet === 'none' && mobileCanvasMode === 'navigate' && (
              <div className="machining-mobile-fab-bar" role="toolbar" aria-label="Acciones del plano taller">
                <button
                  type="button"
                  className="m3-btn m3-btn--filled"
                  onClick={() => setActiveMobileSheet('machine')}
                  style={{ minHeight: '48px', flex: 1, fontWeight: 700 }}
                >
                  ➕ Mecanizar
                </button>
                <button
                  type="button"
                  className="m3-btn m3-btn--tonal"
                  onClick={() => setActiveMobileSheet('cotas')}
                  style={{ minHeight: '48px', flex: 1, fontWeight: 600 }}
                >
                  📊 Cotas ({vm.benchOperationsTable.length})
                </button>
                <button
                  type="button"
                  className="m3-btn m3-btn--outlined"
                  onClick={() => setActiveMobileSheet('view')}
                  style={{ minHeight: '48px', flex: '0 0 auto', padding: '0 0.85rem', fontWeight: 600 }}
                >
                  ⚙️ Vista
                </button>
              </div>
            )}

            {/* Mobile Bottom Sheets */}
            {activeMobileSheet !== 'none' && (
              <div
                className="machining-mobile-sheet-overlay"
                onClick={() => setActiveMobileSheet('none')}
                role="dialog"
                aria-modal="true"
                aria-label={
                  activeMobileSheet === 'view'
                    ? 'Configuración de vista'
                    : activeMobileSheet === 'cotas'
                      ? 'Cotas de banco'
                      : 'Herramientas de mecanizado'
                }
              >
                <div className="machining-mobile-sheet" onClick={(e) => e.stopPropagation()}>
                  <div className="machining-mobile-sheet__header">
                    <h4 style={{ margin: 0, fontSize: '1rem' }}>
                      {activeMobileSheet === 'view' && '⚙️ Configuración de Vista'}
                      {activeMobileSheet === 'cotas' && `📊 Cotas de Banco (${vm.benchOperationsTable.length})`}
                      {activeMobileSheet === 'machine' && '➕ Mecanizar Placa'}
                    </h4>
                    <button
                      type="button"
                      className="m3-btn m3-btn--tonal"
                      onClick={() => setActiveMobileSheet('none')}
                      aria-label="Cerrar panel"
                      style={{ minHeight: '44px', minWidth: '44px' }}
                    >
                      ✕
                    </button>
                  </div>

                  <div className="machining-mobile-sheet__body">
                    {activeMobileSheet === 'view' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                        <div>
                          <span style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: '0.35rem' }}>
                            Cara de la placa:
                          </span>
                          <div style={{ display: 'flex', gap: '0.5rem' }}>
                            <button
                              type="button"
                              className={`m3-btn ${vm.faceType === 'face-A' ? 'm3-btn--filled' : 'm3-btn--outlined'}`}
                              style={{ flex: 1, minHeight: '48px' }}
                              onClick={() => vm.setFaceType('face-A')}
                            >
                              Cara A ({getFaceSemanticLabel(piece.role, 'face-A')})
                            </button>
                            <button
                              type="button"
                              className={`m3-btn ${vm.faceType === 'face-B' ? 'm3-btn--filled' : 'm3-btn--outlined'}`}
                              style={{ flex: 1, minHeight: '48px' }}
                              onClick={() => vm.setFaceType('face-B')}
                            >
                              Cara B ({getFaceSemanticLabel(piece.role, 'face-B')})
                            </button>
                          </div>
                        </div>

                        <div>
                          <span style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: '0.35rem' }}>
                            📍 Esquina de Referencia (Datum 0,0):
                          </span>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
                            {(
                              [
                                ['bottom-left', '↙️ Inf-Izq'],
                                ['top-left', '↖️ Sup-Izq'],
                                ['bottom-right', '↘️ Inf-Der'],
                                ['top-right', '↗️ Sup-Der'],
                              ] as const
                            ).map(([corner, label]) => (
                              <button
                                key={corner}
                                type="button"
                                className={`m3-btn ${vm.datumCorner === corner ? 'm3-btn--filled' : 'm3-btn--tonal'}`}
                                style={{ minHeight: '48px' }}
                                onClick={() => vm.setDatumCorner(corner)}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <span style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: '0.35rem' }}>
                            Capas y Orientación:
                          </span>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                            <button
                              type="button"
                              className="m3-btn m3-btn--tonal"
                              style={{ minHeight: '48px' }}
                              onClick={vm.handleRotateClockwise}
                            >
                              🔄 Girar ({vm.rotationDeg}°)
                            </button>
                            <button
                              type="button"
                              className={`m3-btn ${vm.showGrid ? 'm3-btn--filled' : 'm3-btn--outlined'}`}
                              style={{ minHeight: '48px' }}
                              onClick={() => vm.setShowGrid(!vm.showGrid)}
                            >
                              🏁 Red ({vm.gridPitch}mm)
                            </button>
                            <button
                              type="button"
                              className={`m3-btn ${vm.showProjections ? 'm3-btn--filled' : 'm3-btn--outlined'}`}
                              style={{ minHeight: '48px' }}
                              onClick={() => vm.setShowProjections(!vm.showProjections)}
                            >
                              👻 Huellas
                            </button>
                            <button
                              type="button"
                              className={`m3-btn ${vm.showEdgeBanding ? 'm3-btn--filled' : 'm3-btn--outlined'}`}
                              style={{ minHeight: '48px' }}
                              onClick={() => vm.setShowEdgeBanding(!vm.showEdgeBanding)}
                            >
                              🏷️ Cantos
                            </button>
                          </div>
                        </div>

                        <M3ToggleRow
                          id="machining-enable-snaps-sheet"
                          label="🧲 Snaps Magnéticos"
                          checked={vm.enableSnaps}
                          onChange={vm.setEnableSnaps}
                          compact
                        />

                        <div>
                          <span style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: '0.35rem' }}>
                            Zoom y Exportación:
                          </span>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                            <button type="button" className="m3-btn m3-btn--tonal" style={{ minHeight: '48px', minWidth: '48px' }} onClick={panZoom.zoomOut}>
                              ➖
                            </button>
                            <button type="button" className="m3-btn m3-btn--outlined" style={{ minHeight: '48px' }} onClick={panZoom.resetView}>
                              ↺ {Math.round(panZoom.zoom * 100)}%
                            </button>
                            <button type="button" className="m3-btn m3-btn--tonal" style={{ minHeight: '48px', minWidth: '48px' }} onClick={panZoom.zoomIn}>
                              ➕
                            </button>
                            <button
                              type="button"
                              className="m3-btn m3-btn--filled"
                              style={{ minHeight: '48px', marginLeft: 'auto' }}
                              onClick={() => {
                                vm.handleExportDxf();
                                setActiveMobileSheet('none');
                              }}
                            >
                              📐 Exportar DXF
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {activeMobileSheet === 'machine' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                        <div>
                          <span style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: '0.35rem' }}>
                            Elegí una herramienta para ubicar en la placa:
                          </span>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
                            {(
                              [
                                ['drill', '🔘 Perforación'],
                                ['hole-series', '📏 Sist. 32'],
                                ['groove', '➖ Ranura'],
                                ['rebate', '🔲 Rebaje'],
                                ['cutout', '⏹️ Calado'],
                                ['edge-profile', '📐 Moldura'],
                                ['fastener', '⚡ Ensambles'],
                              ] as const
                            ).map(([type, label]) => (
                              <button
                                key={type}
                                type="button"
                                className={`m3-btn ${vm.opType === type ? 'm3-btn--filled' : 'm3-btn--tonal'}`}
                                style={{ minHeight: '48px', justifyContent: 'flex-start' }}
                                onClick={() => {
                                  vm.setOpType(type);
                                  setMobileCanvasMode('place');
                                  setActiveMobileSheet('none');
                                }}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <span style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: '0.35rem' }}>
                            ⚡ Atajos de Banco (1 toque):
                          </span>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                            <button
                              type="button"
                              className="m3-btn m3-btn--outlined"
                              style={{ minHeight: '48px', justifyContent: 'flex-start' }}
                              onClick={() => {
                                vm.applyCupHingesPreset();
                                setActiveMobileSheet('none');
                              }}
                            >
                              🗄️ Bisagras Cazoleta Ø35 mm (Par)
                            </button>
                            <button
                              type="button"
                              className="m3-btn m3-btn--outlined"
                              style={{ minHeight: '48px', justifyContent: 'flex-start' }}
                              onClick={() => {
                                vm.applySystem32ShelfPinsPreset();
                                setActiveMobileSheet('none');
                              }}
                            >
                              📏 Cremalleras Sist. 32 (Frente + Fondo)
                            </button>
                            <button
                              type="button"
                              className="m3-btn m3-btn--outlined"
                              style={{ minHeight: '48px', justifyContent: 'flex-start' }}
                              onClick={() => {
                                vm.applyBackingGroovePreset();
                                setActiveMobileSheet('none');
                              }}
                            >
                              ➖ Ranura Fondo (15 mm)
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {activeMobileSheet === 'cotas' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                        <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                          Cotas relativas a Datum{' '}
                          <strong>
                            {vm.datumCorner === 'bottom-left'
                              ? 'Inferior Izquierdo'
                              : vm.datumCorner === 'top-left'
                                ? 'Superior Izquierdo'
                                : vm.datumCorner === 'bottom-right'
                                  ? 'Inferior Derecho'
                                  : 'Superior Derecho'}
                          </strong>{' '}
                          ({vm.faceType === 'face-A' ? 'Cara A' : 'Cara B'})
                        </p>
                        {vm.benchOperationsTable.length === 0 ? (
                          <p style={{ margin: 0, fontSize: '0.85rem' }}>No hay operaciones registradas en esta cara.</p>
                        ) : (
                          vm.benchOperationsTable.map((row) => {
                            const isDone = Boolean(vm.completedOps[row.id]);
                            return (
                              <div
                                key={row.id}
                                className="m3-catalog-card"
                                style={{
                                  opacity: isDone ? 0.65 : 1,
                                  textDecoration: isDone ? 'line-through' : undefined,
                                }}
                              >
                                <div className="m3-catalog-card-header">
                                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                                    <input
                                      type="checkbox"
                                      className="m3-checkbox"
                                      checked={isDone}
                                      onChange={() => vm.toggleOpCompleted(row.id)}
                                    />
                                    <strong>#{row.opNumber} {row.label}</strong>
                                  </label>
                                  <span className="m3-badge m3-badge--neutral">{row.sizeDescription}</span>
                                </div>
                                <div className="m3-catalog-card-row">
                                  <span className="cota-badge">X: {row.datumX} mm | Y: {row.datumY} mm</span>
                                  <span style={{ fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                                    {row.toolDescription} • {row.isCustom ? 'Manual' : 'Auto'}
                                  </span>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* Mobile View Switcher (kept for Controls tab access when editing parameters) */}
        {(!isMobileLayout || mobileTab === 'controls') && (
          <div className="machining-editor-mobile-tabs" role="tablist" aria-label="Vistas del editor de mecanizados">
            <div className="m3-segmented-button" style={{ width: '100%' }}>
              <button
                type="button"
                className={`m3-segmented-button__item ${mobileTab === 'canvas' ? 'selected' : ''}`}
                onClick={() => setMobileTab('canvas')}
              >
                📐 Volver al Plano 2D
              </button>
              <button
                type="button"
                className={`m3-segmented-button__item ${mobileTab === 'controls' ? 'selected' : ''}`}
                onClick={() => setMobileTab('controls')}
              >
                ⚙️ Parámetros
              </button>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="m3-modal-footer desktop-only-control">
          <button type="button" className="m3-btn m3-btn--tonal" onClick={vm.onClose}>
            Listo / Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
