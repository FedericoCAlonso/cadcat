import { useCallback, type Dispatch, type SetStateAction } from 'react';
import type { Material, EdgeBand, Hardware } from '../../model';
import {
  loadMaterialsFromDb,
  loadEdgeBandsFromDb,
  loadHardwareFromDb,
  saveMaterialToDb,
  deleteMaterialFromDb,
  saveEdgeBandToDb,
  deleteEdgeBandFromDb,
  saveHardwareToDb,
  deleteHardwareFromDb,
  resetCatalogsToSeed,
} from '../../storage';

export interface UseCatalogCrudParams {
  initialDb?: IDBDatabase;
  setMaterials: Dispatch<SetStateAction<Material[]>>;
  setEdgeBands: Dispatch<SetStateAction<EdgeBand[]>>;
  setHardware: Dispatch<SetStateAction<Hardware[]>>;
}

export function useCatalogCrud({
  initialDb,
  setMaterials,
  setEdgeBands,
  setHardware,
}: UseCatalogCrudParams) {
  const saveMaterial = useCallback(
    async (mat: Material) => {
      await saveMaterialToDb(mat, initialDb);
      const mats = await loadMaterialsFromDb(initialDb);
      setMaterials(mats);
    },
    [initialDb, setMaterials],
  );

  const deleteMaterial = useCallback(
    async (matId: string) => {
      await deleteMaterialFromDb(matId, initialDb);
      const mats = await loadMaterialsFromDb(initialDb);
      setMaterials(mats);
    },
    [initialDb, setMaterials],
  );

  const saveEdgeBand = useCallback(
    async (eb: EdgeBand) => {
      await saveEdgeBandToDb(eb, initialDb);
      const bands = await loadEdgeBandsFromDb(initialDb);
      setEdgeBands(bands);
    },
    [initialDb, setEdgeBands],
  );

  const deleteEdgeBand = useCallback(
    async (ebId: string) => {
      await deleteEdgeBandFromDb(ebId, initialDb);
      const bands = await loadEdgeBandsFromDb(initialDb);
      setEdgeBands(bands);
    },
    [initialDb, setEdgeBands],
  );

  const saveHardware = useCallback(
    async (hw: Hardware) => {
      await saveHardwareToDb(hw, initialDb);
      const items = await loadHardwareFromDb(initialDb);
      setHardware(items);
    },
    [initialDb, setHardware],
  );

  const deleteHardware = useCallback(
    async (hwId: string) => {
      await deleteHardwareFromDb(hwId, initialDb);
      const items = await loadHardwareFromDb(initialDb);
      setHardware(items);
    },
    [initialDb, setHardware],
  );

  const resetCatalogs = useCallback(async () => {
    await resetCatalogsToSeed(initialDb);
    const [mats, bands, items] = await Promise.all([
      loadMaterialsFromDb(initialDb),
      loadEdgeBandsFromDb(initialDb),
      loadHardwareFromDb(initialDb),
    ]);
    setMaterials(mats);
    setEdgeBands(bands);
    setHardware(items);
  }, [initialDb, setMaterials, setEdgeBands, setHardware]);

  return {
    saveMaterial,
    deleteMaterial,
    saveEdgeBand,
    deleteEdgeBand,
    saveHardware,
    deleteHardware,
    resetCatalogs,
  };
}
