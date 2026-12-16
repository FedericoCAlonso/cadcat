export {
  type ContourSegment,
  type CreatePieceInput,
  RECTANGULAR_EDGE_NAMES,
  isDefaultStructuralRole,
  createRectangularContour,
  getContourBoundingBox,
  resolvePieceGrainAxis,
  calculateSegmentLength,
  getContourSegments,
  createPieceFaces,
  createPiece,
  isPieceVisible,
  canPieceRotate,
} from './piece';

export {
  type CreateJointInput,
  createJoint,
  JointGraph,
} from './joint';

export {
  type Position3D,
  type PlacementNode,
  PlacementTree,
} from './tree';

export {
  type ResolvedPiece,
  type ResolvedModule,
  type SizeCalculationRule,
  type ModuleResolverDefinition,
  sortDependencies,
  resolveModule,
} from './resolver';

export {
  type BandedEdgeInfo,
  type PieceCutSize,
  type ResolvedPieceWithCutSize,
  createEdgeBandMap,
  getEdgeBandThickness,
  calculatePieceCutSize,
  applyEdgeBandRule,
  calculateEdgeBandLengths,
} from './edgeBand';

export {
  type BOMPieceItem,
  type BOMEdgeBandItem,
  type BOMHardwareItem,
  type BOMMaterialGroup,
  type BillOfMaterials,
  getHardwareCountForJoint,
  generateBOMPieces,
  generateBOMEdgeBands,
  generateBOMHardware,
  groupBOMPiecesByMaterial,
  generateBillOfMaterials,
} from './bom';

export {
  type CostItem,
  type ModuleCostSummary,
  type CostCalculationInput,
  calculateModuleCost,
  calculateNestingBoardAreaM2,
} from './cost';

export {
  type BaseCabinetInput,
  buildBaseCabinetModule,
} from './moduleBuilder';

export {
  exportCutListCsv,
  exportCutPlanPdf,
  translatePieceLabel,
} from './export';

export {
  type PlacacentroCutRow,
  buildPlacacentroCutRows,
  exportPlacacentroCsv,
} from './placacentroExport';

export {
  type QuoteModuleDescriptor,
  type CommercialQuoteInput,
  type CommercialQuoteInternalBreakdown,
  type CommercialQuoteClientTotals,
  type CommercialQuoteProfitability,
  type CommercialQuoteResult,
  calculateCommercialQuote,
} from './quote';

export {
  type CommercialQuotePdfMetadata,
  exportCommercialQuotePdf,
} from './quotePdf';

export {
  type ShoppingBoardRow,
  type ShoppingEdgeBandRow,
  type ShoppingHardwareRow,
  type ShoppingCountertopRow,
  type ShoppingMaterialList,
  type ShoppingMaterialListInput,
  buildShoppingMaterialList,
  exportShoppingListCsv,
  exportShoppingListPdf,
} from './bomExport';

export {
  type TemplateDefinition,
  type TemplateBuildResult,
  BASE_EMPTY_TEMPLATE,
  WALL_SHELVING_TEMPLATE,
  createUserTemplateDefinition,
  TEMPLATES,
  MODULAR_TEMPLATES,
  ALL_TEMPLATES,
  getTemplateById,
  buildBaseCabinet,
  buildDrawerUnit,
  DEFAULT_BASE_CABINET_PARAMS,
  DEFAULT_DRAWER_UNIT_PARAMS,
  DEFAULT_DRAWER_SLIDE_CLEARANCE_MM,
  DEFAULT_DRAWER_GAP_MM,
  buildDoorCabinet,
  type DoorCabinetParams,
  DEFAULT_DOOR_CABINET_PARAMS,
  buildPartitionCabinet,
  type PartitionCabinetParams,
  DEFAULT_PARTITION_CABINET_PARAMS,
  buildDoorSubAssembly,
  calculateHingeCount,
  calculateHingePositions,
  type DoorConfig,
  type DoorMountType,
  type DoorSubAssemblyResult,
  buildDrawerSubAssembly,
  DRAWER_SLIDE_CLEARANCES_MM,
  type DrawerSlideType,
  type DrawerConfig,
  type DrawerSubAssemblyResult,
  buildShelf,
  type ShelfConfig,
  type ShelfMountType,
  type ShelfResult,
  buildPartition,
  type PartitionConfig,
  type PartitionResult,
} from './templates';

export {
  type SpatialPieceBox,
  type ModuleSpatialBounds,
  type ExplodedPieceBox,
  type KinematicMechanism,
  type KinematicPieceBox,
  type AppendCountertopSpatialBoxesInput,
  determinePieceSpatialSize,
  resolveModuleSpatialBoxes,
  calculateExplodedBoxes,
  identifyKinematicMechanisms,
  calculateKinematicBoxes,
  appendCountertopSpatialBoxes,
} from './spatial3d';

export {
  type MachiningShopDefaults,
  DEFAULT_MACHINING_SHOP_VALUES,
  calculateJointDrillSpacings,
  deriveContactGeometry,
  deriveFaceType,
  deriveModuleDrillOperations,
  deriveModuleGrooveOperations,
  groupOperationsByPiece,
  type IJointMachiningStrategy,
  type IJointMachiningRegistry,
  type JointMachiningContext,
  JointMachiningRegistry,
  defaultJointMachiningRegistry,
  ConfirmatJointStrategy,
  DowelAndConfirmatJointStrategy,
  ScrewJointStrategy,
  CamDowelJointStrategy,
  DowelJointStrategy,
  HingeJointStrategy,
  ShelfPinJointStrategy,
  SlideJointStrategy,
  type PocketDimensions,
  type CornerLocation,
  type CornerReliefPoint,
  type PocketContourResult,
  calculatePocketCornerRelief,
  type MachiningValidationIssue,
  type MachiningValidationContext,
  extractPieceDimensions,
  validatePieceMachiningRules,
} from './machining';

