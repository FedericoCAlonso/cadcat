import { useState, useMemo, type ReactElement } from 'react';
import type {
  ResolvedPieceWithCutSize,
  ShelfDeflectionResult,
  PieceEdgeBandOverride,
  ConsolidatedPiece,
  CommercialQuoteResult,
} from '../resolver';
import type {
  JointKind,
  JointStrategy,
  Material,
  EdgeBand,
  Piece,
  CommercialQuoteConfig,
} from '../model';
import type { PieceMachining } from '../model/operation';
import { translatePieceRole } from './localization';
import { LabelExportModal } from './LabelExportModal';
import { M3ToggleRow } from './M3ToggleRow';
import { CommercialQuoteView } from './CommercialQuoteView';

export interface PieceListViewProps {
  pieces: (ResolvedPieceWithCutSize | ConsolidatedPiece)[];
  shelfDeflections?: Map<string, ShelfDeflectionResult>;
  selectedPieceId?: string | null;
  onSelectPiece?: (pieceId: string | null) => void;
  pieceJointOverrides?: Record<string, JointKind>;
  onSetPieceJointOverride?: (pieceId: string, jointKind: JointKind | null) => void;
  defaultJointStrategy?: JointStrategy;
  // Overrides & inspector props (Point 10)
  materials?: Material[];
  edgeBands?: EdgeBand[];
  pieceMaterialOverrides?: Record<string, string>;
  pieceThicknessOverrides?: Record<string, number>;
  pieceEdgeBandOverrides?: Record<string, PieceEdgeBandOverride>;
  onSetPieceMaterial?: (pieceId: string, materialId: string | null) => void;
  onSetPieceThickness?: (pieceId: string, thicknessMm: number | null) => void;
  onSetPieceEdgeBands?: (pieceId: string, overrides: PieceEdgeBandOverride | null) => void;
  // Machining modal & export (Point 8)
  onOpenMachiningModal?: (pieceId: string) => void;
  onExportMachiningPdf?: (pieceId?: string) => void;
  onExportMachiningDxf?: (pieceId?: string) => void;
  // Multi-module project scope
  projectScope?: 'current-module' | 'all-modules';
  onProjectScopeChange?: (scope: 'current-module' | 'all-modules') => void;
  projectModulesCount?: number;
  currentModuleName?: string;
  activeModuleQuantity?: number;
  // Label Printing (Hito 1)
  enablePieceLabels?: boolean;
  orderId?: string;
  clientName?: string;
  projectName?: string;
  moduleId?: string;
  machiningList?: PieceMachining[];
  // Commercial Quote & Placacentro Export (Wave 3)
  commercialQuote?: CommercialQuoteResult | null;
  commercialQuoteConfig?: CommercialQuoteConfig;
  onUpdateCommercialQuoteConfig?: (patch: Partial<CommercialQuoteConfig>) => void;
  onExportCommercialQuotePdf?: () => void;
  onExportPlacacentroCsv?: () => void;
  onExportShoppingListCsv?: () => void;
  onExportShoppingListPdf?: () => void;
}

/**
 * List view of resolved pieces with Argentine Spanish terminology and responsive M3 table.
 * Shows finished dimensions, cut dimensions, material filter, edge banding, and deflection checks.
 */
