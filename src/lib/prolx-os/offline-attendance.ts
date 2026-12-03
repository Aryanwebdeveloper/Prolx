export type OfflineAttendanceEvent = {
  id: string;
  orgId: string;
  eventType: "check_in" | "check_out" | "start_break" | "end_break";
  breakType: "lunch" | "prayer" | "personal" | null;
  deviceTimestamp: string;
  latitude?: number | null;
  longitude?: number | null;
  accuracyMeters?: number | null;
};

const DB_NAME = "prolx_os_offline";
const STORE_NAME = "attendance_queue";
const DB_VERSION = 1;

function openQueueDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is unavailable in this environment."));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open offline queue."));
  });
}

export async function enqueueOfflineAttendance(event: OfflineAttendanceEvent): Promise<void> {
  const db = await openQueueDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(event);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Failed to queue attendance event."));
  });
  db.close();
}

export async function listOfflineAttendance(): Promise<OfflineAttendanceEvent[]> {
  if (typeof indexedDB === "undefined") return [];
  const db = await openQueueDb();
  const items = await new Promise<OfflineAttendanceEvent[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve((req.result as OfflineAttendanceEvent[]) ?? []);
    req.onerror = () => reject(req.error ?? new Error("Failed to read offline queue."));
  });
  db.close();
  return items.sort((a, b) => a.deviceTimestamp.localeCompare(b.deviceTimestamp));
}

export async function removeOfflineAttendance(id: string): Promise<void> {
  const db = await openQueueDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Failed to remove synced event."));
  });
  db.close();
}

/**
 * Haversine distance in metres between two WGS-84 coordinates.
 */
export function distanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

