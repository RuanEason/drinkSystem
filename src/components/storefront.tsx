/* eslint-disable @next/next/no-img-element */
"use client";

import Link from "next/link";
import { Check, ChevronDown, ChevronUp, Clock3, History, Minus, Plus, Search, ShoppingBag, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CartLine, CartOptionSnapshot, CartStateV1, OptionGroupDTO, ProductDTO, StorefrontDTO } from "@/lib/types";
import { calculatePrice, formatMoney } from "@/lib/money";
import { makeCartLineKey, mergeCartLine, parseCartState, validateOptionSelection } from "@/lib/cart";

const cartKey = "order-system:cart:v1";
const emptyCart: CartStateV1 = { version: 1, lines: [], updatedAt: new Date(0).toISOString() };
type Overlay = "search" | "detail" | "spec" | "cart" | "price" | null;

export function Storefront({ data, business }: { data: StorefrontDTO | null; business: { open: boolean; message: string } }) {
  if (!data) return <EmptyStorefront message={business.message} />;
  return <LiveStorefront data={data} business={business} />;
}

function EmptyStorefront({ message }: { message: string }) {
  return <main className="storefront-frame empty-storefront" style={{ "--theme": "#22c55e" } as React.CSSProperties}>
    <div className="store-blur"><div className="empty-banner" /><section className="merchant-card"><div className="empty-avatar" /><div><h1>尚未初始化的店铺</h1><p>欢迎使用移动点餐系统</p></div></section><div className="menu-placeholder"><aside>{[1,2,3,4,5].map((i) => <span key={i} />)}</aside><section>{[1,2,3,4].map((i) => <article key={i} />)}</section></div></div>
    <ClosedOverlay message={message} />
  </main>;
}

