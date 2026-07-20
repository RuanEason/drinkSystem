import { describe, expect, it } from "vitest";
import { parsePaymentInfo } from "./payment-info";

describe("parsePaymentInfo", () => {
  it("extracts QR payloads and payment messages from provider objects", () => {
    const result = parsePaymentInfo({ type: "qrcode", data: "alipays://platformapi/startApp", message: "请扫码完成支付" });

    expect(result.qr).toEqual({ kind: "payload", value: "alipays://platformapi/startApp" });
    expect(result.messages).toContain("请扫码完成支付");
  });

  it("supports JSON strings and QR image URLs", () => {
    const result = parsePaymentInfo(JSON.stringify({ qr_image_url: "https://cdn.example.test/payment.png", sms: "短信转发已开启" }));

    expect(result.qr).toEqual({ kind: "image", value: "https://cdn.example.test/payment.png" });
    expect(result.messages).toContain("短信转发已开启");
  });
});
