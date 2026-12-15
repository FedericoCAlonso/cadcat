import { type Material, type DeflectionConfig } from '../model';
import { type ResolvedPieceWithCutSize } from './edgeBand';
import defaultProjectConfigJson from '../config/defaultProjectConfig.json';

/**
 * Standard acceleration of gravity in m/s^2 from configuration file.
 */
export const GRAVITY_ACCELERATION_M_S2 =
  defaultProjectConfigJson.deflection.gravityAccelerationMS2 ?? 9.80665;

/**
 * Default modulus of elasticity for wood panel boards (particleboard / MDF) in MPa (N/mm^2) from configuration file.
 */
export const DEFAULT_ELASTIC_MODULUS_MPA =
  defaultProjectConfigJson.deflection.defaultElasticModulusMPa ?? 3000;

/**
 * Default deflection criteria from shop configuration file.
 */
export const DEFAULT_DEFLECTION_CONFIG: DeflectionConfig = {
  maxDeflectionRatio: defaultProjectConfigJson.deflection.maxDeflectionRatio ?? 200,
  maxAbsoluteDeflectionMm: defaultProjectConfigJson.deflection.maxAbsoluteDeflectionMm ?? 3.0,
  designUniformLoadKgM2: defaultProjectConfigJson.deflection.designUniformLoadKgM2 ?? 30.0,
  defaultElasticModulusMPa: DEFAULT_ELASTIC_MODULUS_MPA,
  gravityAccelerationMS2: GRAVITY_ACCELERATION_M_S2,
};

export interface ShelfDeflectionInput {
  spanMm: number; // L: distance between shelf supports
  depthMm: number; // D: shelf depth
  thicknessMm: number; // T: shelf thickness
  elasticModulusMPa?: number | 'TO_CONFIRM';
  designUniformLoadKgM2?: number;
  maxDeflectionRatio?: number;
  maxAbsoluteDeflectionMm?: number;
}

export interface ShelfDeflectionResult {
  spanMm: number;
  depthMm: number;
  thicknessMm: number;
  elasticModulusMPa: number;
  isElasticModulusConfirmed: boolean;
  totalLoadKg: number;
  totalLoadN: number;
  inertiaMm4: number; // Area moment of inertia I = (D * T^3) / 12
  calculatedDeflectionMm: number; // Mid-span deflection delta
  allowableDeflectionMm: number; // delta_max = min(L / ratio, maxAbsolute)
  deflectionRatio: number; // Actual L / delta ratio
  exceedsRatio: boolean;
  exceedsAbsolute: boolean;
  hasWarning: boolean;
  warningMessage?: string;
}

/**
 * Calculates shelf deflection under uniform distributed load using Euler-Bernoulli beam theory.
 * Simply supported beam formula: delta = (5 * q * L^4) / (384 * E * I) = (5 * W * L^3) / (384 * E * I).
 * ASD-STE100: Short sentences and clear technical terms.
 */
export function calculateShelfDeflection(input: ShelfDeflectionInput): ShelfDeflectionResult {
  const {
    spanMm,
    depthMm,
    thicknessMm,
    elasticModulusMPa,
    designUniformLoadKgM2 = DEFAULT_DEFLECTION_CONFIG.designUniformLoadKgM2,
    maxDeflectionRatio = DEFAULT_DEFLECTION_CONFIG.maxDeflectionRatio,
    maxAbsoluteDeflectionMm = DEFAULT_DEFLECTION_CONFIG.maxAbsoluteDeflectionMm,
  } = input;

  // Resolve elastic modulus (use numeric value if confirmed, otherwise shop default)
  const isConfirmed = typeof elasticModulusMPa === 'number' && elasticModulusMPa > 0;
  const E = isConfirmed ? elasticModulusMPa : DEFAULT_ELASTIC_MODULUS_MPA;

  // Shelf surface area in square meters: A = (L * D) / 1,000,000
  const areaM2 = (spanMm * depthMm) / 1_000_000;

  // Total mass in kg and force in Newtons
  const totalLoadKg = designUniformLoadKgM2 * areaM2;
  const totalLoadN = totalLoadKg * GRAVITY_ACCELERATION_M_S2;

  // Area moment of inertia for rectangular section: I = (D * T^3) / 12 (mm^4)
  const inertiaMm4 = (depthMm * Math.pow(thicknessMm, 3)) / 12;

  // Deflection at center of simply supported span:
  // delta = (5 * W * L^3) / (384 * E * I)
  // W is in N, L is in mm, E is in MPa (N/mm^2), I is in mm^4 -> delta in mm
  const calculatedDeflectionMm =
    inertiaMm4 > 0 && E > 0
      ? (5 * totalLoadN * Math.pow(spanMm, 3)) / (384 * E * inertiaMm4)
      : 0;

  // Allowable deflection limit: min(L / maxDeflectionRatio, maxAbsoluteDeflectionMm)
  const ratioLimitMm = maxDeflectionRatio > 0 ? spanMm / maxDeflectionRatio : Infinity;
  const allowableDeflectionMm = Math.min(ratioLimitMm, maxAbsoluteDeflectionMm);

  const roundedDeflection = Math.round(calculatedDeflectionMm * 100) / 100;
  const roundedAllowable = Math.round(allowableDeflectionMm * 100) / 100;

  const exceedsRatio = calculatedDeflectionMm > ratioLimitMm;
  const exceedsAbsolute = calculatedDeflectionMm > maxAbsoluteDeflectionMm;
  const hasWarning = calculatedDeflectionMm > allowableDeflectionMm;

  const actualRatio =
    calculatedDeflectionMm > 0 ? Math.round(spanMm / calculatedDeflectionMm) : Infinity;

  let warningMessage: string | undefined;
  if (hasWarning) {
    warningMessage = `Shelf deflection ${roundedDeflection.toFixed(2)} mm exceeds allowable limit ${roundedAllowable.toFixed(2)} mm (span: ${spanMm} mm, load: ${designUniformLoadKgM2} kg/m²). Consider adding a center support or increasing thickness.`;
  }

  return {
    spanMm,
    depthMm,
    thicknessMm,
    elasticModulusMPa: E,
    isElasticModulusConfirmed: isConfirmed,
    totalLoadKg: Math.round(totalLoadKg * 100) / 100,
    totalLoadN: Math.round(totalLoadN * 10) / 10,
    inertiaMm4: Math.round(inertiaMm4 * 10) / 10,
    calculatedDeflectionMm: roundedDeflection,
    allowableDeflectionMm: roundedAllowable,
    deflectionRatio: actualRatio,
    exceedsRatio,
    exceedsAbsolute,
    hasWarning,
    warningMessage,
  };
}

