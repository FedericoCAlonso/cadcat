# CadCat — Diseño Paramétrico y Despiece de Muebles para Taller

**CadCat** es una Aplicación Web Progresiva (**PWA**) *offline-first* y sin servidor diseñada para carpinteros, diseñadores y fabricantes de muebles a medida en placas (melamina, MDF, aglomerado, multilaminado). Funciona íntegramente en el navegador utilizando **IndexedDB** y **Service Workers**.

- **URL Pública (GitHub Pages):** [https://federicocalonso.github.io/cadcat/](https://federicocalonso.github.io/cadcat/)
- **Nota PWA:** Tras desplegar una nueva versión, realizá una **recarga doble** en el navegador para actualizar el caché del Service Worker.

---

## ✨ Funcionalidades Principales

- **Constructor Modular Paramétrico Multimódulo:**
  - Gestión de proyectos con múltiples módulos y cantidades independientes.
  - Grillas de vanos asimétricos con unidades fijas (`mm`) y proporcionales (`fr`), además de subdivisión recursiva de vanos (**Edición Especial**).
  - Configuración estructural completa: prioridad de juntas, techo sólido o fajas horizontales/verticales, refuerzos, zócalo/plinto, fondos ranurados/rebajados/sobrepuestos y muebles tipo isla.
  - Plantillas de **estantes de pared** con cálculo estructural de ménsulas y anclajes según tipo de pared y carga.
  - **Mesadas y equipamiento empotrado:** cálculo de voladizos, calados de bachas/anafes/hornos, adaptación de cajón superior en U o frente falso, y plano de marmolería en PDF.
- **Visor 3D Interactivo (Three.js):**
  - Vista explosionada paramétrica, cinemática de apertura de cajones y puertas, resaltado de tapacantos, marcas de mecanizado 3D, cotas dinámicas e inspector de piezas.
- **Despiece, Optimización de Corte y Compras:**
  - Regla automática de descuento de tapacantos sobre medida terminada.
  - Lista de piezas, Lista de Materiales y Compras (**BOM** en CSV y PDF), exportación formato **Placacentro** (CorteCloud / Lepton).
  - Nesting guillotina multi-material (y librería pura de optimización 2D / CNC en [`src/optimizer/`](src/optimizer/README.md)).
- **Mecanizado Automático y Editor 2D:**
  - Derivación automática de perforaciones y ranuras desde las juntas (Confirmat, Minifix, Tarugos, Tornillos, Bisagras Euro, Sistema 32, Correderas).
  - Editor 2D manual con snaps magnéticos, validación de reglas por material y exportación **DXF** y **PDF** (Cara A y Cara B).
- **Guía de Armado, Etiquetas y Presupuesto Comercial:**
  - Instructivo paso a paso con derivación de calibres auxiliares de armado (reutilizando retazos).
  - Etiquetas imprimibles/térmicas con códigos de pieza y cantos.
  - Presupuesto comercial dual (taller propio / tercerizado) en **ARS / USD** con exportación PDF.
- **Persistencia Local y Respaldo Portátil:**
  - Catálogos editables de tableros, tapacantos y herrajes en **IndexedDB** (`cadcat_db` v4).
  - Exportación e importación atómica de respaldo completo `.cadcat.json` para sincronizar entre PC y móvil.

---

## 🏗️ Arquitectura Técnica

CadCat aplica **MVVM**, principios **SOLID**, tipado estricto con **TypeScript**, validación en runtime con **Zod**, diseño **Google Material Design 3 (M3)** y política estricta de **Cero Hardcoding**:

- `src/model/` — Entidades de dominio puras y esquemas Zod (`Module`, `Piece`, `Joint`, `Project`, `ProjectConfig`, catálogos, operaciones).
- `src/resolver/` — Motor matemático puro sin dependencias de React ni DOM (resolución geométrica, BOM, costos, presupuesto, nesting, deflexión Euler-Bernoulli, mecanizados, DXF/PDF, composición modular, mesadas, estantes de pared).
- `src/storage/` — Persistencia y respaldos en IndexedDB.
- `src/config/` y `src/catalog/` — Configuraciones por defecto (`defaultProjectConfig.json`, `uiDefaults.json`, `modularPresets.json`) y catálogos semilla.
- `src/ui/` — Vistas declarativas React M3 y ViewModels (`useModuleViewModel.ts`, `useMachiningEditorViewModel.ts`, `viewmodel/`).
- `src/workers/` — Motor de nesting guillotina multi-material en Web Worker.
- `src/optimizer/` — Librería pura de optimización de corte 2D (Guillotina y CNC MaxRects). Ver [src/optimizer/README.md](src/optimizer/README.md).
- `src/locales/` y `src/i18n/` — Diccionarios de localización y traducción de roles/herrajes.

---

## 🛠️ Scripts de Desarrollo y Verificación

```bash
# Servidor de desarrollo
npm run dev

# Verificación estática de tipos TypeScript
npm run typecheck

# Suite completa de pruebas unitarias e integración (Vitest)
npm test

# Verificación integral (versión dinámica, typecheck, tests y build PWA)
./.agents/skills/cadcat-quality-audit/scripts/check-quality.sh

# Pruebas visuales E2E en Chromium Headless
npm run test:visual

# Compilación de producción y Service Worker PWA
npm run build

# Versionado semántico (pre-producción 0.y.z) y despliegue a GitHub Pages
npm run version:patch
npm run version:minor
npm run deploy
```

---

## 📚 Documentación del Repositorio

- [AGENTS.md](AGENTS.md) — Directivas de calidad, arquitectura MVVM/SOLID, cero hardcoding y flujo de verificación.
- [estructuraDatos.md](estructuraDatos.md) — Esquemas de datos, diagrama entidad-relación y capa IndexedDB.
- [docs/DECISIONS.md](docs/DECISIONS.md) — Registro de decisiones de arquitectura (ADRs).
- [docs/TO_CONFIRM.md](docs/TO_CONFIRM.md) — Valores de taller pendientes de confirmación por el experto de dominio.
- [src/optimizer/README.md](src/optimizer/README.md) — Referencia técnica, supuestos y benchmarks del optimizador de corte 2D.
