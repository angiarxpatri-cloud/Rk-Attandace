"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut as firebaseSignOut, type User } from "firebase/auth";
import { ApiClientError, api } from "@/lib/api";
import { firebaseAuth, isFirebaseConfigured } from "@/lib/firebase/client";
import type { SessionUser } from "@/types";

type AuthState = {
  user: SessionUser | null;
  firebaseUser: User | null;
  loading: boolean;
  configured: boolean;
  signIn: (email: string, password: string, remember?: boolean) => Promise<SessionUser>;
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
      .catch(async (error) => {
        if (!active) return;
        setUser(null);
        if (error instanceof ApiClientError && (error.status === 401 || error.status === 403)) {
          await fetch("/api/auth/session", { method: "DELETE" }).catch(() => undefined);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const sessionUid = user?.uid ?? "";
  useEffect(() => {
    if (!sessionUid) return;
    let active = true;
    async function watchSession() {
      try {
        const result = await api<{ user: SessionUser }>("/api/auth/me");
        if (active) setUser(result.user);
      } catch (error) {
        if (!active) return;
        if (error instanceof ApiClientError && (error.status === 401 || error.status === 403)) {
          setUser(null);
          await fetch("/api/auth/session", { method: "DELETE" }).catch(() => undefined);
        }
      }
    }
    const timer = window.setInterval(() => void watchSession(), 60_000);
    window.addEventListener("focus", watchSession);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", watchSession);
    };
  }, [sessionUid]);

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
    async signIn(email, password, remember = false) {
      const credential = await signInWithEmailAndPassword(firebaseAuth(), email.trim(), password);
      let idToken = await credential.user.getIdToken(true);
      const session = await api<{ refresh?: boolean }>("/api/auth/session", {
        method: "POST",
        body: JSON.stringify({ idToken, remember }),
      });
      if (session.refresh) {
        idToken = await credential.user.getIdToken(true);
        await api("/api/auth/session", { method: "POST", body: JSON.stringify({ idToken, remember }) }).catch(() => undefined);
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
