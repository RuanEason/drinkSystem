import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { getPaymentExpiry } from "@/lib/payment-info";
import { createV2PaySignature, formatV2PayMoney, isV2PayTimestampFresh, parseV2PayMoney, verifyV2PaySignature, type V2PayParams } from "@/lib/v2pay";

const defaultApiBaseUrl = "https://v2pay.ruantech.top";
const supportedMethods = new Set(["web", "h5", "jump"]);
const supportedPaymentTypes = new Set(["alipay", "wxpay", "qqpay"]);
const supportedDevices = new Set(["pc", "mobile", "qq", "wechat", "alipay"]);

export class PaymentRequestError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message); }
}

type V2PayConfig = {
  pid: string;
  merchantPrivateKey: string;
  platformPublicKey: string;
  apiBaseUrl: string;
  publicBaseUrl: string;
  method: string;
  device: string;
  type: string;
  timestampToleranceSeconds: number;
  mobilePaymentUrl: string | null;
};

function getMobilePaymentUrl() {
  const value = process.env.V2PAY_MOBILE_PAYMENT_URL?.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (!/^https?:$|^alipays?:$/i.test(url.protocol)) return null;
    return value;
  } catch {
    return null;
  }
}

function getPaymentExpiresAt(payInfo: unknown, createdAt: Date | null) {
  if (!createdAt) return null;
  return getPaymentExpiry(payInfo, createdAt) ?? new Date(createdAt.getTime() + 300_000);
}

function getV2PayConfig(): V2PayConfig {
  const pid = process.env.V2PAY_PID?.trim();
  const merchantPrivateKey = process.env.V2PAY_MERCHANT_PRIVATE_KEY?.trim();
  const platformPublicKey = process.env.V2PAY_PLATFORM_PUBLIC_KEY?.trim();
  const publicBaseUrl = process.env.V2PAY_PUBLIC_BASE_URL?.trim().replace(/\/+$/, "");
  if (!pid || !merchantPrivateKey || !platformPublicKey || !publicBaseUrl) {
    throw new PaymentRequestError("PAYMENT_NOT_CONFIGURED", "V2Pay 在线支付尚未配置完整，请检查商户号、密钥和公网地址", 503);
  }

  const apiBaseUrl = (process.env.V2PAY_API_BASE_URL || defaultApiBaseUrl).trim().replace(/\/+$/, "");
  try {
    const apiUrl = new URL(apiBaseUrl);
    const siteUrl = new URL(publicBaseUrl);
    if (!/^https?:$/.test(apiUrl.protocol) || !/^https?:$/.test(siteUrl.protocol)) throw new Error("invalid protocol");
  } catch {
    throw new PaymentRequestError("PAYMENT_NOT_CONFIGURED", "V2Pay API 或站点地址配置无效", 503);
  }

  const method = process.env.V2PAY_METHOD?.trim() || "web";
  const device = process.env.V2PAY_DEVICE?.trim() || "mobile";
  const type = process.env.V2PAY_TYPE?.trim() || "alipay";
  const timestampToleranceSeconds = Number(process.env.V2PAY_TIMESTAMP_TOLERANCE_SECONDS || 600);
  if (!supportedMethods.has(method) || !supportedDevices.has(device) || !supportedPaymentTypes.has(type) || !Number.isInteger(timestampToleranceSeconds) || timestampToleranceSeconds < 60) {
    throw new PaymentRequestError("PAYMENT_NOT_CONFIGURED", "V2Pay 支付方式、设备或时间配置无效", 503);
  }

  return { pid, merchantPrivateKey, platformPublicKey, apiBaseUrl, publicBaseUrl, method, device, type, timestampToleranceSeconds, mobilePaymentUrl: getMobilePaymentUrl() };
}

function getClientIp(request?: Request) {
  const forwarded = request?.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request?.headers.get("x-real-ip")?.trim() || "";
}

function providerError(message: string): never {
  throw new PaymentRequestError("PAYMENT_PROVIDER_ERROR", message || "V2Pay 创建订单失败", 502);
}

