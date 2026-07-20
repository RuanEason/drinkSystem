import type { OrderDTO, OrderStatusValue } from "@/lib/types";

export const orderStatusLabels: Record<OrderStatusValue, string> = {
  PENDING_CONFIRMATION: "确认订单中",
  PREPARING: "制作中",
  READY_PENDING_PAYMENT: "已出餐，待支付",
  READY: "已出餐",
  COMPLETED: "已完成",
};

export const orderStatusDescriptions: Record<OrderStatusValue, string> = {
  PENDING_CONFIRMATION: "订单已提交，正在等待商家确认",
  PREPARING: "商家已确认，正在为你制作",
  READY_PENDING_PAYMENT: "商品已经做好，请在线完成支付",
  READY: "商品已经做好，请及时取餐",
  COMPLETED: "本次订单已完成",
};

export function nextOrderStatus(status: OrderStatusValue, totalFen: number): OrderStatusValue | null {
  if (status === "PENDING_CONFIRMATION") return "PREPARING";
  if (status === "PREPARING") return totalFen === 0 ? "READY" : "READY_PENDING_PAYMENT";
  if (status === "READY") return "COMPLETED";
  return null;
}

export function previousOrderStatus(status: OrderStatusValue, totalFen: number): OrderStatusValue | null {
  if (status === "PREPARING") return "PENDING_CONFIRMATION";
  if (status === "READY" || status === "READY_PENDING_PAYMENT") return "PREPARING";
  if (status === "COMPLETED") return totalFen === 0 ? "READY" : "READY_PENDING_PAYMENT";
  return null;
}

export function orderAdvanceLabel(status: OrderStatusValue, totalFen: number) {
  if (status === "PENDING_CONFIRMATION") return "确认订单";
  if (status === "PREPARING") return "出餐完成";
  if (status === "READY_PENDING_PAYMENT") return "等待顾客支付";
  if (status === "READY") return "完成订单";
  return totalFen === 0 ? "订单已完成" : "订单已完成";
}

type SerializableOrder = Omit<OrderDTO, "createdAt" | "confirmedAt" | "readyAt" | "paidAt" | "completedAt"> & {
  createdAt: Date; confirmedAt: Date | null; readyAt: Date | null; paidAt: Date | null; completedAt: Date | null;
};

export function serializeOrder(order: SerializableOrder): OrderDTO {
  const {
    id,
    status,
    subtotalFen,
    discountFen,
    totalFen,
    promotionThresholdFen,
    promotionDiscountFen,
    createdAt,
    confirmedAt,
    readyAt,
    paidAt,
    completedAt,
    items,
  } = order;
  return {
    id,
    status: status as OrderStatusValue,
    subtotalFen,
    discountFen,
    totalFen,
    promotionThresholdFen,
    promotionDiscountFen,
    createdAt: createdAt.toISOString(),
    confirmedAt: confirmedAt?.toISOString() ?? null,
    readyAt: readyAt?.toISOString() ?? null,
    paidAt: paidAt?.toISOString() ?? null,
    completedAt: completedAt?.toISOString() ?? null,
    items,
  };
}
