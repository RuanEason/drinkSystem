import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildV2PaySignSource, createV2PaySignature, isV2PayTimestampFresh, parseV2PayMoney, verifyV2PaySignature } from "./v2pay";

const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const privateKey = keys.privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const publicKey = keys.publicKey.export({ type: "spki", format: "pem" }).toString();

describe("v2pay", () => {
  it("creates the documented ASCII-sorted sign source", () => {
    expect(buildV2PaySignSource({ b: "2", sign: "ignored", empty: "", a: "1", sign_type: "RSA" })).toBe("a=1&b=2");
  });

  it("signs and verifies RSA request/response parameters", () => {
    const params = { pid: "1001", method: "h5", type: "alipay", money: "1.00", timestamp: "1713660000" };
    const signed = { ...params, sign: createV2PaySignature(params, privateKey), sign_type: "RSA" };
    expect(verifyV2PaySignature(signed, publicKey)).toBe(true);
    expect(verifyV2PaySignature({ ...signed, money: "2.00" }, publicKey)).toBe(false);
  });

  it("checks timestamps and parses yuan without floating point rounding", () => {
    const now = 1713660000000;
    expect(isV2PayTimestampFresh("1713660000", now)).toBe(true);
    expect(isV2PayTimestampFresh("1713659000", now)).toBe(false);
    expect(parseV2PayMoney("16.99")).toBe(1699);
    expect(parseV2PayMoney("16.999")).toBeNull();
  });
});
