// Local store for captured JPEG frames, until a real backend takes the uploads. Uses IndexedDB
// directly (no dependency) and falls back to memory when IndexedDB is missing or fails to open,
// for example in jsdom or in some private-browsing modes.

export interface StoredFrame {
  room: string;
  blob: Blob;
}

interface Row {
  key: string;
  inspectionId: string;
  room: string;
  index: number;
  /** Order in which rooms were first saved, so listings keep walkthrough order. */
  order: number;
  blob: Blob;
}

const DB_NAME = 'baseline-frames';
const STORE = 'frames';

const memory = new Map<string, Row>();
let dbPromise: Promise<IDBDatabase | null> | null = null;
let orderCounter = 0;

const keyOf = (inspectionId: string, room: string, index: number) => `${inspectionId}\u0000${room}\u0000${index}`;

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const store = req.result.createObjectStore(STORE, { keyPath: 'key' });
        store.createIndex('inspectionId', 'inspectionId');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error('IndexedDB request failed'));
  });
}

async function rowsFor(inspectionId: string): Promise<Row[]> {
  const db = await openDb();
  if (!db) return [...memory.values()].filter((r) => r.inspectionId === inspectionId);
  const tx = db.transaction(STORE, 'readonly');
  return request<Row[]>(tx.objectStore(STORE).index('inspectionId').getAll(inspectionId));
}

/** Replace every frame of one room with `blobs`, in order. */
export async function saveRoom(inspectionId: string, room: string, blobs: readonly Blob[]): Promise<void> {
  const existing = (await rowsFor(inspectionId)).filter((r) => r.room === room);
  const order = existing[0]?.order ?? orderCounter++;
  const rows: Row[] = blobs.map((blob, index) => ({
    key: keyOf(inspectionId, room, index), inspectionId, room, index, order, blob,
  }));
  const db = await openDb();
  if (!db) {
    for (const r of existing) memory.delete(r.key);
    for (const r of rows) memory.set(r.key, r);
    return;
  }
  const tx = db.transaction(STORE, 'readwrite');
  const store = tx.objectStore(STORE);
  for (const r of existing) store.delete(r.key);
  for (const r of rows) store.put(r);
  await done(tx);
}

/** Save one frame at a position. Overwrites a frame saved at the same inspection, room and index. */
export async function saveFrame(inspectionId: string, room: string, index: number, blob: Blob): Promise<void> {
  const existing = (await rowsFor(inspectionId)).find((r) => r.room === room);
  const row: Row = {
    key: keyOf(inspectionId, room, index), inspectionId, room, index, order: existing?.order ?? orderCounter++, blob,
  };
  const db = await openDb();
  if (!db) {
    memory.set(row.key, row);
    return;
  }
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).put(row);
  await done(tx);
}

/** All frames of an inspection, grouped by room in walkthrough order, then by index. */
export async function listFrames(inspectionId: string): Promise<StoredFrame[]> {
  const rows = await rowsFor(inspectionId);
  rows.sort((a, b) => a.order - b.order || a.index - b.index);
  return rows.map((r) => ({ room: r.room, blob: r.blob }));
}

export async function clear(inspectionId: string): Promise<void> {
  const rows = await rowsFor(inspectionId);
  const db = await openDb();
  if (!db) {
    for (const r of rows) memory.delete(r.key);
    return;
  }
  const tx = db.transaction(STORE, 'readwrite');
  for (const r of rows) tx.objectStore(STORE).delete(r.key);
  await done(tx);
}

/** Group a frame list by room, keeping first-seen room order. */
export function groupByRoom(frames: readonly StoredFrame[]): Map<string, Blob[]> {
  const out = new Map<string, Blob[]>();
  for (const f of frames) {
    const list = out.get(f.room);
    if (list) list.push(f.blob);
    else out.set(f.room, [f.blob]);
  }
  return out;
}
