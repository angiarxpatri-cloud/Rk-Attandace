import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";

export function acquireBackupLock(directory: string, staleMs: number): { id: string; release: () => void } {
  mkdirSync(directory, { recursive: true });
  const file = path.join(directory, "backup.lock");
  if (existsSync(file)) {
    const current = JSON.parse(readFileSync(file, "utf8")) as { id: string; startedAt: number };
    if (Date.now() - current.startedAt < staleMs) {
      throw new Error("A backup lock is already held.");
    }
  }
  const id = randomUUID();
  writeFileSync(file, JSON.stringify({ id, startedAt: Date.now() }));
  return {
    id,
    release() {
      if (!existsSync(file)) return;
      const current = JSON.parse(readFileSync(file, "utf8")) as { id: string };
      if (current.id === id) unlinkSync(file);
    },
  };
}
