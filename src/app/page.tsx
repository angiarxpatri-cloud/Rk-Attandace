"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ArrowRight, Clock3, ShieldCheck, Users } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { BrandLogo, Button } from "@/components/ui";
import { homeForRole } from "@/lib/labels";

const features = [
  { icon: Users, title: "People records", body: "Profiles, departments, designations, and login accounts in one directory." },
  { icon: Clock3, title: "Gate attendance", body: "Server-stamped check-in and check-out, with late, overtime, and weekly off." },
  { icon: ShieldCheck, title: "Leave and shifts", body: "Approvals stay with HR. Employees see their own balance and calendar." },
];

export default function HomePage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!loading && user) router.replace(homeForRole(user.role));
  }, [loading, router, user]);

  return (
    <main className="marketing min-h-screen">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4">
          <BrandLogo className="h-12 max-w-[220px] sm:max-w-none" />
          <Link href="/login"><Button>Sign in <ArrowRight className="h-4 w-4" /></Button></Link>
        </div>
      </header>
      <section className="mx-auto grid max-w-6xl items-center gap-8 px-6 py-10 lg:grid-cols-[1.1fr_0.9fr] lg:py-14">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand">Serving Healthier Life</p>
          <h1 className="mt-3 max-w-xl text-4xl font-semibold tracking-tight text-[#0F172A] sm:text-5xl">Workforce and attendance for RK Life Care Inc.</h1>
          <p className="mt-4 max-w-lg text-base leading-7 text-[#64748B] sm:text-lg">Manufacturer and exporter of dry and liquid injections. People, shifts, leave, and gate punches live in one place.</p>
          <div className="mt-8">
            <Link href="/login"><Button size="lg">Open workspace</Button></Link>
          </div>
        </div>
        <div className="rounded-3xl border border-line bg-white p-5 shadow-[0_16px_40px_rgba(15,23,42,0.08)]">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">Today on the floor</p>
          <div className="mt-4 grid grid-cols-3 gap-3">
            {[["Present", "—"], ["On leave", "—"], ["Late", "—"]].map(([label, value]) => (
              <div key={label} className="rounded-2xl bg-[#EEF2FF] px-3 py-4">
                <p className="text-2xl font-semibold text-[#3730A3]">{value}</p>
                <p className="mt-1 text-xs text-[#64748B]">{label}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 space-y-3">
            {["Morning shift · 06:00–14:00", "General shift · 09:00–18:00", "Night shift · 22:00–06:00"].map((line) => (
              <div key={line} className="flex items-center justify-between rounded-xl border border-line bg-[#F8FAFC] px-3 py-2.5 text-sm text-[#0F172A]">
                <span>{line}</span>
                <span className="h-2 w-2 rounded-full bg-brand" />
              </div>
            ))}
          </div>
        </div>
      </section>
      <section className="mx-auto grid max-w-6xl gap-4 px-6 pb-12 md:grid-cols-3">
        {features.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className="rounded-2xl border border-line bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#EEF2FF] text-brand"><Icon className="h-5 w-5" /></span>
              <h2 className="mt-4 font-semibold text-[#0F172A]">{item.title}</h2>
              <p className="mt-1 text-sm leading-6 text-[#64748B]">{item.body}</p>
            </div>
          );
        })}
      </section>
      <footer className="border-t border-line bg-white">
        <p className="mx-auto max-w-6xl px-6 py-6 text-sm text-[#64748B]">RK LIFE CARE INC · Manufacturer & Exporter of Dry And Liquid Injections</p>
      </footer>
    </main>
  );
}
