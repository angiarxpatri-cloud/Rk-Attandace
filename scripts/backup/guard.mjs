export const PRODUCTION_PROJECT_ID = "rk-attandance";

export class BackupSafetyError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "BackupSafetyError";
    this.code = code;
  }
}

export function assertTarget(input) {
  const projectId = input.projectId?.trim();
  if (!projectId) {
    throw new BackupSafetyError("missing-project", "Set the Firebase project explicitly. Production is not a fallback.");
  }
  if (input.purpose === "restore") {
    const destination = input.destinationProjectId?.trim();
    if (!destination) throw new BackupSafetyError("missing-destination", "A restore requires an explicit destination project.");
    if (destination === PRODUCTION_PROJECT_ID) throw new BackupSafetyError("production-restore-blocked", "Restore into the production project is blocked.");
    if (destination === projectId) throw new BackupSafetyError("same-project-restore-blocked", "Restore into the source project is blocked.");
  }
  if (projectId === PRODUCTION_PROJECT_ID || input.destinationProjectId === PRODUCTION_PROJECT_ID) {
    throw new BackupSafetyError("production-blocked", "This utility does not read or write the production project.");
  }
  if (!input.emulatorHost?.trim()) {
    throw new BackupSafetyError("emulator-required", "Set FIRESTORE_EMULATOR_HOST. A live cloud project is not accepted by this utility.");
  }
}