export type PaymentRequestResult = { payType: string; payInfo: unknown; tradeNo: string; expiresAt: string | null; mobilePaymentUrl: string | null };

type PaymentOrderRecord = {
  id: number;
  status: string;
  totalFen: number;
  paymentPayType: string | null;
  paymentPayInfo: Prisma.JsonValue | null;
  paymentTradeNo: string | null;
  paymentCreatedAt: Date | null;
};

function getCachedPayment(order: Pick<PaymentOrderRecord, "paymentPayType" | "paymentPayInfo" | "paymentTradeNo" | "paymentCreatedAt">): PaymentRequestResult | null {
  if (!order.paymentPayType || order.paymentPayInfo === null) return null;
  return {
    payType: order.paymentPayType,
    payInfo: order.paymentPayInfo,
    tradeNo: order.paymentTradeNo ?? "",
    expiresAt: getPaymentExpiresAt(order.paymentPayInfo, order.paymentCreatedAt)?.toISOString() ?? null,
    mobilePaymentUrl: getMobilePaymentUrl(),
  };
}

function hasPaymentAttempt(order: Pick<PaymentOrderRecord, "paymentPayType" | "paymentPayInfo" | "paymentTradeNo" | "paymentCreatedAt">) {
  return Boolean(order.paymentPayType || order.paymentPayInfo !== null || order.paymentTradeNo || order.paymentCreatedAt);
}

function isPaymentExpired(payment: PaymentRequestResult) {
  if (!payment.expiresAt) return false;
  const expiresAt = Date.parse(payment.expiresAt);
  return Number.isFinite(expiresAt) && expiresAt <= Date.now();
}

function toPaymentJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

const inFlightPaymentRequests = new Map<number, Promise<PaymentRequestResult>>();

async function createV2PayRequestFromProvider(orderId: number, request?: Request): Promise<PaymentRequestResult> {
  const config = getV2PayConfig();
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { id: true, idempotencyToken: true, status: true, totalFen: true, shop: { select: { name: true } } },
  });
  if (!order) throw new PaymentRequestError("NOT_FOUND", "订单不存在", 404);
  if (order.status !== "READY_PENDING_PAYMENT") throw new PaymentRequestError("PAYMENT_NOT_READY", "订单当前还不能支付", 409);
  if (order.totalFen <= 0) throw new PaymentRequestError("PAYMENT_NOT_REQUIRED", "该订单无需支付", 409);

  const params: V2PayParams = {
    pid: config.pid,
    method: config.method,
    device: config.device,
    type: config.type,
    out_trade_no: order.idempotencyToken,
    notify_url: `${config.publicBaseUrl}/api/payment/v2pay/notify`,
    return_url: `${config.publicBaseUrl}/orders/${order.id}`,
    name: `订单 #${order.id}`,
    money: formatV2PayMoney(order.totalFen),
    timestamp: String(Math.floor(Date.now() / 1000)),
  };
  const clientIp = getClientIp(request);
  if (clientIp) params.clientip = clientIp;

  const signedParams = {
    ...params,
    sign: createV2PaySignature(params, config.merchantPrivateKey),
    sign_type: "RSA",
  };
  let response: Response;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    response = await fetch(`${config.apiBaseUrl}/api/pay/create`, {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded;charset=UTF-8" },
      body: new URLSearchParams(signedParams),
      cache: "no-store",
      signal: controller.signal,
    });
  } catch (error) {
    providerError(error instanceof DOMException && error.name === "AbortError" ? "V2Pay 请求超时" : "V2Pay 网络请求失败");
  } finally {
    clearTimeout(timeout);
  }

  const raw = await response.text();
  let result: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    result = parsed as Record<string, unknown>;
  } catch {
    providerError(raw.trimStart().startsWith("<") || response.headers.get("content-type")?.includes("text/html")
      ? "V2Pay 返回了 HTML 页面，请检查支付接口地址或反向代理"
      : "V2Pay 返回了无效数据");
  }
  if (Number(result.code) !== 0) providerError(typeof result.msg === "string" ? result.msg : `V2Pay HTTP ${response.status}`);
  if (!response.ok) providerError(`V2Pay HTTP ${response.status}`);
  if (String(result.sign_type || "").toUpperCase() !== "RSA" || !isV2PayTimestampFresh(String(result.timestamp || ""), Date.now(), config.timestampToleranceSeconds) || !verifyV2PaySignature(result, config.platformPublicKey)) {
    providerError("V2Pay 返回验签失败");
  }

  const payType = String(result.pay_type || "");
  const payInfo = result.pay_info;
  if (!payType || !payInfo) providerError("V2Pay 未返回支付内容");
  const createdAt = new Date();
  return {
    payType,
    payInfo,
    tradeNo: typeof result.trade_no === "string" ? result.trade_no : "",
    expiresAt: getPaymentExpiresAt(payInfo, createdAt)?.toISOString() ?? null,
    mobilePaymentUrl: config.mobilePaymentUrl,
  };
}

