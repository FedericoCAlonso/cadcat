import { jsPDF } from 'jspdf';
import { type ResolvedPieceWithCutSize } from './edgeBand';
import {
  type DrillOperation,
  type FaceType,
  type CustomPieceOperation,
  customDrillToDrillOperation,
} from '../model/operation';
import { translateRoleKey } from '../locales';
import { DEFAULT_UI_CONFIG } from '../config';

export interface SheetOperationItem {
  id: string;
  faceType: FaceType;
  faceId: string;
  diameterMm: number;
  depthMm: number;
  isThrough: boolean;
  xMm: number;
  yMm: number;
  distFromLeftMm: number;
  distFromBottomMm: number;
  distFromRightMm: number;
  distFromTopMm: number;
  description: string;
  sourceJointKind?: string;
}

export interface PieceBandedEdges {
  top: boolean;
  bottom: boolean;
  left: boolean;
  right: boolean;
}

export interface PieceBandedEdgeThicknessMm {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface PieceMachiningSheet {
  pieceId: string;
  role: string;
  materialId: string;
  dimensionsMm: {
    width: number;
    height: number;
    thickness: number;
  };
  cutDimensionsMm: {
    width: number;
    height: number;
  };
  bandedEdges: PieceBandedEdges;
  /** Exact edgeband thicknesses (mm) per edge for asymmetric DXF datum offsets. */
  bandedEdgeThicknessMm?: PieceBandedEdgeThicknessMm;
  faceAOperations: SheetOperationItem[];
  faceBOperations: SheetOperationItem[];
  edgeOperations: SheetOperationItem[];
  customOperations?: CustomPieceOperation[];
  totalOperations: number;
  requiresTurn: boolean;
  turnInstructions: string;
}

/**
 * Builds a piece machining sheet for manual workshop machines.
 * Computes coordinates from datum reference edges (Left X=0, Bottom Y=0).
 */
export function buildPieceMachiningSheet(
  piece: ResolvedPieceWithCutSize,
  operations: DrillOperation[],
  customOperations: CustomPieceOperation[] = [],
): PieceMachiningSheet {
  const pWidth = piece.dimensionsMm?.width ?? piece.cutDimensionsMm.width;
  const pHeight = piece.dimensionsMm?.height ?? piece.cutDimensionsMm.height;
  const pThickness = piece.thicknessMm;

  // Extract banded edges & exact thicknesses from piece
  const bandedEdges: PieceBandedEdges = {
    top: false,
    bottom: false,
    left: false,
    right: false,
  };
  const bandedEdgeThicknessMm: PieceBandedEdgeThicknessMm = {
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
  };

  for (const b of piece.bandedEdges ?? []) {
    const fId = b.faceId.toLowerCase();
    const t = typeof b.thicknessMm === 'number' && b.thicknessMm > 0 ? b.thicknessMm : 0;
    if (fId.includes('top')) {
      bandedEdges.top = true;
      bandedEdgeThicknessMm.top = t;
    }
    if (fId.includes('bottom')) {
      bandedEdges.bottom = true;
      bandedEdgeThicknessMm.bottom = t;
    }
    if (fId.includes('left')) {
      bandedEdges.left = true;
      bandedEdgeThicknessMm.left = t;
    }
    if (fId.includes('right')) {
      bandedEdges.right = true;
      bandedEdgeThicknessMm.right = t;
    }
  }

  const pieceCustomOps = (customOperations ?? []).filter((op) => op.pieceId === piece.id);
  const pieceOps = operations.filter((op) => op.pieceId === piece.id);
  const existingOpIds = new Set(pieceOps.map((op) => op.id));

  // Convert custom drill operations to participate in drill tables and coordinate cotas (avoiding duplicates)
  for (const cop of pieceCustomOps) {
    if (cop.kind === 'drill' && !existingOpIds.has(cop.id)) {
      pieceOps.push(customDrillToDrillOperation(cop));
      existingOpIds.add(cop.id);
    }
  }

  const faceAOperations: SheetOperationItem[] = [];
  const faceBOperations: SheetOperationItem[] = [];
  const edgeOperations: SheetOperationItem[] = [];

  for (const op of pieceOps) {
    const x = Math.round(op.positionMm.x * 10) / 10;
    const y = Math.round(op.positionMm.y * 10) / 10;

    const item: SheetOperationItem = {
      id: op.id,
      faceType: op.faceType,
      faceId: op.faceId,
      diameterMm: op.diameterMm,
      depthMm: op.depthMm,
      isThrough: op.isThrough,
      xMm: x,
      yMm: y,
      distFromLeftMm: x,
      distFromBottomMm: y,
      distFromRightMm: Math.round(Math.max(0, pWidth - x) * 10) / 10,
      distFromTopMm: Math.round(Math.max(0, pHeight - y) * 10) / 10,
      description: op.description ?? `Perforación ${op.sourceJointKind ?? 'manual'}`,
      sourceJointKind: op.sourceJointKind,
    };

    if (op.faceType === 'face-B') {
      faceBOperations.push(item);
      if (op.isThrough) {
        const mirroredX = Math.round(Math.max(0, pWidth - x) * 10) / 10;
        faceAOperations.push({
          ...item,
          id: `${op.id}-through-A`,
          faceType: 'face-A',
          xMm: mirroredX,
          distFromLeftMm: mirroredX,
          distFromRightMm: x,
          description: `${item.description} (Pasante)`,
        });
      }
    } else if (op.faceType === 'edge') {
      edgeOperations.push(item);
    } else {
      faceAOperations.push(item);
      if (op.isThrough) {
        const mirroredX = Math.round(Math.max(0, pWidth - x) * 10) / 10;
        faceBOperations.push({
          ...item,
          id: `${op.id}-through-B`,
          faceType: 'face-B',
          xMm: mirroredX,
          distFromLeftMm: mirroredX,
          distFromRightMm: x,
          description: `${item.description} (Pasante)`,
        });
      }
    }
  }

  const hasDirectFaceBOps =
    pieceOps.some((op) => op.faceType === 'face-B') ||
    pieceCustomOps.some((op) => op.faceType === 'face-B');
  const hasThroughOnB = !hasDirectFaceBOps && faceBOperations.some((o) => o.isThrough);

  const requiresTurn = hasDirectFaceBOps;
  const turnInstructions = hasDirectFaceBOps
    ? 'GIRAR LA PIEZA: Contiene operaciones independientes en Cara B. Girar la pieza sobre su eje vertical para mecanizar Cara B.'
    : hasThroughOnB
    ? 'Perforaciones pasantes: Los agujeros pasantes atraviesan el tablero y son visibles desde ambas caras.'
    : 'No requiere giro: Todo el mecanizado de cara está en Cara A.';

  return {
    pieceId: piece.id,
    role: piece.role,
    materialId: piece.materialId,
    dimensionsMm: {
      width: pWidth,
      height: pHeight,
      thickness: pThickness,
    },
    cutDimensionsMm: {
      width: piece.cutDimensionsMm.width,
      height: piece.cutDimensionsMm.height,
    },
    bandedEdges,
    bandedEdgeThicknessMm,
    faceAOperations,
    faceBOperations,
    edgeOperations,
    customOperations: pieceCustomOps,
    totalOperations: pieceOps.length + pieceCustomOps.filter((o) => o.kind !== 'drill').length,
    requiresTurn,
    turnInstructions,
  };
}

/**
 * Builds machining sheets for all pieces in a module.
 */
export function buildModuleMachiningSheets(
  pieces: ResolvedPieceWithCutSize[],
  operations: DrillOperation[],
  customOperations: CustomPieceOperation[] = [],
): PieceMachiningSheet[] {
  return pieces.map((p) => buildPieceMachiningSheet(p, operations, customOperations));
}

/**
 * Returns human-readable semantic orientation for a piece's Face A or Face B.
 */
export function getFaceSemanticLabel(role: string, face: 'face-A' | 'face-B'): string {
  const r = role.toLowerCase();
  const isA = face === 'face-A';
  if (r.includes('side') || r.includes('partition') || r.includes('lateral')) {
    return isA ? 'Cara Interior (Montaje estantes y guías)' : 'Cara Exterior (Avellanados y tornillos)';
  }
  if (
    r.includes('shelf') ||
    r.includes('bottom') ||
    r.includes('roof') ||
    r.includes('estante') ||
    r.includes('piso') ||
    r.includes('techo')
  ) {
    return isA ? 'Cara Superior' : 'Cara Inferior';
  }
  if (r.includes('door') || r.includes('front') || r.includes('puerta') || r.includes('frente')) {
    return isA ? 'Cara Exterior (Frente visible)' : 'Cara Interior (Reverso)';
  }
  return isA ? 'Cara A (Frente)' : 'Cara B (Reverso)';
}

interface DistributedTick1D {
  id: string;
  rawPos: number;
  renderedPos: number;
  label: string;
  shifted: boolean;
}

/**
 * Pure 1D layout helper that distributes dimension tick labels along an axis
 * without dropping distinct values or allowing overlaps.
 */
function distributeTicks1D(
  ticks: Array<{ id: string; rawPos: number; label: string }>,
  minPos: number,
  maxPos: number,
  minGap: number,
): DistributedTick1D[] {
  if (ticks.length === 0) return [];
  const sorted = [...ticks]
    .sort((a, b) => a.rawPos - b.rawPos)
    .map((t) => ({
      ...t,
      renderedPos: Math.max(minPos, Math.min(maxPos, t.rawPos)),
      shifted: false,
    }));

  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]!;
    const curr = sorted[i]!;
    if (curr.renderedPos < prev.renderedPos + minGap) {
      curr.renderedPos = prev.renderedPos + minGap;
    }
  }

  const last = sorted[sorted.length - 1]!;
  if (last.renderedPos > maxPos) {
    last.renderedPos = maxPos;
    for (let i = sorted.length - 2; i >= 0; i--) {
      const next = sorted[i + 1]!;
      const curr = sorted[i]!;
      if (curr.renderedPos > next.renderedPos - minGap) {
        curr.renderedPos = Math.max(minPos, next.renderedPos - minGap);
      }
    }
  }

  for (const item of sorted) {
    item.shifted = Math.abs(item.renderedPos - item.rawPos) > 1.5;
  }

  return sorted;
}

