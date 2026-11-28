"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ArrowRight, ShieldCheck, Timer, Users } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { BrandLogo, Button } from "@/components/ui";
import { homeForRole } from "@/lib/labels";

export default function HomePage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!loading && user) router.replace(homeForRole(user.role));
  }, [loading, router, user]);

  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col px-6 py-8">
      <header className="flex items-center justify-between">
        <BrandLogo className="h-14 rounded-lg" />
        <Link href="/login"><Button>Sign in <ArrowRight className="h-4 w-4" /></Button></Link>
      </header>
      <section className="grid flex-1 items-center gap-12 py-16 lg:grid-cols-[1.2fr_0.8fr]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-600">HRMS & smart attendance</p>
          <h1 className="mt-4 max-w-xl text-5xl font-semibold tracking-tight text-balance">The people system for a plant that runs on time.</h1>
          <p className="mt-5 max-w-lg text-lg text-muted">RK Life Care Inc keeps employees, shifts, leave, and gate attendance in one place — manufacturer and exporter of dry and liquid injections.</p>
          <div className="mt-8 flex gap-3">
            <Link href="/login"><Button size="lg">Open workspace</Button></Link>
          </div>
        </div>
        <div className="grid gap-3">
          {[{ icon: Users, title: "People records", body: "Profiles, departments, designations, and login accounts." }, { icon: Timer, title: "Shifts that mean something", body: "Grace, weekly off, late arrival, and overtime from real times." }, { icon: ShieldCheck, title: "Honest gate control", body: "Selfies are labeled as audit images until face match is configured." }].map((item) => {
            const Icon = item.icon;
            return (
            <div key={item.title} className="rounded-2xl border border-line bg-card p-5 shadow-sm">
              <Icon className="h-5 w-5 text-blue-600" />
              <h2 className="mt-3 font-semibold">{item.title}</h2>
              <p className="mt-1 text-sm text-muted">{item.body}</p>
            </div>
            );
          })}
        </div>
      </section>
    </main>
  );
}
