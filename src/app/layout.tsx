import type { Metadata, Viewport } from "next";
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
  appleWebApp: { capable: true, title: "RK HRMS", statusBarStyle: "black-translucent" },
  icons: { apple: "/icons/icon-192.png" },
};

export const viewport: Viewport = {
  themeColor: "#0b1220",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}>
      <body className="min-h-full" suppressHydrationWarning>
        <Providers>
          <Suspense fallback={<div className="grid min-h-screen place-items-center text-sm text-slate-500">Loading RK Life Care…</div>}>
            {children}
          </Suspense>
        </Providers>
      </body>
    </html>
  );
}