export interface ResponsiveCanvasLayout {
  viewBoxWidth: number;
  viewBoxHeight: number;
  scale: number;
  drawW: number;
  drawH: number;
  originX: number;
  originY: number;
  datumX: number;
  datumY: number;
  turnOffset: number;
}

/**
 * Pure helper computing a responsive SVG viewBox and drawing coordinates
 * tailored to the piece's real aspect ratio (and optional 90°/270° rotation),
 * maximizing board fill on mobile screens without fixed 800x520 dead borders.
 */
export function computeResponsiveCanvasLayout(
  pieceWidthMm: number,
  pieceHeightMm: number,
  options: {
    rotationDeg?: number;
    hasTurnBanner?: boolean;
    compact?: boolean;
  } = {},
): ResponsiveCanvasLayout {
  const safeW = Math.max(1, pieceWidthMm);
  const safeH = Math.max(1, pieceHeightMm);
  const rot = ((options.rotationDeg ?? 0) % 360 + 360) % 360;
  const isQuarterTurn = rot === 90 || rot === 270;
  const effectiveW = isQuarterTurn ? safeH : safeW;
  const effectiveH = isQuarterTurn ? safeW : safeH;

  const isPortrait = effectiveH >= effectiveW;
  const targetDrawW = options.compact ? (isPortrait ? 340 : 460) : 460;
  const targetDrawH = options.compact ? (isPortrait ? 460 : 320) : 340;

  const scale = Math.min(targetDrawW / safeW, targetDrawH / safeH, 1.5);
  const drawW = safeW * scale;
  const drawH = safeH * scale;

  const turnOffset = options.hasTurnBanner ? 38 : 0;
  const visualW = isQuarterTurn ? drawH : drawW;
  const visualH = isQuarterTurn ? drawW : drawH;

  const viewBoxWidth = Math.ceil(visualW + 96);
  const viewBoxHeight = Math.ceil(visualH + 86 + turnOffset);

  const originX = (viewBoxWidth - drawW) / 2;
  const originY = turnOffset + (viewBoxHeight - turnOffset - drawH) / 2;
  const datumX = originX;
  const datumY = originY + drawH;

  return {
    viewBoxWidth,
    viewBoxHeight,
    scale,
    drawW,
    drawH,
    originX,
    originY,
    datumX,
    datumY,
    turnOffset,
  };
}

/**
 * Renders an SVG technical drawing for Face A or Face B of a piece.
 */
