/* eslint-disable @next/next/no-img-element */
"use client";

import Link from "next/link";
import { ArrowLeft, CreditCard, ExternalLink, LoaderCircle, RefreshCw, ReceiptText, Timer, X } from "lucide-react";
import QRCode from "qrcode";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatMoney } from "@/lib/money";
import { historyV2Key, parseOrderHistoryV2 } from "@/lib/order-history";
import { orderStatusDescriptions, orderStatusLabels } from "@/lib/orders";
import { parsePaymentInfo } from "@/lib/payment-info";
import type { OrderDTO } from "@/lib/types";

type PaymentResponse = {
  payType?: string;
  payInfo?: unknown;
  tradeNo?: string;
  expiresAt?: string | null;
  mobilePaymentUrl?: string | null;
  error?: string;
};

type PaymentDetails = {
  payType: string;
  payInfo: unknown;
  tradeNo: string;
  expiresAt: number | null;
  mobilePaymentUrl: string | null;
};

function parsePaymentResponse(raw: string, status: number) {
  if (!raw.trim()) throw new Error(`支付接口返回空响应（HTTP ${status}），请检查开发服务器或反向代理。`);
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    return parsed as PaymentResponse;
  } catch {
    throw new Error(`支付接口返回了非 JSON 响应（HTTP ${status}），请检查支付服务地址或反向代理。`);
  }
}

function paymentTypeLabel(payType: string) {
  if (payType === "sms_forwarder") return "短信转发收款";
  if (payType === "qrcode") return "扫码支付";
  return payType;
}

function isMobileDevice() {
  return typeof navigator !== "undefined" && (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || window.matchMedia("(pointer: coarse)").matches);
}

