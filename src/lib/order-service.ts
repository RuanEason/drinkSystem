import "server-only";

import { getBusinessState } from "@/lib/business";
import { calculatePrice } from "@/lib/money";
import { nextOrderStatus, previousOrderStatus, serializeOrder } from "@/lib/orders";
import { prisma } from "@/lib/prisma";
import type { OrderDTO, OrderStatusValue } from "@/lib/types";

export type OrderRequestLine = {
  productId: string;
  optionItemIds: string[];
  quantity: number;
  expectedUnitPriceFen: number;
};

export class OrderRequestError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message); }
}

const orderInclude = { items: { orderBy: { id: "asc" as const } } };

export async function findOrder(id: number): Promise<OrderDTO | null> {
  const order = await prisma.order.findUnique({ where: { id }, include: orderInclude });
  return order ? serializeOrder(order) : null;
}

export async function createOrder(clientToken: string, lines: OrderRequestLine[]) {
  if (!/^[a-zA-Z0-9-]{16,64}$/.test(clientToken)) throw new OrderRequestError("INVALID_TOKEN", "结算凭证无效，请刷新后重试");
  const existing = await prisma.order.findUnique({ where: { idempotencyToken: clientToken }, include: orderInclude });
  if (existing) return serializeOrder(existing);
  if (!Array.isArray(lines) || lines.length < 1 || lines.length > 100) throw new OrderRequestError("EMPTY_CART", "购物车为空，请返回重新选购");

  const normalized = lines.map((line) => ({
    productId: String(line.productId ?? ""),
    optionItemIds: Array.isArray(line.optionItemIds) ? line.optionItemIds.map(String) : [],
    quantity: Number(line.quantity),
    expectedUnitPriceFen: Number(line.expectedUnitPriceFen),
  }));
  if (normalized.some((line) => !line.productId || !Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 99 || !Number.isInteger(line.expectedUnitPriceFen))) {
    throw new OrderRequestError("INVALID_CART", "购物车数据无效，请返回重新选购");
  }
  const duplicateKeys = new Set<string>();
  for (const line of normalized) {
    if (new Set(line.optionItemIds).size !== line.optionItemIds.length) throw new OrderRequestError("INVALID_CART", "规格选择重复，请返回重新选择");
    const key = `${line.productId}:${[...line.optionItemIds].sort().join(",")}`;
    if (duplicateKeys.has(key)) throw new OrderRequestError("INVALID_CART", "购物车包含重复商品，请返回重新确认");
    duplicateKeys.add(key);
  }

  const shop = await prisma.shop.findUnique({
    where: { id: 1 },
    include: {
      hours: true,
      promotions: true,
      categories: { where: { enabled: true }, include: { productLinks: { select: { productId: true } } } },
    },
  });
  if (!shop) throw new OrderRequestError("SHOP_CLOSED", "店铺尚未开始营业", 409);
  const availableProductIds = new Set(shop.categories.flatMap((category) => category.productLinks.map((link) => link.productId)));
  const products = await prisma.product.findMany({
    where: { id: { in: [...new Set(normalized.map((line) => line.productId))] }, enabled: true },
    include: { optionGroups: { orderBy: { sortOrder: "asc" }, include: { items: { where: { enabled: true }, orderBy: { sortOrder: "asc" } } } } },
  });
  const hasProducts = await prisma.product.count({ where: { enabled: true, categories: { some: { category: { shopId: shop.id, enabled: true } } } } }) > 0;
  const business = getBusinessState({ initialized: true, manualClosed: shop.manualClosed, closedMessage: shop.closedMessage, hasProducts, hours: shop.hours });
  if (!business.open) throw new OrderRequestError("SHOP_CLOSED", business.message, 409);
  const productMap = new Map(products.map((product) => [product.id, product]));

  const snapshots = normalized.map((line) => {
    const product = productMap.get(line.productId);
    if (!product || !availableProductIds.has(product.id)) throw new OrderRequestError("CART_CHANGED", "菜单已更新，请返回购物车确认后再提交", 409);
    const selected = new Set(line.optionItemIds);
    const allValidIds = new Set(product.optionGroups.flatMap((group) => group.items.map((item) => item.id)));
    if ([...selected].some((id) => !allValidIds.has(id))) throw new OrderRequestError("CART_CHANGED", `${product.name} 的规格已更新，请返回重新选择`, 409);
    const selectedItems: Array<{ name: string; priceDeltaFen: number }> = [];
    for (const group of product.optionGroups.filter((value) => value.items.length > 0)) {
      const chosen = group.items.filter((item) => selected.has(item.id));
      if (chosen.length < group.minSelect || chosen.length > group.maxSelect || (group.selectionType === "SINGLE" && chosen.length > 1)) {
        throw new OrderRequestError("CART_CHANGED", `${product.name} 的“${group.name}”规格选择不完整`, 409);
      }
      selectedItems.push(...chosen.map((item) => ({ name: item.name, priceDeltaFen: item.priceDeltaFen })));
    }
    const unitPriceFen = product.basePriceFen + selectedItems.reduce((sum, item) => sum + item.priceDeltaFen, 0);
    if (unitPriceFen !== line.expectedUnitPriceFen) throw new OrderRequestError("CART_CHANGED", `${product.name} 的价格已变化，请返回购物车确认`, 409);
    return {
      productId: product.id,
      productName: product.name,
      imageUrl: product.imageUrl,
      optionsText: selectedItems.map((item) => item.name).join("、"),
      basePriceFen: product.basePriceFen,
      unitPriceFen,
      quantity: line.quantity,
      lineTotalFen: unitPriceFen * line.quantity,
    };
  });
  const subtotalFen = snapshots.reduce((sum, item) => sum + item.lineTotalFen, 0);
  const price = calculatePrice(subtotalFen, shop.promotions, shop.minOrderFen);
  if (!price.reachedMinimum) throw new OrderRequestError("BELOW_MINIMUM", `还差 ¥${(price.remainingFen / 100).toFixed(2)} 起送`, 409);

  try {
    const created = await prisma.order.create({
      data: {
        shopId: shop.id,
        idempotencyToken: clientToken,
        subtotalFen,
        discountFen: price.discountFen,
        totalFen: price.totalFen,
        promotionThresholdFen: price.promotion?.thresholdFen ?? null,
        promotionDiscountFen: price.promotion?.discountFen ?? null,
        items: { create: snapshots },
      },
      include: orderInclude,
    });
    return serializeOrder(created);
  } catch (error) {
    const duplicate = await prisma.order.findUnique({ where: { idempotencyToken: clientToken }, include: orderInclude });
    if (duplicate) return serializeOrder(duplicate);
    throw error;
  }
}

