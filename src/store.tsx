import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AppData } from './types';
import { DataError, emptyData, hasContent, normalizeData, parseBackup } from './lib/data';
import * as store from './lib/storage';
import type { Meta } from './lib/storage';

type Handle = Awaited<ReturnType<typeof store.getStoredHandle>>;

export type BackupState =
  | { kind: 'file'; fileName: string; lastSave?: number; error?: string }
  | { kind: 'needs-permission'; fileName: string }
  | { kind: 'none'; supported: boolean; lastExport?: number; dirtySince?: number };

interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'error';
}

interface Ctx {
  phase: 'loading' | 'welcome' | 'ready';
  data: AppData;
  update: (fn: (d: AppData) => AppData) => void;
  backup: BackupState;
  newerFile: AppData | null;
  persisted: boolean | undefined;
  toasts: Toast[];
  toast: (text: string, tone?: Toast['tone']) => void;
  startFresh: () => Promise<void>;
  restoreFromFile: () => Promise<void>;
  linkNewFile: () => Promise<void>;
  reconnectFile: () => Promise<void>;
  unlinkFile: () => Promise<void>;
  exportNow: () => void;
  importBackup: () => Promise<void>;
  loadNewerFile: () => void;
  dismissNewerFile: () => void;
}

const StoreContext = createContext<Ctx | null>(null);

