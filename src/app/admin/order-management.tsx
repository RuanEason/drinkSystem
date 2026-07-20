"use client";

import { Bell, ChevronLeft, LoaderCircle, RefreshCw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatMoney } from "@/lib/money";
import { orderAdvanceLabel, orderStatusLabels, previousOrderStatus } from "@/lib/orders";
import type { OrderDTO } from "@/lib/types";

type OrderResponse = { active: OrderDTO[]; completed: OrderDTO[]; pendingCount: number };
const empty: OrderResponse = { active: [], completed: [], pendingCount: 0 };

export function OrderManagement({ onPendingCount }: { onPendingCount: (count: number) => void }) {
  const [data, setData] = useState(empty);
  const [scope, setScope] = useState<"active" | "completed">("active");
  const [loading, setLoading] = useState(true);
  const [actingId, setActingId] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const initialized = useRef(false);
  const knownPending = useRef(new Set<number>());

  const beep = () => {
    try {
      const AudioContextClass = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextClass) return;
      const context = new AudioContextClass(); const oscillator = context.createOscillator(); const gain = context.createGain();
      oscillator.frequency.value = 880; gain.gain.setValueAtTime(.08, context.currentTime); gain.gain.exponentialRampToValueAtTime(.001, context.currentTime + .22);
      oscillator.connect(gain); gain.connect(context.destination); oscillator.start(); oscillator.stop(context.currentTime + .22);
    } catch { /* visual notice remains available */ }
  };
  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/orders", { cache: "no-store" });
      if (!response.ok) return;
      const next = await response.json() as OrderResponse;
      const nextPending = new Set(next.active.filter((order) => order.status === "PENDING_CONFIRMATION").map((order) => order.id));
      if (initialized.current && [...nextPending].some((id) => !knownPending.current.has(id))) { setNotice("收到新订单，请及时确认"); beep(); }
      knownPending.current = nextPending; initialized.current = true;
      setData(next); onPendingCount(next.pendingCount);
    } finally { setLoading(false); }
  }, [onPendingCount]);
  useEffect(() => { void refresh(); const timer = window.setInterval(() => void refresh(), 5000); return () => window.clearInterval(timer); }, [refresh]);
  useEffect(() => { if (!notice) return; const timer = window.setTimeout(() => setNotice(""), 3500); return () => clearTimeout(timer); }, [notice]);

  const changeStatus = async (id: number, direction: "advance" | "rollback") => {
    setActingId(id);
    try {
      const response = await fetch(`/api/admin/orders/${id}/status`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ direction }) });
      const result = await response.json(); if (!response.ok) setNotice(result.error || "操作失败"); else await refresh();
    } finally { setActingId(null); }
  };
  const remove = async (id: number) => {
    if (!window.confirm(`确定永久删除订单 #${id} 吗？删除后顾客端将无法再查看。`)) return;
    setActingId(id);
    try { const response = await fetch(`/api/admin/orders/${id}`, { method: "DELETE" }); const result = await response.json(); if (!response.ok) setNotice(result.error || "删除失败"); else await refresh(); }
    finally { setActingId(null); }
  };
  const orders = scope === "active" ? data.active : data.completed;
  return <section className="admin-card order-management">
    <div className="section-title"><div><h2>订单处理</h2><p>页面每 5 秒自动刷新；订单状态只能按顺序推进或退回一步。</p></div><button className="button secondary" onClick={() => void refresh()}><RefreshCw size={16} />刷新</button></div>
    <div className="order-scope-tabs"><button className={scope === "active" ? "active" : ""} onClick={() => setScope("active")}>进行中 <span>{data.active.length}</span></button><button className={scope === "completed" ? "active" : ""} onClick={() => setScope("completed")}>已完成 <span>{data.completed.length}</span></button></div>
    {notice && <div className="admin-order-notice"><Bell size={18} />{notice}</div>}
    {loading ? <div className="empty-admin"><LoaderCircle className="spin" /> 正在读取订单</div> : orders.length === 0 ? <div className="empty-admin">{scope === "active" ? "暂无进行中的订单" : "暂无已完成订单"}</div> : <div className="admin-order-grid">{orders.map((order) => {
      const rollback = previousOrderStatus(order.status, order.totalFen);
      return <article className={`admin-order-card admin-order-${order.status.toLowerCase()}`} key={order.id}>
        <header><div><strong>#{order.id}</strong><time>{new Date(order.createdAt).toLocaleString("zh-CN", { hour12: false })}</time></div><span>{orderStatusLabels[order.status]}</span></header>
        <div className="admin-order-items">{order.items.map((item) => <div key={item.id}><span><b>{item.productName}</b>{item.optionsText && <small>{item.optionsText}</small>}</span><em>×{item.quantity}</em><strong>¥{formatMoney(item.lineTotalFen)}</strong></div>)}</div>
        <dl><div><dt>商品原价</dt><dd>¥{formatMoney(order.subtotalFen)}</dd></div>{order.discountFen > 0 && <div className="discount"><dt>满减优惠</dt><dd>-¥{formatMoney(order.discountFen)}</dd></div>}<div className="admin-order-total"><dt>实付</dt><dd>¥{formatMoney(order.totalFen)}</dd></div></dl>
        <footer>{rollback && <button className="order-rollback" disabled={actingId === order.id} onClick={() => void changeStatus(order.id, "rollback")}><ChevronLeft size={13} />退回上一步</button>}{order.status !== "COMPLETED" && order.status !== "READY_PENDING_PAYMENT" && <button className="button primary order-advance" disabled={actingId === order.id} onClick={() => void changeStatus(order.id, "advance")}>{actingId === order.id && <LoaderCircle className="spin" size={16} />}{orderAdvanceLabel(order.status, order.totalFen)}</button>}{order.status === "READY_PENDING_PAYMENT" && <span className="order-payment-wait">等待顾客在线支付</span>}{order.status === "COMPLETED" && <button className="order-delete" disabled={actingId === order.id} onClick={() => void remove(order.id)}><Trash2 size={13} />删除订单</button>}</footer>
      </article>;
    })}</div>}
  </section>;
}