export async function listAdminOrders() {
  const [active, completed] = await Promise.all([
    prisma.order.findMany({ where: { shopId: 1, status: { not: "COMPLETED" } }, orderBy: { createdAt: "asc" }, include: orderInclude }),
    prisma.order.findMany({ where: { shopId: 1, status: "COMPLETED" }, orderBy: [{ completedAt: "desc" }, { createdAt: "desc" }], take: 200, include: orderInclude }),
  ]);
  return { active: active.map(serializeOrder), completed: completed.map(serializeOrder), pendingCount: active.filter((order) => order.status === "PENDING_CONFIRMATION").length };
}

export async function moveOrderStatus(id: number, direction: "advance" | "rollback") {
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id }, include: orderInclude });
    if (!order) throw new OrderRequestError("NOT_FOUND", "订单不存在", 404);
    const current = order.status as OrderStatusValue;
    const next = direction === "advance" ? nextOrderStatus(current, order.totalFen) : previousOrderStatus(current, order.totalFen);
    if (!next) throw new OrderRequestError("INVALID_TRANSITION", "当前订单不能执行此操作", 409);
    const now = new Date();
    const timestamps = next === "PREPARING" ? { confirmedAt: now } : next === "READY" || next === "READY_PENDING_PAYMENT" ? { readyAt: now } : next === "COMPLETED" ? { completedAt: now, paidAt: order.totalFen > 0 ? now : order.paidAt } : {};
    const rollbackClears = direction === "rollback" ? (next === "PENDING_CONFIRMATION" ? { confirmedAt: null } : next === "PREPARING" ? { readyAt: null, paidAt: null } : { completedAt: null, paidAt: next === "READY_PENDING_PAYMENT" ? null : order.paidAt }) : {};
    const updated = await tx.order.update({ where: { id }, data: { status: next, ...timestamps, ...rollbackClears }, include: orderInclude });
    return serializeOrder(updated);
  });
}

export async function deleteCompletedOrder(id: number) {
  const result = await prisma.order.deleteMany({ where: { id, status: "COMPLETED" } });
  if (result.count === 0) throw new OrderRequestError("NOT_ALLOWED", "只能删除已完成订单", 409);
}
