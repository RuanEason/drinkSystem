/* eslint-disable @next/next/no-img-element */
"use client";

import { useId, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, GripVertical, ImagePlus, LoaderCircle, Plus, Save, Store, Trash2 } from "lucide-react";
import type { CategoryDTO, OptionGroupDTO, ProductDTO, StorefrontDTO } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import {
  deleteCategory, deleteProduct, initializeShop, reorderCategories, reorderProducts, saveCategory, saveHours, saveProduct, savePromotions, saveShop,
  type ActionResult,
} from "./actions";
import { OrderManagement } from "./order-management";

const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
const defaultHours = weekdays.map((_, weekday) => ({ weekday, enabled: weekday > 0 && weekday < 6, startMinute: 9 * 60, endMinute: 21 * 60 }));
type EditableGroup = Omit<OptionGroupDTO, "id"> & { id?: string };

function fen(value: string) { return Math.max(0, Math.round((Number(value) || 0) * 100)); }
function yuan(value: number) { return (value / 100).toFixed(2); }
function timeValue(minutes: number) { return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`; }
function timeMinutes(value: string) { const [hour, minute] = value.split(":").map(Number); return hour * 60 + minute; }

async function uploadImage(file: File) {
  const body = new FormData();
  body.set("file", file);
  const response = await fetch("/api/upload", { method: "POST", body });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "上传失败");
  return result.url as string;
}

function ImageUploader({ value, onChange, label }: { value: string | null; onChange: (value: string | null) => void; label: string }) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  return <div className="admin-image-field">
    <span className="field-label">{label}</span>
    {value ? <img src={value} alt={label} className="admin-preview" /> : <div className="admin-preview empty"><ImagePlus size={24} /><span>未设置</span></div>}
    <div className="button-row">
      <label className="button secondary">
        {uploading ? "上传中…" : "选择图片"}
        <input hidden type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading} onChange={async (event) => {
          const file = event.target.files?.[0]; if (!file) return;
          setUploading(true); setError("");
          try { onChange(await uploadImage(file)); } catch (reason) { setError(reason instanceof Error ? reason.message : "上传失败"); }
          finally { setUploading(false); event.target.value = ""; }
        }} />
      </label>
      {value && <button type="button" className="button ghost" onClick={() => onChange(null)}>移除</button>}
    </div>
    {error && <small className="error-text">{error}</small>}
  </div>;
}

function SaveButton({ pending, children = "保存" }: { pending: boolean; children?: React.ReactNode }) {
  return <button className="button primary" disabled={pending} type="submit">
    {pending ? <LoaderCircle className="spin" size={17} /> : <Save size={17} />}{children}
  </button>;
}

function ResultMessage({ message }: { message: string }) { return message ? <p className={message === "保存成功" ? "success-text" : "error-text"}>{message}</p> : null; }

export function ShopInitializer() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const [shop, setShop] = useState({ name: "", intro: "", avatarUrl: null as string | null, bannerUrl: null as string | null, themeColor: "#22c55e", minOrderFen: 0, manualClosed: false, closedMessage: "店铺休息中" });
  const [hours, setHours] = useState(defaultHours);
  return <main className="admin-shell setup-shell">
    <section className="admin-hero"><Store size={34} /><div><p>点餐系统初始化</p><h1>先把店铺开起来</h1><span>商品可以稍后在后台添加；没有上架商品时顾客端不会营业。</span></div></section>
    <form className="admin-card form-stack" onSubmit={(event) => {
      event.preventDefault(); setMessage("");
      startTransition(async () => {
        const result = await initializeShop({ shop, hours });
        if (result.ok) { router.refresh(); } else setMessage(result.message);
      });
    }}>
      <h2>基本信息</h2>
      <label><span className="field-label">店铺名称 *</span><input required maxLength={80} value={shop.name} onChange={(e) => setShop({ ...shop, name: e.target.value })} placeholder="例如：春日茶铺" /></label>
      <label><span className="field-label">店铺简介</span><textarea maxLength={500} value={shop.intro} onChange={(e) => setShop({ ...shop, intro: e.target.value })} placeholder="一句话介绍店铺或今日推荐" /></label>
      <div className="form-grid"><ImageUploader label="店铺头像（选填）" value={shop.avatarUrl} onChange={(avatarUrl) => setShop({ ...shop, avatarUrl })} /><ImageUploader label="首页 Banner（选填）" value={shop.bannerUrl} onChange={(bannerUrl) => setShop({ ...shop, bannerUrl })} /></div>
      <div className="form-grid">
        <label><span className="field-label">主题色</span><input type="color" value={shop.themeColor} onChange={(e) => setShop({ ...shop, themeColor: e.target.value })} /></label>
        <label><span className="field-label">起送价（元）</span><input type="number" min="0" step="0.01" value={yuan(shop.minOrderFen)} onChange={(e) => setShop({ ...shop, minOrderFen: fen(e.target.value) })} /></label>
      </div>
      <h2>营业时间</h2>
      <HoursEditor hours={hours} onChange={setHours} />
      <ResultMessage message={message} /><SaveButton pending={pending}>完成初始化</SaveButton>
    </form>
  </main>;
}

function HoursEditor({ hours, onChange }: { hours: typeof defaultHours; onChange: (hours: typeof defaultHours) => void }) {
  return <div className="hours-list">{hours.map((hour, index) => <div className="hour-row" key={hour.weekday}>
    <label className="switch-label"><input type="checkbox" checked={hour.enabled} onChange={(e) => onChange(hours.map((item, i) => i === index ? { ...item, enabled: e.target.checked } : item))} /><span>{weekdays[hour.weekday]}</span></label>
    <input type="time" disabled={!hour.enabled} value={timeValue(hour.startMinute)} onChange={(e) => onChange(hours.map((item, i) => i === index ? { ...item, startMinute: timeMinutes(e.target.value) } : item))} />
    <span>至</span>
    <input type="time" disabled={!hour.enabled} value={timeValue(hour.endMinute)} onChange={(e) => onChange(hours.map((item, i) => i === index ? { ...item, endMinute: timeMinutes(e.target.value) } : item))} />
  </div>)}</div>;
}

export function AdminDashboard({ data }: { data: StorefrontDTO }) {
  const [tab, setTab] = useState<"orders" | "shop" | "hours" | "menu" | "promotions">("orders");
  const [pendingOrders, setPendingOrders] = useState(0);
  return <main className="admin-shell">
    <header className="admin-topbar"><div><p>单店铺管理后台</p><h1>{data.shop.name}</h1></div><Link href="/" className="button secondary"><ArrowLeft size={17} />返回店铺</Link></header>
    <nav className="admin-tabs">
      {([ ["orders", "订单"], ["shop", "店铺设置"], ["hours", "营业时间"], ["menu", "分类与商品"], ["promotions", "满减优惠"] ] as const).map(([value, label]) => <button className={tab === value ? "active" : ""} key={value} onClick={() => setTab(value)}>{label}{value === "orders" && pendingOrders > 0 && <b className="admin-tab-badge">{pendingOrders}</b>}</button>)}
    </nav>
    <div hidden={tab !== "orders"}><OrderManagement onPendingCount={setPendingOrders} /></div>
    {tab === "shop" && <ShopSettings data={data} />}
    {tab === "hours" && <HourSettings data={data} />}
    {tab === "menu" && <MenuSettings data={data} />}
    {tab === "promotions" && <PromotionSettings data={data} />}
  </main>;
}

function useAdminAction() {
  const router = useRouter(); const [pending, startTransition] = useTransition(); const [message, setMessage] = useState("");
  const run = (action: () => Promise<ActionResult>) => { setMessage(""); startTransition(async () => { const result = await action(); setMessage(result.ok ? "保存成功" : result.message); if (result.ok) router.refresh(); }); };
  return { pending, message, run, setMessage };
}

function ShopSettings({ data }: { data: StorefrontDTO }) {
  const [shop, setShopState] = useState({ ...data.shop }); const action = useAdminAction();
  return <form className="admin-card form-stack" onSubmit={(e) => { e.preventDefault(); action.run(() => saveShop(shop)); }}>
    <div className="section-title"><div><h2>店铺设置</h2><p>顾客端只显示这里配置的内容。</p></div><SaveButton pending={action.pending} /></div>
    <label><span className="field-label">店铺名称</span><input required value={shop.name} onChange={(e) => setShopState({ ...shop, name: e.target.value })} /></label>
    <label><span className="field-label">简介 / 引语</span><textarea value={shop.intro} onChange={(e) => setShopState({ ...shop, intro: e.target.value })} /></label>
    <div className="form-grid"><ImageUploader label="店铺头像" value={shop.avatarUrl} onChange={(avatarUrl) => setShopState({ ...shop, avatarUrl })} /><ImageUploader label="首页 Banner" value={shop.bannerUrl} onChange={(bannerUrl) => setShopState({ ...shop, bannerUrl })} /></div>
    <div className="form-grid">
      <label><span className="field-label">主题色</span><input type="color" value={shop.themeColor} onChange={(e) => setShopState({ ...shop, themeColor: e.target.value })} /></label>
      <label><span className="field-label">起送价（元）</span><input type="number" min="0" step="0.01" value={yuan(shop.minOrderFen)} onChange={(e) => setShopState({ ...shop, minOrderFen: fen(e.target.value) })} /></label>
    </div>
    <label className="check-card"><input type="checkbox" checked={shop.manualClosed} onChange={(e) => setShopState({ ...shop, manualClosed: e.target.checked })} /><span><strong>临时暂停营业</strong><small>开启后即使在营业时间内也会显示停业遮罩。</small></span></label>
    <label><span className="field-label">停业提示</span><input value={shop.closedMessage} onChange={(e) => setShopState({ ...shop, closedMessage: e.target.value })} /></label>
    <ResultMessage message={action.message} />
  </form>;
}

function HourSettings({ data }: { data: StorefrontDTO }) {
  const initial = defaultHours.map((fallback) => data.hours.find((item) => item.weekday === fallback.weekday) ?? fallback);
  const [hours, setHours] = useState(initial); const action = useAdminAction();
  return <form className="admin-card form-stack" onSubmit={(e) => { e.preventDefault(); action.run(() => saveHours(hours)); }}>
    <div className="section-title"><div><h2>每周营业时间</h2><p>开始时间晚于结束时间时按跨午夜处理；开始与结束相同代表全天。</p></div><SaveButton pending={action.pending} /></div>
    <HoursEditor hours={hours} onChange={setHours} /><ResultMessage message={action.message} />
  </form>;
}

function PromotionSettings({ data }: { data: StorefrontDTO }) {
  const [items, setItems] = useState(data.promotions); const action = useAdminAction();
  return <form className="admin-card form-stack" onSubmit={(e) => { e.preventDefault(); action.run(() => savePromotions(items)); }}>
    <div className="section-title"><div><h2>全店满减</h2><p>达到多档时只取减免最多的一档，不叠加。</p></div><div className="button-row"><button type="button" className="button secondary" onClick={() => setItems([...items, { id: `new-${Date.now()}`, thresholdFen: 2000, discountFen: 200, enabled: true, sortOrder: items.length }])}><Plus size={17} />添加一档</button><SaveButton pending={action.pending} /></div></div>
    {items.length === 0 && <div className="empty-admin">暂未设置优惠</div>}
    {items.map((item, index) => <div className="promotion-row" key={item.id}>
      <label><span className="field-label">满（元）</span><input type="number" min="0.01" step="0.01" value={yuan(item.thresholdFen)} onChange={(e) => setItems(items.map((value, i) => i === index ? { ...value, thresholdFen: fen(e.target.value) } : value))} /></label>
      <label><span className="field-label">减（元）</span><input type="number" min="0.01" step="0.01" value={yuan(item.discountFen)} onChange={(e) => setItems(items.map((value, i) => i === index ? { ...value, discountFen: fen(e.target.value) } : value))} /></label>
      <label className="switch-label"><input type="checkbox" checked={item.enabled} onChange={(e) => setItems(items.map((value, i) => i === index ? { ...value, enabled: e.target.checked } : value))} /><span>启用</span></label>
      <button type="button" className="icon-button danger" onClick={() => setItems(items.filter((_, i) => i !== index))}><Trash2 size={18} /></button>
    </div>)}
    <ResultMessage message={action.message} />
  </form>;
}

function LongPressSortable<T extends { id: string }>({ items, disabled, onReorder, renderItem }: {
  items: T[];
  disabled: boolean;
  onReorder: (ids: string[]) => void;
  renderItem: (item: T, handle: React.ReactNode) => React.ReactNode;
}) {
  const scope = useId();
  const [ordered, setOrdered] = useState(items);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const orderedRef = useRef(items);
  const timerRef = useRef<number | null>(null);
  const activeIdRef = useRef<string | null>(null);
  const changedRef = useRef(false);
  const startRef = useRef({ x: 0, y: 0 });

  const clearTimer = () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
  };
  const finish = () => {
    clearTimer();
    if (activeIdRef.current && changedRef.current) onReorder(orderedRef.current.map((item) => item.id));
    activeIdRef.current = null;
    changedRef.current = false;
    setDraggingId(null);
    document.body.classList.remove("sorting-active");
  };
  const pointerDown = (id: string, event: React.PointerEvent<HTMLElement>) => {
    if (disabled) return;
    clearTimer();
    event.currentTarget.setPointerCapture(event.pointerId);
    startRef.current = { x: event.clientX, y: event.clientY };
    timerRef.current = window.setTimeout(() => {
      activeIdRef.current = id;
      setDraggingId(id);
      document.body.classList.add("sorting-active");
      navigator.vibrate?.(18);
    }, 320);
  };
  const pointerMove = (event: React.PointerEvent<HTMLElement>) => {
    if (!activeIdRef.current) {
      if (Math.hypot(event.clientX - startRef.current.x, event.clientY - startRef.current.y) > 8) clearTimer();
      return;
    }
    event.preventDefault();
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-sort-id]");
    if (!target || target.dataset.sortScope !== scope) return;
    const overId = target.dataset.sortId;
    const activeId = activeIdRef.current;
    if (!overId || overId === activeId) return;
    const current = orderedRef.current;
    const from = current.findIndex((item) => item.id === activeId);
    const to = current.findIndex((item) => item.id === overId);
    if (from < 0 || to < 0) return;
    const next = [...current];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    orderedRef.current = next;
    changedRef.current = true;
    setOrdered(next);
  };

  return <div className="admin-list sortable-list">{ordered.map((item) => <div key={item.id} data-sort-id={item.id} data-sort-scope={scope} className={draggingId === item.id ? "sortable-row dragging" : "sortable-row"} onPointerDown={(event) => { if (!(event.target as HTMLElement).closest("button,a,input,select,textarea")) pointerDown(item.id, event); }} onPointerMove={pointerMove} onPointerUp={finish} onPointerCancel={finish}>
    {renderItem(item, <button type="button" className="drag-handle" aria-label="长按拖动排序" disabled={disabled} onPointerDown={(event) => { event.stopPropagation(); pointerDown(item.id, event); }} onPointerMove={(event) => { event.stopPropagation(); pointerMove(event); }} onPointerUp={(event) => { event.stopPropagation(); finish(); }} onPointerCancel={(event) => { event.stopPropagation(); finish(); }} onContextMenu={(event) => event.preventDefault()}><GripVertical size={19} /></button>)}
  </div>)}</div>;
}

function MenuSettings({ data }: { data: StorefrontDTO }) {
  const router = useRouter(); const [pending, startTransition] = useTransition(); const [message, setMessage] = useState("");
  const [categoryDraft, setCategoryDraft] = useState({ id: undefined as string | undefined, name: "", enabled: true });
  const [editingProduct, setEditingProduct] = useState<ProductDTO | null | "new">(null);
  const run = (action: () => Promise<ActionResult>) => startTransition(async () => { const result = await action(); setMessage(result.ok ? "保存成功" : result.message); if (result.ok) { router.refresh(); setEditingProduct(null); } });
  return <div className="admin-menu-grid">
    <section className="admin-card form-stack">
      <div className="section-title"><div><h2>分类</h2><p>新分类自动排在末尾；按住拖动手柄可以调整顺序。</p></div></div>
      <form className="compact-form" onSubmit={(e) => { e.preventDefault(); startTransition(async () => { const result = await saveCategory(categoryDraft); setMessage(result.ok ? "保存成功" : result.message); if (result.ok) { setCategoryDraft({ id: undefined, name: "", enabled: true }); router.refresh(); } }); }}>
        <input required placeholder="分类名称" value={categoryDraft.name} onChange={(e) => setCategoryDraft({ ...categoryDraft, name: e.target.value })} />
        <label className="switch-label"><input type="checkbox" checked={categoryDraft.enabled} onChange={(e) => setCategoryDraft({ ...categoryDraft, enabled: e.target.checked })} /><span>启用</span></label>
        <SaveButton pending={pending}>{categoryDraft.id ? "更新" : "添加"}</SaveButton>
      </form>
      <LongPressSortable key={data.categories.map((item) => item.id).join("|")} items={data.categories} disabled={pending} onReorder={(ids) => run(() => reorderCategories(ids))} renderItem={(category, handle) => <div className="admin-list-item sortable-item">
        {handle}<div className="admin-list-copy"><strong>{category.name}</strong><small>{category.products.length} 个商品 · {category.enabled ? "启用" : "停用"}</small></div>
        <div className="button-row"><button className="button ghost" onClick={() => setCategoryDraft({ id: category.id, name: category.name, enabled: category.enabled })}>编辑</button><button className="icon-button danger" disabled={pending} onClick={() => { if (confirm("删除分类会解除商品绑定；仅属于该分类的商品也会被删除，确定继续？")) run(() => deleteCategory(category.id)); }}><Trash2 size={17} /></button></div>
      </div>} />
    </section>
    <section className="admin-card form-stack">
      <div className="section-title"><div><h2>商品</h2><p>商品可以同时属于多个分类；按住拖动手柄调整它在当前分类中的位置。</p></div><button className="button primary" disabled={!data.categories.length} onClick={() => setEditingProduct("new")}><Plus size={17} />添加商品</button></div>
      {!data.categories.length && <div className="empty-admin">请先添加一个分类</div>}
      {data.categories.map((category) => <div key={category.id}><h3 className="group-heading">{category.name}</h3><LongPressSortable key={`${category.id}:${category.products.map((item) => item.id).join("|")}`} items={category.products} disabled={pending} onReorder={(ids) => run(() => reorderProducts(category.id, ids))} renderItem={(product, handle) => <div className="admin-list-item sortable-item">
        {handle}<div className="admin-list-copy"><strong>{product.name}</strong><small>¥{formatMoney(product.basePriceFen)} · 绑定 {product.categoryIds.length} 个分类 · {product.optionGroups.length} 个规格组 · {product.enabled ? "上架" : "下架"}</small></div>
        <div className="button-row"><button className="button ghost" onClick={() => setEditingProduct(product)}>编辑</button><button className="icon-button danger" disabled={pending} onClick={() => { if (confirm("确定从所有分类中删除这个商品？")) run(() => deleteProduct(product.id)); }}><Trash2 size={17} /></button></div>
      </div>} /></div>)}
      <ResultMessage message={message} />
    </section>
    {editingProduct && <ProductEditor categories={data.categories} product={editingProduct === "new" ? null : editingProduct} pending={pending} onCancel={() => setEditingProduct(null)} onSave={(value) => run(() => saveProduct(value))} />}
  </div>;
}

function blankGroup(sortOrder: number): EditableGroup { return { name: "", required: true, selectionType: "SINGLE", minSelect: 1, maxSelect: 1, sortOrder, items: [{ id: `new-${Date.now()}`, name: "", priceDeltaFen: 0, isDefault: true, enabled: true, sortOrder: 0 }] }; }

function ProductEditor({ categories, product, pending, onCancel, onSave }: { categories: CategoryDTO[]; product: ProductDTO | null; pending: boolean; onCancel: () => void; onSave: (value: unknown) => void }) {
  const initial = useMemo(() => ({
    id: product?.id, categoryIds: product?.categoryIds ?? (categories[0]?.id ? [categories[0].id] : []), name: product?.name ?? "", description: product?.description ?? "",
    basePriceFen: product?.basePriceFen ?? 0, imageUrl: product?.imageUrl ?? null, enabled: product?.enabled ?? true,
    optionGroups: (product?.optionGroups ?? []) as EditableGroup[],
  }), [product, categories]);
  const [draft, setDraft] = useState(initial);
  const updateGroup = (index: number, value: EditableGroup) => setDraft({ ...draft, optionGroups: draft.optionGroups.map((group, i) => i === index ? value : group) });
  return <div className="modal-backdrop admin-modal" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
    <form className="product-editor" onSubmit={(e) => { e.preventDefault(); onSave(draft); }}>
      <div className="section-title sticky-title"><div><h2>{product ? "编辑商品" : "添加商品"}</h2><p>基础价格加上所选规格加价即为单价。</p></div><div className="button-row"><button type="button" className="button secondary" onClick={onCancel}>取消</button><SaveButton pending={pending} /></div></div>
      <div className="form-grid">
        <label><span className="field-label">商品名称 *</span><input required value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
        <label><span className="field-label">基础价格（元）</span><input type="number" min="0" step="0.01" value={yuan(draft.basePriceFen)} onChange={(e) => setDraft({ ...draft, basePriceFen: fen(e.target.value) })} /></label>
      </div>
      <fieldset className="category-checkboxes"><legend>所属分类（至少选择一个）</legend>{categories.map((category) => <label key={category.id}><input type="checkbox" checked={draft.categoryIds.includes(category.id)} onChange={(event) => setDraft({ ...draft, categoryIds: event.target.checked ? [...draft.categoryIds, category.id] : draft.categoryIds.filter((id) => id !== category.id) })} /><span>{category.name}</span></label>)}</fieldset>
      <label><span className="field-label">商品简介</span><textarea value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></label>
      <ImageUploader label="商品图片（选填）" value={draft.imageUrl} onChange={(imageUrl) => setDraft({ ...draft, imageUrl })} />
      <label className="switch-label"><input type="checkbox" checked={draft.enabled} onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })} /><span>立即上架</span></label>
      <div className="section-title"><div><h3>规格组</h3><p>没有规格时顾客端直接显示“+”。</p></div><button type="button" className="button secondary" onClick={() => setDraft({ ...draft, optionGroups: [...draft.optionGroups, blankGroup(draft.optionGroups.length)] })}><Plus size={17} />添加规格组</button></div>
      {draft.optionGroups.map((group, groupIndex) => <div className="option-group-editor" key={group.id ?? groupIndex}>
        <div className="option-group-head"><input required placeholder="规格组名称，如温度" value={group.name} onChange={(e) => updateGroup(groupIndex, { ...group, name: e.target.value })} /><button type="button" className="icon-button danger" onClick={() => setDraft({ ...draft, optionGroups: draft.optionGroups.filter((_, i) => i !== groupIndex) })}><Trash2 size={17} /></button></div>
        <div className="form-grid three">
          <label><span className="field-label">选择方式</span><select value={group.selectionType} onChange={(e) => updateGroup(groupIndex, { ...group, selectionType: e.target.value as "SINGLE" | "MULTIPLE", maxSelect: e.target.value === "SINGLE" ? 1 : Math.max(group.maxSelect, 1) })}><option value="SINGLE">单选</option><option value="MULTIPLE">多选</option></select></label>
          <label><span className="field-label">最少选</span><input type="number" min="0" max={group.items.length} value={group.minSelect} onChange={(e) => updateGroup(groupIndex, { ...group, minSelect: Number(e.target.value), required: Number(e.target.value) > 0 })} /></label>
          <label><span className="field-label">最多选</span><input type="number" min="1" max={Math.max(1, group.items.length)} disabled={group.selectionType === "SINGLE"} value={group.maxSelect} onChange={(e) => updateGroup(groupIndex, { ...group, maxSelect: Number(e.target.value) })} /></label>
        </div>
        <div className="option-items">{group.items.map((item, itemIndex) => <div className="option-item-row" key={item.id ?? itemIndex}>
          <input required placeholder="选项名称" value={item.name} onChange={(e) => updateGroup(groupIndex, { ...group, items: group.items.map((value, i) => i === itemIndex ? { ...value, name: e.target.value } : value) })} />
          <label><span>加价 ¥</span><input type="number" min="0" step="0.01" value={yuan(item.priceDeltaFen)} onChange={(e) => updateGroup(groupIndex, { ...group, items: group.items.map((value, i) => i === itemIndex ? { ...value, priceDeltaFen: fen(e.target.value) } : value) })} /></label>
          <label className="switch-label"><input type={group.selectionType === "SINGLE" ? "radio" : "checkbox"} name={`default-${groupIndex}`} checked={item.isDefault} onChange={(e) => updateGroup(groupIndex, { ...group, items: group.items.map((value, i) => ({ ...value, isDefault: group.selectionType === "SINGLE" ? i === itemIndex : i === itemIndex ? e.target.checked : value.isDefault })) })} /><span>默认</span></label>
          <button type="button" className="icon-button danger" disabled={group.items.length <= 1} onClick={() => updateGroup(groupIndex, { ...group, items: group.items.filter((_, i) => i !== itemIndex), maxSelect: Math.min(group.maxSelect, group.items.length - 1) })}><Trash2 size={16} /></button>
        </div>)}</div>
        <button type="button" className="button ghost" onClick={() => updateGroup(groupIndex, { ...group, items: [...group.items, { id: `new-${Date.now()}`, name: "", priceDeltaFen: 0, isDefault: false, enabled: true, sortOrder: group.items.length }], maxSelect: group.selectionType === "SINGLE" ? 1 : group.maxSelect })}><Plus size={16} />添加选项</button>
      </div>)}
    </form>
  </div>;
}
