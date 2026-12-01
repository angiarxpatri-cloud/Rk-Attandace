"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

function useIsClient() {
  return useSyncExternalStore(() => () => {}, () => true, () => false);
}

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const ready = useIsClient();
  const dark = ready && resolvedTheme === "dark";
  return (
    <button className="grid h-10 w-10 place-items-center rounded-xl border border-line bg-card" aria-label="Toggle theme" onClick={() => setTheme(dark ? "light" : "dark")}>
      {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}
