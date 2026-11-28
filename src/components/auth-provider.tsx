"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut as firebaseSignOut, type User } from "firebase/auth";
import { api } from "@/lib/api";
import { firebaseAuth, isFirebaseConfigured } from "@/lib/firebase/client";
import type { SessionUser } from "@/types";

type AuthState = {
  user: SessionUser | null;
  firebaseUser: User | null;
  loading: boolean;
  configured: boolean;
  signIn: (email: string, password: string) => Promise<SessionUser>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const configured = isFirebaseConfigured();

  async function refresh() {
    const result = await api<{ user: SessionUser }>("/api/auth/me");
    setUser(result.user);
  }

  useEffect(() => {
    let active = true;
    api<{ user: SessionUser }>("/api/auth/me")
      .then((result) => {
        if (active) setUser(result.user);
      })
      .catch(async () => {
        if (!active) return;
        setUser(null);
        await fetch("/api/auth/session", { method: "DELETE" }).catch(() => undefined);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!configured) return;
    return onAuthStateChanged(firebaseAuth(), setFirebaseUser);
  }, [configured]);

  const value = useMemo<AuthState>(() => ({
    user,
    firebaseUser,
    loading,
    configured,
    refresh,
    async signIn(email, password) {
      const credential = await signInWithEmailAndPassword(firebaseAuth(), email, password);
      let idToken = await credential.user.getIdToken(true);
      const session = await api<{ refresh?: boolean }>("/api/auth/session", { method: "POST", body: JSON.stringify({ idToken }) });
      if (session.refresh) {
        idToken = await credential.user.getIdToken(true);
        await api("/api/auth/session", { method: "POST", body: JSON.stringify({ idToken }) });
      }
      const result = await api<{ user: SessionUser }>("/api/auth/me");
      setUser(result.user);
      return result.user;
    },
    async signOut() {
      await fetch("/api/auth/session", { method: "DELETE" });
      if (configured) await firebaseSignOut(firebaseAuth()).catch(() => undefined);
      setUser(null);
    },
  }), [configured, firebaseUser, loading, user]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}