type V2PayQueryResult = { tradeNo: string; status: number; moneyFen: number | null };

function isV2PayOrderNotFound(message: string) {
  return /不存在|未找到|not[ _-]?found|not[ _-]?exist/i.test(message);
}

async function queryV2PayOrder({ tradeNo, outTradeNo }: { tradeNo?: string; outTradeNo: string }): Promise<V2PayQueryResult | null> {
  const config = getV2PayConfig();
  const params = {
    pid: config.pid,
    ...(tradeNo ? { trade_no: tradeNo } : { out_trade_no: outTradeNo }),
    timestamp: String(Math.floor(Date.now() / 1000)),
  };
  const signedParams = { ...params, sign: createV2PaySignature(params, config.merchantPrivateKey), sign_type: "RSA" };
  let response: Response;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    response = await fetch(`${config.apiBaseUrl}/api/pay/query`, {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded;charset=UTF-8" },
      body: new URLSearchParams(signedParams),
      cache: "no-store",
      signal: controller.signal,
    });
  } catch (error) {
    providerError(error instanceof DOMException && error.name === "AbortError" ? "V2Pay 查询请求超时" : "V2Pay 查询网络请求失败");
  } finally {
    clearTimeout(timeout);
  }

  const raw = await response.text();
  let result: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    result = parsed as Record<string, unknown>;
  } catch {
    providerError(raw.trimStart().startsWith("<") || response.headers.get("content-type")?.includes("text/html")
      ? "V2Pay 查询返回了 HTML 页面，请检查支付接口地址或反向代理"
      : "V2Pay 查询返回了无效数据");
  }
  if (String(result.sign_type || "").toUpperCase() !== "RSA" || !isV2PayTimestampFresh(String(result.timestamp || ""), Date.now(), config.timestampToleranceSeconds) || !verifyV2PaySignature(result, config.platformPublicKey)) {
    providerError("V2Pay 查询返回验签失败");
  }
  if (Number(result.code) !== 0) {
    const message = typeof result.msg === "string" ? result.msg : "";
    if (isV2PayOrderNotFound(message)) return null;
    providerError(message || `V2Pay 查询 HTTP ${response.status}`);
  }
  if (!response.ok) providerError(`V2Pay 查询 HTTP ${response.status}`);
  return {
    tradeNo: typeof result.trade_no === "string" ? result.trade_no : "",
    status: Number(result.status),
    moneyFen: typeof result.money === "string" ? parseV2PayMoney(result.money) : null,
  };
}