export function PieceListView(props: PieceListViewProps): ReactElement {
  const {
    pieces,
    shelfDeflections,
    selectedPieceId,
    onSelectPiece,
    pieceJointOverrides,
    onSetPieceJointOverride,
    defaultJointStrategy = 'confirmat',
    materials,
    edgeBands,
    pieceMaterialOverrides,
    pieceThicknessOverrides,
    pieceEdgeBandOverrides,
    onSetPieceMaterial,
    onSetPieceThickness,
    onSetPieceEdgeBands,
    onOpenMachiningModal,
    onExportMachiningPdf,
    onExportMachiningDxf,
    projectScope = 'current-module',
    onProjectScopeChange,
    projectModulesCount,
    currentModuleName,
    activeModuleQuantity = 1,
    enablePieceLabels = true,
    orderId,
    clientName,
    projectName,
    moduleId,
    machiningList,
    commercialQuote,
    commercialQuoteConfig,
    onUpdateCommercialQuoteConfig,
    onExportCommercialQuotePdf,
    onExportPlacacentroCsv,
    onExportShoppingListCsv,
    onExportShoppingListPdf,
  } = props;

  const [selectedMaterial, setSelectedMaterial] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'grouped' | 'flat'>('grouped');
  const [activeSubTab, setActiveSubTab] = useState<'cutlist' | 'quote'>('cutlist');
  const [displayFormat, setDisplayFormat] = useState<'cards' | 'table'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'cards' : 'table',
  );
  const [isLabelModalOpen, setIsLabelModalOpen] = useState(false);

  if (pieces.length === 0) {
    return (
      <section aria-labelledby="pieces-heading" className="m3-card piece-list-view">
        <h2 id="pieces-heading" className="m3-card__title">
          📋 Despiece y Piezas
          <span className="visually-hidden">Pieces</span>
        </h2>
        <p>
          No hay piezas resueltas en el despiece. Ajustá las medidas del módulo.
          <span className="visually-hidden">No pieces resolved. Adjust module parameters.</span>
        </p>
      </section>
    );
  }

  // Extract unique materials
  const uniqueMaterials = Array.from(new Set(pieces.map((p) => p.materialId)));

  const filteredPieces =
    selectedMaterial === 'all'
      ? pieces
      : pieces.filter((p) => p.materialId === selectedMaterial);

  // Check if any shelf has an active deflection warning
  const warningList = filteredPieces
    .map((p) => shelfDeflections?.get(p.id))
    .filter((d): d is ShelfDeflectionResult => d !== undefined && d.hasWarning);

  const batchMultiplier =
    projectScope === 'current-module' ? Math.max(1, Math.round(activeModuleQuantity)) : 1;

  const totalPieceCount = filteredPieces.length * batchMultiplier;

  const totalEdgeBandMeters =
    filteredPieces.reduce((acc, p) => {
      return acc + p.bandedEdges.reduce((bAcc, b) => bAcc + b.lengthMm / 1000, 0);
    }, 0) * batchMultiplier;

  const labelPieces: Piece[] = useMemo(
    () =>
      batchMultiplier > 1
        ? filteredPieces.flatMap((p) =>
            Array.from({ length: batchMultiplier }, (_, idx) => ({
              ...(p as unknown as Piece),
              id: `${p.id}__i${idx + 1}`,
            })),
          )
        : (filteredPieces as unknown as Piece[]),
    [filteredPieces, batchMultiplier],
  );

  const selectedPiece = pieces.find((p) => p.id === selectedPieceId) ?? null;

  const translateEdgeFace = (faceId: string): string => {
    const f = faceId.toLowerCase();
    if (f.includes('front')) return 'Frente';
    if (f.includes('rear') || f.includes('back')) return 'Fondo';
    if (f.includes('left')) return 'Izq.';
    if (f.includes('right')) return 'Der.';
    if (f.includes('top')) return 'Sup.';
    if (f.includes('bottom')) return 'Inf.';
    return faceId;
  };

  const translateJointKind = (kind: string): string => {
    switch (kind) {
      case 'cam-dowel':
        return 'Minifix';
      case 'dowel':
        return 'Tarugos';
      case 'dowel-and-confirmat':
        return 'Tarugos + Confirmat';
      case 'screw':
        return 'Tornillo común';
      case 'confirmat':
      default:
        return 'Confirmat';
    }
  };

  const renderPiecesTable = (tablePieces: ResolvedPieceWithCutSize[]) => (
    <div className="m3-table-responsive">
      <table className="m3-table">
        <thead>
          <tr>
            <th>Rol / Pieza</th>
            <th>Material</th>
            <th>Medida Final</th>
            <th>Corte en Sierra</th>
            <th>Espesor</th>
            <th>Estructural</th>
            <th>Tapacantos</th>
            <th>Deflexión / Estado</th>
            <th>Fijación / Mecanizado</th>
          </tr>
        </thead>
        <tbody>
          {tablePieces.map((piece) => {
            const finishedStr = `${piece.dimensionsMm.width} x ${piece.dimensionsMm.height} mm`;
            const cutStr = `${piece.cutDimensionsMm.width} x ${piece.cutDimensionsMm.height} mm`;
            const bandedStr = piece.bandedEdges.length > 0
              ? piece.bandedEdges.map((b) => `${translateEdgeFace(b.faceId)} (${b.thicknessMm}mm)`).join(', ')
              : 'Sin tapacanto';

            const deflection = shelfDeflections?.get(piece.id);

            return (
              <tr
                key={piece.id}
                className={selectedPieceId === piece.id ? 'selected-piece-row' : ''}
                onClick={() => onSelectPiece?.(piece.id)}
                style={{ cursor: 'pointer' }}
              >
                <td>
                  {'moduleName' in piece && Boolean((piece as ConsolidatedPiece).moduleName) && (
                    <div style={{ marginBottom: '0.25rem' }}>
                      <span
                        className="m3-badge m3-badge--neutral"
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: 600,
                          padding: '0.15rem 0.45rem',
                          backgroundColor: 'var(--md-sys-color-secondary-container)',
                          color: 'var(--md-sys-color-on-secondary-container)',
                          borderRadius: '4px',
                        }}
                        title={`Módulo: ${(piece as ConsolidatedPiece).moduleName}`}
                      >
                        📦 {(piece as ConsolidatedPiece).moduleName}
                        {typeof (piece as ConsolidatedPiece).moduleInstanceIndex === 'number' &&
                        (piece as ConsolidatedPiece).moduleInstanceIndex > 1
                          ? ` #${(piece as ConsolidatedPiece).moduleInstanceIndex}`
                          : ''}
                      </span>
                    </div>
                  )}
                  <strong>{translatePieceRole(piece.role)}</strong>
                  {batchMultiplier > 1 && (
                    <span
                      className="m3-badge m3-badge--neutral"
                      style={{ marginLeft: '0.4rem', fontSize: '0.72rem', fontWeight: 700 }}
                      title={`Cantidad por lote (${batchMultiplier} módulos)`}
                    >
                      {`×${batchMultiplier} u.`}
                    </span>
                  )}
                  <br />
                  <code className="piece-tag">{piece.id}</code>
                  {piece.secondaryCuts && piece.secondaryCuts.length > 0 && (
                    <div style={{ marginTop: '0.25rem', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      {piece.secondaryCuts.map((sc, scIdx) => (
                        <span
                          key={scIdx}
                          className="m3-badge m3-badge--warning"
                          style={{ fontSize: '0.68rem', padding: '0.1rem 0.35rem' }}
                          title={sc.description}
                        >
                          ✂️ {sc.description}
                        </span>
                      ))}
                    </div>
                  )}
                </td>
                <td>
                  <span className="m3-badge m3-badge--neutral">
                    {materials?.find((m) => m.id === piece.materialId)?.name ?? piece.materialId}
                  </span>
                </td>
                <td>{finishedStr}</td>
                <td>
                  <strong>{cutStr}</strong>
                </td>
                <td>{`${piece.thicknessMm} mm`}</td>
                <td>
                  {piece.structural ? (
                    <span className="status-dot status-dot--yes" title="Pieza estructural">Sí</span>
                  ) : (
                    <span className="status-dot status-dot--no" title="Pieza no estructural">No</span>
                  )}
                </td>
                <td>
                  <span className="edgeband-cell">{bandedStr}</span>
                </td>
                <td>
                  {deflection ? (
                    deflection.hasWarning ? (
                      <span
                        className="m3-badge m3-badge--warning"
                        title={deflection.warningMessage}
                        data-testid={`deflection-warning-${piece.id}`}
                      >
                        {`⚠️ ${deflection.calculatedDeflectionMm.toFixed(2)} mm (máx ${deflection.allowableDeflectionMm.toFixed(2)} mm)`}
                      </span>
                    ) : (
                      <span
                        className="m3-badge m3-badge--success"
                        title={`Flecha: ${deflection.calculatedDeflectionMm.toFixed(2)} mm / límite admisible: ${deflection.allowableDeflectionMm.toFixed(2)} mm`}
                        data-testid={`deflection-ok-${piece.id}`}
                      >
                        {`✓ ${deflection.calculatedDeflectionMm.toFixed(2)} mm (ok)`}
                      </span>
                    )
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </td>
                <td onClick={(e) => e.stopPropagation()}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                    <select
                      aria-label={`Fijación para ${piece.id}`}
                      className="m3-select"
                      style={{ fontSize: '0.8rem', padding: '0.2rem 0.4rem', minWidth: '130px' }}
                      value={pieceJointOverrides?.[piece.id] ?? ''}
                      onChange={(e) => {
                        const val = e.target.value as JointKind | '';
                        onSetPieceJointOverride?.(piece.id, val ? val : null);
                      }}
                    >
                      <option value="">Por defecto ({translateJointKind(defaultJointStrategy)})</option>
                      <option value="cam-dowel">Minifix (Oculto)</option>
                      <option value="dowel">Tarugos (Oculto)</option>
                      <option value="confirmat">Confirmat (Pasante)</option>
                      <option value="dowel-and-confirmat">Tarugos + Confirmat</option>
                      <option value="screw">Tornillos (Spax)</option>
                    </select>

                    {onOpenMachiningModal && (
                      <button
                        type="button"
                        className="m3-btn m3-btn--small m3-btn--tonal"
                        style={{ fontSize: '0.75rem', padding: '0.2rem 0.5rem', display: 'flex', alignItems: 'center', gap: '4px' }}
                        onClick={() => onOpenMachiningModal(piece.id)}
                        title="Ver y editar plano técnico 2D con cotas de taller (Cara A / Cara B)"
                      >
                        <span>🛠️ Plano / Cotas</span>
                      </button>
                    )}
                  </div>

                  {pieceJointOverrides?.[piece.id] && (
                    <div style={{ marginTop: '2px' }}>
                      <span className="m3-badge m3-badge--success" style={{ fontSize: '0.7rem' }}>
                        ✓ {translateJointKind(pieceJointOverrides[piece.id]!)}
                      </span>
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  const renderPiecesCards = (cardPieces: (ResolvedPieceWithCutSize | ConsolidatedPiece)[]) => (
    <div
      className="pieces-cards-grid"
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(min(280px, 100%), 1fr))',
        gap: '0.75rem',
        marginTop: '0.85rem',
      }}
    >
      {cardPieces.map((piece) => {
        const isSelected = selectedPieceId === piece.id;
        const finishedStr = `${piece.dimensionsMm.width} × ${piece.dimensionsMm.height} mm`;
        const cutStr = `${piece.cutDimensionsMm.width} × ${piece.cutDimensionsMm.height} mm`;
        const matName = materials?.find((m) => m.id === piece.materialId)?.name ?? piece.materialId;
        const deflection = shelfDeflections?.get(piece.id);
        const bandedEdges = piece.bandedEdges ?? [];

        return (
          <div
            key={piece.id}
            className={`m3-card piece-card-mobile ${isSelected ? 'selected-piece-row' : ''}`}
            onClick={() => onSelectPiece?.(piece.id)}
            style={{
              padding: '0.85rem',
              borderRadius: '16px',
              border: isSelected
                ? '2px solid var(--md-sys-color-primary)'
                : '1px solid var(--md-sys-color-outline-variant)',
              backgroundColor: isSelected
                ? 'var(--md-sys-color-surface-container-high)'
                : 'var(--md-sys-color-surface-container-low)',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.6rem',
              boxShadow: isSelected ? 'var(--md-sys-elevation-2)' : 'var(--md-sys-elevation-1)',
              transition: 'all 0.15s ease',
            }}
          >
            {/* Header: Role, Tag, Structural */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
              <div>
                {'moduleName' in piece && Boolean((piece as ConsolidatedPiece).moduleName) && (
                  <span
                    className="m3-badge m3-badge--neutral"
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      padding: '0.15rem 0.45rem',
                      backgroundColor: 'var(--md-sys-color-secondary-container)',
                      color: 'var(--md-sys-color-on-secondary-container)',
                      borderRadius: '4px',
                      display: 'inline-block',
                      marginBottom: '0.25rem',
                    }}
                  >
                    📦 {(piece as ConsolidatedPiece).moduleName}
                    {typeof (piece as ConsolidatedPiece).moduleInstanceIndex === 'number' &&
                    (piece as ConsolidatedPiece).moduleInstanceIndex > 1
                      ? ` #${(piece as ConsolidatedPiece).moduleInstanceIndex}`
                      : ''}
                  </span>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '0.98rem', color: 'var(--md-sys-color-on-surface)' }}>
                    {translatePieceRole(piece.role)}
                  </strong>
                  {batchMultiplier > 1 && (
                    <span
                      className="m3-badge m3-badge--neutral"
                      style={{ fontSize: '0.72rem', fontWeight: 700 }}
                      title={`Cantidad por lote (${batchMultiplier} módulos)`}
                    >
                      {`×${batchMultiplier} u.`}
                    </span>
                  )}
                  <code className="piece-tag" style={{ fontSize: '0.75rem' }}>{piece.id}</code>
                </div>
              </div>

              <span
                className={`m3-badge ${piece.structural ? 'm3-badge--success' : 'm3-badge--neutral'}`}
                style={{ fontSize: '0.72rem', fontWeight: 600, flexShrink: 0 }}
              >
                {piece.structural ? '✓ Estructural' : 'No estructural'}
              </span>
            </div>

            {/* Big Prominent Cutting Dimension Banner */}
            <div
              style={{
                backgroundColor: 'var(--md-sys-color-primary-container)',
                color: 'var(--md-sys-color-on-primary-container)',
                padding: '0.65rem 0.85rem',
                borderRadius: '12px',
                border: '1px solid var(--md-sys-color-primary)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
              }}
            >
              <div>
                <span style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', opacity: 0.85, display: 'block' }}>
                  🪚 Medida de Corte (Sierra)
                </span>
                <span style={{ fontSize: '1.35rem', fontWeight: 900, letterSpacing: '-0.02em' }}>
                  {cutStr}
                </span>
              </div>
              <span style={{ fontSize: '0.85rem', fontWeight: 800 }}>
                {piece.thicknessMm} mm
              </span>
            </div>

            {/* Finished Size & Material */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem', flexWrap: 'wrap', gap: '0.35rem' }}>
              <span style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                📐 Medida Final: <strong>{finishedStr}</strong>
              </span>
              <span className="m3-badge m3-badge--neutral piece-material-badge" style={{ fontSize: '0.75rem' }}>
                🪵 {matName}
              </span>
            </div>

            {/* Tapacantos & Deflection */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.8rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 600, color: 'var(--md-sys-color-outline)' }}>🏷️ Cantos:</span>
                {bandedEdges.length > 0 ? (
                  bandedEdges.map((b, idx) => (
                    <span
                      key={idx}
                      className="m3-badge m3-badge--neutral"
                      style={{ fontSize: '0.72rem', padding: '0.1rem 0.35rem' }}
                    >
                      {`${translateEdgeFace(b.faceId)} (${b.thicknessMm}mm)`}
                    </span>
                  ))
                ) : (
                  <span style={{ opacity: 0.7, fontStyle: 'italic', fontSize: '0.75rem' }}>Sin tapacantos</span>
                )}
              </div>

              {deflection && (
                <div
                  className={`m3-badge ${deflection.hasWarning ? 'm3-badge--warning' : 'm3-badge--success'}`}
                  style={{ alignSelf: 'flex-start', fontSize: '0.75rem', padding: '0.2rem 0.5rem' }}
                >
                  {deflection.hasWarning
                    ? `⚠️ Flecha: ${deflection.calculatedDeflectionMm.toFixed(2)} mm (máx ${deflection.allowableDeflectionMm.toFixed(2)} mm)`
                    : `✓ Flecha: ${deflection.calculatedDeflectionMm.toFixed(2)} mm (ok)`}
                </div>
              )}

              {/* Secondary operations (notches, diagonal cuts) */}
              {piece.secondaryCuts && piece.secondaryCuts.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', marginTop: '0.2rem' }}>
                  {piece.secondaryCuts.map((sc, scIdx) => (
                    <div
                      key={scIdx}
                      style={{
                        padding: '4px 8px',
                        borderRadius: '6px',
                        backgroundColor: 'var(--md-sys-color-warning-container)',
                        color: 'var(--md-sys-color-on-warning-container)',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '5px',
                      }}
                    >
                      <span>✂️</span>
                      <span>{sc.description}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Actions: Machining modal button if enabled */}
            {onOpenMachiningModal && (
              <div style={{ marginTop: '0.25rem', paddingTop: '0.5rem', borderTop: '1px solid var(--md-sys-color-outline-variant)' }}>
                <button
                  type="button"
                  className="m3-button m3-button--tonal"
                  style={{ width: '100%', minHeight: '44px', fontSize: '0.84rem', fontWeight: 700 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenMachiningModal(piece.id);
                  }}
                  title="Ver y editar plano técnico 2D con cotas de taller (Cara A / Cara B)"
                >
                  🛠️ Plano de Taller / Cotas (Cara A/B)
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  const renderPiecesContent = (contentPieces: (ResolvedPieceWithCutSize | ConsolidatedPiece)[]) => {
    if (displayFormat === 'cards') {
      return renderPiecesCards(contentPieces);
    }
    return renderPiecesTable(contentPieces as ResolvedPieceWithCutSize[]);
  };

  return (
    <section aria-labelledby="pieces-heading" className="m3-card piece-list-view">
      <div className="m3-card__header">
        {projectModulesCount !== undefined && projectModulesCount > 1 && onProjectScopeChange && (
          <div style={{ marginBottom: '0.85rem' }}>
            <div className="m3-segmented-button" role="radiogroup" aria-label="Alcance del Despiece">
              <button
                type="button"
                role="radio"
                aria-checked={projectScope !== 'all-modules'}
                className={`m3-segmented-button__item ${projectScope !== 'all-modules' ? 'selected' : ''}`}
                onClick={() => onProjectScopeChange('current-module')}
                style={{ minHeight: '44px' }}
              >
                📌 Módulo Actual ({currentModuleName || 'Activo'})
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={projectScope === 'all-modules'}
                className={`m3-segmented-button__item ${projectScope === 'all-modules' ? 'selected' : ''}`}
                onClick={() => onProjectScopeChange('all-modules')}
                style={{ minHeight: '44px' }}
              >
                📦 Todo el Proyecto ({projectModulesCount} módulos)
              </button>
            </div>
          </div>
        )}

        {/* Wave 3 Sub-view Switch: Technical Cut List vs Commercial Quote */}
        {commercialQuoteConfig && onUpdateCommercialQuoteConfig && onExportCommercialQuotePdf && (
          <div style={{ marginBottom: '0.85rem' }}>
            <div className="m3-segmented-button" role="tablist" aria-label="Vista de Despiece y Presupuesto">
              <button
                type="button"
                role="tab"
                aria-selected={activeSubTab === 'cutlist'}
                className={`m3-segmented-button__item ${activeSubTab === 'cutlist' ? 'selected' : ''}`}
                onClick={() => setActiveSubTab('cutlist')}
                style={{ minHeight: '48px', fontWeight: 600 }}
              >
                📋 Despiece y Cortes
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeSubTab === 'quote'}
                className={`m3-segmented-button__item ${activeSubTab === 'quote' ? 'selected' : ''}`}
                onClick={() => setActiveSubTab('quote')}
                style={{ minHeight: '48px', fontWeight: 600 }}
              >
                💰 Presupuesto Comercial
              </button>
            </div>
          </div>
        )}

        {activeSubTab === 'quote' && commercialQuoteConfig && onUpdateCommercialQuoteConfig && onExportCommercialQuotePdf && (
          <CommercialQuoteView
            quote={commercialQuote ?? null}
            quoteConfig={commercialQuoteConfig}
            projectScope={projectScope}
            projectName={projectName}
            clientName={clientName}
            onUpdateQuoteConfig={onUpdateCommercialQuoteConfig}
            onExportCommercialQuotePdf={onExportCommercialQuotePdf}
            onExportPlacacentroCsv={onExportPlacacentroCsv}
          />
        )}
      </div>

      {activeSubTab !== 'quote' && (
        <>
          <div className="m3-card__header">
            <div className="piece-list-header-row">
          <div>
            <h2 id="pieces-heading" className="m3-card__title">
              📋 {projectScope === 'all-modules' ? 'Despiece Consolidado del Proyecto' : 'Despiece de Taller'} ({totalPieceCount} piezas)
              <span className="visually-hidden">{`Pieces Cut List (${totalPieceCount})`}</span>
            </h2>
            <p className="m3-card__subtitle">
              Planilla de corte con medidas finales terminadas y descuento de tapacantos para escuadradora.
            </p>
          </div>
          <div className="piece-summary-badges" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span className="m3-badge m3-badge--neutral">
              Total: <strong>{totalPieceCount} piezas</strong>
            </span>
            <span className="m3-badge m3-badge--neutral">
              Tapacantos: <strong>{totalEdgeBandMeters.toFixed(2)} m</strong>
            </span>
            {onExportShoppingListPdf && filteredPieces.length > 0 && (
              <button
                type="button"
                className="m3-button m3-button--tonal"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.35rem 0.75rem',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  borderRadius: '8px',
                }}
                onClick={onExportShoppingListPdf}
                title="Descargar checklist PDF de compras: placas enteras, tapacantos con merma y herrajes"
              >
                <span>🛒 Materiales PDF</span>
              </button>
            )}
            {onExportShoppingListCsv && filteredPieces.length > 0 && (
              <button
                type="button"
                className="m3-button m3-button--outlined"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.35rem 0.75rem',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  borderRadius: '8px',
                }}
                onClick={onExportShoppingListCsv}
                title="Descargar lista de compras (BOM) en CSV: placas, tapacantos y herrajes para Excel"
              >
                <span>🛒 Materiales CSV</span>
              </button>
            )}
            {onExportPlacacentroCsv && filteredPieces.length > 0 && (
              <button
                type="button"
                className="m3-button m3-button--outlined"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.35rem 0.75rem',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  borderRadius: '8px',
                }}
                onClick={onExportPlacacentroCsv}
                title="Descargar planilla formato Placacentro (CorteCloud / Lepton / Optimik: Largo × Ancho × Veta × L1/L2/A1/A2)"
              >
                <span>🏭 CSV Placacentro</span>
              </button>
            )}
            {onExportMachiningPdf && filteredPieces.length > 0 && (
              <button
                type="button"
                className="m3-button m3-button--tonal"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.35rem 0.75rem',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  borderRadius: '8px',
                }}
                onClick={() => onExportMachiningPdf()}
                title="Descargar planos de mecanizado de taller en PDF para todas las piezas"
              >
                <span>📑 Planos PDF</span>
              </button>
            )}
            {onExportMachiningDxf && filteredPieces.length > 0 && (
              <button
                type="button"
                className="m3-button m3-button--outlined"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.35rem 0.75rem',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  borderRadius: '8px',
                }}
                onClick={() => onExportMachiningDxf()}
                title="Descargar archivos DXF para CNC de todas las piezas"
              >
                <span>📐 CNC (DXF)</span>
              </button>
            )}
            {enablePieceLabels !== false && filteredPieces.length > 0 && (
              <button
                type="button"
                className="m3-button m3-button--primary"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.35rem 0.85rem',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  borderRadius: '8px',
                }}
                onClick={() => setIsLabelModalOpen(true)}
              >
                <span>🏷️ Imprimir Etiquetas</span>
              </button>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.75rem' }}>
          {uniqueMaterials.length > 1 && (
            <div className="material-filter-bar" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.85rem', alignSelf: 'center', fontWeight: 600 }}>Filtrar por material:</span>
              <button
                type="button"
                className={`m3-btn m3-btn--small ${selectedMaterial === 'all' ? 'm3-btn--primary' : 'm3-btn--text'}`}
                onClick={() => setSelectedMaterial('all')}
              >
                Todos ({pieces.length * batchMultiplier})
              </button>
              {uniqueMaterials.map((matId) => {
                const count = pieces.filter((p) => p.materialId === matId).length * batchMultiplier;
                return (
                  <button
                    key={matId}
                    type="button"
                    className={`m3-btn m3-btn--small ${selectedMaterial === matId ? 'm3-btn--primary' : 'm3-btn--text'}`}
                    onClick={() => setSelectedMaterial(matId)}
                  >
                    {materials?.find((m) => m.id === matId)?.name ?? matId} ({count})
                  </button>
                );
              })}
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            {/* Format Switcher: Mobile Cards vs Technical Table */}
            <div className="m3-segmented-button">
              <button
                type="button"
                className={`m3-segmented-button__item ${displayFormat === 'cards' ? 'selected' : ''}`}
                onClick={() => setDisplayFormat('cards')}
                title="Ver fichas de corte compactas para taller"
                style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem' }}
              >
                🃏 Fichas
              </button>
              <button
                type="button"
                className={`m3-segmented-button__item ${displayFormat === 'table' ? 'selected' : ''}`}
                onClick={() => setDisplayFormat('table')}
                title="Ver tabla técnica completa"
                style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem' }}
              >
                📊 Tabla
              </button>
            </div>

            {selectedMaterial === 'all' && (
              <div style={{ display: 'flex', gap: '0.35rem' }}>
                <button
                  type="button"
                  className={`m3-btn m3-btn--small ${viewMode === 'grouped' ? 'm3-btn--tonal' : 'm3-btn--text'}`}
                  onClick={() => setViewMode('grouped')}
                >
                  📁 Agrupar por Placa
                </button>
                <button
                  type="button"
                  className={`m3-btn m3-btn--small ${viewMode === 'flat' ? 'm3-btn--tonal' : 'm3-btn--text'}`}
                  onClick={() => setViewMode('flat')}
                >
                  📄 Lista Corrida
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {warningList.length > 0 && (
        <div className="m3-alert m3-alert--warning" role="alert" style={{ marginBottom: '1rem' }}>
          <span className="m3-alert__icon" aria-hidden="true">⚠️</span>
          <div>
            <strong>Aviso de flexión en estante:</strong> Se detectó deflexión superior al límite admisible en {warningList.length} estante(s). Verifique el vano o aumente el espesor.
          </div>
        </div>
      )}

      {/* Grouped by plate / material mode (Point 10) */}
      {viewMode === 'grouped' && selectedMaterial === 'all' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {uniqueMaterials.map((matId) => {
            const matPieces = pieces.filter((p) => p.materialId === matId);
            const matEdgeMeters =
              matPieces.reduce((acc, p) => {
                return acc + p.bandedEdges.reduce((bAcc, b) => bAcc + b.lengthMm / 1000, 0);
              }, 0) * batchMultiplier;
            const matObj = materials?.find((m) => m.id === matId);

            return (
              <div key={matId} className="m3-plate-group-card">
                <div className="m3-plate-group-header">
                  <div>
                    <span className="m3-plate-title">
                      🪵 Placa: {matObj?.name ?? matId}
                    </span>
                    <span style={{ fontSize: '0.85rem', color: 'var(--md-sys-color-on-surface-variant)', marginLeft: '0.5rem' }}>
                      (Espesor base: {matPieces[0]?.thicknessMm} mm)
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <span className="m3-plate-badge">
                      {matPieces.length * batchMultiplier} piezas de corte
                    </span>
                    <span className="m3-badge m3-badge--neutral">
                      Tapacantos: {matEdgeMeters.toFixed(2)} m
                    </span>
                  </div>
                </div>
                {renderPiecesContent(matPieces)}
              </div>
            );
          })}
        </div>
      ) : (
        renderPiecesContent(filteredPieces)
      )}

      {/* Selected Piece Inspector & Inline Property Editor (Point 10 & Point 8) */}
      {selectedPiece && (
        <div className="m3-inspector-card" style={{ marginTop: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <h4 style={{ margin: 0, fontSize: '1rem', color: 'var(--md-sys-color-primary)' }}>
              🔧 Modificar Placa Seleccionada: <code>{selectedPiece.id}</code> (
              {translatePieceRole(selectedPiece.role)})
            </h4>
            <button
              type="button"
              className="m3-btn m3-btn--small m3-btn--outlined"
              onClick={() => onSelectPiece?.(null)}
            >
              Cerrar Inspector
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem' }}>
            {/* Material */}
            <div>
              <label
                htmlFor={`list-material-override-${selectedPiece.id}`}
                style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.25rem' }}
              >
                🪵 Material:
              </label>
              <select
                id={`list-material-override-${selectedPiece.id}`}
                className="m3-select"
                style={{ width: '100%', fontSize: '0.85rem' }}
                value={pieceMaterialOverrides?.[selectedPiece.id] ?? selectedPiece.materialId}
                onChange={(e) => onSetPieceMaterial?.(selectedPiece.id, e.target.value || null)}
              >
                {materials?.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name ?? m.id} ({m.thicknessMm} mm)
                  </option>
                ))}
              </select>
            </div>

            {/* Thickness */}
            <div>
              <label
                htmlFor={`list-thickness-override-${selectedPiece.id}`}
                style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.25rem' }}
              >
                📏 Espesor (mm):
              </label>
              <input
                id={`list-thickness-override-${selectedPiece.id}`}
                type="number"
                className="m3-input"
                style={{ width: '100%', fontSize: '0.85rem', padding: '0.35rem 0.5rem' }}
                min={3}
                max={50}
                value={pieceThicknessOverrides?.[selectedPiece.id] ?? selectedPiece.thicknessMm}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (!isNaN(val) && val > 0) {
                    onSetPieceThickness?.(selectedPiece.id, val);
                  }
                }}
              />
            </div>

            {/* Edge Band Override */}
            <div>
              <span style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.25rem' }}>
                🏷️ Cantos / Tapacantos:
              </span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.35rem', fontSize: '0.8rem' }}>
                {(['top', 'bottom', 'left', 'right'] as const).map((edgeKey) => {
                  const label =
                    edgeKey === 'top'
                      ? 'Sup'
                      : edgeKey === 'bottom'
                      ? 'Inf'
                      : edgeKey === 'left'
                      ? 'Izq'
                      : 'Der';
                  const isBanded =
                    pieceEdgeBandOverrides?.[selectedPiece.id]?.[edgeKey] ??
                    selectedPiece.bandedEdges.some((b) => b.faceId.toLowerCase().includes(edgeKey));

                  return (
                    <M3ToggleRow
                      key={edgeKey}
                      id={`piecelist-edge-${selectedPiece.id}-${edgeKey}`}
                      label={label}
                      checked={Boolean(isBanded)}
                      compact
                      onChange={(checked) => {
                        const current = pieceEdgeBandOverrides?.[selectedPiece.id] ?? {
                          top: selectedPiece.bandedEdges.some((b) => b.faceId.toLowerCase().includes('top')),
                          bottom: selectedPiece.bandedEdges.some((b) => b.faceId.toLowerCase().includes('bottom')),
                          left: selectedPiece.bandedEdges.some((b) => b.faceId.toLowerCase().includes('left')),
                          right: selectedPiece.bandedEdges.some((b) => b.faceId.toLowerCase().includes('right')),
                        };
                        onSetPieceEdgeBands?.(selectedPiece.id, {
                          ...current,
                          [edgeKey]: checked,
                        });
                      }}
                    />
                  );
                })}
              </div>
              {edgeBands && edgeBands.length > 0 && (
                <div style={{ marginTop: '0.35rem' }}>
                  <select
                    aria-label={`Tipo de tapacanto para ${selectedPiece.id}`}
                    className="m3-select"
                    style={{ width: '100%', fontSize: '0.75rem', padding: '0.2rem' }}
                    value={pieceEdgeBandOverrides?.[selectedPiece.id]?.edgeBandId ?? ''}
                    onChange={(e) => {
                      const current = pieceEdgeBandOverrides?.[selectedPiece.id] ?? {
                        top: selectedPiece.bandedEdges.some((b) => b.faceId.toLowerCase().includes('top')),
                        bottom: selectedPiece.bandedEdges.some((b) => b.faceId.toLowerCase().includes('bottom')),
                        left: selectedPiece.bandedEdges.some((b) => b.faceId.toLowerCase().includes('left')),
                        right: selectedPiece.bandedEdges.some((b) => b.faceId.toLowerCase().includes('right')),
                      };
                      onSetPieceEdgeBands?.(selectedPiece.id, {
                        ...current,
                        edgeBandId: e.target.value || undefined,
                      });
                    }}
                  >
                    <option value="">Por defecto del módulo</option>
                    {edgeBands.map((eb) => (
                      <option key={eb.id} value={eb.id}>
                        {eb.id} ({eb.thicknessMm} mm)
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Machining Modal & Info */}
            <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: '0.4rem' }}>
              <div style={{ fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                Corte sierra: <strong>{selectedPiece.cutDimensionsMm.width} × {selectedPiece.cutDimensionsMm.height} mm</strong>
              </div>
              {onOpenMachiningModal && (
                <button
                  type="button"
                  className="m3-btn m3-btn--tonal"
                  style={{ width: '100%', fontSize: '0.85rem' }}
                  onClick={() => onOpenMachiningModal(selectedPiece.id)}
                >
                  🛠️ Mecanizados de Placa
                </button>
              )}
            </div>
          </div>
        </div>
      )}
        </>
      )}

      {/* Label Export Modal */}
      <LabelExportModal
        isOpen={isLabelModalOpen}
        onClose={() => setIsLabelModalOpen(false)}
        pieces={labelPieces}
        materials={materials ?? []}
        edgeBands={edgeBands ?? []}
        machiningList={machiningList}
        orderId={orderId}
        clientName={clientName}
        moduleId={moduleId}
        moduleName={currentModuleName}
      />
    </section>
  );
}
