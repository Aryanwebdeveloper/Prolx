import "server-only";

export type HealthCheckResult = {
  ok: boolean;
  timestamp: string;
  runtime: {
    nodeVersion: string;
    uptimeSeconds: number;
    memoryRssMb: number;
    heapUsedMb: number;
  };
  supabase: {
    configured: boolean;
    reachable: boolean;
    status: number | null;
    latencyMs: number | null;
    error: string | null;
  };
  siteUrl: string;
};

export async function runProductionHealthCheck(): Promise<HealthCheckResult> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://prolx.cloud";
  const mem = process.memoryUsage();

  let reachable = false;
  let status: number | null = null;
  let latencyMs: number | null = null;
  let error: string | null = null;

  if (supabaseUrl && anonKey) {
    const start = Date.now();
    try {
      const response = await fetch(`${supabaseUrl}/rest/v1/site_settings?select=key&limit=1`, {
        method: "GET",
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      });
      latencyMs = Date.now() - start;
      status = response.status;
      reachable = response.ok;
      if (!response.ok) {
        error = `HTTP ${response.status}`;
      }
    } catch (err: any) {
      latencyMs = Date.now() - start;
      error = err?.name === "TimeoutError" ? "Supabase connectivity timeout (5s)" : String(err?.message || err);
    }
  } else {
    error = "Supabase environment variables not configured";
  }

  return {
    ok: reachable,
    timestamp: new Date().toISOString(),
    runtime: {
      nodeVersion: process.version,
      uptimeSeconds: Math.round(process.uptime()),
      memoryRssMb: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
      heapUsedMb: Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10,
    },
    supabase: {
      configured: Boolean(supabaseUrl && anonKey),
      reachable,
      status,
      latencyMs,
      error,
    },
    siteUrl,
  };
}
