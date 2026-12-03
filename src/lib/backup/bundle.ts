import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { decodeValue, encodeValue, type Encoded, type Plain } from "@/lib/backup/codec";
import { FIRESTORE_COLLECTIONS, STORAGE_PREFIXES } from "@/lib/backup/inventory";
import { redactSecrets } from "@/lib/backup/safety";

export type LogicalDocument = {
  collection: string;
  id: string;
  fields: { [key: string]: Plain };
};

export type LogicalFile = {
  path: string;
  contentType: string;
  base64: string;
};

export type LogicalBundle = {
  documents: LogicalDocument[];
  files: LogicalFile[];
};

export type BackupManifest = {
  backupId: string;
  kind: "logical-synthetic";
  status: "complete";
  startedAt: string;
  completedAt: string;
  sourceProject: string;
  destinationProject: string;
  collectionCount: number;
  documentCount: number;
  fileCount: number;
  payloadSha256: string;
  limitations: string[];
};

function payload(bundle: LogicalBundle) {
  return {
    documents: bundle.documents.map((document) => ({
      collection: document.collection,
      id: document.id,
      fields: encodeValue(document.fields) as Encoded,
    })),
    files: bundle.files.map((file) => ({
      path: file.path,
      contentType: file.contentType,
      sha256: createHash("sha256").update(Buffer.from(file.base64, "base64")).digest("hex"),
      base64: file.base64,
    })),
  };
}

export function writeLogicalBackup(directory: string, bundle: LogicalBundle, sourceProject: string, destinationProject: string): BackupManifest {
  const started = new Date();
  const body = JSON.stringify(payload(bundle));
  const digest = createHash("sha256").update(body).digest("hex");
  const manifest: BackupManifest = {
    backupId: randomUUID(),
    kind: "logical-synthetic",
    status: "complete",
    startedAt: started.toISOString(),
    completedAt: new Date().toISOString(),
    sourceProject,
    destinationProject,
    collectionCount: new Set(bundle.documents.map((document) => document.collection)).size,
    documentCount: bundle.documents.length,
    fileCount: bundle.files.length,
    payloadSha256: digest,
    limitations: [
      "Logical synthetic bundle. Not a native Firestore backup or point-in-time snapshot.",
      `Source inventory lists ${FIRESTORE_COLLECTIONS.length} collections and ${STORAGE_PREFIXES.length} storage prefixes. This bundle contains only the documents supplied to it.`,
    ],
  };
  mkdirSync(directory, { recursive: true });
  writeFileSync(path.join(directory, "payload.json"), body);
  writeFileSync(path.join(directory, "manifest.json"), JSON.stringify(manifest, null, 2));
  return manifest;
}

export function readLogicalBackup(directory: string): { manifest: BackupManifest; bundle: LogicalBundle } {
  const body = readFileSync(path.join(directory, "payload.json"), "utf8");
  const manifest = JSON.parse(readFileSync(path.join(directory, "manifest.json"), "utf8")) as BackupManifest;
  const digest = createHash("sha256").update(body).digest("hex");
  if (digest !== manifest.payloadSha256) {
    throw new Error("Backup payload checksum does not match the manifest.");
  }
  const parsed = JSON.parse(body) as ReturnType<typeof payload>;
  const bundle: LogicalBundle = {
    documents: parsed.documents.map((document) => ({
      collection: document.collection,
      id: document.id,
      fields: decodeValue(document.fields) as { [key: string]: Plain },
    })),
    files: parsed.files.map((file) => {
      const actual = createHash("sha256").update(Buffer.from(file.base64, "base64")).digest("hex");
      if (actual !== file.sha256) throw new Error(`File checksum mismatch for ${file.path}.`);
      return { path: file.path, contentType: file.contentType, base64: file.base64 };
    }),
  };
  return { manifest, bundle };
}

export function publicManifest(manifest: BackupManifest): string {
  return redactSecrets(JSON.stringify(manifest));
}
