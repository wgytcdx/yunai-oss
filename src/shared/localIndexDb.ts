import type { NavigationSearchResult } from "./types";

const DB_NAME = "yunai-local-index";
const STORE_NAME = "results";
const DB_VERSION = 1;

export async function replaceLocalIndex(results: NavigationSearchResult[]): Promise<void> {
  const db = await openDb();
  await runTransaction(db, "readwrite", (store) => {
    store.clear();
    for (const result of results) {
      store.put(result);
    }
  });
}

export async function readLocalIndex(): Promise<NavigationSearchResult[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
    request.onsuccess = () => resolve(request.result as NavigationSearchResult[]);
    request.onerror = () => reject(request.error ?? new Error("读取本地索引失败。"));
  });
}

export async function clearLocalIndexDb(): Promise<void> {
  const db = await openDb();
  await runTransaction(db, "readwrite", (store) => store.clear());
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error("打开本地索引失败。"));
    };
  });
  return dbPromise;
}

function runTransaction(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, mode);
    operation(transaction.objectStore(STORE_NAME));
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("写入本地索引失败。"));
    transaction.onabort = () => reject(transaction.error ?? new Error("写入本地索引已取消。"));
  });
}
