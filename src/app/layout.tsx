import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { Providers } from "@/components/providers";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "RK Life Care",
    template: "%s · RK Life Care",
  },
  description: "RK Life Care Inc — manufacturer and exporter of dry and liquid injections. Serving Healthier Life.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full">
        <Providers>
          <Suspense fallback={<div className="grid min-h-screen place-items-center text-sm text-slate-500">Loading RK Life Care…</div>}>
            {children}
          </Suspense>
        </Providers>
      </body>
    </html>
  );
}
