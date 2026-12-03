import { redirect } from "next/navigation";
import { createClient } from "../../../../supabase/server";
import AuthForm from "@/components/auth-form";
import type { Message } from "@/components/form-message";
import { pageMeta } from "@/lib/brand";

export const metadata = {
  ...pageMeta("/sign-up", "Create Account", "Manage access to your PROLX portal."),
  robots: { index: false, follow: false },
};

export default async function Account({ searchParams }: { searchParams: Promise<Message> }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("status")
      .eq("id", user.id)
      .maybeSingle();
    if (profile?.status === "active") {
      redirect("/dashboard");
    }
  }
  return <AuthForm mode="signup" message={await searchParams} />;
}
