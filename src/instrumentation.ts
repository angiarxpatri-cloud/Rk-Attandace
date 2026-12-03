export async function register() {
  if (process.env.NEXT_RUNTIME === "edge") return;
  try {
    const { publishDueAnnouncements } = await import("@/lib/server/people");
    const timer = setInterval(() => {
      void publishDueAnnouncements().catch(() => undefined);
    }, 60_000);
    timer.unref?.();
  } catch (error) {
    console.error("Announcement scheduler did not start.", error instanceof Error ? error.name : "Error");
  }
}
