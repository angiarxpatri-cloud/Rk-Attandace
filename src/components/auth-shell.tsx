"use client";

import type { ReactNode } from "react";
import { BrandLogo } from "@/components/ui";

export function AuthShell({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
      <section className="relative hidden overflow-hidden bg-[#0b1220] text-white lg:flex lg:flex-col lg:justify-between">
        <div className="p-10 xl:p-14">
          <div className="inline-flex rounded-2xl bg-white p-3"><BrandLogo className="h-14" /></div>
        </div>
        <div className="max-w-xl p-10 xl:p-14">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-indigo-200">RK Life Care HRMS</p>
          <h1 className="mt-4 text-4xl font-semibold leading-tight tracking-tight xl:text-5xl">People, attendance, and the gate, in one workspace.</h1>
          <ul className="mt-8 space-y-3 text-sm leading-6 text-slate-300">
            <li>HR, employees, and the kiosk each open only their own area.</li>
            <li>Sessions stay on the server. Passwords are never kept in the browser.</li>
            <li>A disabled account is stopped before any page opens.</li>
          </ul>
        </div>
        <p className="p-10 text-xs text-slate-500 xl:p-14">RK LIFE CARE INC · Manufacturer & Exporter of Dry And Liquid Injections</p>
      </section>
      <section className="flex items-center justify-center bg-app px-4 py-10 sm:px-6">
        <div className="w-full max-w-md">
          <BrandLogo className="mb-8 h-12 lg:hidden" />
          <div className="rounded-3xl border border-line bg-card p-6 shadow-[0_16px_40px_rgba(15,23,42,0.06)] sm:p-8">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h2>
            <p className="mt-2 text-sm leading-6 text-muted">{description}</p>
            {children}
          </div>
          {footer ? <div className="mt-4 text-sm text-muted">{footer}</div> : null}
        </div>
      </section>
    </div>
  );
}
