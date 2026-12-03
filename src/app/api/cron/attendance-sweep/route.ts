import { runScheduledJob } from "@/lib/prolx-os/run-job";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return runScheduledJob(request, "attendance-sweep");
}