function LiveStorefront({ data, business }: { data: StorefrontDTO; business: { open: boolean; message: string } }) {
  const categories = useMemo(() => data.categories.filter((category) => category.enabled).map((category) => ({ ...category, products: category.products.filter((product) => product.enabled) })).filter((category) => category.products.length), [data.categories]);
  const products = useMemo(() => categories.flatMap((category) => category.products), [categories]);
  const uniqueProducts = useMemo(() => [...new Map(products.map((product) => [product.id, product])).values()], [products]);
  const productMap = useMemo(() => new Map(uniqueProducts.map((product) => [product.id, product])), [uniqueProducts]);
  const [cart, setCart] = useState<CartStateV1>(emptyCart);
  const [hydrated, setHydrated] = useState(false);
  const [notice, setNotice] = useState("");
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [selectedProduct, setSelectedProduct] = useState<ProductDTO | null>(null);
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState(categories[0]?.id ?? "");
  const categoryRefs = useRef(new Map<string, HTMLElement>());
  const navRefs = useRef(new Map<string, HTMLButtonElement>());

  useEffect(() => {
    try {
      const raw = localStorage.getItem(cartKey);
      const parsedCount = raw ? ((JSON.parse(raw) as Partial<CartStateV1>).lines?.length ?? 0) : 0;
      const parsed = parseCartState(raw, new Set(productMap.keys()));
      window.setTimeout(() => {
        setCart({ ...parsed, updatedAt: new Date().toISOString() });
        if (parsed.lines.length !== parsedCount) setNotice("菜单已更新，已移除下架商品");
      }, 0);
    } catch { window.setTimeout(() => setCart(emptyCart), 0); }
    window.setTimeout(() => setHydrated(true), 0);
  }, [productMap]);

  useEffect(() => { if (hydrated) localStorage.setItem(cartKey, JSON.stringify(cart)); }, [cart, hydrated]);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(""), 2600); return () => clearTimeout(timer); }, [notice]);
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (visible?.target.id.startsWith("category-")) setActiveCategory(visible.target.id.replace("category-", ""));
    }, { rootMargin: "-110px 0px -65% 0px", threshold: [0, 0.05] });
    categoryRefs.current.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [categories]);
  useEffect(() => { navRefs.current.get(activeCategory)?.scrollIntoView({ block: "nearest" }); }, [activeCategory]);
  useEffect(() => {
    if (!overlay) return;
    const before = document.body.style.overflow; document.body.style.overflow = "hidden";
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setOverlay(null); };
    window.addEventListener("keydown", close);
    return () => { document.body.style.overflow = before; window.removeEventListener("keydown", close); };
  }, [overlay]);

  const subtotalFen = cart.lines.reduce((sum, line) => sum + line.unitPriceFen * line.quantity, 0);
  const price = calculatePrice(subtotalFen, data.promotions, data.shop.minOrderFen);
  const itemCount = cart.lines.reduce((sum, line) => sum + line.quantity, 0);
  const updateCart = useCallback((updater: (lines: CartLine[]) => CartLine[]) => setCart((value) => ({ version: 1, lines: updater(value.lines), updatedAt: new Date().toISOString() })), []);
  const addLine = useCallback((product: ProductDTO, options: CartOptionSnapshot[] = [], quantity = 1) => {
    const key = makeCartLineKey(product.id, options.map((option) => option.itemId));
    const unitPriceFen = product.basePriceFen + options.reduce((sum, option) => sum + option.priceDeltaFen, 0);
    updateCart((lines) => {
      return mergeCartLine(lines, { key, productId: product.id, productName: product.name, imageUrl: product.imageUrl, basePriceFen: product.basePriceFen, unitPriceFen, options, quantity });
    });
    setNotice("已加入购物车");
  }, [updateCart]);
  const changeQuantity = (key: string, delta: number) => updateCart((lines) => lines.map((line) => line.key === key ? { ...line, quantity: line.quantity + delta } : line).filter((line) => line.quantity > 0));
  const openProduct = (product: ProductDTO, target: "detail" | "spec") => { setSelectedProduct(product); setOverlay(target); };
  const scrollCategory = (id: string) => { setActiveCategory(id); categoryRefs.current.get(id)?.scrollIntoView({ behavior: "smooth", block: "start" }); };
  const results = query.trim() ? uniqueProducts.filter((product) => product.name.toLowerCase().includes(query.trim().toLowerCase()) || categories.some((category) => product.categoryIds.includes(category.id) && category.name.toLowerCase().includes(query.trim().toLowerCase()))) : uniqueProducts;

  return <main className="storefront-frame" style={{ "--theme": data.shop.themeColor } as React.CSSProperties}>
    <div className={!business.open ? "store-blur" : ""}>
      <header className="customer-topbar"><Link href="/history"><History size={22} /><span>历史订单</span></Link><button aria-label="搜索" onClick={() => setOverlay("search")}><Search size={28} /></button></header>
      {data.shop.bannerUrl && <section className="shop-banner"><img src={data.shop.bannerUrl} alt="店铺 Banner" /><div className="banner-tint" /></section>}
      <section className="merchant-card">
        <div className="merchant-main">{data.shop.avatarUrl && <img src={data.shop.avatarUrl} alt="店铺头像" className="merchant-avatar" />}<div><h1>{data.shop.name}</h1><span className="delivery-pill">营业</span></div></div>
        {data.promotions.some((item) => item.enabled) && <div className="promotion-chips">{data.promotions.filter((item) => item.enabled).map((item) => <span key={item.id}>满{formatMoney(item.thresholdFen)}减{formatMoney(item.discountFen)}</span>)}</div>}
        {data.shop.intro && <p className="shop-intro">{data.shop.intro}</p>}
      </section>
      <section className="order-tab"><strong>点菜</strong></section>
      <div className="warm-tip"><span />温馨提示：请适量点餐<span /></div>
      {categories.length ? <section className="menu-layout">
        <aside className="category-nav">{categories.map((category) => <button ref={(node) => { if (node) navRefs.current.set(category.id, node); }} key={category.id} className={activeCategory === category.id ? "active" : ""} onClick={() => scrollCategory(category.id)}>{category.name}</button>)}</aside>
        <div className="product-column">{categories.map((category) => <section id={`category-${category.id}`} ref={(node) => { if (node) categoryRefs.current.set(category.id, node); }} className="product-group" key={category.id}><h2>{category.name}</h2>{category.products.map((product) => <ProductCard key={product.id} product={product} quantity={cart.lines.filter((line) => line.productId === product.id).reduce((sum, line) => sum + line.quantity, 0)} onDetail={() => openProduct(product, "detail")} onAdd={() => product.optionGroups.length ? openProduct(product, "spec") : addLine(product)} />)}</section>)}</div>
      </section> : <div className="menu-empty"><ShoppingBag size={42} /><h2>暂无可点商品</h2><p>商家正在准备菜单</p></div>}
    </div>
    {!business.open && <ClosedOverlay message={business.message} />}
    {notice && <div className="toast">{notice}</div>}
    {itemCount > 0 && <CartBar count={itemCount} price={price} shopOpen={business.open} onCart={() => setOverlay("cart")} onPrice={() => setOverlay("price")} />}
    {overlay === "search" && <SearchOverlay query={query} setQuery={setQuery} results={results} onClose={() => setOverlay(null)} onSelect={(product) => openProduct(product, "detail")} />}
    {overlay === "detail" && selectedProduct && <ProductDetail product={selectedProduct} onClose={() => setOverlay(null)} onAdd={() => selectedProduct.optionGroups.length ? setOverlay("spec") : addLine(selectedProduct)} />}
    {overlay === "spec" && selectedProduct && <SpecModal product={selectedProduct} onClose={() => setOverlay(null)} onConfirm={(options, quantity) => { addLine(selectedProduct, options, quantity); setOverlay(null); }} />}
    {overlay === "cart" && <CartDrawer lines={cart.lines} onClose={() => setOverlay(null)} onClear={() => updateCart(() => [])} onChange={changeQuantity} />}
    {overlay === "price" && <PriceDrawer price={price} onClose={() => setOverlay(null)} />}
  </main>;
}

