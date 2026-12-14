import { safeHttpsUrl } from "./calibrationReferences";

const DATABASE = "winc-material-calibration";
const DATABASE_VERSION = 1;
const STORE = "references";

export interface SavedCalibrationReference {
  schemaVersion: 1;
  id: string;
  finishId: string;
  label: string;
  kind: "local" | "online";
  /** Present only for a local upload; the Blob never leaves this browser. */
  imageBlob?: Blob;
  /** Present only for a remote image; its provider continues hosting the bytes. */
  imageUrl?: string;
  sourceUrl: string;
  savedAt: number;
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("This browser does not support local reference storage."));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: "id" });
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error ?? new Error("Could not open local reference storage."));
    request.onblocked = () => reject(new Error("Local reference storage is busy in another tab. Close the other Lab tab and retry."));
  });
}

function validateRecord(value: unknown): SavedCalibrationReference | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<SavedCalibrationReference>;
  if (candidate.schemaVersion !== 1 || typeof candidate.id !== "string" || typeof candidate.finishId !== "string" ||
      typeof candidate.label !== "string" || typeof candidate.sourceUrl !== "string" || !Number.isFinite(candidate.savedAt)) return null;
  if (candidate.kind === "local" && candidate.imageBlob instanceof Blob) {
    return { schemaVersion: 1, id: candidate.id, finishId: candidate.finishId, label: candidate.label,
      kind: "local", imageBlob: candidate.imageBlob, sourceUrl: safeHttpsUrl(candidate.sourceUrl) ?? "", savedAt: candidate.savedAt! };
  }
  const imageUrl = typeof candidate.imageUrl === "string" ? safeHttpsUrl(candidate.imageUrl) : null;
  const sourceUrl = safeHttpsUrl(candidate.sourceUrl);
  if (candidate.kind === "online" && imageUrl && sourceUrl) {
    return { schemaVersion: 1, id: candidate.id, finishId: candidate.finishId, label: candidate.label,
      kind: "online", imageUrl, sourceUrl, savedAt: candidate.savedAt! };
  }
  return null;
}

export async function listSavedCalibrationReferences(): Promise<SavedCalibrationReference[]> {
  const database = await openDatabase();
  try {
    const values = await new Promise<unknown[]>((resolve, reject) => {
      const transaction = database.transaction(STORE, "readonly");
      const request = transaction.objectStore(STORE).getAll();
      request.onsuccess = () => resolve(request.result as unknown[]);
      request.onerror = () => reject(request.error ?? new Error("Could not read local reference storage."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Local reference read was interrupted."));
    });
    return values.map(validateRecord).filter((value): value is SavedCalibrationReference => value !== null)
      .sort((a, b) => b.savedAt - a.savedAt);
  } finally {
    database.close();
  }
}

export async function saveCalibrationReference(reference: SavedCalibrationReference): Promise<void> {
  const validated = validateRecord(reference);
  if (!validated || validated.id !== reference.id) throw new Error("This reference is incomplete or its URLs are not HTTPS.");
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE, "readwrite");
      transaction.objectStore(STORE).put(validated);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not save this reference on this device."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Reference saving was interrupted."));
    });
  } finally {
    database.close();
  }
}

export async function deleteSavedCalibrationReference(id: string): Promise<void> {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE, "readwrite");
      transaction.objectStore(STORE).delete(id);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not remove this saved reference."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Reference removal was interrupted."));
    });
  } finally {
    database.close();
  }
}
