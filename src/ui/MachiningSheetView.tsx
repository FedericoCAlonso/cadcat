import { useState, useMemo, useEffect, type ReactElement } from 'react';
import {
  renderPieceMachiningSvg,
  getFaceSemanticLabel,
  type PieceMachiningSheet,
} from '../resolver';
import { usePanZoom } from './usePanZoom';
import { translatePieceRole } from './localization';
import { AssemblyDiagramModal } from './AssemblyDiagramModal';

export interface MachiningSheetViewProps {
  sheets: PieceMachiningSheet[];
  selectedPieceId: string | null;
  onSelectPiece: (pieceId: string) => void;
  onExportPdf: (pieceId?: string) => void;
  onExportDxf?: (pieceId?: string) => void;
}

/**
 * Technical Machining Sheet View for workshop manual machines.
 * Implements Google Material Design 3 (M3) cards, chips, and segmented buttons.
 */
export function MachiningSheetView({
  sheets,
  selectedPieceId,
  onSelectPiece,
  onExportPdf,
  onExportDxf,
}: MachiningSheetViewProps): ReactElement {
  const [activeFace, setActiveFace] = useState<'face-A' | 'face-B'>('face-A');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const panZoom = usePanZoom({ minZoom: 0.4, maxZoom: 5.0, zoomStep: 1.25 });
  const { resetView } = panZoom;

  const activeSheet =
    sheets.find((s) => s.pieceId === selectedPieceId) ?? sheets[0];

  const activeSheetId = activeSheet?.pieceId;
  useEffect(() => {
    resetView();
  }, [activeSheetId, activeFace, resetView]);

  const svgContent = useMemo(
    () =>
      activeSheet
        ? renderPieceMachiningSvg(activeSheet, activeFace, {
            fitContent: true,
          })
        : '',
    [activeSheet, activeFace],
  );

  if (sheets.length === 0 || !activeSheet) {
    return (
      <section aria-labelledby="machining-heading" className="m3-card">
        <h2 id="machining-heading" className="m3-card__title">Planos de Mecanizado</h2>
        <p className="m3-card__subtitle">
          No hay piezas disponibles en el módulo actual para calcular mecanizados.
        </p>
      </section>
    );
  }

  const activeOps =
    activeFace === 'face-A'
      ? activeSheet.faceAOperations
      : activeSheet.faceBOperations;

  return (
    <section aria-labelledby="machining-heading" className="m3-card machining-sheet-card">
      {/* 1. Header (Read-Only Title & Subtitle) */}
      <div className="m3-card__header">
        <div>
          <h2 id="machining-heading" className="m3-card__title">
            🛠️ Planos de Mecanizado (Máquinas Manuales)
          </h2>
          <p className="m3-card__subtitle">
            Cotas referenciadas a bordes para Cara A y Cara B con indicador de giro de pieza.
          </p>
        </div>
      </div>

      {/* 2. Active Piece Info Bar (Descriptive Metadata at Top) */}
      <div className="machining-info-bar">
        <div className="info-group">
          <span className="info-label">Pieza:</span>
          <strong>{translatePieceRole(activeSheet.role)}</strong>
        </div>
        <div className="info-group">
          <span className="info-label">Medidas Finales:</span>
          <strong>
            {`${activeSheet.dimensionsMm.width} x ${activeSheet.dimensionsMm.height} x ${activeSheet.dimensionsMm.thickness} mm`}
          </strong>
        </div>
        <div className="info-group">
          <span className="info-label">Medidas de Corte:</span>
          <strong>
            {`${activeSheet.cutDimensionsMm.width} x ${activeSheet.cutDimensionsMm.height} mm`}
          </strong>
        </div>
        <div className="info-group">
          <span className="info-label">Tapacantos:</span>
          <span>
            {activeSheet.bandedEdges.top ? '↑ ' : ''}
            {activeSheet.bandedEdges.bottom ? '↓ ' : ''}
            {activeSheet.bandedEdges.left ? '← ' : ''}
            {activeSheet.bandedEdges.right ? '→ ' : ''}
            {!activeSheet.bandedEdges.top &&
            !activeSheet.bandedEdges.bottom &&
            !activeSheet.bandedEdges.left &&
            !activeSheet.bandedEdges.right
              ? 'Sin tapacantos'
              : ''}
          </span>
        </div>
      </div>

      {/* 3. Turn Warning Banner (Informative Alert at Top) */}
      {activeSheet.requiresTurn && (
        <div className="m3-banner m3-banner--warning" role="alert">
          <div className="m3-banner__icon">🔄</div>
          <div className="m3-banner__text">
            <strong>ATENCIÓN: GIRAR LA PIEZA</strong>
            <p>{activeSheet.turnInstructions}</p>
          </div>
        </div>
      )}

      {/* 4. Technical SVG Drawing Box with CAD Pan & Zoom (Visual Inspection Area) */}
      <div
        className="machining-drawing-container"
        style={{
          position: 'relative',
          overflow: 'hidden',
          touchAction: panZoom.zoom > 1 ? 'none' : 'pan-y',
        }}
        onWheel={panZoom.handleWheel}
        onTouchStart={panZoom.handleTouchStart}
        onTouchMove={panZoom.handleTouchMove}
        onTouchEnd={panZoom.handleTouchEnd}
        onPointerDown={(e) => {
          if (panZoom.zoom > 1 || e.pointerType === 'mouse') {
            panZoom.startPan(e.clientX, e.clientY);
          }
        }}
        onPointerMove={(e) => {
          if (panZoom.isPanning) {
            panZoom.updatePan(e.clientX, e.clientY);
          }
        }}
        onPointerUp={() => {
          if (panZoom.isPanning) panZoom.endPan();
        }}
        onPointerLeave={() => {
          if (panZoom.isPanning) panZoom.endPan();
        }}
      >
        {/* CAD Zoom Toolbar docked cleanly above SVG so it never occludes drawing or cotas */}
        <div
          className="cad-floating-toolbar"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '4px',
            flexWrap: 'wrap',
            width: '100%',
            boxSizing: 'border-box',
            backgroundColor: 'var(--md-sys-color-surface-container-high)',
            padding: '4px 8px',
            borderBottom: '1px solid var(--md-sys-color-outline-variant)',
          }}
        >
          <button
            type="button"
            className="m3-btn m3-btn--small m3-btn--filled"
            onClick={() => setIsModalOpen(true)}
            title="Abrir plano taller en pantalla completa con zoom táctil"
            aria-label="Ampliar plano taller en pantalla completa"
            style={{ fontSize: '0.78rem', fontWeight: 600 }}
          >
            🔍 Ampliar
          </button>

          <div style={{ display: 'flex', gap: '4px', alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="m3-btn m3-btn--small m3-btn--tonal cad-zoom-btn"
              onClick={panZoom.zoomIn}
              title="Acercar Zoom [Rueda del mouse]"
              aria-label="Acercar zoom"
            >
              ➕
            </button>
            <button
              type="button"
              className="m3-btn m3-btn--small m3-btn--tonal cad-zoom-btn"
              onClick={panZoom.zoomOut}
              title="Alejar Zoom"
              aria-label="Alejar zoom"
            >
              ➖
            </button>
            <button
              type="button"
              className="m3-btn m3-btn--small m3-btn--tonal"
              style={{ padding: '0.15rem 0.5rem', fontSize: '0.75rem' }}
              onClick={panZoom.fitView}
              title="Ajustar a pantalla"
            >
              ⛶ Ajustar
            </button>
            <button
              type="button"
              className="m3-btn m3-btn--small m3-btn--outlined"
              style={{ padding: '0.15rem 0.5rem', fontSize: '0.75rem', fontVariantNumeric: 'tabular-nums' }}
              onClick={panZoom.resetView}
              title="Restablecer escala 1:1"
            >
              {Math.round(panZoom.zoom * 100)}%
            </button>
          </div>
        </div>

        <div
          className="machining-svg-wrapper"
          onDoubleClick={() => setIsModalOpen(true)}
          style={{
            transform: `translate(${panZoom.pan.x}px, ${panZoom.pan.y}px) scale(${panZoom.zoom})`,
            transformOrigin: 'center center',
            transition: panZoom.isPanning ? 'none' : 'transform 0.1s ease-out',
            cursor: panZoom.isPanning ? 'grabbing' : panZoom.zoom > 1 ? 'grab' : 'zoom-in',
            userSelect: 'none',
          }}
          dangerouslySetInnerHTML={{ __html: svgContent }}
        />
        <div className="machining-legend">
          <span className="legend-item">
            <span className="legend-dot legend-dot--datum" />
            <strong>Datum (0,0):</strong> Esquina inferior izquierda
          </span>
          <span className="legend-item">
            <span className="legend-dot legend-dot--cota" />
            <strong>Cotas X / Y:</strong> Distancias desde bordes de referencia
          </span>
          <span className="legend-item">
            <span className="legend-dot legend-dot--band" />
            <strong>Línea Dorada:</strong> Borde con tapacantos
          </span>
          <span className="legend-item" style={{ marginLeft: 'auto', fontStyle: 'italic', fontSize: '0.8rem' }}>
            👆 Toca «Ampliar» para ver a pantalla completa | 🔍 Zoom con botones o pellizco
          </span>
        </div>
      </div>

      {/* 5. Interactive Workshop Controls Dock (Bottom-Up Thumb Zone) */}
      <div
        className="machining-workshop-dock"
        style={{
          marginTop: '0.75rem',
          padding: '0.75rem',
          backgroundColor: 'var(--md-sys-color-surface-container-low)',
          borderRadius: '12px',
          border: '1px solid var(--md-sys-color-outline-variant)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.65rem',
        }}
      >
        {/* A. Piece Selector Strip: Swipeable with thumb right under drawing */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--md-sys-color-primary)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              🪵 Pieza Activa ({sheets.findIndex((s) => s.pieceId === activeSheet.pieceId) + 1}/{sheets.length}):
            </span>
            <span style={{ fontSize: '0.74rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
              Toque para cambiar
            </span>
          </div>

          {/* Mobile Dropdown Fallback */}
          <div className="machining-piece-selector-mobile">
            <label htmlFor="machining-piece-select" className="visually-hidden">
              Seleccionar Pieza:
            </label>
            <select
              id="machining-piece-select"
              className="m3-select"
              style={{ width: '100%', fontSize: '0.9rem', minHeight: '48px' }}
              value={activeSheet.pieceId}
              onChange={(e) => onSelectPiece(e.target.value)}
            >
              {sheets.map((sheet, idx) => (
                <option key={sheet.pieceId} value={sheet.pieceId}>
                  {`#${idx + 1} ${translatePieceRole(sheet.role)}${sheet.requiresTurn ? ' 🔄 Giro' : ''}`}
                </option>
              ))}
            </select>
          </div>

          {/* Desktop & Tablet Touch Chips Strip */}
          <div className="machining-chips-row" role="tablist" aria-label="Seleccionar Pieza">
            {sheets.map((sheet, idx) => {
              const isSelected = sheet.pieceId === activeSheet.pieceId;
              const friendlyLabel = `${translatePieceRole(sheet.role)} #${idx + 1}`;
              return (
                <button
                  key={sheet.pieceId}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  className={`m3-chip ${isSelected ? 'm3-chip--selected' : ''}`}
                  style={{ minHeight: '44px', padding: '0 0.85rem' }}
                  onClick={() => onSelectPiece(sheet.pieceId)}
                >
                  <span className="m3-chip__label">{friendlyLabel}</span>
                  {sheet.requiresTurn && (
                    <span
                      className="m3-badge m3-badge--warning"
                      title="Requiere giro de pieza para Cara B"
                    >
                      🔄 Giro
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* B. Face Selector & Export Actions Bar at Thumb Height */}
        <div
          className="machining-dock-bottom-row"
          style={{
            display: 'flex',
            gap: '0.6rem',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
          }}
        >
          {/* Face Selector (Segmented Button) */}
          <div className="machining-face-selector" style={{ margin: 0, flex: '1 1 260px' }}>
            <div className="m3-segmented-button" role="group" aria-label="Seleccionar Cara" style={{ width: '100%' }}>
              <button
                type="button"
                className={`m3-segmented-button__item ${activeFace === 'face-A' ? 'selected' : ''}`}
                style={{ minHeight: '48px', fontWeight: 600 }}
                onClick={() => setActiveFace('face-A')}
              >
                {`Cara A: ${getFaceSemanticLabel(activeSheet.role, 'face-A')} (${activeSheet.faceAOperations.length} op.)`}
              </button>
              <button
                type="button"
                className={`m3-segmented-button__item ${activeFace === 'face-B' ? 'selected' : ''}`}
                style={{ minHeight: '48px', fontWeight: 600 }}
                onClick={() => setActiveFace('face-B')}
              >
                {`Cara B: ${getFaceSemanticLabel(activeSheet.role, 'face-B')} (${activeSheet.faceBOperations.length} op.)`}
                {activeSheet.requiresTurn && ' ⚠️'}
              </button>
            </div>
          </div>

          {/* Export Actions Buttons */}
          <div className="machining-actions" style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', flex: '1 1 auto', minWidth: 0, maxWidth: '100%' }}>
            <button
              type="button"
              className="m3-button m3-button--tonal"
              style={{ minHeight: '48px' }}
              onClick={() => onExportPdf(activeSheet.pieceId)}
            >
              📄 PDF Esta Pieza
            </button>
            <button
              type="button"
              className="m3-button m3-button--filled"
              style={{ minHeight: '48px' }}
              onClick={() => onExportPdf()}
            >
              📑 PDF Todas ({sheets.length})
            </button>
            {onExportDxf && (
              <>
                <button
                  type="button"
                  className="m3-button m3-button--outlined"
                  style={{ minHeight: '48px' }}
                  onClick={() => onExportDxf(activeSheet.pieceId)}
                  title="Exportar archivo AutoCAD DXF R12 para esta pieza"
                  aria-label="Descargar DXF de esta pieza"
                >
                  📐 DXF Esta Pieza
                </button>
                <button
                  type="button"
                  className="m3-button m3-button--outlined"
                  style={{ minHeight: '48px' }}
                  onClick={() => onExportDxf()}
                  title="Exportar archivos AutoCAD DXF R12 para todas las piezas"
                  aria-label="Descargar DXF de todas las piezas"
                >
                  📐 DXF Todas ({sheets.length})
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Operations Table */}
      <div className="machining-table-container">
        <h3 className="table-heading">
          Operaciones en {activeFace === 'face-A' ? 'Cara A' : 'Cara B'} ({activeOps.length})
        </h3>
        {activeOps.length === 0 ? (
          <p className="empty-notice">No hay perforaciones en esta cara.</p>
        ) : (
          <>
            <div className="m3-machining-table-wrapper m3-table-responsive">
              <table className="m3-table" aria-label="Tabla de operaciones">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Descripción / Herraje</th>
                    <th>Diámetro</th>
                    <th>Profundidad</th>
                    <th>Pasante</th>
                    <th>Cota X (desde Izq.)</th>
                    <th>Cota Y (desde Inf.)</th>
                    <th>Margen Derecho</th>
                    <th>Margen Superior</th>
                  </tr>
                </thead>
                <tbody>
                  {activeOps.map((op, idx) => (
                    <tr key={op.id}>
                      <td>{idx + 1}</td>
                      <td>
                        <strong>{op.description}</strong>
                      </td>
                      <td>Ø{op.diameterMm} mm</td>
                      <td>{op.depthMm} mm</td>
                      <td>{op.isThrough ? 'Sí (Pasante)' : 'Ciego'}</td>
                      <td>
                        <span className="cota-badge">{op.distFromLeftMm} mm</span>
                      </td>
                      <td>
                        <span className="cota-badge">{op.distFromBottomMm} mm</span>
                      </td>
                      <td>{op.distFromRightMm} mm</td>
                      <td>{op.distFromTopMm} mm</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile M3 Cards View for Operations */}
            <div className="m3-catalog-cards">
              {activeOps.map((op, idx) => (
                <div key={op.id} className="m3-catalog-card">
                  <div className="m3-catalog-card-header">
                    <strong>#{idx + 1} {op.description}</strong>
                    <span className="m3-badge m3-badge--neutral">Ø{op.diameterMm} mm</span>
                  </div>
                  <div className="m3-catalog-card-row">
                    <span style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Profundidad:</span>
                    <span>{op.depthMm} mm ({op.isThrough ? 'Pasante' : 'Ciego'})</span>
                  </div>
                  <div className="m3-catalog-card-row">
                    <span style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Cotas Datum (0,0):</span>
                    <span className="cota-badge">X: {op.distFromLeftMm} mm | Y: {op.distFromBottomMm} mm</span>
                  </div>
                  <div className="m3-catalog-card-row" style={{ fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                    <span>Márgenes:</span>
                    <span>Der: {op.distFromRightMm} mm | Sup: {op.distFromTopMm} mm</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Edge Operations Table (if any) */}
      {activeSheet.edgeOperations.length > 0 && (
        <div className="machining-table-container">
          <h3 className="table-heading">
            Perforaciones en Cantos ({activeSheet.edgeOperations.length})
          </h3>
          <div className="m3-table-responsive">
            <table className="m3-table" aria-label="Tabla de operaciones en cantos">
            <thead>
              <tr>
                <th>#</th>
                <th>Canto</th>
                <th>Descripción</th>
                <th>Diámetro</th>
                <th>Profundidad</th>
                <th>Cota en Canto</th>
                <th>Posición X</th>
                <th>Posición Y</th>
              </tr>
            </thead>
            <tbody>
              {activeSheet.edgeOperations.map((op, idx) => {
                const faceLabels: Record<string, string> = {
                  'left-edge': 'Canto Izq. (Frente)',
                  'right-edge': 'Canto Der. (Trasero)',
                  'top-edge': 'Canto Superior',
                  'bottom-edge': 'Canto Inferior',
                };
                const friendlyEdge = faceLabels[op.faceId.toLowerCase()] ?? op.faceId;
                return (
                  <tr key={op.id}>
                    <td>{idx + 1}</td>
                    <td>{friendlyEdge}</td>
                    <td>{op.description}</td>
                    <td>Ø{op.diameterMm} mm</td>
                    <td>{op.depthMm} mm</td>
                    <td>
                      {op.faceId.toLowerCase().includes('left') || op.faceId.toLowerCase().includes('right')
                        ? `Y = ${op.yMm} mm`
                        : `X = ${op.xMm} mm`}
                    </td>
                    <td>{op.xMm} mm</td>
                    <td>{op.yMm} mm</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>

          {/* Mobile M3 Cards View for Edge Operations */}
          <div className="m3-catalog-cards">
            {activeSheet.edgeOperations.map((op, idx) => {
              const faceLabels: Record<string, string> = {
                'left-edge': 'Canto Izq. (Frente)',
                'right-edge': 'Canto Der. (Trasero)',
                'top-edge': 'Canto Superior',
                'bottom-edge': 'Canto Inferior',
              };
              const friendlyEdge = faceLabels[op.faceId.toLowerCase()] ?? op.faceId;
              const edgeCota =
                op.faceId.toLowerCase().includes('left') || op.faceId.toLowerCase().includes('right')
                  ? `Y = ${op.yMm} mm`
                  : `X = ${op.xMm} mm`;
              return (
                <div key={op.id} className="m3-catalog-card">
                  <div className="m3-catalog-card-header">
                    <strong>#{idx + 1} {op.description}</strong>
                    <span className="m3-badge m3-badge--neutral">Ø{op.diameterMm} mm</span>
                  </div>
                  <div className="m3-catalog-card-row">
                    <span style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Canto:</span>
                    <span>{friendlyEdge}</span>
                  </div>
                  <div className="m3-catalog-card-row">
                    <span style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Cota en Canto:</span>
                    <span className="cota-badge">{edgeCota}</span>
                  </div>
                  <div className="m3-catalog-card-row" style={{ fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                    <span>Profundidad: {op.depthMm} mm</span>
                    <span>X: {op.xMm} | Y: {op.yMm} mm</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Custom Operations Table & Mobile Cards (Grooves, Rebates, Cutouts, Edge Profiles) */}
      {(() => {
        const activeCustomOps = (activeSheet.customOperations ?? []).filter(
          (op) => op.faceType === activeFace && op.kind !== 'drill',
        );
        if (activeCustomOps.length === 0) return null;

        const formatCustomOp = (cop: (typeof activeCustomOps)[number]) => {
          if (cop.kind === 'groove') {
            return {
              kindLabel: `Ranura (${cop.axis.toUpperCase()})`,
              dims: `${cop.widthMm} × ${cop.depthMm} mm`,
              cota: `${cop.axis === 'x' ? 'Y' : 'X'} = ${cop.offsetMm} mm`,
            };
          }
          if (cop.kind === 'rebate') {
            return {
              kindLabel: `Rebaje (${cop.edge})`,
              dims: `${cop.widthMm} × ${cop.depthMm} mm`,
              cota: `Borde ${cop.edge}`,
            };
          }
          if (cop.kind === 'cutout') {
            return {
              kindLabel: 'Fresado / Calado',
              dims: `${cop.widthMm} × ${cop.heightMm} × ${cop.depthMm} mm`,
              cota: `X: ${cop.xMm} mm | Y: ${cop.yMm} mm`,
            };
          }
          if (cop.kind === 'edge-profile') {
            return {
              kindLabel: `Perfil (${cop.profileKind})`,
              dims: `Ancho ${cop.widthMm} mm`,
              cota: `Borde ${cop.edge}`,
            };
          }
          return {
            kindLabel: cop.kind,
            dims: '—',
            cota: '—',
          };
        };

        return (
          <div className="machining-table-container">
            <h3 className="table-heading">
              Ranuras, Rebajes y Fresados ({activeCustomOps.length})
            </h3>
            <div className="m3-table-responsive">
              <table className="m3-table" aria-label="Tabla de ranuras, rebajes y fresados">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Operación</th>
                    <th>Medidas</th>
                    <th>Cota Datum (0,0)</th>
                  </tr>
                </thead>
                <tbody>
                  {activeCustomOps.map((cop, idx) => {
                    const info = formatCustomOp(cop);
                    return (
                      <tr key={cop.id}>
                        <td>{idx + 1}</td>
                        <td>{info.kindLabel}</td>
                        <td>{info.dims}</td>
                        <td><span className="cota-badge">{info.cota}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="m3-catalog-cards">
              {activeCustomOps.map((cop, idx) => {
                const info = formatCustomOp(cop);
                return (
                  <div key={cop.id} className="m3-catalog-card">
                    <div className="m3-catalog-card-header">
                      <strong>#{idx + 1} {info.kindLabel}</strong>
                      <span className="m3-badge m3-badge--neutral">{info.dims}</span>
                    </div>
                    <div className="m3-catalog-card-row">
                      <span style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Cota Datum (0,0):</span>
                      <span className="cota-badge">{info.cota}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {isModalOpen && (
        <AssemblyDiagramModal
          title={`🛠️ ${translatePieceRole(activeSheet.role)} — ${getFaceSemanticLabel(activeSheet.role, activeFace)} (${activeSheet.dimensionsMm.width} × ${activeSheet.dimensionsMm.height} mm)`}
          onClose={() => setIsModalOpen(false)}
        >
          <div
            style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            dangerouslySetInnerHTML={{ __html: svgContent }}
          />
        </AssemblyDiagramModal>
      )}
    </section>
  );
}
