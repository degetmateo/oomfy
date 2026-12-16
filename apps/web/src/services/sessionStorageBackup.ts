const AUTH_DB_NAME = 'oomfy_auth_meta';
const AUTH_STORE_NAME = 'session';
const REFRESH_KEY = 'refresh_token';

let memoryBackupToken: string | null = null;
let authDbPromise: Promise<IDBDatabase | null> | null = null;
let persistRequested = false;

function openAuthDb(): Promise<IDBDatabase | null> {
  if (authDbPromise) return authDbPromise;
  authDbPromise = new Promise((resolve) => {
    try {
      const idb = typeof window !== 'undefined' ? window.indexedDB : globalThis.indexedDB;
      if (!idb) { resolve(null); return; }
      const req = idb.open(AUTH_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(AUTH_STORE_NAME)) db.createObjectStore(AUTH_STORE_NAME);
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => { db.close(); authDbPromise = null; };
        resolve(db);
      };
      req.onerror = () => { authDbPromise = null; resolve(null); };
      req.onblocked = () => resolve(null);
    } catch {
      authDbPromise = null;
      resolve(null);
    }
  });
  return authDbPromise;
}

export async function readBackupRefreshToken(): Promise<string | null> {
  const db = await openAuthDb();
  if (!db) return memoryBackupToken;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(AUTH_STORE_NAME, 'readonly');
      const req = tx.objectStore(AUTH_STORE_NAME).get(REFRESH_KEY);
      req.onsuccess = () => resolve(typeof req.result === 'string' && req.result ? req.result : memoryBackupToken);
      req.onerror = () => resolve(memoryBackupToken);
    } catch {
      resolve(memoryBackupToken);
    }
  });
}

export async function writeBackupRefreshToken(token: string): Promise<void> {
  if (!token) return;
  memoryBackupToken = token;
  const db = await openAuthDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(AUTH_STORE_NAME, 'readwrite');
      tx.objectStore(AUTH_STORE_NAME).put(token, REFRESH_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearBackupRefreshToken(): Promise<void> {
  memoryBackupToken = null;
  const db = await openAuthDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(AUTH_STORE_NAME, 'readwrite');
      tx.objectStore(AUTH_STORE_NAME).delete(REFRESH_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function requestPersistentStorageOnce(): void {
  if (persistRequested || typeof navigator === 'undefined') return;
  persistRequested = true;
  try {
    const persistFn = navigator.storage?.persist;
    if (typeof persistFn === 'function') {
      void persistFn.call(navigator.storage).catch(() => {});
    }
  } catch {}
}