function ClosedOverlay({ message }: { message: string }) { return <div className="closed-overlay"><Clock3 size={34} /><strong>{message}</strong><span>请稍后再来看看</span></div>; }

function ProductCard({ product, quantity, onDetail, onAdd }: { product: ProductDTO; quantity: number; onDetail: () => void; onAdd: () => void }) {
  return <article className={`product-card ${product.imageUrl ? "" : "no-image"}`}>
    <button className="product-main" onClick={onDetail}>{product.imageUrl && <img src={product.imageUrl} alt={product.name} />}<div className="product-copy"><h3>{product.name}</h3>{product.description && <p>{product.description}</p>}<strong>¥{formatMoney(product.basePriceFen)}{product.optionGroups.length ? <small>起</small> : null}</strong></div></button>
    <button className={product.optionGroups.length ? "spec-button" : "add-button"} onClick={onAdd}>{product.optionGroups.length ? "选规格" : <Plus size={22} />}{quantity > 0 && <b>{quantity}</b>}</button>
  </article>;
}

function CartBar({ count, price, shopOpen, onCart, onPrice }: { count: number; price: ReturnType<typeof calculatePrice>; shopOpen: boolean; onCart: () => void; onPrice: () => void }) {
  const canCheckout = price.reachedMinimum && shopOpen;
  return <div className="cart-bar-wrap"><div className="cart-bar">
    <button className="cart-icon" onClick={onCart}><ShoppingBag /><b>{count}</b></button>
    <button className="cart-total" onClick={onPrice}><strong>¥{formatMoney(price.totalFen)}</strong>{price.discountFen > 0 && <span>共减¥{formatMoney(price.discountFen)} <ChevronUp size={14} /></span>}</button>
    {canCheckout ? <Link className="checkout-button ready" href="/checkout">去结算</Link> : <button className="checkout-button" disabled>{price.reachedMinimum ? "店铺休息中" : `差¥${formatMoney(price.remainingFen)}起送`}</button>}
  </div></div>;
}

function Backdrop({ children, onClose, sheet = false }: { children: React.ReactNode; onClose: () => void; sheet?: boolean }) {
  return <div className={`modal-backdrop ${sheet ? "sheet-backdrop" : ""}`} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>{children}</div>;
}

function SearchOverlay({ query, setQuery, results, onClose, onSelect }: { query: string; setQuery: (value: string) => void; results: ProductDTO[]; onClose: () => void; onSelect: (product: ProductDTO) => void }) {
  return <Backdrop onClose={onClose}><section className="search-panel"><div className="search-input"><Search size={20} /><input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜索商品或分类" /><button onClick={onClose}>取消</button></div><div className="search-results">{results.length ? results.map((product) => <button key={product.id} onClick={() => onSelect(product)}>{product.imageUrl && <img src={product.imageUrl} alt="" />}<span><strong>{product.name}</strong><small>¥{formatMoney(product.basePriceFen)}</small></span></button>) : <div className="search-empty">没有找到相关商品</div>}</div></section></Backdrop>;
}

function ProductDetail({ product, onClose, onAdd }: { product: ProductDTO; onClose: () => void; onAdd: () => void }) {
  return <Backdrop onClose={onClose} sheet><section className="bottom-sheet detail-sheet"><button className="sheet-close" onClick={onClose}><X /></button>{product.imageUrl && <img className="detail-image" src={product.imageUrl} alt={product.name} />}<div className="detail-content"><strong className="detail-price">¥{formatMoney(product.basePriceFen)}</strong><h2>{product.name}</h2>{product.optionGroups.length > 0 && <div className="spec-summary">{product.optionGroups.map((group) => <span key={group.id}><b>{group.name}</b>{group.items.filter((item) => item.enabled).slice(0, 3).map((item) => item.name).join(" / ")}</span>)}</div>}<p>{product.description || "这款商品暂时没有更多介绍。"}</p><button className="theme-cta" onClick={onAdd}>{product.optionGroups.length ? "选规格" : "加入购物车"}</button></div></section></Backdrop>;
}

function initialSelection(groups: OptionGroupDTO[]) {
  return Object.fromEntries(groups.map((group) => [group.id, group.items.filter((item) => item.enabled && item.isDefault).map((item) => item.id).slice(0, group.selectionType === "SINGLE" ? 1 : group.maxSelect)]));
}

