"use client";

import Link from "next/link";
import { ArrowLeft, LoaderCircle, ReceiptText } from "lucide-react";
import { useEffect, useState } from "react";
import { formatMoney } from "@/lib/money";
import { historyV1Key, historyV2Key, parseLegacyOrderHistory, parseOrderHistoryV2 } from "@/lib/order-history";
import { orderStatusLabels } from "@/lib/orders";
import type { LocalOrderHistoryV1, OrderDTO } from "@/lib/types";

export default function HistoryPage() {
  const [orders, setOrders] = useState<OrderDTO[]>([]);
  const [legacy, setLegacy] = useState<LocalOrderHistoryV1["orders"]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const history = parseOrderHistoryV2(localStorage.getItem(historyV2Key));
    const legacyOrders = parseLegacyOrderHistory(localStorage.getItem(historyV1Key)).orders;
    const timer = window.setTimeout(() => setLegacy(legacyOrders), 0);
    if (!history.orderIds.length) { window.setTimeout(() => setLoading(false), 0); return () => window.clearTimeout(timer); }
    fetch("/api/orders/lookup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids: history.orderIds }) })
      .then((response) => response.json()).then((result) => {
        const found = (result.orders ?? []) as OrderDTO[];
        found.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
        setOrders(found);
        localStorage.setItem(historyV2Key, JSON.stringify({ version: 2, orderIds: found.map((order) => order.id) }));
      }).finally(() => setLoading(false));
    return () => window.clearTimeout(timer);
  }, []);
  const empty = !loading && orders.length === 0 && legacy.length === 0;
  return <main className="history-page">
    <header className="history-header"><Link href="/" aria-label="返回"><ArrowLeft /></Link><h1>历史订单</h1><span /></header>
    {loading ? <section className="history-empty"><LoaderCircle className="spin" />正在同步订单…</section> : empty ? <section className="history-empty"><ReceiptText size={56} /><h2>暂无历史订单</h2><p>提交订单后，可以在这里查看商家的处理进度。</p><Link href="/" className="history-button">去看看商品</Link></section> : <section className="history-list">
      {orders.map((order) => <Link className="history-order" href={`/orders/${order.id}`} key={order.id}><div><strong>#{order.id}</strong><span className="history-status">{orderStatusLabels[order.status]}</span></div><p>{order.items.map((item) => `${item.productName} ×${item.quantity}`).join("、")}</p><footer><time>{new Date(order.createdAt).toLocaleString("zh-CN", { hour12: false })}</time><b>¥{formatMoney(order.totalFen)}</b></footer></Link>)}
      {legacy.map((order) => <article key={order.id}><div><strong>本地旧订单</strong><span>{new Date(order.createdAt).toLocaleString("zh-CN")}</span></div><p>{order.lines.map((line) => `${line.productName} ×${line.quantity}`).join("、")}</p><b>¥{formatMoney(order.totalFen)}</b></article>)}
    </section>}
  </main>;
}
