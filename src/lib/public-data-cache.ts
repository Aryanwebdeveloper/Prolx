import "server-only";
import { unstable_cache } from "next/cache";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
function createPublicAnonClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  return createSupabaseClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export const getCachedPublicTestimonials = unstable_cache(
  async () => {
    const db = createPublicAnonClient();
    if (!db) return [];
    const { data } = await db
      .from("testimonials")
      .select(
        "id,quote,client_name,company,role,rating,is_visible,display_order,created_at",
      )
      .eq("is_visible", true)
      .order("display_order", { ascending: true })
      .order("created_at", { ascending: false })
      .limit(15);
    return data ?? [];
  },
  ["prolx-public-testimonials-v1"],
  { revalidate: 60 },
);

export const getCachedPublicSiteSettings = unstable_cache(
  async () => {
    const db = createPublicAnonClient();
    if (!db) return {} as Record<string, any>;
    const { data } = await db.from("site_settings").select("key,value");
    if (!data) return {} as Record<string, any>;
    return data.reduce((acc: Record<string, any>, item: any) => {
      acc[item.key] = item.value;
      return acc;
    }, {});
  },
  ["prolx-public-site-settings-v1"],
  { revalidate: 60 },
);
