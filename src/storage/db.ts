/**
 * Base interface for all stored JSON entities.
 * Every stored item must have a string id and a schemaVersion number.
 */
export interface StoredEntity {
  id: string;
  schemaVersion: number;
}

export const DB_NAME = 'cadcat_db';
export const DB_VERSION = 4;
export const DEFAULT_STORES = ['modules', 'catalogs', 'configs', 'user_templates', 'projects'] as const;

/**
 * Get the IndexedDB factory from the current environment.
 */
export function getIndexedDbFactory(): IDBFactory {
  if (typeof indexedDB !== 'undefined') {
    return indexedDB;
  }
  if (typeof window !== 'undefined' && window.indexedDB) {
    return window.indexedDB;
  }
  throw new Error('IndexedDB is not supported in this environment');
}

/**
 * Open the IndexedDB database.
 * Creates required object stores if they do not exist.
 */
export async function openDatabase(
  dbName = DB_NAME,
  version = DB_VERSION,
  storeNames: readonly string[] = DEFAULT_STORES,
): Promise<IDBDatabase> {
  const idb = getIndexedDbFactory();

  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = idb.open(dbName, version);

    request.onupgradeneeded = () => {
      const db = request.result;
      for (const storeName of storeNames) {
        if (!db.objectStoreNames.contains(storeName)) {
          db.createObjectStore(storeName, { keyPath: 'id' });
        }
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error('Failed to open database'));
  });
}

/**
 * Formats IndexedDB / storage errors into actionable Spanish messages.
 */
export function formatStorageError(err: unknown): string {
  if (err instanceof Error) {
    if (err.name === 'QuotaExceededError') {
      return 'Espacio de almacenamiento del dispositivo lleno. Exportá un respaldo .cadcat.json y liberá espacio en el navegador.';
    }
    if (err.name === 'InvalidStateError') {
      return 'La base de datos local se cerró inesperadamente. Reintentá guardar o recargá la aplicación.';
    }
    if (err.name === 'AbortError') {
      return 'La operación de guardado fue cancelada por el navegador. Reintentá guardar.';
    }
    return err.message;
  }
  return 'Error desconocido al acceder al almacenamiento local.';
}

const dbWriteQueues = new Map<string, Promise<void>>();

/**
 * Serializes write operations targeting the same database name to prevent concurrent transaction races.
 */
function enqueueDbWrite(dbName: string, task: () => Promise<void>): Promise<void> {
  const previous = dbWriteQueues.get(dbName) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  const tracked = next.catch(() => undefined);
  dbWriteQueues.set(dbName, tracked);
  return next.finally(() => {
    if (dbWriteQueues.get(dbName) === tracked) {
      dbWriteQueues.delete(dbName);
    }
  });
}

/**
 * Helper to acquire a database connection.
 */
async function acquireDb(database?: IDBDatabase): Promise<{ db: IDBDatabase; autoClose: boolean }> {
  if (database) {
    return { db: database, autoClose: false };
  }
  const db = await openDatabase();
  return { db, autoClose: true };
}

/**
 * Save an entity to an object store.
 * The entity must include an id and a schemaVersion.
 */
export async function saveItem<T extends StoredEntity>(
  storeName: string,
  item: T,
  database?: IDBDatabase,
): Promise<void> {
  if (!item.id || typeof item.schemaVersion !== 'number') {
    throw new Error('Item must have a non-empty id and a numeric schemaVersion');
  }

  const targetDbName = database?.name || DB_NAME;
  return enqueueDbWrite(targetDbName, async () => {
    const { db, autoClose } = await acquireDb(database);
    try {
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction(storeName, 'readwrite');
        const store = transaction.objectStore(storeName);
        const request = store.put(item);
        request.onerror = () => reject(request.error ?? new Error('Failed to save item'));
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error ?? new Error('Failed to commit save transaction'));
        transaction.onabort = () => reject(transaction.error ?? new Error('Save transaction aborted'));
      });
    } finally {
      if (autoClose) {
        db.close();
      }
    }
  });
}

/**
 * Load an entity by id from an object store.
 * Returns null if the entity does not exist.
 */
export async function loadItem<T extends StoredEntity>(
  storeName: string,
  id: string,
  database?: IDBDatabase,
): Promise<T | null> {
  const { db, autoClose } = await acquireDb(database);
  try {
    return await new Promise<T | null>((resolve, reject) => {
      const transaction = db.transaction(storeName, 'readonly');
      const store = transaction.objectStore(storeName);
      const request = store.get(id);
      request.onsuccess = () => {
        const result = request.result as T | undefined;
        resolve(result ?? null);
      };
      request.onerror = () => reject(request.error ?? new Error('Failed to load item'));
    });
  } finally {
    if (autoClose) {
      db.close();
    }
  }
}

/**
 * Delete an entity by id from an object store.
 */
export async function deleteItem(
  storeName: string,
  id: string,
  database?: IDBDatabase,
): Promise<void> {
  const targetDbName = database?.name || DB_NAME;
  return enqueueDbWrite(targetDbName, async () => {
    const { db, autoClose } = await acquireDb(database);
    try {
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction(storeName, 'readwrite');
        const store = transaction.objectStore(storeName);
        const request = store.delete(id);
        request.onerror = () => reject(request.error ?? new Error('Failed to delete item'));
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error ?? new Error('Failed to commit delete transaction'));
        transaction.onabort = () => reject(transaction.error ?? new Error('Delete transaction aborted'));
      });
    } finally {
      if (autoClose) {
        db.close();
      }
    }
  });
}

/**
 * List all entities in an object store.
 */
export async function listItems<T extends StoredEntity>(
  storeName: string,
  database?: IDBDatabase,
): Promise<T[]> {
  const { db, autoClose } = await acquireDb(database);
  try {
    return await new Promise<T[]>((resolve, reject) => {
      const transaction = db.transaction(storeName, 'readonly');
      const store = transaction.objectStore(storeName);
      const request = store.getAll();
      request.onsuccess = () => {
        const result = (request.result as T[] | undefined) ?? [];
        resolve(result);
      };
      request.onerror = () => reject(request.error ?? new Error('Failed to list items'));
    });
  } finally {
    if (autoClose) {
      db.close();
    }
  }
}

/**
 * Clear all items in an object store.
 */
export async function clearStore(
  storeName: string,
  database?: IDBDatabase,
): Promise<void> {
  const targetDbName = database?.name || DB_NAME;
  return enqueueDbWrite(targetDbName, async () => {
    const { db, autoClose } = await acquireDb(database);
    try {
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction(storeName, 'readwrite');
        const store = transaction.objectStore(storeName);
        const request = store.clear();
        request.onerror = () => reject(request.error ?? new Error('Failed to clear store'));
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error ?? new Error('Failed to commit clear transaction'));
        transaction.onabort = () => reject(transaction.error ?? new Error('Clear transaction aborted'));
      });
    } finally {
      if (autoClose) {
        db.close();
      }
    }
  });
}

/**
 * Delete the entire database.
 */
export async function deleteDatabase(dbName = DB_NAME): Promise<void> {
  const idb = getIndexedDbFactory();
  await new Promise<void>((resolve, reject) => {
    const request = idb.deleteDatabase(dbName);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error('Failed to delete database'));
    request.onblocked = () => resolve();
  });
}