export async function createV2PayRequest(orderId: number, request?: Request): Promise<PaymentRequestResult> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      idempotencyToken: true,
      status: true,
      totalFen: true,
      paymentPayType: true,
      paymentPayInfo: true,
      paymentTradeNo: true,
      paymentCreatedAt: true,
    },
  });
  if (!order) throw new PaymentRequestError("NOT_FOUND", "订单不存在", 404);
  if (order.status !== "READY_PENDING_PAYMENT") throw new PaymentRequestError("PAYMENT_NOT_READY", "订单当前还不能支付", 409);
  if (order.totalFen <= 0) throw new PaymentRequestError("PAYMENT_NOT_REQUIRED", "该订单无需支付", 409);

  const active = inFlightPaymentRequests.get(orderId);
  if (active) return active;

  const pending = (async () => {
    const cached = getCachedPayment(order);
    if (hasPaymentAttempt(order)) {
      const existingProviderOrder = await queryV2PayOrder({ tradeNo: order.paymentTradeNo ?? undefined, outTradeNo: order.idempotencyToken });
      if (existingProviderOrder?.tradeNo && !order.paymentTradeNo) {
        await prisma.order.updateMany({
          where: { id: orderId, paymentPayType: { not: null }, paymentPayInfo: { not: Prisma.DbNull } },
          data: { paymentTradeNo: existingProviderOrder.tradeNo, paymentCreatedAt: new Date() },
        });
      }
      if (existingProviderOrder?.status === 1) {
        if (existingProviderOrder.moneyFen !== order.totalFen) {
          throw new PaymentRequestError("PAYMENT_AMOUNT_MISMATCH", "支付平台返回的金额与本地订单金额不一致，未确认支付，请重新发起支付", 409);
        }
        const now = new Date();
        await prisma.order.updateMany({
          where: { id: orderId, status: "READY_PENDING_PAYMENT" },
          data: { status: "COMPLETED", paidAt: now, completedAt: now },
        });
        throw new PaymentRequestError("PAYMENT_ALREADY_COMPLETED", "码支付平台显示该订单已经支付，本地订单已同步完成", 409);
      }
      if (existingProviderOrder?.status === 0) {
        if (cached && !isPaymentExpired(cached)) return cached;
        if (cached && isPaymentExpired(cached)) await cancelV2PayRequest(orderId);
        if (!cached) throw new PaymentRequestError("PAYMENT_INFO_INCOMPLETE", "本地已记录支付订单，但支付信息没有完整保存。为避免重复创建，系统不会重新下单，请关闭原支付订单后重试", 409);
      }
      if (!existingProviderOrder) await clearPaymentCache(orderId);
      else if (existingProviderOrder.status !== 0) throw new PaymentRequestError("PAYMENT_ORDER_NOT_RECREATED", "码支付平台已有该支付订单，但当前状态不能重新创建。为避免重复订单，请先关闭原支付订单后重试", 409);
    }
    const created = await createV2PayRequestFromProvider(orderId, request);
    const saved = await prisma.order.updateMany({
      where: { id: orderId, paymentPayType: null, paymentPayInfo: { equals: Prisma.DbNull } },
      data: {
        paymentPayType: created.payType,
        paymentPayInfo: toPaymentJson(created.payInfo),
        paymentTradeNo: created.tradeNo || null,
        paymentCreatedAt: new Date(),
      },
    });
    if (saved.count === 0) {
      const latest = await prisma.order.findUnique({
        where: { id: orderId },
        select: { paymentPayType: true, paymentPayInfo: true, paymentTradeNo: true, paymentCreatedAt: true },
      });
      const latestCached = latest && getCachedPayment(latest);
      if (latestCached) return latestCached;
    }
    return created;
  })();
  inFlightPaymentRequests.set(orderId, pending);
  try {
    return await pending;
  } finally {
    if (inFlightPaymentRequests.get(orderId) === pending) inFlightPaymentRequests.delete(orderId);
  }
}

async function clearPaymentCache(orderId: number) {
  await prisma.order.updateMany({
    where: { id: orderId },
    data: {
      paymentPayType: null,
      paymentPayInfo: Prisma.DbNull,
      paymentTradeNo: null,
      paymentCreatedAt: null,
    },
  });
}

function isV2PayOrderClosed(message: string) {
  return /订单不存在|订单已关闭|订单已过期|not[ _-]?found|closed|expired/i.test(message);
}

