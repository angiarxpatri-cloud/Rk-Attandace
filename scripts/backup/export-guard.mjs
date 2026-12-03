import { assertTarget } from "./guard.mjs";

const purpose = process.argv.includes("--restore") ? "restore" : "backup";
try {
  assertTarget({
    purpose,
    projectId: process.env.BACKUP_PROJECT_ID,
    destinationProjectId: process.env.BACKUP_DESTINATION_PROJECT_ID,
    emulatorHost: process.env.FIRESTORE_EMULATOR_HOST,
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : "Backup guard failed.");
  process.exit(2);
}

console.error("Guard passed. This utility does not read or write Firebase.");
process.exit(2);
