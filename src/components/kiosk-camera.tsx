"use client";

import { useEffect, useRef } from "react";

export function KioskCamera({
  onCapture,
  onError,
}: {
  onCapture: (image: string) => void;
  onError: (message: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        onError("This browser has no camera. Open the kiosk in Chrome or the Android browser over HTTPS.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
      } catch (error) {
        const name = error instanceof DOMException ? error.name : "";
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
          onError("Camera permission was denied. Allow the camera for this site, then try again.");
        } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
          onError("No camera was found on this device.");
        } else {
          onError("The camera could not be opened. Check the browser permission and try again.");
        }
      }
    }
    void start();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, [onError]);

  function capture() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) {
      onError("The camera preview is not ready yet.");
      return;
    }
    const scale = Math.min(1, 960 / video.videoWidth);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext("2d");
    if (!context) return;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    onCapture(canvas.toDataURL("image/jpeg", 0.82));
  }

  return (
    <div>
      <div className="relative overflow-hidden rounded-[32px] bg-black">
        <video ref={videoRef} autoPlay playsInline muted className="aspect-[3/4] w-full object-cover sm:aspect-[4/3]" />
        <div className="pointer-events-none absolute inset-8 rounded-[40%] border-2 border-white/70" />
      </div>
      <button type="button" onClick={capture} className="mt-4 h-14 w-full rounded-2xl bg-white text-lg font-medium text-slate-900">Capture selfie</button>
    </div>
  );
}
