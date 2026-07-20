/* eslint-disable @next/next/no-img-element */
"use client";

import Link from "next/link";
import { ArrowLeft, CreditCard, LoaderCircle, RefreshCw, ReceiptText } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { formatMoney } from "@/lib/money";
import { historyV2Key, parseOrderHistoryV2 } from "@/lib/order-history";
import { orderStatusDescriptions, orderStatusLabels } from "@/lib/orders";
import type { OrderDTO } from "@/lib/types";

export function OrderDetailClient({ id, initialOrder }: { id: number; initialOrder: OrderDTO | null }) {
  const [order, setOrder] = useState(initialOrder);
  const [missing, setMissing] = useState(!initialOrder);
  const [refreshing, setRefreshing] = useState(false);
  const [paying, setPaying] = useState(false);
  const [paymentError, setPaymentError] = useState("");
  const refresh = useCallback(async (manual = false) => {
    if (!Number.isInteger(id) || id < 1) return;
    if (manual) setRefreshing(true);
    try {
      const response = await fetch(`/api/orders/${id}`, { cache: "no-store" });
      if (response.status === 404) {
        setOrder(null); setMissing(true);
        const history = parseOrderHistoryV2(localStorage.getItem(historyV2Key));
        localStorage.setItem(historyV2Key, JSON.stringify({ version: 2, orderIds: history.orderIds.filter((value) => value !== id) }));
      } else if (response.ok) { const result = await response.json(); setOrder(result.order); setMissing(false); }
    } finally { if (manual) setRefreshing(false); }
  }, [id]);
  const startPayment = async () => {
    if (paying || !order || order.status !== "READY_PENDING_PAYMENT") return;
    setPaying(true); setPaymentError("");
    try {
      const response = await fetch(`/api/orders/${id}/payment`, { method: "POST", cache: "no-store" });
      const result = await response.json() as { payType?: string; payInfo?: string; error?: string };
      if (!response.ok) throw new Error(result.error || "发起支付失败，请稍后重试");
      if (!result.payType || !result.payInfo) throw new Error("支付平台未返回支付内容");
      if (["jump", "identity", "urlscheme"].includes(result.payType)) {
        window.location.assign(result.payInfo);
      } else if (result.payType === "html") {
        document.open(); document.write(result.payInfo); document.close();
      } else if (result.payType === "qrcode" && /^(https?:\/\/|weixin:\/\/|alipays?:\/\/|mqqapi:)/i.test(result.payInfo)) {
        window.location.assign(result.payInfo);
      } else {
        throw new Error(`当前支付方式返回了 ${result.payType}，请将 V2PAY_METHOD 设置为 h5`);
      }
    } catch (reason) {
      setPaymentError(reason instanceof Error ? reason.message : "发起支付失败，请稍后重试");
      setPaying(false);
    }
  };
  useEffect(() => { if (missing) return; const timer = window.setInterval(() => void refresh(), 5000); return () => window.clearInterval(timer); }, [refresh, missing]);

  if (missing || !order) return <main className="order-detail-page"><header className="checkout-header"><Link href="/history"><ArrowLeft /></Link><h1>订单详情</h1><span /></header><section className="checkout-blocked"><ReceiptText size={54} /><h2>订单已删除或不存在</h2><Link href="/history">返回历史订单</Link></section></main>;
  return <main className="order-detail-page">
    <header className="checkout-header"><Link href="/history" aria-label="返回"><ArrowLeft /></Link><h1>订单详情</h1><button aria-label="刷新" onClick={() => void refresh(true)} disabled={refreshing}><RefreshCw className={refreshing ? "spin" : ""} /></button></header>
    <section className={`order-status-hero status-${order.status.toLowerCase()}`}><span>订单号</span><h2>#{order.id}</h2><strong>{orderStatusLabels[order.status]}</strong><p>{orderStatusDescriptions[order.status]}</p><time>{new Date(order.createdAt).toLocaleString("zh-CN", { hour12: false })}</time></section>
    <section className="checkout-card checkout-items order-items"><h2>商品清单</h2>{order.items.map((item) => <article className={item.imageUrl ? "" : "no-image"} key={item.id}>{item.imageUrl && <img src={item.imageUrl} alt="" />}<div><h3>{item.productName}</h3>{item.optionsText && <p>{item.optionsText}</p>}<span>× {item.quantity}</span></div><strong>¥{formatMoney(item.lineTotalFen)}</strong></article>)}</section>
    <section className="checkout-card checkout-price"><dl><div><dt>商品原价</dt><dd>¥{formatMoney(order.subtotalFen)}</dd></div>{order.discountFen > 0 && <div className="checkout-discount"><dt>满{formatMoney(order.promotionThresholdFen ?? 0)}减{formatMoney(order.promotionDiscountFen ?? order.discountFen)}</dt><dd>-¥{formatMoney(order.discountFen)}</dd></div>}<div className="checkout-final"><dt>订单合计</dt><dd>¥{formatMoney(order.totalFen)}</dd></div></dl></section>
    {order.status === "READY_PENDING_PAYMENT" && <section className="checkout-card payment-card"><div><h2>订单待支付</h2><p>商家已出餐，请完成在线支付。</p></div><button className="button primary" onClick={() => void startPayment()} disabled={paying}>{paying ? <LoaderCircle className="spin" size={17} /> : <CreditCard size={17} />}{paying ? "正在跳转支付" : `立即支付 ¥${formatMoney(order.totalFen)}`}</button>{paymentError && <p className="error-text">{paymentError}</p>}</section>}
    <p className="order-poll-note">订单状态每 5 秒自动更新</p>
  </main>;
}
