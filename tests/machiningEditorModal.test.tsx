import 'fake-indexeddb/auto';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderToString } from 'react-dom/server';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MachiningEditorModal } from '../src/ui/MachiningEditorModal';
import type { ResolvedPieceWithCutSize } from '../src/resolver';
import type { CustomPieceOperation } from '../src/model';

const mockPiece: ResolvedPieceWithCutSize = {
  id: 'base-side-l',
  role: 'side-left',
  materialId: 'mat-melamina',
  thicknessMm: 18,
  contour: { points: [{ x: 0, y: 0 }, { x: 500, y: 0 }, { x: 500, y: 700 }, { x: 0, y: 700 }] },
  faces: [],
  structural: true,
  referenceFace: 'A',
  positionMm: { x: 0, y: 0, z: 0 },
  dimensionsMm: { width: 500, height: 700 },
  cutDimensionsMm: { width: 500, height: 700 },
  cutContour: { points: [{ x: 0, y: 0 }, { x: 500, y: 0 }, { x: 500, y: 700 }, { x: 0, y: 700 }] },
  bandedEdges: [],
};

const mockOperations: CustomPieceOperation[] = [
  {
    kind: 'groove',
    id: 'groove-1',
    pieceId: 'base-side-l',
    faceType: 'face-A',
    axis: 'x',
    offsetMm: 20,
    widthMm: 4,
    depthMm: 8,
  },
  {
    kind: 'drill',
    id: 'drill-1',
    pieceId: 'base-side-l',
    faceType: 'face-A',
    xMm: 50,
    yMm: 100,
    diameterMm: 8,
    depthMm: 12,
    isThrough: false,
  },
];

describe('MachiningEditorModal Component (Point 8)', () => {
  it('renders modal with piece dimensions, SVG technical drawing preview and operations list', () => {
    const html = renderToString(
      <MachiningEditorModal
        piece={mockPiece}
        customOperations={mockOperations}
        onAddOperation={vi.fn()}
        onRemoveOperation={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(html).toContain('Editor de Mecanizados en Placa:');
    expect(html).toContain('Lateral izquierdo');
    expect(html).toContain('500 × 700 × 18 mm');
    expect(html).toContain('Vista Técnica 2D');
    expect(html).toContain('<svg');
    expect(html).toContain('Ranura');
    expect(html).toContain('Rebaje en Canto');
    expect(html).toContain('Cajeado / Pasacables');
    expect(html).toContain('Perforación');
    expect(html).toContain('Cremallera Sist. 32');
    expect(html).toContain('Moldura / Perfil');
    expect(html).toContain('Mecanizados Personalizados');
    expect(html).toContain('GROOVE');
    expect(html).toContain('DRILL');
    expect(html).toContain('Snaps Magnéticos');
    expect(html).toContain('Distribución Ensambles');
    expect(html).toContain('Reglas OK');
    expect(html).toContain('DXF');
  });

  it('renders contact projections and fastener wizard when spatialBoxes are provided', () => {
    const sampleBoxes = [
      {
        pieceId: 'base-side-l',
        role: 'side-left',
        materialId: 'mat-melamina',
        thicknessMm: 18,
        positionMm: { x: 0, y: 0, z: 0 },
        sizeMm: { x: 18, y: 700, z: 500 },
        centerMm: { x: 9, y: 350, z: 250 },
      },
      {
        pieceId: 'shelf-1',
        role: 'shelf',
        materialId: 'mat-melamina',
        thicknessMm: 18,
        positionMm: { x: 18, y: 300, z: 0 },
        sizeMm: { x: 564, y: 18, z: 500 },
        centerMm: { x: 300, y: 309, z: 250 },
      },
    ];

    const html = renderToString(
      <MachiningEditorModal
        piece={mockPiece}
        customOperations={mockOperations}
        spatialBoxes={sampleBoxes}
        onAddOperation={vi.fn()}
        onRemoveOperation={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(html).toContain('Estante 1 (18 mm)');
    expect(html).toContain('Datum (0,0)');
  });

  it('returns null when piece is null', () => {
    const html = renderToString(
      <MachiningEditorModal
        piece={null}
        customOperations={[]}
        onAddOperation={vi.fn()}
        onRemoveOperation={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(html).toBe('');
  });

  describe('Mobile Canvas-First Interaction', () => {
    let container: HTMLDivElement | null = null;
    let root: Root | null = null;
    const origMatchMedia = window.matchMedia;
    const origInnerWidth = window.innerWidth;

    afterEach(async () => {
      if (root) {
        await act(async () => {
          root?.unmount();
        });
        root = null;
      }
      if (container) {
        container.remove();
        container = null;
      }
      window.matchMedia = origMatchMedia;
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: origInnerWidth });
    });

    it('renders mobile thumb-zone actions, opens Vista sheet, and inspects tapped operation without accidental placement', async () => {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('max-width') || query.includes('coarse'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));

      const onAdd = vi.fn();
      container = document.createElement('div');
      document.body.appendChild(container);
      root = createRoot(container);

      await act(async () => {
        root!.render(
          <MachiningEditorModal
            piece={mockPiece}
            customOperations={mockOperations}
            onAddOperation={onAdd}
            onRemoveOperation={vi.fn()}
            onClose={vi.fn()}
          />,
        );
      });

      // Bottom 3-button bar present
      expect(container.textContent).toContain('➕ Mecanizar');
      expect(container.textContent).toContain('📊 Cotas');
      expect(container.textContent).toContain('⚙️ Vista');

      // Open ⚙️ Vista bottom sheet
      const vistaBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('⚙️ Vista'),
      );
      expect(vistaBtn).toBeDefined();
      await act(async () => {
        vistaBtn!.click();
      });
      expect(container.textContent).toContain('⚙️ Configuración de Vista');
      expect(container.textContent).toContain('Esquina de Referencia (Datum 0,0)');

      // Close sheet
      const closeSheetBtn = container.querySelector('button[aria-label="Cerrar panel"]') as HTMLButtonElement;
      await act(async () => {
        closeSheetBtn.click();
      });

      // Tapping an operation in navigate mode selects it without adding a new operation
      const opGroup = container.querySelector('[data-op-id="drill-1"]');
      expect(opGroup).not.toBeNull();
      await act(async () => {
        opGroup!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 100, clientY: 100 }));
        opGroup!.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 100, clientY: 100 }));
      });
      expect(onAdd).not.toHaveBeenCalled();
      expect(container.textContent).toContain('X: 50 mm | Y: 100 mm');
      expect(container.textContent).toContain('Ø8 mm');
      expect(container.textContent).toContain('🗑️ Eliminar operación');
    });
  });
});