function formatRemaining(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

function PaymentInstructions({ details, amountFen, onClose, onExpire, onOpenMobile }: {
  details: PaymentDetails;
  amountFen: number;
  onClose: () => void;
  onExpire: () => void;
  onOpenMobile: () => void;
}) {
  const { payType, payInfo, expiresAt, mobilePaymentUrl } = details;
  const display = useMemo(() => parsePaymentInfo(payInfo), [payInfo]);
  const [generatedQr, setGeneratedQr] = useState<{ payload: string; dataUrl: string } | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(() => expiresAt ? Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)) : null);
  const expirationNotified = useRef(false);
  const qrPayload = display.qr?.kind === "payload" ? display.qr.value : mobilePaymentUrl ?? "";

  useEffect(() => {
    if (!qrPayload) return;
    let active = true;
    void QRCode.toDataURL(qrPayload, { width: 240, margin: 2 })
      .then((dataUrl) => { if (active) setGeneratedQr({ payload: qrPayload, dataUrl }); })
      .catch(() => { if (active) setGeneratedQr({ payload: qrPayload, dataUrl: "" }); });
    return () => { active = false; };
  }, [qrPayload]);

  useEffect(() => {
    if (!expiresAt) return;
    const update = () => setRemainingSeconds(Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);

  const expired = remainingSeconds !== null && remainingSeconds <= 0;
  useEffect(() => {
    if (expired && !expirationNotified.current) {
      expirationNotified.current = true;
      onExpire();
    }
  }, [expired, onExpire]);

  const qrSource = display.qr?.kind === "image" ? display.qr.value : generatedQr?.payload === qrPayload ? generatedQr.dataUrl : "";
  return <div className="modal-backdrop sheet-backdrop payment-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="bottom-sheet payment-sheet" role="dialog" aria-modal="true" aria-labelledby="payment-sheet-title">
      <header className="payment-sheet-header">
        <div><h2 id="payment-sheet-title">{expired ? "支付已超时" : "请完成支付"}</h2><p>{expired ? "这个支付二维码已经失效，请重新获取。" : `${paymentTypeLabel(payType)}已准备好，请按下面信息完成付款。`}</p></div>
        <button type="button" className="payment-sheet-close" aria-label="关闭支付窗口" onClick={onClose}><X size={20} /></button>
      </header>
      {expired ? <div className="payment-expired"><Timer size={34} /><strong>支付二维码已过期</strong><p>为了避免使用旧的支付订单，请关闭窗口后重新点击支付。</p><button type="button" className="button primary" onClick={onClose}>关闭并重新获取</button></div> : <>
        {qrSource ? <div className="payment-qr"><img src={qrSource} alt="支付二维码" /></div> : <div className="payment-no-qr">支付二维码暂时不可用，请关闭后重新获取。</div>}
        <strong className="payment-amount">¥{formatMoney(amountFen)}</strong>
        {display.messages.slice(0, 2).map((message) => <p className="payment-message" key={message}>{message}</p>)}
        <p className="payment-message">请使用支付宝扫码，并按页面金额完成付款。</p>
        {remainingSeconds !== null && <div className="payment-countdown"><Timer size={16} />二维码有效期还剩 <strong>{formatRemaining(remainingSeconds)}</strong></div>}
        {mobilePaymentUrl && <button type="button" className="button payment-open-mobile" onClick={onOpenMobile}><ExternalLink size={17} />打开支付宝付款</button>}
      </>}
    </section>
  </div>;
}

export function OrderDetailClient({ id, initialOrder }: { id: number; initialOrder: OrderDTO | null }) {
  const [order, setOrder] = useState(initialOrder);
  const [missing, setMissing] = useState(!initialOrder);
  const [refreshing, setRefreshing] = useState(false);
  const [paying, setPaying] = useState(false);
  const [paymentError, setPaymentError] = useState("");
  const [paymentNotice, setPaymentNotice] = useState("");
  const [paymentDetails, setPaymentDetails] = useState<PaymentDetails | null>(null);
  const cancellationInFlight = useRef(false);
  const skipCancelOnExit = useRef(false);
  const cancelSent = useRef(false);

  const refresh = useCallback(async (manual = false) => {
    if (!Number.isInteger(id) || id < 1) return;
    if (manual) setRefreshing(true);
    try {
      const response = await fetch(`/api/orders/${id}`, { cache: "no-store" });
      if (response.status === 404) {
        setOrder(null); setMissing(true);
        const history = parseOrderHistoryV2(localStorage.getItem(historyV2Key));
        localStorage.setItem(historyV2Key, JSON.stringify({ version: 2, orderIds: history.orderIds.filter((value) => value !== id) }));
      } else if (response.ok) {
        const result = await response.json();
        setOrder(result.order);
        setMissing(false);
        if (result.order.status !== "READY_PENDING_PAYMENT") setPaymentDetails(null);
      }
    } finally { if (manual) setRefreshing(false); }
  }, [id]);

  const cancelPayment = useCallback(async () => {
    if (cancellationInFlight.current) return false;
    cancellationInFlight.current = true;
    cancelSent.current = true;
    try {
      const response = await fetch(`/api/orders/${id}/payment/cancel`, { method: "POST", cache: "no-store" });
      const result = parsePaymentResponse(await response.text(), response.status);
      if (!response.ok) throw new Error(result.error || "取消支付订单失败，请稍后重试");
      return true;
    } catch (reason) {
      cancelSent.current = false;
      setPaymentError(reason instanceof Error ? reason.message : "取消支付订单失败，请稍后重试");
      return false;
    } finally {
      cancellationInFlight.current = false;
    }
  }, [id]);

  const closePayment = useCallback(async () => {
    const cancelled = await cancelPayment();
    if (cancelled) {
      skipCancelOnExit.current = false;
      setPaymentDetails(null);
      setPaymentError("");
      setPaymentNotice("支付订单已取消，再次点击支付会重新获取二维码。");
    }
  }, [cancelPayment]);

  const expirePayment = useCallback(async () => {
    const cancelled = await cancelPayment();
    if (cancelled) {
      setPaymentDetails(null);
      setPaymentError("");
      setPaymentNotice("二维码已过期，请重新点击支付获取新的二维码。");
    }
  }, [cancelPayment]);

  const openMobilePayment = useCallback(() => {
    if (!paymentDetails?.mobilePaymentUrl) return;
    skipCancelOnExit.current = true;
    window.location.assign(paymentDetails.mobilePaymentUrl);
  }, [paymentDetails]);

  const notifyCancellationOnExit = useCallback(() => {
    if (cancelSent.current || skipCancelOnExit.current) return;
    cancelSent.current = true;
    const url = `/api/orders/${id}/payment/cancel`;
    if (!navigator.sendBeacon(url)) void fetch(url, { method: "POST", keepalive: true, cache: "no-store" }).catch(() => undefined);
  }, [id]);

  const handleHistoryExit = useCallback(() => {
    if (paymentDetails && order?.status === "READY_PENDING_PAYMENT") notifyCancellationOnExit();
  }, [notifyCancellationOnExit, order?.status, paymentDetails]);

  const startPayment = async () => {
    if (paying || !order || order.status !== "READY_PENDING_PAYMENT") return;
    setPaying(true); setPaymentError(""); setPaymentNotice("");
    setPaymentDetails(null); skipCancelOnExit.current = false; cancelSent.current = false;
    try {
      const response = await fetch(`/api/orders/${id}/payment`, { method: "POST", cache: "no-store" });
      const result = parsePaymentResponse(await response.text(), response.status);
      if (!response.ok) throw new Error(result.error || "发起支付失败，请稍后重试");
      if (!result.payType || !result.payInfo) throw new Error("支付平台未返回支付内容");

      const details: PaymentDetails = {
        payType: result.payType,
        payInfo: result.payInfo,
        tradeNo: result.tradeNo || "",
        expiresAt: result.expiresAt ? Date.parse(result.expiresAt) : null,
        mobilePaymentUrl: result.mobilePaymentUrl || null,
      };
      setPaymentDetails(details);
      setPaying(false);

      if (typeof result.payInfo === "string" && ["jump", "identity", "urlscheme"].includes(result.payType)) {
        skipCancelOnExit.current = true;
        window.location.assign(result.payInfo);
      } else if (typeof result.payInfo === "string" && result.payType === "html") {
        skipCancelOnExit.current = true;
        document.open(); document.write(result.payInfo); document.close();
      } else if (isMobileDevice() && details.mobilePaymentUrl) {
        skipCancelOnExit.current = true;
        window.location.assign(details.mobilePaymentUrl);
      }
    } catch (reason) {
      setPaymentError(reason instanceof Error ? reason.message : "发起支付失败，请稍后重试");
      setPaying(false);
    }
  };

  useEffect(() => {
    if (missing) return;
    const timer = window.setInterval(() => void refresh(), 5000);
    return () => window.clearInterval(timer);
  }, [refresh, missing]);

  useEffect(() => {
    const handleExit = () => {
      if (paymentDetails && order?.status === "READY_PENDING_PAYMENT") notifyCancellationOnExit();
    };
    window.addEventListener("pagehide", handleExit);
    window.addEventListener("beforeunload", handleExit);
    return () => {
      window.removeEventListener("pagehide", handleExit);
      window.removeEventListener("beforeunload", handleExit);
    };
  }, [notifyCancellationOnExit, order?.status, paymentDetails]);

  if (missing || !order) return <main className="order-detail-page"><header className="checkout-header"><Link href="/history"><ArrowLeft /></Link><h1>订单详情</h1><span /></header><section className="checkout-blocked"><ReceiptText size={54} /><h2>订单已删除或不存在</h2><Link href="/history">返回订单历史</Link></section></main>;
  return <main className="order-detail-page">
    <header className="checkout-header"><Link href="/history" aria-label="返回" onClick={handleHistoryExit}><ArrowLeft /></Link><h1>订单详情</h1><button aria-label="刷新" onClick={() => void refresh(true)} disabled={refreshing}><RefreshCw className={refreshing ? "spin" : ""} /></button></header>
    <section className={`order-status-hero status-${order.status.toLowerCase()}`}><span>订单号</span><h2>#{order.id}</h2><strong>{orderStatusLabels[order.status]}</strong><p>{orderStatusDescriptions[order.status]}</p><time>{new Date(order.createdAt).toLocaleString("zh-CN", { hour12: false })}</time></section>
    <section className="checkout-card checkout-items order-items"><h2>商品清单</h2>{order.items.map((item) => <article className={item.imageUrl ? "" : "no-image"} key={item.id}>{item.imageUrl && <img src={item.imageUrl} alt="" />}<div><h3>{item.productName}</h3>{item.optionsText && <p>{item.optionsText}</p>}<span>× {item.quantity}</span></div><strong>¥{formatMoney(item.lineTotalFen)}</strong></article>)}</section>
    <section className="checkout-card checkout-price"><dl><div><dt>商品原价</dt><dd>¥{formatMoney(order.subtotalFen)}</dd></div>{order.discountFen > 0 && <div className="checkout-discount"><dt>满{formatMoney(order.promotionThresholdFen ?? 0)}减{formatMoney(order.promotionDiscountFen ?? order.discountFen)}</dt><dd>-¥{formatMoney(order.discountFen)}</dd></div>}<div className="checkout-final"><dt>订单合计</dt><dd>¥{formatMoney(order.totalFen)}</dd></div></dl></section>
    {order.status === "READY_PENDING_PAYMENT" && <>
      <section className="checkout-card payment-card"><div><h2>订单待支付</h2><p>商家已出餐，请完成在线支付。</p></div><button className="button primary" onClick={() => void startPayment()} disabled={paying}>{paying ? <LoaderCircle className="spin" size={17} /> : <CreditCard size={17} />}{paying ? "正在准备支付" : paymentDetails ? "查看支付信息" : `立即支付 ¥${formatMoney(order.totalFen)}`}</button>{paymentError && <p className="error-text">{paymentError}</p>}{paymentNotice && <p className="payment-notice">{paymentNotice}</p>}</section>
      {paymentDetails && <PaymentInstructions details={paymentDetails} amountFen={order.totalFen} onClose={() => void closePayment()} onExpire={() => void expirePayment()} onOpenMobile={openMobilePayment} />}
    </>}
    <p className="order-poll-note">订单状态每 5 秒自动更新</p>
  </main>;
}
