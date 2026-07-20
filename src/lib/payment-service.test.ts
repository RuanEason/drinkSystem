import { generateKeyPairSync } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    order: {
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
  },
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { createV2PaySignature } from "./v2pay";
import { createV2PayRequest } from "./payment-service";

const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const providerPrivateKey = keys.privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const providerPublicKey = keys.publicKey.export({ type: "spki", format: "pem" }).toString();

function signedQueryResponse(overrides: Partial<{ status: number; money: string }> = {}) {
  const payload = {
    code: 0,
    msg: "success",
    trade_no: "PAY-9",
    out_trade_no: "9",
    status: 0,
    money: "1.00",
    timestamp: String(Math.floor(Date.now() / 1000)),
    ...overrides,
  };
  return {
    ...payload,
    sign: createV2PaySignature(payload, providerPrivateKey),
    sign_type: "RSA",
  };
}

function signedCreateResponse() {
  const payload = {
    code: 0,
    msg: "success",
    trade_no: "PAY-9",
    out_trade_no: "order-token-9",
    pay_type: "qrcode",
    pay_info: "https://pay.example.test/qr/9",
    timestamp: String(Math.floor(Date.now() / 1000)),
  };
  return { ...payload, sign: createV2PaySignature(payload, providerPrivateKey), sign_type: "RSA" };
}

describe("payment order reuse", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("V2PAY_PID", "test-pid");
    vi.stubEnv("V2PAY_MERCHANT_PRIVATE_KEY", providerPrivateKey);
    vi.stubEnv("V2PAY_PLATFORM_PUBLIC_KEY", providerPublicKey);
    vi.stubEnv("V2PAY_PUBLIC_BASE_URL", "https://merchant.example.test");
    vi.stubEnv("V2PAY_API_BASE_URL", "https://provider.example.test");
    vi.stubEnv("V2PAY_METHOD", "web");
    vi.stubEnv("V2PAY_DEVICE", "mobile");
    vi.stubEnv("V2PAY_TYPE", "alipay");
    vi.stubEnv("V2PAY_TIMESTAMP_TOLERANCE_SECONDS", "600");
    vi.stubEnv("V2PAY_MOBILE_PAYMENT_URL", "https://qr.alipay.com/fkx16627onfe3f16lc8sx5b");
  });

  it("creates a provider order directly when local payment information is empty", async () => {
    prismaMock.order.findUnique.mockResolvedValue({
      id: 9,
      idempotencyToken: "order-token-9",
      status: "READY_PENDING_PAYMENT",
      totalFen: 100,
      paymentPayType: null,
      paymentPayInfo: null,
      paymentTradeNo: null,
    });
    prismaMock.order.updateMany.mockResolvedValue({ count: 1 });
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(signedCreateResponse()), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await createV2PayRequest(9);
    expect(result).toMatchObject({ payType: "qrcode", tradeNo: "PAY-9" });
    const remainingSeconds = (Date.parse(result.expiresAt || "") - Date.now()) / 1000;
    expect(remainingSeconds).toBeGreaterThan(295);
    expect(remainingSeconds).toBeLessThanOrEqual(300);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("https://provider.example.test/api/pay/create");
    expect(new URLSearchParams(fetchMock.mock.calls[0][1].body).get("out_trade_no")).toBe("order-token-9");
    expect(prismaMock.order.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ paymentPayType: "qrcode" }) }));
  });

  it("returns saved payment information after confirming the provider order", async () => {
    prismaMock.order.findUnique.mockResolvedValueOnce({
      id: 9,
      idempotencyToken: "order-token-9",
      status: "READY_PENDING_PAYMENT",
      totalFen: 100,
      paymentPayType: "sms_forwarder",
      paymentPayInfo: { amount: "1.00", message: "请按金额付款" },
      paymentTradeNo: "PAY-9",
      paymentCreatedAt: null,
    });
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(signedQueryResponse()), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(createV2PayRequest(9)).resolves.toEqual({
      payType: "sms_forwarder",
      payInfo: { amount: "1.00", message: "请按金额付款" },
      tradeNo: "PAY-9",
      expiresAt: null,
      mobilePaymentUrl: "https://qr.alipay.com/fkx16627onfe3f16lc8sx5b",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("https://provider.example.test/api/pay/query");
    expect(new URLSearchParams(fetchMock.mock.calls[0][1].body).get("trade_no")).toBe("PAY-9");
  });

  it("does not mark a local order paid when the provider amount is different", async () => {
    prismaMock.order.findUnique.mockResolvedValueOnce({
      id: 9,
      idempotencyToken: "order-token-9",
      status: "READY_PENDING_PAYMENT",
      totalFen: 100,
      paymentPayType: "qrcode",
      paymentPayInfo: "https://pay.example.test/qr/9",
      paymentTradeNo: "PAY-9",
      paymentCreatedAt: new Date(),
    });
    const response = signedQueryResponse({ money: "1.01", status: 1 });
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(response), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(createV2PayRequest(9)).rejects.toMatchObject({ code: "PAYMENT_AMOUNT_MISMATCH", status: 409 });
    expect(prismaMock.order.updateMany).not.toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "COMPLETED" }) }));
  });

  it("does not create a duplicate when only part of the local payment data was saved", async () => {
    prismaMock.order.findUnique.mockResolvedValueOnce({
      id: 9,
      idempotencyToken: "order-token-9",
      status: "READY_PENDING_PAYMENT",
      totalFen: 100,
      paymentPayType: "qrcode",
      paymentPayInfo: null,
      paymentTradeNo: "PAY-9",
      paymentCreatedAt: new Date(),
    });
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(signedQueryResponse()), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(createV2PayRequest(9)).rejects.toMatchObject({ code: "PAYMENT_INFO_INCOMPLETE", status: 409 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("https://provider.example.test/api/pay/query");
    expect(prismaMock.order.updateMany).not.toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ paymentPayType: "qrcode" }) }));
  });
});
