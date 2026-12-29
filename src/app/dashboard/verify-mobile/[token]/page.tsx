"use client";

import { use, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2, MapPin, ShieldCheck, Smartphone, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function VerifyMobilePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    ok: boolean;
    message: string;
    details?: string;
  } | null>(null);

  async function runMobileVerify() {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setResult({ ok: false, message: "Geolocation is not supported on this device." });
      return;
    }

    setBusy(true);
    setResult(null);

    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 15_000,
          maximumAge: 0,
        });
      });

      const res = await fetch("/api/attendance/mobile-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "submit",
          token: decodeURIComponent(token),
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy, observedAt:new Date(pos.timestamp).toISOString(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setResult({
          ok: false,
          message: json.error || "Mobile verification failed.",
          details:
            json.distanceM != null
              ? `Observed ${json.distanceM}m from office (±${json.accuracyM}m accuracy).`
              : undefined,
        });
      } else {
        setResult({
          ok: true,
          message: `Verified inside ${json.officeName}!`,
          details: `${json.distanceM}m from office (±${json.accuracyM}m GPS). Your laptop session is now synchronized for ${json.freshnessMinutes} minutes.`,
        });
      }
    } catch (err: any) {
      setResult({
        ok: false,
        message:
          err?.code === 1
            ? "Location permission denied. Enable GPS permission for this browser and try again."
            : err?.message || "Unable to acquire mobile GPS fix.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-[80dvh] max-w-md flex-col items-center justify-center p-6">
      <div className="w-full rounded-2xl border bg-card p-6 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#008C83]/15 text-[#008C83]">
            <Smartphone className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-foreground">Mobile Office Verification</h1>
            <p className="text-xs text-muted-foreground">
              Single-use GPS confirmation bound to your signed-in Prolx account
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-xl border bg-muted/30 p-3.5 text-xs text-muted-foreground space-y-1.5">
          <p className="flex items-center gap-1.5 font-medium text-foreground">
            <ShieldCheck className="h-4 w-4 text-[#008C83]" />
            Security Guarantees
          </p>
          <p>• Validates your live mobile GPS server-side against official office coordinates.</p>
          <p>• Must be opened with the same authenticated Prolx employee account.</p>
          <p>• Synchronizes directly to your laptop without creating duplicate shifts.</p>
        </div>

        {result && (
          <div
            className={`mt-4 rounded-xl border p-3.5 text-xs ${
              result.ok
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-red-200 bg-red-50 text-red-900"
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              {result.ok ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <XCircle className="h-4 w-4 text-red-600" />}
              <span>{result.message}</span>
            </div>
            {result.details && <p className="mt-1 opacity-90">{result.details}</p>}
          </div>
        )}

        <div className="mt-5 flex flex-col gap-2">
          <Button
            type="button"
            onClick={runMobileVerify}
            disabled={busy || result?.ok === true}
            className="w-full bg-[#008C83] text-white hover:bg-[#00736B]"
          >
            {busy ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Acquiring High-Accuracy Mobile GPS…
              </>
            ) : result?.ok ? (
              <>
                <CheckCircle2 className="mr-2 h-4 w-4" />
                Verification Complete
              </>
            ) : (
              <>
                <MapPin className="mr-2 h-4 w-4" />
                Verify My Office Presence Now
              </>
            )}
          </Button>
          <Button asChild variant="outline" className="w-full">
            <Link href="/dashboard">Return to Dashboard</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
