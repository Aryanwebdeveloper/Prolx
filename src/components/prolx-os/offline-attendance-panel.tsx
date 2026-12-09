"use client";

import { useEffect, useState } from "react";
import { MapPin, RefreshCw, Wifi, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { mutateWorkspace } from "@/app/dashboard/workspaces/actions";
import {
  distanceMeters,
  enqueueOfflineAttendance,
  listOfflineAttendance,
  removeOfflineAttendance,
  type OfflineAttendanceEvent,
} from "@/lib/prolx-os/offline-attendance";

export type OfficeGeofence = {
  id: string;
  name: string;
  address?: string | null;
  latitude: number | null;
  longitude: number | null;
  entry_radius_m: number;
  exit_radius_m?: number;
  gps_accuracy_m?: number;
  active: boolean;
};

export function OfflineAttendancePanel({
  orgId,
  offices,
}: {
  orgId: string;
  offices: OfficeGeofence[];
}) {
  const [online, setOnline] = useState(true);
  const [queue, setQueue] = useState<OfflineAttendanceEvent[]>([]);
  const [geoStatus, setGeoStatus] = useState<string>("Location not checked yet.");
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function refreshQueue() {
    try {
      const items = await listOfflineAttendance();
      setQueue(items.filter((i) => i.orgId === orgId));
    } catch {
      setQueue([]);
    }
  }

  useEffect(() => {
    setOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    refreshQueue();
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [orgId]);

  function checkGeofence() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoStatus("Browser geolocation is unavailable on this device.");
      return;
    }
    setGeoStatus("Checking GPS coordinates...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        const activeOffices = offices.filter((o) => o.active && o.latitude !== null && o.longitude !== null);
        if (activeOffices.length === 0) {
          setGeoStatus(`GPS acquired (±${Math.round(accuracy)}m). No office geofences configured yet.`);
          return;
        }
        let nearest: { name: string; dist: number; inside: boolean } | null = null;
        for (const office of activeOffices) {
          const dist = distanceMeters(latitude, longitude, Number(office.latitude), Number(office.longitude));
          const inside = dist <= office.entry_radius_m;
          if (!nearest || dist < nearest.dist) {
            nearest = { name: office.name, dist: Math.round(dist), inside };
          }
        }
        if (nearest) {
          setGeoStatus(
            nearest.inside
              ? `Verified inside ${nearest.name} (${nearest.dist}m away, ±${Math.round(accuracy)}m accuracy).`
              : `Outside ${nearest.name} (${nearest.dist}m away, ±${Math.round(accuracy)}m accuracy).`
          );
        }
      },
      (err) => {
        setGeoStatus(`GPS unavailable: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  }

  async function queueOffline(eventType: OfflineAttendanceEvent["eventType"]) {
    setBusy(true);
    setSyncMessage(null);
    try {
      const event: OfflineAttendanceEvent = {
        id: crypto.randomUUID(),
        orgId,
        eventType,
        breakType: eventType === "start_break" ? "personal" : null,
        deviceTimestamp: new Date().toISOString(),
      };
      await enqueueOfflineAttendance(event);
      await refreshQueue();
      setSyncMessage(`Queued ${eventType.replace("_", " ")} offline. Sync when connected.`);
    } catch (e) {
      setSyncMessage(e instanceof Error ? e.message : "Could not queue offline event.");
    } finally {
      setBusy(false);
    }
  }

  async function syncQueue() {
    if (!online || queue.length === 0) return;
    setBusy(true);
    setSyncMessage(null);
    let synced = 0;
    for (const item of queue) {
      const fd = new FormData();
      fd.set("org", item.orgId);
      fd.set("workspace", "staff");
      fd.set("intent", "attendance");
      fd.set("id", item.id);
      fd.set("status", item.eventType);
      if (item.breakType) fd.set("breakType", item.breakType);
      const res = await mutateWorkspace({}, fd);
      if (!res.error) {
        await removeOfflineAttendance(item.id);
        synced++;
      } else {
        setSyncMessage(`Sync stopped: ${res.error}`);
        break;
      }
    }
    await refreshQueue();
    if (synced > 0) {
      setSyncMessage(`Synced ${synced} offline attendance event(s) to server.`);
    }
    setBusy(false);
  }

  return (
    <div className="mt-4 rounded-lg border bg-muted/30 p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 font-medium">
          {online ? (
            <Wifi size={16} className="text-emerald-600" aria-hidden="true" />
          ) : (
            <WifiOff size={16} className="text-amber-600" aria-hidden="true" />
          )}
          <span>{online ? "Online · Server-authoritative mode" : "Offline · Local IndexedDB queue active"}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={checkGeofence}>
            <MapPin size={14} className="mr-1.5" aria-hidden="true" />
            Verify GPS location
          </Button>
          {!online && (
            <>
              <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => queueOffline("check_in")}>
                Queue Offline Check-in
              </Button>
              <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => queueOffline("check_out")}>
                Queue Offline Check-out
              </Button>
            </>
          )}
          {queue.length > 0 && (
            <Button type="button" size="sm" disabled={!online || busy} onClick={syncQueue}>
              <RefreshCw size={14} className="mr-1.5" aria-hidden="true" />
              Sync {queue.length} queued
            </Button>
          )}
        </div>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{geoStatus}</p>
      {syncMessage && <p className="mt-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">{syncMessage}</p>}
    </div>
  );
}

