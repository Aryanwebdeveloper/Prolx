import { haversineDistanceMeters } from "./geofence";

export type OfflineAttendanceEvent = {
  id: string;
  orgId: string;
  eventType:
    | "check_in"
    | "check_out"
    | "start_break"
    | "end_break"
    | "auto_check_in"
    | "office_exit"
    | "office_reentry"
    | "location_unverified"
    | "location_recovered";
  breakType: "lunch" | "prayer" | "personal" | null;
  deviceTimestamp: string;
  latitude?: number | null;
  longitude?: number | null;
  accuracyMeters?: number | null;
  deviceSessionId?: string | null;
  queueVersion?: number;
  resetGeneration?: number;
  syncStatus?: "pending" | "failed";
  metadata?: Record<string, unknown>;
};

const DB_NAME = "prolx_os_offline";
const STORE_NAME = "attendance_queue";
const DB_VERSION = 1;
const MAX_QUEUE_SIZE = 100;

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
  const existing = await listOfflineAttendance();
  const db = await openQueueDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    if (existing.length >= MAX_QUEUE_SIZE) {
      const oldest = existing[0];
      if(oldest){db.close();reject(new Error("Attendance queue full. Sync pending events."));return;}
    }
    store.put({
      ...event,
      queueVersion: event.queueVersion ?? 3,
      syncStatus: event.syncStatus ?? "pending",
    });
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

export async function flushOfflineAttendanceQueue(
  orgId: string,
  currentResetGeneration?: number
): Promise<{ synced: number; failed: number; lastError: string | null }> {
  const items = (await listOfflineAttendance()).filter((i) => i.orgId === orgId);
  if (items.length === 0) return { synced: 0, failed: 0, lastError: null };

  const validItems: OfflineAttendanceEvent[] = [];
  for (const item of items) {
    if (
      currentResetGeneration !== undefined &&
      item.resetGeneration !== undefined &&
      item.resetGeneration < currentResetGeneration
    ) {
      await removeOfflineAttendance(item.id);
    } else {
      validItems.push(item);
    }
  }

  if (validItems.length === 0) return { synced: 0, failed: 0, lastError: null };

  const batch = validItems.slice(0, 25);
  const res = await fetch("/api/attendance/event", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      events: batch.map((item) => ({
        orgId: item.orgId,
        eventId: item.id,
        eventType: item.eventType,
        breakType: item.breakType ?? null,
        lat: item.latitude ?? null,
        lng: item.longitude ?? null,
        accuracy: item.accuracyMeters ?? null,
        deviceSessionId: item.deviceSessionId ?? null,
        occurredAt: item.deviceTimestamp,
        source: "offline_sync",
        metadata: item.metadata ?? {},
      })),
    }),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    return { synced: 0, failed: batch.length, lastError: errBody.error ?? "Sync failed" };
  }

  const body = (await res.json()) as {
    results?: Array<{ eventId: string; ok: boolean; error?: string }>;
  };

  let synced = 0;
  let failed = 0;
  let lastError: string | null = null;

  for (const r of body.results ?? []) {
    if (r.ok) {
      await removeOfflineAttendance(r.eventId);
      synced++;
    } else {
      failed++;
      lastError = r.error ?? "Event rejected";
    }
  }

  return { synced, failed, lastError };
}

/**
 * Haversine distance in metres between two WGS-84 coordinates.
 */
export function distanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  return haversineDistanceMeters(lat1, lon1, lat2, lon2);
}
