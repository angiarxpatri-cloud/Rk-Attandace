import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "RK Life Care HRMS",
    short_name: "RK HRMS",
    description: "Attendance and HR for RK Life Care Inc",
    start_url: "/login",
    scope: "/",
    display: "standalone",
    background_color: "#111827",
    theme_color: "#0b1220",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
