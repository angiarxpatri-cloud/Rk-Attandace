"use client";

import { useEffect, useRef, useState } from "react";

export function KioskCamera({
  onCapture,
  onError,
}: {
  onCapture: (image: string) => void;
  onError: (message: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let cancelled = false;
    const stop = (stream: MediaStream | null) => stream?.getTracks().forEach((track) => track.stop());

    async function openStream() {
      const first = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "user" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      const facing = first.getVideoTracks()[0]?.getSettings().facingMode;
      if (facing !== "environment") return first;
      const devices = await navigator.mediaDevices.enumerateDevices();
      const front = devices.find((device) => device.kind === "videoinput" && /front|user|face/i.test(device.label));
      if (!front) return first;
      stop(first);
      return navigator.mediaDevices.getUserMedia({ audio: false, video: { deviceId: { exact: front.deviceId } } });
    }

    async function start() {
      if (!window.isSecureContext) {
        onError("The camera needs HTTPS, or localhost while you are testing.");
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        onError("This browser has no camera. Open the kiosk in Chrome on the Android device.");
        return;
      }
      let late: MediaStream | null = null;
      const timeout = window.setTimeout(() => {
        if (cancelled || streamRef.current) return;
        cancelled = true;
        onError("The camera took too long to start. Check the permission and try again.");
      }, 12000);
      try {
        const stream = await openStream();
        late = stream;
        window.clearTimeout(timeout);
        if (cancelled) {
          stop(stream);
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => undefined);
        }
      } catch (error) {
        window.clearTimeout(timeout);
        stop(late);
        if (cancelled) return;
        const name = error instanceof DOMException ? error.name : "";
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
          onError("Camera permission was denied. Allow the camera for this site in the browser settings, then try again.");
        } else if (name === "NotFoundError" || name === "DevicesNotFoundError" || name === "OverconstrainedError") {
          onError("No front camera was found on this device.");
        } else {
          onError("The camera could not be opened. Check the browser permission and try again.");
        }
      }
    }
    void start();
    return () => {
      cancelled = true;
      stop(streamRef.current);
      streamRef.current = null;
    };
  }, [onError]);

  function capture() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) {
      setNotice("The preview is still starting. Wait a moment, then capture.");
      return;
    }
    const scale = Math.min(1, 960 / video.videoWidth);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext("2d");
    if (!context) {
      setNotice("This browser could not capture the frame.");
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    setNotice("");
    onCapture(canvas.toDataURL("image/jpeg", 0.82));
  }

  return (
    <div>
      <div className="relative overflow-hidden rounded-[32px] bg-black">
        <video ref={videoRef} autoPlay playsInline muted className="aspect-[3/4] w-full -scale-x-100 object-cover sm:aspect-video landscape:max-h-[46vh]" />
        <div className="pointer-events-none absolute inset-8 rounded-[40%] border-2 border-white/70" />
      </div>
      {notice ? <p className="mt-3 text-center text-sm text-amber-200">{notice}</p> : <p className="mt-3 text-center text-sm text-slate-300">Look at the front camera, then capture one selfie.</p>}
      <button type="button" onClick={capture} className="mt-4 h-16 w-full rounded-2xl bg-white text-lg font-medium text-slate-900">Capture selfie</button>
    </div>
  );
}
