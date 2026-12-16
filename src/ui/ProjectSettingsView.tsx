import { useState, useRef, type ReactElement, type ChangeEvent } from 'react';
import {
  type ProjectConfig,
  type Material,
  type EdgeBand,
  type Hardware,
  DEFAULT_FEATURES_CONFIG,
} from '../model';
import { loadDefaultProjectConfigFile } from '../config';
import { CatalogManagerView } from './CatalogManagerView';
import { M3ToggleRow } from './M3ToggleRow';
import type { PersistenceStatus } from './viewmodel/useAutoSave';
import type { StorageDurabilityInfo } from '../storage';

const DEFAULT_SETTINGS_CONFIG: ProjectConfig = loadDefaultProjectConfigFile();

function parseNumericSetting(rawValue: string, fallback: number): number {
  const parsed = parseFloat(rawValue);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : fallback;
}

export interface ProjectSettingsViewProps {
  config: ProjectConfig | null;
  isSaving: boolean;
  onUpdateConfig: (config: ProjectConfig) => void;
  onSaveConfig: () => void;
  onExportConfig: () => void;
  onImportConfigFile: (file: File) => void;
  onExportFullBackup?: (preferShare?: boolean) => void;
  onImportFullBackupFile?: (file: File) => void;
  onResetConfig: () => void;
  materials?: Material[];
  edgeBands?: EdgeBand[];
  hardware?: Hardware[];
  onSaveMaterial?: (material: Material) => Promise<void>;
  onDeleteMaterial?: (id: string) => Promise<void>;
  onSaveEdgeBand?: (edgeBand: EdgeBand) => Promise<void>;
  onDeleteEdgeBand?: (id: string) => Promise<void>;
  onSaveHardware?: (hardware: Hardware) => Promise<void>;
  onDeleteHardware?: (id: string) => Promise<void>;
  onResetCatalogs?: () => Promise<void>;
  onForcePurgeCacheAndReload?: () => void;
  persistenceStatus?: PersistenceStatus;
  lastSavedAt?: string | null;
  persistenceError?: string | null;
  storageDurability?: StorageDurabilityInfo;
  onRetryPersist?: () => void;
  onRequestPersistence?: () => void;
  initialSection?: 'general' | 'machining' | 'catalog' | 'nesting' | 'costs';
}

/**
 * Project Configuration View adhering to Google Material Design 3 guidelines.
 * Allows editing machining tolerances, saw kerf, project metadata, and costs.
 */
