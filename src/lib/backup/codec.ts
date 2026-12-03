export type Encoded =
  | null
  | boolean
  | number
  | string
  | Encoded[]
  | { [key: string]: Encoded }
  | { __type: "timestamp"; seconds: string; nanos: number }
  | { __type: "geopoint"; latitude: number; longitude: number }
  | { __type: "reference"; path: string }
  | { __type: "bytes"; base64: string };

export type TimestampValue = { seconds: number | string; nanos: number };
export type GeoPointValue = { latitude: number; longitude: number };
export type ReferenceValue = { path: string };
export type BytesValue = { base64: string };

export type Plain =
  | null
  | boolean
  | number
  | string
  | Plain[]
  | { [key: string]: Plain }
  | { __kind: "timestamp"; value: TimestampValue }
  | { __kind: "geopoint"; value: GeoPointValue }
  | { __kind: "reference"; value: ReferenceValue }
  | { __kind: "bytes"; value: BytesValue };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function encodeValue(value: Plain): Encoded {
  if (value === null || typeof value === "boolean" || typeof value === "string") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Non-finite numbers cannot be stored.");
    return value;
  }
  if (Array.isArray(value)) return value.map((item) => encodeValue(item));
  if (isRecord(value) && value.__kind === "timestamp") {
    const seconds = String((value.value as TimestampValue).seconds);
    const nanos = (value.value as TimestampValue).nanos;
    if (!/^-?\d+$/.test(seconds) || !Number.isInteger(nanos) || nanos < 0 || nanos > 999_999_999) {
      throw new Error("Invalid timestamp.");
    }
    return { __type: "timestamp", seconds, nanos };
  }
  if (isRecord(value) && value.__kind === "geopoint") {
    const point = value.value as GeoPointValue;
    if (!Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)) throw new Error("Invalid geopoint.");
    return { __type: "geopoint", latitude: point.latitude, longitude: point.longitude };
  }
  if (isRecord(value) && value.__kind === "reference") {
    const path = (value.value as ReferenceValue).path;
    if (!path || path.startsWith("/") || path.includes("//")) throw new Error("Invalid document reference.");
    return { __type: "reference", path };
  }
  if (isRecord(value) && value.__kind === "bytes") {
    const base64 = (value.value as BytesValue).base64;
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) throw new Error("Invalid bytes.");
    return { __type: "bytes", base64 };
  }
  if (isRecord(value)) {
    if ("__kind" in value || "__type" in value) throw new Error("Unsupported typed value.");
    const out: { [key: string]: Encoded } = {};
    for (const [key, item] of Object.entries(value)) out[key] = encodeValue(item as Plain);
    return out;
  }
  throw new Error("Unsupported value.");
}

export function decodeValue(value: Encoded): Plain {
  if (value === null || typeof value === "boolean" || typeof value === "string") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Non-finite numbers cannot be restored.");
    return value;
  }
  if (Array.isArray(value)) return value.map((item) => decodeValue(item));
  if (isRecord(value) && value.__type === "timestamp" && typeof value.seconds === "string" && typeof value.nanos === "number") {
    return { __kind: "timestamp", value: { seconds: value.seconds, nanos: value.nanos } };
  }
  if (isRecord(value) && value.__type === "geopoint") {
    return { __kind: "geopoint", value: { latitude: Number(value.latitude), longitude: Number(value.longitude) } };
  }
  if (isRecord(value) && value.__type === "reference" && typeof value.path === "string") {
    return { __kind: "reference", value: { path: value.path } };
  }
  if (isRecord(value) && value.__type === "bytes" && typeof value.base64 === "string") {
    return { __kind: "bytes", value: { base64: value.base64 } };
  }
  if (isRecord(value)) {
    const out: { [key: string]: Plain } = {};
    for (const [key, item] of Object.entries(value)) {
      if (key === "__type") continue;
      out[key] = decodeValue(item as Encoded);
    }
    return out;
  }
  throw new Error("Unsupported encoded value.");
}
