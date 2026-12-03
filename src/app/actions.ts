"use server";

import { encodedRedirect } from "@/utils/utils";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "../../supabase/server";
import { notifyAdminAndCustomer } from "@/lib/email";

export const signUpAction = async (formData: FormData) => {
  const email = formData.get("email")?.toString();
  const password = formData.get("password")?.toString();
  const fullName = formData.get("full_name")?.toString() || '';
  const role = formData.get("role") === "staff" ? "staff" : "client";
  const supabase = await createClient();
  const origin = (await headers()).get("origin");

  if (!email || !password) {
    return encodedRedirect(
      "error",
      "/sign-up",
      "Email and password are required",
    );
  }

  const { data: { user }, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${origin}/auth/callback`,
      data: {
        full_name: fullName,
        email: email,
        role: role,
      }
    },
  });

  if (error) {
    console.error(error.code + " " + error.message);
    return encodedRedirect("error", "/sign-up", error.message);
  }

  if (user) {
    try {
      await notifyAdminAndCustomer({
        eventTitle: "New User Registration (Pending Approval)",
        categoryBadge: "User Registration",
        customerName: fullName || email,
        customerEmail: email,
        referenceId: user.id,
        fields: [
          { label: "Account Role", value: role === "staff" ? "Staff" : "Client" },
          { label: "Portal Status", value: "Pending Admin Approval" },
          { label: "User ID", value: user.id },
        ],
        adminDashboardPath: "/dashboard",
        customerAckSubject: "PROLX Account Created — Pending Approval",
        customerAckIntro: `Hello ${fullName || email}, your PROLX Client Portal account has been created and queued for administrative review.`,
        customerAckNextSteps:
          "Once an administrator approves your account status in the PROLX dashboard, you can sign in at prolx.cloud/sign-in. Need urgent access? Reply to hello@prolx.cloud.",
      });
    } catch (mailErr) {
      console.error("[PROLX Email] signUpAction dispatch failure:", mailErr);
    }
  }

  return encodedRedirect(
    "success",
    "/sign-up",
    "Account created! Your registration is pending admin approval. You'll receive access once approved.",
  );
};

export const signInAction = async (formData: FormData) => {
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;
  const supabase = await createClient();

  const { data: authData, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    return encodedRedirect("error", "/sign-in", error.message);
  }

  // Check profile status
  if (authData.user) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role, status')
      .eq('id', authData.user.id)
      .single();

    if (profile) {
      if (profile.status === 'pending' || profile.status === 'invited') {
        await supabase.auth.signOut();
        return encodedRedirect("error", "/sign-in", "Your account is pending admin approval. Please wait for activation.");
      }
      if (profile.status === 'suspended') {
        await supabase.auth.signOut();
        return encodedRedirect("error", "/sign-in", "Your account has been suspended. Please contact administration.");
      }
      if (profile.status === 'rejected' || profile.status === 'archived') {
        await supabase.auth.signOut();
        return encodedRedirect("error", "/sign-in", "Your account access is inactive. Please contact support.");
      }
    }
  }

  return redirect("/dashboard");
};


export const forgotPasswordAction = async (formData: FormData) => {
  const email = formData.get("email")?.toString();
  const supabase = await createClient();
  const origin = (await headers()).get("origin");

  if (!email) {
    return encodedRedirect("error", "/forgot-password", "Email is required");
  }

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/callback?redirect_to=/dashboard/reset-password`,
  });

  if (error) {
    console.error(error.message);
    return encodedRedirect(
      "error",
      "/forgot-password",
      "Could not reset password",
    );
  }

  return encodedRedirect(
    "success",
    "/forgot-password",
    "Check your email for a link to reset your password.",
  );
};

export const resetPasswordAction = async (formData: FormData) => {
  const supabase = await createClient();

  const password = formData.get("password") as string;
  const confirmPassword = formData.get("confirmPassword") as string;

  if (!password || !confirmPassword) {
    return encodedRedirect(
      "error",
      "/dashboard/reset-password",
      "Password and confirm password are required",
    );
  }

  if (password !== confirmPassword) {
    return encodedRedirect(
      "error",
      "/dashboard/reset-password",
      "Passwords do not match",
    );
  }

  const { error } = await supabase.auth.updateUser({
    password: password,
  });

  if (error) {
    return encodedRedirect(
      "error",
      "/dashboard/reset-password",
      "Password update failed",
    );
  }

  return encodedRedirect("success", "/dashboard/reset-password", "Password updated");
};

export const signOutAction = async () => {
  const supabase = await createClient();
  await supabase.auth.signOut();
  try {
    (await cookies()).delete("prolx_last_workspace");
  } catch { }
  return redirect("/sign-in");
};

export async function getGlobalStats() {
  const supabase = await createClient();
  const { data: admin } = await supabase.rpc("is_admin");
  if (!admin) return null;
  
  const [
    { count: usersCount, error: usersError },
    { count: contactsCount, error: contactsError },
    { count: portfolioCount, error: portfolioError },
    { count: blogCount, error: blogError }
  ] = await Promise.all([
    supabase.from('profiles').select('*', { count: 'exact', head: true }),
    supabase.from('contacts').select('*', { count: 'exact', head: true }),
    supabase.from('portfolio_projects').select('*', { count: 'exact', head: true }),
    supabase.from('blog_posts').select('*', { count: 'exact', head: true }),
  ]);

  return {
    users: usersError ? null : usersCount,
    contacts: contactsError ? null : contactsCount,
    portfolio: portfolioError ? null : portfolioCount,
    blog: blogError ? null : blogCount,
  };
}
