"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { firebaseApp } from "@/lib/firebase/client";
import { postJson } from "@/lib/api";

type BeforeInstallPromptEvent = Event & { prompt: () => Promise<void> };

export function PwaRegistrar() {
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    let cancelled = false;
    let refreshing = false;
    const onController = () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    };
    if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener("controllerchange", onController);
    navigator.serviceWorker.register("/sw.js").then((registration) => {
      registration.addEventListener("updatefound", () => {
        const worker = registration.installing;
        worker?.addEventListener("statechange", () => {
          if (worker.state === "installed" && navigator.serviceWorker.controller) {
            toast("An update is ready", {
              action: { label: "Reload", onClick: () => worker.postMessage("skip-waiting") },
            });
          }
        });
      });
    }).catch(() => undefined);
    const onInstall = (event: Event) => {
      event.preventDefault();
      if (!cancelled) setInstallEvent(event as BeforeInstallPromptEvent);
    };
    if (!standalone) window.addEventListener("beforeinstallprompt", onInstall);
    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener("controllerchange", onController);
      window.removeEventListener("beforeinstallprompt", onInstall);
    };
  }, []);

  if (!installEvent) return null;
  return (
    <button type="button" className="fixed right-4 z-40 rounded-full bg-brand-fill px-4 py-2 text-sm text-white shadow-lg bottom-[calc(5.5rem+env(safe-area-inset-bottom))] md:bottom-6" onClick={() => void installEvent.prompt().finally(() => setInstallEvent(null))}>
      Install app
    </button>
  );
}

export function PushOptIn({ role }: { role: string }) {
  const [supported, setSupported] = useState(false);
  useEffect(() => {
    if (role === "kiosk") return;
    const vapid = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;
    if (!vapid) return;
    void import("firebase/messaging").then(async ({ getToken, isSupported, getMessaging }) => {
      const ok = await isSupported();
      setSupported(ok);
      if (!ok || Notification.permission !== "granted") return;
      const registration = await navigator.serviceWorker.ready;
      const token = await getToken(getMessaging(firebaseApp()), { vapidKey: vapid, serviceWorkerRegistration: registration });
      if (token) await postJson("/api/push", { token });
    }).catch(() => undefined);
  }, [role]);

  if (!supported || typeof Notification === "undefined" || Notification.permission !== "default") return null;
  return (
    <button
      type="button"
      className="rounded-full border border-line px-3 py-1 text-xs"
      onClick={() => void Notification.requestPermission().then(async (permission) => {
        const vapid = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;
        if (permission !== "granted" || !vapid) return;
        const { getMessaging, getToken } = await import("firebase/messaging");
        const registration = await navigator.serviceWorker.ready;
        const token = await getToken(getMessaging(firebaseApp()), { vapidKey: vapid, serviceWorkerRegistration: registration });
        if (token) await postJson("/api/push", { token });
        toast.success("Alerts will use a short message. Open the app to see details.");
      })}
    >
      Enable alerts
    </button>
  );
}
