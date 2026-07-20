/* eslint-disable @next/next/no-img-element */
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, LoaderCircle, ShoppingBag } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { parseCartState } from "@/lib/cart";
import { calculatePrice, formatMoney } from "@/lib/money";
import { addOrderToHistory, historyV2Key } from "@/lib/order-history";
import type { CartStateV1, StorefrontDTO } from "@/lib/types";

const cartKey = "order-system:cart:v1";
const tokenKey = "order-system:checkout-token";

function createCheckoutToken() {
  if (typeof globalThis.crypto?.randomUUID === "function") return globalThis.crypto.randomUUID();
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

export function CheckoutClient({ data, business }: { data: StorefrontDTO | null; business: { open: boolean; message: string } }) {
  const router = useRouter();
  const [cart, setCart] = useState<CartStateV1 | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { const timer = window.setTimeout(() => setCart(parseCartState(localStorage.getItem(cartKey))), 0); return () => window.clearTimeout(timer); }, []);
  const subtotalFen = useMemo(() => cart?.lines.reduce((sum, line) => sum + line.unitPriceFen * line.quantity, 0) ?? 0, [cart]);
  const price = calculatePrice(subtotalFen, data?.promotions ?? [], data?.shop.minOrderFen ?? 0);
  const blocked = !data ? "店铺尚未初始化" : !business.open ? business.message : !cart?.lines.length ? "购物车为空" : !price.reachedMinimum ? `还差 ¥${formatMoney(price.remainingFen)} 起送` : "";

  const submit = async () => {
    if (!cart || blocked || submitting) return;
    setSubmitting(true); setError("");
    try {
      let token = sessionStorage.getItem(tokenKey);
      if (!token) { token = createCheckoutToken(); sessionStorage.setItem(tokenKey, token); }
      const response = await fetch("/api/orders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({
        clientToken: token,
        lines: cart.lines.map((line) => ({ productId: line.productId, optionItemIds: line.options.map((option) => option.itemId), quantity: line.quantity, expectedUnitPriceFen: line.unitPriceFen })),
      }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "订单提交失败");
      localStorage.removeItem(cartKey);
      localStorage.setItem(historyV2Key, JSON.stringify(addOrderToHistory(localStorage.getItem(historyV2Key), result.order.id)));
      sessionStorage.removeItem(tokenKey);
      router.replace(`/orders/${result.order.id}`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "订单提交失败"); setSubmitting(false); }
  };

  return <main className="checkout-page" style={{ "--theme": data?.shop.themeColor ?? "#22c55e" } as React.CSSProperties}>
    <header className="checkout-header"><Link href="/" aria-label="返回点餐"><ArrowLeft /></Link><h1>确认订单</h1><span /></header>
    {!cart ? <div className="checkout-loading"><LoaderCircle className="spin" />正在读取购物车…</div> : blocked ? <section className="checkout-blocked"><ShoppingBag size={52} /><h2>{blocked}</h2><p>请返回菜单确认商品后再提交订单。</p><Link href="/">返回点餐</Link></section> : <>
      <section className="checkout-card checkout-shop"><h2>{data!.shop.name}</h2><span>商品清单</span></section>
      <section className="checkout-card checkout-items">{cart.lines.map((line) => <article className={line.imageUrl ? "" : "no-image"} key={line.key}>{line.imageUrl && <img src={line.imageUrl} alt="" />}<div><h3>{line.productName}</h3>{line.options.length > 0 && <p>{line.options.map((option) => option.itemName).join("、")}</p>}<span>× {line.quantity}</span></div><strong>¥{formatMoney(line.unitPriceFen * line.quantity)}</strong></article>)}</section>
      <section className="checkout-card checkout-price"><dl><div><dt>商品原价</dt><dd>¥{formatMoney(price.subtotalFen)}</dd></div>{price.promotion && <div className="checkout-discount"><dt>满{formatMoney(price.promotion.thresholdFen)}减{formatMoney(price.promotion.discountFen)}</dt><dd>-¥{formatMoney(price.discountFen)}</dd></div>}<div className="checkout-final"><dt>合计</dt><dd>¥{formatMoney(price.totalFen)}</dd></div></dl></section>
      {error && <div className="checkout-error">{error}<Link href="/">返回购物车确认</Link></div>}
      <footer className="checkout-footer"><div><span>合计</span><strong>¥{formatMoney(price.totalFen)}</strong></div><button disabled={submitting} onClick={submit}>{submitting && <LoaderCircle className="spin" size={18} />}{submitting ? "提交中…" : "提交订单"}</button></footer>
    </>}
  </main>;
}