export function renderPieceMachiningSvg(
  sheet: PieceMachiningSheet,
  face: 'face-A' | 'face-B',
  options: {
    svgWidth?: number;
    svgHeight?: number;
    fitContent?: boolean;
    minFontSizePx?: number;
    targetViewportWidthPx?: number;
  } = {},
): string {
  const widthMm = sheet.dimensionsMm.width;
  const heightMm = sheet.dimensionsMm.height;
  const ops = face === 'face-A' ? sheet.faceAOperations : sheet.faceBOperations;

  const fitContent = options.fitContent === true;
  const hasTurnBanner = face === 'face-B' && sheet.requiresTurn;
  const turnBannerH = hasTurnBanner ? 40 : 0;

  let targetWidth: number;
  let targetHeight: number;
  let scale: number;
  let drawW: number;
  let drawH: number;
  let originX: number;
  let originY: number;

  if (fitContent) {
    const targetDrawW = 460;
    const targetDrawH = 290;
    scale = Math.min(
      targetDrawW / Math.max(1, widthMm),
      targetDrawH / Math.max(1, heightMm),
    );
    drawW = widthMm * scale;
    drawH = heightMm * scale;

    const marginL = 94;
    const marginR = 54;
    const marginT = 28 + turnBannerH;
    const marginB = 82;

    targetWidth = Math.ceil(marginL + drawW + marginR);
    targetHeight = Math.ceil(marginT + drawH + marginB);
    originX = marginL;
    originY = marginT;
  } else {
    targetWidth = options.svgWidth ?? 640;
    targetHeight = options.svgHeight ?? 420;
    const margin = 50;
    const availableDrawW = targetWidth - 2 * margin;
    const availableDrawH = targetHeight - 2 * margin - turnBannerH;
    scale = Math.min(availableDrawW / widthMm, availableDrawH / heightMm, 1.2);
    drawW = widthMm * scale;
    drawH = heightMm * scale;
    originX = margin + (availableDrawW - drawW) / 2;
    originY = margin + (availableDrawH - drawH) / 2 + turnBannerH;
  }

  const minFontPx =
    options.minFontSizePx ?? DEFAULT_UI_CONFIG.machiningSheetMinFontSizePx ?? 11;
  const targetVp =
    options.targetViewportWidthPx ?? DEFAULT_UI_CONFIG.machiningSheetTargetCardWidthPx ?? 350;
  const scaleRatio = fitContent ? Math.max(1, targetWidth / targetVp) : 1;

  const dimFontSize = fitContent ? Math.max(minFontPx, Math.round(minFontPx * scaleRatio)) : 11;
  const cotaFontSize = fitContent ? Math.max(10, Math.round(dimFontSize * 0.88)) : 8;
  const calloutFontSize = fitContent ? Math.max(10, Math.round(dimFontSize * 0.86)) : 8;
  const edgeLabelFontSize = fitContent ? Math.max(9.5, Math.round(dimFontSize * 0.8)) : 8;
  const datumFontSize = fitContent ? Math.max(10, Math.round(dimFontSize * 0.9)) : 10;

  const svgParts: string[] = [];

  svgParts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${targetWidth} ${targetHeight}" width="100%" height="100%" style="background-color: var(--md-sys-color-surface-container-lowest, #fafafa); font-family: sans-serif;">`,
  );

  // Turn banner for Face B
  if (hasTurnBanner) {
    svgParts.push(`
      <rect x="16" y="10" width="${targetWidth - 32}" height="30" rx="6" fill="#fff3cd" stroke="#ffc107" stroke-width="1.5" />
      <text x="${targetWidth / 2}" y="29" text-anchor="middle" font-size="${Math.max(11, Math.min(14, dimFontSize))}" font-weight="bold" fill="#664d03">
        ⚠️ ATENCIÓN: GIRAR LA PIEZA PARA MECANIZAR CARA B
      </text>
    `);
  }

  // Piece Rectangle
  svgParts.push(
    `<rect x="${originX}" y="${originY}" width="${drawW}" height="${drawH}" fill="var(--md-sys-color-surface-container-high, #e8eaed)" stroke="var(--md-sys-color-on-surface, #1f1f1f)" stroke-width="2" />`,
  );

  // Banded Edges (Latón Brass — matches legend "Línea Dorada: Borde con tapacantos")
  const bandStroke = 'var(--accent, #b08a3e)';
  const bandWidth = 4;
  if (sheet.bandedEdges.top) {
    svgParts.push(
      `<line x1="${originX}" y1="${originY}" x2="${originX + drawW}" y2="${originY}" stroke="${bandStroke}" stroke-width="${bandWidth}" />`,
    );
  }
  if (sheet.bandedEdges.bottom) {
    svgParts.push(
      `<line x1="${originX}" y1="${originY + drawH}" x2="${originX + drawW}" y2="${originY + drawH}" stroke="${bandStroke}" stroke-width="${bandWidth}" />`,
    );
  }
  if (sheet.bandedEdges.left) {
    svgParts.push(
      `<line x1="${originX}" y1="${originY}" x2="${originX}" y2="${originY + drawH}" stroke="${bandStroke}" stroke-width="${bandWidth}" />`,
    );
  }
  if (sheet.bandedEdges.right) {
    svgParts.push(
      `<line x1="${originX + drawW}" y1="${originY}" x2="${originX + drawW}" y2="${originY + drawH}" stroke="${bandStroke}" stroke-width="${bandWidth}" />`,
    );
  }

  // Datum Reference Origin Marker at bottom-left (originX, originY + drawH)
  const datumX = originX;
  const datumY = originY + drawH;
  const datumLabelX = fitContent ? -8 : -8;
  const datumLabelY = fitContent ? 68 : 18;
  svgParts.push(`
    <g transform="translate(${datumX}, ${datumY})">
      <circle cx="0" cy="0" r="4" fill="#ba1a1a" />
      <line x1="-12" y1="0" x2="25" y2="0" stroke="#ba1a1a" stroke-width="1.5" />
      <line x1="0" y1="12" x2="0" y2="-25" stroke="#ba1a1a" stroke-width="1.5" />
      <text x="${datumLabelX}" y="${datumLabelY}" font-size="${datumFontSize}" font-weight="bold" fill="#ba1a1a">Datum (0,0)</text>
    </g>
  `);

  // Overall Dimensions and Edge Orientation Reference
  const widthDimLineY = fitContent ? datumY + 42 : datumY + 24;
  const widthDimTextY = fitContent ? datumY + 58 : datumY + 37;
  const heightDimLineX = fitContent ? originX - 66 : originX - 30;
  const heightDimTextX = fitContent ? originX - 78 : originX - 38;

  svgParts.push(`
    <line x1="${originX}" y1="${widthDimLineY}" x2="${originX + drawW}" y2="${widthDimLineY}" stroke="var(--md-sys-color-outline, #747775)" stroke-width="1" />
    <line x1="${originX}" y1="${widthDimLineY - 4}" x2="${originX}" y2="${widthDimLineY + 4}" stroke="var(--md-sys-color-outline, #747775)" stroke-width="1.2" />
    <line x1="${originX + drawW}" y1="${widthDimLineY - 4}" x2="${originX + drawW}" y2="${widthDimLineY + 4}" stroke="var(--md-sys-color-outline, #747775)" stroke-width="1.2" />
    <text x="${originX + drawW / 2}" y="${widthDimTextY}" text-anchor="middle" font-size="${dimFontSize}" font-weight="bold" fill="var(--md-sys-color-on-surface, #444746)">
      Ancho: ${widthMm} mm
    </text>
    <line x1="${heightDimLineX}" y1="${originY}" x2="${heightDimLineX}" y2="${datumY}" stroke="var(--md-sys-color-outline, #747775)" stroke-width="1" />
    <line x1="${heightDimLineX - 4}" y1="${originY}" x2="${heightDimLineX + 4}" y2="${originY}" stroke="var(--md-sys-color-outline, #747775)" stroke-width="1.2" />
    <line x1="${heightDimLineX - 4}" y1="${datumY}" x2="${heightDimLineX + 4}" y2="${datumY}" stroke="var(--md-sys-color-outline, #747775)" stroke-width="1.2" />
    <text x="${heightDimTextX}" y="${originY + drawH / 2}" text-anchor="middle" font-size="${dimFontSize}" font-weight="bold" fill="var(--md-sys-color-on-surface, #444746)" transform="rotate(-90, ${heightDimTextX}, ${originY + drawH / 2})">
      Alto: ${heightMm} mm
    </text>
    <text x="${originX + drawW / 2}" y="${originY - 8}" text-anchor="middle" font-size="${edgeLabelFontSize}" fill="var(--md-sys-color-on-surface-variant, #747775)">
      Borde Superior
    </text>
    <text x="${originX - 6}" y="${originY - 8}" text-anchor="end" font-size="${edgeLabelFontSize}" fill="var(--md-sys-color-on-surface-variant, #747775)">
      Borde Izq.
    </text>
    <text x="${originX + drawW + 6}" y="${originY - 8}" text-anchor="start" font-size="${edgeLabelFontSize}" fill="var(--md-sys-color-on-surface-variant, #747775)">
      Borde Der.
    </text>
  `);

  const customOps = (sheet.customOperations ?? []).filter(
    (op) => op.faceType === face && op.kind !== 'drill',
  );

  if (ops.length === 0 && customOps.length === 0 && sheet.edgeOperations.length === 0) {
    svgParts.push(`
      <text x="${originX + drawW / 2}" y="${originY + drawH / 2}" text-anchor="middle" font-size="14" fill="#747775">
        Sin operaciones en ${face === 'face-A' ? 'Cara A' : 'Cara B'}
      </text>
    `);
  }

  // Draw custom grooves, rebates, and pockets
  for (const cop of customOps) {
    if (cop.kind === 'groove') {
      if (cop.axis === 'x') {
        const gh = Math.max(3, cop.widthMm * scale);
        const gy = datumY - (cop.offsetMm + cop.widthMm) * scale;
        const gx = originX + (cop.startMm ?? 0) * scale;
        const gw = (cop.lengthMm ? cop.lengthMm : (widthMm - (cop.startMm ?? 0))) * scale;

        svgParts.push(`
          <!-- Custom Groove (X) -->
          <g data-op-id="${cop.id}" data-op-kind="custom" style="cursor: pointer;">
            <rect x="${gx}" y="${gy - 6}" width="${gw}" height="${gh + 12}" fill="transparent" />
            <rect x="${gx}" y="${gy}" width="${gw}" height="${gh}" fill="#0b57d0" fill-opacity="0.22" stroke="#0b57d0" stroke-width="1.2" stroke-dasharray="4 2" />
            <line x1="${originX}" y1="${gy + gh / 2}" x2="${originX - 10}" y2="${gy + gh / 2}" stroke="#0b57d0" stroke-width="1" />
            <text x="${gx + gw / 2}" y="${gy + gh / 2 + 3}" text-anchor="middle" font-size="7.5" font-weight="bold" fill="#0b57d0">
              Ranura ${cop.widthMm}x${cop.depthMm}mm (Y: ${cop.offsetMm}mm)
            </text>
          </g>
        `);
      } else {
        const gw = Math.max(3, cop.widthMm * scale);
        const gx = originX + cop.offsetMm * scale;
        const gy = originY + (cop.startMm ?? 0) * scale;
        const gh = (cop.lengthMm ? cop.lengthMm : (heightMm - (cop.startMm ?? 0))) * scale;
        const grooveTextX = gx > originX + 24 ? gx - 6 : gx + gw + 10;

        svgParts.push(`
          <!-- Custom Groove (Y) -->
          <g data-op-id="${cop.id}" data-op-kind="custom" style="cursor: pointer;">
            <rect x="${gx - 6}" y="${gy}" width="${gw + 12}" height="${gh}" fill="transparent" />
            <rect x="${gx}" y="${gy}" width="${gw}" height="${gh}" fill="#0b57d0" fill-opacity="0.22" stroke="#0b57d0" stroke-width="1.2" stroke-dasharray="4 2" />
            <line x1="${gx + gw / 2}" y1="${datumY}" x2="${gx + gw / 2}" y2="${datumY + 10}" stroke="#0b57d0" stroke-width="1" />
            <text x="${grooveTextX}" y="${gy + gh / 2}" text-anchor="middle" font-size="${cotaFontSize}" font-weight="bold" fill="#0b57d0" transform="rotate(-90, ${grooveTextX}, ${gy + gh / 2})">
              Ranura ${cop.widthMm}x${cop.depthMm}mm (X: ${cop.offsetMm}mm)
            </text>
          </g>
        `);
      }
    } else if (cop.kind === 'rebate') {
      let rx = originX;
      let ry = originY;
      let rw = drawW;
      let rh = drawH;

      if (cop.edge === 'top') {
        rh = Math.max(4, cop.widthMm * scale);
      } else if (cop.edge === 'bottom') {
        rh = Math.max(4, cop.widthMm * scale);
        ry = datumY - rh;
      } else if (cop.edge === 'left') {
        rw = Math.max(4, cop.widthMm * scale);
      } else if (cop.edge === 'right') {
        rw = Math.max(4, cop.widthMm * scale);
        rx = originX + drawW - rw;
      }

      const edgeEsMap: Record<string, string> = {
        top: 'Sup.',
        bottom: 'Inf.',
        left: 'Izq.',
        right: 'Der.',
      };
      const rebateEdgeLabel = edgeEsMap[cop.edge] ?? cop.edge;
      svgParts.push(`
        <!-- Custom Rebate -->
        <g data-op-id="${cop.id}" data-op-kind="custom" style="cursor: pointer;">
          <rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="#ffd8e4" fill-opacity="0.45" stroke="#b3261e" stroke-width="1.2" />
          <text x="${rx + rw / 2}" y="${ry + rh / 2 + 3}" text-anchor="middle" font-size="7.5" font-weight="bold" fill="#b3261e">
            Rebaje ${rebateEdgeLabel} ${cop.widthMm}×${cop.depthMm} mm
          </text>
        </g>
      `);
    } else if (cop.kind === 'cutout') {
      const pw = cop.widthMm * scale;
      const ph = cop.heightMm * scale;
      const px = originX + cop.xMm * scale;
      const py = datumY - (cop.yMm + cop.heightMm) * scale;

      svgParts.push(`
        <!-- Custom Pocket / Cutout -->
        <g data-op-id="${cop.id}" data-op-kind="custom" style="cursor: pointer;">
          <rect x="${px}" y="${py}" width="${pw}" height="${ph}" rx="3" fill="#00639b" fill-opacity="0.2" stroke="#00639b" stroke-width="1.5" />
          <line x1="${originX}" y1="${py + ph / 2}" x2="${px}" y2="${py + ph / 2}" stroke="#747775" stroke-dasharray="2 2" stroke-width="1" />
          <line x1="${px + pw / 2}" y1="${datumY}" x2="${px + pw / 2}" y2="${py + ph}" stroke="#747775" stroke-dasharray="2 2" stroke-width="1" />
          <text x="${px + pw / 2}" y="${py + ph / 2 + 3}" text-anchor="middle" font-size="7.5" font-weight="bold" fill="#00639b">
            Fresado ${cop.widthMm}x${cop.heightMm}x${cop.depthMm}mm
          </text>
        </g>
      `);
    }
  }

  // Draw operations with collision-avoiding cota labels & callout boxes
  const uniqueXTicks = new Map<number, { id: string; rawPos: number; label: string }>();
  const uniqueYTicks = new Map<number, { id: string; rawPos: number; label: string }>();
  const placedCallouts: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

  for (let i = 0; i < ops.length; i++) {
    const op = ops[i]!;
    const hx = originX + op.xMm * scale;
    // In technical drawing, Y starts from bottom edge
    const hy = datumY - op.yMm * scale;
    const r = Math.max(3, (op.diameterMm / 2) * scale * 1.5);

    // Dimension lines (cotas) from left edge and bottom edge
    svgParts.push(`
      <line x1="${originX}" y1="${hy}" x2="${hx}" y2="${hy}" stroke="#747775" stroke-dasharray="2 2" stroke-width="1" />
      <line x1="${hx}" y1="${datumY}" x2="${hx}" y2="${hy}" stroke="#747775" stroke-dasharray="2 2" stroke-width="1" />
    `);

    // Hole center mark
    svgParts.push(`
      <circle cx="${hx}" cy="${hy}" r="${r}" fill="${op.isThrough ? '#0b57d0' : '#4f378b'}" fill-opacity="0.25" stroke="#1f1f1f" stroke-width="1.2" />
      <line x1="${hx - r - 3}" y1="${hy}" x2="${hx + r + 3}" y2="${hy}" stroke="#1f1f1f" stroke-width="1" />
      <line x1="${hx}" y1="${hy - r - 3}" x2="${hx}" y2="${hy + r + 3}" stroke="#1f1f1f" stroke-width="1" />
      <circle cx="${hx}" cy="${hy}" r="1.5" fill="#ba1a1a" />
    `);

    // Hole Callout Label — sized to calloutFontSize & collision-free
    const calloutText = `Ø${op.diameterMm}x${op.depthMm}${op.isThrough ? ' 🔄' : ''}`;
    const boxW = Math.max(48, Math.round(calloutText.length * calloutFontSize * 0.62) + 10);
    const boxH = Math.max(13, Math.round(calloutFontSize * 1.45));
    let calloutX = Math.max(originX + boxW / 2 + 4, Math.min(originX + drawW - boxW / 2 - 4, hx));
    let calloutY = hy - r - 5;
    if (calloutY - boxH < originY + 2) {
      calloutY = hy + r + boxH + 4;
    }
    for (let attempt = 0; attempt < 8; attempt++) {
      const candidate = {
        x1: calloutX - boxW / 2 - 2,
        y1: calloutY - boxH - 1,
        x2: calloutX + boxW / 2 + 2,
        y2: calloutY + 2,
      };
      const overlaps = placedCallouts.some(
        (b) => !(candidate.x2 < b.x1 || candidate.x1 > b.x2 || candidate.y2 < b.y1 || candidate.y1 > b.y2),
      );
      if (!overlaps) break;
      calloutY -= boxH + 3;
      if (calloutY - boxH < originY + 2) {
        calloutY = hy + r + boxH + 6 + attempt * (boxH * 0.5);
      }
    }
    placedCallouts.push({
      x1: calloutX - boxW / 2,
      y1: calloutY - boxH,
      x2: calloutX + boxW / 2,
      y2: calloutY,
    });

    const boxTopY = calloutY - boxH + 2;
    const textY = boxTopY + Math.round(boxH * 0.72);
    const calloutCenterY = boxTopY + boxH / 2;
    const needsLeader = Math.hypot(calloutX - hx, calloutCenterY - hy) > r + boxH;

    const hitRadius = Math.max(r + 6, DEFAULT_UI_CONFIG.machiningOperationHitRadiusPx ?? 14);
    svgParts.push(`
      <g data-op-id="${op.id}" data-op-kind="drill" style="cursor: pointer;">
        <circle cx="${hx}" cy="${hy}" r="${hitRadius}" fill="transparent" />
        ${needsLeader ? `<line x1="${hx}" y1="${hy}" x2="${calloutX}" y2="${calloutCenterY}" stroke="var(--md-sys-color-outline, #747775)" stroke-width="0.9" stroke-dasharray="2 2" />` : ''}
        <rect x="${calloutX - boxW / 2}" y="${boxTopY}" width="${boxW}" height="${boxH}" rx="3" fill="var(--md-sys-color-surface-container, #ffffff)" stroke="${op.isThrough ? 'var(--md-sys-color-primary, #0b57d0)' : 'var(--md-sys-color-outline, #c4c7c5)'}" stroke-width="${op.isThrough ? '1.2' : '0.8'}" />
        <text x="${calloutX}" y="${textY}" text-anchor="middle" font-size="${calloutFontSize}" font-weight="bold" fill="${op.isThrough ? 'var(--md-sys-color-primary, #0b57d0)' : 'var(--md-sys-color-on-surface, #1f1f1f)'}">
          ${calloutText}
        </text>
      </g>
    `);

    const xKey = Math.round(op.xMm * 10);
    if (!uniqueXTicks.has(xKey)) {
      uniqueXTicks.set(xKey, { id: `x-${xKey}`, rawPos: hx, label: `X:${op.xMm}` });
    }
    const yKey = Math.round(op.yMm * 10);
    if (!uniqueYTicks.has(yKey)) {
      uniqueYTicks.set(yKey, { id: `y-${yKey}`, rawPos: hy, label: `Y:${op.yMm}` });
    }
  }

  // Distribute all distinct X and Y cotas along external tracks with leader ticks (never dropped)
  const minXGap = Math.max(30, Math.round(cotaFontSize * 3.8));
  const minYGap = Math.max(14, Math.round(cotaFontSize * 1.45));
  const distributedXTicks = distributeTicks1D(
    Array.from(uniqueXTicks.values()),
    originX - 10,
    originX + drawW + 10,
    minXGap,
  );
  const distributedYTicks = distributeTicks1D(
    Array.from(uniqueYTicks.values()),
    originY - 8,
    datumY + 8,
    minYGap,
  );

  const xTickTextY = fitContent ? datumY + 21 : datumY + 13;
  for (const tick of distributedXTicks) {
    svgParts.push(`
      <g class="cota-tick-x">
        <line x1="${tick.rawPos}" y1="${datumY}" x2="${tick.renderedPos}" y2="${xTickTextY - cotaFontSize + 1}" stroke="var(--md-sys-color-primary, #00639b)" stroke-width="0.9" opacity="0.75" />
        <text x="${tick.renderedPos}" y="${xTickTextY}" text-anchor="middle" font-size="${cotaFontSize}" fill="var(--md-sys-color-primary, #00639b)" font-weight="bold">${tick.label}</text>
      </g>
    `);
  }

  const yTickTextX = fitContent ? originX - 14 : originX - 6;
  for (const tick of distributedYTicks) {
    svgParts.push(`
      <g class="cota-tick-y">
        <line x1="${originX}" y1="${tick.rawPos}" x2="${yTickTextX + 3}" y2="${tick.renderedPos}" stroke="var(--md-sys-color-primary, #00639b)" stroke-width="0.9" opacity="0.75" />
        <text x="${yTickTextX}" y="${tick.renderedPos + Math.round(cotaFontSize * 0.35)}" text-anchor="end" font-size="${cotaFontSize}" fill="var(--md-sys-color-primary, #00639b)" font-weight="bold">${tick.label}</text>
      </g>
    `);
  }

  // Draw edge operations on piece perimeter with collision-free labels
  const placedEdgeLabels: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  for (const op of sheet.edgeOperations) {
    const fId = op.faceId.toLowerCase();
    const r = Math.max(2.5, (op.diameterMm / 2) * scale * 1.2);
    const holeDepthPx = Math.max(8, Math.min(op.depthMm * scale, 35));

    let hx = originX;
    let hy = datumY;
    let rectX = originX;
    let rectY = datumY;
    let rectW = 0;
    let rectH = 0;
    let labelX = 0;
    let labelY = 0;
    let textAnchor = 'middle';

    if (fId.includes('left')) {
      hx = originX;
      hy = datumY - op.yMm * scale;
      rectX = originX;
      rectY = hy - r;
      rectW = holeDepthPx;
      rectH = 2 * r;
      labelX = originX + holeDepthPx + 4;
      labelY = hy + 3;
      textAnchor = 'start';
    } else if (fId.includes('right')) {
      hx = originX + drawW;
      hy = datumY - op.yMm * scale;
      rectX = originX + drawW - holeDepthPx;
      rectY = hy - r;
      rectW = holeDepthPx;
      rectH = 2 * r;
      labelX = originX + drawW - holeDepthPx - 4;
      labelY = hy + 3;
      textAnchor = 'end';
    } else if (fId.includes('top') || fId.includes('rear') || fId.includes('back')) {
      hx = originX + op.xMm * scale;
      hy = originY;
      rectX = hx - r;
      rectY = originY;
      rectW = 2 * r;
      rectH = holeDepthPx;
      labelX = hx;
      labelY = originY + holeDepthPx + cotaFontSize + 1;
      textAnchor = 'middle';
    } else {
      // bottom / front
      hx = originX + op.xMm * scale;
      hy = datumY;
      rectX = hx - r;
      rectY = datumY - holeDepthPx;
      rectW = 2 * r;
      rectH = holeDepthPx;
      labelX = hx;
      labelY = datumY - holeDepthPx - 5;
      textAnchor = 'middle';
    }

    const edgeText = `Ø${op.diameterMm}x${op.depthMm} (Canto)`;
    const estW = Math.round(edgeText.length * edgeLabelFontSize * 0.56);
    const estH = Math.round(edgeLabelFontSize * 1.25);
    const getBox = (lx: number, ly: number) => {
      const x1 = textAnchor === 'start' ? lx : textAnchor === 'end' ? lx - estW : lx - estW / 2;
      return { x1, y1: ly - estH, x2: x1 + estW, y2: ly + 2 };
    };
    for (let attempt = 0; attempt < 5; attempt++) {
      const cand = getBox(labelX, labelY);
      const overlaps =
        placedEdgeLabels.some((b) => !(cand.x2 < b.x1 || cand.x1 > b.x2 || cand.y2 < b.y1 || cand.y1 > b.y2)) ||
        placedCallouts.some((b) => !(cand.x2 < b.x1 || cand.x1 > b.x2 || cand.y2 < b.y1 || cand.y1 > b.y2));
      if (!overlaps) break;
      labelY += fId.includes('top') ? estH + 2 : -(estH + 2);
    }
    placedEdgeLabels.push(getBox(labelX, labelY));

    const edgeHitR = Math.max(r + 6, DEFAULT_UI_CONFIG.machiningOperationHitRadiusPx ?? 14);
    svgParts.push(`
      <!-- Edge drill hole: ${op.faceId} -->
      <g data-op-id="${op.id}" data-op-kind="edge" style="cursor: pointer;">
        <circle cx="${hx}" cy="${hy}" r="${edgeHitR}" fill="transparent" />
        <rect x="${rectX}" y="${rectY}" width="${rectW}" height="${rectH}" rx="1.5" fill="#ba1a1a" fill-opacity="0.2" stroke="#ba1a1a" stroke-width="1.2" stroke-dasharray="2 2" />
        <circle cx="${hx}" cy="${hy}" r="${r}" fill="#ba1a1a" />
        <text x="${labelX}" y="${labelY}" text-anchor="${textAnchor}" font-size="${edgeLabelFontSize}" font-weight="bold" fill="#ba1a1a">
          ${edgeText}
        </text>
      </g>
    `);
  }

  svgParts.push('</svg>');
  return svgParts.join('\n');
}

