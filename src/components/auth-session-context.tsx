"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "../../supabase/client";

type AuthSessionState = {
  isAuthenticated: boolean;
};

const AuthSessionContext = createContext<AuthSessionState>({ isAuthenticated: false });

const AUTH_ACTIVE_PREFIXES = [
  "/dashboard",
  "/sign-in",
  "/sign-up",
  "/forgot-password",
  "/auth",
];

function hasBrowserSupabaseCookie(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie.split(";").some((entry) => entry.trim().startsWith("sb-"));
}

export function AuthSessionProvider({
  initialAuthenticated,
  children,
}: {
  initialAuthenticated: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname() || "/";
  const [isAuthenticated, setIsAuthenticated] = useState(initialAuthenticated);
  const verifiedUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    setIsAuthenticated(initialAuthenticated);
  }, [initialAuthenticated]);

  const shouldListenForAuth =
    initialAuthenticated ||
    AUTH_ACTIVE_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)) ||
    hasBrowserSupabaseCookie();

  useEffect(() => {
    if (!shouldListenForAuth) return;

    const supabase = createClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === "SIGNED_OUT" || !session?.user) {
        verifiedUserIdRef.current = null;
        setIsAuthenticated(false);
        return;
      }

      if (event === "TOKEN_REFRESHED" && verifiedUserIdRef.current === session.user.id) {
        return;
      }

      if (event === "SIGNED_IN" || event === "USER_UPDATED" || event === "INITIAL_SESSION") {
        const { data: profile } = await supabase
          .from("profiles")
          .select("status")
          .eq("id", session.user.id)
          .maybeSingle();
        const active = profile?.status === "active";
        verifiedUserIdRef.current = active ? session.user.id : null;
        setIsAuthenticated(active);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [shouldListenForAuth]);

  return (
    <AuthSessionContext.Provider value={{ isAuthenticated }}>
      {children}
    </AuthSessionContext.Provider>
  );
}

export function useAuthSession() {
  return useContext(AuthSessionContext);
}
