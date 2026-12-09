import { NextResponse } from "next/server";
import { runProductionHealthCheck } from "@/lib/prolx-os/network-diagnostics";

export const dynamic = "force-dynamic";

export async function GET() {
  const report = await runProductionHealthCheck();
  return NextResponse.json(report, {
    status: report.ok ? 200 : 503,
    headers: {
      "Cache-Control": "no-store, max-age=0",
    },
  });
}
