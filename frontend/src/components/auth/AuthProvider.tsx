"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { clearAuthToken, fetchCurrentUser, login, register, setAuthToken, type AuthUser } from "@/lib/api";

type AuthContextValue = {
  user: AuthUser | null;
  isLoading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  signOut: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    fetchCurrentUser()
      .then((currentUser) => {
        if (!cancelled) setUser(currentUser);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    const handleExpired = () => setUser(null);
    window.addEventListener("magnify:auth-expired", handleExpired);
    return () => {
      cancelled = true;
      window.removeEventListener("magnify:auth-expired", handleExpired);
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    const result = await login(email, password);
    setAuthToken(result.access_token);
    setUser(result.user);
  };

  const signUp = async (email: string, password: string) => {
    const result = await register(email, password);
    setAuthToken(result.access_token);
    setUser(result.user);
  };

  const signOut = () => {
    clearAuthToken();
    sessionStorage.removeItem("magnify-home-state");
    setUser(null);
  };

  const value = useMemo(() => ({ user, isLoading, signIn, signUp, signOut }), [user, isLoading]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used within AuthProvider");
  return value;
}