export function ProjectSettingsView({
  config,
  isSaving,
  onUpdateConfig,
  onSaveConfig,
  onExportConfig,
  onImportConfigFile,
  onExportFullBackup,
  onImportFullBackupFile,
  onResetConfig,
  initialSection,
  materials = [],
  edgeBands = [],
  hardware = [],
  onSaveMaterial,
  onDeleteMaterial,
  onSaveEdgeBand,
  onDeleteEdgeBand,
  onSaveHardware,
  onDeleteHardware,
  onResetCatalogs,
  onForcePurgeCacheAndReload,
  persistenceStatus,
  lastSavedAt,
  persistenceError,
  storageDurability,
  onRetryPersist,
  onRequestPersistence,
}: ProjectSettingsViewProps): ReactElement {
  const [activeSection, setActiveSection] = useState<'general' | 'machining' | 'catalog' | 'nesting' | 'costs'>(
    initialSection ?? 'machining'
  );
  const fileInputRef = useRef<HTMLInputElement>(null);
  const backupFileInputRef = useRef<HTMLInputElement>(null);

  if (!config) {
    return (
      <section aria-labelledby="settings-heading" className="m3-card">
        <h2 id="settings-heading" className="m3-card__title">Configuración del Proyecto</h2>
        <p className="m3-card__subtitle">Cargando configuración de base de datos...</p>
      </section>
    );
  }

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportConfigFile(file);
      e.target.value = '';
    }
  };

  const handleBackupFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && onImportFullBackupFile) {
      onImportFullBackupFile(file);
      e.target.value = '';
    }
  };

  const updateField = <K extends keyof ProjectConfig>(key: K, value: ProjectConfig[K]) => {
    onUpdateConfig({
      ...config,
      [key]: value,
    });
  };

  const updateMachining = (field: keyof ProjectConfig['machining'], value: number) => {
    onUpdateConfig({
      ...config,
      machining: {
        ...config.machining,
        [field]: value,
      },
    });
  };

  const updateFeature = (field: keyof NonNullable<ProjectConfig['features']>, value: boolean) => {
    onUpdateConfig({
      ...config,
      features: {
        ...(config.features ?? DEFAULT_FEATURES_CONFIG),
        [field]: value,
      },
    });
  };

  const updateNesting = <K extends keyof ProjectConfig['nesting']>(
    field: K,
    value: ProjectConfig['nesting'][K]
  ) => {
    onUpdateConfig({
      ...config,
      nesting: {
        ...config.nesting,
        [field]: value,
      },
    });
  };

  const updateCost = <K extends keyof ProjectConfig['cost']>(
    field: K,
    value: ProjectConfig['cost'][K]
  ) => {
    onUpdateConfig({
      ...config,
      cost: {
        ...config.cost,
        [field]: value,
      },
    });
  };

  const updateDeflection = (field: keyof ProjectConfig['deflection'], value: number) => {
    onUpdateConfig({
      ...config,
      deflection: {
        ...config.deflection,
        [field]: value,
      },
    });
  };

  const updateHardware = (field: keyof NonNullable<ProjectConfig['hardware']>, value: number) => {
    onUpdateConfig({
      ...config,
      hardware: {
        ...(config.hardware ?? {}),
        [field]: value,
      },
    });
  };

  return (
    <section aria-labelledby="settings-heading" className="m3-card settings-card">
      {/* Top Header & Actions */}
      <div className="m3-card__header">
        <div>
          <h2 id="settings-heading" className="m3-card__title">
            ⚙️ Menú de Configuración del Proyecto
          </h2>
          <p className="m3-card__subtitle">
            Parámetros de taller, mecanizado y corte gestionados en base de datos y archivos de configuración.
          </p>
        </div>

        <div className="settings-actions">
          <button
            type="button"
            className="m3-button m3-button--filled"
            disabled={isSaving}
            onClick={onSaveConfig}
          >
            {isSaving ? 'Guardando...' : '💾 Guardar en DB'}
          </button>
          <button
            type="button"
            className="m3-button m3-button--tonal"
            onClick={onExportConfig}
          >
            📤 Exportar JSON
          </button>
          <button
            type="button"
            className="m3-button m3-button--outlined"
            onClick={() => fileInputRef.current?.click()}
          >
            📥 Importar JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            style={{ display: 'none' }}
            onChange={handleFileChange}
          />
          <button
            type="button"
            className="m3-button m3-button--outlined"
            onClick={onResetConfig}
          >
            🔄 Restaurar Base
          </button>
        </div>
      </div>

      {/* Mobile Section Switcher */}
      <div className="settings-section-selector-mobile" style={{ width: '100%', marginBottom: '0.85rem' }}>
        <label htmlFor="settings-section-select" style={{ display: 'block', fontSize: '0.88rem', fontWeight: 600, marginBottom: '0.35rem', color: 'var(--md-sys-color-on-surface)' }}>
          ⚙️ Elegir Sección de Configuración:
        </label>
        <select
          id="settings-section-select"
          className="m3-select"
          style={{ width: '100%', minHeight: '48px', fontSize: '1rem', padding: '0.65rem 0.85rem', boxSizing: 'border-box' }}
          value={activeSection}
          onChange={(e) => setActiveSection(e.target.value as 'general' | 'machining' | 'catalog' | 'nesting' | 'costs')}
        >
          <option value="machining">🛠️ Mecanizado del Proyecto</option>
          <option value="catalog">🗄️ Insumos & Base de Datos</option>
          <option value="nesting">🪚 Sierra & Nesting</option>
          <option value="general">📋 Proyecto & Cliente</option>
          <option value="costs">📐 Deflexión & Costos</option>
        </select>
      </div>

      {/* Navigation Sub-Tabs */}
      <nav aria-label="Secciones de Configuración" className="settings-subtabs">
        <button
          type="button"
          className={`settings-tab-btn ${activeSection === 'machining' ? 'active' : ''}`}
          onClick={() => setActiveSection('machining')}
        >
          🛠️ Mecanizado del Proyecto
        </button>
        <button
          type="button"
          className={`settings-tab-btn ${activeSection === 'catalog' ? 'active' : ''}`}
          onClick={() => setActiveSection('catalog')}
        >
          🗄️ Insumos & Base de Datos
        </button>
        <button
          type="button"
          className={`settings-tab-btn ${activeSection === 'nesting' ? 'active' : ''}`}
          onClick={() => setActiveSection('nesting')}
        >
          🪚 Sierra & Nesting
        </button>
        <button
          type="button"
          className={`settings-tab-btn ${activeSection === 'general' ? 'active' : ''}`}
          onClick={() => setActiveSection('general')}
        >
          📋 Proyecto & Cliente
        </button>
        <button
          type="button"
          className={`settings-tab-btn ${activeSection === 'costs' ? 'active' : ''}`}
          onClick={() => setActiveSection('costs')}
        >
          📐 Deflexión & Costos
        </button>
      </nav>

      {/* SECTION: Machining & Workshop Defaults */}
      {activeSection === 'machining' && (
        <div className="settings-section">
          <h3 className="section-title">Parámetros de Mecanizado del Proyecto (Valores por Defecto)</h3>
          <p className="section-desc">
            Configuración general de uniones para este proyecto. Podés sobreescribir la fijación de una placa en particular (por ejemplo, usar Minifix o tarugos ocultos para evitar tornillos pasantes en un lateral visto) seleccionándola directamente en la vista 3D o en el despiece.
          </p>

          <div className="settings-grid">
            {/* Confirmat */}
            <div className="settings-group-card">
              <h4 className="group-title">Tornillo Confirmat</h4>
              <div className="input-field">
                <label htmlFor="confirmatThrough">Diámetro Pasante (mm):</label>
                <input
                  id="confirmatThrough"
                  type="number"
                  step="0.1"
                  value={config.machining.confirmatThroughDiameterMm}
                  onChange={(e) => updateMachining('confirmatThroughDiameterMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.machining.confirmatThroughDiameterMm))}
                />
              </div>
              <div className="input-field">
                <label htmlFor="confirmatCore">Diámetro Núcleo en Canto (mm):</label>
                <input
                  id="confirmatCore"
                  type="number"
                  step="0.1"
                  value={config.machining.confirmatCoreDiameterMm}
                  onChange={(e) => updateMachining('confirmatCoreDiameterMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.machining.confirmatCoreDiameterMm))}
                />
              </div>
              <div className="input-field">
                <label htmlFor="confirmatDepth">Profundidad en Canto (mm):</label>
                <input
                  id="confirmatDepth"
                  type="number"
                  step="1"
                  value={config.machining.confirmatCoreDepthMm}
                  onChange={(e) => updateMachining('confirmatCoreDepthMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.machining.confirmatCoreDepthMm))}
                />
              </div>
            </div>

            {/* Minifix */}
            <div className="settings-group-card">
              <h4 className="group-title">Unión Minifix / Rastex</h4>
              <div className="input-field">
                <label htmlFor="minifixPocket">Diámetro de Caja (mm):</label>
                <input
                  id="minifixPocket"
                  type="number"
                  step="0.5"
                  value={config.machining.minifixPocketDiameterMm}
                  onChange={(e) => updateMachining('minifixPocketDiameterMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.machining.minifixPocketDiameterMm))}
                />
              </div>
              <div className="input-field">
                <label htmlFor="minifixDepth">Profundidad de Caja (mm):</label>
                <input
                  id="minifixDepth"
                  type="number"
                  step="0.1"
                  value={config.machining.minifixPocketDepthMm}
                  onChange={(e) => updateMachining('minifixPocketDepthMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.machining.minifixPocketDepthMm))}
                />
              </div>
              <div className="input-field">
                <label htmlFor="minifixSetback">Distancia al Canto / Setback (mm):</label>
                <input
                  id="minifixSetback"
                  type="number"
                  step="1"
                  value={config.machining.minifixPocketSetbackMm}
                  onChange={(e) => updateMachining('minifixPocketSetbackMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.machining.minifixPocketSetbackMm))}
                />
              </div>
              <div className="input-field">
                <label htmlFor="minifixBolt">Diámetro Perno (mm):</label>
                <input
                  id="minifixBolt"
                  type="number"
                  step="0.5"
                  value={config.machining.minifixBoltDiameterMm}
                  onChange={(e) => updateMachining('minifixBoltDiameterMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.machining.minifixBoltDiameterMm))}
                />
              </div>
            </div>

            {/* Dowels */}
            <div className="settings-group-card">
              <h4 className="group-title">Tarugos de Madera</h4>
              <div className="input-field">
                <label htmlFor="dowelFaceDia">Diámetro en Cara (mm):</label>
                <input
                  id="dowelFaceDia"
                  type="number"
                  step="0.5"
                  value={config.machining.dowelFaceDiameterMm}
                  onChange={(e) => updateMachining('dowelFaceDiameterMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.machining.dowelFaceDiameterMm))}
                />
              </div>
              <div className="input-field">
                <label htmlFor="dowelFaceDep">Profundidad en Cara (mm):</label>
                <input
                  id="dowelFaceDep"
                  type="number"
                  step="1"
                  value={config.machining.dowelFaceDepthMm}
                  onChange={(e) => updateMachining('dowelFaceDepthMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.machining.dowelFaceDepthMm))}
                />
              </div>
              <div className="input-field">
                <label htmlFor="dowelEdgeDia">Diámetro en Canto (mm):</label>
                <input
                  id="dowelEdgeDia"
                  type="number"
                  step="0.5"
                  value={config.machining.dowelEdgeDiameterMm}
                  onChange={(e) => updateMachining('dowelEdgeDiameterMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.machining.dowelEdgeDiameterMm))}
                />
              </div>
              <div className="input-field">
                <label htmlFor="dowelEdgeDep">Profundidad en Canto (mm):</label>
                <input
                  id="dowelEdgeDep"
                  type="number"
                  step="1"
                  value={config.machining.dowelEdgeDepthMm}
                  onChange={(e) => updateMachining('dowelEdgeDepthMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.machining.dowelEdgeDepthMm))}
                />
              </div>
            </div>

            {/* Hinges & System 32 */}
            <div className="settings-group-card">
              <h4 className="group-title">Bisagras & Sistema 32</h4>
              <div className="input-field">
                <label htmlFor="hingeCupDia">Cazoleta Bisagra Ø (mm):</label>
                <input
                  id="hingeCupDia"
                  type="number"
                  step="1"
                  value={config.machining.hingeCupDiameterMm}
                  onChange={(e) => updateMachining('hingeCupDiameterMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.machining.hingeCupDiameterMm))}
                />
              </div>
              <div className="input-field">
                <label htmlFor="hingeCupDep">Profundidad Cazoleta (mm):</label>
                <input
                  id="hingeCupDep"
                  type="number"
                  step="0.5"
                  value={config.machining.hingeCupDepthMm}
                  onChange={(e) => updateMachining('hingeCupDepthMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.machining.hingeCupDepthMm))}
                />
              </div>
              <div className="input-field">
                <label htmlFor="hingeCupSetback">Distancia al Canto Cazoleta (mm):</label>
                <input
                  id="hingeCupSetback"
                  type="number"
                  step="0.5"
                  value={config.machining.hingeCupEdgeSetbackMm}
                  onChange={(e) => updateMachining('hingeCupEdgeSetbackMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.machining.hingeCupEdgeSetbackMm))}
                />
              </div>
              <div className="input-field">
                <label htmlFor="sys32Setback">Línea Frontal Sistema 32 (mm):</label>
                <input
                  id="sys32Setback"
                  type="number"
                  step="1"
                  value={config.machining.system32FrontSetbackMm}
                  onChange={(e) => updateMachining('system32FrontSetbackMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.machining.system32FrontSetbackMm))}
                />
              </div>
              <div className="input-field">
                <label htmlFor="jointMargin">Margen de Extremos de Junta (mm):</label>
                <input
                  id="jointMargin"
                  type="number"
                  step="1"
                  value={config.machining.jointDrillMarginMm}
                  onChange={(e) => updateMachining('jointDrillMarginMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.machining.jointDrillMarginMm))}
                />
              </div>
              <div className="input-field">
                <label htmlFor="maxSpan">Vano Máx. Sin Agujero Central (mm):</label>
                <input
                  id="maxSpan"
                  type="number"
                  step="50"
                  value={config.machining.maxSpanWithoutCenterDrillMm}
                  onChange={(e) => updateMachining('maxSpanWithoutCenterDrillMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.machining.maxSpanWithoutCenterDrillMm))}
                />
              </div>
            </div>

            {/* Hardware Clearances & Mounting Gaps */}
            <div className="settings-group-card">
              <h4 className="group-title">Herrajes & Holguras de Montaje</h4>
              <div className="input-field">
                <label htmlFor="slideTelescopic">Corredera Telescópica (mm):</label>
                <input
                  id="slideTelescopic"
                  type="number"
                  step="0.1"
                  value={config.hardware?.slideClearanceTelescopicMm ?? DEFAULT_SETTINGS_CONFIG.hardware.slideClearanceTelescopicMm}
                  onChange={(e) => updateHardware('slideClearanceTelescopicMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.hardware.slideClearanceTelescopicMm))}
                />
              </div>
              <div className="input-field">
                <label htmlFor="slideUndermount">Corredera Oculta / Undermount (mm):</label>
                <input
                  id="slideUndermount"
                  type="number"
                  step="0.5"
                  value={config.hardware?.slideClearanceUndermountMm ?? DEFAULT_SETTINGS_CONFIG.hardware.slideClearanceUndermountMm}
                  onChange={(e) => updateHardware('slideClearanceUndermountMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.hardware.slideClearanceUndermountMm))}
                />
              </div>
              <div className="input-field">
                <label htmlFor="slideMetalBox">Cajón Metálico / Metal-box (mm):</label>
                <input
                  id="slideMetalBox"
                  type="number"
                  step="0.5"
                  value={config.hardware?.slideClearanceMetalBoxMm ?? DEFAULT_SETTINGS_CONFIG.hardware.slideClearanceMetalBoxMm}
                  onChange={(e) => updateHardware('slideClearanceMetalBoxMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.hardware.slideClearanceMetalBoxMm))}
                />
              </div>
              <div className="input-field">
                <label htmlFor="drawerGap">Luz entre Frentes de Cajón (mm):</label>
                <input
                  id="drawerGap"
                  type="number"
                  step="0.5"
                  value={config.hardware?.drawerFrontGapMm ?? DEFAULT_SETTINGS_CONFIG.hardware.drawerFrontGapMm}
                  onChange={(e) => updateHardware('drawerFrontGapMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.hardware.drawerFrontGapMm))}
                />
              </div>
              <div className="input-field">
                <label htmlFor="drawerBottomDeductionW">Descuento Ancho Fondo Clavado (mm):</label>
                <input
                  id="drawerBottomDeductionW"
                  type="number"
                  step="0.5"
                  value={config.hardware?.drawerBottomScrewedDeductionWidthMm ?? DEFAULT_SETTINGS_CONFIG.hardware.drawerBottomScrewedDeductionWidthMm}
                  onChange={(e) => {
                    updateHardware('drawerBottomScrewedDeductionWidthMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.hardware.drawerBottomScrewedDeductionWidthMm));
                  }}
                />
              </div>
              <div className="input-field">
                <label htmlFor="drawerBottomDeductionD">Descuento Profundidad Fondo Clavado (mm):</label>
                <input
                  id="drawerBottomDeductionD"
                  type="number"
                  step="0.5"
                  value={config.hardware?.drawerBottomScrewedDeductionDepthMm ?? DEFAULT_SETTINGS_CONFIG.hardware.drawerBottomScrewedDeductionDepthMm}
                  onChange={(e) => {
                    updateHardware('drawerBottomScrewedDeductionDepthMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.hardware.drawerBottomScrewedDeductionDepthMm));
                  }}
                />
              </div>
              <div className="input-field">
                <label htmlFor="doorOverlayReveal">Luz Puerta Solapada (mm):</label>
                <input
                  id="doorOverlayReveal"
                  type="number"
                  step="0.5"
                  value={config.hardware?.doorOverlayRevealMm ?? DEFAULT_SETTINGS_CONFIG.hardware.doorOverlayRevealMm}
                  onChange={(e) => updateHardware('doorOverlayRevealMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.hardware.doorOverlayRevealMm))}
                />
              </div>
              <div className="input-field">
                <label htmlFor="doorInsetGap">Luz Puerta Embutida / Inset (mm):</label>
                <input
                  id="doorInsetGap"
                  type="number"
                  step="0.5"
                  value={config.hardware?.doorInsetGapMm ?? DEFAULT_SETTINGS_CONFIG.hardware.doorInsetGapMm}
                  onChange={(e) => updateHardware('doorInsetGapMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.hardware.doorInsetGapMm))}
                />
              </div>
              <div className="input-field">
                <label htmlFor="doorHingeMargin">Margen Extremo Bisagra (mm):</label>
                <input
                  id="doorHingeMargin"
                  type="number"
                  step="5"
                  value={config.hardware?.doorHingeMarginMm ?? DEFAULT_SETTINGS_CONFIG.hardware.doorHingeMarginMm}
                  onChange={(e) => updateHardware('doorHingeMarginMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.hardware.doorHingeMarginMm))}
                />
              </div>
              <div className="input-field">
                <label htmlFor="maxDrawerSpan">Luz Máx. Cajón sin Refuerzo (mm):</label>
                <input
                  id="maxDrawerSpan"
                  type="number"
                  step="50"
                  value={config.hardware?.maxDrawerSpanMm ?? DEFAULT_SETTINGS_CONFIG.hardware.maxDrawerSpanMm}
                  onChange={(e) => updateHardware('maxDrawerSpanMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.hardware.maxDrawerSpanMm))}
                />
              </div>
              <div className="input-field">
                <label htmlFor="maxUnreinforcedSpan">Luz Máx. Vano/Tapa sin Apoyo (mm):</label>
                <input
                  id="maxUnreinforcedSpan"
                  type="number"
                  step="50"
                  value={config.hardware?.maxUnreinforcedSpanMm ?? DEFAULT_SETTINGS_CONFIG.hardware.maxUnreinforcedSpanMm}
                  onChange={(e) => updateHardware('maxUnreinforcedSpanMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.hardware.maxUnreinforcedSpanMm))}
                />
              </div>
              <div className="input-field">
                <label htmlFor="backingGrooveTolerance">Holgura Ranura Fondo (mm):</label>
                <input
                  id="backingGrooveTolerance"
                  type="number"
                  step="0.1"
                  value={config.hardware?.backingGrooveToleranceMm ?? DEFAULT_SETTINGS_CONFIG.hardware.backingGrooveToleranceMm}
                  onChange={(e) => {
                    updateHardware('backingGrooveToleranceMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.hardware.backingGrooveToleranceMm));
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION: Catalog & Workshop Database */}
      {activeSection === 'catalog' && (
        <div className="settings-section">
          <h3 className="section-title">Base de Datos de Insumos del Taller</h3>
          <p className="section-desc">
            Configuración persistente en base de datos local (IndexedDB) para placas, tapacantos, herrajes y fijaciones. Podés dar de alta, editar o eliminar materiales sin tocar el código.
          </p>
          <CatalogManagerView
            materials={materials}
            edgeBands={edgeBands}
            hardware={hardware}
            onSaveMaterial={onSaveMaterial ?? (async () => {})}
            onDeleteMaterial={onDeleteMaterial ?? (async () => {})}
            onSaveEdgeBand={onSaveEdgeBand ?? (async () => {})}
            onDeleteEdgeBand={onDeleteEdgeBand ?? (async () => {})}
            onSaveHardware={onSaveHardware ?? (async () => {})}
            onDeleteHardware={onDeleteHardware ?? (async () => {})}
            onResetCatalogs={onResetCatalogs ?? (async () => {})}
          />
        </div>
      )}

      {/* SECTION: Sawing & Nesting */}
      {activeSection === 'nesting' && (
        <div className="settings-section">
          <h3 className="section-title">🪚 Parámetros de Sierra y Optimización de Corte</h3>
          <p className="section-desc">
            Configuración del disco de corte, refilado perimetral, estrategia de anidamiento y cálculo de placas.
          </p>

          <div className="settings-grid">
            {/* Card 1: Sierra y Refilado */}
            <div className="settings-group-card">
              <h4 className="group-title">🪚 Sierra y Mecánica de Corte</h4>
              
              <div className="input-field">
                <label htmlFor="sawKerf">Espesor de Corte de Hoja / Kerf (mm):</label>
                <input
                  id="sawKerf"
                  type="number"
                  step="0.1"
                  min="0"
                  value={config.nesting.sawKerfMm}
                  onChange={(e) => updateNesting('sawKerfMm', parseFloat(e.target.value) || 0)}
                />
                <span className="field-hint">Espesor del disco de corte (ej: 3.2 mm escuadradora estándar, 4.4 mm seccionadora industrial, 6 mm fresa CNC).</span>
              </div>

              <div className="input-field">
                <label htmlFor="trimMargin">Margen de Refilado Perimetral (mm):</label>
                <input
                  id="trimMargin"
                  type="number"
                  step="1"
                  min="0"
                  value={config.nesting.sheetTrimMarginMm}
                  onChange={(e) => updateNesting('sheetTrimMarginMm', parseFloat(e.target.value) || 0)}
                />
                <span className="field-hint">Recorte de saneado en los 4 bordes de la placa virgen (10 mm recomendado para descartar cantos golpeados).</span>
              </div>

              <div className="input-field" style={{ marginTop: '0.5rem' }}>
                <label htmlFor="grainDirectionMode">Dirección de Veta del Material:</label>
                <select
                  id="grainDirectionMode"
                  className="m3-select"
                  style={{ width: '100%', fontSize: '0.92rem', padding: '0.65rem 0.85rem' }}
                  value={config.nesting.grainDirectionMode ?? (config.nesting.respectGrain ? 'auto' : 'free')}
                  onChange={(e) => {
                    const mode = e.target.value as 'auto' | 'strict' | 'free';
                    updateNesting('grainDirectionMode', mode);
                    updateNesting('respectGrain', mode !== 'free');
                  }}
                >
                  <option value="auto">🌲 Automática (Recomendada: frentes con veta, cortes ocultos rotan)</option>
                  <option value="strict">📏 Estricta (Todas las piezas respetan la veta obligatoriamente)</option>
                  <option value="free">🔄 Rotación Libre (Ignorar veta para máximo ahorro de material)</option>
                </select>
                <span className="field-hint">
                  <strong>Automática:</strong> Las piezas visibles (puertas, frentes, laterales, estantes) mantienen la veta longitudinal. Los cortes ocultos (amarres, travesaños, fondos, cajas de cajón) rotan libremente para aprovechar retazos.<br />
                  <em>* Si la placa seleccionada es lisa o cruda (sin veta), siempre optimiza con rotación libre.</em>
                </span>
              </div>
            </div>

            {/* Card 2: Estrategia de Optimización y Calibres */}
            <div className="settings-group-card">
              <h4 className="group-title">🎯 Algoritmo y Estrategia de Corte</h4>

              <div className="input-field">
                <label htmlFor="optimizationGoal">Objetivo de Optimización:</label>
                <select
                  id="optimizationGoal"
                  className="m3-select"
                  style={{ width: '100%', fontSize: '0.92rem', padding: '0.65rem 0.85rem' }}
                  value={config.nesting.optimizationGoal ?? 'balanced'}
                  onChange={(e) => updateNesting('optimizationGoal', e.target.value as 'min-waste' | 'min-passes' | 'balanced')}
                >
                  <option value="balanced">⚖️ Equilibrado (Balance óptimo entre ahorro de material y pasadas de corte)</option>
                  <option value="min-waste">🌿 Ahorro de Material (Minimizar desperdicio y comprar menos placas)</option>
                  <option value="min-passes">⚡ Menos Pasadas (Minimizar cortes de sierra para agilizar trabajo)</option>
                </select>
                <span className="field-hint">
                  <strong>Equilibrado:</strong> Combina alta utilización de tablero evitando pasadas de sierra innecesarias.<br />
                  <strong>Ahorro de material:</strong> Prioriza exprimir cada milímetro de la placa.<br />
                  <strong>Menos pasadas:</strong> Cortes transversales y longitudinales continuos y rápidos.
                </span>
              </div>

              <div style={{ marginTop: '0.75rem' }}>
                <M3ToggleRow
                  id="includeAssemblyGaugesInCutPlan"
                  label="Incluir calibres fijos de armado en el despiece"
                  description="Coloca los separadores y calibres de montaje aprovechando retazos y áreas de descarte sin consumir placas adicionales."
                  checked={Boolean(config.nesting.includeAssemblyGaugesInCutPlan)}
                  onChange={(checked) => updateNesting('includeAssemblyGaugesInCutPlan', checked)}
                />
              </div>
            </div>

            {/* Card 3: Costos y Factores de Desperdicio */}
            <div className="settings-group-card">
              <h4 className="group-title">💰 Desperdicio y Costo de Aserrado</h4>

              <div className="input-field">
                <label htmlFor="nestingWasteFactor">Margen de Desperdicio de Seguridad (%):</label>
                <input
                  id="nestingWasteFactor"
                  type="number"
                  step="1"
                  min="0"
                  max="100"
                  value={config.cost.wasteFactorPercent}
                  onChange={(e) => updateCost('wasteFactorPercent', parseFloat(e.target.value) || 0)}
                />
                <span className="field-hint">Porcentaje de seguridad extra añadido al presupuesto para cubrir mermas o imprevistos de taller.</span>
              </div>

              <div className="input-field">
                <label htmlFor="nestingCutPricingMode">Modalidad de Facturación de Cortes:</label>
                <select
                  id="nestingCutPricingMode"
                  className="m3-select"
                  style={{ width: '100%', fontSize: '0.92rem', padding: '0.65rem 0.85rem' }}
                  value={config.cost.cutPricingMode ?? 'per-pass'}
                  onChange={(e) => updateCost('cutPricingMode', e.target.value as 'per-pass' | 'per-meter')}
                >
                  <option value="per-pass">✂️ Por Pasada de Sierra individual</option>
                  <option value="per-meter">📏 Por Metro Lineal de Corte</option>
                </select>
              </div>

              <div className="input-field">
                <label htmlFor="nestingPricePerCutPass">
                  {config.cost.cutPricingMode === 'per-meter' ? 'Precio por Metro Lineal ($):' : 'Precio por Pasada de Corte ($):'}
                </label>
                <input
                  id="nestingPricePerCutPass"
                  type="number"
                  step="1"
                  min="0"
                  value={typeof config.cost.pricePerCutPass === 'number' ? config.cost.pricePerCutPass : 0}
                  onChange={(e) => updateCost('pricePerCutPass', parseFloat(e.target.value) || 0)}
                />
                <span className="field-hint">Tarifa que cobra la máquina o servicio de corte por cada pasada o metro.</span>
              </div>
            </div>

            {/* Card 4: Tableros del Catálogo */}
            <div className="settings-group-card" style={{ gridColumn: '1 / -1' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.35rem' }}>
                <h4 className="group-title" style={{ margin: 0 }}>📐 Formatos de Placas Disponibles en Catálogo</h4>
                <button
                  type="button"
                  className="m3-button m3-button--tonal"
                  style={{ fontSize: '0.8rem', padding: '0.3rem 0.65rem' }}
                  onClick={() => setActiveSection('catalog')}
                >
                  🗄️ Editar medidas en Insumos
                </button>
              </div>
              <p className="field-hint" style={{ margin: '0 0 0.5rem' }}>
                Dimensiones de tableros comerciales que el optimizador toma como base para calcular los planos de corte:
              </p>
              {materials.length > 0 ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '0.5rem' }}>
                  {materials.map((m) => (
                    <div
                      key={m.id}
                      style={{
                        padding: '0.65rem 0.85rem',
                        backgroundColor: 'var(--md-sys-color-surface)',
                        borderRadius: 'var(--md-sys-shape-corner-sm)',
                        border: '1px solid var(--md-sys-color-outline-variant)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.2rem',
                      }}
                    >
                      <strong style={{ fontSize: '0.88rem', color: 'var(--md-sys-color-on-surface)' }}>{m.name}</strong>
                      <span style={{ fontSize: '0.82rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                        📏 Placa virgen: <strong>{m.sheetSizeMm.length} × {m.sheetSizeMm.width} mm</strong>
                      </span>
                      <span style={{ fontSize: '0.78rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                        Espesor: <strong>{m.thicknessMm} mm</strong> · {m.hasGrain ? '🌲 Veta longitudinal' : '⚪ Sin veta (rotación libre)'}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p style={{ fontStyle: 'italic', fontSize: '0.85rem', color: 'var(--md-sys-color-outline)' }}>
                  No hay placas registradas en el catálogo. Podés agregar tableros en la sección Insumos.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SECTION: Project & Client */}
      {activeSection === 'general' && (
        <div className="settings-section">
          <h3 className="section-title">Datos del Proyecto y Cliente</h3>
          <div className="settings-grid">
            <div className="settings-group-card">
              <h4 className="group-title">Información General</h4>
              <div className="input-field">
                <label htmlFor="projectId">Identificador del Proyecto:</label>
                <input
                  id="projectId"
                  type="text"
                  value={config.projectId}
                  onChange={(e) => updateField('projectId', e.target.value)}
                />
              </div>
              <div className="input-field">
                <label htmlFor="projectName">Nombre del Proyecto:</label>
                <input
                  id="projectName"
                  type="text"
                  value={config.projectName}
                  onChange={(e) => updateField('projectName', e.target.value)}
                />
              </div>
              <div className="input-field">
                <label htmlFor="clientName">Cliente:</label>
                <input
                  id="clientName"
                  type="text"
                  value={config.clientName}
                  onChange={(e) => updateField('clientName', e.target.value)}
                />
              </div>
              <div className="input-field">
                <label htmlFor="projectDesc">Descripción y Notas:</label>
                <textarea
                  id="projectDesc"
                  rows={3}
                  value={config.description}
                  onChange={(e) => updateField('description', e.target.value)}
                />
              </div>
            </div>

            <div className="settings-group-card">
              <h4 className="group-title">Unidades</h4>
              <div className="input-field">
                <label htmlFor="currency">Moneda:</label>
                <input
                  id="currency"
                  type="text"
                  value={config.units.currency}
                  onChange={(e) =>
                    onUpdateConfig({
                      ...config,
                      units: { ...config.units, currency: e.target.value },
                    })
                  }
                />
              </div>
              <div className="input-field">
                <label htmlFor="lengthUnit">Unidad de Longitud:</label>
                <input
                  id="lengthUnit"
                  type="text"
                  disabled
                  value={config.units.length}
                />
              </div>
            </div>

            {/* Workshop & Service Modules (Feature Flags) */}
            <div className="settings-group-card" style={{ gridColumn: '1 / -1' }}>
              <h4 className="group-title">Módulos y Herramientas del Taller</h4>
              <p style={{ fontSize: '0.85rem', color: 'var(--md-sys-color-outline)', margin: '0.25rem 0 0.85rem', lineHeight: 1.4 }}>
                Activa o desactiva herramientas según los servicios que prestas en tu taller o los que ofrece tu proveedor de corte. Los módulos desactivados no saturarán los formularios.
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '0.75rem' }}>
                <M3ToggleRow
                  id="feature-labels"
                  label="🏷️ Impresión de Etiquetas"
                  description="Generación de etiquetas A4 troqueladas y rollo térmico continuo para piezas."
                  checked={config.features?.enablePieceLabels ?? true}
                  onChange={(checked) => updateFeature('enablePieceLabels', checked)}
                />
                <M3ToggleRow
                  id="feature-contour"
                  label="🪚 Cortes Secundarios de Taller"
                  description="Chaflanes, cortes diagonales y cortes curvos con caladora o circular."
                  checked={config.features?.enableSecondaryContourCuts ?? false}
                  onChange={(checked) => updateFeature('enableSecondaryContourCuts', checked)}
                />
                <M3ToggleRow
                  id="feature-led"
                  label="💡 Iluminación LED"
                  description="Ranuras para perfiles de aluminio bajo alacena, estantes y pasacables."
                  checked={config.features?.enableLedInstallations ?? false}
                  onChange={(checked) => updateFeature('enableLedInstallations', checked)}
                />
                <M3ToggleRow
                  id="feature-electrical"
                  label="🔌 Cajas Eléctricas & Pasacables"
                  description="Calados estándar para enchufes 5x10cm y pasacables de escritorio."
                  checked={config.features?.enableElectricalCutouts ?? false}
                  onChange={(checked) => updateFeature('enableElectricalCutouts', checked)}
                />
                <M3ToggleRow
                  id="feature-cnc"
                  label="⚙️ Exportación CNC"
                  description="Generación de archivos DXF por capas para centros de maquinado."
                  checked={config.features?.enableCncExport ?? false}
                  onChange={(checked) => updateFeature('enableCncExport', checked)}
                />
              </div>
            </div>

            {/* Local Persistence & Auto-Save Status */}
            <div className="settings-group-card" style={{ gridColumn: '1 / -1' }}>
              <h4 className="group-title">🛡️ Persistencia Local y Auto-guardado</h4>
              <p style={{ fontSize: '0.85rem', color: 'var(--md-sys-color-on-surface-variant)', margin: '0.25rem 0 0.75rem', lineHeight: 1.4 }}>
                Tus cambios se guardan automáticamente en la base de datos local del navegador y cuentan con respaldo instantáneo ante cierre inesperado en celular.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.86rem', marginBottom: '0.85rem' }}>
                <div>
                  <strong>Estado:</strong>{' '}
                  {persistenceStatus === 'error' ? (
                    <span style={{ color: 'var(--danger)', fontWeight: 700 }}>
                      ⚠️ Error al guardar{persistenceError ? ` (${persistenceError})` : ''}
                    </span>
                  ) : persistenceStatus === 'saving' ? (
                    <span>⏳ Guardando cambios...</span>
                  ) : persistenceStatus === 'pending' ? (
                    <span>● Cambios pendientes de sincronizar...</span>
                  ) : (
                    <span style={{ color: 'var(--primary)', fontWeight: 700 }}>
                      ✓ Todo guardado{lastSavedAt ? ` (${new Date(lastSavedAt).toLocaleTimeString()})` : ''}
                    </span>
                  )}
                </div>
                <div>
                  <strong>Protección del navegador:</strong>{' '}
                  {storageDurability?.persisted ? (
                    <span style={{ color: 'var(--primary)', fontWeight: 700 }}>🔒 Persistente / Protegido</span>
                  ) : storageDurability?.supported ? (
                    <span>Estándar (puede solicitarse protección contra limpieza del SO)</span>
                  ) : (
                    <span>No disponible en este entorno</span>
                  )}
                </div>
                {typeof storageDurability?.usageBytes === 'number' && (
                  <div style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                    <strong>Espacio usado:</strong> {(storageDurability.usageBytes / (1024 * 1024)).toFixed(2)} MB
                    {typeof storageDurability.quotaBytes === 'number' && storageDurability.quotaBytes > 0
                      ? ` de ${(storageDurability.quotaBytes / (1024 * 1024)).toFixed(0)} MB`
                      : ''}
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                {onRetryPersist && (
                  <button
                    type="button"
                    className="m3-button m3-button--filled"
                    style={{ minHeight: '48px' }}
                    onClick={onRetryPersist}
                  >
                    💾 Guardar ahora
                  </button>
                )}
                {onRequestPersistence && storageDurability?.supported && !storageDurability?.persisted && (
                  <button
                    type="button"
                    className="m3-button m3-button--tonal"
                    style={{ minHeight: '48px' }}
                    onClick={onRequestPersistence}
                  >
                    🔒 Proteger datos en este dispositivo
                  </button>
                )}
              </div>
            </div>

            {/* Full Portable Backup & PC <-> Mobile Sync (.cadcat.json) */}
            {(onExportFullBackup || onImportFullBackupFile) && (
              <div className="settings-group-card" style={{ gridColumn: '1 / -1' }}>
                <h4 className="group-title">📦 Respaldo Completo y Sincronización PC ↔ Móvil</h4>
                <p style={{ fontSize: '0.85rem', color: 'var(--md-sys-color-on-surface-variant)', margin: '0.25rem 0 0.85rem', lineHeight: 1.4 }}>
                  Empaqueta proyectos, módulos, placas, cantos, herrajes, plantillas y configuración de taller en un único archivo <code>.cadcat.json</code> para resguardo local o envío entre dispositivos (WhatsApp, Drive, Mail o archivo).
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                  {onExportFullBackup && (
                    <>
                      <button
                        type="button"
                        className="m3-button m3-button--filled"
                        style={{ minHeight: '44px' }}
                        onClick={() => onExportFullBackup(true)}
                      >
                        📲 Compartir / Enviar Backup
                      </button>
                      <button
                        type="button"
                        className="m3-button m3-button--tonal"
                        style={{ minHeight: '44px' }}
                        onClick={() => onExportFullBackup(false)}
                      >
                        💾 Descargar .cadcat.json
                      </button>
                    </>
                  )}
                  {onImportFullBackupFile && (
                    <>
                      <button
                        type="button"
                        className="m3-button m3-button--outlined"
                        style={{ minHeight: '44px' }}
                        onClick={() => backupFileInputRef.current?.click()}
                      >
                        📥 Importar .cadcat.json
                      </button>
                      <input
                        ref={backupFileInputRef}
                        type="file"
                        accept=".json,.cadcat.json"
                        style={{ display: 'none' }}
                        onChange={handleBackupFileChange}
                      />
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Application Maintenance & Cache Purge */}
            <div className="settings-group-card" style={{ gridColumn: '1 / -1' }}>
              <h4 className="group-title">Mantenimiento de la Aplicación y Caché</h4>
              <p style={{ fontSize: '0.85rem', color: 'var(--md-sys-color-outline)', margin: '0.25rem 0 0.85rem', lineHeight: 1.4 }}>
                Si experimentás inconsistencias visuales o deseás forzar la descarga de la última versión de CadCat desde el servidor, podés purgar la caché del Service Worker y reiniciar la app.
              </p>
              {onForcePurgeCacheAndReload && (
                <button
                  type="button"
                  className="m3-button m3-button--tonal"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', minHeight: '44px', fontWeight: 600 }}
                  onClick={onForcePurgeCacheAndReload}
                >
                  <span aria-hidden="true">🔄</span>
                  <span>Actualizar aplicación y purgar caché</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SECTION: Deflection & Cost */}
      {activeSection === 'costs' && (
        <div className="settings-section">
          <h3 className="section-title">Parámetros de Deflexión de Estantes y Costos</h3>
          <div className="settings-grid">
            <div className="settings-group-card">
              <h4 className="group-title">Deflexión y Resistencia</h4>
              <div className="input-field">
                <label htmlFor="maxDeflectionRatio">Límite de Flecha Relativa (L / x):</label>
                <input
                  id="maxDeflectionRatio"
                  type="number"
                  step="10"
                  value={config.deflection.maxDeflectionRatio}
                  onChange={(e) => updateDeflection('maxDeflectionRatio', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.deflection.maxDeflectionRatio))}
                />
                <span className="field-hint">Típicamente L/200 para muebles estándar.</span>
              </div>
              <div className="input-field">
                <label htmlFor="maxAbsDeflection">Flecha Máxima Absoluta (mm):</label>
                <input
                  id="maxAbsDeflection"
                  type="number"
                  step="0.5"
                  value={config.deflection.maxAbsoluteDeflectionMm}
                  onChange={(e) => updateDeflection('maxAbsoluteDeflectionMm', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.deflection.maxAbsoluteDeflectionMm))}
                />
              </div>
              <div className="input-field">
                <label htmlFor="uniformLoad">Carga de Diseño Uniforme (kg/m²):</label>
                <input
                  id="uniformLoad"
                  type="number"
                  step="5"
                  value={config.deflection.designUniformLoadKgM2}
                  onChange={(e) => updateDeflection('designUniformLoadKgM2', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.deflection.designUniformLoadKgM2))}
                />
              </div>
            </div>

            <div className="settings-group-card">
              <h4 className="group-title">Costos</h4>
              <div className="input-field">
                <label htmlFor="wasteFactor">Factor de Desperdicio Adicional (%):</label>
                <input
                  id="wasteFactor"
                  type="number"
                  step="1"
                  min="0"
                  max="100"
                  value={config.cost.wasteFactorPercent}
                  onChange={(e) => updateCost('wasteFactorPercent', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.cost.wasteFactorPercent))}
                />
              </div>
              <div className="input-field">
                <label htmlFor="laborRate">Tarifa Horaria de Taller:</label>
                <input
                  id="laborRate"
                  type="number"
                  step="10"
                  min="0"
                  value={config.cost.hourlyLaborRate}
                  onChange={(e) => updateCost('hourlyLaborRate', parseNumericSetting(e.target.value, DEFAULT_SETTINGS_CONFIG.cost.hourlyLaborRate))}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