export async function cancelV2PayRequest(orderId: number) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { id: true, idempotencyToken: true, status: true, paymentPayType: true, paymentPayInfo: true, paymentTradeNo: true },
  });
  if (!order) throw new PaymentRequestError("NOT_FOUND", "订单不存在", 404);
  if (order.status !== "READY_PENDING_PAYMENT") return { cancelled: false };
  if (!order.paymentPayType && order.paymentPayInfo === null && !order.paymentTradeNo) return { cancelled: true };

  const config = getV2PayConfig();
  const params = {
    pid: config.pid,
    ...(order.paymentTradeNo ? { trade_no: order.paymentTradeNo } : { out_trade_no: order.idempotencyToken }),
    timestamp: String(Math.floor(Date.now() / 1000)),
  };
  const signedParams = { ...params, sign: createV2PaySignature(params, config.merchantPrivateKey), sign_type: "RSA" };
  let response: Response;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    response = await fetch(`${config.apiBaseUrl}/api/pay/close`, {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded;charset=UTF-8" },
      body: new URLSearchParams(signedParams),
      cache: "no-store",
      signal: controller.signal,
    });
  } catch (error) {
    providerError(error instanceof DOMException && error.name === "AbortError" ? "V2Pay 关闭订单请求超时" : "V2Pay 关闭订单网络请求失败");
  } finally {
    clearTimeout(timeout);
  }

  const raw = await response.text();
  let result: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    result = parsed as Record<string, unknown>;
  } catch {
    providerError(raw.trimStart().startsWith("<") || response.headers.get("content-type")?.includes("text/html")
      ? "V2Pay 关闭订单返回了 HTML 页面，请检查支付接口地址或反向代理"
      : "V2Pay 关闭订单返回了无效数据");
  }
  if (String(result.sign_type || "").toUpperCase() !== "RSA" || !isV2PayTimestampFresh(String(result.timestamp || ""), Date.now(), config.timestampToleranceSeconds) || !verifyV2PaySignature(result, config.platformPublicKey)) {
    providerError("V2Pay 关闭订单返回验签失败");
  }
  if (Number(result.code) !== 0) {
    const message = typeof result.msg === "string" ? result.msg : "";
    if (!isV2PayOrderClosed(message)) providerError(message || `V2Pay 关闭订单 HTTP ${response.status}`);
  }
  if (!response.ok) providerError(`V2Pay 关闭订单 HTTP ${response.status}`);
  await clearPaymentCache(orderId);
  return { cancelled: true };
}

export async function handleV2PayNotify(params: Record<string, string>) {
  const config = getV2PayConfig();
  if (params.pid !== config.pid || params.sign_type?.toUpperCase() !== "RSA" || !isV2PayTimestampFresh(params.timestamp, Date.now(), config.timestampToleranceSeconds) || !verifyV2PaySignature(params, config.platformPublicKey)) return false;
  if (params.trade_status !== "TRADE_SUCCESS") return false;

  const merchantOrderNo = params.out_trade_no?.trim();
  const paidFen = parseV2PayMoney(params.money);
  if (!merchantOrderNo || paidFen === null) return false;

  const order = /^\d+$/.test(merchantOrderNo)
    ? await prisma.order.findUnique({ where: { id: Number(merchantOrderNo) }, select: { id: true, idempotencyToken: true, paymentTradeNo: true, status: true, totalFen: true } })
    : await prisma.order.findUnique({ where: { idempotencyToken: merchantOrderNo }, select: { id: true, idempotencyToken: true, paymentTradeNo: true, status: true, totalFen: true } });
  if (!order || order.totalFen !== paidFen) return false;
  if (/^\d+$/.test(merchantOrderNo) && order.paymentTradeNo !== params.trade_no) return false;
  if (order.paymentTradeNo && order.paymentTradeNo !== params.trade_no) return false;
  const orderId = order.id;
  if (order.status === "COMPLETED") return true;
  if (order.status !== "READY_PENDING_PAYMENT") return false;

  const now = new Date();
  const updated = await prisma.order.updateMany({
    where: { id: orderId, status: "READY_PENDING_PAYMENT", totalFen: paidFen },
    data: { status: "COMPLETED", paidAt: now, completedAt: now },
  });
  if (updated.count === 1) return true;
  const latest = await prisma.order.findUnique({ where: { id: orderId }, select: { status: true } });
  return latest?.status === "COMPLETED";
}