/**
 * Generates an A4 PDF machining sheet for manual machines using jsPDF.
 */
export function exportMachiningSheetPdf(
  sheets: PieceMachiningSheet | PieceMachiningSheet[],
  documentTitle = 'CadCat - Plano de Mecanizado de Taller',
  materialNameMap?: Record<string, string>,
): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const list = Array.isArray(sheets) ? sheets : [sheets];
  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const marginX = 14;

  list.forEach((sheet, index) => {
    if (index > 0) {
      doc.addPage('a4', 'portrait');
    }

    // Title banner
    doc.setFillColor(11, 87, 208);
    doc.rect(marginX, 12, pageWidth - 2 * marginX, 10, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text(documentTitle, marginX + 4, 18.5);

    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.text(`Hoja ${index + 1} de ${list.length}`, pageWidth - marginX - 25, 18.5);

    // Piece Information Header Box
    let currentY = 25;
    doc.setDrawColor(196, 199, 197);
    doc.setFillColor(245, 247, 250);
    doc.rect(marginX, currentY, pageWidth - 2 * marginX, 22, 'FD');

    const pieceDisplayName = translateRoleKey(sheet.role);
    const materialDisplayName = materialNameMap?.[sheet.materialId] ?? sheet.materialId;

    doc.setTextColor(31, 31, 31);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text(`Pieza: ${pieceDisplayName}`, marginX + 3, currentY + 6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(
      `Material: ${materialDisplayName} | Espesor: ${sheet.dimensionsMm.thickness} mm`,
      marginX + 3,
      currentY + 12,
    );
    doc.text(
      `Medida Final: ${sheet.dimensionsMm.width} x ${sheet.dimensionsMm.height} mm | Corte: ${sheet.cutDimensionsMm.width} x ${sheet.cutDimensionsMm.height} mm`,
      marginX + 3,
      currentY + 18,
    );

    const bandSummary = `Tapacantos: Sup: ${sheet.bandedEdges.top ? 'Sí' : 'No'} | Inf: ${sheet.bandedEdges.bottom ? 'Sí' : 'No'} | Izq: ${sheet.bandedEdges.left ? 'Sí' : 'No'} | Der: ${sheet.bandedEdges.right ? 'Sí' : 'No'}`;
    doc.text(bandSummary, marginX + 100, currentY + 12);

    currentY += 26;

    // Face A Diagram Area
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(11, 87, 208);
    doc.text('CARA A (Cara de referencia)', marginX, currentY);

    currentY += 4;
    const diagramBoxW = pageWidth - 2 * marginX;
    const diagramBoxH = 55;

    doc.setFillColor(250, 250, 250);
    doc.setDrawColor(196, 199, 197);
    doc.rect(marginX, currentY, diagramBoxW, diagramBoxH, 'FD');

    // Draw scaled piece rectangle inside diagram box
    const maxDrawW = diagramBoxW - 35;
    const maxDrawH = diagramBoxH - 15;
    const scaleA = Math.min(
      maxDrawW / sheet.dimensionsMm.width,
      maxDrawH / sheet.dimensionsMm.height,
    );
    const drawW = sheet.dimensionsMm.width * scaleA;
    const drawH = sheet.dimensionsMm.height * scaleA;
    const drawX = marginX + 22;
    const drawY = currentY + 6;

    // Piece rectangle
    doc.setFillColor(232, 234, 237);
    doc.setDrawColor(50, 50, 50);
    doc.setLineWidth(0.4);
    doc.rect(drawX, drawY, drawW, drawH, 'FD');

    // Reference Datum indicator
    doc.setDrawColor(186, 26, 26);
    doc.setLineWidth(0.6);
    doc.line(drawX, drawY + drawH, drawX + 8, drawY + drawH);
    doc.line(drawX, drawY + drawH, drawX, drawY + drawH - 8);
    doc.setTextColor(186, 26, 26);
    doc.setFontSize(6.5);
    doc.text('Datum (0,0)', drawX - 14, drawY + drawH + 3);

    // Dimension labels
    doc.setTextColor(70, 70, 70);
    doc.setFontSize(7);
    doc.text(`${sheet.dimensionsMm.width} mm`, drawX + drawW / 2 - 6, drawY + drawH + 4);
    doc.text(`${sheet.dimensionsMm.height} mm`, drawX - 12, drawY + drawH / 2);

    // Face A grooves / rebates
    for (const cop of sheet.customOperations ?? []) {
      if (cop.faceType !== 'face-A') continue;
      if (cop.kind === 'groove') {
        doc.setFillColor(191, 219, 254);
        doc.setDrawColor(37, 99, 235);
        doc.setLineWidth(0.25);
        if (cop.axis === 'x') {
          const gx = drawX + (cop.startMm ?? 0) * scaleA;
          const gw = (cop.lengthMm ?? sheet.dimensionsMm.width) * scaleA;
          const gh = Math.max(0.8, cop.widthMm * scaleA);
          const gy = drawY + drawH - (cop.offsetMm + cop.widthMm) * scaleA;
          doc.rect(gx, gy, gw, gh, 'FD');
        } else {
          const gx = drawX + cop.offsetMm * scaleA;
          const gw = Math.max(0.8, cop.widthMm * scaleA);
          const gh = (cop.lengthMm ?? sheet.dimensionsMm.height) * scaleA;
          const gy = drawY + drawH - ((cop.startMm ?? 0) + (cop.lengthMm ?? sheet.dimensionsMm.height)) * scaleA;
          doc.rect(gx, gy, gw, gh, 'FD');
        }
      }
    }

    // Face A drill holes
    doc.setFontSize(6.5);
    for (const op of sheet.faceAOperations) {
      const hx = drawX + op.xMm * scaleA;
      const hy = drawY + drawH - op.yMm * scaleA;

      doc.setDrawColor(20, 20, 20);
      doc.setLineWidth(0.2);
      doc.circle(hx, hy, 1.2, 'D');
      doc.line(hx - 2, hy, hx + 2, hy);
      doc.line(hx, hy - 2, hx, hy + 2);

      doc.setTextColor(11, 87, 208);
      doc.text(`Ø${op.diameterMm}`, hx + 1.5, hy - 1);
    }

    currentY += diagramBoxH + 6;

    // Face B Section / Turn Indicator
    if (sheet.requiresTurn) {
      // Prominent Warning Box
      doc.setFillColor(255, 243, 205);
      doc.setDrawColor(255, 193, 7);
      doc.setLineWidth(0.6);
      doc.rect(marginX, currentY, pageWidth - 2 * marginX, 9, 'FD');

      doc.setTextColor(102, 77, 3);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.text(
        'ATENCIÓN: GIRAR LA PIEZA PARA MECANIZAR CARA B',
        marginX + 6,
        currentY + 6,
      );

      currentY += 12;

      // Cara B Diagram Box
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(11, 87, 208);
      doc.text('CARA B (Cara posterior)', marginX, currentY);

      currentY += 4;
      const diagramBoxHB = 45;
      doc.setFillColor(250, 250, 250);
      doc.setDrawColor(196, 199, 197);
      doc.rect(marginX, currentY, diagramBoxW, diagramBoxHB, 'FD');

      const maxDrawHB = diagramBoxHB - 15;
      const scaleB = Math.min(
        maxDrawW / sheet.dimensionsMm.width,
        maxDrawHB / sheet.dimensionsMm.height,
      );
      const drawWB = sheet.dimensionsMm.width * scaleB;
      const drawHB = sheet.dimensionsMm.height * scaleB;
      const drawXB = marginX + 22;
      const drawYB = currentY + 6;

      doc.setFillColor(232, 234, 237);
      doc.setDrawColor(50, 50, 50);
      doc.setLineWidth(0.4);
      doc.rect(drawXB, drawYB, drawWB, drawHB, 'FD');

      // Face B drill holes
      doc.setFontSize(6.5);
      for (const op of sheet.faceBOperations) {
        const hx = drawXB + op.xMm * scaleB;
        const hy = drawYB + drawHB - op.yMm * scaleB;

        doc.setDrawColor(20, 20, 20);
        doc.setLineWidth(0.2);
        doc.circle(hx, hy, 1.2, 'D');
        doc.line(hx - 2, hy, hx + 2, hy);
        doc.line(hx, hy - 2, hx, hy + 2);

        doc.setTextColor(11, 87, 208);
        doc.text(`Ø${op.diameterMm}`, hx + 1.5, hy - 1);
      }

      currentY += diagramBoxHB + 6;
    } else {
      // Note indicating Cara B is blank
      doc.setFillColor(245, 245, 245);
      doc.setDrawColor(220, 220, 220);
      doc.rect(marginX, currentY, pageWidth - 2 * marginX, 7, 'FD');
      doc.setTextColor(100, 100, 100);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.text(
        'Cara B lisa: No contiene mecanizados en reverso (No requiere giro de pieza).',
        marginX + 4,
        currentY + 4.8,
      );
      currentY += 11;
    }

    // Operations Table
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(31, 31, 31);
    doc.text('Tabla de Perforaciones y Cotas desde Bordes (mm)', marginX, currentY);

    currentY += 4;
    const colX = [
      marginX,
      marginX + 10,
      marginX + 28,
      marginX + 75,
      marginX + 92,
      marginX + 112,
      marginX + 130,
      marginX + 155,
      marginX + 180,
    ];

    // Table Header
    doc.setFillColor(230, 235, 245);
    doc.setDrawColor(180, 190, 205);
    doc.rect(marginX, currentY, pageWidth - 2 * marginX, 6, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(20, 20, 20);
    doc.text('#', colX[0]! + 2, currentY + 4.2);
    doc.text('Cara', colX[1]! + 1, currentY + 4.2);
    doc.text('Descripción / Tipo', colX[2]! + 1, currentY + 4.2);
    doc.text('Ø (mm)', colX[3]! + 1, currentY + 4.2);
    doc.text('Prof. (mm)', colX[4]! + 1, currentY + 4.2);
    doc.text('Pasante', colX[5]! + 1, currentY + 4.2);
    doc.text('X (desde Izq.)', colX[6]! + 1, currentY + 4.2);
    doc.text('Y (desde Inf.)', colX[7]! + 1, currentY + 4.2);

    currentY += 6;

    const customTableRows: Array<{
      faceType: FaceType;
      description: string;
      diameterLabel: string;
      depthMm: number;
      isThrough: boolean;
      xMm: number;
      yMm: number;
    }> = (sheet.customOperations ?? [])
      .filter((cop) => cop.kind !== 'drill')
      .map((cop) => {
        if (cop.kind === 'groove') {
          return {
            faceType: cop.faceType,
            description: cop.description ?? `Ranura ${cop.widthMm}×${cop.depthMm} mm`,
            diameterLabel: `${cop.widthMm} (ran.)`,
            depthMm: cop.depthMm,
            isThrough: false,
            xMm: cop.axis === 'y' ? cop.offsetMm : (cop.startMm ?? 0),
            yMm: cop.axis === 'x' ? cop.offsetMm : (cop.startMm ?? 0),
          };
        }
        if (cop.kind === 'rebate') {
          return {
            faceType: cop.faceType,
            description: cop.description ?? `Rebaje ${cop.widthMm}×${cop.depthMm} mm`,
            diameterLabel: `${cop.widthMm} (reb.)`,
            depthMm: cop.depthMm,
            isThrough: false,
            xMm: 0,
            yMm: 0,
          };
        }
        return {
          faceType: cop.faceType,
          description: cop.description ?? `Mecanizado (${cop.kind})`,
          diameterLabel: '—',
          depthMm: 'depthMm' in cop ? (cop.depthMm ?? 0) : 0,
          isThrough: 'isThrough' in cop ? Boolean(cop.isThrough) : false,
          xMm: 'xMm' in cop ? (cop.xMm ?? 0) : 0,
          yMm: 'yMm' in cop ? (cop.yMm ?? 0) : 0,
        };
      });

    // Exclude mirrored through-hole duplicates (-through-A / -through-B) so PDF row count matches totalOperations 1:1
    const allOps = [
      ...sheet.faceAOperations
        .filter((op) => !op.id.endsWith('-through-A'))
        .map((op) => ({ ...op, diameterLabel: String(op.diameterMm) })),
      ...sheet.faceBOperations
        .filter((op) => !op.id.endsWith('-through-B'))
        .map((op) => ({ ...op, diameterLabel: String(op.diameterMm) })),
      ...sheet.edgeOperations.map((op) => ({ ...op, diameterLabel: String(op.diameterMm) })),
      ...customTableRows,
    ];

    if (allOps.length === 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.text('Esta pieza no requiere operaciones de mecanizado.', marginX + 4, currentY + 4);
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);

      const drawTableHeader = () => {
        doc.setFillColor(230, 235, 245);
        doc.setDrawColor(180, 190, 205);
        doc.rect(marginX, currentY, pageWidth - 2 * marginX, 6, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(20, 20, 20);
        doc.text('#', colX[0]! + 2, currentY + 4.2);
        doc.text('Cara', colX[1]! + 1, currentY + 4.2);
        doc.text('Descripción / Tipo', colX[2]! + 1, currentY + 4.2);
        doc.text('Ø (mm)', colX[3]! + 1, currentY + 4.2);
        doc.text('Prof. (mm)', colX[4]! + 1, currentY + 4.2);
        doc.text('Pasante', colX[5]! + 1, currentY + 4.2);
        doc.text('X (desde Izq.)', colX[6]! + 1, currentY + 4.2);
        doc.text('Y (desde Inf.)', colX[7]! + 1, currentY + 4.2);

        currentY += 6;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
      };

      const formatFaceEs = (ft: FaceType) =>
        ft === 'face-A' ? 'Cara A' : ft === 'face-B' ? 'Cara B' : 'Canto';

      allOps.forEach((op, opIdx) => {
        if (currentY > 280) {
          doc.addPage();
          currentY = 18;
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8.5);
          doc.setTextColor(31, 31, 31);
          doc.text(`Continuación de tabla — ${pieceDisplayName}`, marginX, currentY);
          currentY += 5;
          drawTableHeader();
        }

        const rowBg = opIdx % 2 === 0 ? 255 : 248;
        doc.setFillColor(rowBg, rowBg, rowBg);
        doc.rect(marginX, currentY, pageWidth - 2 * marginX, 5, 'F');

        doc.setTextColor(30, 30, 30);
        doc.text(String(opIdx + 1), colX[0]! + 2, currentY + 3.5);
        doc.text(formatFaceEs(op.faceType), colX[1]! + 1, currentY + 3.5);
        doc.text(op.description.slice(0, 35), colX[2]! + 1, currentY + 3.5);
        doc.text(op.diameterLabel, colX[3]! + 2, currentY + 3.5);
        doc.text(String(op.depthMm), colX[4]! + 3, currentY + 3.5);
        doc.text(op.isThrough ? 'Sí' : 'No', colX[5]! + 2, currentY + 3.5);
        doc.text(`${op.xMm} mm`, colX[6]! + 1, currentY + 3.5);
        doc.text(`${op.yMm} mm`, colX[7]! + 1, currentY + 3.5);

        currentY += 5;
      });
    }
  });

  return doc;
}
