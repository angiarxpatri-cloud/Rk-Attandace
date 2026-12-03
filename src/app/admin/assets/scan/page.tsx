"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AssetNav } from "@/components/asset-nav";
import { Button, Card, Field, Input, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";

export default function ScanPage() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [message, setMessage] = useState("");
  async function open(value: string) {
    const clean = value.trim().split("/").filter(Boolean).pop() || "";
    if (!clean) return;
    try {
      const result = await api<{ href: string }>(`/api/assets/qr/${clean}`);
      router.push(result.href);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "This code could not be opened.");
    }
  }
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Assets" title="QR code" description="Paste or type the code from a printed asset label. Camera scanning is available when this browser provides a barcode detector." />
      <AssetNav />
      <Card className="space-y-3 p-4">
        <Field label="Asset code"><Input value={token} onChange={(event) => setToken(event.target.value)} /></Field>
        {message ? <p className="text-sm text-rose-600">{message}</p> : null}
        <Button type="button" onClick={() => open(token)}>Open</Button>
        {"BarcodeDetector" in globalThis ? <Button type="button" onClick={async () => {
          const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
          const video = document.createElement("video");
          video.srcObject = stream;
          await video.play();
          const Detector = (globalThis as { BarcodeDetector?: new (options: { formats: string[] }) => { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
          if (!Detector) return;
          const detector = new Detector({ formats: ["qr_code"] });
          const found = await detector.detect(video);
          stream.getTracks().forEach((track) => track.stop());
          if (found[0]?.rawValue) await open(found[0].rawValue);
          else setMessage("No code was detected.");
        }}>Scan with camera</Button> : <p className="text-sm text-muted">This browser has no barcode detector. Use the code field.</p>}
      </Card>
    </div>
  );
}
