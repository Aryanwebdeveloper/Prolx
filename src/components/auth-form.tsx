import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { PublicPage } from "./brand-layout";
import { SubmitButton } from "./submit-button";
import { FormMessage, type Message } from "./form-message";
import { GoogleAuthButton } from "./google-auth-button";
import {
  forgotPasswordAction,
  resetPasswordAction,
  signInAction,
  signUpAction,
} from "@/app/actions";
import { brand } from "@/lib/brand";

const modes = {
  signin: [
    "Sign in to your portal.",
    "Access your PROLX Client or Staff workspace with your registered email address.",
    "Sign in",
    signInAction,
  ],
  signup: [
    "Create your account.",
    "Choose your account type. The team reviews new registrations before portal access is enabled.",
    "Request access",
    signUpAction,
  ],
  forgot: [
    "Recover your account.",
    "Enter your registered email address to request a password reset link.",
    "Send recovery link",
    forgotPasswordAction,
  ],
  reset: [
    "Set a new password.",
    "Choose a new password for your PROLX portal account.",
    "Update password",
    resetPasswordAction,
  ],
} as const;

export default function AuthForm({
  mode,
  message,
}: {
  mode: keyof typeof modes;
  message: Message;
}) {
  const [title, intro, label, action] = modes[mode];

  return (
    <PublicPage title={title} section="Account Access" intro={intro}>
      <div className="mx-auto grid max-w-4xl grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        <div className="rounded-3xl border border-[#DFE8E7] bg-white p-6 sm:p-8 shadow-lg shadow-[#004C48]/6 lg:col-span-7">
          <form action={action} className="form-stack">
            {mode === "signup" && (
              <>
                <label className="field">
                  Full name
                  <input
                    name="full_name"
                    required
                    autoComplete="name"
                    placeholder="Your full name"
                  />
                </label>
                <label className="field">
                  Account type
                  <select name="role" defaultValue="client">
                    <option value="client">Client (Invoices, Documents &amp; Credentials)</option>
                    <option value="staff">Staff (Attendance, Tasks &amp; Profile)</option>
                  </select>
                </label>
              </>
            )}

            {mode !== "reset" && (
              <label className="field">
                Email address
                <input
                  type="email"
                  name="email"
                  required
                  autoComplete="email"
                  placeholder="you@company.com"
                />
              </label>
            )}

            {mode !== "forgot" && (
              <label className="field">
                {mode === "reset" ? "New password" : "Password"}
                <input
                  type="password"
                  name="password"
                  required
                  minLength={mode === "signin" ? undefined : 6}
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  placeholder="••••••••"
                />
              </label>
            )}

            {mode === "reset" && (
              <label className="field">
                Confirm new password
                <input
                  type="password"
                  name="confirmPassword"
                  minLength={6}
                  required
                  autoComplete="new-password"
                  placeholder="••••••••"
                />
              </label>
            )}

            <div role="status">
              <FormMessage message={message} />
            </div>

            <SubmitButton className="action w-full justify-center" pendingText="Please wait…">
              {label}
            </SubmitButton>
          </form>

          {(mode === "signin" || mode === "signup") && (
            <div className="mt-4 space-y-4">
              <div className="relative flex items-center justify-center">
                <span className="w-full border-t border-[#DFE8E7]" />
                <span className="bg-white px-3 text-[11px] font-medium uppercase tracking-wider text-[#52696B]">
                  or
                </span>
                <span className="w-full border-t border-[#DFE8E7]" />
              </div>
              <GoogleAuthButton label={mode === "signin" ? "Continue with Google" : "Sign up with Google"} />
            </div>
          )}

          <nav
            aria-label="Account help"
            className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#DFE8E7] pt-5 text-sm font-medium text-[#007068]"
          >
            {mode !== "signin" && (
              <Link href="/sign-in" className="hover:underline">
                Back to Sign In
              </Link>
            )}
            {mode === "signin" && (
              <>
                <Link href="/forgot-password" className="hover:underline">
                  Forgot password?
                </Link>
                <Link href="/sign-up" className="hover:underline">
                  Request Portal Account
                </Link>
              </>
            )}
          </nav>
        </div>

        <aside className="rounded-3xl border border-[#DFE8E7] bg-[#F5F8F8] p-6 sm:p-7 space-y-4 lg:col-span-5">
          <span className="inline-flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#007068]">
            <ShieldCheck size={14} />
            PROLX Portal Access
          </span>
          <h2 className="text-lg font-semibold text-[#101B1D]">
            Role-based workspaces for clients and staff.
          </h2>
          <ul className="space-y-2.5 text-xs leading-relaxed text-[#52696B]">
            <li>
              <strong className="text-[#101B1D]">Client Portal:</strong> Review invoices,
              download official PDF/DOCX documents, and access issued certificates.
            </li>
            <li>
              <strong className="text-[#101B1D]">Staff Portal:</strong> Log daily attendance,
              task progress, work locations, and team announcements.
            </li>
            <li>
              <strong className="text-[#101B1D]">Approval Required:</strong> New sign-ups
              remain pending until verified by a {brand.name} administrator.
            </li>
          </ul>
          <div className="border-t border-[#DFE8E7] pt-4 text-xs">
            <Link href="/certificates" className="font-semibold text-[#007068] hover:underline">
              Verify a certificate without signing in →
            </Link>
          </div>
        </aside>
      </div>
    </PublicPage>
  );
}
