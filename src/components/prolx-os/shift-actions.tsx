"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { haversineDistanceMeters } from "@/lib/prolx-os/geofence";
import { enqueueOfflineAttendance } from "@/lib/prolx-os/offline-attendance";
import { Button } from "@/components/ui/button";
type Shift = {
  actor: string;
  session: string | null;
  started: string;
  shiftDate: string;
  date: string;
  office: string;
  timezone: string;
  pause: { break_type: string } | null;
  required: boolean;
};
const retry =
  "We can’t confirm your location yet. Move near a window and try again.";
function fresh(signal: AbortSignal) {
  return new Promise<GeolocationPosition>((resolve, reject) => {
    if (!window.isSecureContext || !navigator.geolocation)
      return reject(Error("GPS unavailable. Use a secure browser."));
    const fixes: GeolocationPosition[] = [];
    let id: number | undefined,
      done = false;
    const finish = (error?: string) => {
      if (done) return;
      done = true;
      if (id != null) navigator.geolocation.clearWatch(id);
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      const best = fixes.sort(
        (a, b) => a.coords.accuracy - b.coords.accuracy,
      )[0];
      if (error || !best)
        return reject(Error(error || "Location timed out. Retry location."));
      if (
        fixes.some(
          ({ coords: c }) =>
            haversineDistanceMeters(
              c.latitude,
              c.longitude,
              best.coords.latitude,
              best.coords.longitude,
            ) >
            c.accuracy + best.coords.accuracy,
        )
      )
        return reject(Error(retry));
      resolve(best);
    };
    const cancel = () => finish("Cancelled");
    signal.addEventListener("abort", cancel);
    const timer = setTimeout(() => finish(), 9500);
    id = navigator.geolocation.watchPosition(
      (p) => {
        const { latitude: x, longitude: y, accuracy: a } = p.coords;
        if (
          done ||
          !Number.isFinite(p.timestamp) ||
          Date.now() - p.timestamp > 15000 ||
          p.timestamp > Date.now() + 2000 ||
          !(
            Math.abs(x) <= 90 &&
            Math.abs(y) <= 180 &&
            a > 0 &&
            Number.isFinite(a)
          )
        )
          return;
        fixes.push(p);
        if (fixes.length >= 3) finish();
      },
      (e) =>
        finish(
          e.code === 1
            ? "Location permission denied. Allow precise location."
            : e.code === 2
              ? "GPS unavailable."
              : undefined,
        ),
      { maximumAge: 0, timeout: 9000, enableHighAccuracy: true },
    );
  });
}
export function ShiftActions({
  org,
  review,
}: {
  org: string;
  review: (date: string, at: string | null) => void;
}) {
  const router = useRouter(),
    seq = useRef(0),
    pending = useRef<AbortController | null>(null);
  const [shift, set] = useState<Shift | null>(null),
    [busy, lock] = useState(false),
    [message, say] = useState(""),
    [failed, fail] = useState(false);
  const [attempt, remember] = useState<string | null>(null),
    [kind, choose] = useState("lunch");
  const [now, tick] = useState(Date.now);
  const refresh = useCallback(async () => {
    const n = ++seq.current;
    set(null);
    fail(false);
    try {
      const res = await fetch("/api/attendance/event?org=" + org, {
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) throw Error();
      const data = await res.json();
      if (n === seq.current) set(data);
    } catch {
      if (n === seq.current) fail(true);
    }
  }, [org]);
  useEffect(() => {
    const update = (e?: Event) => {
      if (!pending.current) {
        void refresh();
        if (e) router.refresh();
      }
    };
    update();
    const t = setInterval(() => tick(Date.now()), 1000);
    for (const name of ["online", "focus", "pageshow", "storage"])
      window.addEventListener(name, update);
    return () => {
      seq.current++;
      pending.current?.abort();
      clearInterval(t);
      for (const name of ["online", "focus", "pageshow", "storage"])
        window.removeEventListener(name, update);
    };
  }, [refresh]);
  async function act(eventType: string) {
    if (!shift || pending.current) return;
    const c = new AbortController();
    pending.current = c;
    lock(true);
    say("");
    const at = new Date().toISOString();
    remember(at);
    try {
      const fix =
        eventType === "check_in" && shift.required
          ? await fresh(c.signal)
          : null;
      if (c.signal.aborted) return;
      const payload = {
        eventType,
        eventId: crypto.randomUUID(),
        orgId: org,
        metadata: { session: shift.session, actor: shift.actor },
        source: "manual",
        breakType: eventType === "start_break" ? kind : null,
        lat: fix?.coords.latitude,
        lng: fix?.coords.longitude,
        accuracy: fix?.coords.accuracy,
        occurredAt: fix ? new Date(fix.timestamp).toISOString() : at,
      };
      if (!navigator.onLine) {
        await enqueueOfflineAttendance({
          id: payload.eventId,
          orgId: org,
          eventType: eventType as
            | "check_in"
            | "check_out"
            | "start_break"
            | "end_break",
          breakType: payload.breakType as
            | "lunch"
            | "prayer"
            | "personal"
            | null,
          deviceTimestamp: payload.occurredAt,
          latitude: payload.lat,
          longitude: payload.lng,
          accuracyMeters: payload.accuracy,
          metadata: payload.metadata,
        });
        say(
          "Saved offline for validation. Attendance is not confirmed. Expired attempts need HR review.",
        );
        return;
      }
      const send = () =>
        fetch("/api/attendance/event", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: AbortSignal.any([c.signal, AbortSignal.timeout(15000)]),
        });
      let res: Response;
      try {
        res = await send();
      } catch (e) {
        if (c.signal.aborted) throw e;
        const check = await fetch("/api/attendance/event?org=" + org, {
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
        });
        if (!check.ok) throw e;
        const current = await check.json();
        if (
          current.session !== shift.session ||
          current.actor !== shift.actor
        ) {
          router.refresh();
          return;
        }
        res = await send();
      }
      const data = await res.json();
      if (!res.ok) throw Error(data.error || "Request failed.");
      const values =
        data.distance != null
          ? "Office distance " +
            data.distance +
            " m · Accuracy ±" +
            data.accuracy +
            " m. "
          : "";
      say(
        values +
          (data.blocked
            ? data.classification === "no_locations"
              ? "Office location needs setup. Contact HR."
              : data.classification === "strong_outside"
                ? "Outside the assigned office."
                : data.classification === "low_accuracy"
                  ? "Approximate location. " + retry
                  : retry
            : ""),
      );
      if (!data.blocked) {
        router.refresh();
        try {
          localStorage.setItem("shift-update", payload.eventId);
        } catch {}
      }
    } catch (e) {
      if (!c.signal.aborted)
        say(
          e instanceof Error && e.name === "Error"
            ? e.message
            : "Network interrupted. Checking status before retry.",
        );
    } finally {
      if (!c.signal.aborted) {
        await refresh();
        lock(false);
      }
      pending.current = null;
    }
  }
  const elapsed = shift?.started
    ? Math.max(0, Math.floor((now - Date.parse(shift.started)) / 60000))
    : 0;
  return (
    <div className="space-y-3 max-w-md">
      <div role="status">
        {shift ? (
          shift.session ? (
            <p>
              Checked in at{" "}
              {new Date(shift.started).toLocaleTimeString("en-US", {
                hour: "numeric",
                minute: "2-digit",
                timeZone: shift.timezone,
              })}{" "}
              · {shift.shiftDate} · {Math.floor(elapsed / 60)}h {elapsed % 60}m
              · {shift.office || "Remote"} {shift.pause && " · On break"}
            </p>
          ) : (
            <p>
              {shift.office ||
                (shift.required
                  ? "Office location needs setup · Contact HR"
                  : "Ready to check in")}
            </p>
          )
        ) : failed ? (
          "Status unavailable. Contact HR."
        ) : (
          "Checking attendance status…"
        )}
      </div>
      {message && <p role="alert">{message}</p>}
      <fieldset disabled={busy} className="flex flex-wrap gap-2">
        {shift &&
          (shift.session ? (
            <>
              <Button onClick={() => act("check_out")}>Check out</Button>
              {!shift.pause && (
                <select
                  aria-label="Break type"
                  value={kind}
                  onChange={(e) => choose(e.target.value)}
                >
                  {["lunch", "prayer", "personal"].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              )}
              <Button
                variant="outline"
                onClick={() => act(shift.pause ? "end_break" : "start_break")}
              >
                {shift.pause ? "End break" : "Start break"}
              </Button>
            </>
          ) : (
            <Button onClick={() => act("check_in")}>
              {busy ? "Checking…" : message ? "Retry location" : "Check in"}
            </Button>
          ))}
        <Button variant="outline" onClick={() => void refresh()}>
          Refresh status
        </Button>
        <Button
          variant="outline"
          onClick={() =>
            review(
              shift?.shiftDate ||
                shift?.date ||
                new Date().toLocaleDateString("en-CA", {
                  timeZone: "Asia/Karachi",
                }),
              shift?.started || attempt,
            )
          }
        >
          {message ? "Request review" : "Report a problem"}
        </Button>
      </fieldset>
    </div>
  );
}
