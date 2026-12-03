"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { createClient } from "../../supabase/client";

type AuthSessionState = {
  isAuthenticated: boolean;
};

const AuthSessionContext = createContext<AuthSessionState>({ isAuthenticated: false });

export function AuthSessionProvider({
  initialAuthenticated,
  children,
}: {
  initialAuthenticated: boolean;
  children: ReactNode;
}) {
  const [isAuthenticated, setIsAuthenticated] = useState(initialAuthenticated);

  useEffect(() => {
    setIsAuthenticated(initialAuthenticated);
  }, [initialAuthenticated]);

  useEffect(() => {
    const supabase = createClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === "SIGNED_OUT" || !session?.user) {
        setIsAuthenticated(false);
        return;
      }
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
        const { data: profile } = await supabase
          .from("profiles")
          .select("status")
          .eq("id", session.user.id)
          .maybeSingle();
        setIsAuthenticated(profile?.status === "active");
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  return (
    <AuthSessionContext.Provider value={{ isAuthenticated }}>
      {children}
    </AuthSessionContext.Provider>
  );
}

export function useAuthSession() {
  return useContext(AuthSessionContext);
}

