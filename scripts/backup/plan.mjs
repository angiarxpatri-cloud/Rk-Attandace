import { readFileSync } from "node:fs";
import { PRODUCTION_PROJECT_ID, assertTarget } from "./guard.mjs";

const source = readFileSync(new URL("../../src/lib/backup/inventory.ts", import.meta.url), "utf8");
const collections = source.slice(source.indexOf("FIRESTORE_COLLECTIONS"), source.indexOf("STORAGE_PREFIXES")).match(/"([A-Za-z0-9_]+)"/g)?.length ?? 0;
const prefixes = (source.slice(source.indexOf("STORAGE_PREFIXES")).match(/"([^"]+)"/g) ?? []).filter((item) => item.includes("/")).length;

let guard = "blocked";
let reason = "dry-run only";
try {
  assertTarget({
    purpose: "backup",
    projectId: process.env.BACKUP_PROJECT_ID,
    emulatorHost: process.env.FIRESTORE_EMULATOR_HOST,
  });
  guard = "guard-passed";
  reason = "Target passed the guard. This command still does not call Firebase.";
} catch (error) {
  reason = error instanceof Error ? error.message : "blocked";
}

console.log(JSON.stringify({
  mode: "dry-run",
  cloudCalls: 0,
  productionProjectBlocked: PRODUCTION_PROJECT_ID,
  guard,
  reason,
  collections,
  storagePrefixes: prefixes,
}, null, 2));
