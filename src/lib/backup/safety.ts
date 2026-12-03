import { PRODUCTION_PROJECT_ID } from "@/lib/backup/inventory";

export class BackupSafetyError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "BackupSafetyError";
    this.code = code;
  }
}

export type BackupPurpose = "backup" | "restore";

/** Fail closed. There is no path that selects the production project by default. */
export function assertTarget(input: {
  purpose: BackupPurpose;
  projectId: string | undefined;
  destinationProjectId?: string;
  emulatorHost?: string;
}): void {
  const projectId = input.projectId?.trim();
  if (!projectId) {
    throw new BackupSafetyError("missing-project", "Set the Firebase project explicitly. Production is not a fallback.");
  }
  if (input.purpose === "restore") {
    const destination = input.destinationProjectId?.trim();
    if (!destination) {
      throw new BackupSafetyError("missing-destination", "A restore requires an explicit destination project.");
    }
    if (destination === PRODUCTION_PROJECT_ID) {
      throw new BackupSafetyError("production-restore-blocked", "Restore into the production project is blocked.");
    }
    if (destination === projectId) {
      throw new BackupSafetyError("same-project-restore-blocked", "Restore into the source project is blocked.");
    }
  }
  if (projectId === PRODUCTION_PROJECT_ID || input.destinationProjectId === PRODUCTION_PROJECT_ID) {
    throw new BackupSafetyError("production-blocked", "This utility does not read or write the production project.");
  }
  if (!input.emulatorHost?.trim()) {
    throw new BackupSafetyError("emulator-required", "Set FIRESTORE_EMULATOR_HOST. A live cloud project is not accepted by this utility.");
  }
}

export function redactSecrets(text: string): string {
  return text
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "[redacted-key]")
    .replace(/("(?:passwordHash|private_key|apiKey|api_key|token|secret)"\s*:\s*")[^"]+"/gi, "$1[redacted]");
}
