/**
 * Two places hold your data:
 *  1. IndexedDB in this browser — always, so the app opens instantly.
 *  2. A JSON file you pick on your computer (Chrome, Edge, Opera) — written after every change.
 *     Clearing browser data cannot touch it, and it can restore everything.
 * Browsers without the file API fall back to manual export and import.
 */
import type { AppData } from '../types';
import { parseBackup, serialize } from './data';

const DB_NAME = 'tally';
const STORE = 'kv';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

let dbPromise: Promise<IDBDatabase> | null = null;
const db = () => (dbPromise ??= openDB());

export async function kvGet<T>(key: string): Promise<T | undefined> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const req = d.transaction(STORE, 'readonly').objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function kvDelete(key: string): Promise<void> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export interface Meta {
  lastFileSave?: number;
  fileName?: string;
  lastExport?: number;
  /** When data last changed that is not in any backup yet. */
  dirtySince?: number;
}

export const loadLocal = () => kvGet<AppData>('data');
export const saveLocal = (d: AppData) => kvSet('data', d);
export const loadMeta = async () => (await kvGet<Meta>('meta')) ?? {};
export const saveMeta = (m: Meta) => kvSet('meta', m);

// ---------- Backup file (File System Access API) ----------

type Handle = FileSystemFileHandle & {
  queryPermission?: (o: { mode: 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (o: { mode: 'readwrite' }) => Promise<PermissionState>;
};

export const fileApiSupported = () => typeof window !== 'undefined' && 'showSaveFilePicker' in window;

const pickerTypes = [{ description: 'Tally data', accept: { 'application/json': ['.json'] } }];

export async function getStoredHandle(): Promise<Handle | undefined> {
  return kvGet<Handle>('fileHandle');
}

export async function forgetHandle(): Promise<void> {
  await kvDelete('fileHandle');
}

export async function permission(handle: Handle, ask: boolean): Promise<boolean> {
  const opts = { mode: 'readwrite' as const };
  if (handle.queryPermission && (await handle.queryPermission(opts)) === 'granted') return true;
  if (ask && handle.requestPermission) return (await handle.requestPermission(opts)) === 'granted';
  return false;
}

/** Ask for a new file to save into. Returns undefined if the person cancels. */
export async function chooseNewFile(): Promise<Handle | undefined> {
  try {
    const handle = (await (window as any).showSaveFilePicker({ suggestedName: 'tally-data.json', types: pickerTypes })) as Handle;
    await kvSet('fileHandle', handle);
    return handle;
  } catch (e) {
    if ((e as DOMException)?.name === 'AbortError') return undefined;
    throw e;
  }
}

/** Ask for an existing backup file to load from and keep saving to. */
export async function chooseExistingFile(): Promise<{ handle: Handle; data: AppData } | undefined> {
  try {
    const [handle] = (await (window as any).showOpenFilePicker({ types: pickerTypes, multiple: false })) as Handle[];
    const data = parseBackup(await (await handle.getFile()).text());
    if (!(await permission(handle, true))) return { handle, data };
    await kvSet('fileHandle', handle);
    return { handle, data };
  } catch (e) {
    if ((e as DOMException)?.name === 'AbortError') return undefined;
    throw e;
  }
}

export async function readFile(handle: Handle): Promise<AppData> {
  return parseBackup(await (await handle.getFile()).text());
}

export async function writeFile(handle: Handle, data: AppData): Promise<void> {
  const w = await handle.createWritable();
  await w.write(serialize(data));
  await w.close();
}

// ---------- Manual export / import ----------

export function downloadBackup(data: AppData): void {
  const blob = new Blob([serialize(data)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const d = new Date();
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  a.href = url;
  a.download = `tally-backup-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function pickFileText(): Promise<string | undefined> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async () => resolve(input.files?.[0] ? await input.files[0].text() : undefined);
    input.click();
  });
}

/** Ask the browser not to clear this site's storage on its own when space runs low. */
export async function requestPersistence(): Promise<boolean | undefined> {
  if (!navigator.storage?.persist) return undefined;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}

export async function isPersisted(): Promise<boolean | undefined> {
  return navigator.storage?.persisted ? navigator.storage.persisted() : undefined;
}
