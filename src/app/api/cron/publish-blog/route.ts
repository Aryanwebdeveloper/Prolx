import { revalidatePath } from "next/cache";
import { runScheduledJob } from "@/lib/prolx-os/run-job";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const result = await runScheduledJob(request, "publish-blog");
  if (result.ok && (await result.clone().json()).processed > 0) {
    revalidatePath("/");
    revalidatePath("/blog");
    revalidatePath("/blog/[slug]", "page");
    revalidatePath("/sitemap.xml");
  }
  return result;
}