export {
  type SheetOperationItem,
  type PieceBandedEdges,
  type PieceMachiningSheet,
  type ResponsiveCanvasLayout,
  buildPieceMachiningSheet,
  buildModuleMachiningSheets,
  getFaceSemanticLabel,
  computeResponsiveCanvasLayout,
  renderPieceMachiningSvg,
  exportMachiningSheetPdf,
} from './machiningSheet';

export {
  GRAVITY_ACCELERATION_M_S2,
  DEFAULT_ELASTIC_MODULUS_MPA,
  DEFAULT_DEFLECTION_CONFIG,
  type ShelfDeflectionInput,
  type ShelfDeflectionResult,
  type StructuralSpanWarningsInput,
  calculateShelfDeflection,
  checkPieceDeflection,
  checkModuleShelvesDeflection,
  evaluateStructuralSpanWarnings,
} from './deflection';

export {
  type SpanOccurrence,
  type AssemblyGauge,
  type DeriveGaugesInput,
  deriveAssemblyGauges,
  deriveAuxiliaryGaugePieces,
  buildAuxiliaryGaugeCutPieces,
} from './gauges';

export {
  type AssemblyHardwareRequirement,
  type AssemblyStep,
  type ExplodedPieceMapItem,
  type PanelDetailItem,
  type AssemblySheet,
  type GenerateAssemblySheetInput,
  getPieceCutDimensions,
  generateAssemblySheet,
  exportAssemblyGuidePdf,
} from './assemblySheet';

export {
  type JointPriority,
  type RoofType,
  type BackingType,
  THICK_BACKING_MIN_THICKNESS_MM,
  DEFAULT_BACKING_THICKNESS_MM,
  DEFAULT_BACKING_GROOVE_DISTANCE_MM,
  type RearStructuralRails,
  type CarcassDefinition,
  type InteriorBounds,
  type TrackSize,
  type ResolvedTrack,
  type GridDivider,
  type BayGridDefinition,
  type BayBoundingBox,
  type DrawerFrontMount,
  type DrawerType,
  type DrawerBottomMount,
  type BayContent,
  type ModuleMaterialRoles,
  type ModularModuleDefinition,
  type AnchorSolverInput,
  type AnchorSolverResult,
  resolveCarcass,
  type ResolveTracksResult,
  type SubdivideBayResult,
  resolveTracks,
  subdivideBay,
  formatTracksToGridString,
  parseGridStringToTracks,
  type ComponentSolverOptions,
  type ComponentSolverResult,
  resolveBayContent,
  type IBayContentResolver,
  type IBayContentRegistry,
  type BayResolutionContext,
  BayContentRegistry,
  defaultBayContentRegistry,
  EmptyBayResolver,
  ShelvesBayResolver,
  DrawerStackBayResolver,
  DoorsBayResolver,
  PullOutTrayBayResolver,
  BiFoldClosureBayResolver,
  type ModularBuildOptions,
  type ModularEngineOutput,
  type PieceEdgeBandOverride,
  buildModularModule,
  type ModularPreset,
  ModularPresetRegistry,
  defaultModularPresetRegistry,
  MODULAR_PRESETS,
  getModularPresetById,
} from './composition';

export {
  type PieceContactProjection,
  type SnapGuide,
  type SnapResult,
  type FastenerDistributionConfig,
} from './machining/snapTypes';

export {
  calculatePieceContactProjections,
} from './machining/projectionSolver';

export {
  type SnapOptions,
  generatePieceSnapGuides,
  resolveMagneticSnap,
} from './machining/snapSolver';

export {
  calculateFastenerDistributionPoints,
  generateFastenerDrillOperations,
} from './machining/fastenerDistributionSolver';

export {
  getPieceFaceNormalSign,
} from './machining/faceNormal';

export {
  type BracketType,
  type WallType,
  type LoadCategory,
  type BoundaryCondition,
  type OverhangMode,
  type WallShelvingDefinition,
  type RecommendedAnchor,
  type BracketCalculationResult,
  type WallShelvingHardwareItem,
  type InstallationPoint,
  type WallShelvingOutput,
  LOAD_CATEGORY_KG_M2,
  getRecommendedAnchor,
  solveBrackets,
  buildWallShelving,
  generateInstallationSheetSvg,
  exportWallShelvesInstallationPdf,
} from './wallShelves';

export {
  type CountertopCutoutResult,
  type JointCrossingCheck,
  type CountertopCalculationResult,
  type SinkCabinetAdaptationResult,
  calculateCountertop,
  adaptCabinetForEquipment,
  generateMarmoleriaSheetSvg,
  exportMarmoleriaPdf,
} from './countertop';



export {
  type ModuleToConsolidate,
  type ConsolidatedPiece,
  consolidateProjectPieces,
  consolidateProjectBom,
  buildProjectNestingItems,
  runProjectNesting,
  calculateProjectCost,
} from './projectConsolidator';

export {
  mapWallShelvingPiecesToCutSizes,
  mapWallShelvingHardwareToBom,
  buildModularGridAndBays,
  resolveProjectModule,
} from './moduleResolution';

export * from './dxf';
export * from './labels';
