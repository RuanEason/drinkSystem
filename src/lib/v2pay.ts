import { createSign, createVerify } from "node:crypto";

export type V2PayPrimitive = string | number | boolean;
export type V2PayParams = Record<string, V2PayPrimitive>;

function normalizePem(value: string) {
  let normalized = value.trim();
  if ((normalized.startsWith("\"") && normalized.endsWith("\"")) || (normalized.startsWith("'") && normalized.endsWith("'"))) {
    normalized = normalized.slice(1, -1);
  }
  return normalized.replace(/\\n/g, "\n");
}

export function buildV2PaySignSource(params: Record<string, unknown>) {
  return Object.entries(params)
    .filter(([name, value]) => name !== "sign" && name !== "sign_type" && value !== "" && value !== null && value !== undefined && (typeof value === "string" || typeof value === "number" || typeof value === "boolean"))
    .map(([name, value]) => [name, String(value)] as const)
    .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
    .map(([name, value]) => `${name}=${value}`)
    .join("&");
}

export function createV2PaySignature(params: Record<string, unknown>, privateKey: string) {
  return createSign("RSA-SHA256").update(buildV2PaySignSource(params), "utf8").sign(normalizePem(privateKey), "base64");
}

export function verifyV2PaySignature(params: Record<string, unknown>, publicKey: string) {
  const sign = typeof params.sign === "string" ? params.sign : "";
  if (!sign) return false;
  return createVerify("RSA-SHA256").update(buildV2PaySignSource(params), "utf8").verify(normalizePem(publicKey), sign, "base64");
}

export function isV2PayTimestampFresh(timestamp: string | undefined, nowMs = Date.now(), toleranceSeconds = 600) {
  const seconds = Number(timestamp);
  return Number.isInteger(seconds) && Math.abs(Math.floor(nowMs / 1000) - seconds) <= toleranceSeconds;
}

export function formatV2PayMoney(totalFen: number) {
  if (!Number.isInteger(totalFen) || totalFen < 0) throw new Error("金额无效");
  return (totalFen / 100).toFixed(2);
}

export function parseV2PayMoney(value: string | undefined) {
  if (!value || !/^\d+(?:\.\d{1,2})?$/.test(value.trim())) return null;
  const [yuan, fraction = ""] = value.trim().split(".");
  const fen = Number(yuan) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(fen) ? fen : null;
}