/**
 * Checks a resolved piece for shelf deflection if the piece has a shelf role.
 * Returns null if the piece is not a shelf.
 */
export function checkPieceDeflection(
  piece: ResolvedPieceWithCutSize,
  material: Material | undefined,
  config?: DeflectionConfig,
): ShelfDeflectionResult | null {
  const role = piece.role.toLowerCase();
  if (!role.includes('shelf') || role.includes('brace')) {
    return null;
  }

  // Span is finished width across carcase opening; depth is finished height/depth
  const spanMm = piece.dimensionsMm.width;
  const depthMm = piece.dimensionsMm.height;
  const thicknessMm = piece.thicknessMm;

  const eModulus = material?.elasticModulusMPa;

  return calculateShelfDeflection({
    spanMm,
    depthMm,
    thicknessMm,
    elasticModulusMPa: eModulus,
    designUniformLoadKgM2: config?.designUniformLoadKgM2,
    maxDeflectionRatio: config?.maxDeflectionRatio,
    maxAbsoluteDeflectionMm: config?.maxAbsoluteDeflectionMm,
  });
}

/**
 * Checks deflection for all shelves in a module piece list.
 * Returns a mapping of piece ID to deflection analysis result.
 */
export function checkModuleShelvesDeflection(
  pieces: ResolvedPieceWithCutSize[],
  materials: Material[],
  config?: DeflectionConfig,
): Map<string, ShelfDeflectionResult> {
  const results = new Map<string, ShelfDeflectionResult>();
  const matMap = new Map<string, Material>(materials.map((m) => [m.id, m]));

  for (const piece of pieces) {
    const mat = matMap.get(piece.materialId);
    const deflection = checkPieceDeflection(piece, mat, config);
    if (deflection) {
      results.set(piece.id, deflection);
    }
  }

  return results;
}

export interface StructuralSpanWarningsInput {
  bays: Array<{ type: string }>;
  bayBoxes?: Array<{ width: number }>;
  widthMm: number;
  carcassThicknessMm: number;
  gridType: '1-bay' | '2-bays-vertical' | '3-bays-vertical' | '2-bays-horizontal';
  roofType: 'solid-panel' | 'front-back-rails' | 'none';
  maxDrawerSpanMm?: number;
  maxUnreinforcedSpanMm?: number;
}

/**
 * Evaluates structural span warnings for wide drawer bays and unreinforced top panels.
 */
export function evaluateStructuralSpanWarnings(input: StructuralSpanWarningsInput): string[] {
  const warnings: string[] = [];
  const maxDrawerSpan =
    input.maxDrawerSpanMm ?? defaultProjectConfigJson.hardware.maxDrawerSpanMm ?? 900;
  const maxUnreinforcedSpan =
    input.maxUnreinforcedSpanMm ?? defaultProjectConfigJson.hardware.maxUnreinforcedSpanMm ?? 900;
  const fallbackBayWidth = Math.max(0, input.widthMm - 2 * input.carcassThicknessMm);

  for (let i = 0; i < input.bays.length; i++) {
    const b = input.bays[i];
    if (b?.type === 'drawer-stack') {
      const bayBox = input.bayBoxes?.[i];
      const bayW = bayBox ? bayBox.width : fallbackBayWidth;
      if (bayW > maxDrawerSpan) {
        warnings.push(
          `El vano ${i + 1} para cajonera (${Math.round(bayW)} mm) supera el límite recomendado de ${maxDrawerSpan} mm. Riesgo de deformación y atascamiento de correderas. Se recomienda dividir el módulo en 2 columnas con un divisor vertical.`,
        );
      }
    }
  }

  const hasVerticalPartition =
    input.gridType === '2-bays-vertical' || input.gridType === '3-bays-vertical';
  if (
    !hasVerticalPartition &&
    input.widthMm > maxUnreinforcedSpan &&
    (input.roofType === 'solid-panel' || input.roofType === 'front-back-rails')
  ) {
    warnings.push(
      `La luz libre del mueble (${input.widthMm} mm) supera el máximo sugerido sin refuerzo vertical (${maxUnreinforcedSpan} mm). Se recomienda agregar un divisor intermedio o faja vertical de amarre para evitar el pandeo de la tapa.`,
    );
  }

  return warnings;
}