export function useStore(): Ctx {
  const c = useContext(StoreContext);
  if (!c) throw new Error('useStore outside StoreProvider');
  return c;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Ctx['phase']>('loading');
  const [data, setData] = useState<AppData>(emptyData);
  const [meta, setMetaState] = useState<Meta>({});
  const [handleState, setHandleState] = useState<{ handle?: Handle; permitted: boolean }>({ permitted: false });
  const [fileError, setFileError] = useState<string | undefined>();
  const [newerFile, setNewerFile] = useState<AppData | null>(null);
  const [persisted, setPersisted] = useState<boolean | undefined>();
  const [toasts, setToasts] = useState<Toast[]>([]);

  const dirty = useRef(false);
  const writeChain = useRef<Promise<void>>(Promise.resolve());
  const metaRef = useRef(meta);
  metaRef.current = meta;
  const handleRef = useRef(handleState);
  handleRef.current = handleState;

  const toast = useCallback((text: string, tone: Toast['tone'] = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'error' ? 7000 : 3500);
  }, []);

  const setMeta = useCallback((patch: Partial<Meta>) => {
    const next = { ...metaRef.current, ...patch };
    metaRef.current = next;
    setMetaState(next);
    void store.saveMeta(next);
  }, []);

  // ----- Load -----
  useEffect(() => {
    (async () => {
      const [local, m, handle] = await Promise.all([store.loadLocal(), store.loadMeta(), store.getStoredHandle()]);
      setMetaState(m);
      metaRef.current = m;
      setPersisted(await store.isPersisted());
      let permitted = false;
      if (handle) {
        permitted = await store.permission(handle, false).catch(() => false);
        setHandleState({ handle, permitted });
      }
      if (local) {
        let loaded: AppData;
        try {
          loaded = normalizeData(local);
        } catch {
          loaded = emptyData();
        }
        setData(loaded);
        setPhase('ready');
        if (handle && permitted) {
          try {
            const fromFile = await store.readFile(handle);
            if (fromFile.updatedAt > loaded.updatedAt + 1000) setNewerFile(fromFile);
          } catch {
            /* the file may have been moved; the next save reports it */
          }
        }
      } else {
        setPhase('welcome');
      }
    })();
  }, []);

  // ----- Save after every change -----
  const flush = useCallback((d: AppData) => {
    writeChain.current = writeChain.current.then(async () => {
      await store.saveLocal(d);
      const { handle, permitted } = handleRef.current;
      if (handle && permitted) {
        try {
          await store.writeFile(handle, d);
          setFileError(undefined);
          setMeta({ lastFileSave: Date.now(), fileName: handle.name, dirtySince: undefined });
        } catch (e) {
          setFileError((e as Error).message || 'Could not write the backup file.');
          if (!metaRef.current.dirtySince) setMeta({ dirtySince: Date.now() });
        }
      } else if (!metaRef.current.dirtySince) {
        setMeta({ dirtySince: Date.now() });
      }
    });
    return writeChain.current;
  }, [setMeta]);

  useEffect(() => {
    if (phase !== 'ready' || !dirty.current) return;
    const t = setTimeout(() => {
      dirty.current = false;
      void flush(data);
    }, 500);
    return () => clearTimeout(t);
  }, [data, phase, flush]);

  useEffect(() => {
    const onHide = () => {
      if (dirty.current) {
        dirty.current = false;
        void flush(data);
      }
    };
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [data, flush]);

  const update = useCallback((fn: (d: AppData) => AppData) => {
    setData((d) => {
      dirty.current = true;
      return { ...fn(d), updatedAt: Date.now() };
    });
  }, []);

  const replaceAll = useCallback(
    async (d: AppData) => {
      setData(d);
      setPhase('ready');
      await flush(d);
      setPersisted(await store.requestPersistence());
    },
    [flush],
  );

  // ----- Actions -----
  const linkNewFile = useCallback(async () => {
    try {
      const handle = await store.chooseNewFile();
      if (!handle) return;
      handleRef.current = { handle, permitted: true };
      setHandleState(handleRef.current);
      await flush(data);
      toast(`Saving to ${handle.name} from now on.`);
    } catch (e) {
      toast(`Could not use that file: ${(e as Error).message}`, 'error');
    }
  }, [data, flush, toast]);

  const restoreFromFile = useCallback(async () => {
    try {
      if (store.fileApiSupported()) {
        const res = await store.chooseExistingFile();
        if (!res) return;
        handleRef.current = { handle: res.handle, permitted: true };
        setHandleState(handleRef.current);
        await replaceAll(res.data);
        toast(`Restored from ${res.handle.name}. Changes keep saving to it.`);
      } else {
        const text = await store.pickFileText();
        if (!text) return;
        await replaceAll(parseBackup(text));
        toast('Backup restored.');
      }
    } catch (e) {
      toast(e instanceof DataError ? e.message : `Could not read that file: ${(e as Error).message}`, 'error');
    }
  }, [replaceAll, toast]);

  const startFresh = useCallback(async () => {
    await replaceAll(emptyData());
  }, [replaceAll]);

  const reconnectFile = useCallback(async () => {
    const { handle } = handleRef.current;
    if (!handle) return;
    try {
      const ok = await store.permission(handle, true);
      handleRef.current = { handle, permitted: ok };
      setHandleState(handleRef.current);
      if (!ok) return toast('Permission was not given, so changes stay in this browser only.', 'error');
      const fromFile = await store.readFile(handle).catch(() => null);
      if (fromFile && fromFile.updatedAt > data.updatedAt + 1000) setNewerFile(fromFile);
      else await flush(data);
      toast(`Reconnected to ${handle.name}.`);
    } catch (e) {
      toast(`Could not reconnect: ${(e as Error).message}`, 'error');
    }
  }, [data, flush, toast]);

  const unlinkFile = useCallback(async () => {
    await store.forgetHandle();
    handleRef.current = { permitted: false };
    setHandleState(handleRef.current);
    setMeta({ fileName: undefined, lastFileSave: undefined, dirtySince: Date.now() });
    toast('Backup file disconnected. The file itself was not deleted.');
  }, [setMeta, toast]);

  const exportNow = useCallback(() => {
    store.downloadBackup(data);
    const linked = handleRef.current.handle && handleRef.current.permitted;
    setMeta({ lastExport: Date.now(), ...(linked ? {} : { dirtySince: undefined }) });
  }, [data, setMeta]);

  const importBackup = useCallback(async () => {
    try {
      const text = await store.pickFileText();
      if (!text) return;
      const incoming = parseBackup(text);
      if (
        hasContent(data) &&
        !window.confirm(
          `Replace everything here with this backup?\n\nIt has ${incoming.sessions.length} sessions and ${incoming.applications.length} applications. What is here now will be overwritten.`,
        )
      )
        return;
      dirty.current = false;
      await replaceAll({ ...incoming, updatedAt: Date.now() });
      toast('Backup imported.');
    } catch (e) {
      toast(e instanceof DataError ? e.message : `Could not import: ${(e as Error).message}`, 'error');
    }
  }, [data, replaceAll, toast]);

  const loadNewerFile = useCallback(() => {
    if (!newerFile) return;
    setNewerFile(null);
    void replaceAll(newerFile);
    toast('Loaded the newer data from the backup file.');
  }, [newerFile, replaceAll, toast]);

  const dismissNewerFile = useCallback(() => {
    setNewerFile(null);
    dirty.current = true;
    setData((d) => ({ ...d, updatedAt: Date.now() }));
  }, []);

  const backup: BackupState = useMemo(() => {
    const { handle, permitted } = handleState;
    if (handle && permitted) return { kind: 'file', fileName: handle.name, lastSave: meta.lastFileSave, error: fileError };
    if (handle) return { kind: 'needs-permission', fileName: handle.name };
    return { kind: 'none', supported: store.fileApiSupported(), lastExport: meta.lastExport, dirtySince: meta.dirtySince };
  }, [handleState, meta, fileError]);

  const value: Ctx = {
    phase,
    data,
    update,
    backup,
    newerFile,
    persisted,
    toasts,
    toast,
    startFresh,
    restoreFromFile,
    linkNewFile,
    reconnectFile,
    unlinkFile,
    exportNow,
    importBackup,
    loadNewerFile,
    dismissNewerFile,
  };
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}