function SpecModal({ product, onClose, onConfirm }: { product: ProductDTO; onClose: () => void; onConfirm: (options: CartOptionSnapshot[], quantity: number) => void }) {
  const groups = product.optionGroups.filter((group) => group.items.some((item) => item.enabled));
  const [selection, setSelection] = useState<Record<string, string[]>>(() => initialSelection(groups));
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState("");
  const selectedOptions = groups.flatMap((group) => group.items.filter((item) => selection[group.id]?.includes(item.id)).map((item) => ({ groupId: group.id, groupName: group.name, itemId: item.id, itemName: item.name, priceDeltaFen: item.priceDeltaFen })));
  const total = (product.basePriceFen + selectedOptions.reduce((sum, item) => sum + item.priceDeltaFen, 0)) * quantity;
  const toggle = (group: OptionGroupDTO, itemId: string) => {
    const current = selection[group.id] ?? [];
    if (group.selectionType === "SINGLE") setSelection({ ...selection, [group.id]: [itemId] });
    else if (current.includes(itemId)) setSelection({ ...selection, [group.id]: current.filter((id) => id !== itemId) });
    else if (current.length < group.maxSelect) setSelection({ ...selection, [group.id]: [...current, itemId] });
  };
  const submit = () => {
    const validationError = validateOptionSelection(groups, selection);
    if (validationError) { setError(validationError); return; }
    onConfirm(selectedOptions, quantity);
  };
  return <Backdrop onClose={onClose}><section className="spec-modal"><div className="spec-title"><h2>{product.name}</h2><button onClick={onClose}><X /></button></div><div className="spec-scroll">{groups.map((group) => <section className="spec-group" key={group.id}><h3>{group.name}<small>{group.selectionType === "MULTIPLE" ? ` 最多选${group.maxSelect}项` : ""}</small></h3><div>{group.items.filter((item) => item.enabled).map((item) => { const active = selection[group.id]?.includes(item.id); return <button className={active ? "active" : ""} key={item.id} onClick={() => toggle(group, item.id)}>{active && <Check size={15} />}{item.name}{item.priceDeltaFen > 0 && <span> +¥{formatMoney(item.priceDeltaFen)}</span>}</button>; })}</div></section>)}{selectedOptions.length > 0 && <p className="selected-summary">已选规格：{selectedOptions.map((item) => item.itemName).join("、")}</p>}{error && <p className="spec-error">{error}</p>}</div><footer className="spec-footer"><strong>¥{formatMoney(total)}</strong><div className="stepper"><button disabled={quantity <= 1} onClick={() => setQuantity(quantity - 1)}><Minus /></button><span>{quantity}</span><button onClick={() => setQuantity(quantity + 1)}><Plus /></button></div><button className="theme-cta" onClick={submit}>加入购物车</button></footer></section></Backdrop>;
}

function CartDrawer({ lines, onClose, onClear, onChange }: { lines: CartLine[]; onClose: () => void; onClear: () => void; onChange: (key: string, delta: number) => void }) {
  return <Backdrop onClose={onClose} sheet><section className="bottom-sheet cart-sheet"><div className="sheet-heading"><div><h2>已加购商品</h2><p>温馨提示：请适量点餐</p></div><button onClick={onClear}><Trash2 size={17} />清空</button></div><div className="cart-lines">{lines.map((line) => <article className={line.imageUrl ? "" : "no-image"} key={line.key}>{line.imageUrl && <img src={line.imageUrl} alt="" />}<div><h3>{line.productName}</h3>{line.options.length > 0 && <p>{line.options.map((item) => item.itemName).join("、")}</p>}<strong>¥{formatMoney(line.unitPriceFen)}</strong></div><div className="stepper"><button onClick={() => onChange(line.key, -1)}><Minus /></button><span>{line.quantity}</span><button onClick={() => onChange(line.key, 1)}><Plus /></button></div></article>)}</div><button className="sheet-close" onClick={onClose}><ChevronDown /></button></section></Backdrop>;
}

function PriceDrawer({ price, onClose }: { price: ReturnType<typeof calculatePrice>; onClose: () => void }) {
  return <Backdrop onClose={onClose} sheet><section className="bottom-sheet price-sheet"><div className="sheet-heading"><h2>价格明细</h2><button onClick={onClose}><X /></button></div><dl><div><dt>商品原价</dt><dd>¥{formatMoney(price.subtotalFen)}</dd></div>{price.promotion && <><div className="discount"><dt>共减</dt><dd>-¥{formatMoney(price.discountFen)}</dd></div><div className="discount-detail"><dt>满{formatMoney(price.promotion.thresholdFen)}减{formatMoney(price.promotion.discountFen)}</dt><dd>-¥{formatMoney(price.discountFen)}</dd></div></>}<div className="price-final"><dt><strong>优惠后合计</strong><small>实际结算金额以提交订单页为准</small></dt><dd>¥{formatMoney(price.totalFen)}</dd></div></dl></section></Backdrop>;
}
