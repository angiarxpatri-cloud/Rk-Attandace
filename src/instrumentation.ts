export async function register() {
  if (process.env.NEXT_RUNTIME === "edge") return;
  const { publishDueAnnouncements } = await import("@/lib/server/people");
  const timer = setInterval(() => {
    void publishDueAnnouncements().catch(() => undefined);
  }, 60_000);
  timer.unref?.();
}
